import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Sparkles,
  User,
} from 'lucide-react';
import type { RawLogEntry } from '../types';
import { formatDateVn, getStartOfMonthIso, getTodayIso, shiftDaysIso } from '../utils/exportUtils';

interface RawLogsViewProps {
  logs: RawLogEntry[];
  isLoading: boolean;
  error: string | null;
  hasUrl: boolean;
  onRefresh: () => void;
  onOpenSettings: () => void;
  onSummarizeRange: (startDate: string, endDate: string, sender: string) => void;
}

const PAGE_SIZE = 50;

export const RawLogsView: React.FC<RawLogsViewProps> = ({
  logs,
  isLoading,
  error,
  hasUrl,
  onRefresh,
  onOpenSettings,
  onSummarizeRange,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [senderFilter, setSenderFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const uniqueSenders = useMemo(() => {
    const set = new Set<string>();
    logs.forEach((log) => {
      if (log.sender && log.sender !== 'Không rõ') {
        set.add(log.sender);
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter((log) => {
      if (senderFilter !== 'all' && log.sender !== senderFilter) {
        return false;
      }
      if (startDate && log.dateIso && log.dateIso < startDate) {
        return false;
      }
      if (endDate && log.dateIso && log.dateIso > endDate) {
        return false;
      }
      if ((startDate || endDate) && !log.dateIso) {
        return false;
      }
      if (q) {
        const haystack = `${log.sender} ${log.group} ${log.message} ${log.timestamp}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [logs, searchQuery, senderFilter, startDate, endDate]);

  const hasActiveFilters = Boolean(searchQuery.trim() || senderFilter !== 'all' || startDate || endDate);

  const applyDatePreset = (preset: 'today' | '7days' | 'month' | 'all') => {
    setVisibleCount(PAGE_SIZE);
    if (preset === 'all') {
      setStartDate('');
      setEndDate('');
      return;
    }
    const today = getTodayIso();
    if (preset === 'today') {
      setStartDate(today);
      setEndDate(today);
    } else if (preset === '7days') {
      setStartDate(shiftDaysIso(-6));
      setEndDate(today);
    } else if (preset === 'month') {
      setStartDate(getStartOfMonthIso());
      setEndDate(today);
    }
  };

  const resetFilters = () => {
    setSearchQuery('');
    setSenderFilter('all');
    setStartDate('');
    setEndDate('');
    setVisibleCount(PAGE_SIZE);
  };

  if (!hasUrl) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center sm:p-12">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#0068FF]">
          <Settings className="h-5 w-5" />
        </div>
        <h2 className="mt-4 text-lg font-semibold text-slate-900">Chưa kết nối Google Sheets</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
          Nhập đường dẫn Google Apps Script Web App URL trong mục Cài đặt để tự động tải nhật ký tin nhắn công việc từ tab <span className="font-mono text-slate-800">Raw_Logs</span>.
        </p>
        <div className="mt-6">
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0068FF] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#0052CC] whitespace-nowrap shrink-0"
          >
            <Settings className="h-4 w-4" />
            Mở Cài đặt kết nối
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Compact stats strip (unboxed typographic hierarchy) */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          <div>
            <span className="text-slate-500">Hiển thị </span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {filteredLogs.length.toLocaleString('vi-VN')}
            </span>
            <span className="text-slate-500"> / </span>
            <span className="font-mono text-slate-700 tabular-nums">
              {logs.length.toLocaleString('vi-VN')}
            </span>
            <span className="text-slate-500"> bản ghi</span>
          </div>
          <span className="hidden text-slate-300 sm:inline" aria-hidden="true">·</span>
          <div>
            <span className="text-slate-500">Người gửi: </span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {uniqueSenders.length}
            </span>
          </div>
        </div>

        {filteredLogs.length > 0 && (
          <button
            type="button"
            onClick={() => onSummarizeRange(startDate, endDate, senderFilter)}
            className="inline-flex items-center gap-2 rounded-lg border border-[#0068FF]/30 bg-[#EFF6FF] px-3.5 py-2 text-xs font-semibold text-[#0052CC] transition-colors hover:bg-[#0068FF] hover:text-white whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Tổng hợp AI từ bộ lọc này
          </button>
        )}
      </div>

      {/* Filter toolbar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          {/* Search input */}
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setVisibleCount(PAGE_SIZE);
              }}
              placeholder="Tìm nội dung công việc, người gửi, nhóm..."
              className="h-10 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0068FF] focus:ring-2 focus:ring-[#0068FF]/15 focus:outline-none"
            />
          </div>

          {/* Sender filter */}
          <div className="relative md:col-span-3">
            <User className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <select
              value={senderFilter}
              onChange={(e) => {
                setSenderFilter(e.target.value);
                setVisibleCount(PAGE_SIZE);
              }}
              aria-label="Lọc theo người gửi"
              className="h-10 w-full appearance-none rounded-lg border border-slate-200 bg-white pr-8 pl-9 text-sm text-slate-800 focus:border-[#0068FF] focus:ring-2 focus:ring-[#0068FF]/15 focus:outline-none"
            >
              <option value="all">Tất cả người gửi ({uniqueSenders.length})</option>
              {uniqueSenders.map((sender) => (
                <option key={sender} value={sender}>
                  {sender}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          </div>

          {/* Date range inputs */}
          <div className="grid grid-cols-2 gap-2 md:col-span-4">
            <div className="relative">
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setVisibleCount(PAGE_SIZE);
                }}
                aria-label="Từ ngày"
                title="Từ ngày"
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs text-slate-800 tabular-nums focus:border-[#0068FF] focus:ring-2 focus:ring-[#0068FF]/15 focus:outline-none"
              />
            </div>
            <div className="relative">
              <input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setVisibleCount(PAGE_SIZE);
                }}
                aria-label="Đến ngày"
                title="Đến ngày"
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs text-slate-800 tabular-nums focus:border-[#0068FF] focus:ring-2 focus:ring-[#0068FF]/15 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Quick date presets & reset */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 inline-flex items-center gap-1 text-xs text-slate-500">
              <Calendar className="h-3.5 w-3.5" />
              Nhanh:
            </span>
            {[
              { id: 'today' as const, label: 'Hôm nay' },
              { id: '7days' as const, label: '7 ngày qua' },
              { id: 'month' as const, label: 'Tháng này' },
              { id: 'all' as const, label: 'Toàn bộ' },
            ].map((preset) => {
              const today = getTodayIso();
              const isActive =
                (preset.id === 'all' && !startDate && !endDate) ||
                (preset.id === 'today' && startDate === today && endDate === today) ||
                (preset.id === '7days' && startDate === shiftDaysIso(-6) && endDate === today) ||
                (preset.id === 'month' && startDate === getStartOfMonthIso() && endDate === today);

              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyDatePreset(preset.id)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-[#0068FF] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Đặt lại bộ lọc
            </button>
          )}
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-red-200 bg-red-50/70 p-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2.5 text-sm text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <div>
              <p className="font-semibold text-red-900">Không thể tải dữ liệu từ Google Sheets</p>
              <p className="mt-0.5 text-red-700">{error}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-medium text-red-800 hover:bg-red-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Thử lại
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-xs font-medium text-white hover:bg-red-700 whitespace-nowrap shrink-0"
            >
              Kiểm tra URL
            </button>
          </div>
        </div>
      )}

      {/* Loading Skeleton */}
      {isLoading && logs.length === 0 ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold text-slate-500">
            Đang đồng bộ dữ liệu từ tab Raw_Logs...
          </div>
          <div className="divide-y divide-slate-100">
            {Array.from({ length: 7 }).map((_, idx) => (
              <div key={idx} className="grid grid-cols-12 items-center gap-4 px-4 py-3.5">
                <div className="col-span-3 h-4 animate-pulse rounded bg-slate-100 sm:col-span-2" />
                <div className="col-span-3 h-4 animate-pulse rounded bg-slate-100 sm:col-span-2" />
                <div className="col-span-6 h-4 animate-pulse rounded bg-slate-100 sm:col-span-8" />
              </div>
            ))}
          </div>
        </div>
      ) : filteredLogs.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <p className="text-base font-semibold text-slate-900">
            {logs.length === 0 ? 'Tab Raw_Logs hiện chưa có dữ liệu' : 'Không tìm thấy bản ghi phù hợp'}
          </p>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">
            {logs.length === 0
              ? 'Hãy kiểm tra lại tên tab Raw_Logs trên Google Sheets hoặc bấm Làm mới để đồng bộ lại.'
              : 'Thử mở rộng khoảng ngày hoặc xóa từ khóa tìm kiếm để xem thêm nhật ký Zalo.'}
          </p>
          <div className="mt-5 flex justify-center gap-2">
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0068FF] px-4 py-2 text-sm font-medium text-white hover:bg-[#0052CC]"
              >
                <RotateCcw className="h-4 w-4" />
                Xóa bộ lọc
              </button>
            ) : (
              <button
                type="button"
                onClick={onRefresh}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0068FF] px-4 py-2 text-sm font-medium text-white hover:bg-[#0052CC]"
              >
                <RefreshCw className="h-4 w-4" />
                Làm mới dữ liệu
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          {/* Desktop Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-semibold text-slate-600">
                  <th className="w-40 px-4 py-3">Thời gian</th>
                  <th className="w-44 px-4 py-3">Người gửi</th>
                  <th className="w-40 px-4 py-3">Nhóm / Kênh</th>
                  <th className="px-4 py-3">Nội dung công việc</th>
                  <th className="w-10 px-3 py-3 text-right" aria-label="Chi tiết" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 text-sm">
                {filteredLogs.slice(0, visibleCount).map((log) => {
                  const isExpanded = expandedRowId === log.id;
                  const isLong = log.message.length > 140 || log.message.includes('\n');

                  return (
                    <React.Fragment key={log.id}>
                      <tr
                        onClick={() => setExpandedRowId(isExpanded ? null : log.id)}
                        className="cursor-pointer transition-colors hover:bg-slate-50/90"
                      >
                        <td className="px-4 py-3 align-top font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                          {log.dateIso ? (
                            <span>
                              {formatDateVn(log.dateIso)}
                              {log.timeLabel && <span className="ml-1.5 text-slate-400">{log.timeLabel}</span>}
                            </span>
                          ) : (
                            log.timestamp
                          )}
                        </td>
                        <td className="px-4 py-3 align-top font-medium text-slate-900">
                          <span className="block max-w-[160px] truncate" title={log.sender}>
                            {log.sender}
                          </span>
                        </td>
                        <td className="px-4 py-3 align-top text-xs text-slate-500">
                          <span className="block max-w-[148px] truncate" title={log.group || '—'}>
                            {log.group || '—'}
                          </span>
                        </td>
                        <td className="px-4 py-3 align-top text-slate-700">
                          <p className={isExpanded ? 'whitespace-pre-wrap break-words leading-relaxed' : 'line-clamp-2 break-words leading-relaxed'}>
                            {log.message}
                          </p>
                          {isExpanded && log.extraFields && (
                            <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 border-t border-slate-100 pt-2 text-xs text-slate-500">
                              {Object.entries(log.extraFields).map(([k, v]) => (
                                <span key={k}>
                                  <span className="font-medium text-slate-700">{k}:</span> {v}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 align-top text-right text-slate-400">
                          {(isLong || log.extraFields) && (
                            <span className="inline-flex h-6 w-6 items-center justify-center rounded hover:bg-slate-100">
                              {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                            </span>
                          )}
                        </td>
                      </tr>
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Flat List */}
          <div className="divide-y divide-slate-200 md:hidden">
            {filteredLogs.slice(0, visibleCount).map((log) => {
              const isExpanded = expandedRowId === log.id;
              return (
                <div
                  key={log.id}
                  onClick={() => setExpandedRowId(isExpanded ? null : log.id)}
                  className="cursor-pointer px-4 py-3.5 transition-colors active:bg-slate-50"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-slate-900">{log.sender}</span>
                    <span className="font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                      {log.dateIso ? `${formatDateVn(log.dateIso)}${log.timeLabel ? ` · ${log.timeLabel}` : ''}` : log.timestamp}
                    </span>
                  </div>
                  {log.group && (
                    <div className="mt-0.5 text-xs text-slate-500">{log.group}</div>
                  )}
                  <p className={`mt-2 text-sm leading-relaxed text-slate-700 ${isExpanded ? 'whitespace-pre-wrap' : 'line-clamp-3'}`}>
                    {log.message}
                  </p>
                  {isExpanded && log.extraFields && (
                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 border-t border-slate-100 pt-2 text-xs text-slate-500">
                      {Object.entries(log.extraFields).map(([k, v]) => (
                        <span key={k}>
                          <strong className="font-medium text-slate-700">{k}:</strong> {v}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Load More Footer */}
          {filteredLogs.length > visibleCount && (
            <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/70 px-4 py-3">
              <span className="text-xs text-slate-500 tabular-nums">
                Đang hiển thị {visibleCount} / {filteredLogs.length} bản ghi
              </span>
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0"
              >
                Xem thêm {Math.min(PAGE_SIZE, filteredLogs.length - visibleCount)} dòng
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
