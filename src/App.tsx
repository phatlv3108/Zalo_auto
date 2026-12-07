import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  ClipboardList,
  FileSpreadsheet,
  Info,
  MessageSquareText,
  RefreshCw,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  AutoReportEntry,
  ConnectionMeta,
  RawLogEntry,
  SheetsFetchResult,
  TabId,
  ToastMessage,
} from './types';
import { formatSyncTime } from './utils/exportUtils';
import { RawLogsView } from './components/RawLogsView';
import { AutoReportsView } from './components/AutoReportsView';
import { AiPresetFilter, AiSummaryView } from './components/AiSummaryView';
import { ZaloBotView } from './components/ZaloBotView';
import { SettingsView } from './components/SettingsView';
import { MarkdownRenderer } from './components/MarkdownRenderer';

const STORAGE_URL_KEY = 'zalowork_apps_script_url';
const STORAGE_ZALO_CHAT_ID_KEY = 'zalowork_zalo_chat_id';

const NAV_ITEMS: Array<{
  id: TabId;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  subtitle: string;
}> = [
  {
    id: 'logs',
    label: 'Nhật ký Zalo',
    shortLabel: 'Nhật ký',
    icon: MessageSquareText,
    subtitle: 'Tra cứu và lọc lịch sử tin nhắn công việc từ tab Raw_Logs',
  },
  {
    id: 'reports',
    label: 'Báo cáo tự động',
    shortLabel: 'Báo cáo',
    icon: ClipboardList,
    subtitle: 'Danh sách báo cáo Ngày và Tuần đồng bộ từ tab Reports',
  },
  {
    id: 'ai',
    label: 'Tổng hợp nhanh AI',
    shortLabel: 'AI Tạo',
    icon: Sparkles,
    subtitle: 'Tổng hợp công việc từ Raw_Logs theo cấu trúc chuẩn bằng Gemini AI',
  },
  {
    id: 'zalo',
    label: 'Kết nối Zalo Bot',
    shortLabel: 'Zalo Bot',
    icon: Bot,
    subtitle: 'Quản lý Zalo Bot, đăng ký Webhook nhận tin và gửi báo cáo trực tiếp sang Zalo',
  },
  {
    id: 'settings',
    label: 'Cài đặt',
    shortLabel: 'Cài đặt',
    icon: Settings,
    subtitle: 'Cấu hình Google Apps Script Web App URL và kiểm tra kết nối',
  },
];

