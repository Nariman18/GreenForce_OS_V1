import { z } from 'zod';
import { databaseUrl } from './database-url.js';

const booleanFlag = z
  .enum(['true', 'false', '1', '0'])
  .transform((value) => value === 'true' || value === '1');

export const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().positive().default(4000),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(8),
  COOKIE_SECURE: booleanFlag.default(false),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:3000')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
  DEMO_MODE: booleanFlag.default(false),
  DEMO_USER_EMAIL: z.email().default('demo@greenforce.dev'),
  DEMO_USER_PASSWORD: z.string().min(8).optional(),
  UPLOAD_DIR: z.string().default('./uploads'),
  SWAGGER_ENABLED: booleanFlag.default(true),
  /** Public web origin, used in passport share links and verification URLs. */
  PUBLIC_APP_URL: z.url().default('http://localhost:3000'),

  /** EPREL public API (EU energy-label product database). Single-model lookup needs no key. */
  EPREL_API_URL: z.url().default('https://eprel.ec.europa.eu/api'),
  /** Optional EPREL API key (requested from the European Commission) — enables search endpoints. */
  EPREL_API_KEY: z.string().min(1).optional(),
  EXTERNAL_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60_000).default(10_000),

  /**
   * EcoVadis API (licensed). Without credentials no ratings are fetched and suppliers show as "Not rated".
   * Endpoint paths come with the API licence documentation; the defaults below are placeholders to confirm.
   */
  ECOVADIS_API_URL: z.url().optional(),
  ECOVADIS_USERNAME: z.string().min(1).optional(),
  ECOVADIS_PASSWORD: z.string().min(1).optional(),
  ECOVADIS_TOKEN_PATH: z.string().startsWith('/').default('/EVToken'),
  ECOVADIS_SCORECARD_PATH: z.string().includes('{id}').default('/v2.0/api/scorecards/{id}'),

  /**
   * Passport seal. SEAL_PRIVATE_KEY is an Ed25519 PKCS#8 PEM (advanced electronic seal under GreenForce's own key).
   * Without it a development key is derived from JWT_SECRET and a warning is logged.
   */
  SEAL_PRIVATE_KEY: z.string().min(1).optional(),
  SEAL_KEY_ID: z.string().min(1).optional(),
  /** Qualified seal via a QTSP's Cloud Signature Consortium (CSC) API v2. All four are needed to enable it. */
  QTSP_CSC_URL: z.url().optional(),
  QTSP_CLIENT_ID: z.string().min(1).optional(),
  QTSP_CLIENT_SECRET: z.string().min(1).optional(),
  QTSP_CREDENTIAL_ID: z.string().min(1).optional(),
  QTSP_PROVIDER_NAME: z.string().min(1).default('QTSP'),
});

export type AppConfig = z.infer<typeof EnvSchema> & { DATABASE_URL: string };

export const APP_CONFIG = Symbol('APP_CONFIG');

/** Parses process.env once; fails fast with a readable message instead of booting misconfigured. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const result = EnvSchema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues.map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Invalid environment configuration:\n${problems.join('\n')}`);
  }
  return { ...result.data, DATABASE_URL: databaseUrl(env) };
}

/** Marker shared with backend/.env.example so a forgotten development secret is visible in the logs. */
export const isDevelopmentSecret = (secret: string) => secret.startsWith('dev-only-');
