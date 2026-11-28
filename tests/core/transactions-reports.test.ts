import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calculateTransactionTotals, mergeCashierRecap } from '../../lib/report-utils';

describe('Core: Transaction Totals & Cashier Recap', () => {
  describe('calculateTransactionTotals', () => {
    it('computes totals for KILOAN only including decimal weight rounding', () => {
      const result = calculateTransactionTotals(
        { weight: 2.35, pricePerKg: 6000, totalItemCount: 12 },
        null
      );
      assert.equal(result.grandTotal, 14100);
      assert.equal(result.totalItem, 12);
    });

    it('computes totals for SATUAN only', () => {
      const result = calculateTransactionTotals(null, {
        items: [
          { name: 'Bed Cover', qty: 2, unitPrice: 25000 },
          { name: 'Jas', qty: 1, unitPrice: 15000 },
        ],
      });
      assert.equal(result.grandTotal, 65000);
      assert.equal(result.totalItem, 3);
    });

    it('computes combined totals for KILOAN_SATUAN', () => {
      const result = calculateTransactionTotals(
        { weight: 3, pricePerKg: 6000, totalItemCount: 15 },
        { items: [{ name: 'Selimut', qty: 2, unitPrice: 12000 }] }
      );
      assert.equal(result.grandTotal, 42000);
      assert.equal(result.totalItem, 17);
    });

    it('returns zero totals when both details are null or undefined', () => {
      assert.deepEqual(calculateTransactionTotals(null, undefined), {
        grandTotal: 0,
        totalItem: 0,
      });
    });
  });

  describe('mergeCashierRecap', () => {
    it('merges created counts and paid cash per cashier and sorts by cash received DESC', () => {
      const created = [
        { cashier_name: 'Pegawai A', total_created_count: '5' },
        { cashier_name: 'Pegawai B', total_created_count: 3 },
      ];
      const paid = [
        { cashier_name: 'Pegawai A', total_paid_count: '2', total_cash_received: '45000' },
        { cashier_name: 'Pegawai B', total_paid_count: '4', total_cash_received: '120000' },
      ];

      const recap = mergeCashierRecap(created, paid);
      assert.equal(recap.length, 2);
      assert.deepEqual(recap[0], {
        cashierName: 'Pegawai B',
        totalCreatedCount: 3,
        totalPaidCount: 4,
        totalCashReceived: 120000,
      });
      assert.deepEqual(recap[1], {
        cashierName: 'Pegawai A',
        totalCreatedCount: 5,
        totalPaidCount: 2,
        totalCashReceived: 45000,
      });
    });

    it('handles cashier who only accepted payment without creating new notes in period', () => {
      const recap = mergeCashierRecap(
        [{ cashier_name: 'Pegawai A', total_created_count: 2 }],
        [{ cashier_name: 'Pegawai B', total_paid_count: 1, total_cash_received: 30000 }]
      );

      assert.equal(recap.length, 2);
      assert.equal(recap[0].cashierName, 'Pegawai B');
      assert.equal(recap[0].totalCreatedCount, 0);
      assert.equal(recap[0].totalCashReceived, 30000);
      assert.equal(recap[1].cashierName, 'Pegawai A');
      assert.equal(recap[1].totalPaidCount, 0);
    });

    it('returns empty array when no rows exist', () => {
      assert.deepEqual(mergeCashierRecap([], []), []);
    });
  });
});