export default function App() {
  const [savedUrl, setSavedUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_URL_KEY) || '';
    } catch {
      return '';
    }
  });

  const [defaultChatId, setDefaultChatId] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_ZALO_CHAT_ID_KEY) || '';
    } catch {
      return '';
    }
  });

  const [activeTab, setActiveTab] = useState<TabId>(() => {
    try {
      return localStorage.getItem(STORAGE_URL_KEY) ? 'logs' : 'settings';
    } catch {
      return 'settings';
    }
  });

  const [rawLogs, setRawLogs] = useState<RawLogEntry[]>([]);
  const [reports, setReports] = useState<AutoReportEntry[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isSendingZalo, setIsSendingZalo] = useState<boolean>(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [connectionMeta, setConnectionMeta] = useState<ConnectionMeta>({
    status: 'idle',
    lastSyncAt: null,
    rawLogsCount: 0,
    reportsCount: 0,
    lastError: null,
  });

  const [aiPreset, setAiPreset] = useState<AiPresetFilter | null>(null);
  const [printPayload, setPrintPayload] = useState<{ title: string; markdown: string } | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const addToast = useCallback((type: ToastMessage['type'], text: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-2), { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const syncFromSheets = useCallback(
    async (targetUrl: string, silent = false) => {
      const cleaned = targetUrl.trim();
      if (!cleaned) return;

      setIsLoading(true);
      setFetchError(null);

      try {
        const res = await fetch('/api/sheets/proxy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: cleaned }),
        });

        const data = (await res.json()) as SheetsFetchResult;
        if (!res.ok || !data.ok) {
          throw new Error(data.error || 'Không thể đồng bộ dữ liệu từ Google Sheets.');
        }

        setRawLogs(data.rawLogs);
        setReports(data.reports);
        setConnectionMeta({
          status: 'connected',
          lastSyncAt: data.syncedAt,
          rawLogsCount: data.rawLogs.length,
          reportsCount: data.reports.length,
          detectedFormat: data.detectedFormat,
          lastError: null,
        });

        if (!silent) {
          addToast(
            'success',
            `Đã đồng bộ ${data.rawLogs.length} nhật ký và ${data.reports.length} báo cáo.`
          );
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Lỗi kết nối tới Google Apps Script.';
        setFetchError(message);
        setConnectionMeta((prev) => ({
          ...prev,
          status: 'error',
          lastError: message,
        }));
        if (!silent) {
          addToast('error', message);
        }
      } finally {
        setIsLoading(false);
      }
    },
    [addToast]
  );

  useEffect(() => {
    if (savedUrl) {
      syncFromSheets(savedUrl, true);
    }
  }, [savedUrl, syncFromSheets]);

  const handleSaveUrl = (url: string, testedData?: SheetsFetchResult) => {
    try {
      localStorage.setItem(STORAGE_URL_KEY, url);
    } catch {
      addToast('error', 'Không thể lưu vào bộ nhớ trình duyệt (localStorage).');
      return;
    }

    setSavedUrl(url);
    addToast('success', 'Đã lưu Google Apps Script URL vào trình duyệt.');

    if (testedData && testedData.ok) {
      setRawLogs(testedData.rawLogs);
      setReports(testedData.reports);
      setFetchError(null);
      setConnectionMeta({
        status: 'connected',
        lastSyncAt: testedData.syncedAt,
        rawLogsCount: testedData.rawLogs.length,
        reportsCount: testedData.reports.length,
        detectedFormat: testedData.detectedFormat,
        lastError: null,
      });
    }
  };

  const handleSaveDefaultChatId = (chatId: string) => {
    try {
      if (chatId) {
        localStorage.setItem(STORAGE_ZALO_CHAT_ID_KEY, chatId);
      } else {
        localStorage.removeItem(STORAGE_ZALO_CHAT_ID_KEY);
      }
    } catch {
      // Ignore storage error
    }
    setDefaultChatId(chatId);
  };

  const handleClearUrl = () => {
    try {
      localStorage.removeItem(STORAGE_URL_KEY);
    } catch {
      // Ignore storage error
    }
    setSavedUrl('');
    setRawLogs([]);
    setReports([]);
    setFetchError(null);
    setConnectionMeta({
      status: 'idle',
      lastSyncAt: null,
      rawLogsCount: 0,
      reportsCount: 0,
      lastError: null,
    });
    addToast('info', 'Đã xóa đường dẫn kết nối khỏi trình duyệt.');
  };

  const handleSummarizeRange = (startDate: string, endDate: string, sender: string) => {
    setAiPreset({ startDate, endDate, sender, nonce: Date.now() });
    setActiveTab('ai');
  };

  const handlePrintReport = (title: string, markdown: string) => {
    setPrintPayload({ title, markdown });
    setTimeout(() => {
      window.print();
    }, 100);
  };

  const handleSendReportToZalo = async (markdown: string) => {
    const targetChatId = defaultChatId.trim();
    if (!targetChatId) {
      addToast('info', 'Vui lòng nhập và lưu Zalo Chat ID mặc định trong mục Kết nối Zalo Bot trước khi gửi.');
      setActiveTab('zalo');
      return;
    }

    setIsSendingZalo(true);
    try {
      const res = await fetch('/api/zalo/send-message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chatId: targetChatId, text: markdown }),
      });
      const data = (await res.json()) as { ok: boolean; sentChunks?: number; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Không thể gửi báo cáo qua Zalo Bot.');
      }
      addToast(
        'success',
        `Đã gửi báo cáo tới Zalo (Chat ID: ${targetChatId}${data.sentChunks && data.sentChunks > 1 ? ` · ${data.sentChunks} phần` : ''}).`
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Lỗi gửi báo cáo sang Zalo Bot.';
      addToast('error', message);
    } finally {
      setIsSendingZalo(false);
    }
  };

  const currentNav = NAV_ITEMS.find((item) => item.id === activeTab) ?? NAV_ITEMS[0];

  return (
    <>
      <div className="no-print flex min-h-screen bg-slate-50 text-slate-900">
        {/* Desktop Fixed Sidebar */}
        <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
          {/* Brand Wordmark */}
          <div className="flex h-16 items-center gap-2.5 border-b border-slate-200 px-5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0068FF] text-white shrink-0">
              <FileSpreadsheet className="h-4 w-4" />
            </div>
            <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
              ZaloWork Report
            </span>
          </div>

          {/* Primary Navigation */}
          <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Điều hướng chính">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#EFF6FF] font-semibold text-[#0052CC]'
                      : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#0068FF]' : 'text-slate-400'}`} />
                  <span className="truncate">{item.label}</span>
                  {item.id === 'logs' && rawLogs.length > 0 && (
                    <span className="ml-auto font-mono text-xs text-slate-400 tabular-nums">
                      {rawLogs.length}
                    </span>
                  )}
                  {item.id === 'reports' && reports.length > 0 && (
                    <span className="ml-auto font-mono text-xs text-slate-400 tabular-nums">
                      {reports.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Subtle Connection Footer Info */}
          <div className="border-t border-slate-200 px-5 py-4 text-xs">
            <div className="flex items-center gap-1.5 font-medium text-slate-700">
              {connectionMeta.status === 'connected' ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span>Đã kết nối Sheet</span>
                </>
              ) : connectionMeta.status === 'error' ? (
                <>
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-600" />
                  <span className="text-red-700">Lỗi kết nối Sheet</span>
                </>
              ) : (
                <>
                  <Settings className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span className="text-slate-500">Chưa cấu hình URL</span>
                </>
              )}
            </div>
            <p className="mt-1 truncate text-slate-500 tabular-nums">
              {connectionMeta.lastSyncAt
                ? `Đồng bộ: ${formatSyncTime(connectionMeta.lastSyncAt)}`
                : 'Vào Cài đặt để dán URL'}
            </p>
          </div>
        </aside>

        {/* Main Workspace Area */}
        <div className="flex min-w-0 flex-1 flex-col pb-20 lg:pb-0">
          {/* Top Header Bar */}
          <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs sm:h-16 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#0068FF] text-white shrink-0 lg:hidden">
                <FileSpreadsheet className="h-3.5 w-3.5" />
              </div>
              <div className="flex min-w-0 items-center gap-2 text-sm">
                <span className="hidden font-medium text-slate-400 lg:inline whitespace-nowrap shrink-0">
                  ZaloWork
                </span>
                <span className="hidden text-slate-300 lg:inline" aria-hidden="true">/</span>
                <h1 className="truncate text-sm font-semibold text-slate-900 sm:text-base">
                  {currentNav.label}
                </h1>
              </div>
            </div>

            {savedUrl ? (
              <button
                type="button"
                onClick={() => syncFromSheets(savedUrl, false)}
                disabled={isLoading}
                className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`h-3.5 w-3.5 text-[#0068FF] ${isLoading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">{isLoading ? 'Đang đồng bộ...' : 'Đồng bộ Sheet'}</span>
                <span className="sm:hidden">{isLoading ? 'Đang tải' : 'Đồng bộ'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0068FF] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#0052CC] whitespace-nowrap shrink-0"
              >
                <Settings className="h-3.5 w-3.5" />
                Kết nối ngay
              </button>
            )}
          </header>

          {/* Main Content Container */}
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6 sm:py-7 lg:px-8">
            <div className="mb-5">
              <p className="text-sm text-slate-500">{currentNav.subtitle}</p>
            </div>

            {activeTab === 'logs' && (
              <RawLogsView
                logs={rawLogs}
                isLoading={isLoading}
                error={fetchError}
                hasUrl={Boolean(savedUrl)}
                onRefresh={() => syncFromSheets(savedUrl, false)}
                onOpenSettings={() => setActiveTab('settings')}
                onSummarizeRange={handleSummarizeRange}
              />
            )}

            {activeTab === 'reports' && (
              <AutoReportsView
                reports={reports}
                isLoading={isLoading}
                error={fetchError}
                hasUrl={Boolean(savedUrl)}
                onRefresh={() => syncFromSheets(savedUrl, false)}
                onOpenSettings={() => setActiveTab('settings')}
                onPrintReport={handlePrintReport}
                onSendToZalo={handleSendReportToZalo}
                isSendingZalo={isSendingZalo}
                onNotify={addToast}
              />
            )}

            {activeTab === 'ai' && (
              <AiSummaryView
                logs={rawLogs}
                hasUrl={Boolean(savedUrl)}
                presetFilter={aiPreset}
                onOpenSettings={() => setActiveTab('settings')}
                onPrintReport={handlePrintReport}
                onSendToZalo={handleSendReportToZalo}
                isSendingZalo={isSendingZalo}
                onNotify={addToast}
              />
            )}

            {activeTab === 'zalo' && (
              <ZaloBotView
                savedAppsScriptUrl={savedUrl}
                defaultChatId={defaultChatId}
                onSaveDefaultChatId={handleSaveDefaultChatId}
                onOpenSettings={() => setActiveTab('settings')}
                onNotify={addToast}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                savedUrl={savedUrl}
                connectionMeta={connectionMeta}
                onSaveUrl={handleSaveUrl}
                onClearUrl={handleClearUrl}
                onNotify={addToast}
              />
            )}
          </main>
        </div>

        {/* Mobile Bottom Navigation Bar */}
        <nav
          aria-label="Điều hướng di động"
          className="fixed right-0 bottom-0 left-0 z-30 grid h-16 grid-cols-5 border-t border-slate-200 bg-white lg:hidden"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium transition-colors ${
                  isActive ? 'text-[#0068FF]' : 'text-slate-500'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="truncate">{item.shortLabel}</span>
              </button>
            );
          })}
        </nav>

        {/* Toast Notifications */}
        {toasts.length > 0 && (
          <div
            aria-live="polite"
            className="fixed right-4 bottom-20 z-50 flex max-w-sm flex-col gap-2 lg:bottom-5"
          >
            {toasts.map((toast) => (
              <div
                key={toast.id}
                className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs font-medium shadow-md ${
                  toast.type === 'success'
                    ? 'border-emerald-200 bg-white text-emerald-900'
                    : toast.type === 'error'
                      ? 'border-red-200 bg-white text-red-900'
                      : 'border-slate-200 bg-white text-slate-800'
                }`}
              >
                {toast.type === 'success' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                ) : toast.type === 'error' ? (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                ) : (
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0068FF]" />
                )}
                <span className="flex-1 leading-relaxed">{toast.text}</span>
                <button
                  type="button"
                  onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
                  aria-label="Đóng thông báo"
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Print-Only A4 Report Surface for Crisp PDF Export */}
      {printPayload && (
        <div className="print-only hidden bg-white text-slate-900">
          <article className="print-article">
            <div className="mb-4 border-b border-slate-300 pb-3">
              <div className="text-xs text-slate-500">ZaloWork Report</div>
              <div className="mt-0.5 text-sm font-medium text-slate-700">{printPayload.title}</div>
            </div>
            <MarkdownRenderer content={printPayload.markdown} />
          </article>
        </div>
      )}
    </>
  );
}
