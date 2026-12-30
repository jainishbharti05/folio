import { z } from 'zod';
import type { ObjectStoreConfig } from './images/object-store';

const optionalText = z
  .string()
  .optional()
  .transform((value) => (value === '' ? undefined : value));

const environmentSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().default('127.0.0.1'),
    PORT: z.coerce.number().int().min(0).default(3000),
    TRUST_PROXY: z.stringbool().default(false),
    APP_ORIGIN: z.url(),
    DATABASE_URL: z.string().min(1),
    REDIS_URL: optionalText,
    AUTH_SECRET: z.string().min(32, 'needs at least 32 characters'),
    GOOGLE_CLIENT_ID: optionalText,
    GOOGLE_CLIENT_SECRET: optionalText,
    GITHUB_CLIENT_ID: optionalText,
    GITHUB_CLIENT_SECRET: optionalText,
    DEV_SIGN_IN: z.stringbool().default(false),
    DEV_SIGN_IN_PASSWORD: optionalText,
    VAPID_PUBLIC_KEY: optionalText,
    VAPID_PRIVATE_KEY: optionalText,
    VAPID_SUBJECT: optionalText,
    DEV_PUSH_SERVICE: optionalText,
    S3_ENDPOINT: optionalText,
    S3_BUCKET: optionalText,
    S3_ACCESS_KEY: optionalText,
    S3_SECRET_KEY: optionalText,
    BLOB_READ_WRITE_TOKEN: optionalText,
  })
  .refine((env) => !(env.DEV_SIGN_IN && env.NODE_ENV === 'production'), {
    path: ['DEV_SIGN_IN'],
    error: 'must be off when NODE_ENV is production',
  })
  .refine(
    (env) =>
      !env.DEV_SIGN_IN || isLocal(env.APP_ORIGIN) || (env.DEV_SIGN_IN_PASSWORD?.length ?? 0) >= 12,
    {
      path: ['DEV_SIGN_IN_PASSWORD'],
      error: 'needs at least 12 characters when APP_ORIGIN can be reached from other devices',
    },
  )
  .refine((env) => !(env.DEV_PUSH_SERVICE && env.NODE_ENV === 'production'), {
    path: ['DEV_PUSH_SERVICE'],
    error: 'must be empty when NODE_ENV is production',
  })
  .refine((env) => !env.VAPID_PRIVATE_KEY || (env.VAPID_PUBLIC_KEY && env.VAPID_SUBJECT), {
    path: ['VAPID_PRIVATE_KEY'],
    error: 'needs VAPID_PUBLIC_KEY and VAPID_SUBJECT too',
  })
  .refine((env) => !env.S3_ENDPOINT || (env.S3_BUCKET && env.S3_ACCESS_KEY && env.S3_SECRET_KEY), {
    path: ['S3_ENDPOINT'],
    error: 'needs S3_BUCKET, S3_ACCESS_KEY and S3_SECRET_KEY too',
  });

export interface PushConfig {
  publicKey: string;
  privateKey: string;
  /** A mailto: or https: address where a push service can reach whoever runs this server. */
  subject: string;
  /** A stand-in for the push services of browsers, for tests. */
  extraOrigin?: string | undefined;
}

export interface ProviderCredentials {
  clientId: string;
  clientSecret: string;
}

export interface Config {
  host: string;
  port: number;
  /**
   * Takes the address of a visitor from what the proxy in front says. Only for a server that
   * nobody can reach past that proxy, or visitors could claim any address.
   */
  trustProxy: boolean;
  appOrigin: string;
  databaseUrl: string;
  /** Connects servers that run side by side. Null means that there is only one. */
  redisUrl: string | null;
  authSecret: string;
  google: ProviderCredentials | null;
  github: ProviderCredentials | null;
  developmentSignIn: boolean;
  /** Asked for by development sign-in. Null while only this computer can reach the app. */
  developmentPassword: string | null;
  /** Null means that reminders can't reach devices. The rest of the app works without. */
  push: PushConfig | null;
  /** Where images are kept. Null means that they stay on the device that adds them. */
  objectStore: ObjectStoreConfig | null;
  /** For Vercel Blob, which is used in place of `objectStore` if it is set. */
  blobToken: string | null;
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
    trustProxy: env.TRUST_PROXY,
    appOrigin: new URL(env.APP_ORIGIN).origin,
    databaseUrl: env.DATABASE_URL,
    redisUrl: env.REDIS_URL ?? null,
    authSecret: env.AUTH_SECRET,
    google: credentials(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET),
    github: credentials(env.GITHUB_CLIENT_ID, env.GITHUB_CLIENT_SECRET),
    developmentSignIn: env.DEV_SIGN_IN,
    developmentPassword: env.DEV_SIGN_IN_PASSWORD ?? null,
    push:
      env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT
        ? {
            publicKey: env.VAPID_PUBLIC_KEY,
            privateKey: env.VAPID_PRIVATE_KEY,
            subject: env.VAPID_SUBJECT,
            extraOrigin: env.DEV_PUSH_SERVICE,
          }
        : null,
    objectStore:
      env.S3_ENDPOINT && env.S3_BUCKET && env.S3_ACCESS_KEY && env.S3_SECRET_KEY
        ? {
            endpoint: env.S3_ENDPOINT,
            bucket: env.S3_BUCKET,
            accessKey: env.S3_ACCESS_KEY,
            secretKey: env.S3_SECRET_KEY,
          }
        : null,
    blobToken: env.BLOB_READ_WRITE_TOKEN ?? null,
  };
}

function isLocal(origin: string): boolean {
  return ['localhost', '127.0.0.1'].includes(new URL(origin).hostname);
}

function credentials(clientId?: string, clientSecret?: string): ProviderCredentials | null {
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}
