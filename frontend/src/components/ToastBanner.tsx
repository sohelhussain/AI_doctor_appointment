"use client";

interface ToastBannerProps {
  message: string | null;
  variant?: "booked" | "cancelled";
  onDismiss: () => void;
}

export function ToastBanner({
  message,
  variant = "booked",
  onDismiss,
}: ToastBannerProps) {
  if (!message) return null;

  const dotColor =
    variant === "cancelled" ? "bg-[#D9534F]" : "bg-[#3A86F5]";

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed right-4 bottom-20 z-40 max-w-sm lg:right-6 lg:bottom-6"
    >
      <div className="glass-panel-strong animate-toast-in flex items-center gap-3 rounded-[14px] px-4 py-3 text-sm text-[#26222E] shadow-lg">
        <span
          className={`h-2 w-2 shrink-0 rounded-full ${dotColor}`}
          aria-hidden="true"
        />
        <p className="min-w-0 flex-1 leading-snug">{message}</p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full text-xs font-medium text-[#4D465A] transition-colors hover:bg-black/5 hover:text-[#26222E] lg:min-h-[28px] lg:min-w-[28px]"
        >
          Close
        </button>
      </div>
    </div>
  );
}
