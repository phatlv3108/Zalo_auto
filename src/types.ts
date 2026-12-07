export type TabId = 'logs' | 'reports' | 'ai' | 'zalo' | 'settings';

export interface RawLogEntry {
  id: string;
  timestamp: string;
  dateIso: string; // YYYY-MM-DD in local/Vietnam calendar if parseable, else ''
  timeLabel: string; // HH:mm if parseable, else ''
  sender: string;
  group: string;
  message: string;
  extraFields?: Record<string, string>;
}

export type ReportPeriodType = 'daily' | 'weekly' | 'other';

export interface AutoReportEntry {
  id: string;
  title: string;
  periodType: ReportPeriodType;
  periodLabel: string;
  dateIso: string;
  createdAt: string;
  author: string;
  content: string;
}

export interface SheetsFetchResult {
  ok: boolean;
  rawLogs: RawLogEntry[];
  reports: AutoReportEntry[];
  detectedFormat: string;
  syncedAt: string;
  warnings?: string[];
  error?: string;
}

export interface ConnectionMeta {
  status: 'idle' | 'connected' | 'error';
  lastSyncAt: string | null;
  rawLogsCount: number;
  reportsCount: number;
  detectedFormat?: string;
  lastError?: string | null;
}

export interface SummarizeRequestBody {
  logs: Array<{
    timestamp: string;
    sender: string;
    group: string;
    message: string;
  }>;
  startDate: string;
  endDate: string;
  senderFilter?: string;
  customNote?: string;
}

export interface SummarizeResponseBody {
  ok: boolean;
  markdown?: string;
  generatedAt?: string;
  logCount?: number;
  error?: string;
}

export interface ZaloBotProfile {
  id?: string;
  name?: string;
  username?: string;
  account_name?: string;
  account_type?: string;
}

export interface ZaloWebhookInfo {
  url?: string;
  updated_at?: string | number;
  pending_update_count?: number;
}

export interface ZaloBotStatusResponse {
  ok: boolean;
  configured: boolean;
  hasWebhookSecret: boolean;
  hasServerForwarder: boolean;
  apiBaseUrl: string;
  appWebhookUrl: string;
  recentCount: number;
}

export interface ZaloWebhookEventRecord {
  id: string;
  receivedAt: string;
  eventName: string;
  chatId: string;
  senderName: string;
  text: string;
  forwardedToSheet: boolean;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}
