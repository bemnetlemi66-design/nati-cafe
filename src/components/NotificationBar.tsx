import { Bell, CheckCircle2, XCircle, Clock, X } from 'lucide-react';
import type { NotificationItem } from '../types';

interface NotificationBarProps {
  notifications: NotificationItem[];
  onDismiss: (id: number) => void;
  onSelectOrder: (orderNumber: string) => void;
}

export function NotificationBar({
  notifications,
  onDismiss,
  onSelectOrder,
}: NotificationBarProps) {
  const unread = notifications.filter((n) => !n.is_read).slice(0, 3);
  if (unread.length === 0) return null;

  return (
    <div
      className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] max-w-sm space-y-2.5 pointer-events-none"
      aria-live="polite"
    >
      {unread.map((note) => {
        const isError = note.type === 'order_cancelled' || note.type === 'payment_failed';
        const isSuccess = note.type === 'payment_confirmed' || note.type === 'order_confirmed';

        return (
          <div
            key={note.id}
            className="pointer-events-auto bg-[#231710] text-[#FAF8F5] rounded-xl p-4 shadow-xl border border-[#362419] flex items-start gap-3"
          >
            <div className="mt-0.5 shrink-0">
              {isError ? (
                <XCircle className="w-5 h-5 text-[#F87171]" />
              ) : isSuccess ? (
                <CheckCircle2 className="w-5 h-5 text-[#4ADE80]" />
              ) : note.type === 'new_order' ? (
                <Bell className="w-5 h-5 text-[#F49D6E]" />
              ) : (
                <Clock className="w-5 h-5 text-[#F49D6E]" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold leading-snug">{note.title}</p>
              <p className="text-xs text-[#E8DFD3] mt-1 leading-relaxed">{note.message}</p>
              <button
                type="button"
                onClick={() => {
                  onSelectOrder(note.order_number);
                  onDismiss(note.id);
                }}
                className="mt-2 text-xs font-medium text-[#F49D6E] hover:underline cursor-pointer"
              >
                View Order {note.order_number}
              </button>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(note.id)}
              className="p-1 text-[#C5B4A5] hover:text-white cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
