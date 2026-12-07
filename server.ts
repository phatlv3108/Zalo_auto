import 'dotenv/config';
import crypto from 'crypto';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import type {
  AutoReportEntry,
  RawLogEntry,
  ReportPeriodType,
  ZaloWebhookEventRecord,
} from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_APPS_SCRIPT_HOSTS = new Set([
  'script.google.com',
  'script.googleusercontent.com',
]);
const ALLOWED_ZALO_BOT_HOSTS = new Set([
  'bot-api.zaloplatforms.com',
  'bot-api.zapps.me',
]);
const MAX_RESPONSE_BYTES = 5 * 1024 * 1024; // 5 MB
const FETCH_TIMEOUT_MS = 15000;
const MAX_RECENT_ZALO_EVENTS = 100;
const recentZaloEvents: ZaloWebhookEventRecord[] = [];

function createGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('MISSING_GEMINI_API_KEY');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function validateAppsScriptUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('URL không đúng định dạng. Vui lòng dán đường dẫn bắt đầu bằng https://script.google.com/macros/s/...');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Chỉ hỗ trợ kết nối an toàn HTTPS tới Google Apps Script.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('URL không hợp lệ.');
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_APPS_SCRIPT_HOSTS.has(host)) {
    throw new Error('Chỉ cho phép URL thuộc tên miền Google Apps Script (script.google.com).');
  }

  return parsed;
}

async function safeFetchAppsScriptJson(targetUrl: URL): Promise<unknown> {
  let currentUrl = targetUrl;

  for (let hop = 0; hop < 6; hop++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    let response: globalThis.Response;
    try {
      response = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          Accept: 'application/json, text/plain;q=0.9, */*;q=0.8',
        },
      });
    } catch (err) {
      clearTimeout(timeoutId);
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('Quá thời gian kết nối (15 giây) tới Google Apps Script. Vui lòng thử lại.');
      }
      throw new Error('Không thể kết nối tới Google Apps Script. Vui lòng kiểm tra lại URL và kết nối mạng.');
    }
    clearTimeout(timeoutId);

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location) {
        throw new Error('Google Apps Script phản hồi chuyển hướng không hợp lệ.');
      }
      let nextUrl: URL;
      try {
        nextUrl = new URL(location, currentUrl);
      } catch {
        throw new Error('Đường dẫn chuyển hướng từ Google Apps Script không hợp lệ.');
      }

      const nextHost = nextUrl.hostname.toLowerCase();
      if (nextHost === 'accounts.google.com') {
        throw new Error(
          'Google Apps Script đang yêu cầu đăng nhập tài khoản Google. Vui lòng triển khai lại Web App với mục "Ai có quyền truy cập" đặt thành "Bất kỳ ai (Anyone)".'
        );
      }

      if (nextUrl.protocol !== 'https:' || !ALLOWED_APPS_SCRIPT_HOSTS.has(nextHost)) {
        throw new Error('Chuyển hướng nằm ngoài tên miền Google Apps Script được phép.');
      }

      currentUrl = nextUrl;
      continue;
    }

    if (!response.ok) {
      throw new Error(`Google Apps Script trả về mã lỗi HTTP ${response.status}. Vui lòng kiểm tra lại trạng thái triển khai Web App.`);
    }

    const contentLength = response.headers.get('content-length');
    if (contentLength && Number(contentLength) > MAX_RESPONSE_BYTES) {
      throw new Error('Dữ liệu trả về vượt quá giới hạn cho phép (5MB).');
    }

    const rawText = await response.text();
    if (Buffer.byteLength(rawText, 'utf8') > MAX_RESPONSE_BYTES) {
      throw new Error('Dữ liệu trả về vượt quá giới hạn cho phép (5MB).');
    }

    const trimmed = rawText.trim();
    if (!trimmed) {
      return [];
    }

    if (trimmed.startsWith('<!DOCTYPE') || trimmed.startsWith('<html') || trimmed.startsWith('<HTML')) {
      if (trimmed.toLowerCase().includes('accounts.google.com') || trimmed.toLowerCase().includes('sign in')) {
        throw new Error(
          'Google Apps Script đang yêu cầu đăng nhập. Vui lòng chọn quyền truy cập "Bất kỳ ai (Anyone)" khi Deploy Web App.'
        );
      }
      throw new Error(
        'Google Apps Script trả về trang HTML thay vì JSON. Hãy chắc chắn hàm doGet(e) dùng ContentService.createTextOutput(JSON.stringify(...)).setMimeType(ContentService.MimeType.JSON).'
      );
    }

    try {
      return JSON.parse(trimmed);
    } catch {
      throw new Error('Phản hồi từ Google Apps Script không phải định dạng JSON hợp lệ.');
    }
  }

  throw new Error('Quá số lần chuyển hướng khi gọi Google Apps Script.');
}

