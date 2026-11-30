import { z } from 'zod';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string | null | undefined): boolean {
  return Boolean(value && UUID_REGEX.test(value.trim()));
}

export function parsePaginationParams(
  searchParams: URLSearchParams,
  options: { defaultLimit?: number; maxLimit?: number } = {}
): { limit: number; offset: number } {
  const defaultLimit = options.defaultLimit ?? 50;
  const maxLimit = options.maxLimit ?? 100;

  const rawLimit = Number.parseInt(searchParams.get('limit') || '', 10);
  const rawOffset = Number.parseInt(searchParams.get('offset') || '', 10);

  const limit = Number.isFinite(rawLimit)
    ? Math.min(Math.max(1, rawLimit), maxLimit)
    : defaultLimit;
  const offset = Number.isFinite(rawOffset) ? Math.max(0, rawOffset) : 0;

  return { limit, offset };
}

// Auth Schemas
export const LoginSchema = z.object({
  pin: z.string().min(1, 'PIN is required'),
});

// Customers Schemas
export const CreateCustomerSchema = z.object({
  name: z.string().min(1, 'Name is required').max(150),
  phone: z.string().max(20).optional().nullable(),
  customKiloanPrice: z.number().int().min(0).optional().nullable(),
  customItems: z
    .array(
      z.object({
        name: z.string().min(1),
        price: z.number().int().min(0),
      })
    )
    .optional()
    .nullable(),
});

export const UpdateCustomerSchema = CreateCustomerSchema.partial();

// Settings Schema
export const UpdateSettingsSchema = z.object({
  laundryName: z.string().min(1).max(150).optional(),
  address: z.string().optional(),
  phone: z.string().max(20).optional(),
  kiloanPrices: z
    .array(
      z.object({
        id: z.string().optional(),
        name: z.string().min(1),
        price: z.number().int().min(0),
      })
    )
    .optional(),
  satuanPrices: z
    .array(
      z.object({
        name: z.string().min(1),
        price: z.number().int().min(1),
      })
    )
    .optional()
    .nullable(),
});

// Transactions Schema
export const TransactionItemSchema = z.object({
  name: z.string().min(1),
  qty: z.number().int().min(0),
});

export const KiloDetailSchema = z.object({
  weight: z.number().min(0.1),
  pricePerKg: z.number().int().min(0),
  totalItemCount: z.number().int().min(0),
  items: z.array(TransactionItemSchema).optional(),
});

export const SatuanItemSchema = z.object({
  name: z.string().min(1),
  qty: z.number().int().min(1),
  unitPrice: z.number().int().min(0),
});

export const UnitDetailSchema = z.object({
  items: z.array(SatuanItemSchema),
});

export const CreateTransactionSchema = z
  .object({
    date: z.string().datetime().optional(),
    customerId: z.string().uuid().optional().nullable(),
    customerName: z.string().min(1).max(150),
    customerPhone: z.string().max(20).optional().nullable(),
    type: z.enum(['KILOAN', 'SATUAN', 'KILOAN_SATUAN']),
    kiloDetail: KiloDetailSchema.optional().nullable(),
    unitDetail: UnitDetailSchema.optional().nullable(),
    paymentStatus: z.enum(['BELUM_BAYAR', 'LUNAS']).default('BELUM_BAYAR'),
  })
  .superRefine((data, ctx) => {
    if (
      (data.type === 'KILOAN' || data.type === 'KILOAN_SATUAN') &&
      (!data.kiloDetail || data.kiloDetail.weight < 0.1)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['kiloDetail'],
        message: 'Detail kiloan dengan berat minimal 0.1 kg wajib diisi.',
      });
    }
    if (
      (data.type === 'SATUAN' || data.type === 'KILOAN_SATUAN') &&
      (!data.unitDetail || data.unitDetail.items.length === 0)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['unitDetail'],
        message: 'Minimal satu item pakaian satuan wajib diisi.',
      });
    }
  });

export const UpdateTransactionSchema = z.object({
  customerName: z.string().trim().min(1, 'Nama pelanggan wajib diisi').max(150).optional(),
  customerPhone: z.string().trim().max(20).optional().nullable(),
  type: z.enum(['KILOAN', 'SATUAN', 'KILOAN_SATUAN']).optional(),
  kiloDetail: KiloDetailSchema.optional().nullable(),
  unitDetail: UnitDetailSchema.optional().nullable(),
  paymentStatus: z.enum(['BELUM_BAYAR', 'LUNAS']).optional(),
  isFlagged: z.boolean().optional(),
  flagNote: z.string().trim().max(300, 'Catatan maksimal 300 karakter').optional().nullable(),
});

// User Schemas
export const CreateUserSchema = z.object({
  name: z.string().trim().min(2, 'Nama minimal 2 karakter').max(100, 'Nama maksimal 100 karakter'),
  pin: z.string().trim().regex(/^\d{4}$/, 'PIN harus berupa 4 digit angka'),
});

export const UpdateUserSchema = z.object({
  name: z.string().trim().min(2, 'Nama minimal 2 karakter').max(100, 'Nama maksimal 100 karakter').optional(),
  pin: z.string().trim().regex(/^\d{4}$/, 'PIN harus berupa 4 digit angka').optional(),
});

// Expense Schema
export const CreateExpenseSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal tidak valid').optional(),
  title: z.string().trim().min(1, 'Keterangan pengeluaran wajib diisi').max(200),
  amount: z.number().int().min(1, 'Nominal pengeluaran harus lebih dari 0'),
});

// Types
export type LoginInput = z.infer<typeof LoginSchema>;
export type CreateCustomerInput = z.infer<typeof CreateCustomerSchema>;
export type UpdateCustomerInput = z.infer<typeof UpdateCustomerSchema>;
export type UpdateSettingsInput = z.infer<typeof UpdateSettingsSchema>;
export type CreateTransactionInput = z.infer<typeof CreateTransactionSchema>;
export type UpdateTransactionInput = z.infer<typeof UpdateTransactionSchema>;
export type CreateUserInput = z.infer<typeof CreateUserSchema>;
export type UpdateUserInput = z.infer<typeof UpdateUserSchema>;
