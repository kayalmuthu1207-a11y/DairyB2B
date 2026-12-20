export type CookieSameSite = 'lax' | 'strict' | 'none';
export type TrustProxySetting = false | number | string | string[];

export interface AppEnv {
  nodeEnv: string;
  port: number;
  databaseUrl: string;
  jwtAccessSecret: string;
  jwtRefreshSecret: string;
  corsOrigin: string;
  initialAdminEmail: string;
  initialAdminPassword: string;
  cookieSecure: boolean;
  cookieSameSite: CookieSameSite;
  trustProxy: TrustProxySetting;
}

const requiredEnvKeys = [
  'PORT',
  'DATABASE_URL',
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
  'CORS_ORIGIN',
  'INITIAL_ADMIN_EMAIL',
  'INITIAL_ADMIN_PASSWORD',
] as const;

const WEAK_SECRET_FRAGMENTS = [
  'replace-with-',
  'changeme',
  'change-me',
  'change_this',
  'example',
  'sample',
  'default-secret',
  'dev-secret',
  'test-secret',
  'local-secret',
  'your-secret',
  'jwt-secret',
  'password',
  '123456',
  'qwerty',
  'dairylink',
] as const;

const TRUST_PROXY_PRESETS = new Set(['loopback', 'linklocal', 'uniquelocal']);

function validateJwtSecret(name: 'JWT_ACCESS_SECRET' | 'JWT_REFRESH_SECRET', raw: string, nodeEnv: string): string {
  const secret = raw.trim();
  if (secret.length < 32) {
    throw new Error(`${name} must be at least 32 characters long.`);
  }

  if (nodeEnv === 'production') {
    const lower = secret.toLowerCase();
    const matchesWeakFragment = WEAK_SECRET_FRAGMENTS.some((fragment) => lower.includes(fragment));
    const uniqueChars = new Set(secret).size;
    if (matchesWeakFragment || uniqueChars < 8) {
      throw new Error(
        `${name} is too weak or uses a default/example value for production. Configure a high-entropy random secret (minimum 32 characters).`,
      );
    }
  }

  return secret;
}

function parseTrustProxy(): TrustProxySetting {
  const raw = process.env.TRUST_PROXY?.trim();
  if (!raw || raw.toLowerCase() === 'false' || raw === '0') {
    return false;
  }

  if (raw.toLowerCase() === 'true') {
    throw new Error(
      'TRUST_PROXY cannot be set to "true" because trusting all proxies allows client IP spoofing. Use a hop count (e.g. "1"), a preset ("loopback", "linklocal", "uniquelocal"), or comma-separated proxy IPs/CIDRs.',
    );
  }

  if (/^\d+$/.test(raw)) {
    const hops = Number(raw);
    if (!Number.isInteger(hops) || hops < 1 || hops > 10) {
      throw new Error('TRUST_PROXY hop count must be an integer between 1 and 10.');
    }
    return hops;
  }

  const lower = raw.toLowerCase();
  if (TRUST_PROXY_PRESETS.has(lower)) {
    return lower;
  }

  const entries = raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  if (entries.length === 0 || entries.some((entry) => !/^[0-9a-fA-F:.]+(\/\d{1,3})?$/.test(entry))) {
    throw new Error(
      'TRUST_PROXY must be "false", a hop count (1-10), "loopback", "linklocal", "uniquelocal", or comma-separated IP/CIDR addresses.',
    );
  }
  return entries.length === 1 ? entries[0] : entries;
}

function parseCookieSecure(nodeEnv: string): boolean {
  const raw = process.env.COOKIE_SECURE?.trim().toLowerCase();
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (raw !== undefined && raw !== '') {
    throw new Error('COOKIE_SECURE must be either "true" or "false" when specified.');
  }
  return nodeEnv === 'production';
}

function parseCookieSameSite(): CookieSameSite {
  const raw = process.env.COOKIE_SAME_SITE?.trim().toLowerCase();
  if (!raw) return 'lax';
  if (raw === 'lax' || raw === 'strict' || raw === 'none') {
    return raw;
  }
  throw new Error('COOKIE_SAME_SITE must be one of "lax", "strict", or "none".');
}

export function validateEnvironment(): AppEnv {
  const missing = requiredEnvKeys.filter((key) => !process.env[key]?.trim());

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(', ')}. Copy .env.example to .env before starting the API.`,
    );
  }

  const nodeEnv = process.env.NODE_ENV?.trim() || 'development';
  const port = Number(process.env.PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be a valid TCP port number between 1 and 65535.');
  }

  const jwtAccessSecret = validateJwtSecret('JWT_ACCESS_SECRET', process.env.JWT_ACCESS_SECRET!, nodeEnv);
  const jwtRefreshSecret = validateJwtSecret('JWT_REFRESH_SECRET', process.env.JWT_REFRESH_SECRET!, nodeEnv);
  if (nodeEnv === 'production' && jwtAccessSecret === jwtRefreshSecret) {
    throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct in production.');
  }

  const cookieSameSite = parseCookieSameSite();
  const cookieSecure = parseCookieSecure(nodeEnv);
  if (cookieSameSite === 'none' && !cookieSecure) {
    throw new Error('COOKIE_SECURE must be true when COOKIE_SAME_SITE is set to "none".');
  }

  const trustProxy = parseTrustProxy();

  return {
    nodeEnv,
    port,
    databaseUrl: process.env.DATABASE_URL!,
    jwtAccessSecret,
    jwtRefreshSecret,
    corsOrigin: process.env.CORS_ORIGIN!,
    initialAdminEmail: process.env.INITIAL_ADMIN_EMAIL!,
    initialAdminPassword: process.env.INITIAL_ADMIN_PASSWORD!,
    cookieSecure,
    cookieSameSite,
    trustProxy,
  };
}
