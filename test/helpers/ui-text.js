'use strict';

// Finds the text a person can read in the pages and scripts, so the tests can
// check every piece has a German translation.

const fs = require('node:fs');
const path = require('node:path');

const PUBLIC_DIR = path.join(__dirname, '..', '..', 'src', 'public');
const PAGES = ['index.html', 'login.html', 'setup.html'];
const TRANSLATED_ATTRIBUTES = ['placeholder', 'title', 'aria-label'];

const decodeEntities = text => text.replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ');

function readPublic(relativePath) {
  return fs.readFileSync(path.join(PUBLIC_DIR, relativePath), 'utf8');
}

function scriptFiles() {
  return fs.readdirSync(path.join(PUBLIC_DIR, 'js'))
    .filter(name => name.endsWith('.js') && name !== 'i18n.js')
    .map(name => path.join('js', name));
}

/**
 * Static text of a page: text nodes plus translated attributes, exactly as
 * I18n.translateDom() will look them up (whitespace collapsed, trimmed).
 *
 * @param {string} html
 * @returns {string[]} unique texts containing at least one letter
 */
function staticPageTexts(html) {
  const markup = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<svg[\s\S]*?<\/svg>/gi, '');
  const texts = new Set();
  const attributePattern = new RegExp(`\\s(?:${TRANSLATED_ATTRIBUTES.join('|')})="([^"]*)"`, 'g');
  for (const match of markup.matchAll(attributePattern)) texts.add(decodeEntities(match[1]).trim());
  for (const match of markup.matchAll(/>([^<>]+)</g)) {
    texts.add(decodeEntities(match[1]).replace(/\s+/g, ' ').trim());
  }
  return [...texts].filter(text => /\p{L}/u.test(text));
}

/**
 * The English source texts passed to tr() as a string literal, either
 * directly — tr('Text') — or as the fallback of a server message —
 * tr(err.message || 'Text').
 *
 * @param {string} code
 * @returns {string[]}
 */
function trCallTexts(code) {
  const texts = [];
  for (const match of code.matchAll(/\btr\(\s*(?:[\w.]+\s*\|\|\s*)?'((?:[^'\\]|\\.)*)'/g)) {
    texts.push(match[1].replace(/\\(.)/g, '$1'));
  }
  return texts;
}

/** Inline <script> bodies of a page, joined. */
function inlineScripts(html) {
  return [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map(match => match[1]).join('\n');
}

module.exports = { PAGES, readPublic, scriptFiles, staticPageTexts, trCallTexts, inlineScripts };
