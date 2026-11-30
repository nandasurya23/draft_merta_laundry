import { NextRequest, NextResponse } from 'next/server';
import { query, getClient } from '@/lib/db';
import { CreateTransactionSchema, parsePaginationParams } from '@/lib/validation';
import { getCurrentSession } from '@/lib/auth';
import { calculateTransactionTotals, generateInvoiceNumber } from '@/lib/report-utils';

export async function GET(req: NextRequest) {
  try {
    const session = await getCurrentSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const search = req.nextUrl.searchParams.get('search') || '';
    const paymentStatus = req.nextUrl.searchParams.get('paymentStatus') || '';
    const startDate = req.nextUrl.searchParams.get('startDate') || '';
    const endDate = req.nextUrl.searchParams.get('endDate') || '';
    const { limit, offset } = parsePaginationParams(req.nextUrl.searchParams, {
      defaultLimit: 50,
      maxLimit: 100,
    });

    let whereSql = ' WHERE 1=1';
    const params: unknown[] = [];
    let paramIndex = 1;

    if (search) {
      whereSql += ` AND (invoice_number ILIKE $${paramIndex} OR customer_name ILIKE $${paramIndex})`;
      params.push(`%${search}%`);
      paramIndex++;
    }
    if (paymentStatus) {
      whereSql += ` AND payment_status = $${paramIndex}`;
      params.push(paymentStatus);
      paramIndex++;
    }
    if (startDate) {
      whereSql += ` AND date >= $${paramIndex}`;
      params.push(startDate);
      paramIndex++;
    }
    if (endDate) {
      whereSql += ` AND date <= $${paramIndex}`;
      params.push(endDate);
      paramIndex++;
    }

    const countPromise = query(
      `SELECT COUNT(*) as count FROM transactions${whereSql}`,
      [...params]
    );

    const queryParams = [...params, limit, offset];
    const sql = `SELECT
      id, invoice_number, date, customer_id, customer_name, customer_phone,
      type, grand_total, total_item, payment_status,
      created_by_name, paid_by_name, paid_at, is_flagged, created_at, updated_at
     FROM transactions${whereSql}
     ORDER BY date DESC, created_at DESC, id DESC
     LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    const dataPromise = query(sql, queryParams);

    const [countResult, result] = await Promise.all([countPromise, dataPromise]);
    const total = parseInt(countResult.rows[0].count);

    return NextResponse.json({ data: result.rows, total });
  } catch (error) {
    console.error('Get transactions error:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getCurrentSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const validation = CreateTransactionSchema.safeParse(body);
    if (!validation.success) {
      console.error('Transaction validation error:', validation.error);
      return NextResponse.json(
        { error: 'Data transaksi tidak valid. Periksa kembali data yang diisi.' },
        { status: 400 }
      );
    }

    const {
      date,
      customerId,
      customerName,
      customerPhone,
      type,
      kiloDetail,
      unitDetail,
      paymentStatus,
    } = validation.data;

    const transactionDate = date ? new Date(date) : new Date();

    const effectiveKiloDetail = type === 'SATUAN' ? null : (kiloDetail ?? null);
    const effectiveUnitDetail = type === 'KILOAN' ? null : (unitDetail ?? null);
    const { grandTotal, totalItem } = calculateTransactionTotals(
      effectiveKiloDetail,
      effectiveUnitDetail
    );

    const client = await getClient();

    try {
      await client.query('BEGIN');

      const settingsResult = await client.query(
        'SELECT laundry_name FROM settings WHERE id = 1'
      );
      const laundryName = settingsResult.rows[0]?.laundry_name || 'Merta Laundry';
      const invoiceNumber = generateInvoiceNumber(laundryName, transactionDate);

      const isPaidImmediately = paymentStatus === 'LUNAS';
      const result = await client.query(
        `INSERT INTO transactions (
          invoice_number, date, customer_id, customer_name, customer_phone,
          type, kilo_detail, unit_detail, grand_total, total_item,
          payment_status, created_by_user_id, created_by_name,
          paid_by_user_id, paid_by_name, paid_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
        RETURNING *`,
        [
          invoiceNumber,
          transactionDate,
          customerId || null,
          customerName,
          customerPhone || null,
          type,
          effectiveKiloDetail ? JSON.stringify(effectiveKiloDetail) : null,
          effectiveUnitDetail ? JSON.stringify(effectiveUnitDetail) : null,
          grandTotal,
          totalItem,
          paymentStatus,
          session.userId,
          session.userName,
          isPaidImmediately ? session.userId : null,
          isPaidImmediately ? session.userName : null,
          isPaidImmediately ? new Date() : null,
        ]
      );

      const transaction = result.rows[0];

      if (customerId) {
        await client.query(
          `UPDATE customers SET
            total_transactions = total_transactions + 1,
            total_spent = total_spent + $1
           WHERE id = $2`,
          [grandTotal, customerId]
        );
      }

      await client.query('COMMIT');

      return NextResponse.json(
        { data: transaction },
        { status: 201 }
      );
    } catch (dbError) {
      await client.query('ROLLBACK');
      throw dbError;
    } finally {
      client.release();
    }
  } catch (error) {
    console.error('Create transaction error:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan' }, { status: 500 });
  }
}
