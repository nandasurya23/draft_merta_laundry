'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Download,
  CheckCircle2,
  Clock,
  Receipt,
  TrendingUp,
  Calendar,
  Users,
  AlertTriangle,
  ChevronRight,
  Flag,
  X,
  Plus,
  Trash2,
  Wallet,
  TrendingDown,
} from 'lucide-react';
import { useUser } from '../UserContext';
import { SkeletonCard } from '@/components/ui/Skeleton';
import { ButtonSpinner } from '@/components/ui/Spinner';
import { DatePicker, getTodayLocalString } from '@/components/ui/DatePicker';
import { SelectDropdown } from '@/components/ui/SelectDropdown';
import { formatRupiahInput, parseRupiahInput } from '@/lib/format';
import { getCached, setCached, invalidateCache } from '@/lib/client-cache';

interface CashierRecapItem {
  cashierName: string;
  totalCreatedCount: number;
  totalPaidCount: number;
  totalCashReceived: number;
}

interface ReportTransactionItem {
  id: string;
  invoiceNumber: string;
  date: string;
  customerName: string;
  grandTotal: number;
  paymentStatus: string;
  createdByName: string;
  paidByName: string | null;
  paidAt: string | null;
  isFlagged: boolean;
  flagNote: string | null;
  lastEditedByName: string | null;
  lastEditNote: string | null;
}

interface EditedTransactionItem {
  id: string;
  invoiceNumber: string;
  customerName: string;
  grandTotal: number;
  lastEditedByName: string;
  lastEditNote: string | null;
  updatedAt: string;
}

interface UserOption {
  id: string;
  name: string;
  role: string;
}

interface ExpenseItem {
  id: string;
  date: string;
  title: string;
  amount: number;
  createdByName: string;
}

interface Stats {
  isFilteredByUser?: boolean;
  totalTransactions: number;
  totalOmzet: number;
  totalLunas: number;
  totalBelumBayar: number;
  totalFlagged: number;
  totalExpenses?: number;
  netCash?: number;
  expenses?: ExpenseItem[];
  cashierRecap?: CashierRecapItem[];
  transactions?: ReportTransactionItem[];
  editedTransactions?: EditedTransactionItem[];
}

