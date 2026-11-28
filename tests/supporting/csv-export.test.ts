import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { escapeCSV } from '../../lib/report-utils';

describe('Supporting: CSV Escaping & Formula Injection Protection', () => {
  it('returns plain strings and numbers unchanged when safe', () => {
    assert.equal(escapeCSV('Merta Laundry'), 'Merta Laundry');
    assert.equal(escapeCSV(50000), '50000');
  });

  it('returns empty string for null or undefined', () => {
    assert.equal(escapeCSV(null), '');
    assert.equal(escapeCSV(undefined), '');
  });

  it('quotes values containing commas, quotes, or newlines', () => {
    assert.equal(escapeCSV('Budi, S.Kom'), '"Budi, S.Kom"');
    assert.equal(escapeCSV('Jas "VIP"'), '"Jas ""VIP"""');
    assert.equal(escapeCSV('Baris 1\nBaris 2'), '"Baris 1\nBaris 2"');
  });

  it('neutralizes CSV formula injection prefixes (=, +, -, @, tab, CR)', () => {
    assert.equal(escapeCSV('=SUM(A1:A2)'), "'=SUM(A1:A2)");
    assert.equal(escapeCSV('+cmd|calc'), "'+cmd|calc");
    assert.equal(escapeCSV('-1+1'), "'-1+1");
    assert.equal(escapeCSV('@SUM(A1)'), "'@SUM(A1)");
    assert.equal(escapeCSV('@SUM(1,2)'), '"\'@SUM(1,2)"');
    assert.equal(escapeCSV('\t123'), "'\t123");
  });
});
