'use strict';

// bwdif rebuilds full frames from the two half-pictures of an interlaced frame.
//  mode=send_frame   one output frame per input frame: frame rate, and with it
//                    the encoding load, stays the same
//  deint=interlaced  frames the broadcaster flags as progressive pass through
//                    untouched
const DEINTERLACE_FILTER = 'bwdif=mode=send_frame:parity=auto:deint=interlaced';

/**
 * ffmpeg arguments that deinterlace the video before it is re-encoded.
 *
 * Satellite HD is broadcast interlaced (1080i). Encoding those frames as if
 * they were progressive bakes the comb pattern into the picture, which shows
 * as jagged, juddering edges on anything that moves.
 *
 * Only valid when the video is re-encoded; a filter cannot be combined with
 * "-c:v copy".
 *
 * @param {boolean} enabled
 * @returns {string[]} the "-vf" option, or nothing when disabled.
 */
function deinterlaceArgs(enabled) {
  return enabled ? ['-vf', DEINTERLACE_FILTER] : [];
}

/**
 * Reads an on/off setting that is stored as text. Anything except an explicit
 * "false", "0", "no" or "off" counts as on, so a typo cannot silently switch
 * a default-on feature off.
 *
 * @param {string | undefined} value
 * @returns {boolean}
 */
function isEnabled(value) {
  return !['false', '0', 'no', 'off'].includes(String(value ?? '').trim().toLowerCase());
}

module.exports = { DEINTERLACE_FILTER, deinterlaceArgs, isEnabled };
