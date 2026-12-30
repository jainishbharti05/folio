/**
 * For pages that show what someone wrote. The page has no scripts, and this makes sure that none
 * would run if there were one.
 */
export function postHeaders({ framedBy }: { framedBy: "'none'" | "'self'" }) {
  return {
    'content-type': 'text/html; charset=utf-8',
    'content-security-policy': [
      "default-src 'none'",
      "img-src 'self'",
      "font-src 'self'",
      "style-src 'unsafe-inline'",
      "base-uri 'none'",
      "form-action 'none'",
      `frame-ancestors ${framedBy}`,
    ].join('; '),
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
  };
}
