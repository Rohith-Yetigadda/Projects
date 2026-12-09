import { AlertCircle, Check, X } from "lucide-react";

interface ToastBannerProps {
  toast: { message: string; tone?: "success" | "warning" } | null;
  onDismiss: () => void;
}

export function ToastBanner({ toast, onDismiss }: ToastBannerProps) {
  if (!toast) return null;
  const isSuccess = toast.tone === "success";

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-[calc(env(safe-area-inset-top,0px)+4.75rem)] lg:top-6 left-1/2 -translate-x-1/2 z-[200] animate-in fade-in slide-in-from-top-4 duration-300 max-w-md w-[92%]"
    >
      <div
        className={`backdrop-blur-xl rounded-2xl px-4 py-3 flex items-center gap-3 shadow-2xl border ${
          isSuccess
            ? "bg-[#0f1713]/95 border-emerald-500/35"
            : "bg-[#18150f]/95 border-amber-500/30"
        }`}
      >
        {isSuccess ? (
          <Check className="w-5 h-5 text-emerald-400 shrink-0" />
        ) : (
          <AlertCircle className="w-5 h-5 text-amber-400 shrink-0" />
        )}
        <p
          className={`text-xs sm:text-sm font-medium flex-1 leading-snug ${
            isSuccess ? "text-emerald-200" : "text-amber-200"
          }`}
        >
          {toast.message}
        </p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className={`transition-colors ml-1 p-1 shrink-0 ${
            isSuccess
              ? "text-emerald-400/60 hover:text-emerald-200"
              : "text-amber-400/60 hover:text-amber-200"
          }`}
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
