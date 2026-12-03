export const metadata = { title: 'Your account', robots: { index: false, follow: false } };
import { KEY_LIMITS } from '@sca/db';
import Link from 'next/link';
import { Toolbar } from '@/components/toolbar';
import { redirect } from 'next/navigation';
import { signOut } from '@/auth';
import { ApiKeys } from '@/components/api-keys';
import { DeleteAccount } from '@/components/delete-account';
import { currentUser } from '@/lib/current-user';
import { siteUrl } from '@/lib/site';

export const dynamic = 'force-dynamic';

/** Account page: what the app holds for this user, the keys that act as them, export and deletion. */
export default async function Account() {
  const user = await currentUser();
  if (!user) redirect('/');
  const projects = await user.data.projects.list();
  const count = async (name: string) => {
    const p = projects.find((x) => x.name === name);
    return p ? (await user.data.projects.versions(p.id)).length : 0;
  };
  const palettes = await count('Saved palettes');
  const colours = await count('Saved colours');
  const keys = (await user.data.keys.list()).map((k) => ({
    id: k.id,
    name: k.name,
    prefix: k.prefix,
    createdAt: k.createdAt.toISOString(),
    lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
    revokedAt: k.revokedAt?.toISOString() ?? null,
    monthCount: k.monthWindow === new Date().toISOString().slice(0, 7) ? k.monthCount : 0,
    writes: k.writes,
  }));
  const origin = siteUrl.origin;
  return (
    <>
      <Toolbar />
      <main id="main" className="flex max-w-[640px] flex-col gap-10 px-5 sm:px-12 pt-10 pb-16">
        <section className="flex flex-col gap-2">
          <h1 className="text-[1.75rem] font-bold tracking-[-0.3px]">Your account</h1>
          <p className="text-[var(--muted)]">{user.email}</p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-xs tracking-[1px] text-[var(--muted)] uppercase">
            Kept on this server
          </h2>
          <p className="text-[0.9375rem]">
            {palettes} saved {palettes === 1 ? 'palette' : 'palettes'} and {colours} saved{' '}
            {colours === 1 ? 'colour' : 'colours'}, in the{' '}
            <Link href="/library" className="underline underline-offset-2">
              Library
            </Link>
            , and your choice of light or dark. Nothing else: no history, no ratings, no tracking.
          </p>
          <p>
            <a href="/api/account/export" className="btn">
              Download everything as JSON
            </a>
          </p>
        </section>

        <section className="flex flex-col gap-3" id="keys">
          <h2 className="text-xs tracking-[1px] text-[var(--muted)] uppercase">API keys</h2>
          <p className="text-[0.9375rem]">
            A key lets a script or an agent use the API as you. Each key has its own name and quota
            and can be revoked at any time. Every key reads the records, measures colours and reads
            your Library. A key made with “May save to the Library” can also save palettes and
            colours and move them to the Deleted list; nothing is removed for good except by you, on
            the Library page.
          </p>
          <ApiKeys keys={keys} limits={KEY_LIMITS} now={Date.now()} />
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-xs tracking-[1px] text-[var(--muted)] uppercase">Use a key</h2>
          <p className="text-[0.9375rem]">
            Send it as a bearer token. This call answers with the key’s name and what it has used of
            its quota, so a script can check its key before doing anything else:
          </p>
          <pre
            tabIndex={0}
            className="overflow-x-auto rounded-lg border border-[var(--line)] bg-[var(--panel)] p-3 font-mono text-[0.78125rem] leading-relaxed"
          >
            {`curl ${origin}/api/key \\\n  -H "Authorization: Bearer sc_live_…"`}
          </pre>
        </section>

        <section className="flex flex-col gap-3" id="mcp">
          <h2 className="text-xs tracking-[1px] text-[var(--muted)] uppercase">Connect an agent</h2>
          <p className="text-[0.9375rem]">
            The MCP server takes the same header. It measures colours, checks palettes, draws
            palettes from measurable requirements, reads the records with their sources and reads
            your Library; with a key that may save, it also saves to it. Each request counts one
            call. In Claude Code:
          </p>
          <pre
            tabIndex={0}
            className="overflow-x-auto rounded-lg border border-[var(--line)] bg-[var(--panel)] p-3 font-mono text-[0.78125rem] leading-relaxed"
          >
            {`claude mcp add --transport http supercolour ${origin}/api/mcp \\\n  --header "Authorization: Bearer sc_live_…"`}
          </pre>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-xs tracking-[1px] text-[var(--muted)] uppercase">Account</h2>
          <div className="flex flex-wrap items-center gap-3">
            <DeleteAccount />
            <form
              action={async () => {
                'use server';
                await signOut({ redirectTo: '/' });
              }}
            >
              <button type="submit" className="btn">
                Sign out
              </button>
            </form>
          </div>
          <p className="text-sm text-[var(--muted)]">
            Deleting removes every row this account owns, keys included, at once and for good.
          </p>
        </section>
      </main>
    </>
  );
}
