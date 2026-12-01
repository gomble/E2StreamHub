'use strict';

/**
 * Decides whether a WebSocket handshake comes from the app's own pages.
 *
 * Browsers always send an Origin header on WebSocket handshakes and do not
 * apply the same-origin policy to them, so without this check any website the
 * user visits could open the socket with the user's session cookie.
 *
 * @param {Record<string, string | undefined>} headers Lower-cased request headers.
 * @returns {boolean} true when there is no Origin (non-browser client) or the
 *   Origin's host matches the host the request was addressed to.
 */
function isAllowedWebSocketOrigin(headers) {
  const origin = headers.origin;
  if (!origin) return true;

  let originHost;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }
  if (!originHost) return false;

  const requestHosts = [headers.host, headers['x-forwarded-host']]
    .filter(Boolean)
    .map(host => host.toLowerCase());
  return requestHosts.includes(originHost);
}

module.exports = { isAllowedWebSocketOrigin };