function normalizeHeaderKey(key: string): string {
  return key
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function toRecordArray(input: unknown): Record<string, unknown>[] {
  if (!input) return [];

  if (Array.isArray(input)) {
    if (input.length === 0) return [];
    // 2D array: [ [header1, header2], [val1, val2], ... ]
    if (Array.isArray(input[0])) {
      const headers = (input[0] as unknown[]).map((h, idx) => {
        const str = String(h ?? '').trim();
        return str || `col_${idx + 1}`;
      });
      const records: Record<string, unknown>[] = [];
      for (let i = 1; i < input.length; i++) {
        const row = input[i];
        if (!Array.isArray(row)) continue;
        const hasAnyValue = row.some((cell) => String(cell ?? '').trim() !== '');
        if (!hasAnyValue) continue;
        const obj: Record<string, unknown> = {};
        headers.forEach((h, idx) => {
          obj[h] = row[idx] ?? '';
        });
        records.push(obj);
      }
      return records;
    }

    // Array of plain objects
    return input.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)));
  }

  if (typeof input === 'object') {
    const obj = input as Record<string, unknown>;
    for (const candidate of ['data', 'rows', 'items', 'values', 'records', 'result']) {
      if (candidate in obj && Array.isArray(obj[candidate])) {
        return toRecordArray(obj[candidate]);
      }
    }
  }

  return [];
}

function pickField(row: Record<string, unknown>, normalizedMap: Map<string, string>, aliases: string[]): string {
  for (const alias of aliases) {
    const origKey = normalizedMap.get(alias);
    if (origKey !== undefined) {
      const val = row[origKey];
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        return String(val).trim();
      }
    }
  }
  return '';
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseFlexibleDate(raw: string): { dateIso: string; timeLabel: string; display: string } {
  const value = raw.trim();
  if (!value) {
    return { dateIso: '', timeLabel: '', display: '' };
  }

  // Pattern: DD/MM/YYYY or DD-MM-YYYY with optional HH:mm(:ss)
  const vnMatch = value.match(
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[\sT,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/
  );
  if (vnMatch) {
    const day = Number(vnMatch[1]);
    const month = Number(vnMatch[2]);
    const year = Number(vnMatch[3]);
    const hh = vnMatch[4] ? Number(vnMatch[4]) : null;
    const mm = vnMatch[5] ? Number(vnMatch[5]) : null;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const dateIso = `${year}-${pad2(month)}-${pad2(day)}`;
      const timeLabel = hh !== null && mm !== null ? `${pad2(hh)}:${pad2(mm)}` : '';
      const display = timeLabel ? `${pad2(day)}/${pad2(month)}/${year} ${timeLabel}` : `${pad2(day)}/${pad2(month)}/${year}`;
      return { dateIso, timeLabel, display };
    }
  }

  // Pattern: YYYY-MM-DD with optional HH:mm(:ss) (no Z or with Z)
  const isoPrefix = value.match(
    /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/
  );
  if (isoPrefix) {
    const year = Number(isoPrefix[1]);
    const month = Number(isoPrefix[2]);
    const day = Number(isoPrefix[3]);
    const hh = isoPrefix[4] ? Number(isoPrefix[4]) : null;
    const mm = isoPrefix[5] ? Number(isoPrefix[5]) : null;
    const dateIso = `${year}-${pad2(month)}-${pad2(day)}`;
    const timeLabel = hh !== null && mm !== null ? `${pad2(hh)}:${pad2(mm)}` : '';
    const display = timeLabel ? `${pad2(day)}/${pad2(month)}/${year} ${timeLabel}` : `${pad2(day)}/${pad2(month)}/${year}`;
    return { dateIso, timeLabel, display };
  }

  // Fallback JS Date parser (ISO Z strings from Apps Script JSON.stringify(Date))
  const parsed = new Date(value);
  if (!Number.isNaN(parsed.getTime())) {
    // Convert to Asia/Ho_Chi_Minh (UTC+7) so Vietnamese workday dates align properly
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = formatter.formatToParts(parsed);
    const getPart = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    const yyyy = getPart('year');
    const mm = getPart('month');
    const dd = getPart('day');
    const hh = getPart('hour');
    const min = getPart('minute');
    const dateIso = `${yyyy}-${mm}-${dd}`;
    const timeLabel = `${hh}:${min}`;
    return {
      dateIso,
      timeLabel,
      display: `${dd}/${mm}/${yyyy} ${timeLabel}`,
    };
  }

  return { dateIso: '', timeLabel: '', display: value };
}

