'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  classifyService, isChannel, buildChannelRows, searchChannels, splitMatch,
} = require('../src/public/js/channel-list');

// Shapes copied from a real OpenWebif /api/getservices answer.
const dvb = (name, id = '83') =>
  ({ servicename: name, servicereference: `1:0:19:${id}:6:85:C00000:0:0:0:` });
const iptv = (name, id = '22DE') => ({
  servicename: name,
  servicereference: `4097:0:1:0:${id}:1278:0:0:0:0:https%3a//example.test/${id}.m3u8:${name}`,
});
const section = name =>
  ({ servicename: name, servicereference: `1:64:0:0:0:0:0:0:0:0::${name}` });
const placeholder = () => ({ servicename: '<n/a>', servicereference: '1:320:0:0:0:0:0:0:0:0:' });
const invisiblePlaceholder = () =>
  ({ servicename: '<n/a>', servicereference: '1:832:D:0:0:0:0:0:0:0:' });
const subBouquet = () => ({
  servicename: 'Sub',
  servicereference: '1:7:1:0:0:0:0:0:0:0:FROM BOUQUET "userbouquet.sub.tv" ORDER BY bouquet',
});

test('classifies a DVB service as a channel', () => {
  assert.equal(classifyService(dvb('BBC ONE HD')), 'channel');
});

test('classifies an IPTV service as a channel', () => {
  assert.equal(classifyService(iptv('5 Cops')), 'channel');
});

test('classifies a named marker as a section', () => {
  assert.equal(classifyService(section('Entertainment')), 'section');
});

test('classifies a numbered "<n/a>" marker as a placeholder', () => {
  assert.equal(classifyService(placeholder()), 'placeholder');
});

test('classifies an invisible numbered marker as a placeholder', () => {
  assert.equal(classifyService(invisiblePlaceholder()), 'placeholder');
});

test('classifies an unnamed plain marker as hidden', () => {
  assert.equal(classifyService({ servicename: '<n/a>', servicereference: '1:64:0:0:0:0:0:0:0:0:' }), 'hidden');
});

test('classifies a sub-bouquet as hidden', () => {
  assert.equal(classifyService(subBouquet()), 'hidden');
});

test('classifies an entry with a malformed reference as a channel', () => {
  assert.equal(classifyService({ servicename: 'x', servicereference: 'garbage' }), 'channel');
});

test('isChannel is false for a placeholder', () => {
  assert.equal(isChannel(placeholder()), false);
});

// Regression: "<n/a>" placeholders were listed as channels.
test('buildChannelRows leaves placeholders out of the list', () => {
  const rows = buildChannelRows([placeholder(), dvb('BBC ONE HD'), placeholder()]);

  assert.deepEqual(rows.map(row => row.kind), ['channel']);
});

test('buildChannelRows counts placeholders so numbers match the receiver', () => {
  const rows = buildChannelRows([
    section('Entertainment'), placeholder(), placeholder(), dvb('BBC ONE HD'), dvb('BBC TWO HD', '84'),
  ]);

  assert.deepEqual(
    rows.filter(row => row.kind === 'channel').map(row => [row.number, row.service.servicename]),
    [[3, 'BBC ONE HD'], [4, 'BBC TWO HD']],
  );
});

test('buildChannelRows turns named markers into section rows without a number', () => {
  const rows = buildChannelRows([section('News'), dvb('BBC NEWS')]);

  assert.deepEqual(rows[0], { kind: 'section', name: 'News' });
  assert.equal(rows[1].number, 1);
});

test('buildChannelRows returns no rows for an empty bouquet', () => {
  assert.deepEqual(buildChannelRows([]), []);
});

test('buildChannelRows tolerates a missing list', () => {
  assert.deepEqual(buildChannelRows(undefined), []);
});

const bouquets = [
  { ref: 'b1', name: 'FreeSat UK', services: [section('News'), placeholder(), dvb('BBC NEWS HD', '1'), dvb('Sky News', '2')] },
  { ref: 'b2', name: 'Regions', services: [iptv('News 24', 'A1'), dvb('BBC NEWS HD', '1'), iptv('Cartoons', 'A2')] },
];

test('searchChannels matches case-insensitively and groups by bouquet', () => {
  const result = searchChannels(bouquets, 'NEWS');

  assert.deepEqual(
    result.groups.map(g => [g.bouquetName, g.services.map(s => s.servicename)]),
    [['FreeSat UK', ['BBC NEWS HD', 'Sky News']], ['Regions', ['News 24']]],
  );
});

test('searchChannels never returns markers or placeholders', () => {
  const result = searchChannels(bouquets, 'n');

  const kinds = result.groups.flatMap(g => g.services).map(classifyService);
  assert.deepEqual([...new Set(kinds)], ['channel']);
});

test('searchChannels does not find the "<n/a>" placeholders by name', () => {
  assert.equal(searchChannels(bouquets, 'n/a').total, 0);
});

test('searchChannels reports a channel in several bouquets once', () => {
  const result = searchChannels(bouquets, 'bbc news');

  assert.equal(result.total, 1);
  assert.equal(result.groups[0].bouquetName, 'FreeSat UK');
});

test('searchChannels caps the returned channels but counts all matches', () => {
  const result = searchChannels(bouquets, 'news', 2);

  assert.equal(result.shown, 2);
  assert.equal(result.total, 3);
  assert.equal(result.groups.flatMap(g => g.services).length, 2);
});

test('searchChannels omits bouquets whose matches fall beyond the cap', () => {
  const result = searchChannels(bouquets, 'news', 2);

  assert.deepEqual(result.groups.map(g => g.bouquetName), ['FreeSat UK']);
});

test('searchChannels returns nothing for a blank query', () => {
  assert.deepEqual(searchChannels(bouquets, '   '), { groups: [], shown: 0, total: 0 });
});

test('searchChannels returns nothing when no channel matches', () => {
  assert.equal(searchChannels(bouquets, 'zzz').total, 0);
});

test('searchChannels skips bouquets that are not loaded yet', () => {
  const result = searchChannels([{ ref: 'b0', name: 'Pending' }, ...bouquets], 'cartoons');

  assert.equal(result.total, 1);
});

test('searchChannels matches unicode names', () => {
  const result = searchChannels([{ ref: 'b', name: 'B', services: [dvb('Das Erste Österreich')] }], 'österr');

  assert.equal(result.total, 1);
});

test('searchChannels rejects a non-positive limit', () => {
  assert.throws(() => searchChannels(bouquets, 'news', 0), RangeError);
});

test('splitMatch splits around the first match, keeping original case', () => {
  assert.deepEqual(splitMatch('BBC News HD', 'news'), { before: 'BBC ', match: 'News', after: ' HD' });
});

test('splitMatch returns the whole name when nothing matches', () => {
  assert.deepEqual(splitMatch('BBC One', 'news'), { before: 'BBC One', match: '', after: '' });
});

test('splitMatch returns the whole name for an empty query', () => {
  assert.deepEqual(splitMatch('BBC One', ''), { before: 'BBC One', match: '', after: '' });
});
