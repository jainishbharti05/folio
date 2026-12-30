/** Someone at Google or GitHub, as those would describe them. */
export interface ProviderPerson {
  id: number;
  name: string;
  email: string;
  isVerified: boolean;
}

/** Google and GitHub send this back after someone agrees. The stand-ins read the person from it. */
export function codeFor(person: ProviderPerson): string {
  return Buffer.from(JSON.stringify(person)).toString('base64url');
}

function personFrom(code: string): ProviderPerson {
  return JSON.parse(Buffer.from(code, 'base64url').toString()) as ProviderPerson;
}

/**
 * Answers the server as Google and GitHub would while someone signs in, because tests can't reach
 * them. Null means that the request is for somebody else.
 */
export async function answerAsProvider(request: Request): Promise<Response | null> {
  switch (request.url) {
    case 'https://oauth2.googleapis.com/token': {
      const person = personFrom(await readCode(request));
      const idToken = unsignedToken({
        sub: String(person.id),
        name: person.name,
        email: person.email,
        email_verified: person.isVerified,
      });
      return Response.json({
        access_token: codeFor(person),
        id_token: idToken,
        expires_in: 3600,
        scope: 'openid email profile',
        token_type: 'Bearer',
      });
    }
    case 'https://github.com/login/oauth/access_token':
      return Response.json({
        access_token: await readCode(request),
        scope: 'read:user,user:email',
        token_type: 'bearer',
      });
    case 'https://api.github.com/user': {
      const person = personFrom(readToken(request));
      // GitHub leaves the address out for people who keep it private.
      return Response.json({ id: person.id, login: 'someone', name: person.name, email: null });
    }
    case 'https://api.github.com/user/emails': {
      const person = personFrom(readToken(request));
      return Response.json([
        { email: 'other@old.example', primary: false, verified: true },
        { email: person.email, primary: true, verified: person.isVerified },
      ]);
    }
    default:
      return null;
  }
}

async function readCode(request: Request): Promise<string> {
  const code = new URLSearchParams(await request.text()).get('code');
  if (!code) throw new Error('The server asked for a token without a code.');
  return code;
}

function readToken(request: Request): string {
  return (request.headers.get('authorization') ?? '').replace('Bearer ', '');
}

/** The server gets it straight from Google, so it reads the content without its signature. */
function unsignedToken(claims: object): string {
  const encode = (part: object) => Buffer.from(JSON.stringify(part)).toString('base64url');
  return `${encode({ alg: 'RS256' })}.${encode(claims)}.stand-in`;
}
