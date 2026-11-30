import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { getCurrentSession } from '@/lib/auth';
import { getPeriodDateRange, escapeCSV, OUTLET_TIMEZONE } from '@/lib/report-utils';
import { isValidUuid } from '@/lib/validation';

interface ExportTransactionRow {
  invoice_number: string;
  date: string | Date;
  customer_name: string;
  type: string;
  total_item: number;
  grand_total: number;
  payment_status: string;
  created_by_name: string | null;
  paid_by_name: string | null;
  is_flagged: boolean;
  flag_note: string | null;
}

export async function GET(req: NextRequest) {
  try {
    const session = await getCurrentSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (session.role !== 'OWNER') {
      return NextResponse.json(
        { error: 'Hanya Owner yang memiliki izin untuk mengekspor laporan.' },
        { status: 403 }
      );
    }

    const period = (req.nextUrl.searchParams.get('period') || 'all') as
      | 'today'
      | 'week'
      | 'month'
      | 'year'
      | 'all';

    const rawStartDate = req.nextUrl.searchParams.get('startDate');
    const rawEndDate = req.nextUrl.searchParams.get('endDate');
    const rawUserId = req.nextUrl.searchParams.get('userId');

    const customStart = rawStartDate && /^\d{4}-\d{2}-\d{2}$/.test(rawStartDate) ? rawStartDate : null;
    const customEnd = rawEndDate && /^\d{4}-\d{2}-\d{2}$/.test(rawEndDate) ? rawEndDate : null;
    let userIdFilter: string | null = null;
    if (rawUserId && rawUserId.trim()) {
      if (!isValidUuid(rawUserId)) {
        return NextResponse.json({ error: 'Filter pegawai tidak valid.' }, { status: 400 });
      }
      userIdFilter = rawUserId.trim();
    }

    const { startDate, endDate } = getPeriodDateRange(period, customStart, customEnd);

    const params: unknown[] = [startDate, endDate];
    let userWhereSql = '';
    if (userIdFilter) {
      params.push(userIdFilter);
      userWhereSql = ` AND (created_by_user_id = $3 OR paid_by_user_id = $3)`;
    }

    const result = await query<ExportTransactionRow>(
      `SELECT 
        invoice_number, date, customer_name, type, total_item,
        grand_total, payment_status,
        created_by_name, paid_by_name, is_flagged, flag_note
       FROM transactions
       WHERE date >= $1 AND date <= $2${userWhereSql}
       ORDER BY date DESC`,
      params
    );

    const transactions = result.rows;

    const headers = [
      'No Nota',
      'Tanggal',
      'Pelanggan',
      'Jenis',
      'Total Item',
      'Total (Rp)',
      'Pembayaran',
      'Kasir Input',
      'Kasir Pelunas',
      'Status Masalah',
      'Catatan Masalah',
    ];

    const rows = transactions.map((t: ExportTransactionRow) => [
      escapeCSV(t.invoice_number),
      escapeCSV(new Date(t.date).toLocaleDateString('id-ID', { timeZone: OUTLET_TIMEZONE })),
      escapeCSV(t.customer_name),
      escapeCSV(t.type),
      escapeCSV(t.total_item),
      escapeCSV(t.grand_total),
      escapeCSV(t.payment_status === 'LUNAS' ? 'Lunas' : 'Belum Bayar'),
      escapeCSV(t.created_by_name || 'Kasir'),
      escapeCSV(t.paid_by_name || '-'),
      escapeCSV(t.is_flagged ? 'Bermasalah' : 'Normal'),
      escapeCSV(t.flag_note || ''),
    ]);

    const csv = [
      headers.join(','),
      ...rows.map((row: string[]) => row.join(',')),
    ].join('\n');

    const timestamp = new Date().toISOString().split('T')[0];

    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv',
        'Content-Disposition': `attachment; filename="merta_laundry_report_${timestamp}.csv"`,
      },
    });
  } catch (error) {
    console.error('Export CSV error:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan' }, { status: 500 });
  }
}
