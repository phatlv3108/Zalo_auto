import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  RefreshCw,
  Save,
  Send,
  Settings,
  Trash2,
  Webhook,
} from 'lucide-react';
import type {
  ZaloBotProfile,
  ZaloBotStatusResponse,
  ZaloWebhookEventRecord,
  ZaloWebhookInfo,
} from '../types';
import { copyTextToClipboard, formatSyncTime } from '../utils/exportUtils';

interface ZaloBotViewProps {
  savedAppsScriptUrl: string;
  defaultChatId: string;
  onSaveDefaultChatId: (chatId: string) => void;
  onOpenSettings: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const ZaloBotView: React.FC<ZaloBotViewProps> = ({
  savedAppsScriptUrl,
  defaultChatId,
  onSaveDefaultChatId,
  onOpenSettings,
  onNotify,
}) => {
  const [status, setStatus] = useState<ZaloBotStatusResponse | null>(null);
  const [isLoadingStatus, setIsLoadingStatus] = useState(true);
  const [botProfile, setBotProfile] = useState<ZaloBotProfile | null>(null);
  const [webhookInfo, setWebhookInfo] = useState<ZaloWebhookInfo | null>(null);
  const [events, setEvents] = useState<ZaloWebhookEventRecord[]>([]);

  const [isCheckingBot, setIsCheckingBot] = useState(false);
  const [isSettingWebhook, setIsSettingWebhook] = useState(false);
  const [isCheckingWebhook, setIsCheckingWebhook] = useState(false);
  const [isDeletingWebhook, setIsDeletingWebhook] = useState(false);
  const [isSendingTest, setIsSendingTest] = useState(false);

  const [webhookTargetMode, setWebhookTargetMode] = useState<'apps_script' | 'app_server'>(
    savedAppsScriptUrl ? 'apps_script' : 'app_server'
  );
  const [chatIdInput, setChatIdInput] = useState(defaultChatId);
  const [testMessage, setTestMessage] = useState(
    'Xin chào! Đây là tin nhắn kiểm tra kết nối từ ứng dụng ZaloWork Report.'
  );
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setChatIdInput(defaultChatId);
  }, [defaultChatId]);

  const loadStatusAndEvents = useCallback(async () => {
    setIsLoadingStatus(true);
    try {
      const [statusRes, eventsRes] = await Promise.all([
        fetch('/api/zalo/status'),
        fetch('/api/zalo/recent-events'),
      ]);
      const statusData = (await statusRes.json()) as ZaloBotStatusResponse;
      if (statusRes.ok && statusData.ok) {
        setStatus(statusData);
      }
      const eventsData = (await eventsRes.json()) as { ok: boolean; events?: ZaloWebhookEventRecord[] };
      if (eventsRes.ok && eventsData.ok && Array.isArray(eventsData.events)) {
        setEvents(eventsData.events);
      }
    } catch {
      // Keep graceful UI state
    } finally {
      setIsLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    void loadStatusAndEvents();
  }, [loadStatusAndEvents]);

  const handleCheckBot = async () => {
    setIsCheckingBot(true);
    setActionError(null);
    try {
      const res = await fetch('/api/zalo/get-me', { method: 'POST' });
      const data = (await res.json()) as { ok: boolean; bot?: ZaloBotProfile; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Không thể kiểm tra Zalo Bot.');
      }
      setBotProfile(data.bot ?? {});
      onNotify('success', `Đã kết nối Zalo Bot: ${data.bot?.name || data.bot?.account_name || 'Thành công'}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi kiểm tra Zalo Bot.';
      setActionError(msg);
      onNotify('error', msg);
    } finally {
      setIsCheckingBot(false);
    }
  };

  const handleCheckWebhook = async () => {
    setIsCheckingWebhook(true);
    setActionError(null);
    try {
      const res = await fetch('/api/zalo/webhook-info', { method: 'POST' });
      const data = (await res.json()) as { ok: boolean; webhook?: ZaloWebhookInfo; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Không thể lấy thông tin Webhook.');
      }
      setWebhookInfo(data.webhook ?? {});
      onNotify('info', data.webhook?.url ? 'Đã đọc thông tin Webhook hiện tại.' : 'Bot hiện chưa đăng ký Webhook.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi kiểm tra Webhook.';
      setActionError(msg);
      onNotify('error', msg);
    } finally {
      setIsCheckingWebhook(false);
    }
  };

  const selectedWebhookUrl =
    webhookTargetMode === 'apps_script' ? savedAppsScriptUrl : status?.appWebhookUrl || '';

  const handleRegisterWebhook = async () => {
    if (!selectedWebhookUrl) {
      const msg =
        webhookTargetMode === 'apps_script'
          ? 'Bạn chưa lưu Google Apps Script URL trong mục Cài đặt.'
          : 'Chưa xác định được URL máy chủ Web App.';
      setActionError(msg);
      onNotify('error', msg);
      return;
    }

    setIsSettingWebhook(true);
    setActionError(null);
    try {
      const res = await fetch('/api/zalo/set-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: selectedWebhookUrl }),
      });
      const data = (await res.json()) as { ok: boolean; url?: string; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Không thể đăng ký Webhook với Zalo Bot.');
      }
      setWebhookInfo({ url: data.url || selectedWebhookUrl, updated_at: new Date().toISOString() });
      onNotify('success', 'Đăng ký Webhook Zalo Bot thành công.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi đăng ký Webhook.';
      setActionError(msg);
      onNotify('error', msg);
    } finally {
      setIsSettingWebhook(false);
    }
  };

  const handleDeleteWebhook = async () => {
    setIsDeletingWebhook(true);
    setActionError(null);
    try {
      const res = await fetch('/api/zalo/delete-webhook', { method: 'POST' });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Không thể hủy Webhook.');
      }
      setWebhookInfo({ url: '' });
      onNotify('info', 'Đã hủy đăng ký Webhook trên Zalo Bot.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi hủy Webhook.';
      setActionError(msg);
      onNotify('error', msg);
    } finally {
      setIsDeletingWebhook(false);
    }
  };

  const handleSendTestMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedChatId = chatIdInput.trim();
    if (!cleanedChatId) {
      onNotify('error', 'Vui lòng nhập Chat ID người nhận trên Zalo.');
      return;
    }
    if (!testMessage.trim()) {
      onNotify('error', 'Vui lòng nhập nội dung tin nhắn.');
      return;
    }

    setIsSendingTest(true);
    setActionError(null);
    try {
      const res = await fetch('/api/zalo/send-message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chatId: cleanedChatId, text: testMessage.trim() }),
      });
      const data = (await res.json()) as { ok: boolean; sentChunks?: number; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Không thể gửi tin nhắn qua Zalo Bot.');
      }
      onSaveDefaultChatId(cleanedChatId);
      onNotify('success', 'Đã gửi tin nhắn thành công tới Zalo và lưu Chat ID mặc định.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi gửi tin nhắn Zalo.';
      setActionError(msg);
      onNotify('error', msg);
    } finally {
      setIsSendingTest(false);
    }
  };

  const handleCopyWebhookUrl = async () => {
    if (!status?.appWebhookUrl) return;
    const ok = await copyTextToClipboard(status.appWebhookUrl);
    if (ok) {
      setCopiedWebhook(true);
      onNotify('success', 'Đã sao chép đường dẫn Webhook của Web App.');
      setTimeout(() => setCopiedWebhook(false), 2000);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Section 1: Server Secret Status & Bot Verification */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-100 pb-4 sm:flex-row sm:items-start">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Trạng thái kết nối Zalo Bot</h2>
            <p className="mt-1 text-sm text-slate-500">
              Mã <span className="font-mono text-slate-700">ZALO_BOT_TOKEN</span> được bảo vệ hoàn toàn trên máy chủ qua mục <strong className="font-medium text-slate-700">Settings &gt; Secrets</strong>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={loadStatusAndEvents}
              disabled={isLoadingStatus}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoadingStatus ? 'animate-spin' : ''}`} />
              Kiểm tra cấu hình
            </button>
            <button
              type="button"
              onClick={handleCheckBot}
              disabled={isCheckingBot || !status?.configured}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0068FF] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#0052CC] disabled:cursor-not-allowed disabled:bg-slate-300 whitespace-nowrap shrink-0"
            >
              {isCheckingBot ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Bot className="h-3.5 w-3.5" />
              )}
              Xác thực Bot (getMe)
            </button>
          </div>
        </div>

        {/* Secrets Checklist */}
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <KeyRound className="h-3.5 w-3.5 text-slate-400" />
              ZALO_BOT_TOKEN
            </div>
            <p className="mt-1.5 flex items-center gap-1.5 text-xs">
              {status?.configured ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="font-medium text-emerald-700">Đã cấu hình trên máy chủ</span>
                </>
              ) : (
                <>
                  <AlertCircle className="h-3.5 w-3.5 text-amber-600" />
                  <span className="font-medium text-amber-700">Chưa thiết lập trong Secrets</span>
                </>
              )}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <KeyRound className="h-3.5 w-3.5 text-slate-400" />
              ZALO_WEBHOOK_SECRET
            </div>
            <p className="mt-1.5 flex items-center gap-1.5 text-xs">
              {status?.hasWebhookSecret ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="font-medium text-emerald-700">Đang bật xác thực chữ ký</span>
                </>
              ) : (
                <span className="text-slate-500">Tùy chọn (khuyên dùng 8+ ký tự)</span>
              )}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Webhook className="h-3.5 w-3.5 text-slate-400" />
              Máy chủ API Zalo
            </div>
            <p className="mt-1.5 truncate font-mono text-xs text-slate-600">
              {status?.apiBaseUrl || 'https://bot-api.zaloplatforms.com'}
            </p>
          </div>
        </div>

        {/* Setup guide when ZALO_BOT_TOKEN is missing */}
        {status && !status.configured && (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50/70 p-4 text-xs leading-relaxed text-amber-900">
            <p className="font-semibold">Cách kích hoạt Zalo Bot trong 2 bước:</p>
            <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-amber-800">
              <li>
                Mở <strong>Zalo Bot Manager</strong> (Zalo Bot Creator), tạo Bot mới và sao chép <strong>Bot Token</strong> (dạng <span className="font-mono">bot_id:secret_key</span>).
              </li>
              <li>
                Trong AI Studio, mở bảng <strong>Settings &gt; Secrets</strong>, thêm biến <span className="font-mono font-semibold">ZALO_BOT_TOKEN</span> (và tùy chọn <span className="font-mono font-semibold">ZALO_WEBHOOK_SECRET</span>), sau đó bấm <strong>Kiểm tra cấu hình</strong> ở trên.
              </li>
            </ol>
          </div>
        )}

        {/* Bot profile result */}
        {botProfile && (
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-900">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Bot đang hoạt động
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Tên: <strong>{botProfile.name || botProfile.account_name || '—'}</strong>
            </span>
            {botProfile.id && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">ID: {botProfile.id}</span>
              </>
            )}
            {botProfile.username && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono">@{botProfile.username}</span>
              </>
            )}
          </div>
        )}

        {actionError && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50/80 p-3 text-xs text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{actionError}</span>
          </div>
        )}
      </div>

      {/* Section 2: Webhook Registration */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Đăng ký Webhook nhận tin nhắn Zalo</h2>
            <p className="mt-1 text-sm text-slate-500">
              Chọn đích nhận sự kiện khi nhân sự nhắn báo cáo công việc cho Zalo Bot.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCheckWebhook}
            disabled={isCheckingWebhook || !status?.configured}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {isCheckingWebhook ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Webhook className="h-3.5 w-3.5 text-[#0068FF]" />}
            Xem Webhook hiện tại
          </button>
        </div>

        {/* Target selector */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setWebhookTargetMode('apps_script')}
            className={`rounded-lg border p-4 text-left transition-colors ${
              webhookTargetMode === 'apps_script'
                ? 'border-[#0068FF] bg-[#EFF6FF]/60'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <div className="text-sm font-semibold text-slate-900">
              1. Trực tiếp Google Apps Script (Khuyên dùng)
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Zalo gửi tin nhắn thẳng vào hàm <span className="font-mono">doPost(e)</span> của Google Sheets và ghi vào <span className="font-mono">Raw_Logs</span> 24/7.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setWebhookTargetMode('app_server')}
            className={`rounded-lg border p-4 text-left transition-colors ${
              webhookTargetMode === 'app_server'
                ? 'border-[#0068FF] bg-[#EFF6FF]/60'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <div className="text-sm font-semibold text-slate-900">
              2. Endpoint Webhook của Web App
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Nhận sự kiện trực tiếp tại <span className="font-mono">/api/zalo/webhook</span> để lấy nhanh Chat ID và theo dõi tin nhắn tức thì.
            </p>
          </button>
        </div>

        {/* Selected Webhook URL Display */}
        <div className="mt-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-700">
            <span>
              {webhookTargetMode === 'apps_script'
                ? 'Đường dẫn Google Apps Script đã lưu'
                : 'Đường dẫn Webhook Web App'}
            </span>
            {webhookTargetMode === 'apps_script' && !savedAppsScriptUrl && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1 font-semibold text-[#0068FF] hover:underline"
              >
                <Settings className="h-3 w-3" />
                Đi tới Cài đặt để dán URL
              </button>
            )}
          </div>

          <div className="mt-1.5 flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={
                selectedWebhookUrl ||
                (webhookTargetMode === 'apps_script'
                  ? 'Chưa lưu Google Apps Script URL trong mục Cài đặt'
                  : 'Đang tải URL...')
              }
              className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-xs text-slate-700 focus:outline-none"
            />
            {webhookTargetMode === 'app_server' && status?.appWebhookUrl && (
              <button
                type="button"
                onClick={handleCopyWebhookUrl}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                {copiedWebhook ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedWebhook ? 'Đã chép' : 'Sao chép'}
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleRegisterWebhook}
            disabled={isSettingWebhook || !status?.configured || !selectedWebhookUrl}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0068FF] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0052CC] disabled:cursor-not-allowed disabled:bg-slate-300 whitespace-nowrap shrink-0"
          >
            {isSettingWebhook ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Webhook className="h-3.5 w-3.5" />}
            Đăng ký Webhook với Zalo
          </button>

          <button
            type="button"
            onClick={handleDeleteWebhook}
            disabled={isDeletingWebhook || !status?.configured}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {isDeletingWebhook ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
            Hủy Webhook
          </button>
        </div>

        {webhookInfo && (
          <div className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-600">
            <span className="font-medium text-slate-700">Webhook đang đăng ký trên Zalo: </span>
            <span className="font-mono break-all text-slate-800">
              {webhookInfo.url || '(Chưa đăng ký)'}
            </span>
          </div>
        )}
      </div>

      {/* Section 3: Default Chat ID & Test Message Sender */}
      <form onSubmit={handleSendTestMessage} className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="border-b border-slate-100 pb-4">
          <h2 className="text-base font-semibold text-slate-900">
            Chat ID nhận báo cáo &amp; Gửi tin nhắn thử
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Lưu sẵn <span className="font-mono text-slate-700">chat_id</span> của quản lý hoặc nhóm Zalo để gửi nhanh báo cáo AI chỉ với 1 chạm.
          </p>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-12">
          <div className="sm:col-span-5">
            <label htmlFor="zalo-chat-id" className="block text-xs font-medium text-slate-700">
              Zalo Chat ID mặc định
            </label>
            <div className="mt-1.5 flex gap-2">
              <input
                id="zalo-chat-id"
                type="text"
                value={chatIdInput}
                onChange={(e) => setChatIdInput(e.target.value)}
                placeholder="Ví dụ: 246845883529197922"
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-[#0068FF] focus:ring-2 focus:ring-[#0068FF]/15 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  onSaveDefaultChatId(chatIdInput.trim());
                  onNotify('success', 'Đã lưu Chat ID mặc định.');
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Save className="h-3.5 w-3.5" />
                Lưu ID
              </button>
            </div>
          </div>

          <div className="sm:col-span-7">
            <label htmlFor="zalo-test-msg" className="block text-xs font-medium text-slate-700">
              Nội dung tin nhắn kiểm tra
            </label>
            <div className="mt-1.5 flex gap-2">
              <input
                id="zalo-test-msg"
                type="text"
                value={testMessage}
                onChange={(e) => setTestMessage(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#0068FF] focus:ring-2 focus:ring-[#0068FF]/15 focus:outline-none"
              />
              <button
                type="submit"
                disabled={isSendingTest || !status?.configured}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0068FF] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0052CC] disabled:cursor-not-allowed disabled:bg-slate-300 whitespace-nowrap shrink-0"
              >
                {isSendingTest ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                Gửi thử
              </button>
            </div>
          </div>
        </div>
      </form>

      {/* Section 4: Live Webhook Events Inbox */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Sự kiện Webhook nhận gần đây ({events.length})
            </h3>
            <p className="text-xs text-slate-500">
              Khi trỏ Webhook về Web App, nhắn 1 tin tới Zalo Bot để xem ngay Chat ID tại đây.
            </p>
          </div>
          <button
            type="button"
            onClick={loadStatusAndEvents}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Làm mới
          </button>
        </div>

        {events.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Chưa có tin nhắn Webhook nào gửi tới máy chủ trong phiên hiện tại.
          </div>
        ) : (
          <div className="divide-y divide-slate-200/80">
            {events.map((evt) => (
              <div
                key={evt.id}
                className="flex flex-col justify-between gap-3 px-5 py-3.5 sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                    <span className="font-semibold text-slate-900">{evt.senderName}</span>
                    {evt.chatId && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-slate-600 tabular-nums">ID: {evt.chatId}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{formatSyncTime(evt.receivedAt)}</span>
                  </div>
                  <p className="mt-1 break-words text-sm text-slate-700">{evt.text}</p>
                </div>

                {evt.chatId && (
                  <button
                    type="button"
                    onClick={() => {
                      setChatIdInput(evt.chatId);
                      onSaveDefaultChatId(evt.chatId);
                      onNotify('success', `Đã chọn Chat ID ${evt.chatId} làm người nhận báo cáo.`);
                    }}
                    className="inline-flex h-8 items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-[#0052CC] hover:bg-[#EFF6FF] whitespace-nowrap shrink-0"
                  >
                    Dùng Chat ID này
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
