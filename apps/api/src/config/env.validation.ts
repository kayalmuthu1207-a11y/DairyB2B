export type CookieSameSite = 'lax' | 'strict' | 'none';
export type TrustProxySetting = false | number | string | string[];
export type MailerMode = 'smtp' | 'log' | 'disabled';

export interface MailerEnv {
  mode: MailerMode;
  appBaseUrl: string;
  emailFrom: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPassword: string;
}

export interface DemoEnv {
  enabled: boolean;
  manufacturerEmail: string;
  manufacturerPassword: string;
  retailerEmail: string;
  retailerPassword: string;
}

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
  mailer: MailerEnv;
  demo: DemoEnv;
}

const requiredEnvKeys = [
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

export function isValidEmailFrom(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  const bracketMatch = trimmed.match(/^.+<([^<>]+)>$/);
  const addr = (bracketMatch ? bracketMatch[1] : trimmed).trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr);
}

export function validateMailerEnvironment(nodeEnv: string, corsOrigin: string): MailerEnv {
  const rawMode = process.env.MAILER_MODE?.trim().toLowerCase();
  let mode: MailerMode = 'disabled';
  if (rawMode) {
    if (rawMode !== 'smtp' && rawMode !== 'log' && rawMode !== 'disabled') {
      throw new Error('MAILER_MODE must be one of "smtp", "log", or "disabled".');
    }
    mode = rawMode;
  }

  const explicitAppBaseUrl = process.env.APP_BASE_URL?.trim();
  if (nodeEnv === 'production' && mode === 'smtp' && !explicitAppBaseUrl) {
    throw new Error('APP_BASE_URL is required when MAILER_MODE=smtp in production.');
  }

  const candidateBaseUrl = explicitAppBaseUrl || corsOrigin.trim();
  let parsedBaseUrl: URL;
  try {
    parsedBaseUrl = new URL(candidateBaseUrl);
  } catch {
    throw new Error('APP_BASE_URL must be a valid HTTP or HTTPS URL.');
  }
  if (parsedBaseUrl.protocol !== 'http:' && parsedBaseUrl.protocol !== 'https:') {
    throw new Error('APP_BASE_URL must use http:// or https://.');
  }
  if (nodeEnv === 'production' && parsedBaseUrl.protocol !== 'https:') {
    throw new Error('APP_BASE_URL must use https:// in production.');
  }
  const appBaseUrl = parsedBaseUrl.toString().replace(/\/+$/, '');

  const rawPort = process.env.SMTP_PORT?.trim();
  let smtpPort = 1025;
  if (rawPort) {
    smtpPort = Number(rawPort);
    if (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535) {
      throw new Error('SMTP_PORT must be a valid TCP port number between 1 and 65535.');
    }
  } else if (mode === 'smtp') {
    throw new Error('SMTP_PORT is required when MAILER_MODE=smtp.');
  }

  const rawSecure = process.env.SMTP_SECURE?.trim().toLowerCase();
  let smtpSecure = smtpPort === 465;
  if (rawSecure === 'true') {
    smtpSecure = true;
  } else if (rawSecure === 'false') {
    smtpSecure = false;
  } else if (rawSecure !== undefined && rawSecure !== '') {
    throw new Error('SMTP_SECURE must be either "true" or "false" when specified.');
  }

  const smtpHost = process.env.SMTP_HOST?.trim() ?? '';
  const emailFrom = process.env.EMAIL_FROM?.trim() ?? '';
  const smtpUser = process.env.SMTP_USER?.trim() ?? '';
  const smtpPassword = process.env.SMTP_PASSWORD ?? '';

  if ((smtpUser && !smtpPassword.trim()) || (!smtpUser && smtpPassword.trim())) {
    throw new Error('SMTP_USER and SMTP_PASSWORD must both be set when configuring SMTP authentication.');
  }

  if (mode === 'smtp') {
    if (!smtpHost) {
      throw new Error('SMTP_HOST is required when MAILER_MODE=smtp.');
    }
    if (!isValidEmailFrom(emailFrom)) {
      throw new Error('EMAIL_FROM must be a valid email address when MAILER_MODE=smtp.');
    }
    if (nodeEnv === 'production' && (!smtpUser || !smtpPassword.trim())) {
      throw new Error('SMTP_USER and SMTP_PASSWORD are required when MAILER_MODE=smtp in production.');
    }
  }

  return {
    mode,
    appBaseUrl,
    emailFrom,
    smtpHost,
    smtpPort,
    smtpSecure,
    smtpUser,
    smtpPassword,
  };
}

