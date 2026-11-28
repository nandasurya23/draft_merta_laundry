import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getLaundryInvoicePrefix, generateInvoiceNumber } from '../../lib/report-utils';

describe('Supporting: Custom Invoice Number & Date Format', () => {
  describe('getLaundryInvoicePrefix', () => {
    it('derives MRT from Merta Laundry and Laundry Merta', () => {
      assert.equal(getLaundryInvoicePrefix('Merta Laundry'), 'MRT');
      assert.equal(getLaundryInvoicePrefix('Laundry Merta'), 'MRT');
    });

    it('derives 3-letter consonant abbreviation for longer names', () => {
      assert.equal(getLaundryInvoicePrefix('Berkah Jaya'), 'BRK');
      assert.equal(getLaundryInvoicePrefix('Bersih Wangi'), 'BRS');
    });

    it('keeps short names (<= 3 letters) intact and strips symbols', () => {
      assert.equal(getLaundryInvoicePrefix('Ayu Laundry'), 'AYU');
      assert.equal(getLaundryInvoicePrefix('AB-12 Laundry'), 'AB');
    });

    it('falls back to TRX when name is empty or null', () => {
      assert.equal(getLaundryInvoicePrefix(''), 'TRX');
      assert.equal(getLaundryInvoicePrefix(null), 'TRX');
      assert.equal(getLaundryInvoicePrefix(undefined), 'TRX');
    });
  });

  describe('generateInvoiceNumber', () => {
    it('formats as PREFIX-DDMMYY-HEX and fits within VARCHAR(20)', () => {
      const sampleDate = new Date(2026, 10, 28, 10, 15, 0); // 28 Nov 2026
      const invoice = generateInvoiceNumber('Merta Laundry', sampleDate, 'a1b2c3');
      assert.equal(invoice, 'MRT-281126-A1B2C3');
      assert.ok(invoice.length <= 20);
    });

    it('dynamically updates prefix when laundry name changes', () => {
      const sampleDate = new Date(2026, 0, 5, 9, 0, 0); // 05 Jan 2026
      const invoice = generateInvoiceNumber('Cerah Laundry', sampleDate, 'ff00aa');
      assert.equal(invoice, 'CRH-050126-FF00AA');
    });

    it('generates a random 6-character hex suffix when randomHex is omitted', () => {
      const sampleDate = new Date(2026, 4, 9, 12, 0, 0); // 09 May 2026
      const invoice = generateInvoiceNumber('Merta Laundry', sampleDate);
      assert.match(invoice, /^MRT-090526-[0-9A-F]{6}$/);
    });
  });
});