function normalizeRawLogs(records: Record<string, unknown>[]): RawLogEntry[] {
  const timestampAliases = ['timestamp', 'thoi_gian', 'time', 'date', 'ngay', 'ngay_gio', 'created_at', 'datetime', 'sent_at'];
  const senderAliases = ['sender', 'nguoi_gui', 'user', 'author', 'from', 'ten_nguoi_gui', 'nhan_vien', 'member', 'name', 'ten'];
  const groupAliases = ['group', 'nhom', 'group_name', 'ten_nhom', 'chat', 'channel', 'room', 'kenh', 'du_an', 'project'];
  const messageAliases = ['message', 'noi_dung', 'content', 'text', 'msg', 'tin_nhan', 'cong_viec', 'task', 'body', 'log'];
  const idAliases = ['id', 'msg_id', 'message_id', 'ma', 'stt'];

  const knownAliasSet = new Set([
    ...timestampAliases,
    ...senderAliases,
    ...groupAliases,
    ...messageAliases,
    ...idAliases,
  ]);

  return records
    .map((row, idx): RawLogEntry | null => {
      const normalizedMap = new Map<string, string>();
      for (const key of Object.keys(row)) {
        normalizedMap.set(normalizeHeaderKey(key), key);
      }

      const rawTs = pickField(row, normalizedMap, timestampAliases);
      const sender = pickField(row, normalizedMap, senderAliases) || 'Không rõ';
      const group = pickField(row, normalizedMap, groupAliases);
      let message = pickField(row, normalizedMap, messageAliases);

      // If standard message alias wasn't found, fall back to the longest text column
      if (!message) {
        const fallbackCandidates = Object.entries(row)
          .filter(([k]) => !knownAliasSet.has(normalizeHeaderKey(k)))
          .map(([, v]) => String(v ?? '').trim())
          .filter(Boolean)
          .sort((a, b) => b.length - a.length);
        if (fallbackCandidates.length > 0) {
          message = fallbackCandidates[0];
        }
      }

      if (!rawTs && !message && sender === 'Không rõ') {
        return null;
      }

      const { dateIso, timeLabel, display } = parseFlexibleDate(rawTs);
      const id = pickField(row, normalizedMap, idAliases) || `log-${idx + 1}`;

      const extraFields: Record<string, string> = {};
      for (const [k, v] of Object.entries(row)) {
        const nk = normalizeHeaderKey(k);
        if (!knownAliasSet.has(nk)) {
          const valStr = String(v ?? '').trim();
          if (valStr && valStr !== message) {
            extraFields[k] = valStr;
          }
        }
      }

      return {
        id,
        timestamp: display || rawTs || '—',
        dateIso,
        timeLabel,
        sender,
        group,
        message: message || '(Không có nội dung)',
        extraFields: Object.keys(extraFields).length > 0 ? extraFields : undefined,
      };
    })
    .filter((entry): entry is RawLogEntry => entry !== null);
}

function detectPeriodType(rawType: string, title: string): { type: ReportPeriodType; label: string } {
  const combined = normalizeHeaderKey(`${rawType} ${title}`);
  if (combined.includes('tuan') || combined.includes('weekly') || combined.includes('week')) {
    return { type: 'weekly', label: 'Báo cáo Tuần' };
  }
  if (combined.includes('ngay') || combined.includes('daily') || combined.includes('day')) {
    return { type: 'daily', label: 'Báo cáo Ngày' };
  }
  return { type: 'other', label: rawType.trim() || 'Báo cáo tổng hợp' };
}

function normalizeReports(records: Record<string, unknown>[]): AutoReportEntry[] {
  const idAliases = ['id', 'report_id', 'ma_bao_cao', 'stt'];
  const titleAliases = ['title', 'tieu_de', 'name', 'ten_bao_cao', 'subject', 'period', 'ky_bao_cao'];
  const typeAliases = ['type', 'loai', 'loai_bao_cao', 'report_type', 'period_type', 'tan_suat', 'category'];
  const dateAliases = ['date', 'ngay', 'report_date', 'created_at', 'timestamp', 'thoi_gian', 'ngay_tao', 'ngay_bao_cao'];
  const authorAliases = ['author', 'nguoi_tao', 'sender', 'generated_by', 'nhom', 'group'];
  const contentAliases = ['content', 'noi_dung', 'report', 'bao_cao', 'markdown', 'summary', 'tong_hop', 'body', 'text'];

  return records
    .map((row, idx): AutoReportEntry | null => {
      const normalizedMap = new Map<string, string>();
      for (const key of Object.keys(row)) {
        normalizedMap.set(normalizeHeaderKey(key), key);
      }

      const rawType = pickField(row, normalizedMap, typeAliases);
      const rawDate = pickField(row, normalizedMap, dateAliases);
      const rawTitle = pickField(row, normalizedMap, titleAliases);
      const author = pickField(row, normalizedMap, authorAliases);
      let content = pickField(row, normalizedMap, contentAliases);

      if (!content) {
        const fallbackCandidates = Object.values(row)
          .map((v) => String(v ?? '').trim())
          .filter(Boolean)
          .sort((a, b) => b.length - a.length);
        if (fallbackCandidates.length > 0) {
          content = fallbackCandidates[0];
        }
      }

      if (!rawTitle && !content && !rawDate) {
        return null;
      }

      const { dateIso, display } = parseFlexibleDate(rawDate);
      const { type: periodType, label: periodLabel } = detectPeriodType(rawType, rawTitle);
      const id = pickField(row, normalizedMap, idAliases) || `report-${idx + 1}`;
      const title = rawTitle || `${periodLabel}${display ? ` — ${display.split(' ')[0]}` : ` #${idx + 1}`}`;

      return {
        id,
        title,
        periodType,
        periodLabel,
        dateIso,
        createdAt: display || rawDate || '—',
        author,
        content: content || '(Báo cáo chưa có nội dung)',
      };
    })
    .filter((entry): entry is AutoReportEntry => entry !== null);
}