const DEMO_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateDemoPassword(
  name: 'DEMO_MANUFACTURER_PASSWORD' | 'DEMO_RETAILER_PASSWORD',
  raw: string,
  nodeEnv: string,
): string {
  if (raw.length < 12 || raw.length > 72 || !/[A-Za-z]/.test(raw) || !/[0-9]/.test(raw)) {
    throw new Error(`${name} must be 12-72 characters with at least one letter and one number when DEMO_LOGIN_ENABLED=true.`);
  }
  if (nodeEnv === 'production') {
    const lower = raw.toLowerCase();
    const matchesWeakFragment = WEAK_SECRET_FRAGMENTS.some((fragment) => lower.includes(fragment));
    const uniqueChars = new Set(raw).size;
    if (matchesWeakFragment || uniqueChars < 8) {
      throw new Error(
        `${name} is too weak or uses a default/example value for production.`,
      );
    }
  }
  return raw;
}

export function validateDemoEnvironment(nodeEnv: string, initialAdminEmail: string): DemoEnv {
  const rawEnabled = process.env.DEMO_LOGIN_ENABLED?.trim().toLowerCase();
  if (rawEnabled !== undefined && rawEnabled !== '' && rawEnabled !== 'true' && rawEnabled !== 'false') {
    throw new Error('DEMO_LOGIN_ENABLED must be either "true" or "false" when specified.');
  }

  const enabled = rawEnabled === 'true';
  if (!enabled) {
    return {
      enabled: false,
      manufacturerEmail: '',
      manufacturerPassword: '',
      retailerEmail: '',
      retailerPassword: '',
    };
  }

  const manufacturerEmail = (process.env.DEMO_MANUFACTURER_EMAIL ?? '').trim().toLowerCase();
  const retailerEmail = (process.env.DEMO_RETAILER_EMAIL ?? '').trim().toLowerCase();
  const manufacturerPassword = process.env.DEMO_MANUFACTURER_PASSWORD ?? '';
  const retailerPassword = process.env.DEMO_RETAILER_PASSWORD ?? '';

  if (!DEMO_EMAIL_REGEX.test(manufacturerEmail)) {
    throw new Error('DEMO_MANUFACTURER_EMAIL must be a valid email address when DEMO_LOGIN_ENABLED=true.');
  }
  if (!DEMO_EMAIL_REGEX.test(retailerEmail)) {
    throw new Error('DEMO_RETAILER_EMAIL must be a valid email address when DEMO_LOGIN_ENABLED=true.');
  }

  const normalizedAdmin = initialAdminEmail.trim().toLowerCase();
  if (manufacturerEmail === normalizedAdmin || retailerEmail === normalizedAdmin) {
    throw new Error('Demo account emails must be separate from INITIAL_ADMIN_EMAIL.');
  }
  if (manufacturerEmail === retailerEmail) {
    throw new Error('DEMO_MANUFACTURER_EMAIL and DEMO_RETAILER_EMAIL must be distinct.');
  }

  validateDemoPassword('DEMO_MANUFACTURER_PASSWORD', manufacturerPassword, nodeEnv);
  validateDemoPassword('DEMO_RETAILER_PASSWORD', retailerPassword, nodeEnv);

  return {
    enabled: true,
    manufacturerEmail,
    manufacturerPassword,
    retailerEmail,
    retailerPassword,
  };
}

export function validateEnvironment(): AppEnv {
  // Prefer the connected Neon pool for the dedicated feature Preview.
  if (process.env.VERCEL_ENV === 'preview' &&
      process.env.VERCEL_GIT_COMMIT_REF === 'fix/stabilize-marketplace' &&
      process.env.NEON_PROJECT_ID && process.env.POSTGRES_PRISMA_URL) {
    process.env.DATABASE_URL = process.env.POSTGRES_PRISMA_URL;
  }
  const missing = requiredEnvKeys.filter((key) => !process.env[key]?.trim());

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(', ')}. Copy .env.example to .env before starting the API.`,
    );
  }

  const nodeEnv = process.env.NODE_ENV?.trim() || 'development';
  const port = Number(process.env.PORT || '3001');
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
  if (nodeEnv === 'production') {
    if (!cookieSecure) throw new Error('COOKIE_SECURE must be true in production.');
    const origin = new URL(process.env.CORS_ORIGIN!);
    if (origin.protocol !== 'https:' || origin.origin !== process.env.CORS_ORIGIN ||
        ['localhost', '127.0.0.1'].includes(origin.hostname)) {
      throw new Error('CORS_ORIGIN must be an HTTPS origin without a path in production.');
    }
    const password = process.env.INITIAL_ADMIN_PASSWORD!;
    if (password.length < 16 || WEAK_SECRET_FRAGMENTS.some((fragment) => password.toLowerCase().includes(fragment))) {
      throw new Error('INITIAL_ADMIN_PASSWORD must be a strong unique value of at least 16 characters in production.');
    }
  }
  if (cookieSameSite === 'none' && !cookieSecure) {
    throw new Error('COOKIE_SECURE must be true when COOKIE_SAME_SITE is set to "none".');
  }

  const trustProxy = parseTrustProxy();
  const mailer = validateMailerEnvironment(nodeEnv, process.env.CORS_ORIGIN!);
  const demo = validateDemoEnvironment(nodeEnv, process.env.INITIAL_ADMIN_EMAIL!);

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
    mailer,
    demo,
  };
}
