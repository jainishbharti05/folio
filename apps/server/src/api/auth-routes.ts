import { developmentSignInSchema, type SignInOptions } from '@folio/protocol';
import type { FastifyInstance } from 'fastify';
import type { Auth } from '../auth';
import type { Config } from '../config';
import {
  DEVELOPMENT_USERS,
  isDevelopmentPassword,
  signInDevelopmentUser,
} from '../development-users';
import { sendWebResponse, toWebRequest } from './web-http';

export function registerAuthRoutes(app: FastifyInstance, auth: Auth, config: Config): void {
  app.route({
    method: ['GET', 'POST'],
    url: '/api/auth/*',
    config: { access: 'public' },
    handler: async (request, reply) => {
      const response = await auth.handler(toWebRequest(request, config.appOrigin));
      await sendWebResponse(reply, response);
    },
  });

  app.get('/api/sign-in-options', { config: { access: 'public' } }, (): SignInOptions => {
    const providers: SignInOptions['providers'] = [];
    if (config.google) providers.push('google');
    if (config.github) providers.push('github');
    return {
      providers,
      developmentUsers: config.developmentSignIn ? [...DEVELOPMENT_USERS] : [],
      developmentPassword: config.developmentSignIn && config.developmentPassword !== null,
    };
  });

  if (config.developmentSignIn) {
    app.post(
      '/api/development/sign-in',
      { config: { access: 'public' } },
      async (request, reply) => {
        const body = developmentSignInSchema.safeParse(request.body);
        const { developmentPassword } = config;
        if (
          developmentPassword &&
          !isDevelopmentPassword(body.data?.password, developmentPassword)
        ) {
          return reply.code(403).send({ error: 'Wrong password.' });
        }
        const response =
          body.success && (await signInDevelopmentUser(auth, config.authSecret, body.data.key));
        if (!response) return reply.code(400).send({ error: 'No such development user.' });
        await sendWebResponse(reply, response);
      },
    );
  }
}
