import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { getCurrentSession } from '@/lib/auth';
import { CreateExpenseSchema } from '@/lib/validation';

export async function POST(req: NextRequest) {
  try {
    const session = await getCurrentSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (session.role !== 'OWNER') {
      return NextResponse.json(
        { error: 'Hanya Owner yang berhak mencatat pengeluaran.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const validation = CreateExpenseSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: validation.error.issues[0]?.message || 'Data pengeluaran tidak valid.' },
        { status: 400 }
      );
    }

    const { date, title, amount } = validation.data;

    let expenseDate = new Date();
    if (date) {
      const [y, m, d] = date.split('-').map(Number);
      expenseDate = new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
    }

    const result = await query(
      `INSERT INTO expenses (date, title, amount, created_by_user_id, created_by_name)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [expenseDate, title, amount, session.userId, session.userName]
    );

    return NextResponse.json({ data: result.rows[0] }, { status: 201 });
  } catch (error) {
    console.error('Create expense error:', error);
    return NextResponse.json({ error: 'Gagal menyimpan pengeluaran.' }, { status: 500 });
  }
}
