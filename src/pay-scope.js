// Pin the tenant for the lifetime of this tab, including async uploads and downloads.
export const payTarget =
  typeof location !== 'undefined' && location.pathname === '/'
    ? new URLSearchParams(location.search).get('payCompany')
    : null;
export function payFetch(url, options = {}) {
  if (!payTarget || /^\/api\/(context|me|auth|demo|pay-office\/spaces)(?:[/?]|$)/.test(url))
    return fetch(url, options);
  const headers = new Headers(options.headers);
  headers.set('X-Pay-Company', payTarget);
  return fetch(url, { ...options, headers });
}
