import React from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export const Toast: React.FC<ToastProps> = ({ toast, onDismiss }) => {
  if (!toast) return null;

  const styles =
    toast.type === 'success'
      ? 'border-teal-200 bg-white text-slate-900'
      : toast.type === 'error'
      ? 'border-rose-200 bg-white text-slate-900'
      : 'border-slate-200 bg-white text-slate-900';

  const Icon =
    toast.type === 'success'
      ? CheckCircle2
      : toast.type === 'error'
      ? AlertCircle
      : Info;

  const iconColor =
    toast.type === 'success'
      ? 'text-teal-700'
      : toast.type === 'error'
      ? 'text-rose-600'
      : 'text-sky-600';

  return (
    <div className="fixed bottom-5 right-5 z-50 max-w-sm">
      <div
        role="status"
        className={`flex items-start gap-3 rounded-2xl border px-4 py-3 shadow-lg ${styles}`}
      >
        <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} />
        <p className="text-sm font-medium leading-snug text-slate-800">{toast.text}</p>
        <button
          type="button"
          onClick={onDismiss}
          className="ml-1 shrink-0 rounded-md p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          aria-label="Tutup notifikasi"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
