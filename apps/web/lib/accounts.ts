import { EMAIL_PROVIDER, GOOGLE } from '@/auth';

const development = process.env.NODE_ENV !== 'production';
/** The embedded database on this machine: DATABASE_URL unset (the default) or a `pglite://` URL. */
const embeddedDatabase = !process.env.DATABASE_URL || process.env.DATABASE_URL.startsWith('pglite://');

/**
 * The fixed development user, `local@localhost`: only under `next dev`, with AUTH_DISABLED=1, and only on the
 * embedded database, so it can never be written into Neon or any other shared Postgres.
 */
export const LOCAL_USER = development && process.env.AUTH_DISABLED === '1' && embeddedDatabase;

if (development && process.env.AUTH_DISABLED === '1' && !embeddedDatabase)
  console.warn(
    'AUTH_DISABLED=1 is ignored: DATABASE_URL names a shared Postgres. The local user only exists on the embedded database (leave DATABASE_URL unset).',
  );

/**
 * Whether people can sign in on this server. True when a sign-in method is configured, or in
 * development with the local user or the browser tests' test login. When false, the Library lives in the
 * browser and nothing in the interface mentions accounts.
 */
export const ACCOUNTS =
  GOOGLE ||
  EMAIL_PROVIDER !== null ||
  LOCAL_USER ||
  (development && process.env.AUTH_TEST_LOGIN === '1');
