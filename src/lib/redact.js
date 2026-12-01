'use strict';

// scheme://user:password@host  →  scheme://***:***@host
const URL_CREDENTIALS = /\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@:]*:[^\s/@]*@/gi;

/**
 * Masks credentials embedded in URLs (http://user:pass@host/…) inside a text.
 *
 * Stream source URLs carry the receiver login, and both our own messages and
 * ffmpeg's error output print those URLs.
 *
 * @param {string} text
 * @returns {string} the text with every user:password pair replaced by ***:***
 */
function redactUrlCredentials(text) {
  return text.replace(URL_CREDENTIALS, '$1***:***@');
}

/**
 * Redacts one console argument. Only strings can carry a formatted URL; other
 * values are passed through untouched so objects still log as objects.
 *
 * @param {unknown} arg
 * @returns {unknown}
 */
function redactLogArg(arg) {
  return typeof arg === 'string' ? redactUrlCredentials(arg) : arg;
}

module.exports = { redactUrlCredentials, redactLogArg };
