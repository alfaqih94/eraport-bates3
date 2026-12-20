"use client";

import { useState } from "react";

/* ─────────────────────────── Progress Ring ─────────────────────────── */
interface ProgressRingProps {
  percent: number;
  size?: number;
  strokeWidth?: number;
  label: string;
  sublabel?: string;
  accent?: "sapphire" | "emerald" | "amber";
}

export function ProgressRing({
  percent,
  size = 152,
  strokeWidth = 13,
  label,
  sublabel,
  accent = "sapphire",
}: ProgressRingProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;
  const gradId = `ring-grad-${accent}-${size}`;

  const colors =
    accent === "emerald"
      ? ["#059669", "#34d399"]
      : accent === "amber"
        ? ["#d97706", "#fbbf24"]
        : ["#0f172a", "#2563eb"];

  return (
    <div className="relative inline-flex shrink-0 items-center justify-center">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        aria-label={`${label}: ${clamped}%`}
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={colors[0]} />
            <stop offset="100%" stopColor={colors[1]} />
          </linearGradient>
        </defs>

        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgba(148,163,184,0.22)"
          strokeWidth={strokeWidth}
        />

        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-progress transition-[stroke-dashoffset] duration-700 ease-out"
        />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center px-3 text-center">
        <span className="text-3xl font-extrabold tracking-tight text-slate-900">
          {clamped}%
        </span>
        <span className="mt-0.5 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
          {label}
        </span>
        {sublabel && (
          <span className="mt-0.5 text-[10px] font-medium text-slate-400">
            {sublabel}
          </span>
        )}
      </div>
    </div>
  );
}

/* ─────────────────────────── Gender Donut ─────────────────────────── */
interface GenderDonutProps {
  male: number;
  female: number;
  unknown?: number;
}

export function GenderDonut({ male, female, unknown = 0 }: GenderDonutProps) {
  const total = male + female + unknown;
  const size = 68;
  const stroke = 9;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;

  const maleRatio = total > 0 ? male / total : 0;
  const femaleRatio = total > 0 ? female / total : 0;
  const maleDash = maleRatio * c;
  const femaleDash = femaleRatio * c;

  return (
    <div className="flex items-center gap-3.5 rounded-2xl border border-white/80 bg-white/60 p-3">
      <div className="relative shrink-0">
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="-rotate-90"
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="rgba(148,163,184,0.22)"
            strokeWidth={stroke}
          />
          {male > 0 && (
            <circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke="#1d4ed8"
              strokeWidth={stroke}
              strokeDasharray={`${maleDash} ${c}`}
              strokeDashoffset={0}
              className="transition-progress transition-all duration-700"
            />
          )}
          {female > 0 && (
            <circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke="#e11d48"
              strokeWidth={stroke}
              strokeDasharray={`${femaleDash} ${c}`}
              strokeDashoffset={-maleDash}
              className="transition-progress transition-all duration-700"
            />
          )}
        </svg>
        <div className="absolute inset-0 flex items-center justify-center text-[11px] font-bold text-slate-700">
          {total}
        </div>
      </div>

      <div className="min-w-0 flex-1 space-y-1.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-medium text-slate-600">
            <span className="h-2.5 w-2.5 rounded-full bg-blue-700" />
            Laki-laki
          </span>
          <span className="font-bold text-slate-900">
            {male}{" "}
            <span className="font-normal text-slate-400">
              ({total > 0 ? Math.round(maleRatio * 100) : 0}%)
            </span>
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-medium text-slate-600">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-600" />
            Perempuan
          </span>
          <span className="font-bold text-slate-900">
            {female}{" "}
            <span className="font-normal text-slate-400">
              ({total > 0 ? Math.round(femaleRatio * 100) : 0}%)
            </span>
          </span>
        </div>
        {unknown > 0 && (
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-slate-300" />
              Belum diisi
            </span>
            <span className="font-semibold">{unknown}</span>
          </div>
        )}
      </div>
    </div>
  );
}

