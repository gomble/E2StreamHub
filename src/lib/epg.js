'use strict';

/**
 * Drops the rows of an OpenWebif now/next answer that carry no programme.
 *
 * The receiver answers with two rows (now, next) for every entry of the
 * bouquet, including section markers, numbering placeholders and channels
 * without guide data. Those rows have the title "N/A" and a start time of 0;
 * in a bouquet built by a bouquet maker they are most of the answer (1,730 of
 * 2,018 rows for one real bouquet).
 *
 * @param {unknown} answer Parsed /api/epgnownext answer.
 * @returns {unknown} The same answer with `events` reduced to real programmes;
 *   anything that is not the expected shape is returned unchanged.
 */
function withoutEmptyEvents(answer) {
  if (!answer || typeof answer !== 'object' || !Array.isArray(answer.events)) return answer;
  const events = answer.events.filter(event => Number(event && event.begin_timestamp) > 0);
  return { ...answer, events };
}

module.exports = { withoutEmptyEvents };
