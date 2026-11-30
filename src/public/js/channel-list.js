/* ─── E2StreamHub – Channel list logic (no DOM) ───────────────────────────────
   Loaded by the browser as window.ChannelList and by the tests via require(). */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ChannelList = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Enigma2 service reference flags (second field of the reference).
  const FLAG_DIRECTORY       = 7;    // sub-bouquet / folder
  const FLAG_MARKER          = 64;   // section heading, not tunable
  const FLAG_NUMBERED_MARKER = 256;  // placeholder that occupies a channel number
  const FLAG_INVISIBLE       = 512;

  // Name the receiver reports for entries that have none.
  const NO_NAME = /^<n\/a>$/i;

  function serviceFlags(service) {
    const flags = parseInt(String(service.servicereference || '').split(':')[1], 10);
    return Number.isNaN(flags) ? 0 : flags;
  }

  /**
   * What a bouquet entry is.
   *  - "channel":     can be tuned
   *  - "section":     a named marker, shown as a heading
   *  - "placeholder": a numbered marker; takes up a channel number but shows
   *                   nothing (bouquet makers use them to keep the broadcaster's
   *                   numbering, and the receiver names them "<n/a>")
   *  - "hidden":      anything else that is not tunable
   *
   * @param {{ servicereference: string, servicename?: string }} service
   * @returns {'channel' | 'section' | 'placeholder' | 'hidden'}
   */
  function classifyService(service) {
    const flags = serviceFlags(service);
    if (flags & FLAG_MARKER) {
      if (flags & FLAG_NUMBERED_MARKER) return 'placeholder';
      const name = String(service.servicename || '').trim();
      if (flags & FLAG_INVISIBLE || !name || NO_NAME.test(name)) return 'hidden';
      return 'section';
    }
    if (flags & FLAG_DIRECTORY) return 'hidden';
    return 'channel';
  }

  /** @returns {boolean} true when the entry can be tuned. */
  function isChannel(service) {
    return classifyService(service) === 'channel';
  }

  /**
   * Turns a bouquet's raw entries into the rows the sidebar shows. Channel
   * numbers match the receiver's: placeholders are skipped but still counted.
   *
   * @param {Array<{ servicereference: string, servicename?: string }>} services
   * @returns {Array<{ kind: 'section', name: string }
   *                | { kind: 'channel', number: number, service: object }>}
   */
  function buildChannelRows(services) {
    const rows = [];
    let number = 0;
    for (const service of services || []) {
      const kind = classifyService(service);
      if (kind === 'placeholder') number++;
      else if (kind === 'section') rows.push({ kind, name: String(service.servicename).trim() });
      else if (kind === 'channel') rows.push({ kind, number: ++number, service });
    }
    return rows;
  }

  /**
   * Case-insensitive channel search over several bouquets.
   *
   * A channel listed in more than one bouquet is reported once, under the
   * first bouquet containing it. At most `limit` channels are returned;
   * `total` still counts every match so the UI can say how many were left out.
   *
   * @param {Array<{ ref: string, name: string, services: object[] }>} bouquets
   * @param {string} query
   * @param {number} [limit=100]
   * @returns {{ groups: Array<{ bouquetRef: string, bouquetName: string, services: object[] }>,
   *             shown: number, total: number }}
   */
  function searchChannels(bouquets, query, limit = 100) {
    if (!Number.isInteger(limit) || limit < 1) throw new RangeError('limit must be a positive integer');
    const needle = String(query || '').trim().toLowerCase();
    const result = { groups: [], shown: 0, total: 0 };
    if (!needle) return result;

    const seen = new Set();
    for (const bouquet of bouquets || []) {
      let group = null;
      for (const service of bouquet.services || []) {
        if (!isChannel(service)) continue;
        if (!String(service.servicename || '').toLowerCase().includes(needle)) continue;
        if (seen.has(service.servicereference)) continue;
        seen.add(service.servicereference);
        result.total++;
        if (result.shown >= limit) continue;
        if (!group) {
          group = { bouquetRef: bouquet.ref, bouquetName: bouquet.name, services: [] };
          result.groups.push(group);
        }
        group.services.push(service);
        result.shown++;
      }
    }
    return result;
  }

  /**
   * Splits a name around the first occurrence of the query, for highlighting.
   *
   * @param {string} name
   * @param {string} query
   * @returns {{ before: string, match: string, after: string }} `match` is
   *   empty when the query does not occur.
   */
  function splitMatch(name, query) {
    const text = String(name || '');
    const needle = String(query || '').trim().toLowerCase();
    const index = needle ? text.toLowerCase().indexOf(needle) : -1;
    if (index < 0) return { before: text, match: '', after: '' };
    return {
      before: text.slice(0, index),
      match: text.slice(index, index + needle.length),
      after: text.slice(index + needle.length),
    };
  }

  return { classifyService, isChannel, buildChannelRows, searchChannels, splitMatch };
});