function extractSheetKeysFromCombined(payload: unknown): {
  rawLogsRaw: unknown;
  reportsRaw: unknown;
  foundBoth: boolean;
  foundRawLogs: boolean;
  foundReports: boolean;
} {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { rawLogsRaw: null, reportsRaw: null, foundBoth: false, foundRawLogs: false, foundReports: false };
  }

  const obj = payload as Record<string, unknown>;
  const keyMap = new Map<string, string>();
  for (const k of Object.keys(obj)) {
    keyMap.set(normalizeHeaderKey(k), k);
  }

  const rawKey = ['raw_logs', 'rawlogs', 'logs', 'nhat_ky', 'zalo_logs'].find((k) => keyMap.has(k));
  const reportKey = ['reports', 'bao_cao', 'auto_reports', 'summaries'].find((k) => keyMap.has(k));

  const rawLogsRaw = rawKey ? obj[keyMap.get(rawKey)!] : null;
  const reportsRaw = reportKey ? obj[keyMap.get(reportKey)!] : null;

  return {
    rawLogsRaw,
    reportsRaw,
    foundBoth: Boolean(rawKey && reportKey),
    foundRawLogs: Boolean(rawKey),
    foundReports: Boolean(reportKey),
  };
}

function appendSheetQuery(baseUrl: URL, sheetName: string): URL {
  const u = new URL(baseUrl.toString());
  u.searchParams.set('sheet', sheetName);
  return u;
}

async function fetchSheetsFlexible(baseUrl: URL) {
  const warnings: string[] = [];
  let rawLogRecords: Record<string, unknown>[] = [];
  let reportRecords: Record<string, unknown>[] = [];
  let detectedFormat = 'JSON gộp (Raw_Logs & Reports)';

  // Step 1: Probe base URL first
  let basePayload: unknown = null;
  let baseError: string | null = null;
  try {
    basePayload = await safeFetchAppsScriptJson(baseUrl);
  } catch (err) {
    baseError = err instanceof Error ? err.message : 'Lỗi kết nối';
  }

  if (basePayload && typeof basePayload === 'object' && !Array.isArray(basePayload)) {
    const combined = extractSheetKeysFromCombined(basePayload);
    if (combined.foundBoth) {
      rawLogRecords = toRecordArray(combined.rawLogsRaw);
      reportRecords = toRecordArray(combined.reportsRaw);
      return {
        rawLogs: normalizeRawLogs(rawLogRecords),
        reports: normalizeReports(reportRecords),
        detectedFormat: 'JSON gộp (Raw_Logs & Reports)',
        warnings,
      };
    }
  }

  // Step 2: Try query-parameter pattern (?sheet=Raw_Logs & ?sheet=Reports)
  const [rawResult, reportsResult] = await Promise.allSettled([
    safeFetchAppsScriptJson(appendSheetQuery(baseUrl, 'Raw_Logs')),
    safeFetchAppsScriptJson(appendSheetQuery(baseUrl, 'Reports')),
  ]);

  let usedQueryMode = false;

  if (rawResult.status === 'fulfilled') {
    const combinedRaw = extractSheetKeysFromCombined(rawResult.value);
    if (combinedRaw.foundRawLogs) {
      rawLogRecords = toRecordArray(combinedRaw.rawLogsRaw);
      usedQueryMode = true;
    } else {
      const parsed = toRecordArray(rawResult.value);
      if (parsed.length > 0 || Array.isArray(rawResult.value)) {
        rawLogRecords = parsed;
        usedQueryMode = true;
      }
    }
  } else {
    warnings.push(`Không đọc được tab Raw_Logs: ${rawResult.reason instanceof Error ? rawResult.reason.message : 'Lỗi không xác định'}`);
  }

  if (reportsResult.status === 'fulfilled') {
    const combinedRep = extractSheetKeysFromCombined(reportsResult.value);
    if (combinedRep.foundReports) {
      reportRecords = toRecordArray(combinedRep.reportsRaw);
      usedQueryMode = true;
    } else {
      const parsed = toRecordArray(reportsResult.value);
      if (parsed.length > 0 || Array.isArray(reportsResult.value)) {
        reportRecords = parsed;
        usedQueryMode = true;
      }
    }
  } else {
    warnings.push(`Không đọc được tab Reports: ${reportsResult.reason instanceof Error ? reportsResult.reason.message : 'Lỗi không xác định'}`);
  }

  // Fallback if both query calls failed but base call succeeded with an array
  if (!usedQueryMode && basePayload !== null) {
    const fallbackRecords = toRecordArray(basePayload);
    if (fallbackRecords.length > 0) {
      rawLogRecords = fallbackRecords;
      detectedFormat = 'Endpoint đơn (chỉ nhận diện được Raw_Logs)';
      warnings.push('Endpoint chưa trả về riêng tab Reports. Hãy tham khảo Mã mẫu Apps Script trong Cài đặt để hỗ trợ đủ cả 2 tab.');
    }
  } else if (usedQueryMode) {
    detectedFormat = 'Truy vấn theo sheet (?sheet=Raw_Logs & ?sheet=Reports)';
  }

  if (!usedQueryMode && baseError && rawResult.status === 'rejected' && reportsResult.status === 'rejected') {
    throw new Error(baseError);
  }

  return {
    rawLogs: normalizeRawLogs(rawLogRecords),
    reports: normalizeReports(reportRecords),
    detectedFormat,
    warnings,
  };
}

