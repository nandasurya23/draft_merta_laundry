import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { getCurrentSession } from '@/lib/auth';
import { UpdateCustomerSchema, isValidUuid } from '@/lib/validation';

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getCurrentSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    if (!isValidUuid(id)) {
      return NextResponse.json({ error: 'ID pelanggan tidak valid' }, { status: 400 });
    }
    const body = await req.json();
    const validation = UpdateCustomerSchema.safeParse(body);
    if (!validation.success) {
      console.error('Customer update validation error:', validation.error);
      return NextResponse.json(
        { error: 'Data pelanggan tidak valid. Periksa kembali data yang diisi.' },
        { status: 400 }
      );
    }

    const { name, phone, customKiloanPrice, customItems } = validation.data;

    const updates: string[] = [];
    const values: unknown[] = [];
    let paramIndex = 1;

    if (name !== undefined) {
      updates.push(`name = $${paramIndex++}`);
      values.push(name);
    }
    if (phone !== undefined) {
      updates.push(`phone = $${paramIndex++}`);
      values.push(phone || null);
    }
    if (customKiloanPrice !== undefined) {
      updates.push(`custom_kiloan_price = $${paramIndex++}`);
      values.push(customKiloanPrice || null);
    }
    if (customItems !== undefined) {
      updates.push(`custom_items = $${paramIndex++}`);
      values.push(customItems ? JSON.stringify(customItems) : null);
    }

    if (updates.length === 0) {
      return NextResponse.json({ error: 'No fields to update' }, { status: 400 });
    }

    values.push(id);

    const result = await query(
      `UPDATE customers SET ${updates.join(', ')} WHERE id = $${paramIndex} RETURNING *`,
      values
    );

    if (result.rows.length === 0) {
      return NextResponse.json({ error: 'Customer not found' }, { status: 404 });
    }

    const customer = result.rows[0];

    return NextResponse.json({ data: customer });
  } catch (error) {
    console.error('Update customer error:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan' }, { status: 500 });
  }
}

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
        { error: 'Hanya Owner yang berhak menghapus data pelanggan.' },
        { status: 403 }
      );
    }

    const { id } = await params;
    if (!isValidUuid(id)) {
      return NextResponse.json({ error: 'ID pelanggan tidak valid' }, { status: 400 });
    }
    const result = await query('DELETE FROM customers WHERE id = $1 RETURNING id', [
      id,
    ]);

    if (result.rows.length === 0) {
      return NextResponse.json({ error: 'Customer not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error) {
    console.error('Delete customer error:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan' }, { status: 500 });
  }
}
