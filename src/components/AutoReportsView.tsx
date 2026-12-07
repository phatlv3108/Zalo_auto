import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  Download,
  FileText,
  Loader2,
  Printer,
  RefreshCw,
  Search,
  Send,
  Settings,
} from 'lucide-react';
import type { AutoReportEntry, ReportPeriodType } from '../types';
import {
  copyTextToClipboard,
  downloadMarkdownFile,
  downloadWordDocFile,
  formatDateVn,
} from '../utils/exportUtils';
import { MarkdownRenderer } from './MarkdownRenderer';

interface AutoReportsViewProps {
  reports: AutoReportEntry[];
  isLoading: boolean;
  error: string | null;
  hasUrl: boolean;
  onRefresh: () => void;
  onOpenSettings: () => void;
  onPrintReport: (title: string, markdown: string) => void;
  onSendToZalo: (markdown: string) => Promise<void>;
  isSendingZalo: boolean;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const AutoReportsView: React.FC<AutoReportsViewProps> = ({
  reports,
  isLoading,
  error,
  hasUrl,
  onRefresh,
  onOpenSettings,
  onPrintReport,
  onSendToZalo,
  isSendingZalo,
  onNotify,
}) => {
  const [periodFilter, setPeriodFilter] = useState<'all' | ReportPeriodType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileShowDetail, setMobileShowDetail] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const counts = useMemo(() => {
    let daily = 0;
    let weekly = 0;
    reports.forEach((r) => {
      if (r.periodType === 'daily') daily++;
      if (r.periodType === 'weekly') weekly++;
    });
    return { all: reports.length, daily, weekly };
  }, [reports]);

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return reports.filter((r) => {
      if (periodFilter !== 'all' && r.periodType !== periodFilter) return false;
      if (q) {
        const hay = `${r.title} ${r.periodLabel} ${r.createdAt} ${r.author} ${r.content}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [reports, periodFilter, searchQuery]);

  useEffect(() => {
    if (filteredReports.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !filteredReports.some((r) => r.id === selectedId)) {
      setSelectedId(filteredReports[0].id);
    }
  }, [filteredReports, selectedId]);

  const activeReport = useMemo(
    () => filteredReports.find((r) => r.id === selectedId) ?? null,
    [filteredReports, selectedId]
  );

  const handleCopy = async (report: AutoReportEntry) => {
    const ok = await copyTextToClipboard(report.content);
    if (ok) {
      setCopiedId(report.id);
      onNotify('success', 'Đã sao chép nội dung Markdown vào bộ nhớ tạm.');
      setTimeout(() => setCopiedId((prev) => (prev === report.id ? null : prev)), 2000);
    } else {
      onNotify('error', 'Không thể sao chép tự động. Vui lòng thử lại.');
    }
  };

  if (!hasUrl) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center sm:p-12">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#0068FF]">
          <Settings className="h-5 w-5" />
        </div>
        <h2 className="mt-4 text-lg font-semibold text-slate-900">Chưa kết nối Google Sheets</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
          Cấu hình Google Apps Script Web App URL trong Cài đặt để đọc danh sách báo cáo Ngày và Tuần từ tab <span className="font-mono text-slate-800">Reports</span>.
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
      {/* Toolbar: Segmented Filter + Search */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="inline-flex w-fit items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          {[
            { id: 'all' as const, label: `Tất cả (${counts.all})` },
            { id: 'daily' as const, label: `Ngày (${counts.daily})` },
            { id: 'weekly' as const, label: `Tuần (${counts.weekly})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setPeriodFilter(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                periodFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm trong báo cáo tự động..."
            className="h-10 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0068FF] focus:ring-2 focus:ring-[#0068FF]/15 focus:outline-none"
          />
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-red-200 bg-red-50/70 p-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2.5 text-sm text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-medium text-red-800 hover:bg-red-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Thử lại
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {isLoading && reports.length === 0 ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 lg:col-span-4">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="space-y-2 border-b border-slate-100 pb-3 last:border-b-0">
                <div className="h-4 w-3/4 animate-pulse rounded bg-slate-100" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-slate-100" />
              </div>
            ))}
          </div>
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-8">
            <div className="h-6 w-2/3 animate-pulse rounded bg-slate-100" />
            <div className="h-4 w-full animate-pulse rounded bg-slate-100" />
            <div className="h-4 w-5/6 animate-pulse rounded bg-slate-100" />
            <div className="h-4 w-4/5 animate-pulse rounded bg-slate-100" />
          </div>
        </div>
      ) : filteredReports.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
            <FileText className="h-5 w-5" />
          </div>
          <p className="mt-3 text-base font-semibold text-slate-900">
            {reports.length === 0 ? 'Tab Reports hiện chưa có báo cáo nào' : 'Không tìm thấy báo cáo khớp bộ lọc'}
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            {reports.length === 0
              ? 'Khi hệ thống tự động ghi báo cáo Ngày hoặc Tuần vào tab Reports trên Google Sheets, danh sách sẽ hiển thị tại đây.'
              : 'Thử chuyển sang mục Tất cả hoặc đổi từ khóa tìm kiếm.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Report List Column */}
          <div
            className={`overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-4 ${
              mobileShowDetail ? 'hidden lg:block' : 'block'
            }`}
          >
            <div className="border-b border-slate-200 bg-slate-50/80 px-4 py-3 text-xs font-semibold text-slate-600 tabular-nums">
              Danh sách báo cáo ({filteredReports.length})
            </div>
            <div className="max-h-[680px] divide-y divide-slate-200/80 overflow-y-auto">
              {filteredReports.map((report) => {
                const isSelected = activeReport?.id === report.id;
                const previewText = report.content.replace(/[#*`>-]/g, '').trim();

                return (
                  <button
                    key={report.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(report.id);
                      setMobileShowDetail(true);
                    }}
                    className={`w-full px-4 py-3.5 text-left transition-colors ${
                      isSelected
                        ? 'bg-[#EFF6FF] text-slate-900'
                        : 'bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className={isSelected ? 'font-semibold text-[#0052CC]' : 'font-medium text-slate-600'}>
                        {report.periodLabel}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {report.dateIso ? formatDateVn(report.dateIso) : report.createdAt}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-1 text-sm font-semibold text-slate-900">
                      {report.title}
                    </p>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500">
                      {previewText}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Report Reader Column */}
          <div
            className={`rounded-xl border border-slate-200 bg-white lg:col-span-8 ${
              mobileShowDetail ? 'block' : 'hidden lg:block'
            }`}
          >
            {activeReport && (
              <div>
                {/* Reader Header & Actions */}
                <div className="border-b border-slate-200 px-5 py-4 sm:px-6">
                  <button
                    type="button"
                    onClick={() => setMobileShowDetail(false)}
                    className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#0068FF] lg:hidden"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Quay lại danh sách
                  </button>

                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                        <span className="font-semibold text-[#0052CC]">{activeReport.periodLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{activeReport.createdAt}</span>
                        {activeReport.author && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{activeReport.author}</span>
                          </>
                        )}
                      </div>
                      <h2 className="mt-1 text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                        {activeReport.title}
                      </h2>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopy(activeReport)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
                      >
                        {copiedId === activeReport.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedId === activeReport.id ? 'Đã chép' : 'Copy MD'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          downloadMarkdownFile(activeReport.content, activeReport.title);
                          onNotify('success', 'Đã tải xuống tệp Markdown (.md).');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
                      >
                        <Download className="h-3.5 w-3.5" />
                        .md
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          downloadWordDocFile(activeReport.content, activeReport.title, activeReport.title);
                          onNotify('success', 'Đã xuất tệp Word (.doc).');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        .doc
                      </button>
                      <button
                        type="button"
                        onClick={() => onPrintReport(activeReport.title, activeReport.content)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        In PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => void onSendToZalo(activeReport.content)}
                        disabled={isSendingZalo}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#0068FF] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-[#0052CC] disabled:cursor-not-allowed disabled:bg-slate-300 whitespace-nowrap shrink-0"
                      >
                        {isSendingZalo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                        Gửi Zalo
                      </button>
                    </div>
                  </div>
                </div>

                {/* Reader Body */}
                <div className="p-5 sm:p-6">
                  <MarkdownRenderer content={activeReport.content} />
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
