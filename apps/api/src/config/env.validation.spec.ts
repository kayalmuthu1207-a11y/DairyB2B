import { describe, expect, it } from 'vitest';
import { validateEnvironment } from './env.validation.js';

function withEnv(overrides: Record<string, string | undefined>, fn: () => ReturnType<typeof validateEnvironment>) {
  const previous = { ...process.env };
  try {
    for (const [key, value] of Object.entries(overrides)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
    return fn();
  } finally {
    process.env = previous;
  }
}

const baseEnv = {
  PORT: '3001',
  DATABASE_URL: 'postgresql://mock_user:mock_pass@localhost:5432/mock_db',
  CORS_ORIGIN: 'https://app.example.test',
  INITIAL_ADMIN_EMAIL: 'admin@example.test',
  INITIAL_ADMIN_PASSWORD: 'SyntheticAdminValue12',
  COOKIE_SECURE: undefined,
  COOKIE_SAME_SITE: undefined,
  TRUST_PROXY: undefined,
};

const strongAccessSecret = 'k9P2mX7qR4vT8wZ1bN6cY3hJ5lD0gS4fQ2aE7uW9';
const strongRefreshSecret = 'm4X8vN2pK6qR1tY5zB9cD3fH7jL0wP4sE8aU2nQ6';

describe('validateEnvironment', () => {
  it('accepts strong distinct JWT secrets in development and production', () => {
    const devEnv = withEnv(
      {
        ...baseEnv,
        NODE_ENV: 'development',
        JWT_ACCESS_SECRET: strongAccessSecret,
        JWT_REFRESH_SECRET: strongRefreshSecret,
      },
      () => validateEnvironment(),
    );
    expect(devEnv.trustProxy).toBe(false);
    expect(devEnv.cookieSecure).toBe(false);

    const prodEnv = withEnv(
      {
        ...baseEnv,
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: strongAccessSecret,
        JWT_REFRESH_SECRET: strongRefreshSecret,
        TRUST_PROXY: '1',
      },
      () => validateEnvironment(),
    );
    expect(prodEnv.trustProxy).toBe(1);
    expect(prodEnv.cookieSecure).toBe(true);
  });

  it('rejects JWT access and refresh secrets shorter than 32 characters', () => {
    expect(() =>
      withEnv(
        {
          ...baseEnv,
          NODE_ENV: 'development',
          JWT_ACCESS_SECRET: 'too-short-access-key',
          JWT_REFRESH_SECRET: strongRefreshSecret,
        },
        () => validateEnvironment(),
      ),
    ).toThrow(/JWT_ACCESS_SECRET must be at least 32 characters long/i);

    expect(() =>
      withEnv(
        {
          ...baseEnv,
          NODE_ENV: 'development',
          JWT_ACCESS_SECRET: strongAccessSecret,
          JWT_REFRESH_SECRET: 'short-refresh',
        },
        () => validateEnvironment(),
      ),
    ).toThrow(/JWT_REFRESH_SECRET must be at least 32 characters long/i);
  });

  it('rejects weak, default, repeated, or identical JWT secrets in production without leaking secret contents', () => {
    const defaultPlaceholder = 'replace-with-a-random-access-secret';
    let caughtMessage = '';
    try {
      withEnv(
        {
          ...baseEnv,
          NODE_ENV: 'production',
          JWT_ACCESS_SECRET: defaultPlaceholder,
          JWT_REFRESH_SECRET: strongRefreshSecret,
        },
        () => validateEnvironment(),
      );
    } catch (error) {
      caughtMessage = error instanceof Error ? error.message : String(error);
    }

    expect(caughtMessage).toMatch(/too weak or uses a default\/example value/i);
    expect(caughtMessage).not.toContain(defaultPlaceholder);

    expect(() =>
      withEnv(
        {
          ...baseEnv,
          NODE_ENV: 'production',
          JWT_ACCESS_SECRET: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
          JWT_REFRESH_SECRET: strongRefreshSecret,
        },
        () => validateEnvironment(),
      ),
    ).toThrow(/too weak/i);

    expect(() =>
      withEnv(
        {
          ...baseEnv,
          NODE_ENV: 'production',
          JWT_ACCESS_SECRET: strongAccessSecret,
          JWT_REFRESH_SECRET: strongAccessSecret,
        },
        () => validateEnvironment(),
      ),
    ).toThrow(/distinct in production/i);
  });

  it('rejects wildcard TRUST_PROXY=true and accepts valid hop counts, presets, and IP/CIDR lists', () => {
    expect(() =>
      withEnv(
        {
          ...baseEnv,
          NODE_ENV: 'production',
          JWT_ACCESS_SECRET: strongAccessSecret,
          JWT_REFRESH_SECRET: strongRefreshSecret,
          TRUST_PROXY: 'true',
        },
        () => validateEnvironment(),
      ),
    ).toThrow(/cannot be set to "true"/i);

    const loopbackEnv = withEnv(
      {
        ...baseEnv,
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: strongAccessSecret,
        JWT_REFRESH_SECRET: strongRefreshSecret,
        TRUST_PROXY: 'loopback',
      },
      () => validateEnvironment(),
    );
    expect(loopbackEnv.trustProxy).toBe('loopback');

    const cidrEnv = withEnv(
      {
        ...baseEnv,
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: strongAccessSecret,
        JWT_REFRESH_SECRET: strongRefreshSecret,
        TRUST_PROXY: '127.0.0.1,10.0.0.0/8',
      },
      () => validateEnvironment(),
    );
    expect(cidrEnv.trustProxy).toEqual(['127.0.0.1', '10.0.0.0/8']);
  });

  it('validates MAILER_MODE, APP_BASE_URL, and SMTP configuration safely', () => {
    expect(() =>
      withEnv(
        {
          ...baseEnv,
          NODE_ENV: 'development',
          JWT_ACCESS_SECRET: strongAccessSecret,
          JWT_REFRESH_SECRET: strongRefreshSecret,
          MAILER_MODE: 'carrier_pigeon',
        },
        () => validateEnvironment(),
      ),
    ).toThrow(/MAILER_MODE must be one of/i);

    expect(() =>
      withEnv(
        {
          ...baseEnv,
          NODE_ENV: 'development',
          JWT_ACCESS_SECRET: strongAccessSecret,
          JWT_REFRESH_SECRET: strongRefreshSecret,
          MAILER_MODE: 'smtp',
          SMTP_HOST: '',
          SMTP_PORT: '587',
          EMAIL_FROM: 'noreply@dairylink.local',
        },
        () => validateEnvironment(),
      ),
    ).toThrow(/SMTP_HOST is required/i);

    expect(() =>
      withEnv(
        {
          ...baseEnv,
          NODE_ENV: 'development',
          JWT_ACCESS_SECRET: strongAccessSecret,
          JWT_REFRESH_SECRET: strongRefreshSecret,
          MAILER_MODE: 'smtp',
          SMTP_HOST: 'localhost',
          SMTP_PORT: '1025',
          EMAIL_FROM: 'noreply@dairylink.local',
          SMTP_USER: 'smtp-user-only',
          SMTP_PASSWORD: '',
        },
        () => validateEnvironment(),
      ),
    ).toThrow(/SMTP_USER and SMTP_PASSWORD/i);

    expect(() =>
      withEnv(
        {
          ...baseEnv,
          NODE_ENV: 'production',
          JWT_ACCESS_SECRET: strongAccessSecret,
          JWT_REFRESH_SECRET: strongRefreshSecret,
          APP_BASE_URL: 'http://insecure.example.com',
        },
        () => validateEnvironment(),
      ),
    ).toThrow(/APP_BASE_URL must use https:\/\/ in production/i);

    expect(() =>
      withEnv(
        {
          ...baseEnv,
          NODE_ENV: 'production',
          JWT_ACCESS_SECRET: strongAccessSecret,
          JWT_REFRESH_SECRET: strongRefreshSecret,
          MAILER_MODE: 'smtp',
          APP_BASE_URL: 'https://dairylink.example.com',
          EMAIL_FROM: 'noreply@dairylink.example.com',
          SMTP_HOST: 'smtp.example.com',
          SMTP_PORT: '587',
        },
        () => validateEnvironment(),
      ),
    ).toThrow(/SMTP_USER and SMTP_PASSWORD are required when MAILER_MODE=smtp in production/i);

    const validProdSmtp = withEnv(
      {
        ...baseEnv,
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: strongAccessSecret,
        JWT_REFRESH_SECRET: strongRefreshSecret,
        MAILER_MODE: 'smtp',
        APP_BASE_URL: 'https://dairylink.example.com/',
        EMAIL_FROM: 'DairyLink <noreply@dairylink.example.com>',
        SMTP_HOST: 'smtp.example.com',
        SMTP_PORT: '587',
        SMTP_USER: 'mailer-user',
        SMTP_PASSWORD: 'SyntheticSmtpPassValue1',
      },
      () => validateEnvironment(),
    );
    expect(validProdSmtp.mailer).toEqual({
      mode: 'smtp',
      appBaseUrl: 'https://dairylink.example.com',
      emailFrom: 'DairyLink <noreply@dairylink.example.com>',
      smtpHost: 'smtp.example.com',
      smtpPort: 587,
      smtpSecure: false,
      smtpUser: 'mailer-user',
      smtpPassword: 'SyntheticSmtpPassValue1',
    });
  });

  it('validates optional demo login configuration and rejects admin email collisions or weak passwords', () => {
    const disabledDemo = withEnv(
      {
        ...baseEnv,
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: strongAccessSecret,
        JWT_REFRESH_SECRET: strongRefreshSecret,
      },
      () => validateEnvironment(),
    );
    expect(disabledDemo.demo.enabled).toBe(false);

    expect(() =>
      withEnv(
        {
          ...baseEnv,
          NODE_ENV: 'production',
          JWT_ACCESS_SECRET: strongAccessSecret,
          JWT_REFRESH_SECRET: strongRefreshSecret,
          DEMO_LOGIN_ENABLED: 'true',
          DEMO_MANUFACTURER_EMAIL: baseEnv.INITIAL_ADMIN_EMAIL,
          DEMO_MANUFACTURER_PASSWORD: 'SyntheticDemoMfgPass1',
          DEMO_RETAILER_EMAIL: 'demo.retailer@dairylink.demo',
          DEMO_RETAILER_PASSWORD: 'SyntheticDemoRetPass1',
        },
        () => validateEnvironment(),
      ),
    ).toThrow(/separate from INITIAL_ADMIN_EMAIL/i);

    expect(() =>
      withEnv(
        {
          ...baseEnv,
          NODE_ENV: 'production',
          JWT_ACCESS_SECRET: strongAccessSecret,
          JWT_REFRESH_SECRET: strongRefreshSecret,
          DEMO_LOGIN_ENABLED: 'true',
          DEMO_MANUFACTURER_EMAIL: 'demo.manufacturer@dairylink.demo',
          DEMO_MANUFACTURER_PASSWORD: 'replace-with-demo-pass1',
          DEMO_RETAILER_EMAIL: 'demo.retailer@dairylink.demo',
          DEMO_RETAILER_PASSWORD: 'SyntheticDemoRetPass1',
        },
        () => validateEnvironment(),
      ),
    ).toThrow(/too weak/i);

    const enabledDemo = withEnv(
      {
        ...baseEnv,
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: strongAccessSecret,
        JWT_REFRESH_SECRET: strongRefreshSecret,
        DEMO_LOGIN_ENABLED: 'true',
        DEMO_MANUFACTURER_EMAIL: 'Demo.Mfg@DairyLink.Demo',
        DEMO_MANUFACTURER_PASSWORD: 'SyntheticMfgPreview91!',
        DEMO_RETAILER_EMAIL: 'Demo.Ret@DairyLink.Demo',
        DEMO_RETAILER_PASSWORD: 'SyntheticRetPreview92!',
      },
      () => validateEnvironment(),
    );
    expect(enabledDemo.demo.enabled).toBe(true);
    expect(enabledDemo.demo.manufacturerEmail).toBe('demo.mfg@dairylink.demo');
    expect(enabledDemo.demo.retailerEmail).toBe('demo.ret@dairylink.demo');
  });
});
