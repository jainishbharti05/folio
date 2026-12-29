import type { DatabasePool } from '@folio/db';
import { betterAuth } from 'better-auth';
import type { Config } from './config';

const DAY_IN_SECONDS = 24 * 60 * 60;

export function createAuth(config: Config, pool: DatabasePool) {
  return betterAuth({
    database: pool,
    secret: config.authSecret,
    baseURL: config.appOrigin,
    basePath: '/api/auth',
    trustedOrigins: [config.appOrigin],
    session: { expiresIn: 30 * DAY_IN_SECONDS, updateAge: DAY_IN_SECONDS },
    socialProviders: {
      ...(config.google && { google: config.google }),
      ...(config.github && { github: config.github }),
    },
    // Passwords exist only for the fixed development users.
    emailAndPassword: { enabled: config.developmentSignIn },
    telemetry: { enabled: false },
  });
}

export type Auth = ReturnType<typeof createAuth>;
