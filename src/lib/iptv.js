'use strict';

// Field 10 of a service reference holds the stream URL of an IPTV entry:
//   4097:0:1:0:22DE:1278:0:0:0:0:https%3a//host%3a8080/path.m3u8:Channel Name
// The colons inside the URL are percent-encoded so they do not split fields.
const URL_FIELD_INDEX = 10;
const PORT_SEGMENT = /^\d+(\/|$)/;

function toHttpUrl(candidate) {
  let url;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }
  return url.protocol === 'http:' || url.protocol === 'https:' ? candidate : null;
}

/**
 * Returns the stream URL embedded in an IPTV service reference, or null for
 * references without one (satellite/cable/terrestrial channels, markers,
 * recordings).
 *
 * Any service type is accepted: receivers use 4097 (GStreamer), 5001, 5002
 * and others for the same thing, and what makes an entry IPTV is the URL.
 *
 * @param {string} sRef Service reference as delivered by OpenWebif. A
 *   reference whose URL field was already percent-decoded is handled on a
 *   best-effort basis (a trailing ":Name" cannot always be told from a path).
 * @returns {string | null} http(s) URL, or null.
 */
function extractIptvUrl(sRef) {
  const parts = String(sRef || '').split(':');
  const field = parts[URL_FIELD_INDEX];
  if (!field) return null;

  if (/^https?%3a/i.test(field)) {
    try {
      return toHttpUrl(decodeURIComponent(field));
    } catch {
      return null; // malformed percent-encoding
    }
  }

  if (/^https?$/i.test(field)) {
    const rest = parts.slice(URL_FIELD_INDEX + 1);
    const hasTrailingName = rest.length > 1 && !PORT_SEGMENT.test(rest[rest.length - 1]);
    const urlSegments = hasTrailingName ? rest.slice(0, -1) : rest;
    return toHttpUrl([field.toLowerCase(), ...urlSegments].join(':'));
  }

  return null;
}

/**
 * ffmpeg input options that only the MPEG-TS demuxer understands.
 *
 * The receiver always delivers MPEG-TS, but an IPTV URL is usually an HLS
 * playlist, and ffmpeg refuses to open an input when given an option its
 * demuxer does not know ("Option not found").
 *
 * @param {boolean} isIptv Whether the source is an IPTV URL.
 * @returns {string[]}
 */
function mpegTsInputArgs(isIptv) {
  return isIptv ? [] : ['-scan_all_pmts', '1'];
}

module.exports = { extractIptvUrl, mpegTsInputArgs };
