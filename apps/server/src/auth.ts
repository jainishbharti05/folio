import type { DatabasePool } from '@folio/db';
import { betterAuth } from 'better-auth';
import type { Config } from './config';

/** Nobody gets mail there, so an account with such an address is one for tests. */
const TEST_ADDRESS = '@example.com';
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
    // For a sign-in that took over ten minutes, or was finished twice. Nothing else is known then.
    onAPIError: { errorURL: `${config.appOrigin}/?sign-in-failed=expired` },
    // Passwords exist only for the fixed development users.
    emailAndPassword: { enabled: config.developmentSignIn },
    // Only a verified address gets what is shared with it. Test accounts can't verify theirs.
    ...(config.developmentSignIn && {
      databaseHooks: {
        user: {
          create: {
            before: (user) =>
              Promise.resolve({
                data: {
                  ...user,
                  emailVerified: user.emailVerified || user.email.endsWith(TEST_ADDRESS),
                },
              }),
          },
        },
      },
    }),
    // With them, someone could read the Google contacts of a person who allowed it to Folio.
    account: { encryptOAuthTokens: true },
    telemetry: { enabled: false },
  });
}

export type Auth = ReturnType<typeof createAuth>;
