"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Info, Trash2, X } from "lucide-react";

export type ConfirmVariant = "danger" | "warning" | "info";

export interface ConfirmOptions {
  title: string;
  message: string;
  /** Nama data yang sedang diproses (mis. nama kelas, mapel, siswa) */
  itemName?: string;
  /** Label kecil di atas itemName (mis. "Data yang akan dihapus") */
  itemLabel?: string;
  /** Catatan peringatan opsional di bawah pesan */
  note?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: ConfirmVariant;
}

export interface ConfirmState extends ConfirmOptions {
  open: boolean;
}

const DEFAULT_STATE: ConfirmState = {
  open: false,
  title: "",
  message: "",
  confirmLabel: "Ya, Lanjutkan",
  cancelLabel: "Batal",
  variant: "info",
};

export function useConfirm() {
  const [confirmState, setConfirmState] = useState<ConfirmState>(DEFAULT_STATE);
  const resolverRef = useRef<((value: boolean) => void) | null>(null);

  useEffect(() => {
    return () => {
      if (resolverRef.current) {
        resolverRef.current(false);
        resolverRef.current = null;
      }
    };
  }, []);

  const confirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    if (resolverRef.current) {
      resolverRef.current(false);
      resolverRef.current = null;
    }

    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
      setConfirmState({
        open: true,
        title: options.title,
        message: options.message,
        itemName: options.itemName,
        itemLabel: options.itemLabel,
        note: options.note,
        confirmLabel:
          options.confirmLabel ??
          (options.variant === "danger" ? "Ya, Hapus" : "Ya, Lanjutkan"),
        cancelLabel: options.cancelLabel ?? "Batal",
        variant: options.variant ?? "info",
      });
    });
  }, []);

  const closeConfirm = useCallback((confirmed: boolean) => {
    setConfirmState((prev) => ({ ...prev, open: false }));
    if (resolverRef.current) {
      const resolve = resolverRef.current;
      resolverRef.current = null;
      resolve(confirmed);
    }
  }, []);

  return { confirmState, confirm, closeConfirm };
}

interface ConfirmModalProps {
  state: ConfirmState;
  onClose: (confirmed: boolean) => void;
}

const VARIANT_CONFIG: Record<
  ConfirmVariant,
  {
    iconBg: string;
    confirmBtn: string;
    itemBox: string;
    itemText: string;
  }
> = {
  danger: {
    iconBg:
      "bg-gradient-to-br from-rose-500 to-red-600 text-white shadow-[0_12px_24px_-8px_rgba(225,29,72,0.55),inset_0_1px_0_rgba(255,255,255,0.28)] ring-4 ring-rose-100/90",
    confirmBtn:
      "bg-gradient-to-r from-rose-600 to-red-600 text-white shadow-[0_10px_22px_-10px_rgba(225,29,72,0.6),inset_0_1px_0_rgba(255,255,255,0.2)] hover:from-rose-500 hover:to-red-500 focus-visible:ring-rose-500/40",
    itemBox: "border-rose-200/80 bg-rose-50/75",
    itemText: "text-rose-900",
  },
  warning: {
    iconBg:
      "bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-[0_12px_24px_-8px_rgba(245,158,11,0.5),inset_0_1px_0_rgba(255,255,255,0.28)] ring-4 ring-amber-100/90",
    confirmBtn:
      "bg-gradient-to-r from-amber-600 to-orange-600 text-white shadow-[0_10px_22px_-10px_rgba(217,119,6,0.55),inset_0_1px_0_rgba(255,255,255,0.2)] hover:from-amber-500 hover:to-orange-500 focus-visible:ring-amber-500/40",
    itemBox: "border-amber-200/80 bg-amber-50/75",
    itemText: "text-amber-900",
  },
  info: {
    iconBg:
      "bg-gradient-to-br from-slate-900 via-blue-900 to-blue-700 text-white shadow-[0_12px_24px_-8px_rgba(30,58,138,0.45),inset_0_1px_0_rgba(255,255,255,0.28)] ring-4 ring-blue-100/90",
    confirmBtn:
      "bg-gradient-to-r from-slate-900 via-blue-900 to-blue-800 text-white shadow-[0_10px_22px_-10px_rgba(15,23,42,0.5),inset_0_1px_0_rgba(255,255,255,0.2)] hover:from-slate-800 hover:via-blue-800 hover:to-blue-700 focus-visible:ring-blue-600/35",
    itemBox: "border-blue-200/80 bg-blue-50/75",
    itemText: "text-blue-900",
  },
};

