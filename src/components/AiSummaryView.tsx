import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  ChevronDown,
  Copy,
  Download,
  Edit3,
  Eye,
  FileText,
  Loader2,
  Printer,
  Send,
  Settings,
  Sparkles,
  User,
} from 'lucide-react';
import type { RawLogEntry, SummarizeResponseBody } from '../types';
import {
  copyTextToClipboard,
  downloadMarkdownFile,
  downloadWordDocFile,
  formatDateVn,
  getStartOfMonthIso,
  getTodayIso,
  shiftDaysIso,
} from '../utils/exportUtils';
import { MarkdownRenderer } from './MarkdownRenderer';

export interface AiPresetFilter {
  startDate: string;
  endDate: string;
  sender: string;
  nonce: number;
}

interface AiSummaryViewProps {
  logs: RawLogEntry[];
  hasUrl: boolean;
  presetFilter: AiPresetFilter | null;
  onOpenSettings: () => void;
  onPrintReport: (title: string, markdown: string) => void;
  onSendToZalo: (markdown: string) => Promise<void>;
  isSendingZalo: boolean;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const AiSummaryView: React.FC<AiSummaryViewProps> = ({
  logs,
  hasUrl,
  presetFilter,
  onOpenSettings,
  onPrintReport,
  onSendToZalo,
  isSendingZalo,
  onNotify,
}) => {
  const [startDate, setStartDate] = useState<string>(() => shiftDaysIso(-6));
  const [endDate, setEndDate] = useState<string>(() => getTodayIso());
  const [senderFilter, setSenderFilter] = useState<string>('all');
  const [customNote, setCustomNote] = useState<string>('');
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [markdownResult, setMarkdownResult] = useState<string>('');
  const [generatedMeta, setGeneratedMeta] = useState<{ count: number; period: string } | null>(null);
  const [viewMode, setViewMode] = useState<'preview' | 'edit'>('preview');
  const [copied, setCopied] = useState(false);

  // Sync preset filter when navigated from RawLogsView
  useEffect(() => {
    if (!presetFilter) return;
    setStartDate(presetFilter.startDate);
    setEndDate(presetFilter.endDate);
    setSenderFilter(presetFilter.sender || 'all');
  }, [presetFilter]);

  const uniqueSenders = useMemo(() => {
    const set = new Set<string>();
    logs.forEach((l) => {
      if (l.sender && l.sender !== 'Không rõ') set.add(l.sender);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [logs]);

  const matchedLogs = useMemo(() => {
    return logs.filter((log) => {
      if (senderFilter !== 'all' && log.sender !== senderFilter) return false;
      if (startDate && log.dateIso && log.dateIso < startDate) return false;
      if (endDate && log.dateIso && log.dateIso > endDate) return false;
      if ((startDate || endDate) && !log.dateIso) return false;
      return true;
    });
  }, [logs, startDate, endDate, senderFilter]);

  const matchedSendersCount = useMemo(() => {
    const s = new Set<string>();
    matchedLogs.forEach((l) => {
      if (l.sender) s.add(l.sender);
    });
    return s.size;
  }, [matchedLogs]);

  const periodDisplay = useMemo(() => {
    if (!startDate && !endDate) return 'Toàn bộ dữ liệu';
    if (startDate && endDate) {
      return startDate === endDate
        ? formatDateVn(startDate)
        : `${formatDateVn(startDate)} – ${formatDateVn(endDate)}`;
    }
    if (startDate) return `Từ ${formatDateVn(startDate)}`;
    return `Đến ${formatDateVn(endDate)}`;
  }, [startDate, endDate]);

  const exportFileBase = useMemo(() => {
    if (startDate && endDate) {
      return startDate === endDate
        ? `bao-cao-zalo-${startDate}`
        : `bao-cao-zalo-${startDate}-den-${endDate}`;
    }
    return `bao-cao-zalo-${getTodayIso()}`;
  }, [startDate, endDate]);

  const applyPreset = (preset: 'today' | '3days' | '7days' | 'month' | 'all') => {
    const today = getTodayIso();
    if (preset === 'all') {
      setStartDate('');
      setEndDate('');
    } else if (preset === 'today') {
      setStartDate(today);
      setEndDate(today);
    } else if (preset === '3days') {
      setStartDate(shiftDaysIso(-2));
      setEndDate(today);
    } else if (preset === '7days') {
      setStartDate(shiftDaysIso(-6));
      setEndDate(today);
    } else if (preset === 'month') {
      setStartDate(getStartOfMonthIso());
      setEndDate(today);
    }
  };

  const handleGenerate = async () => {
    if (matchedLogs.length === 0) {
      setError('Không có dòng nhật ký nào trong khoảng thời gian đã chọn. Hãy điều chỉnh lại bộ lọc ngày.');
      return;
    }

    setIsGenerating(true);
    setError(null);

    try {
      const response = await fetch('/api/reports/summarize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          logs: matchedLogs.map((l) => ({
            timestamp: l.timestamp,
            sender: l.sender,
            group: l.group,
            message: l.message,
          })),
          startDate: startDate ? formatDateVn(startDate) : '',
          endDate: endDate ? formatDateVn(endDate) : '',
          senderFilter,
          customNote: customNote.trim(),
        }),
      });

