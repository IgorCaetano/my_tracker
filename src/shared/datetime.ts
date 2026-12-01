/**
 * Utilities for formatting and parsing local timestamps without UTC timezone shift.
 * Format: YYYY-MM-DDTHH:mm:ss.SSS
 */

export function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, '0');
}

export function pad3(n: number): string {
  return String(Math.floor(n)).padStart(3, '0');
}

export function toLocalIsoString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = pad2(date.getMonth() + 1);
  const d = pad2(date.getDate());
  const hh = pad2(date.getHours());
  const mm = pad2(date.getMinutes());
  const ss = pad2(date.getSeconds());
  const ms = pad3(date.getMilliseconds());
  return `${y}-${m}-${d}T${hh}:${mm}:${ss}.${ms}`;
}

export function parseLocalIsoString(iso: string): Date {
  if (!iso) return new Date(NaN);
  // Accept both "YYYY-MM-DD HH:MM:SS(.ffffff)" and "YYYY-MM-DDTHH:MM:SS(.SSS)"
  const normalized = iso.trim().replace(' ', 'T');
  const match = normalized.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?)?/
  );
  if (!match) {
    return new Date(iso);
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const hour = Number(match[4] ?? '0');
  const min = Number(match[5] ?? '0');
  const sec = Number(match[6] ?? '0');
  const fracRaw = (match[7] ?? '0').slice(0, 3).padEnd(3, '0');
  const ms = Number(fracRaw);
  return new Date(year, month, day, hour, min, sec, ms);
}

export function normalizeLegacyTimestamp(raw: string): string {
  const dt = parseLocalIsoString(raw);
  if (Number.isNaN(dt.getTime())) {
    throw new Error(`Invalid timestamp: ${raw}`);
  }
  return toLocalIsoString(dt);
}

export function formatDurationCompact(minutes: number): string {
  const totalSec = Math.max(0, Math.round(minutes * 60));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export function formatClockMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
}

export function formatShortClockSec(sec: number): string {
  const total = Math.max(0, Math.ceil(sec));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
  return `${pad2(m)}:${pad2(s)}`;
}

export function formatDateTimeBR(iso: string): string {
  const dt = parseLocalIsoString(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return `${pad2(dt.getDate())}/${pad2(dt.getMonth() + 1)}/${dt.getFullYear()} ${pad2(dt.getHours())}:${pad2(dt.getMinutes())}:${pad2(dt.getSeconds())}`;
}

export function formatDateBR(iso: string): string {
  const dt = parseLocalIsoString(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return `${pad2(dt.getDate())}/${pad2(dt.getMonth() + 1)}/${dt.getFullYear()}`;
}

export function toDateInputValue(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function toLocalDateTimeInputValue(iso: string): string {
  const dt = parseLocalIsoString(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}T${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`;
}

export const DEFAULT_PALETTE = [
  '#8A05BE',
  '#3b82f6',
  '#10b981',
  '#f59e0b',
  '#ef4444',
  '#ec4899',
  '#6366f1',
  '#14b8a6',
  '#f97316',
  '#84cc16',
];

