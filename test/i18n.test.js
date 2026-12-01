'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const I18n = require('../src/public/js/i18n');
const {
  PAGES, readPublic, scriptFiles, staticPageTexts, trCallTexts, inlineScripts,
} = require('./helpers/ui-text');

const GERMAN = I18n.DICTIONARIES.de;

// Texts that read the same in German: names, technical terms, units, remote keys.
const SAME_IN_GERMAN = new Set([
  'E2StreamHub', 'E2StreamHub – Login', 'E2StreamHub – Setup', 'Enigma2 Web Streaming', 'GitHub',
  'Version', 'Player', '▶ Player', 'EPG Guide', '📅 EPG Guide', 'Bouquet Editor', '✏️ Bouquet Editor',
  'Receiver', '📡 Receiver', 'Terminal', 'SSH Terminal', 'Log', 'Logs', '+ Marker', '⬡ Split',
  'Receiver Info', 'Image', 'Enigma2', 'Enigma2 Receiver', 'OpenWebif', '(OpenWebif)', 'Kernel',
  'Uptime', 'Tuner', 'HDD', 'Signal', 'SNR', 'AGC', 'BER', 'Power', 'Standby', 'Deep Standby',
  'Shutdown', 'Sleep Timer', 'Timer', 'Info', 'Pause', 'System', 'System Log', 'Crash Log',
  'RAM Info', 'Version Info', 'Ping Test', 'Enigma2 Stop', 'Enigma2 Start', 'opkg update',
  'EPG & Cache', 'Quick Links', 'Name', 'Download', 'editor', 'root', '(optional)', 'FFmpeg',
  'Host / IP', 'OpenWebif Port', 'Stream Port', 'SSH Port', 'Stream Auth (Enigma2)',
  'Probesize', 'Probesize (MB)', 'Analyzeduration',
  'ultrafast', 'superfast', 'veryfast', 'faster', 'fast', 'medium',
  '15 min', '30 min', '45 min', '60 min', '90 min', '120 min',
  'REV', 'FWD', 'Vol', 'OK', 'CH', 'INFO', 'MENU', 'EXIT', 'AUDIO', 'SUB', 'EPG',
]);

// Error texts the server sends, which the pages pass through tr().
const SERVER_MESSAGES = [
  'Current password is wrong', 'New password too short (min. 4 characters)',
  'No 2FA setup in progress', 'Invalid code — please try again', 'Wrong password',
  'Invalid credentials', 'Invalid 2FA code', 'Too many failed logins — try again later',
  'SSH not configured: ENIGMA2_USER missing',
];

// Server messages kept as named constants rather than inline literals.
const { RECEIVER_NOT_DELIVERING, RECEIVER_UNREACHABLE } = require('../src/lib/receiver-probe');
const SERVER_MESSAGE_CONSTANTS = [RECEIVER_NOT_DELIVERING, RECEIVER_UNREACHABLE];

