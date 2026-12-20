import { AlertCircle, Wifi, WifiOff, RefreshCw } from 'lucide-react';

export type SyncHealth = 'connected' | 'syncing' | 'reconnecting' | 'error';

interface ConnectionBadgeProps {
  health: SyncHealth;
  lastSyncedAt: number | null;
}

export function ConnectionBadge({ health, lastSyncedAt }: ConnectionBadgeProps) {
  const formattedTime = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : null;

  if (health === 'reconnecting' || health === 'error') {
    return (
      <div
        role="status"
        className="inline-flex items-center gap-2 rounded-full border border-rose-500/40 bg-rose-950/50 px-3 py-1.5 text-xs font-medium text-rose-200"
      >
        {health === 'error' ? (
          <AlertCircle className="h-3.5 w-3.5 text-rose-400" />
        ) : (
          <WifiOff className="h-3.5 w-3.5 animate-pulse text-rose-400" />
        )}
        <span>{health === 'error' ? 'Connection issue' : 'Reconnecting...'}</span>
      </div>
    );
  }

  return (
    <div
      role="status"
      className="inline-flex items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-950/35 px-3 py-1.5 text-xs font-medium text-emerald-200"
    >
      {health === 'syncing' ? (
        <RefreshCw className="h-3.5 w-3.5 animate-spin text-amber-300" />
      ) : (
        <Wifi className="h-3.5 w-3.5 text-emerald-400" />
      )}
      <span>Live Sync</span>
      {formattedTime && (
        <span className="hidden text-emerald-300/70 sm:inline">• {formattedTime}</span>
      )}
    </div>
  );
}
