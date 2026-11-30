import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getPeriodDateRange } from '../../lib/report-utils';

describe('Supporting: Date Range & Period Calculations (WITA / UTC+8)', () => {
  // Reference date: Wednesday, 2026-11-25 14:30:00 WITA (= 06:30:00 UTC)
  const refDate = new Date('2026-11-25T14:30:00+08:00');

  it('computes today range accurately in WITA (UTC+8)', () => {
    const { startDate, endDate } = getPeriodDateRange('today', null, null, refDate);
    assert.equal(startDate.toISOString(), '2026-11-24T16:00:00.000Z');
    assert.equal(endDate.toISOString(), '2026-11-25T15:59:59.999Z');
  });

  it('handles early-morning WITA (01:00 WITA = previous day UTC) as the correct WITA date', () => {
    // 2026-11-30 01:00:00 WITA is 2026-11-29 17:00:00 UTC
    const earlyMorningWita = new Date('2026-11-30T01:00:00+08:00');
    const { startDate, endDate } = getPeriodDateRange('today', null, null, earlyMorningWita);
    assert.equal(startDate.toISOString(), '2026-11-29T16:00:00.000Z');
    assert.equal(endDate.toISOString(), '2026-11-30T15:59:59.999Z');
  });

  it('computes week range starting from Sunday in WITA', () => {
    const { startDate, endDate } = getPeriodDateRange('week', null, null, refDate);
    // 2026-11-25 is Wednesday (day 3) -> Sunday is Nov 22 00:00 WITA
    assert.equal(startDate.toISOString(), '2026-11-21T16:00:00.000Z');
    assert.equal(endDate.toISOString(), '2026-11-25T15:59:59.999Z');
  });

  it('computes month and year ranges from the 1st day in WITA', () => {
    const monthRange = getPeriodDateRange('month', null, null, refDate);
    assert.equal(monthRange.startDate.toISOString(), '2026-10-31T16:00:00.000Z');

    const yearRange = getPeriodDateRange('year', null, null, refDate);
    assert.equal(yearRange.startDate.toISOString(), '2025-12-31T16:00:00.000Z');
  });

  it('computes all period starting from epoch', () => {
    const { startDate } = getPeriodDateRange('all', null, null, refDate);
    assert.equal(startDate.getTime(), 0);
  });

  it('supports custom startDate, endDate, and combined range in WITA', () => {
    const both = getPeriodDateRange('today', '2026-11-01', '2026-11-15', refDate);
    assert.equal(both.startDate.toISOString(), '2026-10-31T16:00:00.000Z');
    assert.equal(both.endDate.toISOString(), '2026-11-15T15:59:59.999Z');

    const onlyEnd = getPeriodDateRange('today', null, '2026-11-10', refDate);
    assert.equal(onlyEnd.startDate.getTime(), 0);
    assert.equal(onlyEnd.endDate.toISOString(), '2026-11-10T15:59:59.999Z');
  });
});