      const data = (await response.json()) as SummarizeResponseBody;
      if (!response.ok || !data.ok || !data.markdown) {
        throw new Error(data.error || 'Không thể tổng hợp báo cáo lúc này.');
      }

      setMarkdownResult(data.markdown);
      setGeneratedMeta({ count: data.logCount ?? matchedLogs.length, period: periodDisplay });
      setViewMode('preview');
      onNotify('success', 'Đã tạo báo cáo tổng hợp công việc thành công.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Lỗi kết nối tới dịch vụ AI.';
      setError(message);
      onNotify('error', message);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopyMarkdown = async () => {
    if (!markdownResult) return;
    const ok = await copyTextToClipboard(markdownResult);
    if (ok) {
      setCopied(true);
      onNotify('success', 'Đã sao chép báo cáo Markdown vào bộ nhớ tạm.');
      setTimeout(() => setCopied(false), 2000);
    } else {
      onNotify('error', 'Không thể sao chép tự động.');
    }
  };

  if (!hasUrl) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center sm:p-12">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#0068FF]">
          <Sparkles className="h-5 w-5" />
        </div>
        <h2 className="mt-4 text-lg font-semibold text-slate-900">Kết nối dữ liệu để tổng hợp bằng AI</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
          Hãy thiết lập Google Apps Script URL trong mục Cài đặt để ứng dụng đọc <span className="font-mono text-slate-800">Raw_Logs</span> và tạo báo cáo tự động theo cấu trúc chuẩn.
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
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
      {/* Left Config Column */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4">
        <h2 className="text-base font-semibold text-slate-900">Phạm vi tổng hợp từ Raw_Logs</h2>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">
          Chọn khoảng thời gian cần phân tích. AI sẽ tự gom nhóm các tin nhắn Zalo thành 3 phần: Hoàn thành, Đang thực hiện và Vướng mắc/Đề xuất.
        </p>

        {/* Quick presets */}
        <div className="mt-4">
          <span className="block text-xs font-medium text-slate-600">Chọn nhanh khoảng ngày</span>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {[
              { id: 'today' as const, label: 'Hôm nay' },
              { id: '3days' as const, label: '3 ngày' },
              { id: '7days' as const, label: '7 ngày' },
              { id: 'month' as const, label: 'Tháng này' },
              { id: 'all' as const, label: 'Toàn bộ' },
            ].map((p) => {
              const today = getTodayIso();
              const isActive =
                (p.id === 'all' && !startDate && !endDate) ||
                (p.id === 'today' && startDate === today && endDate === today) ||
                (p.id === '3days' && startDate === shiftDaysIso(-2) && endDate === today) ||
                (p.id === '7days' && startDate === shiftDaysIso(-6) && endDate === today) ||
                (p.id === 'month' && startDate === getStartOfMonthIso() && endDate === today);

              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-[#0068FF] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Date inputs */}
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="ai-start-date" className="block text-xs font-medium text-slate-700">
              Từ ngày
            </label>
            <input
              id="ai-start-date"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs text-slate-800 tabular-nums focus:border-[#0068FF] focus:ring-2 focus:ring-[#0068FF]/15 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="ai-end-date" className="block text-xs font-medium text-slate-700">
              Đến ngày
            </label>
            <input
              id="ai-end-date"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs text-slate-800 tabular-nums focus:border-[#0068FF] focus:ring-2 focus:ring-[#0068FF]/15 focus:outline-none"
            />
          </div>
        </div>

        {/* Sender filter */}
        <div className="mt-4">
          <label htmlFor="ai-sender-filter" className="block text-xs font-medium text-slate-700">
            Người gửi (tùy chọn)
          </label>
          <div className="relative mt-1.5">
            <User className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <select
              id="ai-sender-filter"
              value={senderFilter}
              onChange={(e) => setSenderFilter(e.target.value)}
              className="h-10 w-full appearance-none rounded-lg border border-slate-200 bg-white pr-8 pl-9 text-sm text-slate-800 focus:border-[#0068FF] focus:ring-2 focus:ring-[#0068FF]/15 focus:outline-none"
            >
              <option value="all">Toàn bộ nhóm ({uniqueSenders.length} người)</option>
              {uniqueSenders.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          </div>
        </div>

        {/* Custom focus note */}
        <div className="mt-4">
          <label htmlFor="ai-custom-note" className="block text-xs font-medium text-slate-700">
            Ghi chú trọng tâm cho AI (tùy chọn)
          </label>
          <textarea
            id="ai-custom-note"
            rows={2}
            value={customNote}
            onChange={(e) => setCustomNote(e.target.value)}
            placeholder="Ví dụ: Nhấn mạnh tiến độ dự án Website và các đầu việc trễ hạn..."
            className="mt-1.5 w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#0068FF] focus:ring-2 focus:ring-[#0068FF]/15 focus:outline-none"
          />
        </div>

        {/* Matched counter summary */}
        <div className="mt-4 border-t border-slate-100 pt-4">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              {periodDisplay}
            </span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {matchedLogs.length} bản ghi
            </span>
          </div>
          {matchedLogs.length > 0 && (
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              Gồm {matchedSendersCount} người gửi{matchedLogs.length > 400 ? ' (AI phân tích tối đa 400 dòng mới nhất)' : ''}.
            </p>
          )}
          {matchedLogs.length === 0 && (
            <p className="mt-1.5 text-xs font-medium text-amber-700">
              Chưa có dòng nhật ký nào khớp khoảng thời gian này.
            </p>
          )}
        </div>

        {/* Primary CTA */}
        <button
          type="button"
          onClick={handleGenerate}
          disabled={isGenerating || matchedLogs.length === 0}
          className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#0068FF] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0052CC] disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          {isGenerating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Đang tổng hợp báo cáo...
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              Tạo báo cáo nhanh bằng AI
            </>
          )}
        </button>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Right Output Column */}
      <div className="rounded-xl border border-slate-200 bg-white lg:col-span-8">
        {!markdownResult && !isGenerating ? (
          <div className="p-8 text-center sm:p-14">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#0068FF]">
              <FileText className="h-5 w-5" />
            </div>
            <h3 className="mt-4 text-base font-semibold text-slate-900">
              Báo cáo tổng hợp sẽ hiển thị tại đây
            </h3>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-500">
              Sau khi chọn khoảng thời gian và bấm tạo báo cáo, nội dung sẽ được trình bày theo 3 mục chuẩn và sẵn sàng để sao chép Markdown, tải tệp <span className="font-mono text-slate-700">.md</span>, xuất Word <span className="font-mono text-slate-700">.doc</span> hoặc in PDF.
            </p>
            <div className="mx-auto mt-6 grid max-w-md grid-cols-1 gap-2 border-t border-slate-100 pt-5 text-left text-xs text-slate-600 sm:grid-cols-3">
              <div>
                <span className="font-semibold text-slate-900">1. Đã hoàn thành</span>
                <p className="mt-0.5 text-slate-500">Đầu việc đã xong và người thực hiện</p>
              </div>
              <div>
                <span className="font-semibold text-slate-900">2. Đang thực hiện</span>
                <p className="mt-0.5 text-slate-500">Tiến độ công việc đang chạy</p>
              </div>
              <div>
                <span className="font-semibold text-slate-900">3. Vướng mắc</span>
                <p className="mt-0.5 text-slate-500">Điểm nghẽn và đề xuất xử lý</p>
              </div>
            </div>
          </div>
        ) : isGenerating ? (
          <div className="space-y-4 p-6 sm:p-8">
            <div className="flex items-center gap-2.5 text-sm font-medium text-[#0052CC]">
              <Loader2 className="h-4 w-4 animate-spin" />
              Đang phân tích {matchedLogs.length} dòng nhật ký Zalo bằng Gemini AI...
            </div>
            <div className="space-y-3 pt-2">
              <div className="h-6 w-2/3 animate-pulse rounded bg-slate-100" />
              <div className="h-4 w-full animate-pulse rounded bg-slate-100" />
              <div className="h-4 w-11/12 animate-pulse rounded bg-slate-100" />
              <div className="mt-4 h-5 w-1/3 animate-pulse rounded bg-slate-100" />
              <div className="h-4 w-5/6 animate-pulse rounded bg-slate-100" />
              <div className="h-4 w-4/5 animate-pulse rounded bg-slate-100" />
            </div>
          </div>
        ) : (
          <div>
            {/* Output Action Bar */}
            <div className="flex flex-col justify-between gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:px-6">
              <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setViewMode('preview')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      viewMode === 'preview'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Xem trước
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('edit')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      viewMode === 'edit'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Chỉnh sửa MD
                  </button>
                </div>

                {generatedMeta && (
                  <span className="text-xs text-slate-500 tabular-nums">
                    {generatedMeta.period} · {generatedMeta.count} dòng log
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyMarkdown}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Đã sao chép' : 'Copy Markdown'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadMarkdownFile(markdownResult, exportFileBase);
                    onNotify('success', 'Đã tải xuống file Markdown (.md).');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  Tải .md
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadWordDocFile(markdownResult, `Báo cáo Zalo (${periodDisplay})`, exportFileBase);
                    onNotify('success', 'Đã tải xuống file Word (.doc).');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <FileText className="h-3.5 w-3.5" />
                  Tải .doc
                </button>
                <button
                  type="button"
                  onClick={() => onPrintReport(`Báo cáo công việc Zalo (${periodDisplay})`, markdownResult)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <Printer className="h-3.5 w-3.5" />
                  In PDF
                </button>
                <button
                  type="button"
                  onClick={() => void onSendToZalo(markdownResult)}
                  disabled={isSendingZalo}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0068FF] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-[#0052CC] disabled:cursor-not-allowed disabled:bg-slate-300 whitespace-nowrap shrink-0"
                >
                  {isSendingZalo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  Gửi Zalo
                </button>
              </div>
            </div>

            {/* Output Content */}
            <div className="p-5 sm:p-7">
              {viewMode === 'preview' ? (
                <MarkdownRenderer content={markdownResult} />
              ) : (
                <textarea
                  value={markdownResult}
                  onChange={(e) => setMarkdownResult(e.target.value)}
                  rows={20}
                  aria-label="Chỉnh sửa nội dung Markdown báo cáo"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50/50 p-4 font-mono text-xs leading-relaxed text-slate-800 focus:border-[#0068FF] focus:bg-white focus:ring-2 focus:ring-[#0068FF]/15 focus:outline-none"
                />
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
