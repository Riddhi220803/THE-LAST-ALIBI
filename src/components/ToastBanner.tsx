import { AlertTriangle, X } from 'lucide-react';

interface ToastBannerProps {
  message: string;
  onDismiss?: () => void;
}

export function ToastBanner({ message, onDismiss }: ToastBannerProps) {
  return (
    <div
      role="alert"
      className="flex items-start justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-950/60 px-4 py-3 text-sm text-rose-100 shadow-lg backdrop-blur"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss error"
          className="rounded-md p-1 text-rose-300/80 transition hover:bg-rose-900/50 hover:text-rose-100"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