export default function ReportsPage() {
  const router = useRouter();
  const { user, loading: checkingRole } = useUser();
  const initialReportCache = getCached<Stats>('/api/reports?period=today');
  const [stats, setStats] = useState<Stats | null>(() => initialReportCache?.data ?? null);
  const [loading, setLoading] = useState(() => !initialReportCache);
  const [refreshing, setRefreshing] = useState(false);
  const [period, setPeriod] = useState<'today' | 'week' | 'month' | 'year' | 'all'>('today');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [users, setUsers] = useState<UserOption[]>(() => getCached<UserOption[]>('/api/users')?.data ?? []);
  const [listFilter, setListFilter] = useState<'ALL' | 'BELUM_BAYAR' | 'FLAGGED'>('ALL');
  const [exporting, setExporting] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  // Expense Modal State
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [expenseDate, setExpenseDate] = useState(() => getTodayLocalString());
  const [expenseTitle, setExpenseTitle] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseSaving, setExpenseSaving] = useState(false);
  const [expenseError, setExpenseError] = useState('');
  const [deletingExpenseId, setDeletingExpenseId] = useState<string | null>(null);

  useEffect(() => {
    if (!checkingRole) {
      if (!user || user.role !== 'OWNER') {
        router.replace('/');
      }
    }
  }, [checkingRole, user, router]);

  useEffect(() => {
    let ignore = false;
    async function loadUsers() {
      if (!user || user.role !== 'OWNER') return;
      const cached = getCached<UserOption[]>('/api/users');
      if (cached?.isFresh) {
        setUsers(cached.data);
        return;
      }
      try {
        const res = await fetch('/api/users');
        if (res.ok && !ignore) {
          const data = await res.json();
          const rows = data.data || [];
          setUsers(rows);
          setCached('/api/users', rows, 120_000);
        }
      } catch (error) {
        console.error('Failed to fetch users:', error);
      }
    }
    loadUsers();
    return () => {
      ignore = true;
    };
  }, [user]);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams();
    params.append('period', period);
    if (startDate) params.append('startDate', startDate);
    if (endDate) params.append('endDate', endDate);
    if (selectedUserId) params.append('userId', selectedUserId);
    if (listFilter !== 'ALL') params.append('filter', listFilter);
    const url = `/api/reports?${params.toString()}`;

    async function fetchStats() {
      const cached = getCached<Stats>(url);
      if (cached) {
        setStats(cached.data);
        setLoading(false);
        setRefreshing(true);
      } else {
        setRefreshing(true);
      }

      try {
        const res = await fetch(url, { signal: controller.signal });
        if (res.ok && !controller.signal.aborted) {
          const data = await res.json();
          setStats(data.data);
          setCached(url, data.data, 20_000);
        }
      } catch (error) {
        if ((error as { name?: string })?.name !== 'AbortError') {
          console.error('Failed to fetch stats:', error);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    }

    fetchStats();
    return () => {
      controller.abort();
    };
  }, [period, startDate, endDate, selectedUserId, listFilter, refreshKey]);

  async function handleSaveExpense(e: React.FormEvent) {
    e.preventDefault();
    setExpenseError('');

    const numericAmount = parseRupiahInput(expenseAmount);
    if (!expenseTitle.trim()) {
      setExpenseError('Keterangan pengeluaran wajib diisi.');
      return;
    }
    if (numericAmount <= 0) {
      setExpenseError('Nominal pengeluaran harus lebih dari 0.');
      return;
    }

    setExpenseSaving(true);
    try {
      const res = await fetch('/api/expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: expenseDate,
          title: expenseTitle.trim(),
          amount: numericAmount,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setExpenseError(data.error || 'Gagal menyimpan pengeluaran.');
        return;
      }
      invalidateCache('/api/reports');
      setShowExpenseModal(false);
      setExpenseTitle('');
      setExpenseAmount('');
      setRefreshKey((k) => k + 1);
    } catch {
      setExpenseError('Terjadi kesalahan koneksi.');
    } finally {
      setExpenseSaving(false);
    }
  }

  async function handleDeleteExpense(id: string) {
    const prevStats = stats;
    setDeletingExpenseId(id);
    // Optimistic UI removal of expense
    if (stats && stats.expenses) {
      const target = stats.expenses.find((e) => e.id === id);
      if (target) {
        const nextExpenses = stats.expenses.filter((e) => e.id !== id);
        const nextTotalExpenses = Math.max(0, (stats.totalExpenses || 0) - target.amount);
        const nextNetCash = stats.isFilteredByUser
          ? stats.totalLunas
          : stats.totalLunas - nextTotalExpenses;
        setStats({
          ...stats,
          expenses: nextExpenses,
          totalExpenses: nextTotalExpenses,
          netCash: nextNetCash,
        });
      }
    }
    try {
      const res = await fetch(`/api/expenses/${id}`, { method: 'DELETE' });
      if (res.ok) {
        invalidateCache('/api/reports');
        setRefreshKey((k) => k + 1);
      } else {
        setStats(prevStats);
      }
    } catch (error) {
      console.error('Failed to delete expense:', error);
      setStats(prevStats);
    } finally {
      setDeletingExpenseId(null);
    }
  }

  async function handleExport() {
    setExporting(true);
    try {
      const params = new URLSearchParams();
      params.append('period', period);
      if (startDate) params.append('startDate', startDate);
      if (endDate) params.append('endDate', endDate);
      if (selectedUserId) params.append('userId', selectedUserId);

      const res = await fetch(`/api/reports/export?${params.toString()}`);
      if (res.ok) {
        const blob = await res.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `laporan_merta_${startDate || period}.csv`;
        a.click();
        setTimeout(() => window.URL.revokeObjectURL(url), 1000);
      }
    } catch (error) {
      console.error('Failed to export:', error);
    } finally {
      setExporting(false);
    }
  }

  const hasCustomDates = Boolean(startDate || endDate);

  const filteredTransactions = (stats?.transactions || []).filter((t) => {
    if (listFilter === 'BELUM_BAYAR') return t.paymentStatus === 'BELUM_BAYAR';
    if (listFilter === 'FLAGGED') return t.isFlagged;
    return true;
  });

  if (checkingRole) {
    return (
      <div className="space-y-6 max-w-5xl mx-auto">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 select-none max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Laporan Owner
          </h1>
          <p className="text-slate-500 text-xs sm:text-sm mt-0.5">
            Pantau pemasukan, setoran pegawai, piutang, dan nota bermasalah
          </p>
        </div>

        <button
          type="button"
          onClick={handleExport}
          disabled={exporting}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 disabled:opacity-50 text-white font-bold text-xs sm:text-sm shadow-md shadow-emerald-600/20 transition-all self-start sm:self-auto"
        >
          <Download size={18} />
          <span>{exporting ? <ButtonSpinner label="Mengekspor..." /> : 'Download File Excel / CSV'}</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-3xl p-4 sm:p-5 shadow-sm border border-slate-200/80 space-y-4">
        {/* Quick Period Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider px-2 hidden sm:inline-flex items-center gap-1.5">
            <Calendar size={14} />
            <span>Periode:</span>
          </span>
          {(['today', 'week', 'month', 'year', 'all'] as const).map((p) => {
            const label =
              p === 'today'
                ? 'Hari Ini'
                : p === 'week'
                ? 'Minggu Ini'
                : p === 'month'
                ? 'Bulan Ini'
                : p === 'year'
                ? 'Tahun Ini'
                : 'Semua';
            const isSelected = !hasCustomDates && period === p;
            return (
              <button
                key={p}
                type="button"
                onClick={() => {
                  setStartDate('');
                  setEndDate('');
                  setPeriod(p);
                }}
                className={`px-4 py-2 rounded-2xl text-xs sm:text-sm font-bold transition-all ${
                  isSelected
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Custom Date Range & Employee Filter */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-100">
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">
              Dari Tanggal
            </label>
            <DatePicker
              value={startDate}
              onChange={(val) => setStartDate(val)}
              placeholder="Pilih tanggal mulai"
              allowClear
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">
              Sampai Tanggal
            </label>
            <DatePicker
              value={endDate}
              onChange={(val) => setEndDate(val)}
              placeholder="Pilih tanggal akhir"
              allowClear
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">
              Filter Pegawai
            </label>
            <SelectDropdown
              value={selectedUserId}
              onChange={(val) => setSelectedUserId(val)}
              placeholder="Semua Pegawai"
              options={[
                { value: '', label: 'Semua Pegawai' },
                ...users.map((u) => ({
                  value: u.id,
                  label: u.name,
                  badge: u.role === 'OWNER' ? 'Owner' : 'Pegawai',
                })),
              ]}
            />
          </div>
        </div>
      </div>

      {/* Stats Cards */}
      {loading && !stats ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : stats ? (
        <div
          className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 transition-opacity duration-150 ${
            refreshing ? 'opacity-75' : 'opacity-100'
          }`}
        >
          {/* Total Omzet */}
          <div className="bg-white rounded-3xl p-5 shadow-sm border-2 border-indigo-100">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-indigo-700">
                Total Omzet
              </span>
              <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <TrendingUp size={18} />
              </div>
            </div>
            <p className="text-2xl font-extrabold text-slate-900">
              Rp {stats.totalOmzet.toLocaleString('id-ID')}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {stats.totalTransactions.toLocaleString('id-ID')} nota transaksi
            </p>
          </div>

          {/* Sudah Lunas */}
          <div className="bg-white rounded-3xl p-5 shadow-sm border-2 border-emerald-100">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                Kas Masuk (Lunas)
              </span>
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <CheckCircle2 size={18} />
              </div>
            </div>
            <p className="text-2xl font-extrabold text-slate-900">
              Rp {stats.totalLunas.toLocaleString('id-ID')}
            </p>
            <p className="text-xs text-slate-500 mt-1">Uang yang sudah dibayar</p>
          </div>

          {/* Belum Bayar */}
          <button
            type="button"
            onClick={() => setListFilter('BELUM_BAYAR')}
            className="text-left bg-white rounded-3xl p-5 shadow-sm border-2 border-amber-100 hover:border-amber-300 transition-colors"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-700">
                Piutang (Belum Bayar)
              </span>
              <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <Clock size={18} />
              </div>
            </div>
            <p className="text-2xl font-extrabold text-slate-900">
              Rp {stats.totalBelumBayar.toLocaleString('id-ID')}
            </p>
            <p className="text-xs text-slate-500 mt-1">Klik untuk lihat nota belum bayar</p>
          </button>

          {/* Transaksi Bermasalah */}
          <button
            type="button"
            onClick={() => setListFilter('FLAGGED')}
            className={`text-left rounded-3xl p-5 shadow-sm border-2 transition-colors ${
              stats.totalFlagged > 0
                ? 'bg-rose-50/70 border-rose-200 hover:border-rose-400'
                : 'bg-white border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <span
                className={`text-xs font-bold uppercase tracking-wider ${
                  stats.totalFlagged > 0 ? 'text-rose-700' : 'text-slate-600'
                }`}
              >
                Nota Bermasalah
              </span>
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                  stats.totalFlagged > 0
                    ? 'bg-rose-100 text-rose-600'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                <Flag size={18} />
              </div>
            </div>
            <p
              className={`text-2xl font-extrabold ${
                stats.totalFlagged > 0 ? 'text-rose-700' : 'text-slate-900'
              }`}
            >
              {stats.totalFlagged.toLocaleString('id-ID')}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {stats.totalFlagged > 0 ? 'Klik untuk periksa nota' : 'Tidak ada masalah'}
            </p>
          </button>
        </div>
      ) : null}

      {/* Ringkasan Pengeluaran & Kas Bersih */}
      {!loading && stats && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="bg-white rounded-3xl p-5 shadow-sm border-2 border-orange-100 flex items-center justify-between gap-4">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-orange-700">
                Total Pengeluaran
              </span>
              <p className="text-2xl font-extrabold text-slate-900 mt-1">
                Rp {(stats.totalExpenses || 0).toLocaleString('id-ID')}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                Belanja operasional pada periode ini
              </p>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
              <TrendingDown size={22} />
            </div>
          </div>

          <div
            className={`rounded-3xl p-5 shadow-sm border-2 flex items-center justify-between gap-4 ${
              (stats.netCash ?? stats.totalLunas) >= 0
                ? 'bg-emerald-50/60 border-emerald-200'
                : 'bg-rose-50/60 border-rose-200'
            }`}
          >
            <div>
              <span
                className={`text-xs font-bold uppercase tracking-wider ${
                  (stats.netCash ?? stats.totalLunas) >= 0 ? 'text-emerald-800' : 'text-rose-800'
                }`}
              >
                {stats.isFilteredByUser
                  ? 'Total Kas Diterima Pegawai'
                  : 'Kas Bersih (Kas Masuk − Pengeluaran)'}
              </span>
              <p
                className={`text-2xl font-extrabold mt-1 ${
                  (stats.netCash ?? stats.totalLunas) >= 0 ? 'text-emerald-900' : 'text-rose-700'
                }`}
              >
                Rp {(stats.netCash ?? stats.totalLunas).toLocaleString('id-ID')}
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                {stats.isFilteredByUser
                  ? 'Pengeluaran outlet tidak dikurangkan saat filter per pegawai aktif'
                  : 'Sisa uang tunai bersih setelah pengeluaran'}
              </p>
            </div>
            <div
              className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                (stats.netCash ?? stats.totalLunas) >= 0
                  ? 'bg-emerald-600 text-white'
                  : 'bg-rose-600 text-white'
              }`}
            >
              <Wallet size={22} />
            </div>
          </div>
        </div>
      )}

      {/* Pengeluaran Operasional (Input Manual Owner) */}
      {!loading && stats && (
        <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200/80 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
                <TrendingDown size={20} className="text-orange-600" />
                <span>Pengeluaran Operasional</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Catat biaya operasional (deterjen, parfum, gas, listrik, gaji, dll) untuk menghitung kas bersih
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setExpenseError('');
                setExpenseDate(getTodayLocalString());
                setShowExpenseModal(true);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 active:scale-95 text-white font-bold text-xs shadow-sm transition-all self-start sm:self-auto"
            >
              <Plus size={16} />
              <span>Catat Pengeluaran</span>
            </button>
          </div>

          {!stats.expenses || stats.expenses.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              Belum ada catatan pengeluaran pada periode ini.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-100 rounded-2xl overflow-hidden">
              {stats.expenses.map((exp) => (
                <div
                  key={exp.id}
                  className="p-4 flex items-center justify-between gap-3 bg-slate-50/40 hover:bg-slate-50 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-extrabold text-slate-900 text-sm">{exp.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {new Date(exp.date).toLocaleDateString('id-ID', { dateStyle: 'medium' })} • Dicatat oleh{' '}
                      <span className="font-bold text-slate-700">{exp.createdByName}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-extrabold text-sm sm:text-base text-orange-700">
                      - Rp {exp.amount.toLocaleString('id-ID')}
                    </span>
                    <button
                      type="button"
                      disabled={deletingExpenseId === exp.id}
                      onClick={() => handleDeleteExpense(exp.id)}
                      className="p-2 rounded-xl text-rose-500 hover:bg-rose-50 disabled:opacity-40 transition-colors"
                      title="Hapus pengeluaran"
                      aria-label="Hapus pengeluaran"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Rekap Setoran & Aktivitas per Pegawai */}
      {!loading && stats && (
        <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200/80 space-y-4">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <Users size={20} className="text-indigo-600" />
              <span>Rekap Setoran &amp; Aktivitas Pegawai</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Perbandingan jumlah nota diinput, nota lunas diterima, dan total wajib setor per kasir
            </p>
          </div>

          {!stats.cashierRecap || stats.cashierRecap.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              Belum ada aktivitas pegawai pada periode ini.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-100 rounded-2xl overflow-hidden">
              {stats.cashierRecap.map((item) => (
                <div
                  key={item.cashierName}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50 hover:bg-slate-50 transition-colors"
                >
                  <div>
                    <p className="font-extrabold text-slate-900 text-sm sm:text-base">
                      {item.cashierName}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Input: <span className="font-bold text-slate-700">{item.totalCreatedCount} nota</span> •
                      Pelunasan: <span className="font-bold text-slate-700">{item.totalPaidCount} nota</span>
                    </p>
                  </div>
                  <div className="sm:text-right">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                      Wajib Setor
                    </p>
                    <p className="text-lg sm:text-xl font-extrabold text-emerald-700">
                      Rp {item.totalCashReceived.toLocaleString('id-ID')}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Daftar Transaksi Periode Ini */}
      {!loading && stats && (
        <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200/80 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
                <Receipt size={20} className="text-indigo-600" />
                <span>Daftar Transaksi ({filteredTransactions.length})</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Klik transaksi mana saja untuk melihat detail &amp; nota aslinya
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(['ALL', 'BELUM_BAYAR', 'FLAGGED'] as const).map((tab) => {
                const label =
                  tab === 'ALL'
                    ? 'Semua'
                    : tab === 'BELUM_BAYAR'
                    ? 'Belum Bayar'
                    : 'Bermasalah';
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setListFilter(tab)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                      listFilter === tab
                        ? tab === 'FLAGGED'
                          ? 'bg-rose-600 text-white'
                          : 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {filteredTransactions.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              Tidak ada transaksi yang cocok dengan filter ini.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-100 rounded-2xl overflow-hidden">
              {filteredTransactions.map((t) => {
                const isLunas = t.paymentStatus === 'LUNAS';
                return (
                  <Link
                    key={t.id}
                    href={`/transactions/${t.id}`}
                    className="p-4 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-extrabold text-xs text-slate-900">
                          {t.invoiceNumber}
                        </span>
                        <span className="text-sm font-extrabold text-slate-900">
                          {t.customerName}
                        </span>
                        {t.isFlagged && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-700 border border-rose-200">
                            <Flag size={11} />
                            <span>Bermasalah</span>
                          </span>
                        )}
                        {t.lastEditedByName && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                            <AlertTriangle size={11} />
                            <span>Diedit</span>
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-slate-500">
                        {new Date(t.date).toLocaleString('id-ID', {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}{' '}
                        • Input: <span className="font-bold text-slate-700">{t.createdByName}</span>
                        {t.paidByName && (
                          <>
                            {' '}
                            • Pelunas: <span className="font-bold text-slate-700">{t.paidByName}</span>
                          </>
                        )}
                      </p>

                      {t.isFlagged && t.flagNote && (
                        <p className="text-xs text-rose-700 font-medium">
                          Catatan: {t.flagNote}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <p className="font-extrabold text-sm sm:text-base text-slate-900">
                          Rp {t.grandTotal.toLocaleString('id-ID')}
                        </p>
                        <span
                          className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded-full ${
                            isLunas
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}
                        >
                          {isLunas ? 'Lunas' : 'Belum Bayar'}
                        </span>
                      </div>
                      <ChevronRight size={16} className="text-slate-400" />
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Nota yang Pernah Diedit */}
      {!loading && stats?.editedTransactions && stats.editedTransactions.length > 0 && (
        <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-amber-200 space-y-4">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-amber-900 flex items-center gap-2">
              <AlertTriangle size={20} className="text-amber-600" />
              <span>Nota yang Pernah Diedit</span>
            </h2>
            <p className="text-xs text-amber-700 mt-0.5">
              Pantauan otomatis nota yang mengalami perubahan rincian atau nominal
            </p>
          </div>

          <div className="divide-y divide-amber-100 border border-amber-100 rounded-2xl overflow-hidden">
            {stats.editedTransactions.map((item) => (
              <Link
                key={item.id}
                href={`/transactions/${item.id}`}
                className="p-4 flex items-center justify-between gap-4 bg-amber-50/40 hover:bg-amber-50 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-extrabold text-xs text-slate-900">
                      {item.invoiceNumber}
                    </span>
                    <span className="text-xs font-bold text-slate-700">• {item.customerName}</span>
                  </div>
                  <p className="text-xs text-amber-800 mt-1">
                    Diedit oleh <span className="font-bold">{item.lastEditedByName}</span>
                    {item.lastEditNote ? ` (${item.lastEditNote})` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-sm font-extrabold text-slate-900">
                    Rp {item.grandTotal.toLocaleString('id-ID')}
                  </span>
                  <ChevronRight size={16} className="text-slate-400" />
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Modal Catat Pengeluaran */}
      {showExpenseModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900">Catat Pengeluaran</h3>
                <p className="text-xs text-slate-500">Otomatis memotong Kas Bersih pada laporan</p>
              </div>
              <button
                type="button"
                onClick={() => setShowExpenseModal(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            {expenseError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                {expenseError}
              </div>
            )}

            <form onSubmit={handleSaveExpense} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Tanggal</label>
                <DatePicker
                  value={expenseDate}
                  onChange={(val) => setExpenseDate(val || getTodayLocalString())}
                  allowClear={false}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Keterangan Pengeluaran *
                </label>
                <input
                  type="text"
                  value={expenseTitle}
                  onChange={(e) => setExpenseTitle(e.target.value)}
                  placeholder="Misal: Beli deterjen, gas, plastik, token listrik"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 outline-none focus:border-orange-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Nominal (Rp) *
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={expenseAmount}
                  onChange={(e) => setExpenseAmount(formatRupiahInput(e.target.value))}
                  placeholder="Contoh: 50.000"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-bold text-slate-900 outline-none focus:border-orange-500"
                  required
                />
              </div>

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={expenseSaving}
                  onClick={() => setShowExpenseModal(false)}
                  className="flex-1 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={expenseSaving}
                  className="flex-1 py-3 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white font-bold text-xs shadow-md shadow-orange-600/20 transition-all"
                >
                  {expenseSaving ? 'Menyimpan...' : 'Simpan Pengeluaran'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
