'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { NamePoint } from '@/lib/nearest';
import { groupLabel } from '@/lib/records';
import { useThemeVersion } from '@/lib/theme';
import {
  BAND,
  distance,
  nearestPoints,
  parseHexList,
  writeState,
  type PaletteColour,
  type SpaceState,
} from '@/lib/space';
import { at, createScene, inkColour, type SceneHandle } from './scene';

export interface SpaceEdge {
  from: string;
  to: string;
  label: string;
}

const BASE_RADIUS = 1.35;

/**
 * The colour space map: every documented colour as a sphere at its OKLab position, the sRGB solid as a
 * wireframe, the palette as larger ringed spheres, and documented relations as dashed lines. The scene is
 * built once; state changes update instance matrices and colours in place. Everything measured is also in the
 * panel as text, which is what a reader without WebGL gets.
 */
export function SpaceMap({
  points,
  edges,
  initial,
  hexes,
  syncUrl = true,
  maxPalette = 8,
  panel = true,
}: {
  points: NamePoint[];
  edges: SpaceEdge[];
  initial: SpaceState;
  /** A palette set by the page at run time, as the inspector does; replaces the typed one whenever it changes. */
  hexes?: string[];
  /** Whether the map's state travels in the address; off when the map sits inside another page. */
  syncUrl?: boolean;
  maxPalette?: number;
  /** The working panel (collections, band, palette, relations, selection); off when another page supplies its own controls. */
  panel?: boolean;
}) {
  const [set, setSet] = useState(initial.set);
  const [band, setBand] = useState(initial.band);
  const [l, setL] = useState(initial.l);
  const [paletteText, setPaletteText] = useState(initial.hexes.join(' '));
  const [showEdges, setShowEdges] = useState(true);
  const [selected, setSelected] = useState<NamePoint | null>(
    () => points.find((p) => p.conceptId === initial.focus) ?? null,
  );
  const [hover, setHover] = useState<{ p: NamePoint; x: number; y: number } | null>(null);
  const [webgl, setWebgl] = useState<'unknown' | 'yes' | 'no'>('unknown');
  const palette = useMemo(() => parseHexList(paletteText, maxPalette), [paletteText, maxPalette]);
  useEffect(() => {
    if (hexes) setPaletteText(hexes.join(' '));
  }, [hexes]);
  const themeVersion = useThemeVersion();
  const groups = useMemo(() => [...new Set(points.map((p) => p.group))].sort(), [points]);
  const visible = useCallback(
    (p: NamePoint) =>
      set === 'all' || p.group === set ? (band && Math.abs(p.oklab[0] - l) > BAND ? 0.45 : 1) : 0,
    [set, band, l],
  );

  // URL mirrors the state so a view can be shared; written a beat after the last change.
  useEffect(() => {
    if (!syncUrl) return;
    const t = setTimeout(() => {
      const url = writeState({
        hexes: palette.map((c) => c.hex),
        set,
        band,
        l,
        focus: selected?.conceptId ?? null,
      });
      if (window.location.pathname + window.location.search !== url)
        window.history.replaceState(null, '', url);
    }, 150);
    return () => clearTimeout(t);
  }, [palette, set, band, l, selected, syncUrl]);

  const host = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const scene = useRef<{
    handle: SceneHandle;
    mesh: THREE.InstancedMesh;
    paletteGroup: THREE.Group;
    edgeGroup: THREE.Group;
    pins: HTMLDivElement[];
  } | null>(null);
  const stateRef = useRef({ visible, hover: -1, palette, points });
  stateRef.current = { visible, hover: hover ? points.indexOf(hover.p) : -1, palette, points };

  // Build the scene once.
  useEffect(() => {
    const canvas = canvasRef.current;
    const el = host.current;
    const labelsEl = labelsRef.current;
    if (!canvas || !el || !labelsEl) return;
    const ray = new THREE.Raycaster();
    const hitAt = (e: PointerEvent) => {
      const s = scene.current;
      if (!s) return -1;
      ray.setFromCamera(s.handle.ndc(e), s.handle.camera);
      for (const h of ray.intersectObject(s.mesh)) {
        const i = h.instanceId ?? -1;
        if (i >= 0 && stateRef.current.visible(stateRef.current.points[i]!) > 0) return i;
      }
      return -1;
    };
    const handle = createScene({
      canvas,
      host: el,
      labelsEl,
      onFrame: () => {
        const s = scene.current;
        if (!s) return;
        stateRef.current.palette.forEach((c, i) => {
          const d = s.pins[i];
          if (d) s.handle.place(d, c.lab);
        });
      },
      onHover: (e) => {
        if (!e) {
          setHover(null);
          return;
        }
        const i = hitAt(e);
        const r = canvas.getBoundingClientRect();
        setHover(
          i < 0
            ? null
            : { p: stateRef.current.points[i]!, x: e.clientX - r.left, y: e.clientY - r.top },
        );
        canvas.style.cursor = i < 0 ? 'grab' : 'pointer';
      },
      onClick: (e) => {
        const i = hitAt(e);
        if (i >= 0) setSelected(stateRef.current.points[i]!);
      },
    });
    if (!handle) {
      setWebgl('no');
      return;
    }
    setWebgl('yes');
    const ink = inkColour();
    const mesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 14, 10),
      new THREE.MeshLambertMaterial(),
      points.length,
    );
    const dummy = new THREE.Object3D();
    points.forEach((p, i) => {
      dummy.position.copy(at(p.oklab));
      dummy.scale.setScalar(BASE_RADIUS);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, new THREE.Color(p.hex));
    });
    handle.scene.add(mesh);
    const edgeGroup = new THREE.Group();
    const byConcept = new Map(points.map((p) => [p.conceptId, p]));
    for (const e of edges) {
      const a = byConcept.get(e.from);
      const b = byConcept.get(e.to);
      if (!a || !b) continue;
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([at(a.oklab), at(b.oklab)]),
        new THREE.LineDashedMaterial({
          color: ink,
          dashSize: 2,
          gapSize: 1.5,
          transparent: true,
          opacity: 0.8,
        }),
      );
      line.computeLineDistances();
      edgeGroup.add(line);
    }
    handle.scene.add(edgeGroup);
    const paletteGroup = new THREE.Group();
    handle.scene.add(paletteGroup);
    scene.current = { handle, mesh, paletteGroup, edgeGroup, pins: [] };
    return () => {
      scene.current?.pins.forEach((d) => d.remove());
      handle.dispose();
      scene.current = null;
    };
    // The scene is built once from the initial points and edges; later changes update it in place below.
  }, []);

  // Visibility and hover: scale and tint every instance.
  useEffect(() => {
    const s = scene.current;
    if (!s) return;
    const dummy = new THREE.Object3D();
    const bg = new THREE.Color(
      getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#ffffff',
    );
    const hoverIndex = hover ? points.indexOf(hover.p) : -1;
    points.forEach((p, i) => {
      const vis = visible(p);
      dummy.position.copy(at(p.oklab));
      dummy.scale.setScalar(BASE_RADIUS * (vis || 0.0001) * (i === hoverIndex ? 1.6 : 1));
      dummy.updateMatrix();
      s.mesh.setMatrixAt(i, dummy.matrix);
      s.mesh.setColorAt(
        i,
        vis > 0 && vis < 1 ? new THREE.Color(p.hex).lerp(bg, 0.75) : new THREE.Color(p.hex),
      );
    });
    s.mesh.instanceMatrix.needsUpdate = true;
    if (s.mesh.instanceColor) s.mesh.instanceColor.needsUpdate = true;
  }, [points, visible, hover, webgl, themeVersion]);

  // Palette spheres and their pins.
  useEffect(() => {
    const s = scene.current;
    const labelsEl = labelsRef.current;
    if (!s || !labelsEl) return;
    s.paletteGroup.clear();
    s.pins.forEach((d) => d.remove());
    s.pins = palette.map((c, i) => {
      const here = at(c.lab);
      const ring = new THREE.Mesh(
        new THREE.SphereGeometry(3.4, 20, 14),
        new THREE.MeshBasicMaterial({ color: inkColour(), side: THREE.BackSide }),
      );
      const ball = new THREE.Mesh(
        new THREE.SphereGeometry(2.8, 20, 14),
        new THREE.MeshLambertMaterial({ color: c.hex }),
      );
      ring.position.copy(here);
      ball.position.copy(here);
      s.paletteGroup.add(ring, ball);
      const d = document.createElement('div');
      d.className = 'space-pin';
      d.textContent = `${i + 1} · ${c.hex.toUpperCase()}`;
      labelsEl.appendChild(d);
      return d;
    });
  }, [palette, webgl]);

  useEffect(() => {
    if (scene.current) scene.current.edgeGroup.visible = showEdges;
  }, [showEdges, webgl]);

  // Lines and rings are drawn in the theme's ink and muted grey; both change with the theme.
  useEffect(() => {
    const s = scene.current;
    if (!s) return;
    const ink = inkColour();
    s.edgeGroup.traverse((o) => {
      if (o instanceof THREE.Line) (o.material as THREE.LineDashedMaterial).color.copy(ink);
    });
    s.paletteGroup.traverse((o) => {
      if (o instanceof THREE.Mesh && (o.material as THREE.Material).side === THREE.BackSide)
        (o.material as THREE.MeshBasicMaterial).color.copy(ink);
    });
    s.handle.retheme();
  }, [themeVersion, palette, webgl]);

  const lookAt = (p: NamePoint) => {
    scene.current?.handle.lookAt(p.oklab);
  };
  const addToPalette = (hex: string) => setPaletteText((t) => `${t} ${hex}`.trim());
  const near = selected ? nearestPoints(points, selected.oklab, 5, set, selected.conceptId) : [];
  const count = (g: string) => points.filter((p) => p.group === g).length;
  const inBand = points.filter((p) => visible(p) === 1).length;
  const shown = points.filter((p) => visible(p) > 0).length;

  return (
    <div
      className={`grid min-h-[560px] flex-1 grid-cols-1 ${panel ? 'md:grid-cols-[1fr_320px]' : ''}`}
      data-testid="space"
    >
      <div ref={host} className="relative min-h-[420px] overflow-hidden md:min-h-0">
        {webgl === 'no' ? (
          <div
            className="flex h-full items-center justify-center p-8 text-center text-sm text-[var(--muted)]"
            data-testid="space-fallback"
          >
            This browser cannot draw the map (no WebGL). The panel still lists every measured value.
          </div>
        ) : null}
        <canvas
          ref={canvasRef}
          className="block h-full w-full touch-none"
          aria-label="Three-dimensional map of documented colours in OKLab"
          hidden={webgl === 'no'}
        />
        <div ref={labelsRef} />
        {hover ? (
          <div
            className="pointer-events-none absolute min-w-[180px] rounded-md border border-[var(--line)] bg-[var(--surface)] px-2.5 py-2 text-[0.8125rem] shadow-sm"
            style={{ left: hover.x + 12, top: hover.y + 12 }}
            data-testid="space-tip"
          >
            <span className="flex items-center gap-1.5 font-semibold">
              <span
                className="inline-block h-3 w-3 rounded-sm border border-[var(--line)]"
                style={{ background: hover.p.hex }}
              />
              {hover.p.label}
            </span>
            <span className="block font-mono text-[0.6875rem] leading-relaxed text-[var(--muted)]">
              {groupLabel(hover.p.group)} · {hover.p.hex.toUpperCase()}
              <br />L {hover.p.oklab[0].toFixed(3)} · a {hover.p.oklab[1].toFixed(3)} · b{' '}
              {hover.p.oklab[2].toFixed(3)}
              {palette.length ? (
                <>
                  <br />
                  nearest palette colour · distance{' '}
                  {Math.min(...palette.map((c) => distance(c.lab, hover.p.oklab))).toFixed(3)}
                </>
              ) : null}
            </span>
          </div>
        ) : null}
        {webgl !== 'no' ? (
          <p className="pointer-events-none absolute bottom-2.5 left-3 m-0 rounded bg-[color-mix(in_srgb,var(--surface)_80%,transparent)] px-2 py-1 text-xs text-[var(--muted)]">
            Drag to turn · scroll to zoom · hover a point · click to select
          </p>
        ) : null}
      </div>
      {panel ? (
        <aside className="flex min-w-0 flex-col gap-5 overflow-y-auto border-t border-[var(--line)] bg-[var(--panel)] px-5 py-4 md:border-t-0 md:border-l">
          <section>
            <h2 className="mb-2 font-mono text-[0.6875rem] tracking-[1px] text-[var(--muted)] uppercase">
              Collections
            </h2>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Collection">
              {['all', ...groups].map((g) => (
                <button
                  key={g}
                  type="button"
                  role="radio"
                  aria-checked={set === g}
                  onClick={() => setSet(g)}
                  className={`rounded-full border px-2.5 py-1 text-xs font-medium ${set === g ? 'border-[var(--fg)] bg-[var(--fg)] text-[var(--bg)]' : 'border-[var(--line)] bg-[var(--surface)]'}`}
                  data-testid="space-set"
                >
                  {g === 'all' ? `all ${points.length}` : `${groupLabel(g)} ${count(g)}`}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-[var(--muted)]" data-testid="space-shown">
              {shown} values shown{band ? `, ${inBand} within L ±${BAND} of ${l.toFixed(2)}` : ''}.
            </p>
          </section>
          <section>
            <h2 className="mb-2 font-mono text-[0.6875rem] tracking-[1px] text-[var(--muted)] uppercase">
              Lightness band
            </h2>
            <label className="flex items-center gap-2 text-[0.8125rem]">
              <input
                type="checkbox"
                checked={band}
                onChange={(e) => setBand(e.target.checked)}
                data-testid="space-band"
              />{' '}
              Only points near one lightness
            </label>
            <label
              className="mt-2 flex items-center justify-between text-[0.8125rem]"
              htmlFor="space-l"
            >
              <span>L centre</span>
              <span className="font-mono text-xs">{l.toFixed(2)}</span>
            </label>
            <input
              id="space-l"
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={l}
              aria-valuetext={`L ${l.toFixed(2)}`}
              onChange={(e) => {
                setL(Number(e.target.value));
                setBand(true);
              }}
              className="w-full"
            />
            <p className="m-0 mt-1 text-xs text-[var(--muted)]">
              Points further than ±{BAND} L fade back, the same band the wheels use.
            </p>
          </section>
          <section>
            <h2 className="mb-2 font-mono text-[0.6875rem] tracking-[1px] text-[var(--muted)] uppercase">
              Your palette
            </h2>
            <input
              id="space-palette"
              value={paletteText}
              onChange={(e) => setPaletteText(e.target.value)}
              className="field w-full font-mono text-[0.8125rem]"
              aria-label="Palette as hex codes"
              placeholder="#663399 #ffffff"
              data-testid="space-palette"
            />
            <div className="mt-2.5 flex flex-col gap-2" data-testid="space-palette-list">
              {palette.map((c) => {
                const [n] = nearestPoints(points, c.lab, 1, set);
                return <PaletteRow key={c.hex} c={c} near={n} />;
              })}
            </div>
            <p className="m-0 mt-2 text-xs text-[var(--muted)]">
              Each colour is plotted large; its nearest documented record is named with the OKLab
              distance.
            </p>
          </section>
          <section>
            <h2 className="mb-2 font-mono text-[0.6875rem] tracking-[1px] text-[var(--muted)] uppercase">
              Documented relations
            </h2>
            <label className="flex items-center gap-2 text-[0.8125rem]">
              <input
                type="checkbox"
                checked={showEdges}
                onChange={(e) => setShowEdges(e.target.checked)}
              />{' '}
              {edges[0]?.label ?? 'Documented pairs'} ({edges.length})
            </label>
            <p className="m-0 mt-1 text-xs text-[var(--muted)]">
              Lines are drawn only where a record documents the relation. Nothing is linked by
              distance alone.
            </p>
          </section>
          {selected ? (
            <section className="border-t border-[var(--line)] pt-4" data-testid="space-selected">
              <h2 className="mb-2 font-mono text-[0.6875rem] tracking-[1px] text-[var(--muted)] uppercase">
                Selected
              </h2>
              <div className="flex items-center gap-2.5">
                <span
                  className="h-10 w-10 rounded-lg border border-[var(--line)]"
                  style={{ background: selected.hex }}
                />
                <div>
                  <Link href={`/dictionary/${selected.conceptId}`} className="font-semibold">
                    {selected.label}
                  </Link>
                  <div className="font-mono text-[0.6875rem] leading-relaxed text-[var(--muted)]">
                    {groupLabel(selected.group)} · {selected.hex.toUpperCase()}
                    <br />L {selected.oklab[0].toFixed(3)} · a {selected.oklab[1].toFixed(3)} · b{' '}
                    {selected.oklab[2].toFixed(3)}
                  </div>
                </div>
              </div>
              <p className="m-0 mt-2.5 text-xs text-[var(--muted)]">
                Closest documented colours, by OKLab distance.
              </p>
              <ul className="m-0 mt-2 flex list-none flex-col gap-1 p-0">
                {near.map((n) => (
                  <li key={n.id} className="flex items-center gap-2 text-xs">
                    <span
                      className="h-3.5 w-3.5 flex-none rounded-sm border border-[var(--line)]"
                      style={{ background: n.hex }}
                    />
                    <Link href={`/dictionary/${n.conceptId}`}>{n.label}</Link>
                    <span className="text-[var(--muted)]">{groupLabel(n.group)}</span>
                    <span className="ml-auto font-mono text-[0.6875rem] text-[var(--muted)]">
                      {n.distance.toFixed(3)}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn h-8 text-xs"
                  onClick={() => addToPalette(selected.hex)}
                  data-testid="space-add"
                >
                  Add to palette
                </button>
                <button
                  type="button"
                  className="btn h-8 text-xs"
                  onClick={() => lookAt(selected)}
                  disabled={webgl !== 'yes'}
                >
                  Look at it
                </button>
                <Link href={`/dictionary/${selected.conceptId}`} className="btn h-8 text-xs">
                  Open entry
                </Link>
              </div>
            </section>
          ) : null}
        </aside>
      ) : null}
    </div>
  );
}

function PaletteRow({ c, near }: { c: PaletteColour; near?: NamePoint & { distance: number } }) {
  return (
    <div className="grid grid-cols-[28px_1fr] items-start gap-2.5" data-testid="space-palette-row">
      <span
        className="h-7 w-7 rounded-md border border-[var(--line)]"
        style={{ background: c.hex }}
      />
      <div className="min-w-0">
        <div className="font-mono text-xs font-medium">
          {c.hex.toUpperCase()} <span className="text-[var(--muted)]">L {c.lab[0].toFixed(2)}</span>
        </div>
        <div className="text-xs text-[var(--muted)]">
          {near ? (
            <>
              near{' '}
              <Link href={`/dictionary/${near.conceptId}`} className="font-medium text-[var(--fg)]">
                {near.label}
              </Link>{' '}
              · {groupLabel(near.group)} · distance {near.distance.toFixed(3)}
            </>
          ) : (
            'no documented colour in this collection'
          )}
        </div>
      </div>
    </div>
  );
}
