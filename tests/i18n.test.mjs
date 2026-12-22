import test from 'node:test';
import assert from 'node:assert/strict';
import { LANGS, MESSAGES, DEFAULT_LANG, translate, isLang } from '../js/i18n.js';

test('every language exposes exactly the same UI keys as English', () => {
  const baseKeys = Object.keys(MESSAGES[DEFAULT_LANG]).sort();
  for (const { code } of LANGS) {
    assert.ok(MESSAGES[code], `missing messages for ${code}`);
    const keys = Object.keys(MESSAGES[code]).sort();
    const missing = baseKeys.filter((k) => !keys.includes(k));
    const extra = keys.filter((k) => !baseKeys.includes(k));
    assert.deepEqual(missing, [], `${code} is missing keys`);
    assert.deepEqual(extra, [], `${code} has extra keys`);
  }
});

test('no translation is empty and placeholders match the English source', () => {
  const placeholderRe = /\{[a-zA-Z]+\}/g;
  for (const { code } of LANGS) {
    for (const [key, value] of Object.entries(MESSAGES[code])) {
      assert.equal(typeof value, 'string', `${code}.${key} must be a string`);
      assert.ok(value.trim().length > 0, `${code}.${key} is empty`);
      const expected = (MESSAGES[DEFAULT_LANG][key].match(placeholderRe) || []).sort();
      const actual = (value.match(placeholderRe) || []).sort();
      assert.deepEqual(actual, expected, `${code}.${key} placeholder mismatch`);
    }
  }
});

test('translate falls back to English and interpolates variables', () => {
  assert.equal(translate('ko', 'common.play'), '플레이');
  assert.equal(translate('en', 'rally.share', { score: 120, combo: 5, url: 'u' }).includes('120 pts'), true);
  assert.equal(translate('vi', 'word.wordWas', { word: 'CRANE' }), 'Đáp án là CRANE');
  assert.equal(translate('de', 'common.play'), 'Play', 'unknown language falls back to en');
  assert.equal(translate('en', 'no.such.key'), 'no.such.key');
  assert.equal(isLang('zh-TW'), true);
  assert.equal(isLang('zh'), false);
  assert.equal(LANGS.length, 5);
});