export default function ConfirmModal({ state, onClose }: ConfirmModalProps) {
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const confirmBtnRef = useRef<HTMLButtonElement | null>(null);
  const variant = state.variant ?? "info";
  const styles = VARIANT_CONFIG[variant];

  useEffect(() => {
    if (!state.open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    // Fokus tombol Batal pada aksi hapus agar Enter tidak menghapus secara tidak sengaja
    const focusTimer = window.setTimeout(() => {
      if (variant === "danger") {
        cancelBtnRef.current?.focus();
      } else {
        confirmBtnRef.current?.focus();
      }
    }, 0);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [state.open, variant, onClose]);

  if (!state.open) return null;

  const Icon =
    variant === "danger"
      ? Trash2
      : variant === "warning"
        ? AlertTriangle
        : Info;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      aria-describedby="confirm-modal-desc"
      onClick={() => onClose(false)}
    >
      <div
        className="relative w-full max-w-md overflow-hidden rounded-[26px] border border-white/90 bg-white/95 shadow-[0_28px_70px_-18px_rgba(15,23,42,0.28),0_8px_24px_-12px_rgba(15,23,42,0.12),inset_0_1px_0_0_rgba(255,255,255,0.95)] backdrop-blur-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white to-transparent"
        />

        <button
          type="button"
          onClick={() => onClose(false)}
          aria-label="Tutup dialog"
          className="absolute top-4 right-4 cursor-pointer rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="p-6">
          <div className="flex items-start gap-4 pr-6">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${styles.iconBg}`}
            >
              <Icon className="h-5 w-5" />
            </div>

            <div className="min-w-0 flex-1">
              <h3
                id="confirm-modal-title"
                className="text-base font-bold tracking-tight text-slate-900"
              >
                {state.title}
              </h3>
              <p
                id="confirm-modal-desc"
                className="mt-1.5 text-sm leading-relaxed text-slate-600"
              >
                {state.message}
              </p>
            </div>
          </div>

          {state.itemName && (
            <div
              className={`mt-4 rounded-2xl border px-3.5 py-2.5 ${styles.itemBox}`}
            >
              {state.itemLabel && (
                <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                  {state.itemLabel}
                </p>
              )}
              <p
                className={`mt-0.5 break-words text-sm font-bold ${styles.itemText}`}
              >
                {state.itemName}
              </p>
            </div>
          )}

          {state.note && (
            <p className="mt-3 text-xs leading-relaxed text-slate-500">
              {state.note}
            </p>
          )}
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-slate-200/70 bg-slate-50/70 px-6 py-4 sm:flex-row sm:justify-end">
          <button
            ref={cancelBtnRef}
            type="button"
            onClick={() => onClose(false)}
            className="cursor-pointer rounded-xl border border-slate-200/90 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/40 active:scale-[0.99]"
          >
            {state.cancelLabel || "Batal"}
          </button>

          <button
            ref={confirmBtnRef}
            type="button"
            onClick={() => onClose(true)}
            className={`cursor-pointer rounded-xl px-4 py-2.5 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 active:scale-[0.99] ${styles.confirmBtn}`}
          >
            {state.confirmLabel || "Ya, Lanjutkan"}
          </button>
        </div>
      </div>
    </div>
  );
}
