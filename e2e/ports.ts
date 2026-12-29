/** Different from the development ports, so the tests can run beside `pnpm dev`. */
export const API_PORT = 3100;
export const APP_PORT = 8180;
export const APP_ORIGIN = `http://localhost:${APP_PORT}`;
export const PUSH_PORT = 3101;
export const PUSH_ORIGIN = `http://127.0.0.1:${PUSH_PORT}`;
