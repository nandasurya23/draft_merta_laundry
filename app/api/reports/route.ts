import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { getCurrentSession } from '@/lib/auth';
import { getPeriodDateRange, mergeCashierRecap } from '@/lib/report-utils';
import { isValidUuid } from '@/lib/validation';

export async function GET(req: NextRequest) {
  try {
    const session = await getCurrentSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let period = (req.nextUrl.searchParams.get('period') || 'all') as
      | 'today'
      | 'week'
      | 'month'
      | 'year'
      | 'all';

    const rawStartDate = req.nextUrl.searchParams.get('startDate');
    const rawEndDate = req.nextUrl.searchParams.get('endDate');
    const rawUserId = req.nextUrl.searchParams.get('userId');
    const rawFilter = req.nextUrl.searchParams.get('filter') || 'ALL';
    const summaryOnly = req.nextUrl.searchParams.get('summaryOnly') === 'true';
    const listFilter: 'ALL' | 'BELUM_BAYAR' | 'FLAGGED' =
      rawFilter === 'BELUM_BAYAR' || rawFilter === 'FLAGGED' ? rawFilter : 'ALL';

    let customStart: string | null = null;
    let customEnd: string | null = null;
    let userIdFilter: string | null = null;

    // Non-owner employees are strictly restricted to 'today' with no user/custom filters
    if (session.role !== 'OWNER') {
      period = 'today';
    } else {
      customStart = rawStartDate && /^\d{4}-\d{2}-\d{2}$/.test(rawStartDate) ? rawStartDate : null;
      customEnd = rawEndDate && /^\d{4}-\d{2}-\d{2}$/.test(rawEndDate) ? rawEndDate : null;
      if (rawUserId && rawUserId.trim()) {
        if (!isValidUuid(rawUserId)) {
          return NextResponse.json({ error: 'Filter pegawai tidak valid.' }, { status: 400 });
        }
        userIdFilter = rawUserId.trim();
      }
    }

    const { startDate, endDate } = getPeriodDateRange(period, customStart, customEnd);

    const statsParams: unknown[] = [startDate, endDate];
    let userWhereSql = '';
    let paidUserWhereSql = '';
    if (userIdFilter) {
      statsParams.push(userIdFilter);
      userWhereSql = ` AND (created_by_user_id = $3 OR paid_by_user_id = $3)`;
      paidUserWhereSql = ` AND COALESCE(paid_by_user_id, created_by_user_id) = $3`;
    }

    const listFilterSql =
      listFilter === 'BELUM_BAYAR'
        ? ` AND payment_status = 'BELUM_BAYAR'`
        : listFilter === 'FLAGGED'
        ? ` AND is_flagged = TRUE`
        : '';

    const statsPromise = query(
      `SELECT 
        COUNT(*) as total_transactions,
        COALESCE(SUM(CASE WHEN payment_status = 'BELUM_BAYAR' THEN grand_total ELSE 0 END), 0) as total_belum_bayar,
        COALESCE(SUM(grand_total), 0) as total_omzet,
        COALESCE(SUM(CASE WHEN is_flagged = TRUE THEN 1 ELSE 0 END), 0) as total_flagged
       FROM transactions
       WHERE date >= $1 AND date <= $2${userWhereSql}`,
      statsParams
    );

    // Cash received (Lunas) uses settlement timestamp COALESCE(paid_at, date) so it matches cashierRecap exactly
    const cashInPromise = query(
      `SELECT COALESCE(SUM(grand_total), 0) as total_lunas
       FROM transactions
       WHERE payment_status = 'LUNAS'
         AND COALESCE(paid_at, date) >= $1
         AND COALESCE(paid_at, date) <= $2${paidUserWhereSql}`,
      statsParams
    );

    const includeDetails = session.role === 'OWNER' && !summaryOnly;

    const createdRecapPromise =
      includeDetails
        ? query(
            `SELECT
              COALESCE(created_by_name, 'Kasir') AS cashier_name,
              COUNT(*) AS total_created_count
             FROM transactions
             WHERE date >= $1 AND date <= $2
             GROUP BY COALESCE(created_by_name, 'Kasir')`,
            [startDate, endDate]
          )
        : Promise.resolve({ rows: [] });

    const paidRecapPromise =
      includeDetails
        ? query(
            `SELECT
              COALESCE(paid_by_name, created_by_name, 'Kasir') AS cashier_name,
              COUNT(*) AS total_paid_count,
              COALESCE(SUM(grand_total), 0) AS total_cash_received
             FROM transactions
             WHERE payment_status = 'LUNAS'
               AND COALESCE(paid_at, date) >= $1
               AND COALESCE(paid_at, date) <= $2
             GROUP BY COALESCE(paid_by_name, created_by_name, 'Kasir')`,
            [startDate, endDate]
          )
        : Promise.resolve({ rows: [] });

    const transactionsPromise =
      includeDetails
        ? query(
            `SELECT
              id, invoice_number, date, customer_name, grand_total,
              payment_status, created_by_name, paid_by_name, paid_at,
              is_flagged, flag_note, last_edited_by_name, last_edit_note
             FROM transactions
             WHERE date >= $1 AND date <= $2${userWhereSql}${listFilterSql}
             ORDER BY date DESC
             LIMIT 100`,
            statsParams
          )
        : Promise.resolve({ rows: [] });

    const editedTransactionsPromise =
      includeDetails
        ? query(
            `SELECT id, invoice_number, customer_name, grand_total, last_edited_by_name, last_edit_note, updated_at
             FROM transactions
             WHERE last_edited_by_name IS NOT NULL
               AND updated_at >= $1
               AND updated_at <= $2${userWhereSql}
             ORDER BY updated_at DESC
             LIMIT 20`,
            statsParams
          )
        : Promise.resolve({ rows: [] });

    const expensesSummaryPromise =
      includeDetails
        ? query(
            `SELECT COALESCE(SUM(amount), 0) AS total_expenses
             FROM expenses
             WHERE date >= $1 AND date <= $2`,
            [startDate, endDate]
          )
        : Promise.resolve({ rows: [{ total_expenses: 0 }] });

    const expensesListPromise =
      includeDetails
        ? query(
            `SELECT id, date, title, amount, created_by_name
             FROM expenses
             WHERE date >= $1 AND date <= $2
             ORDER BY date DESC, created_at DESC
             LIMIT 50`,
            [startDate, endDate]
          )
        : Promise.resolve({ rows: [] });

    const [
      result,
      cashInResult,
      createdRecapResult,
      paidRecapResult,
      transactionsResult,
      editedResult,
      expensesSummaryResult,
      expensesListResult,
    ] = await Promise.all([
      statsPromise,
      cashInPromise,
      createdRecapPromise,
      paidRecapPromise,
      transactionsPromise,
      editedTransactionsPromise,
      expensesSummaryPromise,
      expensesListPromise,
    ]);

    const cashierRecap = mergeCashierRecap(
      createdRecapResult.rows as Array<{ cashier_name: string; total_created_count: string | number }>,
      paidRecapResult.rows as Array<{
        cashier_name: string;
        total_paid_count: string | number;
        total_cash_received: string | number;
      }>
    );

    const data = result.rows[0];
    const totalLunas = parseInt(String(cashInResult.rows[0]?.total_lunas || 0), 10);
    const totalExpenses = parseInt(String(expensesSummaryResult.rows[0]?.total_expenses || 0), 10);
    const netCash = userIdFilter ? totalLunas : totalLunas - totalExpenses;

    return NextResponse.json({
      data: {
        period,
        isFilteredByUser: Boolean(userIdFilter),
        totalTransactions: parseInt(data.total_transactions),
        totalOmzet: parseInt(data.total_omzet),
        totalLunas,
        totalBelumBayar: parseInt(data.total_belum_bayar),
        totalFlagged: parseInt(data.total_flagged),
        totalExpenses,
        netCash,
        expenses: expensesListResult.rows.map((row) => ({
          id: row.id as string,
          date: row.date as string,
          title: row.title as string,
          amount: parseInt(String(row.amount), 10),
          createdByName: (row.created_by_name as string) || 'Owner',
        })),
        cashierRecap,
        transactions: transactionsResult.rows.map((row) => ({
          id: row.id as string,
          invoiceNumber: row.invoice_number as string,
          date: row.date as string,
          customerName: row.customer_name as string,
          grandTotal: parseInt(String(row.grand_total), 10),
          paymentStatus: row.payment_status as string,
          createdByName: (row.created_by_name as string) || 'Kasir',
          paidByName: (row.paid_by_name as string) || null,
          paidAt: (row.paid_at as string) || null,
          isFlagged: Boolean(row.is_flagged),
          flagNote: (row.flag_note as string) || null,
          lastEditedByName: (row.last_edited_by_name as string) || null,
          lastEditNote: (row.last_edit_note as string) || null,
        })),
        editedTransactions: editedResult.rows.map((row) => ({
          id: row.id as string,
          invoiceNumber: row.invoice_number as string,
          customerName: row.customer_name as string,
          grandTotal: parseInt(String(row.grand_total), 10),
          lastEditedByName: row.last_edited_by_name as string,
          lastEditNote: (row.last_edit_note as string) || null,
          updatedAt: row.updated_at as string,
        })),
      },
    });
  } catch (error) {
    console.error('Get reports error:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan' }, { status: 500 });
  }
}
