import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getPeriodDateRange } from '../../lib/report-utils';

describe('Supporting: Date Range & Period Calculations', () => {
  // Reference date: Wednesday, 2026-11-25 14:30:00 local time
  const refDate = new Date(2026, 10, 25, 14, 30, 0, 0);

  it('computes today range accurately in local time', () => {
    const { startDate, endDate } = getPeriodDateRange('today', null, null, refDate);
    assert.equal(startDate.getFullYear(), 2026);
    assert.equal(startDate.getMonth(), 10);
    assert.equal(startDate.getDate(), 25);
    assert.equal(startDate.getHours(), 0);
    assert.equal(endDate.getHours(), 23);
    assert.equal(endDate.getMinutes(), 59);
    assert.equal(endDate.getMilliseconds(), 999);
  });

  it('computes week range starting from Sunday', () => {
    const { startDate, endDate } = getPeriodDateRange('week', null, null, refDate);
    // 2026-11-25 is Wednesday (day 3) -> Sunday is Nov 22
    assert.equal(startDate.getDate(), 22);
    assert.equal(endDate.getDate(), 25);
  });

  it('computes month and year ranges from the 1st day', () => {
    const monthRange = getPeriodDateRange('month', null, null, refDate);
    assert.equal(monthRange.startDate.getMonth(), 10);
    assert.equal(monthRange.startDate.getDate(), 1);

    const yearRange = getPeriodDateRange('year', null, null, refDate);
    assert.equal(yearRange.startDate.getFullYear(), 2026);
    assert.equal(yearRange.startDate.getMonth(), 0);
    assert.equal(yearRange.startDate.getDate(), 1);
  });

  it('computes all period starting from epoch', () => {
    const { startDate } = getPeriodDateRange('all', null, null, refDate);
    assert.equal(startDate.getTime(), 0);
  });

  it('supports custom startDate, endDate, and combined range', () => {
    const both = getPeriodDateRange('today', '2026-11-01', '2026-11-15', refDate);
    assert.equal(both.startDate.getFullYear(), 2026);
    assert.equal(both.startDate.getMonth(), 10);
    assert.equal(both.startDate.getDate(), 1);
    assert.equal(both.startDate.getHours(), 0);
    assert.equal(both.endDate.getDate(), 15);
    assert.equal(both.endDate.getHours(), 23);

    const onlyEnd = getPeriodDateRange('today', null, '2026-11-10', refDate);
    assert.equal(onlyEnd.startDate.getTime(), 0);
    assert.equal(onlyEnd.endDate.getDate(), 10);
  });
});