async function generateSummaryWithRetry(prompt: string, systemInstruction: string): Promise<string> {
  const ai = createGeminiClient();
  let lastError: unknown;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction,
        },
      });
      const text = response.text?.trim();
      if (!text) {
        throw new Error('Mô hình AI không trả về nội dung báo cáo.');
      }
      return text;
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isRetryable = msg.includes('429') || msg.includes('500') || msg.includes('503') || msg.includes('UNAVAILABLE');
      if (!isRetryable || attempt === 2) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 600 * Math.pow(2, attempt)));
    }
  }

  throw lastError;
}

function getZaloApiBaseUrl(): string {
  const configured = (process.env.ZALO_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (!configured) {
    return 'https://bot-api.zaloplatforms.com';
  }
  try {
    const parsed = new URL(configured);
    if (parsed.protocol === 'https:' && ALLOWED_ZALO_BOT_HOSTS.has(parsed.hostname.toLowerCase())) {
      return `${parsed.protocol}//${parsed.host}`;
    }
  } catch {
    // Fallback to default
  }
  return 'https://bot-api.zaloplatforms.com';
}

function getZaloBotToken(): string {
  const token = (process.env.ZALO_BOT_TOKEN || '').trim();
  if (!token) {
    throw new Error(
      'Chưa cấu hình ZALO_BOT_TOKEN trên máy chủ. Hãy thêm ZALO_BOT_TOKEN trong mục Settings > Secrets của AI Studio.'
    );
  }
  return token;
}

function resolveAppWebhookUrl(req: Request): string {
  const envAppUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (envAppUrl && envAppUrl !== 'MY_APP_URL' && envAppUrl.startsWith('https://')) {
    return `${envAppUrl}/api/zalo/webhook`;
  }
  const forwardedProto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim();
  const forwardedHost = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim();
  const proto = forwardedProto || req.protocol || 'https';
  const host = forwardedHost || req.get('host') || 'localhost:3000';
  return `${proto}://${host}/api/zalo/webhook`;
}

function validateWebhookTargetUrl(rawUrl: string, appWebhookUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Webhook URL không đúng định dạng.');
  }

  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    throw new Error('Zalo Bot chỉ chấp nhận Webhook URL sử dụng giao thức HTTPS an toàn.');
  }

  const targetHost = parsed.hostname.toLowerCase();
  let appHost = '';
  try {
    appHost = new URL(appWebhookUrl).hostname.toLowerCase();
  } catch {
    appHost = '';
  }

  const isAllowedAppsScript = ALLOWED_APPS_SCRIPT_HOSTS.has(targetHost);
  const isOwnAppWebhook = Boolean(appHost && targetHost === appHost && parsed.pathname === '/api/zalo/webhook');

  if (!isAllowedAppsScript && !isOwnAppWebhook) {
    throw new Error(
      'Webhook URL chỉ được phép trỏ tới Google Apps Script (script.google.com) hoặc endpoint Webhook của ứng dụng này.'
    );
  }

  return parsed.toString();
}

