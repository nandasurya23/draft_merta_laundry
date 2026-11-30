import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatRupiahInput, parseRupiahInput } from '../../lib/format';

describe('Supporting: Rupiah Thousand-Separator Input Formatting', () => {
  it('formats numbers and raw digit strings with Indonesian dot separators', () => {
    assert.equal(formatRupiahInput(6000), '6.000');
    assert.equal(formatRupiahInput('6000'), '6.000');
    assert.equal(formatRupiahInput('50000'), '50.000');
    assert.equal(formatRupiahInput('1250000'), '1.250.000');
    assert.equal(formatRupiahInput('6.000'), '6.000');
    assert.equal(formatRupiahInput('Rp 15.000'), '15.000');
  });

  it('handles empty, null, undefined, and non-digit inputs cleanly', () => {
    assert.equal(formatRupiahInput(''), '');
    assert.equal(formatRupiahInput('abc'), '');
    assert.equal(formatRupiahInput(null), '');
    assert.equal(formatRupiahInput(undefined), '');
  });

  it('parses formatted strings back to integer rupiah values', () => {
    assert.equal(parseRupiahInput('6.000'), 6000);
    assert.equal(parseRupiahInput('50.000'), 50000);
    assert.equal(parseRupiahInput('1.250.000'), 1250000);
    assert.equal(parseRupiahInput(''), 0);
    assert.equal(parseRupiahInput(null), 0);
    assert.equal(parseRupiahInput(7500), 7500);
  });
});