const hasGerman = text => Object.prototype.hasOwnProperty.call(GERMAN, text);
const placeholders = text => [...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();

function allTrTexts() {
  const texts = [];
  for (const file of scriptFiles()) texts.push(...trCallTexts(readPublic(file)));
  for (const page of PAGES) texts.push(...trCallTexts(inlineScripts(readPublic(page))));
  return texts;
}

function allStaticTexts() {
  return PAGES.flatMap(page => staticPageTexts(readPublic(page)));
}

// ── Completeness of the German translation ──────────────────────────────────

for (const page of PAGES) {
  test(`every static text of ${page} has a German translation`, () => {
    const untranslated = staticPageTexts(readPublic(page))
      .filter(text => !hasGerman(text) && !SAME_IN_GERMAN.has(text));

    assert.deepEqual(untranslated, []);
  });
}

test('every text passed to tr() in the scripts has a German translation', () => {
  const untranslated = allTrTexts().filter(text => !hasGerman(text) && !SAME_IN_GERMAN.has(text));

  assert.deepEqual(untranslated, []);
});

test('the scripts actually use tr()', () => {
  assert.ok(allTrTexts().length > 100);
});

test('every server message shown to users has a German translation', () => {
  const messages = [...SERVER_MESSAGES, ...SERVER_MESSAGE_CONSTANTS];

  assert.deepEqual(messages.filter(text => !hasGerman(text)), []);
});

test('every translated server message is still what the server sends', () => {
  const serverDir = path.join(__dirname, '..', 'src');
  const serverCode = [path.join(serverDir, 'server.js'),
    ...fs.readdirSync(path.join(serverDir, 'lib')).map(name => path.join(serverDir, 'lib', name))]
    .map(file => fs.readFileSync(file, 'utf8')).join('\n');

  assert.deepEqual(SERVER_MESSAGES.filter(text => !serverCode.includes(`'${text}'`)), []);
});

test('German translations keep the placeholders of the English text', () => {
  const mismatched = Object.entries(GERMAN)
    .filter(([english, german]) => placeholders(english).join() !== placeholders(german).join())
    .map(([english]) => english);

  assert.deepEqual(mismatched, []);
});

test('no German translation is empty', () => {
  assert.deepEqual(Object.entries(GERMAN).filter(([, german]) => !german.trim()), []);
});

test('the dictionary has no entries that nothing uses', () => {
  const used = new Set([
    ...allStaticTexts(), ...allTrTexts(), ...SERVER_MESSAGES, ...SERVER_MESSAGE_CONSTANTS,
  ]);

  assert.deepEqual(Object.keys(GERMAN).filter(english => !used.has(english)), []);
});

test('no hard-coded date locale is left in the scripts', () => {
  const offenders = scriptFiles().filter(file => /'(de-DE|en-GB|en-US)'/.test(readPublic(file)));

  assert.deepEqual(offenders, []);
});

// ── Behaviour ───────────────────────────────────────────────────────────────

function instance({ stored = null, browser = 'en-US', storageThrows = false } = {}) {
  const values = new Map(stored ? [['e2sh_lang', stored]] : []);
  const localStorage = {
    getItem: key => {
      if (storageThrows) throw new Error('storage blocked');
      return values.has(key) ? values.get(key) : null;
    },
    setItem: (key, value) => values.set(key, value),
  };
  return { i18n: I18n.create({ localStorage, navigator: { language: browser } }), values };
}

test('language defaults to English for a non-German browser', () => {
  assert.equal(instance({ browser: 'fr-FR' }).i18n.getLanguage(), 'en');
});

test('language defaults to German for a German browser', () => {
  assert.equal(instance({ browser: 'de-AT' }).i18n.getLanguage(), 'de');
});

test('a saved choice wins over the browser language', () => {
  assert.equal(instance({ stored: 'en', browser: 'de-DE' }).i18n.getLanguage(), 'en');
});

test('an unknown saved value is ignored', () => {
  assert.equal(instance({ stored: 'xx', browser: 'de-DE' }).i18n.getLanguage(), 'de');
});

test('language falls back to the browser when storage is blocked', () => {
  assert.equal(instance({ storageThrows: true, browser: 'de-DE' }).i18n.getLanguage(), 'de');
});

test('language is English when the browser reports nothing', () => {
  assert.equal(I18n.create({}).getLanguage(), 'en');
});

test('setLanguage saves the choice', () => {
  const { i18n, values } = instance();
  i18n.setLanguage('de');

  assert.equal(values.get('e2sh_lang'), 'de');
  assert.equal(i18n.getLanguage(), 'de');
});

test('setLanguage rejects an unsupported language', () => {
  assert.throws(() => instance().i18n.setLanguage('fr'), RangeError);
});

test('getLocale follows the language', () => {
  assert.equal(instance({ stored: 'de' }).i18n.getLocale(), 'de-DE');
  assert.equal(instance({ stored: 'en' }).i18n.getLocale(), 'en-GB');
});

test('tr returns the English text in English', () => {
  assert.equal(instance({ stored: 'en' }).i18n.tr('Channels'), 'Channels');
});

test('tr translates into German', () => {
  assert.equal(instance({ stored: 'de' }).i18n.tr('Channels'), 'Kanäle');
});

test('tr fills in placeholders in both languages', () => {
  const params = { message: 'timeout' };

  assert.equal(instance({ stored: 'en' }).i18n.tr('Error: {message}', params), 'Error: timeout');
  assert.equal(instance({ stored: 'de' }).i18n.tr('Error: {message}', params), 'Fehler: timeout');
});

test('tr accepts numeric parameters, including zero', () => {
  const text = instance({ stored: 'en' }).i18n.tr('Loading EPG ({done} / {total})…', { done: 0, total: 50 });

  assert.equal(text, 'Loading EPG (0 / 50)…');
});

test('tr leaves a placeholder without a value untouched', () => {
  assert.equal(instance({ stored: 'en' }).i18n.tr('Error: {message}', {}), 'Error: {message}');
});

test('tr does not re-expand placeholders inside a parameter value', () => {
  const text = instance({ stored: 'en' }).i18n.tr('No results for "{query}"', { query: '{query}' });

  assert.equal(text, 'No results for "{query}"');
});

test('tr returns an unknown text unchanged', () => {
  assert.equal(instance({ stored: 'de' }).i18n.tr('BBC One HD'), 'BBC One HD');
});

test('tr is not fooled by object built-ins such as "constructor"', () => {
  assert.equal(instance({ stored: 'de' }).i18n.tr('constructor'), 'constructor');
});

test('translatePreservingSpace keeps the whitespace around a text node', () => {
  assert.equal(I18n.translatePreservingSpace('\n      Channels\n    ', 'de'), '\n      Kanäle\n    ');
});

test('translatePreservingSpace matches text wrapped over several lines', () => {
  assert.equal(
    I18n.translatePreservingSpace('  Load a bouquet\n   to start editing ', 'de'),
    '  Bouquet laden, um es zu bearbeiten ',
  );
});

test('translatePreservingSpace leaves untranslatable text exactly as it was', () => {
  assert.equal(I18n.translatePreservingSpace('  BBC   One ', 'de'), '  BBC   One ');
});

test('translatePreservingSpace leaves whitespace-only text alone', () => {
  assert.equal(I18n.translatePreservingSpace('\n   ', 'de'), '\n   ');
});
