import { AwsClient } from 'aws4fetch';

/** Keeps files by name. Nothing in it can be reached from outside without going past the API. */
export interface ObjectStore {
  put: (name: string, body: Uint8Array<ArrayBuffer>, type: string) => Promise<void>;
  /** Null if there is no such file. */
  get: (name: string) => Promise<Buffer | null>;
  /** A file that isn't there is no error. */
  delete: (name: string) => Promise<void>;
}

export interface ObjectStoreConfig {
  endpoint: string;
  bucket: string;
  accessKey: string;
  secretKey: string;
}

const TIMEOUT_MS = 10_000;

/** Any store with the S3 API. The bucket has to exist. */
export function createS3Store(config: ObjectStoreConfig): ObjectStore {
  const client = new AwsClient({
    accessKeyId: config.accessKey,
    secretAccessKey: config.secretKey,
    service: 's3',
    region: 'us-east-1',
    // The device that uploads tries again later, so waiting here helps nobody.
    retries: 0,
  });
  const send = async (method: string, name: string, init: RequestInit = {}) => {
    const url = `${config.endpoint}/${config.bucket}/${name}`;
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const response = await client.fetch(url, { ...init, method, signal });
    if (response.ok || response.status === 404) return response;
    throw new Error(`The object store answered ${response.status} to ${method} ${name}.`);
  };
  return {
    put: async (name, body, type) => {
      const response = await send('PUT', name, { body, headers: { 'content-type': type } });
      await response.arrayBuffer();
      if (!response.ok) throw new Error(`The object store has no bucket ${config.bucket}.`);
    },
    get: async (name) => {
      const response = await send('GET', name);
      const body = Buffer.from(await response.arrayBuffer());
      return response.ok ? body : null;
    },
    delete: async (name) => {
      await (await send('DELETE', name)).arrayBuffer();
    },
  };
}
