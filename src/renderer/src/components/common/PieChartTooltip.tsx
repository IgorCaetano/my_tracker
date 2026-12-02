import React from 'react';
import { formatDurationCompact } from '../../../../shared/datetime';

interface PieTooltipEntry {
  name?: string;
  value?: number;
  payload?: {
    color?: string;
    sessions?: number;
    projectName?: string;
    activityType?: string;
  };
}

interface PieChartTooltipProps {
  active?: boolean;
  payload?: PieTooltipEntry[];
  totalMinutes?: number;
}

export const PieChartTooltip: React.FC<PieChartTooltipProps> = ({ active, payload, totalMinutes }) => {
  if (!active || !payload || payload.length === 0) return null;

  const entry = payload[0];
  const minutes = typeof entry.value === 'number' ? entry.value : Number(entry.value ?? 0);
  const label = entry.name ?? entry.payload?.activityType ?? entry.payload?.projectName ?? '';
  const color = entry.payload?.color ?? '#8A05BE';
  const sessions = entry.payload?.sessions;
  const pct =
    totalMinutes && totalMinutes > 0 ? Math.round((minutes / totalMinutes) * 1000) / 10 : null;

  return (
    <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 shadow-lg text-xs text-zinc-900 dark:text-zinc-100 space-y-1">
      <div className="flex items-center gap-2 font-semibold text-zinc-900 dark:text-zinc-100">
        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
        <span>{label}</span>
      </div>
      <div className="font-mono text-zinc-700 dark:text-zinc-200">
        {formatDurationCompact(minutes)}
        {pct !== null && (
          <span className="text-zinc-500 dark:text-zinc-400"> ({pct.toFixed(1)}%)</span>
        )}
      </div>
      {typeof sessions === 'number' && (
        <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
          {sessions} {sessions === 1 ? 'sessão' : 'sessões'}
        </div>
      )}
    </div>
  );
};

