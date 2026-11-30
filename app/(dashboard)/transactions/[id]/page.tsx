'use client';

import { useState, useEffect, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  Printer,
  ArrowLeft,
  Scale,
  Shirt,
  CheckCircle2,
  Clock,
  Trash2,
  Phone,
  User,
  Calendar,
  Receipt,
  AlertCircle,
  RotateCcw,
  Pencil,
  X,
  Plus,
  Minus,
  Layers,
  Sparkles,
  Flag,
} from 'lucide-react';
import { SkeletonDetailPage } from '@/components/ui/Skeleton';
import { ButtonSpinner } from '@/components/ui/Spinner';
import { useUser } from '../../UserContext';
import { formatRupiahInput, parseRupiahInput } from '@/lib/format';
import { getCached, setCached, invalidateCache } from '@/lib/client-cache';

interface PriceItem {
  id?: string;
  name: string;
  price: number;
}

interface Transaction {
  id: string;
  invoice_number: string;
  date: string;
  customer_name: string;
  customer_phone?: string | null;
  type: string;
  grand_total: number;
  payment_status: string;
  created_by_name?: string | null;
  paid_by_name?: string | null;
  paid_at?: string | null;
  last_edited_by_name?: string | null;
  last_edit_note?: string | null;
  is_flagged?: boolean;
  flag_note?: string | null;
  kilo_detail?: {
    weight: number;
    pricePerKg: number;
    totalItemCount?: number;
  };
  unit_detail?: {
    items: Array<{ name: string; qty: number; unitPrice: number }>;
  };
}

interface OutletSettings {
  laundry_name: string;
  address?: string;
  phone?: string;
}

