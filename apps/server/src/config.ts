import { z } from 'zod';

const optionalText = z
  .string()
  .optional()
  .transform((value) => (value === '' ? undefined : value));

const environmentSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().default('127.0.0.1'),
    PORT: z.coerce.number().int().min(0).default(3000),
    APP_ORIGIN: z.url(),
    DATABASE_URL: z.string().min(1),
    AUTH_SECRET: z.string().min(32, 'needs at least 32 characters'),
    GOOGLE_CLIENT_ID: optionalText,
    GOOGLE_CLIENT_SECRET: optionalText,
    GITHUB_CLIENT_ID: optionalText,
    GITHUB_CLIENT_SECRET: optionalText,
    DEV_SIGN_IN: z.stringbool().default(false),
  })
  .refine((env) => !(env.DEV_SIGN_IN && env.NODE_ENV === 'production'), {
    path: ['DEV_SIGN_IN'],
    error: 'must be off when NODE_ENV is production',
  });

export interface ProviderCredentials {
  clientId: string;
  clientSecret: string;
}

export interface Config {
  host: string;
  port: number;
  appOrigin: string;
  databaseUrl: string;
  authSecret: string;
  google: ProviderCredentials | null;
  github: ProviderCredentials | null;
  developmentSignIn: boolean;
}

/** Reads settings once, at start. Throws a message that names every setting that is wrong. */
export function loadConfig(environment: Record<string, string | undefined>): Config {
  const parsed = environmentSchema.safeParse(environment);
  if (!parsed.success) {
    const problems = parsed.error.issues.map(
      (issue) => `  ${issue.path.join('.')}: ${issue.message}`,
    );
    throw new Error(`Settings are missing or wrong. Check .env:\n${problems.join('\n')}`);
  }
  const env = parsed.data;
  return {
    host: env.HOST,
    port: env.PORT,
    appOrigin: new URL(env.APP_ORIGIN).origin,
    databaseUrl: env.DATABASE_URL,
    authSecret: env.AUTH_SECRET,
    google: credentials(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET),
    github: credentials(env.GITHUB_CLIENT_ID, env.GITHUB_CLIENT_SECRET),
    developmentSignIn: env.DEV_SIGN_IN,
  };
}

function credentials(clientId?: string, clientSecret?: string): ProviderCredentials | null {
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}
