import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { validateEnvironment } from './config/env.validation';

async function bootstrap() {
  const env = validateEnvironment();
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api');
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
  process.exit(1);
});
