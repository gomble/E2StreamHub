'use strict';

/**
 * Quotes a value so a POSIX shell treats it as exactly one literal argument.
 *
 * Inside single quotes the shell interprets nothing ($, `, \, " and spaces
 * are all literal); the only character needing care is the single quote
 * itself, which is closed, escaped and reopened.
 *
 * @param {string} value Non-empty string without NUL bytes.
 * @returns {string} the single-quoted argument.
 * @throws {TypeError} for non-strings, empty strings and strings with NUL.
 */
function shellQuote(value) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new TypeError('Shell argument must be a non-empty string');
  }
  if (value.includes('\0')) {
    throw new TypeError('Shell argument must not contain NUL bytes');
  }
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/**
 * Builds a command line from a fixed command and untrusted path arguments.
 * The "--" stops option parsing, so a path such as "-rf" stays a path.
 *
 * @param {string} command Trusted command with its options, e.g. "rm -rf".
 * @param {...string} paths Untrusted path arguments.
 * @returns {string}
 */
function shellCommand(command, ...paths) {
  return [command, '--', ...paths.map(shellQuote)].join(' ');
}

/**
 * Value for a Content-Disposition header that survives quotes, control
 * characters and non-ASCII characters in the file name (RFC 6266).
 *
 * @param {string} filename
 * @returns {string}
 */
function attachmentDisposition(filename) {
  const asciiFallback = filename.replace(/[^\x20-\x7e]|["\\]/g, '_') || 'download';
  const encoded = encodeURIComponent(filename).replace(/['()*]/g, c =>
    `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

module.exports = { shellQuote, shellCommand, attachmentDisposition };
