'use strict';

/**
 * Limits how many async tasks run at the same time; the rest wait in order.
 *
 * Used for requests to the receiver, whose web interface runs on a small CPU
 * shared with the video stream it is serving.
 *
 * @param {number} maxConcurrent Positive integer.
 * @returns {<T>(task: () => Promise<T>) => Promise<T>} run(task) resolves or
 *   rejects with the task's own result.
 */
function createLimiter(maxConcurrent) {
  if (!Number.isInteger(maxConcurrent) || maxConcurrent < 1) {
    throw new RangeError('maxConcurrent must be a positive integer');
  }
  let active = 0;
  const waiting = [];

  const release = () => {
    active--;
    const next = waiting.shift();
    if (next) next();
  };

  return async function run(task) {
    if (active >= maxConcurrent) await new Promise(resolve => waiting.push(resolve));
    active++;
    try {
      return await task();
    } finally {
      release();
    }
  };
}

module.exports = { createLimiter };
