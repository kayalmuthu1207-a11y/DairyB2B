export interface AppEnv {
  port: number;
  databaseUrl: string;
  jwtAccessSecret: string;
  jwtRefreshSecret: string;
  corsOrigin: string;
  initialAdminEmail: string;
  initialAdminPassword: string;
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

export function validateEnvironment(): AppEnv {
  const missing = requiredEnvKeys.filter((key) => !process.env[key]?.trim());

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(', ')}. Copy .env.example to .env before starting the API.`,
    );
  }

  return {
    port: Number(process.env.PORT),
    databaseUrl: process.env.DATABASE_URL!,
    jwtAccessSecret: process.env.JWT_ACCESS_SECRET!,
    jwtRefreshSecret: process.env.JWT_REFRESH_SECRET!,
    corsOrigin: process.env.CORS_ORIGIN!,
    initialAdminEmail: process.env.INITIAL_ADMIN_EMAIL!,
    initialAdminPassword: process.env.INITIAL_ADMIN_PASSWORD!,
  };
}
