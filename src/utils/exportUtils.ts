export function formatDateVn(dateIso: string): string {
  if (!dateIso || !/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return dateIso || '—';
  const [y, m, d] = dateIso.split('-');
  return `${d}/${m}/${y}`;
}

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftDaysIso(daysDelta: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + daysDelta);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getStartOfMonthIso(): string {
  const dt = new Date();
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}

export function formatSyncTime(isoString: string | null): string {
  if (!isoString) return 'Chưa đồng bộ';
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return 'Chưa đồng bộ';
  return new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(dt);
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function sanitizeFilename(base: string): string {
  const cleaned = base
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return cleaned || 'bao-cao-zalo';
}

export function downloadMarkdownFile(markdown: string, filenameBase: string) {
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  triggerBlobDownload(blob, `${sanitizeFilename(filenameBase)}.md`);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatInlineMarkdownToSafeHtml(line: string): string {
  let escaped = escapeHtml(line);
  // Inline code
  escaped = escaped.replace(/`([^`]+)`/g, '<code style="background:#f1f5f9;padding:1px 4px;border-radius:3px;font-family:Consolas,monospace;font-size:90%;">$1</code>');
  // Bold
  escaped = escaped.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  // Italic
  escaped = escaped.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return escaped;
}

function markdownToWordSafeHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const htmlParts: string[] = [];
  let inUl = false;
  let inOl = false;

  const closeLists = () => {
    if (inUl) {
      htmlParts.push('</ul>');
      inUl = false;
    }
    if (inOl) {
      htmlParts.push('</ol>');
      inOl = false;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      closeLists();
      continue;
    }

    if (/^---+$/.test(line)) {
      closeLists();
      htmlParts.push('<hr style="border:none;border-top:1px solid #cbd5e1;margin:14pt 0;" />');
      continue;
    }

    const h1 = line.match(/^#\s+(.+)$/);
    if (h1) {
      closeLists();
      htmlParts.push(`<h1 style="font-size:18pt;color:#0f172a;margin:0 0 10pt 0;font-weight:700;">${formatInlineMarkdownToSafeHtml(h1[1])}</h1>`);
      continue;
    }

    const h2 = line.match(/^##\s+(.+)$/);
    if (h2) {
      closeLists();
      htmlParts.push(`<h2 style="font-size:13.5pt;color:#0052cc;margin:14pt 0 6pt 0;font-weight:700;border-bottom:1px solid #e2e8f0;padding-bottom:3pt;">${formatInlineMarkdownToSafeHtml(h2[1])}</h2>`);
      continue;
    }

    const h3 = line.match(/^###\s+(.+)$/);
    if (h3) {
      closeLists();
      htmlParts.push(`<h3 style="font-size:11.5pt;color:#1e293b;margin:10pt 0 4pt 0;font-weight:600;">${formatInlineMarkdownToSafeHtml(h3[1])}</h3>`);
      continue;
    }

    const ulMatch = line.match(/^[-*•]\s+(.+)$/);
    if (ulMatch) {
      if (inOl) {
        htmlParts.push('</ol>');
        inOl = false;
      }
      if (!inUl) {
        htmlParts.push('<ul style="margin:4pt 0 8pt 18pt;padding:0;">');
        inUl = true;
      }
      htmlParts.push(`<li style="margin:3pt 0;line-height:1.55;">${formatInlineMarkdownToSafeHtml(ulMatch[1])}</li>`);
      continue;
    }

    const olMatch = line.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      if (inUl) {
        htmlParts.push('</ul>');
        inUl = false;
      }
      if (!inOl) {
        htmlParts.push('<ol style="margin:4pt 0 8pt 18pt;padding:0;">');
        inOl = true;
      }
      htmlParts.push(`<li style="margin:3pt 0;line-height:1.55;">${formatInlineMarkdownToSafeHtml(olMatch[1])}</li>`);
      continue;
    }

    closeLists();
    htmlParts.push(`<p style="margin:5pt 0;line-height:1.6;">${formatInlineMarkdownToSafeHtml(line)}</p>`);
  }

  closeLists();
  return htmlParts.join('\n');
}

export function downloadWordDocFile(markdown: string, title: string, filenameBase: string) {
  const safeBody = markdownToWordSafeHtml(markdown);
  const safeTitle = escapeHtml(title);
  const docContent = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40"
      lang="vi">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  <style>
    body {
      font-family: "Segoe UI", Arial, sans-serif;
      font-size: 11pt;
      color: #0f172a;
      line-height: 1.6;
      margin: 20mm;
    }
  </style>
</head>
<body>
${safeBody}
</body>
</html>`;

  // BOM UTF-8 ensures Vietnamese characters open cleanly in Microsoft Word
  const blob = new Blob(['\ufeff', docContent], { type: 'application/msword;charset=utf-8' });
  triggerBlobDownload(blob, `${sanitizeFilename(filenameBase)}.doc`);
}
