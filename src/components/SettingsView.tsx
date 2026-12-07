import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Link2,
  Loader2,
  Save,
  Trash2,
  Wifi,
} from 'lucide-react';
import type { ConnectionMeta, SheetsFetchResult } from '../types';
import { APPS_SCRIPT_TEMPLATE } from '../utils/appsScriptTemplate';
import { copyTextToClipboard, formatSyncTime } from '../utils/exportUtils';

interface SettingsViewProps {
  savedUrl: string;
  connectionMeta: ConnectionMeta;
  onSaveUrl: (url: string, testedData?: SheetsFetchResult) => void;
  onClearUrl: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  savedUrl,
  connectionMeta,
  onSaveUrl,
  onClearUrl,
  onNotify,
}) => {
  const [urlInput, setUrlInput] = useState(savedUrl);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<SheetsFetchResult | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [showTemplate, setShowTemplate] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    setUrlInput(savedUrl);
  }, [savedUrl]);

  const validateLocally = (value: string): string | null => {
    const trimmed = value.trim();
    if (!trimmed) {
      return 'Vui lòng nhập Google Apps Script Web App URL.';
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:') {
        return 'URL phải bắt đầu bằng https://';
      }
      if (parsed.hostname !== 'script.google.com' && parsed.hostname !== 'script.googleusercontent.com') {
        return 'URL phải thuộc tên miền chính thức script.google.com (ví dụ: https://script.google.com/macros/s/.../exec).';
      }
      return null;
    } catch {
      return 'Đường dẫn URL không hợp lệ.';
    }
  };

  const handleTestConnection = async () => {
    const localErr = validateLocally(urlInput);
    if (localErr) {
      setValidationError(localErr);
      setTestResult(null);
      return;
    }

    setValidationError(null);
    setIsTesting(true);
    setTestResult(null);

    try {
      const response = await fetch('/api/sheets/proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: urlInput.trim() }),
      });
      const data = (await response.json()) as SheetsFetchResult;
      setTestResult(data);

      if (data.ok) {
        onNotify(
          'success',
          `Kết nối thành công: ${data.rawLogs.length} dòng Raw_Logs và ${data.reports.length} báo cáo.`
        );
      } else {
        onNotify('error', data.error || 'Kiểm tra kết nối thất bại.');
      }
    } catch {
      const errResult: SheetsFetchResult = {
        ok: false,
        rawLogs: [],
        reports: [],
        detectedFormat: '',
        syncedAt: new Date().toISOString(),
        error: 'Không thể gửi yêu cầu kiểm tra kết nối tới máy chủ.',
      };
      setTestResult(errResult);
      onNotify('error', errResult.error!);
    } finally {
      setIsTesting(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const localErr = validateLocally(urlInput);
    if (localErr) {
      setValidationError(localErr);
      return;
    }
    setValidationError(null);
    const trimmed = urlInput.trim();
    const reusableData = testResult?.ok ? testResult : undefined;
    onSaveUrl(trimmed, reusableData);
  };

  const handleCopyTemplate = async () => {
    const ok = await copyTextToClipboard(APPS_SCRIPT_TEMPLATE);
    if (ok) {
      setCopiedCode(true);
      onNotify('success', 'Đã sao chép mã nguồn Google Apps Script.');
      setTimeout(() => setCopiedCode(false), 2000);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Main Connection Configuration */}
      <form onSubmit={handleSave} className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Kết nối Google Sheets qua Apps Script
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Đường dẫn Web App URL được lưu an toàn ngay trên trình duyệt (<span className="font-mono text-slate-700">localStorage</span>) của bạn.
            </p>
          </div>
          {savedUrl && (
            <button
              type="button"
              onClick={() => {
                onClearUrl();
                setUrlInput('');
                setTestResult(null);
                setValidationError(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Xóa URL
            </button>
          )}
        </div>

        <div className="mt-5">
          <label htmlFor="apps-script-url" className="block text-sm font-medium text-slate-800">
            Google Apps Script Web App URL
          </label>
          <div className="relative mt-2">
            <Link2 className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="apps-script-url"
              type="url"
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value);
                if (validationError) setValidationError(null);
              }}
              placeholder="https://script.google.com/macros/s/AKfycb.../exec"
              className="h-11 w-full rounded-lg border border-slate-200 bg-white pr-4 pl-10 font-mono text-xs text-slate-900 placeholder:font-sans placeholder:text-sm placeholder:text-slate-400 focus:border-[#0068FF] focus:ring-2 focus:ring-[#0068FF]/15 focus:outline-none sm:text-sm"
            />
          </div>
          {validationError && (
            <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-red-600">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              {validationError}
            </p>
          )}
          <p className="mt-2 text-xs text-slate-500">
            Hỗ trợ tự động nhận diện cả endpoint gộp (<span className="font-mono">raw_logs</span> + <span className="font-mono">reports</span>) lẫn endpoint tách sheet (<span className="font-mono">?sheet=Raw_Logs</span> và <span className="font-mono">?sheet=Reports</span>).
          </p>
        </div>

        {/* Action Buttons */}
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="submit"
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0068FF] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0052CC] whitespace-nowrap shrink-0"
          >
            <Save className="h-4 w-4" />
            Lưu cấu hình
          </button>

          <button
            type="button"
            onClick={handleTestConnection}
            disabled={isTesting}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {isTesting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-[#0068FF]" />
                Đang kiểm tra...
              </>
            ) : (
              <>
                <Wifi className="h-4 w-4 text-[#0068FF]" />
                Test Connection
              </>
            )}
          </button>
        </div>

        {/* Live Test Connection Result */}
        {testResult && (
          <div
            className={`mt-5 rounded-lg border p-4 text-sm ${
              testResult.ok
                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                : 'border-red-200 bg-red-50/70 text-red-900'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {testResult.ok ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              )}
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {testResult.ok ? 'Kết nối thành công tới Google Sheets' : 'Kiểm tra kết nối thất bại'}
                </p>
                {testResult.ok ? (
                  <div className="mt-1.5 space-y-1 text-xs text-emerald-800">
                    <p className="tabular-nums">
                      Đã đọc <strong className="font-mono">{testResult.rawLogs.length}</strong> bản ghi từ{' '}
                      <span className="font-mono">Raw_Logs</span> ·{' '}
                      <strong className="font-mono">{testResult.reports.length}</strong> báo cáo từ{' '}
                      <span className="font-mono">Reports</span>.
                    </p>
                    {testResult.detectedFormat && (
                      <p>Định dạng nhận diện: {testResult.detectedFormat}</p>
                    )}
                    {testResult.warnings && testResult.warnings.length > 0 && (
                      <ul className="mt-2 list-disc space-y-1 pl-4 text-amber-800">
                        {testResult.warnings.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-red-700">{testResult.error}</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Current Saved Sync Summary */}
        {savedUrl && (
          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 pt-4 text-xs text-slate-500">
            <span>
              Trạng thái:{' '}
              <strong
                className={
                  connectionMeta.status === 'connected'
                    ? 'font-semibold text-emerald-700'
                    : connectionMeta.status === 'error'
                      ? 'font-semibold text-red-600'
                      : 'font-medium text-slate-700'
                }
              >
                {connectionMeta.status === 'connected'
                  ? 'Đã đồng bộ'
                  : connectionMeta.status === 'error'
                    ? 'Lỗi kết nối'
                    : 'Đã lưu URL'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Raw_Logs: {connectionMeta.rawLogsCount} · Reports: {connectionMeta.reportsCount}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">Cập nhật: {formatSyncTime(connectionMeta.lastSyncAt)}</span>
          </div>
        )}
      </form>

      {/* Built-in Google Apps Script Template */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <button
          type="button"
          onClick={() => setShowTemplate((prev) => !prev)}
          className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-slate-50/70 sm:px-6"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#0068FF] shrink-0">
              <Code2 className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Mã mẫu Google Apps Script (Code.gs) &amp; Hướng dẫn triển khai
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Dùng ngay nếu bạn chưa có Web App URL hoặc muốn chuẩn hóa kết nối cho 2 tab Raw_Logs và Reports.
              </p>
            </div>
          </div>
          {showTemplate ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
          )}
        </button>

        {showTemplate && (
          <div className="border-t border-slate-200 px-5 py-5 sm:px-6">
            <ol className="list-decimal space-y-1.5 pl-5 text-xs leading-relaxed text-slate-600">
              <li>
                Mở Google Sheet chứa 2 tab <span className="font-mono font-medium text-slate-800">Raw_Logs</span> (cột gợi ý: <span className="font-mono">Timestamp, Sender, Group, Message</span>) và <span className="font-mono font-medium text-slate-800">Reports</span> (cột gợi ý: <span className="font-mono">Date, Type, Title, Content</span>).
              </li>
              <li>
                Chọn <strong className="font-semibold text-slate-800">Tiện ích mở rộng &rarr; Apps Script</strong>, dán đoạn mã bên dưới vào <span className="font-mono">Code.gs</span> và lưu lại.
              </li>
              <li>
                Bấm <strong className="font-semibold text-slate-800">Triển khai (Deploy) &rarr; Tùy chọn triển khai mới &rarr; Ứng dụng web</strong>.
              </li>
              <li>
                Đặt <em>Thực thi dưới dạng:</em> <strong className="text-slate-800">Tôi</strong> và <em>Ai có quyền truy cập:</em> <strong className="text-slate-800">Bất kỳ ai (Anyone)</strong>, sau đó dán URL nhận được vào ô phía trên.
              </li>
            </ol>

            <div className="mt-4 overflow-hidden rounded-lg border border-slate-200 bg-slate-900">
              <div className="flex items-center justify-between border-b border-slate-800 px-3.5 py-2">
                <span className="font-mono text-xs text-slate-400">Code.gs</span>
                <button
                  type="button"
                  onClick={handleCopyTemplate}
                  className="inline-flex items-center gap-1.5 rounded bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700 whitespace-nowrap shrink-0"
                >
                  {copiedCode ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedCode ? 'Đã sao chép' : 'Sao chép mã'}
                </button>
              </div>
              <pre className="max-h-80 overflow-auto p-4 font-mono text-xs leading-relaxed text-slate-200">
                <code>{APPS_SCRIPT_TEMPLATE}</code>
              </pre>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
