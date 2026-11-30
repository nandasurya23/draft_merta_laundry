import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { getCurrentSession } from '@/lib/auth';
import { isValidUuid } from '@/lib/validation';

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getCurrentSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (session.role !== 'OWNER') {
      return NextResponse.json(
        { error: 'Hanya Owner yang berhak menghapus pengeluaran.' },
        { status: 403 }
      );
    }

    const { id } = await params;
    if (!isValidUuid(id)) {
      return NextResponse.json({ error: 'ID pengeluaran tidak valid.' }, { status: 400 });
    }
    const result = await query(
      'DELETE FROM expenses WHERE id = $1 RETURNING id',
      [id]
    );

    if (result.rows.length === 0) {
      return NextResponse.json({ error: 'Pengeluaran tidak ditemukan.' }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Delete expense error:', error);
    return NextResponse.json({ error: 'Gagal menghapus pengeluaran.' }, { status: 500 });
  }
}
