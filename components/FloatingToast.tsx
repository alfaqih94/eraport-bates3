"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { AlertCircle, CheckCircle2, Loader2, X } from "lucide-react";

export type ToastType = "loading" | "success" | "error";

export interface ToastState {
  id: number;
  type: ToastType;
  title?: string;
  text: string;
  progress?: number;
}

interface FloatingToastOptions {
  title?: string;
  progress?: number;
}

export function useToast() {
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback(
    (type: ToastType, text: string, options?: FloatingToastOptions) => {
      setToast({
        id: Date.now() + Math.random(),
        type,
        text,
        title: options?.title,
        progress: options?.progress,
      });
    },
    [],
  );

  const clearToast = useCallback(() => {
    setToast(null);
  }, []);

  return { toast, showToast, clearToast };
}

interface FloatingToastProps {
  toast: ToastState | null;
  onClose: () => void;
  duration?: number;
}

const emptySubscribe = () => () => {};

const DEFAULT_TITLES: Record<ToastType, string> = {
  loading: "Mengirim Data...",
  success: "Berhasil",
  error: "Gagal",
};

export default function FloatingToast({
  toast,
  onClose,
  duration = 5000,
}: FloatingToastProps) {
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const toastId = toast?.id;
  const toastType = toast?.type;

  useEffect(() => {
    if (toastId === undefined || toastType === "loading") return;

    const timer = window.setTimeout(() => {
      onCloseRef.current();
    }, duration);

    return () => window.clearTimeout(timer);
  }, [toastId, toastType, duration]);

  if (!mounted || !toast) return null;

  const isLoading = toast.type === "loading";
  const isSuccess = toast.type === "success";
  const hasNumericProgress =
    isLoading &&
    typeof toast.progress === "number" &&
    !Number.isNaN(toast.progress);
  const clampedProgress = hasNumericProgress
    ? Math.min(100, Math.max(5, Math.round(toast.progress!)))
    : 0;

  const title = toast.title || DEFAULT_TITLES[toast.type];

  const cardTone = isLoading
    ? "border-blue-200/90 shadow-[0_20px_45px_-12px_rgba(15,23,42,0.28),inset_0_1px_0_rgba(255,255,255,0.9)]"
    : isSuccess
      ? "border-emerald-200/90 shadow-[0_20px_45px_-12px_rgba(5,150,105,0.26),inset_0_1px_0_rgba(255,255,255,0.9)]"
      : "border-red-200/90 shadow-[0_20px_45px_-12px_rgba(220,38,38,0.26),inset_0_1px_0_rgba(255,255,255,0.9)]";

  const iconTone = isLoading
    ? "bg-gradient-to-br from-slate-900 to-blue-800 text-white"
    : isSuccess
      ? "bg-gradient-to-br from-emerald-500 to-teal-600 text-white"
      : "bg-gradient-to-br from-red-500 to-rose-600 text-white";

  const titleTone = isLoading
    ? "text-slate-900"
    : isSuccess
      ? "text-emerald-800"
      : "text-red-800";

  const barTone = isLoading
    ? "bg-gradient-to-r from-slate-900 via-blue-700 to-sky-500"
    : isSuccess
      ? "bg-gradient-to-r from-emerald-500 to-teal-500"
      : "bg-gradient-to-r from-red-500 to-rose-500";

  return createPortal(
    <>
      <style>{`
        @keyframes floatToastIn {
          from { opacity: 0; transform: translate3d(0, 16px, 0) scale(0.96); }
          to { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
        }
        @keyframes floatToastSlide {
          0% { transform: translateX(-100%); }
          100% { transform: translateX(300%); }
        }
        @keyframes floatToastShrink {
          from { transform: scaleX(1); }
          to { transform: scaleX(0); }
        }
      `}</style>

      <div
        role={toast.type === "error" ? "alert" : "status"}
        aria-live={toast.type === "error" ? "assertive" : "polite"}
        className={`fixed right-4 bottom-4 left-4 z-[9999] overflow-hidden rounded-2xl border bg-white/95 backdrop-blur-2xl transition-colors duration-300 sm:right-6 sm:bottom-6 sm:left-auto sm:w-[360px] ${cardTone}`}
        style={{
          animation: "floatToastIn 240ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
        <div className="flex items-start gap-3 p-4">
          <div
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl shadow-sm transition-colors duration-300 ${iconTone}`}
          >
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : isSuccess ? (
              <CheckCircle2 className="h-4 w-4" />
            ) : (
              <AlertCircle className="h-4 w-4" />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p
                className={`text-xs font-bold tracking-wide uppercase ${titleTone}`}
              >
                {title}
              </p>
              {hasNumericProgress && (
                <span className="rounded-md bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-blue-700">
                  {clampedProgress}%
                </span>
              )}
            </div>
            <p className="mt-0.5 text-sm leading-snug font-medium text-slate-700">
              {toast.text}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup notifikasi"
            className="shrink-0 cursor-pointer rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="h-1 w-full overflow-hidden bg-slate-100">
          {isLoading ? (
            hasNumericProgress ? (
              <div
                className={`h-full transition-all duration-300 ${barTone}`}
                style={{ width: `${clampedProgress}%` }}
              />
            ) : (
              <div
                className={`h-full w-2/5 rounded-full ${barTone}`}
                style={{
                  animation: "floatToastSlide 1.3s ease-in-out infinite",
                }}
              />
            )
          ) : (
            <div
              key={toast.id}
              className={`h-full w-full origin-left ${barTone}`}
              style={{
                animation: `floatToastShrink ${duration}ms linear forwards`,
              }}
            />
          )}
        </div>
      </div>
    </>,
    document.body,
  );
}
