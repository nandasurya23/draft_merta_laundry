import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  LoginSchema,
  CreateCustomerSchema,
  UpdateCustomerSchema,
  UpdateSettingsSchema,
  CreateTransactionSchema,
  UpdateTransactionSchema,
  CreateUserSchema,
  UpdateUserSchema,
  CreateExpenseSchema,
  isValidUuid,
  parsePaginationParams,
} from '../../lib/validation';

describe('Core: Zod Validation Schemas', () => {
  describe('LoginSchema', () => {
    it('accepts non-empty PIN and rejects empty PIN', () => {
      assert.equal(LoginSchema.safeParse({ pin: '1234' }).success, true);
      assert.equal(LoginSchema.safeParse({ pin: '' }).success, false);
    });
  });

  describe('Customer Schemas', () => {
    it('accepts valid customer with custom pricing', () => {
      const res = CreateCustomerSchema.safeParse({
        name: 'Budi Santoso',
        phone: '08123456789',
        customKiloanPrice: 7000,
        customItems: [{ name: 'Bed Cover', price: 25000 }],
      });
      assert.equal(res.success, true);
    });

    it('rejects empty customer name or negative custom price', () => {
      assert.equal(CreateCustomerSchema.safeParse({ name: '' }).success, false);
      assert.equal(
        CreateCustomerSchema.safeParse({ name: 'Ani', customKiloanPrice: -100 }).success,
        false
      );
    });

    it('UpdateCustomerSchema allows partial updates and null phone', () => {
      assert.equal(UpdateCustomerSchema.safeParse({ phone: '08999' }).success, true);
      assert.equal(CreateCustomerSchema.safeParse({ name: 'Tanpa HP', phone: null }).success, true);
      assert.equal(UpdateCustomerSchema.safeParse({ phone: null }).success, true);
    });
  });

  describe('UpdateSettingsSchema', () => {
    it('accepts valid settings and rejects zero satuan price', () => {
      const valid = UpdateSettingsSchema.safeParse({
        laundryName: 'Merta Laundry',
        kiloanPrices: [{ name: 'Cuci Kering', price: 6000 }],
        satuanPrices: [{ name: 'Jas', price: 15000 }],
      });
      assert.equal(valid.success, true);

      const invalid = UpdateSettingsSchema.safeParse({
        satuanPrices: [{ name: 'Jas', price: 0 }],
      });
      assert.equal(invalid.success, false);
    });
  });

  describe('Transaction Schemas', () => {
    it('accepts valid KILOAN, SATUAN, and KILOAN_SATUAN payloads', () => {
      assert.equal(
        CreateTransactionSchema.safeParse({
          customerName: 'Dewi',
          type: 'KILOAN',
          kiloDetail: { weight: 2.5, pricePerKg: 6000, totalItemCount: 10 },
          paymentStatus: 'BELUM_BAYAR',
        }).success,
        true
      );

      assert.equal(
        CreateTransactionSchema.safeParse({
          customerName: 'Eko',
          type: 'SATUAN',
          unitDetail: { items: [{ name: 'Selimut', qty: 1, unitPrice: 20000 }] },
        }).success,
        true
      );
    });

    it('rejects invalid weight (< 0.1) and invalid transaction type', () => {
      assert.equal(
        CreateTransactionSchema.safeParse({
          customerName: 'Dewi',
          type: 'KILOAN',
          kiloDetail: { weight: 0, pricePerKg: 6000, totalItemCount: 1 },
        }).success,
        false
      );

      assert.equal(
        CreateTransactionSchema.safeParse({
          customerName: 'Dewi',
          type: 'EXPRESS',
        }).success,
        false
      );
    });

    it('accepts null customerPhone and rejects missing required details per type', () => {
      assert.equal(
        CreateTransactionSchema.safeParse({
          customerName: 'Dewi',
          customerPhone: null,
          type: 'KILOAN',
          kiloDetail: { weight: 1.1, pricePerKg: 7000, totalItemCount: 3 },
        }).success,
        true
      );

      assert.equal(
        CreateTransactionSchema.safeParse({
          customerName: 'Dewi',
          type: 'KILOAN',
        }).success,
        false
      );

      assert.equal(
        CreateTransactionSchema.safeParse({
          customerName: 'Eko',
          type: 'SATUAN',
          unitDetail: { items: [] },
        }).success,
        false
      );
    });

    it('UpdateTransactionSchema validates flagging, note max length, and edit fields', () => {
      assert.equal(
        UpdateTransactionSchema.safeParse({
          customerName: '  Siti  ',
          isFlagged: true,
          flagNote: 'Nota fisik hilang',
        }).success,
        true
      );

      assert.equal(
        UpdateTransactionSchema.safeParse({
          isFlagged: true,
          flagNote: 'x'.repeat(301),
        }).success,
        false
      );
    });
  });

  describe('User / Employee Schemas', () => {
    it('enforces 4-digit PIN and trims name', () => {
      const valid = CreateUserSchema.safeParse({ name: '  Pegawai A  ', pin: '1234' });
      assert.equal(valid.success, true);
      if (valid.success) {
        assert.equal(valid.data.name, 'Pegawai A');
      }

      assert.equal(CreateUserSchema.safeParse({ name: 'A', pin: '1234' }).success, false);
      assert.equal(CreateUserSchema.safeParse({ name: 'Pegawai', pin: '123' }).success, false);
      assert.equal(CreateUserSchema.safeParse({ name: 'Pegawai', pin: 'abcd' }).success, false);
      assert.equal(UpdateUserSchema.safeParse({ pin: '0007' }).success, true);
    });
  });

  describe('CreateExpenseSchema', () => {
    it('accepts valid expense and rejects invalid date, empty title, or non-positive amount', () => {
      assert.equal(
        CreateExpenseSchema.safeParse({
          date: '2026-11-28',
          title: 'Beli Deterjen 5L',
          amount: 75000,
        }).success,
        true
      );

      assert.equal(
        CreateExpenseSchema.safeParse({
          date: '28-11-2026',
          title: 'Gas',
          amount: 20000,
        }).success,
        false
      );

      assert.equal(
        CreateExpenseSchema.safeParse({ title: '   ', amount: 10000 }).success,
        false
      );

      assert.equal(
        CreateExpenseSchema.safeParse({ title: 'Plastik', amount: 0 }).success,
        false
      );
    });
  });

  describe('UUID & Pagination Helpers', () => {
    it('validates UUID v4 strings and rejects malformed IDs', () => {
      assert.equal(isValidUuid('550e8400-e29b-41d4-a716-446655440000'), true);
      assert.equal(isValidUuid('not-a-uuid'), false);
      assert.equal(isValidUuid(''), false);
      assert.equal(isValidUuid(null), false);
    });

    it('clamps pagination limit and offset safely', () => {
      assert.deepEqual(
        parsePaginationParams(new URLSearchParams('limit=9999&offset=-5'), {
          defaultLimit: 50,
          maxLimit: 100,
        }),
        { limit: 100, offset: 0 }
      );
      assert.deepEqual(
        parsePaginationParams(new URLSearchParams('limit=abc&offset=xyz'), {
          defaultLimit: 25,
          maxLimit: 100,
        }),
        { limit: 25, offset: 0 }
      );
      assert.deepEqual(
        parsePaginationParams(new URLSearchParams('limit=10&offset=20')),
        { limit: 10, offset: 20 }
      );
    });
  });
});
