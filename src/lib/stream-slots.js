'use strict';

const defaultWait = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Keeps track of the one live stream each viewer has.
 *
 * A viewer is one open page (see viewerKey). Switching channel must first end
 * that viewer's previous ffmpeg, so the receiver can free the tuner before the
 * next stream asks for one — but it must not touch anybody else's stream.
 *
 * Requests of the same viewer are handled strictly one after another; requests
 * of different viewers do not wait for each other.
 *
 * @param {object} [options]
 * @param {number} [options.stopTimeoutMs=3000] Longest wait for a process to exit.
 * @param {number} [options.settleMs=300] Pause after a stop, giving the
 *   receiver time to close its side of the connection.
 * @param {(ms: number) => Promise<void>} [options.wait] Injectable for tests.
 */
function createStreamSlots({ stopTimeoutMs = 3000, settleMs = 300, wait = defaultWait } = {}) {
  const slots = new Map(); // viewer key → { turn: Promise, process, claims }

  function stop(process) {
    return new Promise(resolve => {
      // 'close' may already have fired; waiting for it again would hang forever.
      if (process.exitCode !== null || process.signalCode !== null) return resolve();
      const giveUp = setTimeout(resolve, stopTimeoutMs);
      process.once('close', () => { clearTimeout(giveUp); resolve(); });
      process.kill('SIGTERM');
    });
  }

  /**
   * Waits for this viewer's earlier requests, stops the stream they left
   * running, and hands back the slot.
   *
   * The caller must call release() exactly once when its request is over, and
   * should call attach() as soon as its process exists: that is what lets the
   * viewer's next request proceed (and stop this process).
   *
   * @param {string} key Viewer key.
   * @returns {Promise<{ attach: (process: object) => void,
   *                     detach: (process: object) => void,
   *                     release: () => void }>}
   */
  async function claim(key) {
    let slot = slots.get(key);
    if (!slot) {
      slot = { turn: Promise.resolve(), process: null, claims: 0 };
      slots.set(key, slot);
    }
    slot.claims++;

    let endTurn;
    const previousTurn = slot.turn;
    slot.turn = new Promise(resolve => { endTurn = resolve; });
    await previousTurn;

    if (slot.process) {
      const previousProcess = slot.process;
      slot.process = null;
      await stop(previousProcess);
      await wait(settleMs);
    }

    let released = false;
    return {
      attach(process) {
        slot.process = process;
        endTurn();
      },
      detach(process) {
        if (slot.process === process) slot.process = null;
      },
      release() {
        if (released) return;
        released = true;
        endTurn();
        slot.claims--;
        if (slot.claims === 0 && !slot.process) slots.delete(key);
      },
    };
  }

  return { claim, viewerCount: () => slots.size };
}

/**
 * Identifies one open page: the login session plus the id the page generated
 * for itself. Two tabs of the same browser share a session but not the id.
 * A page that sends no (or a malformed) id falls back to one stream per session.
 *
 * @param {string} sessionId
 * @param {unknown} clientId Value of the "client" query parameter.
 * @returns {string}
 */
function viewerKey(sessionId, clientId) {
  const id = typeof clientId === 'string' && /^[\w-]{1,64}$/.test(clientId) ? clientId : '';
  return `${sessionId}:${id}`;
}

module.exports = { createStreamSlots, viewerKey };
