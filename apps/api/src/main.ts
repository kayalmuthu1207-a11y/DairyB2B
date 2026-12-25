import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmetModule, { type HelmetOptions } from 'helmet';
import type { RequestHandler } from 'express';
import { AppModule } from './app.module.js';
import { validateEnvironment } from './config/env.validation.js';
import { enforceCookieOrigin } from './common/cookie-origin.js';

// Helmet's ESM default is callable, but its CommonJS declarations can be
// interpreted as a namespace under NodeNext on some build hosts.
const helmet = helmetModule as unknown as (options?: HelmetOptions) => RequestHandler;

async function bootstrap() {
  const env = validateEnvironment();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { abortOnError: false });
  app.useBodyParser('json', { limit: '1mb' });
  if (env.nodeEnv === 'production') app.use(enforceCookieOrigin(env.corsOrigin));

  if (env.trustProxy !== false) {
    app.set('trust proxy', env.trustProxy);
  }

  // Disable restrictive API CSP so separate/proxied SPA frontends and file previews continue working,
  // while keeping nosniff, frameguard, HSTS, referrer-policy, and X-Powered-By removal active.
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.enableCors({
    origin: env.corsOrigin,
    credentials: true,
  });

  await app.listen(env.port, () => {
    Logger.log(`DairyLink API is running on http://localhost:${env.port}/api`);
  });
}

bootstrap().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  Logger.error(`Unable to start DairyLink API: ${message}`);
  throw error;
});