async function callZaloBotApi(
  method: 'getMe' | 'setWebhook' | 'getWebhookInfo' | 'deleteWebhook' | 'sendMessage',
  payload?: Record<string, unknown>
): Promise<{ ok: boolean; result?: unknown; description?: string; error_code?: number }> {
  const token = getZaloBotToken();
  const baseUrl = getZaloApiBaseUrl();
  const endpoint = `${baseUrl}/bot${encodeURIComponent(token)}/${method}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  let response: globalThis.Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload ?? {}),
    });
  } catch (err) {
    clearTimeout(timeoutId);
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Quá thời gian phản hồi từ máy chủ Zalo Bot API (15 giây).');
    }
    throw new Error('Không thể kết nối tới máy chủ Zalo Bot API.');
  }
  clearTimeout(timeoutId);

  const rawText = await response.text();
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error(`Zalo Bot API trả về phản hồi không hợp lệ (HTTP ${response.status}).`);
  }

  const ok = Boolean(parsed.ok);
  const description = typeof parsed.description === 'string' ? parsed.description : undefined;
  const errorCode = typeof parsed.error_code === 'number' ? parsed.error_code : undefined;

  if (!response.ok || !ok) {
    const cleanDesc = description
      ? description.replace(/bot[^\s/]+/gi, 'bot[REDACTED]')
      : `Mã lỗi HTTP ${response.status}`;
    throw new Error(`Zalo Bot API từ chối yêu cầu: ${cleanDesc}`);
  }

  return {
    ok: true,
    result: parsed.result,
    description,
    error_code: errorCode,
  };
}

function splitZaloTextChunks(text: string, maxLen = 1850): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxLen) return [trimmed];

  const lines = trimmed.split('\n');
  const chunks: string[] = [];
  let current = '';

  for (const line of lines) {
    if ((current ? `${current}\n${line}` : line).length <= maxLen) {
      current = current ? `${current}\n${line}` : line;
    } else {
      if (current) {
        chunks.push(current);
        current = '';
      }
      if (line.length <= maxLen) {
        current = line;
      } else {
        for (let i = 0; i < line.length; i += maxLen) {
          chunks.push(line.slice(i, i + maxLen));
        }
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function timingSafeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function forwardEventToAppsScript(appsScriptUrl: string, payload: unknown): Promise<boolean> {
  try {
    let currentUrl = validateAppsScriptUrl(appsScriptUrl);
    for (let hop = 0; hop < 4; hop++) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);
      const response = await fetch(currentUrl.toString(), {
        method: hop === 0 ? 'POST' : 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: hop === 0 ? { 'Content-Type': 'application/json' } : undefined,
        body: hop === 0 ? JSON.stringify(payload) : undefined,
      });
      clearTimeout(timeoutId);

      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location');
        if (!location) return false;
        const nextUrl = new URL(location, currentUrl);
        if (nextUrl.protocol !== 'https:' || !ALLOWED_APPS_SCRIPT_HOSTS.has(nextUrl.hostname.toLowerCase())) {
          return false;
        }
        currentUrl = nextUrl;
        continue;
      }
      return response.ok;
    }
    return false;
  } catch {
    return false;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.post('/api/sheets/proxy', async (req: Request, res: Response) => {
    try {
      const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
      if (!rawUrl.trim()) {
        res.status(400).json({ ok: false, error: 'Vui lòng nhập Google Apps Script Web App URL.' });
        return;
      }

      const validUrl = validateAppsScriptUrl(rawUrl);
      const data = await fetchSheetsFlexible(validUrl);

      res.json({
        ok: true,
        rawLogs: data.rawLogs,
        reports: data.reports,
        detectedFormat: data.detectedFormat,
        warnings: data.warnings,
        syncedAt: new Date().toISOString(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Không thể kết nối tới Google Apps Script.';
      res.status(400).json({
        ok: false,
        rawLogs: [],
        reports: [],
        detectedFormat: '',
        syncedAt: new Date().toISOString(),
        error: message,
      });
    }
  });

  app.post('/api/reports/summarize', async (req: Request, res: Response) => {
    try {
      const { logs, startDate, endDate, senderFilter, customNote } = req.body ?? {};

      if (!Array.isArray(logs) || logs.length === 0) {
        res.status(400).json({
          ok: false,
          error: 'Không có dữ liệu nhật ký Zalo trong khoảng thời gian đã chọn để tổng hợp.',
        });
        return;
      }

      const cappedLogs = logs.slice(0, 400).map((item: Record<string, unknown>, idx: number) => {
        const ts = String(item?.timestamp ?? '').slice(0, 60);
        const sender = String(item?.sender ?? 'Không rõ').slice(0, 80);
        const group = String(item?.group ?? '').slice(0, 80);
        const msg = String(item?.message ?? '').slice(0, 1200);
        const groupPart = group ? ` [Nhóm: ${group}]` : '';
        return `${idx + 1}. [${ts}] ${sender}${groupPart}: ${msg}`;
      });

      const periodRange =
        startDate && endDate
          ? startDate === endDate
            ? `ngày ${startDate}`
            : `từ ${startDate} đến ${endDate}`
          : 'khoảng thời gian đã chọn';

      const senderText = senderFilter && senderFilter !== 'all' ? `\nPhạm vi người gửi: ${senderFilter}` : '';
      const noteText =
        typeof customNote === 'string' && customNote.trim()
          ? `\nYêu cầu bổ sung từ người quản lý: ${customNote.trim().slice(0, 400)}`
          : '';

      const systemInstruction = `Bạn là trợ lý tổng hợp báo cáo công việc chuyên nghiệp bằng tiếng Việt cho đội ngũ vận hành qua Zalo.
Hãy đọc kỹ danh sách tin nhắn nhật ký công việc từ Zalo và tổng hợp thành một báo cáo Markdown sạch, súc tích, chính xác, tuyệt đối không bịa đặt thông tin không có trong nhật ký.

BẮT BUỘC sử dụng đúng cấu trúc tiêu đề Markdown sau:
# Báo cáo tổng hợp công việc Zalo
- **Kỳ báo cáo:** [khoảng thời gian]
- **Số bản ghi phân tích:** [số lượng]
- **Nhân sự tham gia:** [liệt kê ngắn gọn tên các người gửi chính]

## 1. Việc đã hoàn thành
(Liệt kê gạch đầu dòng rõ ràng từng đầu việc đã xong, kèm tên người phụ trách/nhóm nếu có. Nếu không có dữ liệu rõ ràng, ghi "Chưa ghi nhận đầu việc hoàn thành trong giai đoạn này.")

## 2. Đang thực hiện
(Liệt kê các đầu việc đang tiến hành, tiến độ hiện tại và người phụ trách. Nếu không có, ghi rõ.)

## 3. Vướng mắc / Đề xuất
(Liệt kê các khó khăn, lỗi phát sinh, điểm nghẽn cần hỗ trợ và đề xuất xử lý tiếp theo. Nếu không có vướng mắc nào được nêu, ghi rõ "Chưa ghi nhận vướng mắc phát sinh.")

Quy tắc trình bày:
- Viết tiếng Việt tự nhiên, trang trọng, rõ ràng, phù hợp gửi quản lý hoặc in PDF.
- Gom nhóm các tin nhắn rời rạc về cùng một công việc thành một gạch đầu dòng mạch lạc thay vì chép nguyên văn từng dòng chat.
- Không thêm lời chào mở đầu hay giải thích ngoài báo cáo Markdown.`;

      const prompt = `Hãy tổng hợp báo cáo công việc cho ${periodRange} dựa trên ${cappedLogs.length} dòng nhật ký Zalo dưới đây.${senderText}${noteText}

--- DỮ LIỆU NHẬT KÝ ZALO (Raw_Logs) ---
${cappedLogs.join('\n')}`;

      const markdown = await generateSummaryWithRetry(prompt, systemInstruction);

      res.json({
        ok: true,
        markdown,
        generatedAt: new Date().toISOString(),
        logCount: cappedLogs.length,
      });
    } catch (err) {
      const rawMessage = err instanceof Error ? err.message : String(err);
      let userMessage = 'Không thể tạo báo cáo bằng AI lúc này. Vui lòng thử lại sau.';

      if (rawMessage === 'MISSING_GEMINI_API_KEY' || rawMessage.includes('API_KEY_INVALID') || rawMessage.includes('PERMISSION_DENIED')) {
        userMessage = 'Chưa cấu hình hoặc khóa Gemini API không hợp lệ. Vui lòng kiểm tra trong mục Settings > Secrets.';
      } else if (rawMessage.includes('RESOURCE_EXHAUSTED') || rawMessage.includes('429')) {
        userMessage = 'Hệ thống AI tạm thời quá tải hạn mức (429). Vui lòng thử lại sau ít giây.';
      }

      res.status(500).json({
        ok: false,
        error: userMessage,
      });
    }
  });

  // --- Zalo Bot Platform Routes ---

  app.get('/api/zalo/status', (req: Request, res: Response) => {
    const configured = Boolean((process.env.ZALO_BOT_TOKEN || '').trim());
    const hasWebhookSecret = Boolean((process.env.ZALO_WEBHOOK_SECRET || '').trim());
    const hasServerForwarder = Boolean((process.env.ZALO_APPS_SCRIPT_URL || '').trim());
    res.json({
      ok: true,
      configured,
      hasWebhookSecret,
      hasServerForwarder,
      apiBaseUrl: getZaloApiBaseUrl(),
      appWebhookUrl: resolveAppWebhookUrl(req),
      recentCount: recentZaloEvents.length,
    });
  });

  app.get('/api/zalo/recent-events', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      events: recentZaloEvents,
    });
  });

  app.post('/api/zalo/get-me', async (_req: Request, res: Response) => {
    try {
      const data = await callZaloBotApi('getMe');
      res.json({ ok: true, bot: data.result ?? {} });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Không thể lấy thông tin Zalo Bot.';
      res.status(400).json({ ok: false, error: message });
    }
  });

  app.post('/api/zalo/webhook-info', async (_req: Request, res: Response) => {
    try {
      const data = await callZaloBotApi('getWebhookInfo');
      res.json({ ok: true, webhook: data.result ?? {} });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Không thể kiểm tra trạng thái Webhook.';
      res.status(400).json({ ok: false, error: message });
    }
  });

  app.post('/api/zalo/set-webhook', async (req: Request, res: Response) => {
    try {
      const appWebhookUrl = resolveAppWebhookUrl(req);
      const rawTarget = typeof req.body?.url === 'string' ? req.body.url : '';
      if (!rawTarget.trim()) {
        res.status(400).json({ ok: false, error: 'Vui lòng chọn hoặc cung cấp Webhook URL hợp lệ.' });
        return;
      }

      const validUrl = validateWebhookTargetUrl(rawTarget, appWebhookUrl);
      const payload: Record<string, unknown> = { url: validUrl };
      const webhookSecret = (process.env.ZALO_WEBHOOK_SECRET || '').trim();
      if (webhookSecret.length >= 8) {
        payload.secret_token = webhookSecret;
      }

      const data = await callZaloBotApi('setWebhook', payload);
      res.json({ ok: true, result: data.result ?? { url: validUrl }, url: validUrl });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Không thể đăng ký Webhook với Zalo Bot.';
      res.status(400).json({ ok: false, error: message });
    }
  });

  app.post('/api/zalo/delete-webhook', async (_req: Request, res: Response) => {
    try {
      const data = await callZaloBotApi('deleteWebhook');
      res.json({ ok: true, result: data.result ?? {} });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Không thể hủy Webhook của Zalo Bot.';
      res.status(400).json({ ok: false, error: message });
    }
  });

  app.post('/api/zalo/send-message', async (req: Request, res: Response) => {
    try {
      const chatId = typeof req.body?.chatId === 'string' ? req.body.chatId.trim() : '';
      const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';

      if (!chatId) {
        res.status(400).json({ ok: false, error: 'Vui lòng nhập Chat ID người nhận trên Zalo.' });
        return;
      }
      if (!text) {
        res.status(400).json({ ok: false, error: 'Nội dung tin nhắn không được để trống.' });
        return;
      }

      const chunks = splitZaloTextChunks(text, 1850);
      const results: unknown[] = [];

      for (const chunk of chunks) {
        const resChunk = await callZaloBotApi('sendMessage', {
          chat_id: chatId,
          text: chunk,
        });
        results.push(resChunk.result ?? {});
      }

      res.json({
        ok: true,
        sentChunks: chunks.length,
        results,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Không thể gửi tin nhắn qua Zalo Bot.';
      res.status(400).json({ ok: false, error: message });
    }
  });

  app.post('/api/zalo/webhook', (req: Request, res: Response) => {
    const configuredSecret = (process.env.ZALO_WEBHOOK_SECRET || '').trim();
    if (configuredSecret) {
      const headerSecret = String(req.headers['x-bot-api-secret-token'] || '');
      if (!headerSecret || !timingSafeCompareStrings(headerSecret, configuredSecret)) {
        res.status(401).json({ ok: false, error: 'Unauthorized webhook secret' });
        return;
      }
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const msgObj = ((body.message && typeof body.message === 'object' ? body.message : null) ||
      (body.result && typeof body.result === 'object' ? body.result : null) ||
      {}) as Record<string, unknown>;
    const senderObj = ((body.sender && typeof body.sender === 'object' ? body.sender : null) ||
      (msgObj.from && typeof msgObj.from === 'object' ? msgObj.from : null) ||
      {}) as Record<string, unknown>;
    const chatObj = ((msgObj.chat && typeof msgObj.chat === 'object' ? msgObj.chat : null) ||
      (body.chat && typeof body.chat === 'object' ? body.chat : null) ||
      {}) as Record<string, unknown>;

    const eventName = String(body.event_name || body.event || 'message.text.received').slice(0, 80);
    const chatId = String(chatObj.id || senderObj.id || body.chat_id || '').slice(0, 100);
    const senderName = String(
      senderObj.display_name ||
        senderObj.name ||
        senderObj.username ||
        (chatId ? `Zalo #${chatId.slice(-6)}` : 'Người dùng Zalo')
    ).slice(0, 100);
    const text = String(msgObj.text || body.text || `[${eventName}]`).slice(0, 2000);

    const record: ZaloWebhookEventRecord = {
      id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      receivedAt: new Date().toISOString(),
      eventName,
      chatId,
      senderName,
      text,
      forwardedToSheet: false,
    };

    recentZaloEvents.unshift(record);
    if (recentZaloEvents.length > MAX_RECENT_ZALO_EVENTS) {
      recentZaloEvents.length = MAX_RECENT_ZALO_EVENTS;
    }

    // Respond immediately (<2s requirement from Zalo Bot Platform)
    res.status(200).json({ ok: true });

    // Optional background forward to Google Apps Script Raw_Logs
    const forwardUrl = (process.env.ZALO_APPS_SCRIPT_URL || '').trim();
    if (forwardUrl) {
      void forwardEventToAppsScript(forwardUrl, body).then((forwarded) => {
        record.forwardedToSheet = forwarded;
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ZaloWork Report server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