export default function TransactionDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { user } = useUser();
  const isOwner = user?.role === 'OWNER';
  const txnCacheKey = `/api/transactions/${params.id}`;
  const cachedTxnInit = getCached<Transaction>(txnCacheKey);
  const cachedSettingsInit = getCached<{
    laundry_name?: string;
    address?: string;
    phone?: string;
    kiloan_prices?: PriceItem[];
    satuan_prices?: PriceItem[];
  }>('/api/settings');

  const [txn, setTxn] = useState<Transaction | null>(() => cachedTxnInit?.data ?? null);
  const [outlet, setOutlet] = useState<OutletSettings>(() => ({
    laundry_name: cachedSettingsInit?.data?.laundry_name || 'Merta Laundry',
    address: cachedSettingsInit?.data?.address || '',
    phone: cachedSettingsInit?.data?.phone || '',
  }));
  const [loading, setLoading] = useState(() => !cachedTxnInit);
  const [updating, setUpdating] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showFlagModal, setShowFlagModal] = useState(false);
  const [flagNoteInput, setFlagNoteInput] = useState('');
  const [flagSaving, setFlagSaving] = useState(false);
  const [kiloanPackages, setKiloanPackages] = useState<PriceItem[]>(
    () => cachedSettingsInit?.data?.kiloan_prices || []
  );
  const [satuanPresets, setSatuanPresets] = useState<PriceItem[]>(
    () => cachedSettingsInit?.data?.satuan_prices || []
  );

  // Edit Nota Modal State
  const [showEditModal, setShowEditModal] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');
  const [editCustomerName, setEditCustomerName] = useState('');
  const [editCustomerPhone, setEditCustomerPhone] = useState('');
  const [editType, setEditType] = useState<'KILOAN' | 'SATUAN' | 'KILOAN_SATUAN'>('KILOAN');
  const [editPaymentStatus, setEditPaymentStatus] = useState<'BELUM_BAYAR' | 'LUNAS'>('BELUM_BAYAR');
  const [editWeight, setEditWeight] = useState(0);
  const [editPricePerKg, setEditPricePerKg] = useState(6000);
  const [editTotalPcs, setEditTotalPcs] = useState(0);
  const [editSatuanItems, setEditSatuanItems] = useState<
    Array<{ name: string; qty: number; unitPrice: number }>
  >([]);
  const [customItemName, setCustomItemName] = useState('');
  const [customItemPrice, setCustomItemPrice] = useState('');
  const printRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let ignore = false;
    const settingsCached = getCached<{
      laundry_name?: string;
      address?: string;
      phone?: string;
      kiloan_prices?: PriceItem[];
      satuan_prices?: PriceItem[];
    }>('/api/settings');

    async function load() {
      try {
        const [txnRes, settingsRes] = await Promise.all([
          fetch(txnCacheKey),
          settingsCached?.isFresh ? Promise.resolve(null) : fetch('/api/settings'),
        ]);

        if (txnRes.ok && !ignore) {
          const data = await txnRes.json();
          setTxn(data.data);
          setCached(txnCacheKey, data.data, 30_000);
        }
        if (settingsRes && settingsRes.ok && !ignore) {
          const sData = await settingsRes.json();
          if (sData.data) {
            setCached('/api/settings', sData.data, 300_000);
            setOutlet({
              laundry_name: sData.data.laundry_name || 'Merta Laundry',
              address: sData.data.address || '',
              phone: sData.data.phone || '',
            });
            setKiloanPackages(sData.data.kiloan_prices || []);
            setSatuanPresets(sData.data.satuan_prices || []);
          }
        }
      } catch (error) {
        console.error('Failed to load transaction data:', error);
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    load();

    return () => {
      ignore = true;
    };
  }, [txnCacheKey]);

  async function updatePaymentStatus(newStatus: 'LUNAS' | 'BELUM_BAYAR') {
    if (!txn) return;
    const prevTxn = txn;
    // Optimistic UI update for instant 1-click feel
    setTxn({
      ...txn,
      payment_status: newStatus,
      paid_by_name: newStatus === 'LUNAS' ? (user?.name || txn.paid_by_name || null) : null,
      paid_at: newStatus === 'LUNAS' ? new Date().toISOString() : null,
    });
    setUpdating(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/transactions/${params.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentStatus: newStatus }),
      });

      const data = await res.json();
      if (res.ok && data.data) {
        setTxn(data.data);
        setCached(txnCacheKey, data.data, 30_000);
        invalidateCache('/api/transactions?');
        invalidateCache('/api/reports');
        setMessage({
          type: 'success',
          text: newStatus === 'LUNAS' ? 'Pembayaran berhasil ditandai LUNAS!' : 'Status diubah ke BELUM BAYAR.',
        });
        setTimeout(() => setMessage(null), 3000);
      } else {
        setTxn(prevTxn);
        setMessage({ type: 'error', text: data.error || 'Gagal mengubah status.' });
      }
    } catch {
      setTxn(prevTxn);
      setMessage({ type: 'error', text: 'Terjadi kesalahan koneksi.' });
    } finally {
      setUpdating(false);
    }
  }

  async function handleDelete() {
    setShowDeleteModal(false);
    setMessage(null);
    try {
      const res = await fetch(`/api/transactions/${params.id}`, { method: 'DELETE' });
      if (res.ok) {
        invalidateCache(txnCacheKey);
        invalidateCache('/api/transactions?');
        invalidateCache('/api/reports');
        invalidateCache('/api/customers');
        router.push('/transactions');
      } else {
        const data = await res.json().catch(() => ({}));
        setMessage({ type: 'error', text: data.error || 'Gagal menghapus transaksi.' });
      }
    } catch (error) {
      console.error('Failed to delete transaction:', error);
      setMessage({ type: 'error', text: 'Terjadi kesalahan koneksi saat menghapus transaksi.' });
    }
  }

  async function handleFlagUpdate(isFlagged: boolean, note?: string) {
    setFlagSaving(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/transactions/${params.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          isFlagged,
          flagNote: isFlagged ? (note || '').trim() || null : null,
        }),
      });
      const data = await res.json();
      if (res.ok && data.data) {
        setTxn(data.data);
        setCached(txnCacheKey, data.data, 30_000);
        invalidateCache('/api/reports');
        setShowFlagModal(false);
        setFlagNoteInput('');
        setMessage({
          type: 'success',
          text: isFlagged
            ? 'Nota ditandai bermasalah.'
            : 'Penanda bermasalah pada nota telah dihapus.',
        });
        setTimeout(() => setMessage(null), 3000);
      } else {
        setMessage({ type: 'error', text: data.error || 'Gagal memperbarui status masalah.' });
      }
    } catch {
      setMessage({ type: 'error', text: 'Terjadi kesalahan koneksi.' });
    } finally {
      setFlagSaving(false);
    }
  }

  function openEditModal() {
    if (!txn) return;
    setEditError('');
    setEditCustomerName(txn.customer_name || '');
    setEditCustomerPhone(txn.customer_phone || '');
    setEditType((txn.type as 'KILOAN' | 'SATUAN' | 'KILOAN_SATUAN') || 'KILOAN');
    setEditPaymentStatus((txn.payment_status as 'BELUM_BAYAR' | 'LUNAS') || 'BELUM_BAYAR');
    setEditWeight(txn.kilo_detail?.weight ?? 0);
    setEditPricePerKg(txn.kilo_detail?.pricePerKg ?? kiloanPackages[0]?.price ?? 6000);
    setEditTotalPcs(txn.kilo_detail?.totalItemCount ?? 0);
    setEditSatuanItems(
      txn.unit_detail?.items ? txn.unit_detail.items.map((item) => ({ ...item })) : []
    );
    setCustomItemName('');
    setCustomItemPrice('');
    setShowEditModal(true);
  }

  function addEditPresetSatuan(name: string, price: number) {
    const existingIndex = editSatuanItems.findIndex(
      (item) => item.name.toLowerCase() === name.toLowerCase()
    );
    if (existingIndex > -1) {
      const updated = [...editSatuanItems];
      updated[existingIndex] = { ...updated[existingIndex], qty: updated[existingIndex].qty + 1 };
      setEditSatuanItems(updated);
    } else {
      setEditSatuanItems([...editSatuanItems, { name, qty: 1, unitPrice: price }]);
    }
  }

  function addEditCustomItem() {
    if (!customItemName.trim()) return;
    const price = parseRupiahInput(customItemPrice);
    addEditPresetSatuan(customItemName.trim(), price);
    setCustomItemName('');
    setCustomItemPrice('');
  }

  function updateEditSatuanQty(index: number, delta: number) {
    const updated = [...editSatuanItems];
    updated[index] = { ...updated[index], qty: Math.max(1, updated[index].qty + delta) };
    setEditSatuanItems(updated);
  }

  function updateEditSatuanPrice(index: number, price: number) {
    const updated = [...editSatuanItems];
    updated[index] = { ...updated[index], unitPrice: Math.max(0, price) };
    setEditSatuanItems(updated);
  }

  function removeEditSatuanItem(index: number) {
    setEditSatuanItems(editSatuanItems.filter((_, i) => i !== index));
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    setEditError('');

    if (!editCustomerName.trim()) {
      setEditError('Nama pelanggan wajib diisi.');
      return;
    }

    if ((editType === 'KILOAN' || editType === 'KILOAN_SATUAN') && editWeight <= 0) {
      setEditError('Mohon masukkan berat cucian kiloan (kg) lebih dari 0.');
      return;
    }

    if ((editType === 'SATUAN' || editType === 'KILOAN_SATUAN') && editSatuanItems.length === 0) {
      setEditError('Mohon pilih minimal satu item pakaian satuan.');
      return;
    }

    setEditSaving(true);
    try {
      const payload: {
        customerName: string;
        customerPhone: string | null;
        type: 'KILOAN' | 'SATUAN' | 'KILOAN_SATUAN';
        paymentStatus: 'BELUM_BAYAR' | 'LUNAS';
        kiloDetail: {
          weight: number;
          pricePerKg: number;
          totalItemCount: number;
          items: never[];
        } | null;
        unitDetail: {
          items: Array<{ name: string; qty: number; unitPrice: number }>;
        } | null;
      } = {
        customerName: editCustomerName.trim(),
        customerPhone: editCustomerPhone.trim() || null,
        type: editType,
        paymentStatus: editPaymentStatus,
        kiloDetail:
          editType === 'KILOAN' || editType === 'KILOAN_SATUAN'
            ? {
                weight: Number(editWeight),
                pricePerKg: Math.max(0, Math.round(Number(editPricePerKg) || 0)),
                totalItemCount: Math.max(0, Math.round(Number(editTotalPcs) || 0)),
                items: [],
              }
            : null,
        unitDetail:
          editType === 'SATUAN' || editType === 'KILOAN_SATUAN'
            ? { items: editSatuanItems }
            : null,
      };

      const res = await fetch(`/api/transactions/${params.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setEditError(data.error || 'Gagal menyimpan perubahan nota.');
        return;
      }

      if (data.data) {
        setTxn(data.data);
        setCached(txnCacheKey, data.data, 30_000);
      }
      invalidateCache('/api/transactions?');
      invalidateCache('/api/reports');
      invalidateCache('/api/customers');
      setShowEditModal(false);
      setMessage({ type: 'success', text: 'Nota berhasil diperbarui!' });
      setTimeout(() => setMessage(null), 3000);
    } catch {
      setEditError('Terjadi kesalahan koneksi saat menyimpan nota.');
    } finally {
      setEditSaving(false);
    }
  }

  function handlePrint() {
    const printContent = printRef.current;
    if (!printContent) return;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.visibility = 'hidden';
    document.body.appendChild(iframe);

    const iframeWin = iframe.contentWindow;
    const iframeDoc = iframe.contentDocument || iframeWin?.document;

    if (!iframeWin || !iframeDoc) {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      window.addEventListener(
        'afterprint',
        () => {
          router.push('/transactions');
        },
        { once: true }
      );
      window.print();
      return;
    }

    let cleanedUp = false;
    const handleWindowFocus = () => {
      setTimeout(cleanupAndReturn, 300);
    };

    function cleanupAndReturn() {
      if (cleanedUp) return;
      cleanedUp = true;
      window.removeEventListener('focus', handleWindowFocus);
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
      router.push('/transactions');
    }

    const safeInvoiceTitle = (txn?.invoice_number || '').replace(/[<>&"']/g, '');

    iframeDoc.open();
    iframeDoc.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Nota Rangkap 3 - ${safeInvoiceTitle}</title>
          <style>
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; background: #fff; }
            .receipt-page {
              width: 6.8cm;
              margin: 0 auto 10mm auto;
              padding: 10px 8px;
              border: 1px dashed #bbb;
              background: #fff;
              page-break-after: always;
              break-after: page;
            }
            .header { text-align: center; margin-bottom: 6px; padding-bottom: 5px; border-bottom: 1.5px solid #000; }
            .brand-name { font-size: 14px; font-weight: 900; letter-spacing: 0.5px; }
            .brand-sub { font-size: 9px; color: #333; margin-top: 1px; }
            .ply-badge {
              display: inline-block;
              font-size: 8px;
              font-weight: 800;
              border: 1px solid #000;
              padding: 1px 6px;
              border-radius: 3px;
              margin-top: 3px;
              text-transform: uppercase;
            }
            .meta-table { width: 100%; font-size: 9px; margin: 5px 0; border-collapse: collapse; }
            .meta-table td { padding: 1.5px 0; vertical-align: top; }
            .meta-label { width: 38%; color: #444; }
            .meta-val { width: 62%; font-weight: 600; text-align: right; word-break: break-word; }
            .items-box { border-top: 1px dashed #000; border-bottom: 1px dashed #000; margin: 6px 0; padding: 4px 0; font-size: 9px; }
            .item-row { display: flex; justify-content: space-between; margin: 2px 0; }
            .total-box { margin: 6px 0 4px 0; padding-top: 2px; }
            .total-row { display: flex; justify-content: space-between; font-size: 11px; font-weight: 900; }
            .status-banner {
              text-align: center;
              font-size: 10px;
              font-weight: 800;
              padding: 3px;
              margin: 4px 0;
              border: 1px solid #000;
              text-transform: uppercase;
            }
            .terms { font-size: 7.5px; color: #333; margin-top: 6px; line-height: 1.2; border-top: 0.5px dotted #666; padding-top: 4px; }
            .signature-row { display: flex; justify-content: space-between; margin-top: 14px; font-size: 8px; text-align: center; }
            .sig-col { width: 45%; }
            .sig-space { height: 28px; }
            @media print {
              body { margin: 0; padding: 0; }
              .receipt-page { border: none; margin: 0; width: 100%; page-break-after: always; break-after: page; }
            }
          </style>
        </head>
        <body>
          ${printContent.innerHTML}
        </body>
      </html>
    `);
    iframeDoc.close();

    iframeWin.onafterprint = cleanupAndReturn;

    setTimeout(() => {
      iframeWin.focus();
      iframeWin.print();
      window.addEventListener('focus', handleWindowFocus, { once: true });
    }, 250);
  }

  function getWhatsAppUrl() {
    if (!txn?.customer_phone) return '';
    let phoneNum = txn.customer_phone.replace(/\D/g, '');
    if (phoneNum.startsWith('0')) {
      phoneNum = '62' + phoneNum.slice(1);
    }
    const isLunas = txn.payment_status === 'LUNAS';
    const text = encodeURIComponent(
      `Halo Kak ${txn.customer_name},\n` +
      `Terima kasih telah mencuci di ${outlet.laundry_name}.\n\n` +
      `Nomor Nota: ${txn.invoice_number}\n` +
      `Kasir yang Melayani: ${txn.created_by_name || 'Kasir'}\n` +
      `Total Biaya: Rp ${txn.grand_total.toLocaleString('id-ID')}\n` +
      `Status Pembayaran: ${isLunas ? 'LUNAS' : 'BELUM BAYAR'}\n\n` +
      `Cucian Anda siap diambil. Harap menunjukkan pesan ini saat pengambilan. Terima kasih!`
    );
    return `https://wa.me/${phoneNum}?text=${text}`;
  }

  if (loading) {
    return <SkeletonDetailPage />;
  }

  if (!txn) {
    return (
      <div className="py-20 text-center space-y-3">
        <Receipt size={40} className="mx-auto text-slate-300" />
        <p className="font-bold text-slate-800 text-base">Transaksi tidak ditemukan</p>
        <button
          type="button"
          onClick={() => router.push('/transactions')}
          className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold"
        >
          Kembali ke Daftar Transaksi
        </button>
      </div>
    );
  }

  const isLunas = txn.payment_status === 'LUNAS';
  const cashierName = txn.created_by_name || 'Kasir';

  return (
    <div className="space-y-6 select-none max-w-4xl mx-auto">
      {/* Top Header Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => router.push('/transactions')}
            className="p-2 hover:bg-slate-200 text-slate-600 rounded-xl transition-colors shrink-0 mt-0.5 sm:mt-0"
            aria-label="Kembali"
          >
            <ArrowLeft size={24} />
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight font-mono">
                {txn.invoice_number}
              </h1>
              <span
                className={`inline-flex items-center gap-1 text-xs font-extrabold px-3 py-0.5 rounded-full ${
                  isLunas
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-300'
                    : 'bg-amber-50 text-amber-700 border border-amber-300'
                }`}
              >
                {isLunas ? <CheckCircle2 size={13} /> : <Clock size={13} />}
                <span>{isLunas ? 'Lunas' : 'Belum Bayar'}</span>
              </span>
            </div>
            <p className="text-slate-500 text-xs mt-0.5">
              Kasir: <span className="font-bold text-slate-700">{cashierName}</span> • {new Date(txn.date).toLocaleDateString('id-ID', { dateStyle: 'medium' })}
            </p>
          </div>
        </div>

        {/* Quick Actions (Full width on mobile) */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto">
          {(!isLunas || isOwner) && (
            <button
              type="button"
              onClick={openEditModal}
              className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-amber-500 hover:bg-amber-600 active:scale-95 text-white font-bold text-xs shadow-sm transition-all"
            >
              <Pencil size={16} />
              <span>Edit Nota</span>
            </button>
          )}
          {txn.customer_phone && (
            <a
              href={getWhatsAppUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-bold text-xs shadow-sm transition-all"
            >
              <Phone size={16} />
              <span>Kirim Nota WhatsApp</span>
            </a>
          )}
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-bold text-xs shadow-sm transition-all"
          >
            <Printer size={16} />
            <span>Cetak Nota Rangkap 3</span>
          </button>
        </div>
      </div>

      {/* Alert Messages */}
      {message && (
        <div
          className={`p-4 rounded-2xl border text-sm font-bold flex items-center gap-3 ${
            message.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
              : 'bg-rose-50 border-rose-300 text-rose-800'
          }`}
        >
          {message.type === 'success' ? <CheckCircle2 size={20} /> : <AlertCircle size={20} />}
          <span>{message.text}</span>
        </div>
      )}

      {/* Flagged Issue Banner (Owner Only) */}
      {isOwner && txn.is_flagged && (
        <div className="p-4 rounded-2xl bg-rose-50 border-2 border-rose-300 text-rose-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Flag size={18} className="text-rose-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-extrabold">Transaksi Ditandai Bermasalah</p>
              {txn.flag_note && (
                <p className="text-xs text-rose-700 mt-0.5">{txn.flag_note}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={flagSaving}
            onClick={() => handleFlagUpdate(false)}
            className="px-4 py-2 rounded-xl bg-white border border-rose-300 hover:bg-rose-100 text-rose-700 font-bold text-xs shrink-0 transition-colors"
          >
            {flagSaving ? 'Menyimpan...' : 'Tandai Normal / Selesai'}
          </button>
        </div>
      )}

      {/* Edit Trail Notice */}
      {txn.last_edited_by_name && (
        <div className="px-4 py-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium flex items-center gap-2.5">
          <AlertCircle size={16} className="text-amber-600 shrink-0" />
          <span>
            Nota pernah diedit oleh <span className="font-bold">{txn.last_edited_by_name}</span>
            {txn.last_edit_note ? ` — ${txn.last_edit_note}` : ''}
          </span>
        </div>
      )}

      {/* PRIMARY ACTION CARD: PELUNASAN 1-KLIK */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200/80 space-y-4">
        <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Status Pembayaran Kasir
        </p>

        {!isLunas ? (
          <div className="p-4 sm:p-5 rounded-2xl bg-amber-50/70 border-2 border-amber-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-amber-800 font-extrabold text-base">
                <Clock size={20} />
                <span>Pelanggan Belum Membayar</span>
              </div>
              <p className="text-xs text-amber-700 mt-1">
                Tagihan sebesar <span className="font-extrabold text-sm text-slate-900">Rp {txn.grand_total.toLocaleString('id-ID')}</span>. Klik tombol di kanan begitu menerima uang dari pelanggan.
              </p>
            </div>

            <button
              type="button"
              disabled={updating}
              onClick={() => updatePaymentStatus('LUNAS')}
              className="w-full sm:w-auto px-6 py-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 disabled:opacity-50 text-white font-extrabold text-sm sm:text-base shadow-lg shadow-emerald-600/25 transition-all flex items-center justify-center gap-2.5 shrink-0"
            >
              <CheckCircle2 size={22} />
              {updating ? (
                <ButtonSpinner label="Menyimpan..." />
              ) : (
                <span>Terima Uang &amp; Tandai Lunas</span>
              )}
            </button>
          </div>
        ) : (
          <div className="p-4 sm:p-5 rounded-2xl bg-emerald-50/70 border-2 border-emerald-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <CheckCircle2 size={24} />
              </div>
              <div>
                <p className="text-emerald-900 font-extrabold text-base">Pembayaran Sudah Lunas</p>
                <p className="text-xs text-emerald-700 mt-0.5">
                  Uang kas telah diterima sebesar Rp {txn.grand_total.toLocaleString('id-ID')}
                  {txn.paid_by_name ? ` • Diterima oleh: ${txn.paid_by_name}` : ''}
                  {txn.paid_at
                    ? ` (${new Date(txn.paid_at).toLocaleString('id-ID', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })})`
                    : ''}
                </p>
              </div>
            </div>

            {isOwner && (
              <button
                type="button"
                disabled={updating}
                onClick={() => updatePaymentStatus('BELUM_BAYAR')}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 text-xs font-bold transition-colors"
              >
                <RotateCcw size={14} />
                <span>Ubah ke Belum Bayar</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Transaction Details Card */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200/80 space-y-6">
        {/* Info Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-6 border-b border-slate-100">
          <div>
            <p className="text-xs text-slate-500 flex items-center gap-1">
              <User size={14} />
              <span>Pelanggan</span>
            </p>
            <p className="font-extrabold text-slate-900 text-base mt-1">{txn.customer_name}</p>
          </div>

          <div>
            <p className="text-xs text-slate-500 flex items-center gap-1">
              <Phone size={14} />
              <span>No Telepon</span>
            </p>
            <p className="font-bold text-slate-900 text-base mt-1">{txn.customer_phone || '-'}</p>
          </div>

          <div>
            <p className="text-xs text-slate-500 flex items-center gap-1">
              <User size={14} />
              <span>Pegawai Kasir</span>
            </p>
            <p className="font-bold text-slate-900 text-base mt-1">{cashierName}</p>
          </div>

          <div>
            <p className="text-xs text-slate-500 flex items-center gap-1">
              <Calendar size={14} />
              <span>Tanggal</span>
            </p>
            <p className="font-bold text-slate-900 text-base mt-1">
              {new Date(txn.date).toLocaleDateString('id-ID')}
            </p>
          </div>
        </div>

        {/* Kiloan Details */}
        {txn.kilo_detail && (
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-slate-700">
              <div className="flex items-center gap-2">
                <Scale size={18} className="text-indigo-600" />
                <span>Cuci Kiloan</span>
              </div>
              <span className="font-extrabold text-sm text-slate-900">
                Rp {(txn.kilo_detail.weight * txn.kilo_detail.pricePerKg).toLocaleString('id-ID')}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Berat: {txn.kilo_detail.weight} kg @ Rp {txn.kilo_detail.pricePerKg.toLocaleString('id-ID')}/kg</span>
              {(txn.kilo_detail.totalItemCount ?? 0) > 0 && (
                <span>Jumlah Baju: {txn.kilo_detail.totalItemCount} pcs</span>
              )}
            </div>
          </div>
        )}

        {/* Satuan Details */}
        {txn.unit_detail && txn.unit_detail.items.length > 0 && (
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between text-xs font-bold text-slate-700">
              <div className="flex items-center gap-2">
                <Shirt size={18} className="text-indigo-600" />
                <span>Cuci Satuan ({txn.unit_detail.items.reduce((s, i) => s + i.qty, 0)} Pcs)</span>
              </div>
              <span className="font-extrabold text-sm text-slate-900">
                Rp {txn.unit_detail.items.reduce((s, i) => s + i.qty * i.unitPrice, 0).toLocaleString('id-ID')}
              </span>
            </div>

            <div className="divide-y divide-slate-200 text-xs">
              {txn.unit_detail.items.map((item, idx) => (
                <div key={idx} className="py-2 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-900">{item.name}</span>
                    <span className="text-slate-500 ml-2">({item.qty} pcs @ Rp {item.unitPrice.toLocaleString('id-ID')})</span>
                  </div>
                  <span className="font-bold text-slate-900">
                    Rp {(item.qty * item.unitPrice).toLocaleString('id-ID')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Grand Total */}
        <div className="p-5 rounded-2xl bg-slate-900 text-white flex items-center justify-between shadow-md">
          <span className="text-sm font-bold uppercase tracking-wider text-slate-300">Total Biaya</span>
          <span className="text-2xl sm:text-3xl font-extrabold text-white">
            Rp {txn.grand_total.toLocaleString('id-ID')}
          </span>
        </div>

        {/* Owner Actions: Flag & Delete */}
        {isOwner && (
          <div className="pt-2 flex flex-wrap items-center justify-end gap-2">
            {!txn.is_flagged && (
              <button
                type="button"
                onClick={() => {
                  setFlagNoteInput('');
                  setShowFlagModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-amber-700 hover:bg-amber-50 font-bold text-xs transition-colors"
              >
                <Flag size={16} />
                <span>Tandai Bermasalah</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowDeleteModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-rose-600 hover:bg-rose-50 font-bold text-xs transition-colors"
            >
              <Trash2 size={16} />
              <span>Hapus Transaksi</span>
            </button>
          </div>
        )}
      </div>

      {/* Hidden 3-Ply Print Nota Template */}
      <div style={{ display: 'none' }}>
        <div ref={printRef}>
          {/* ================= LEMBAR 1: KOPI PELANGGAN ================= */}
          <div className="receipt-page">
            <div className="header">
              <div className="brand-name">{outlet.laundry_name}</div>
              {outlet.address && <div className="brand-sub">{outlet.address}</div>}
              {outlet.phone && <div className="brand-sub">Telp/WA: {outlet.phone}</div>}
              <div className="ply-badge">LEMBAR 1: KOPI PELANGGAN (BUKTI AMBIL)</div>
            </div>

            <table className="meta-table">
              <tbody>
                <tr>
                  <td className="meta-label">No. Nota:</td>
                  <td className="meta-val">{txn.invoice_number}</td>
                </tr>
                <tr>
                  <td className="meta-label">Tanggal:</td>
                  <td className="meta-val">{new Date(txn.date).toLocaleDateString('id-ID')}</td>
                </tr>
                <tr>
                  <td className="meta-label">Kasir:</td>
                  <td className="meta-val">{cashierName}</td>
                </tr>
                <tr>
                  <td className="meta-label">Pelanggan:</td>
                  <td className="meta-val">{txn.customer_name}</td>
                </tr>
                {txn.customer_phone && (
                  <tr>
                    <td className="meta-label">No. HP:</td>
                    <td className="meta-val">{txn.customer_phone}</td>
                  </tr>
                )}
              </tbody>
            </table>

            <div className="items-box">
              {txn.kilo_detail && (
                <div className="item-row">
                  <span>Kiloan ({txn.kilo_detail.weight} kg)</span>
                  <span>Rp {(txn.kilo_detail.weight * txn.kilo_detail.pricePerKg).toLocaleString('id-ID')}</span>
                </div>
              )}
              {txn.unit_detail?.items.map((it, idx) => (
                <div key={idx} className="item-row">
                  <span>{it.name} ({it.qty}x)</span>
                  <span>Rp {(it.qty * it.unitPrice).toLocaleString('id-ID')}</span>
                </div>
              ))}
            </div>

            <div className="total-box">
              <div className="total-row">
                <span>TOTAL:</span>
                <span>Rp {txn.grand_total.toLocaleString('id-ID')}</span>
              </div>
            </div>

            <div className="status-banner">
              STATUS: {isLunas ? 'LUNAS (TERBAYAR)' : 'BELUM BAYAR (BAYAR SAAT AMBIL)'}
            </div>

            <div className="terms">
              <div>* Bawa nota ini saat pengambilan cucian.</div>
              <div>* Cucian tidak diambil &gt; 30 hari di luar tanggung jawab laundry.</div>
              <div>* Komplain maksimal 1x24 jam setelah cucian diambil dengan nota.</div>
            </div>
          </div>

          {/* ================= LEMBAR 2: KOPI PRODUKSI (TEMPEL CUCIAN) ================= */}
          <div className="receipt-page">
            <div className="header">
              <div className="brand-name">{outlet.laundry_name}</div>
              <div className="ply-badge">LEMBAR 2: TAG PRODUKSI (TEMPEL DI CUCIAN)</div>
            </div>

            <table className="meta-table">
              <tbody>
                <tr>
                  <td className="meta-label">No. Nota:</td>
                  <td className="meta-val" style={{ fontSize: '11px', fontWeight: '900' }}>{txn.invoice_number}</td>
                </tr>
                <tr>
                  <td className="meta-label">Pelanggan:</td>
                  <td className="meta-val" style={{ fontSize: '11px', fontWeight: '900' }}>{txn.customer_name}</td>
                </tr>
                <tr>
                  <td className="meta-label">Kasir:</td>
                  <td className="meta-val">{cashierName}</td>
                </tr>
                <tr>
                  <td className="meta-label">Tanggal Masuk:</td>
                  <td className="meta-val">{new Date(txn.date).toLocaleDateString('id-ID')}</td>
                </tr>
              </tbody>
            </table>

            <div className="items-box" style={{ padding: '6px 0' }}>
              <div style={{ fontWeight: 'bold', marginBottom: '3px' }}>RINCIAN CUCIAN:</div>
              {txn.kilo_detail && (
                <div className="item-row" style={{ fontWeight: 'bold' }}>
                  <span>KILOAN:</span>
                  <span>{txn.kilo_detail.weight} KG {(txn.kilo_detail.totalItemCount ?? 0) > 0 ? `(${txn.kilo_detail.totalItemCount} Pcs)` : ''}</span>
                </div>
              )}
              {txn.unit_detail?.items.map((it, idx) => (
                <div key={idx} className="item-row">
                  <span>- {it.name}</span>
                  <span style={{ fontWeight: 'bold' }}>{it.qty} pcs</span>
                </div>
              ))}
            </div>

            <div className="status-banner">
              STATUS BAYAR: {isLunas ? 'LUNAS' : 'BELUM BAYAR'}
            </div>

            <div style={{ fontSize: '8px', textAlign: 'center', marginTop: '6px', color: '#444' }}>
              Pastikan pakaian dihitung & diperiksa sebelum dicuci dan disetrika.
            </div>
          </div>

          {/* ================= LEMBAR 3: KOPI KASIR (ARSIP OUTLET) ================= */}
          <div className="receipt-page">
            <div className="header">
              <div className="brand-name">{outlet.laundry_name}</div>
              <div className="ply-badge">LEMBAR 3: ARSIP KASIR & KEUANGAN</div>
            </div>

            <table className="meta-table">
              <tbody>
                <tr>
                  <td className="meta-label">No. Nota:</td>
                  <td className="meta-val">{txn.invoice_number}</td>
                </tr>
                <tr>
                  <td className="meta-label">Tanggal:</td>
                  <td className="meta-val">{new Date(txn.date).toLocaleDateString('id-ID')}</td>
                </tr>
                <tr>
                  <td className="meta-label">Kasir Handel:</td>
                  <td className="meta-val" style={{ fontWeight: 'bold' }}>{cashierName}</td>
                </tr>
                <tr>
                  <td className="meta-label">Pelanggan:</td>
                  <td className="meta-val">{txn.customer_name}</td>
                </tr>
              </tbody>
            </table>

            <div className="items-box">
              {txn.kilo_detail && (
                <div className="item-row">
                  <span>Kiloan ({txn.kilo_detail.weight} kg)</span>
                  <span>Rp {(txn.kilo_detail.weight * txn.kilo_detail.pricePerKg).toLocaleString('id-ID')}</span>
                </div>
              )}
              {txn.unit_detail?.items.map((it, idx) => (
                <div key={idx} className="item-row">
                  <span>{it.name} ({it.qty}x)</span>
                  <span>Rp {(it.qty * it.unitPrice).toLocaleString('id-ID')}</span>
                </div>
              ))}
            </div>

            <div className="total-box">
              <div className="total-row">
                <span>GRAND TOTAL:</span>
                <span>Rp {txn.grand_total.toLocaleString('id-ID')}</span>
              </div>
            </div>

            <div className="status-banner">
              {isLunas ? 'SUDAH LUNAS' : 'BELUM LUNAS'}
            </div>

            <div className="signature-row">
              <div className="sig-col">
                <div>Kasir</div>
                <div className="sig-space"></div>
                <div style={{ borderTop: '1px solid #666', paddingTop: '2px' }}>({cashierName})</div>
              </div>
              <div className="sig-col">
                <div>Pelanggan</div>
                <div className="sig-space"></div>
                <div style={{ borderTop: '1px solid #666', paddingTop: '2px' }}>({txn.customer_name})</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Edit Nota Modal */}
      {showEditModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900">Edit Nota Transaksi</h3>
                <p className="text-xs text-slate-500 font-mono">{txn.invoice_number}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                aria-label="Tutup modal edit"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="overflow-y-auto p-6 space-y-5">
              {editError && (
                <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
                  <AlertCircle size={18} className="shrink-0" />
                  <span>{editError}</span>
                </div>
              )}

              {/* Data Pelanggan */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Nama Pelanggan *</label>
                  <input
                    type="text"
                    value={editCustomerName}
                    onChange={(e) => setEditCustomerName(e.target.value)}
                    placeholder="Nama pelanggan"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 outline-none focus:border-indigo-600"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">No. Telepon / WA</label>
                  <input
                    type="text"
                    value={editCustomerPhone}
                    onChange={(e) => setEditCustomerPhone(e.target.value)}
                    placeholder="08xxxxxxxxxx"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 outline-none focus:border-indigo-600"
                  />
                </div>
              </div>

              {/* Jenis Layanan */}
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-2">Jenis Layanan</label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setEditType('KILOAN')}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition-all ${
                      editType === 'KILOAN'
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <Scale size={15} />
                    <span>Kiloan</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditType('SATUAN')}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition-all ${
                      editType === 'SATUAN'
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <Shirt size={15} />
                    <span>Satuan</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditType('KILOAN_SATUAN')}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition-all ${
                      editType === 'KILOAN_SATUAN'
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <Layers size={15} />
                    <span>Campuran</span>
                  </button>
                </div>
              </div>

              {/* Detail Kiloan */}
              {(editType === 'KILOAN' || editType === 'KILOAN_SATUAN') && (
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-slate-800">
                    <Scale size={16} className="text-indigo-600" />
                    <span>Detail Cuci Kiloan</span>
                  </div>

                  {kiloanPackages.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {kiloanPackages.map((pkg, idx) => (
                        <button
                          key={pkg.id || idx}
                          type="button"
                          onClick={() => setEditPricePerKg(pkg.price)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                            editPricePerKg === pkg.price
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {pkg.name} (Rp {pkg.price.toLocaleString('id-ID')})
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 mb-1">Berat (kg) *</label>
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        value={editWeight || ''}
                        onChange={(e) => setEditWeight(parseFloat(e.target.value) || 0)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-900 outline-none focus:border-indigo-600"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 mb-1">Tarif / kg (Rp)</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={editPricePerKg ? formatRupiahInput(editPricePerKg) : ''}
                        onChange={(e) => setEditPricePerKg(parseRupiahInput(e.target.value))}
                        placeholder="6.000"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-900 outline-none focus:border-indigo-600"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 mb-1">Jumlah Baju (pcs)</label>
                      <input
                        type="number"
                        min="0"
                        value={editTotalPcs || ''}
                        onChange={(e) => setEditTotalPcs(parseInt(e.target.value, 10) || 0)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-900 outline-none focus:border-indigo-600"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Detail Satuan */}
              {(editType === 'SATUAN' || editType === 'KILOAN_SATUAN') && (
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-slate-800">
                    <Shirt size={16} className="text-indigo-600" />
                    <span>Detail Cuci Satuan</span>
                  </div>

                  {satuanPresets.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {satuanPresets.map((preset, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => addEditPresetSatuan(preset.name, preset.price)}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white text-slate-700 border border-slate-200 hover:border-indigo-400 hover:text-indigo-700 transition-colors"
                        >
                          + {preset.name} (Rp {preset.price.toLocaleString('id-ID')})
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Tambah Item Custom */}
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={customItemName}
                      onChange={(e) => setCustomItemName(e.target.value)}
                      placeholder="Nama item (mis. Bed Cover)"
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-900 outline-none focus:border-indigo-600"
                    />
                    <input
                      type="text"
                      inputMode="numeric"
                      value={customItemPrice}
                      onChange={(e) => setCustomItemPrice(formatRupiahInput(e.target.value))}
                      placeholder="Harga (mis. 15.000)"
                      className="w-full sm:w-36 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-900 outline-none focus:border-indigo-600"
                    />
                    <button
                      type="button"
                      onClick={addEditCustomItem}
                      className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1"
                    >
                      <Sparkles size={14} />
                      <span>Tambah</span>
                    </button>
                  </div>

                  {/* Daftar Item Satuan */}
                  {editSatuanItems.length > 0 ? (
                    <div className="divide-y divide-slate-200 bg-white rounded-xl border border-slate-200 px-3">
                      {editSatuanItems.map((item, idx) => (
                        <div key={idx} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-slate-900 truncate">{item.name}</p>
                            <div className="flex items-center gap-1.5 mt-1">
                              <span className="text-[11px] text-slate-500">Rp</span>
                              <input
                                type="text"
                                inputMode="numeric"
                                value={item.unitPrice ? formatRupiahInput(item.unitPrice) : ''}
                                onChange={(e) =>
                                  updateEditSatuanPrice(idx, parseRupiahInput(e.target.value))
                                }
                                placeholder="0"
                                className="w-28 px-2 py-1 rounded-lg border border-slate-200 text-xs font-bold text-slate-800"
                              />
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <div className="flex items-center gap-1 bg-slate-100 rounded-lg p-0.5">
                              <button
                                type="button"
                                onClick={() => updateEditSatuanQty(idx, -1)}
                                className="p-1 rounded-md hover:bg-white text-slate-700"
                                aria-label="Kurangi jumlah"
                              >
                                <Minus size={13} />
                              </button>
                              <span className="w-6 text-center text-xs font-extrabold text-slate-900">
                                {item.qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateEditSatuanQty(idx, 1)}
                                className="p-1 rounded-md hover:bg-white text-slate-700"
                                aria-label="Tambah jumlah"
                              >
                                <Plus size={13} />
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeEditSatuanItem(idx)}
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                              aria-label="Hapus item"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 text-center py-2">
                      Belum ada item satuan dipilih.
                    </p>
                  )}
                </div>
              )}

              {/* Status Pembayaran */}
              {(!isLunas || isOwner) && (
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-2">Status Pembayaran</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setEditPaymentStatus('BELUM_BAYAR')}
                      className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition-all ${
                        editPaymentStatus === 'BELUM_BAYAR'
                          ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      <Clock size={14} />
                      <span>Belum Bayar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditPaymentStatus('LUNAS')}
                      className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition-all ${
                        editPaymentStatus === 'LUNAS'
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                          : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      }`}
                    >
                      <CheckCircle2 size={14} />
                      <span>Sudah Lunas</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Live Total Preview */}
              <div className="p-4 rounded-2xl bg-slate-900 text-white flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Total Baru
                </span>
                <span className="text-xl font-extrabold">
                  Rp{' '}
                  {(
                    (editType === 'KILOAN' || editType === 'KILOAN_SATUAN'
                      ? Math.round(editWeight * editPricePerKg)
                      : 0) +
                    (editType === 'SATUAN' || editType === 'KILOAN_SATUAN'
                      ? editSatuanItems.reduce(
                          (sum, item) => sum + Math.round(item.qty * item.unitPrice),
                          0
                        )
                      : 0)
                  ).toLocaleString('id-ID')}
                </span>
              </div>

              {/* Footer Actions */}
              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  disabled={editSaving}
                  className="flex-1 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="flex-1 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-xs shadow-md shadow-indigo-600/20 transition-all flex items-center justify-center gap-2"
                >
                  {editSaving ? <ButtonSpinner label="Menyimpan..." /> : <span>Simpan Perubahan</span>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Flag Problem Modal (Owner Only) */}
      {showFlagModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full space-y-4 shadow-2xl">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
              <Flag size={24} />
            </div>
            <div className="text-center">
              <h3 className="text-lg font-extrabold text-slate-900">Tandai Nota Bermasalah</h3>
              <p className="text-xs text-slate-500 mt-1">
                Catatan ini hanya terlihat oleh Owner untuk pengecekan langsung ke pegawai.
              </p>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Catatan Masalah (opsional)
              </label>
              <textarea
                rows={3}
                value={flagNoteInput}
                onChange={(e) => setFlagNoteInput(e.target.value)}
                placeholder="Misal: Nota fisik hilang / selisih setor Rp 10.000"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-900 outline-none focus:border-amber-500"
              />
            </div>
            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                disabled={flagSaving}
                onClick={() => setShowFlagModal(false)}
                className="flex-1 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={flagSaving}
                onClick={() => handleFlagUpdate(true, flagNoteInput)}
                className="flex-1 py-3 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-bold text-xs shadow-md shadow-amber-600/20 transition-all"
              >
                {flagSaving ? 'Menyimpan...' : 'Simpan Tanda'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full space-y-4 shadow-2xl">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
              <Trash2 size={24} />
            </div>
            <div className="text-center">
              <h3 className="text-lg font-extrabold text-slate-900">Hapus Transaksi?</h3>
              <p className="text-xs text-slate-500 mt-1">
                Transaksi <span className="font-mono font-bold text-slate-700">{txn.invoice_number}</span> akan dihapus permanen.
              </p>
            </div>
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="flex-1 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleDelete}
                className="flex-1 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-md shadow-rose-600/20 transition-all"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