/* ─────────────────────── Interactive Bar Chart ─────────────────────── */
export interface BarChartDatum {
  key: string;
  shortLabel: string;
  fullLabel: string;
  percent: number; // 0 - 100
  primaryStat: string; // contoh: "18 / 24 nilai"
  secondaryStat?: string; // contoh: "Rata NA 82.5"
}

interface InteractiveBarChartProps {
  items: BarChartDatum[];
  emptyText?: string;
}

export function InteractiveBarChart({
  items,
  emptyText = "Belum ada data untuk ditampilkan.",
}: InteractiveBarChartProps) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  if (items.length === 0) {
    return (
      <div className="flex h-48 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300/80 bg-white/40 px-4 text-center">
        <div className="mb-2 flex items-end gap-1.5 opacity-40">
          <span className="h-5 w-2.5 rounded-t bg-slate-400" />
          <span className="h-9 w-2.5 rounded-t bg-slate-400" />
          <span className="h-6 w-2.5 rounded-t bg-slate-400" />
          <span className="h-11 w-2.5 rounded-t bg-slate-400" />
        </div>
        <p className="text-xs font-medium text-slate-500">{emptyText}</p>
      </div>
    );
  }

  const activeIdx =
    selectedIdx !== null && selectedIdx < items.length ? selectedIdx : 0;
  const activeItem = items[activeIdx];

  return (
    <div className="space-y-4">
      {/* Detail Pill (selalu pas di layar HP & desktop, tidak terpotong) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/85 bg-white/70 px-3.5 py-2.5 shadow-sm">
        <div className="min-w-0">
          <p className="truncate text-xs font-bold text-slate-900">
            {activeItem.fullLabel}
          </p>
          <p className="text-[11px] font-medium text-slate-500">
            {activeItem.primaryStat}
            {activeItem.secondaryStat ? ` • ${activeItem.secondaryStat}` : ""}
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${
            activeItem.percent >= 100
              ? "bg-emerald-100 text-emerald-700"
              : activeItem.percent >= 50
                ? "bg-blue-100 text-blue-800"
                : activeItem.percent > 0
                  ? "bg-amber-100 text-amber-800"
                  : "bg-slate-200/80 text-slate-600"
          }`}
        >
          {Math.round(activeItem.percent)}%
        </span>
      </div>

      {/* Area Batang Interaktif */}
      <div className="overflow-x-auto pb-1">
        <div
          className="relative flex items-end justify-between gap-2.5 px-1 pt-6 sm:gap-3"
          style={{
            minWidth: items.length > 7 ? `${items.length * 52}px` : undefined,
          }}
        >
          {/* Garis Referensi Grid */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-6 bottom-7 flex flex-col justify-between"
          >
            <div className="border-t border-dashed border-slate-300/60" />
            <div className="border-t border-dashed border-slate-300/45" />
            <div className="border-t border-slate-300/70" />
          </div>

          {items.map((item, idx) => {
            const pct = Math.max(0, Math.min(100, Math.round(item.percent)));
            const isSelected = idx === activeIdx;
            const fillClass =
              pct >= 100
                ? "from-emerald-600 to-emerald-400"
                : pct >= 50
                  ? "from-slate-900 via-blue-900 to-blue-500"
                  : pct > 0
                    ? "from-amber-600 to-amber-400"
                    : "from-slate-300 to-slate-200";

            return (
              <button
                key={item.key}
                type="button"
                onMouseEnter={() => setSelectedIdx(idx)}
                onFocus={() => setSelectedIdx(idx)}
                onClick={() => setSelectedIdx(idx)}
                className="group relative z-10 flex flex-1 cursor-pointer flex-col items-center gap-2 focus:outline-none"
                title={`${item.fullLabel}: ${pct}%`}
              >
                <span
                  className={`text-[10px] font-bold transition ${
                    isSelected ? "text-slate-900" : "text-slate-400"
                  }`}
                >
                  {pct}%
                </span>

                <div
                  className={`relative flex h-36 w-full max-w-[40px] items-end overflow-hidden rounded-xl bg-slate-200/55 ring-1 transition ${
                    isSelected
                      ? "ring-2 ring-blue-600/50 shadow-md"
                      : "ring-white/80 group-hover:ring-blue-300"
                  }`}
                >
                  <div
                    className={`transition-progress w-full rounded-xl bg-gradient-to-t ${fillClass} transition-all duration-700 ease-out`}
                    style={{ height: pct > 0 ? `${Math.max(pct, 6)}%` : "3%" }}
                  />
                </div>

                <span
                  className={`max-w-[56px] truncate text-[10px] font-semibold transition ${
                    isSelected ? "text-blue-900" : "text-slate-500"
                  }`}
                >
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────── Hero SVG Graphic ─────────────────────────── */
export function HeroGraphic({ variant }: { variant: "admin" | "guru" }) {
  return (
    <div
      aria-hidden="true"
      className="relative hidden h-28 w-44 shrink-0 select-none sm:block md:w-52"
    >
      <svg viewBox="0 0 220 120" className="h-full w-full overflow-visible">
        <defs>
          <linearGradient id={`hg-bar-${variant}`} x1="0" y1="0" x2="0" y2="1">
            <stop
              offset="0%"
              stopColor={variant === "admin" ? "#93c5fd" : "#6ee7b7"}
            />
            <stop
              offset="100%"
              stopColor={variant === "admin" ? "#3b82f6" : "#10b981"}
              stopOpacity="0.35"
            />
          </linearGradient>
          <linearGradient
            id={`hg-glass-${variant}`}
            x1="0"
            y1="0"
            x2="1"
            y2="1"
          >
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.06" />
          </linearGradient>
        </defs>

        {/* Ambient Halo */}
        <circle cx="152" cy="58" r="46" fill="#60a5fa" opacity="0.16" />

        {/* Back Glass Card */}
        <rect
          x="18"
          y="20"
          width="118"
          height="78"
          rx="16"
          fill={`url(#hg-glass-${variant})`}
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="1.2"
        />

        {/* Mini Chart Bars Inside */}
        <rect
          x="34"
          y="64"
          width="12"
          height="20"
          rx="4"
          fill="#ffffff"
          opacity="0.3"
        />
        <rect
          x="52"
          y="50"
          width="12"
          height="34"
          rx="4"
          fill={`url(#hg-bar-${variant})`}
        />
        <rect
          x="70"
          y="57"
          width="12"
          height="27"
          rx="4"
          fill="#ffffff"
          opacity="0.45"
        />
        <rect
          x="88"
          y="39"
          width="12"
          height="45"
          rx="4"
          fill={`url(#hg-bar-${variant})`}
        />
        <rect
          x="106"
          y="31"
          width="12"
          height="53"
          rx="4"
          fill="#ffffff"
          opacity="0.88"
        />

        {/* Floating Progress Ring Card */}
        <rect
          x="124"
          y="42"
          width="82"
          height="62"
          rx="15"
          fill="rgba(255,255,255,0.16)"
          stroke="rgba(255,255,255,0.38)"
          strokeWidth="1.2"
        />
        <circle
          cx="152"
          cy="73"
          r="16"
          fill="none"
          stroke="rgba(255,255,255,0.2)"
          strokeWidth="4.5"
        />
        <circle
          cx="152"
          cy="73"
          r="16"
          fill="none"
          stroke={variant === "admin" ? "#93c5fd" : "#6ee7b7"}
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeDasharray="76 100"
          transform="rotate(-90 152 73)"
        />
        <rect
          x="176"
          y="64"
          width="18"
          height="5"
          rx="2.5"
          fill="#ffffff"
          opacity="0.85"
        />
        <rect
          x="176"
          y="75"
          width="13"
          height="4"
          rx="2"
          fill="#ffffff"
          opacity="0.45"
        />

        {/* Subtle Spark Dots */}
        <circle cx="155" cy="18" r="3" fill="#e0f2fe" opacity="0.85" />
        <circle cx="182" cy="28" r="2" fill="#bae6fd" opacity="0.65" />
        <circle cx="28" cy="108" r="2.2" fill="#93c5fd" opacity="0.6" />
      </svg>
    </div>
  );
}
