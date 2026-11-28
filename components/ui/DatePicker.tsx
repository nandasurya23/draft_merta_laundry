'use client';

import { useState, useEffect, useRef } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from 'lucide-react';

const MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const WEEKDAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

interface ParsedDate {
  year: number;
  month: number; // 0-indexed (0..11)
  day: number;
}

function parseDateValue(val: string): ParsedDate | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return null;
  const [y, m, d] = val.split('-').map(Number);
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { year: y, month: m - 1, day: d };
}

function formatDateValue(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function getTodayLocalString(): string {
  const now = new Date();
  return formatDateValue(now.getFullYear(), now.getMonth(), now.getDate());
}

function formatDisplayDate(val: string): string {
  const parsed = parseDateValue(val);
  if (!parsed) return '';
  return `${parsed.day} ${SHORT_MONTHS[parsed.month]} ${parsed.year}`;
}

interface DatePickerProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  allowClear?: boolean;
  className?: string;
}

export function DatePicker({
  value,
  onChange,
  placeholder = 'Pilih tanggal',
  allowClear = true,
  className = '',
}: DatePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const now = new Date();
  const initialParsed = parseDateValue(value);
  const [viewYear, setViewYear] = useState(initialParsed?.year ?? now.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialParsed?.month ?? now.getMonth());
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  function toggleOpen() {
    if (!isOpen) {
      const parsed = parseDateValue(value);
      const current = new Date();
      setViewYear(parsed?.year ?? current.getFullYear());
      setViewMonth(parsed?.month ?? current.getMonth());
    }
    setIsOpen((prev) => !prev);
  }

  function prevMonth() {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function selectDay(day: number) {
    onChange(formatDateValue(viewYear, viewMonth, day));
    setIsOpen(false);
  }

  function selectToday() {
    const current = new Date();
    onChange(formatDateValue(current.getFullYear(), current.getMonth(), current.getDate()));
    setIsOpen(false);
  }

  const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const selected = parseDateValue(value);
  const todayStr = getTodayLocalString();
  const displayValue = formatDisplayDate(value);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div
        role="button"
        tabIndex={0}
        onClick={toggleOpen}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            toggleOpen();
          }
        }}
        className={`w-full px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 cursor-pointer select-none transition-all bg-white ${
          isOpen
            ? 'border-indigo-600 ring-2 ring-indigo-100'
            : 'border-slate-200 hover:border-slate-300'
        }`}
      >
        <span className="flex items-center gap-2 min-w-0">
          <CalendarIcon size={14} className="text-slate-400 shrink-0" />
          <span className={`truncate ${displayValue ? 'text-slate-800' : 'text-slate-400 font-medium'}`}>
            {displayValue || placeholder}
          </span>
        </span>

        {allowClear && value && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChange('');
              setIsOpen(false);
            }}
            className="p-0.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 shrink-0"
            aria-label="Hapus tanggal"
          >
            <X size={13} />
          </button>
        )}
      </div>

      {isOpen && (
        <div className="absolute left-0 top-full mt-1.5 z-50 w-72 bg-white rounded-2xl shadow-xl border border-slate-200 p-3.5">
          {/* Month / Year Navigation */}
          <div className="flex items-center justify-between mb-3">
            <button
              type="button"
              onClick={prevMonth}
              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 transition-colors"
              aria-label="Bulan sebelumnya"
            >
              <ChevronLeft size={16} />
            </button>
            <span className="text-xs font-extrabold text-slate-900">
              {MONTH_NAMES[viewMonth]} {viewYear}
            </span>
            <button
              type="button"
              onClick={nextMonth}
              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 transition-colors"
              aria-label="Bulan berikutnya"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-1 mb-1">
            {WEEKDAYS.map((wd) => (
              <div
                key={wd}
                className="text-center text-[10px] font-bold text-slate-400 uppercase py-1"
              >
                {wd}
              </div>
            ))}
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: firstWeekday }).map((_, i) => (
              <div key={`empty-${i}`} className="h-8" />
            ))}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const day = idx + 1;
              const cellStr = formatDateValue(viewYear, viewMonth, day);
              const isSelected =
                selected?.year === viewYear &&
                selected?.month === viewMonth &&
                selected?.day === day;
              const isToday = cellStr === todayStr;

              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => selectDay(day)}
                  className={`h-8 w-full rounded-lg text-xs font-bold transition-colors flex items-center justify-center ${
                    isSelected
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : isToday
                      ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-300 hover:bg-indigo-100'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>

          {/* Footer Shortcuts */}
          <div className="flex items-center justify-between gap-2 mt-3 pt-2.5 border-t border-slate-100">
            <button
              type="button"
              onClick={selectToday}
              className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-indigo-600 hover:bg-indigo-50 transition-colors"
            >
              Hari Ini
            </button>
            {allowClear && value && (
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  setIsOpen(false);
                }}
                className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-slate-500 hover:bg-slate-100 transition-colors"
              >
                Hapus
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
