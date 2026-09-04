import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { setupSwagger } from './config/swagger.config';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);

  const allowedOrigins = (process.env.FRONTEND_URL ?? 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim());

  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  setupSwagger(app);

  if (
    !(process.env.SAAT_ALLOWED_HOSTS ?? '').trim() &&
    !(process.env.SAAT_API_URL ?? '').trim()
  ) {
    console.warn(
      'Warning: neither SAAT_ALLOWED_HOSTS nor SAAT_API_URL is set. ' +
        'Every SaatMenu integration request (products, categories, checkout) ' +
        'will fail with 503 until SAAT_ALLOWED_HOSTS lists the trusted SaatMenu ' +
        'API host(s). See .env.example.',
    );
  }

  const port = Number(process.env.PORT ?? 3001);

  await app.listen(port);

  console.log(`API running at http://localhost:${port}`);

  console.log(`Swagger running at http://localhost:${port}/docs`);
}

void bootstrap();
