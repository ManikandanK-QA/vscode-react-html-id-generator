const test = require('node:test');
const assert = require('node:assert/strict');

const { normalizeExportDirectory } = require('../dist/core/exportPaths');

test('keeps a leading dot', () => {
    assert.equal(normalizeExportDirectory('.idgen'), '.idgen');
});

test('strips a leading ./ and trailing slashes', () => {
    assert.equal(normalizeExportDirectory('./.idgen'), '.idgen');
    assert.equal(normalizeExportDirectory('./locators/'), 'locators');
    assert.equal(normalizeExportDirectory('locators///'), 'locators');
});

test('normalises windows separators', () => {
    assert.equal(normalizeExportDirectory('qa\\locators'), 'qa/locators');
    assert.equal(normalizeExportDirectory('qa\\locators\\'), 'qa/locators');
});

test('falls back to .idgen for empty or dot-only values', () => {
    assert.equal(normalizeExportDirectory(''), '.idgen');
    assert.equal(normalizeExportDirectory(undefined), '.idgen');
    assert.equal(normalizeExportDirectory('   '), '.idgen');
    assert.equal(normalizeExportDirectory('./'), '.idgen');
});

test('cannot escape the workspace folder', () => {
    assert.equal(normalizeExportDirectory('../../etc'), 'etc');
    assert.equal(normalizeExportDirectory('/tmp/out'), 'tmp/out');
    assert.equal(normalizeExportDirectory('a/./b'), 'a/b');
    assert.equal(normalizeExportDirectory('a//b'), 'a/b');
});
