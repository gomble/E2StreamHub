'use strict';

/**
 * Tells whether a request was triggered by a different website than the app
 * itself (a link, form, image or script on another page).
 *
 * The session cookie is attached to such requests by the browser, so without
 * this check another site could switch the receiver off or delete timers on
 * behalf of a logged-in user.
 *
 * Detection, in order:
 *  1. Sec-Fetch-Site — set by every current browser and not forgeable by page
 *     scripts. Only "same-origin" (the app's own pages) and "none" (address
 *     bar, bookmark) are trusted.
 *  2. Origin — fallback for browsers without Sec-Fetch-Site; must match the
 *     host the request was sent to.
 *  3. Neither header: not a browser cross-site request (curl, scripts, or a
 *     plain navigation in an old browser) → allowed.
 *
 * @param {Record<string, string | undefined>} headers Lower-cased request headers.
 * @returns {boolean} true when the request must be refused.
 */
function isCrossSiteRequest(headers) {
  const fetchSite = headers['sec-fetch-site'];
  if (fetchSite) return fetchSite !== 'same-origin' && fetchSite !== 'none';

  const origin = headers.origin;
  if (!origin) return false;

  let originHost;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return true;
  }
  if (!originHost) return true;

  const requestHosts = [headers.host, headers['x-forwarded-host']]
    .filter(Boolean)
    .map(host => host.toLowerCase());
  return !requestHosts.includes(originHost);
}

module.exports = { isCrossSiteRequest };
