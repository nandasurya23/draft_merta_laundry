import { NextRequest, NextResponse } from 'next/server';
import { query, getClient } from '@/lib/db';
import { getCurrentSession } from '@/lib/auth';
import { UpdateTransactionSchema } from '@/lib/validation';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const result = await query('SELECT * FROM transactions WHERE id = $1', [id]);

    if (result.rows.length === 0) {
      return NextResponse.json({ error: 'Transaction not found' }, { status: 404 });
    }

    const transaction = result.rows[0];

    return NextResponse.json({ data: transaction });
  } catch (error) {
    console.error('Get transaction error:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan' }, { status: 500 });
  }
}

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
    const body = await req.json();
    const validation = UpdateTransactionSchema.safeParse(body);
    if (!validation.success) {
      console.error('Transaction update validation error:', validation.error);
      return NextResponse.json(
        { error: validation.error.issues[0]?.message || 'Data yang dikirim tidak valid.' },
        { status: 400 }
      );
    }

    const {
      customerName,
      customerPhone,
      type,
      kiloDetail,
      unitDetail,
      paymentStatus,
      laundryStatus,
      isFlagged,
      flagNote,
    } = validation.data;

    const isEditingDetails =
      customerName !== undefined ||
      customerPhone !== undefined ||
      type !== undefined ||
      kiloDetail !== undefined ||
      unitDetail !== undefined;

    const client = await getClient();

    try {
      await client.query('BEGIN');

      const existingResult = await client.query(
        'SELECT * FROM transactions WHERE id = $1 FOR UPDATE',
        [id]
      );

      if (existingResult.rows.length === 0) {
        await client.query('ROLLBACK');
        return NextResponse.json({ error: 'Transaction not found' }, { status: 404 });
      }

      const existing = existingResult.rows[0];

      // Anti-fraud Lock 1: Non-owner cannot revert LUNAS back to BELUM_BAYAR
      if (
        existing.payment_status === 'LUNAS' &&
        paymentStatus === 'BELUM_BAYAR' &&
        session.role !== 'OWNER'
      ) {
        await client.query('ROLLBACK');
        return NextResponse.json(
          { error: 'Hanya Owner yang dapat mengubah status Lunas kembali ke Belum Bayar.' },
          { status: 403 }
        );
      }

      // Anti-fraud Lock 2: Non-owner cannot edit details of a LUNAS transaction
      if (
        existing.payment_status === 'LUNAS' &&
        isEditingDetails &&
        session.role !== 'OWNER'
      ) {
        await client.query('ROLLBACK');
        return NextResponse.json(
          { error: 'Nota yang sudah Lunas hanya dapat diedit oleh Owner.' },
          { status: 403 }
        );
      }

      // Owner-only Lock 3: Only Owner can flag/unflag a transaction as problematic
      if (
        (isFlagged !== undefined || flagNote !== undefined) &&
        session.role !== 'OWNER'
      ) {
        await client.query('ROLLBACK');
        return NextResponse.json(
          { error: 'Hanya Owner yang dapat menandai transaksi bermasalah.' },
          { status: 403 }
        );
      }

      const updates: string[] = ['updated_at = CURRENT_TIMESTAMP'];
      const values: unknown[] = [];
      let paramIndex = 1;

      if (isEditingDetails) {
        const nextType = (type ?? existing.type) as 'KILOAN' | 'SATUAN' | 'KILOAN_SATUAN';
        const nextKiloDetail =
          nextType === 'SATUAN'
            ? null
            : kiloDetail !== undefined
            ? kiloDetail
            : existing.kilo_detail;
        const nextUnitDetail =
          nextType === 'KILOAN'
            ? null
            : unitDetail !== undefined
            ? unitDetail
            : existing.unit_detail;

        if (
          (nextType === 'KILOAN' || nextType === 'KILOAN_SATUAN') &&
          (!nextKiloDetail || nextKiloDetail.weight <= 0)
        ) {
          await client.query('ROLLBACK');
          return NextResponse.json(
            { error: 'Mohon masukkan berat cucian kiloan (kg) yang valid.' },
            { status: 400 }
          );
        }

        if (
          (nextType === 'SATUAN' || nextType === 'KILOAN_SATUAN') &&
          (!nextUnitDetail || !nextUnitDetail.items || nextUnitDetail.items.length === 0)
        ) {
          await client.query('ROLLBACK');
          return NextResponse.json(
            { error: 'Mohon pilih minimal satu item pakaian satuan.' },
            { status: 400 }
          );
        }

        let grandTotal = 0;
        let totalItem = 0;

        if (nextKiloDetail) {
          grandTotal += Math.round(nextKiloDetail.weight * nextKiloDetail.pricePerKg);
          totalItem += nextKiloDetail.totalItemCount || 0;
        }

        if (nextUnitDetail) {
          grandTotal += nextUnitDetail.items.reduce(
            (sum: number, item: { qty: number; unitPrice: number }) =>
              sum + Math.round(item.qty * item.unitPrice),
            0
          );
          totalItem += nextUnitDetail.items.reduce(
            (sum: number, item: { qty: number }) => sum + item.qty,
            0
          );
        }

        const oldTotal = Number(existing.grand_total);
        const totalDiff = grandTotal - oldTotal;
        if (existing.customer_id && totalDiff !== 0) {
          await client.query(
            `UPDATE customers SET
              total_spent = GREATEST(0, total_spent + $1)
             WHERE id = $2`,
            [totalDiff, existing.customer_id]
          );
        }

        if (customerName !== undefined) {
          updates.push(`customer_name = $${paramIndex++}`);
          values.push(customerName);
        }
        if (customerPhone !== undefined) {
          updates.push(`customer_phone = $${paramIndex++}`);
          values.push(customerPhone || null);
        }
        updates.push(`type = $${paramIndex++}`);
        values.push(nextType);
        updates.push(`kilo_detail = $${paramIndex++}`);
        values.push(nextKiloDetail ? JSON.stringify(nextKiloDetail) : null);
        updates.push(`unit_detail = $${paramIndex++}`);
        values.push(nextUnitDetail ? JSON.stringify(nextUnitDetail) : null);
        updates.push(`grand_total = $${paramIndex++}`);
        values.push(grandTotal);
        updates.push(`total_item = $${paramIndex++}`);
        values.push(totalItem);

        updates.push(`last_edited_by_name = $${paramIndex++}`);
        values.push(session.userName);

        if (totalDiff !== 0) {
          const noteText = `Total diubah: Rp ${oldTotal.toLocaleString('id-ID')} -> Rp ${grandTotal.toLocaleString('id-ID')}`;
          updates.push(`last_edit_note = $${paramIndex++}`);
          values.push(noteText);
        } else if (!existing.last_edit_note) {
          updates.push(`last_edit_note = $${paramIndex++}`);
          values.push('Rincian nota diperbarui');
        }
      }

      if (paymentStatus) {
        updates.push(`payment_status = $${paramIndex++}`);
        values.push(paymentStatus);

        if (paymentStatus === 'LUNAS' && existing.payment_status !== 'LUNAS') {
          updates.push(`paid_by_user_id = $${paramIndex++}`);
          values.push(session.userId);
          updates.push(`paid_by_name = $${paramIndex++}`);
          values.push(session.userName);
          updates.push(`paid_at = CURRENT_TIMESTAMP`);
        } else if (paymentStatus === 'BELUM_BAYAR' && existing.payment_status === 'LUNAS') {
          updates.push(`paid_by_user_id = NULL`);
          updates.push(`paid_by_name = NULL`);
          updates.push(`paid_at = NULL`);
        }
      }
      if (laundryStatus) {
        updates.push(`laundry_status = $${paramIndex++}`);
        values.push(laundryStatus);
      }
      if (isFlagged !== undefined) {
        updates.push(`is_flagged = $${paramIndex++}`);
        values.push(isFlagged);
        if (!isFlagged) {
          updates.push(`flag_note = NULL`);
        } else if (flagNote !== undefined) {
          updates.push(`flag_note = $${paramIndex++}`);
          values.push(flagNote || null);
        }
      } else if (flagNote !== undefined) {
        updates.push(`flag_note = $${paramIndex++}`);
        values.push(flagNote || null);
      }

      values.push(id);

      const result = await client.query(
        `UPDATE transactions SET ${updates.join(', ')} WHERE id = $${paramIndex} RETURNING *`,
        values
      );

      await client.query('COMMIT');

      return NextResponse.json({ data: result.rows[0] });
    } catch (dbError) {
      await client.query('ROLLBACK');
      throw dbError;
    } finally {
      client.release();
    }
  } catch (error) {
    console.error('Update transaction error:', error);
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
        { error: 'Hanya Owner yang berhak menghapus transaksi.' },
        { status: 403 }
      );
    }

    const client = await getClient();
    try {
      const { id } = await params;

      await client.query('BEGIN');

    const txnResult = await client.query(
      'SELECT customer_id, grand_total FROM transactions WHERE id = $1 FOR UPDATE',
      [id]
    );

    if (txnResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return NextResponse.json({ error: 'Transaction not found' }, { status: 404 });
    }

    const { customer_id, grand_total } = txnResult.rows[0];

    await client.query('DELETE FROM transactions WHERE id = $1', [id]);

    if (customer_id) {
      await client.query(
        `UPDATE customers SET 
          total_transactions = GREATEST(0, total_transactions - 1),
          total_spent = GREATEST(0, total_spent - $1)
         WHERE id = $2`,
        [grand_total, customer_id]
      );
    }

    await client.query('COMMIT');

      return NextResponse.json({ success: true });
    } catch (error) {
      await client.query('ROLLBACK');
      console.error('Delete transaction error:', error);
      return NextResponse.json({ error: 'Terjadi kesalahan' }, { status: 500 });
    } finally {
      client.release();
    }
  } catch (error) {
    console.error('Delete transaction session error:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan pada server' }, { status: 500 });
  }
}
