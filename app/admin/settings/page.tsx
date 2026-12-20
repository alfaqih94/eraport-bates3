"use client";

import {
  useEffect,
  useState,
  useMemo,
  useRef,
  FormEvent,
  ChangeEvent,
} from "react";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import ProtectedRoute from "@/components/ProtectedRoute";
import DashboardLayout from "@/components/DashboardLayout";
import FloatingToast, { useToast } from "@/components/FloatingToast";
import { SchoolSettings, Semester } from "@/types";
import {
  Save,
  Loader2,
  School,
  Calendar,
  MapPin,
  UserCheck,
  Globe,
  Mail,
  ImageIcon,
  AlertTriangle,
} from "lucide-react";

function getSuggestedAcademicYear(now: Date): string {
  const year = now.getFullYear();
  const startYear = now.getMonth() >= 6 ? year : year - 1;
  return `${startYear}/${startYear + 1}`;
}

function isValidAcademicYear(val: string): boolean {
  const m = val.trim().match(/^(\d{4})\/(\d{4})$/);
  if (!m) return false;
  const start = Number(m[1]);
  const end = Number(m[2]);
  return start >= 2000 && start <= 2100 && end === start + 1;
}

function normalizeAcademicYearFallback(raw: string, fallback: string): string {
  const m = raw.trim().match(/^(\d{4})\/?/);
  if (m) {
    const start = Number(m[1]);
    if (start >= 2000 && start <= 2100) {
      return `${start}/${start + 1}`;
    }
  }
  return fallback;
}

function generateAcademicYearOptions(
  baseAcademicYear: string,
  includeValue?: string,
): string[] {
  const years = new Set<number>();
  if (isValidAcademicYear(baseAcademicYear)) {
    const currentStart = Number(baseAcademicYear.slice(0, 4));
    for (let y = currentStart - 3; y <= currentStart + 5; y++) {
      years.add(y);
    }
  }
  if (includeValue && isValidAcademicYear(includeValue)) {
    years.add(Number(includeValue.slice(0, 4)));
  }
  return Array.from(years)
    .sort((a, b) => a - b)
    .map((y) => `${y}/${y + 1}`);
}

function isValidCalendarDate(
  day: number,
  month: number,
  year: number,
): boolean {
  if (
    !Number.isInteger(day) ||
    !Number.isInteger(month) ||
    !Number.isInteger(year) ||
    year < 1900 ||
    year > 2100 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return false;
  }
  const d = new Date(year, month - 1, day);
  return (
    d.getFullYear() === year &&
    d.getMonth() === month - 1 &&
    d.getDate() === day
  );
}

function isIsoDate(val: string): boolean {
  const m = val.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  return isValidCalendarDate(Number(m[3]), Number(m[2]), Number(m[1]));
}

function parseDateToIso(val: string): string | null {
  const s = val.trim();
  if (!s) return null;

  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    return isValidCalendarDate(day, month, year) ? s : null;
  }

  const compactMatch = s.match(/^(\d{2})(\d{2})(\d{4})$/);
  if (compactMatch) {
    const day = Number(compactMatch[1]);
    const month = Number(compactMatch[2]);
    const year = Number(compactMatch[3]);
    if (!isValidCalendarDate(day, month, year)) return null;
    return `${compactMatch[3]}-${compactMatch[2]}-${compactMatch[1]}`;
  }

  const dmyMatch = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    if (!isValidCalendarDate(day, month, year)) return null;
    return `${dmyMatch[3]}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  return null;
}

function formatIsoToDMY(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function formatLongIndonesianDate(iso: string): string {
  if (!isIsoDate(iso)) return "";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

interface DateInputDMYProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}

function DateInputDMY({
  value,
  onChange,
  placeholder = "DD/MM/YYYY",
  className = "",
}: DateInputDMYProps) {
  const [text, setText] = useState(() =>
    isIsoDate(value) ? formatIsoToDMY(value) : value,
  );
  const [blurred, setBlurred] = useState(false);
  const pickerRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!value) {
      setText("");
      setBlurred(false);
    } else if (isIsoDate(value)) {
      const formatted = formatIsoToDMY(value);
      setText((prev) => (parseDateToIso(prev) === value ? prev : formatted));
    } else {
      setText(value);
    }
  }, [value]);

  const parsedIso = parseDateToIso(text);
  const isInvalid = Boolean(text.trim() && !parsedIso);
  const showError =
    isInvalid && (blurred || text.replace(/\D/g, "").length >= 8);

  const handleTextChange = (e: ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const isDeleting = raw.length < text.length;
    let next = raw;

    if (!isDeleting) {
      const digits = raw.replace(/\D/g, "").slice(0, 8);
      if (digits.length >= 5) {
        next = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
      } else if (digits.length >= 3) {
        next = `${digits.slice(0, 2)}/${digits.slice(2)}`;
      } else {
        next = digits;
      }
    } else {
      next = raw.replace(/[^\d/\-.]/g, "").slice(0, 10);
    }

    setText(next);
    if (!next.trim()) {
      onChange("");
    } else {
      const iso = parseDateToIso(next);
      onChange(iso ?? next);
    }
  };

  const handlePickerChange = (e: ChangeEvent<HTMLInputElement>) => {
    const iso = e.target.value;
    setBlurred(false);
    setText(iso ? formatIsoToDMY(iso) : "");
    onChange(iso);
  };

  const handleOpenPicker = () => {
    const el = pickerRef.current;
    if (!el) return;
    try {
      if (typeof el.showPicker === "function") {
        el.showPicker();
        return;
      }
    } catch {
      // Fallback di bawah
    }
    el.focus();
    el.click();
  };

  return (
    <div>
      <div className="relative">
        <input
          type="text"
          inputMode="numeric"
          maxLength={10}
          placeholder={placeholder}
          value={text}
          onChange={handleTextChange}
          onBlur={() => setBlurred(true)}
          className={`${className} pr-10 font-mono ${
            showError
              ? "!border-red-400 focus:!border-red-500 focus:!ring-red-500/20"
              : ""
          }`}
        />
        <button
          type="button"
          onClick={handleOpenPicker}
          title="Pilih tanggal dari kalender"
          aria-label="Pilih tanggal dari kalender"
          className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-blue-700"
        >
          <Calendar className="h-4 w-4" />
        </button>
        <input
          ref={pickerRef}
          type="date"
          tabIndex={-1}
          aria-hidden="true"
          value={isIsoDate(value) ? value : ""}
          onChange={handlePickerChange}
          className="pointer-events-none absolute right-0 bottom-0 h-0 w-0 opacity-0"
        />
      </div>
      {showError ? (
        <p className="mt-1 text-[11px] font-medium text-red-600">
          Format tidak valid. Gunakan DD/MM/YYYY (contoh: 20/12/2026).
        </p>
      ) : parsedIso ? (
        <p className="mt-1 text-[11px] text-slate-500">
          Tercetak:{" "}
          <span className="font-semibold text-slate-700">
            {formatLongIndonesianDate(parsedIso)}
          </span>
        </p>
      ) : null}
    </div>
  );
}

const defaultSettings: SchoolSettings = {
  namaSekolah: "",
  npsn: "",
  alamat: "",
  desaKelurahan: "",
  kecamatan: "",
  kabupatenKota: "",
  provinsi: "",
  kodePos: "",
  kepalaSekolah: "",
  nipKepsek: "",
  tahunAjaran: "",
  semester: "Ganjil",
  tempatRapor: "",
  tanggalRapor: "",
  website: "",
  email: "",
  logoUrl: "",
  tanggalIdentitas: "",
};

const inputCls =
  "w-full rounded-xl border border-slate-200/90 bg-white/85 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-[inset_0_1px_2px_rgba(15,23,42,0.03)] transition focus:border-blue-500/50 focus:bg-white focus:ring-2 focus:ring-blue-600/20 focus:outline-none";

const labelCls =
  "mb-1.5 block text-[11px] font-bold tracking-wider text-slate-600 uppercase";

export default function SettingsPage() {
  const { toast, showToast, clearToast } = useToast();
  const [form, setForm] = useState<SchoolSettings>(defaultSettings);
  const [currentAcademicYear, setCurrentAcademicYear] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [legacyTaNotice, setLegacyTaNotice] = useState<string | null>(null);

  useEffect(() => {
    async function loadSettings() {
      const suggestedTa = getSuggestedAcademicYear(new Date());
      setCurrentAcademicYear(suggestedTa);

      try {
        const snap = await getDoc(doc(db, "settings", "sekolah"));
        if (snap.exists()) {
          const data = snap.data() as Partial<SchoolSettings>;
          const rawTa = (data.tahunAjaran ?? "").trim();
          let resolvedTa = rawTa || suggestedTa;

          if (rawTa && !isValidAcademicYear(rawTa)) {
            resolvedTa = normalizeAcademicYearFallback(rawTa, suggestedTa);
            setLegacyTaNotice(
              `Nilai Tahun Ajaran sebelumnya di database ("${rawTa}") tidak valid karena rentang bukan 1 tahun. Sistem menyesuaikan otomatis ke "${resolvedTa}" — klik Simpan Pengaturan untuk memperbarui.`,
            );
          }

          const rawTglRapor = data.tanggalRapor ?? "";
          const rawTglIdentitas = data.tanggalIdentitas ?? "";

          setForm({
            ...defaultSettings,
            ...data,
            tahunAjaran: resolvedTa,
            tanggalRapor: parseDateToIso(rawTglRapor) || rawTglRapor,
            tanggalIdentitas:
              parseDateToIso(rawTglIdentitas) || rawTglIdentitas,
            website: data.website ?? "",
            email: data.email ?? "",
            logoUrl: data.logoUrl ?? "",
          });
        } else {
          setForm((prev) => ({
            ...prev,
            tahunAjaran: prev.tahunAjaran || suggestedTa,
          }));
        }
      } catch (err) {
        console.error(err);
        setForm((prev) => ({
          ...prev,
          tahunAjaran: prev.tahunAjaran || suggestedTa,
        }));
        showToast("error", "Gagal memuat profil sekolah dari Firestore.");
      } finally {
        setLoading(false);
      }
    }

    loadSettings();
  }, [showToast]);

  const academicYearOptions = useMemo(
    () => generateAcademicYearOptions(currentAcademicYear, form.tahunAjaran),
    [currentAcademicYear, form.tahunAjaran],
  );

  const handleChange = (field: keyof SchoolSettings, value: string) => {
    if (field === "tahunAjaran") {
      setLegacyTaNotice(null);
    }
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const completeness = useMemo(() => {
    const keys: (keyof SchoolSettings)[] = [
      "namaSekolah",
      "npsn",
      "alamat",
      "desaKelurahan",
      "kecamatan",
      "kabupatenKota",
      "provinsi",
      "kodePos",
      "email",
      "kepalaSekolah",
      "nipKepsek",
      "tahunAjaran",
      "semester",
      "tempatRapor",
      "tanggalRapor",
    ];
    const filled = keys.filter(
      (k) => String(form[k] ?? "").trim() !== "",
    ).length;
    return {
      filled,
      total: keys.length,
      percent: Math.round((filled / keys.length) * 100),
    };
  }, [form]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!form.namaSekolah.trim() || !form.tahunAjaran.trim()) {
      showToast("error", "Nama Sekolah dan Tahun Ajaran wajib diisi.");
      return;
    }

    if (!isValidAcademicYear(form.tahunAjaran)) {
      showToast(
        "error",
        "Tahun Ajaran tidak valid. Pilih dari daftar otomatis yang tersedia.",
      );
      return;
    }

    const rawTglRapor = form.tanggalRapor.trim();
    const isoTglRapor = rawTglRapor ? parseDateToIso(rawTglRapor) : "";
    if (rawTglRapor && !isoTglRapor) {
      showToast(
        "error",
        "Format Tanggal Rapor tidak valid. Gunakan DD/MM/YYYY.",
      );
      return;
    }

    const rawTglIdentitas = (form.tanggalIdentitas ?? "").trim();
    const isoTglIdentitas = rawTglIdentitas
      ? parseDateToIso(rawTglIdentitas)
      : "";
    if (rawTglIdentitas && !isoTglIdentitas) {
      showToast(
        "error",
        "Format Tanggal Lembar Identitas 2 tidak valid. Gunakan DD/MM/YYYY.",
      );
      return;
    }

    setSaving(true);
    showToast("loading", "Menyimpan profil sekolah dan periode aktif...");
    try {
      await setDoc(doc(db, "settings", "sekolah"), {
        namaSekolah: form.namaSekolah.trim(),
        npsn: form.npsn.trim(),
        alamat: form.alamat.trim(),
        desaKelurahan: form.desaKelurahan.trim(),
        kecamatan: form.kecamatan.trim(),
        kabupatenKota: form.kabupatenKota.trim(),
        provinsi: form.provinsi.trim(),
        kodePos: form.kodePos.trim(),
        kepalaSekolah: form.kepalaSekolah.trim(),
        nipKepsek: form.nipKepsek.trim(),
        tahunAjaran: form.tahunAjaran.trim(),
        semester: form.semester,
        tempatRapor: form.tempatRapor.trim(),
        tanggalRapor: isoTglRapor || "",
        website: (form.website ?? "").trim(),
        email: (form.email ?? "").trim(),
        logoUrl: (form.logoUrl ?? "").trim(),
        tanggalIdentitas: isoTglIdentitas || "",
      });
      setLegacyTaNotice(null);
      showToast(
        "success",
        "Profil sekolah dan periode aktif berhasil disimpan.",
      );
    } catch (err) {
      console.error(err);
      showToast(
        "error",
        "Gagal menyimpan data. Periksa koneksi internet Anda.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <ProtectedRoute allowedRoles={["admin"]}>
      <DashboardLayout title="Profil Sekolah & Tahun Ajaran">
        {loading ? (
          <div className="glass-card flex items-center justify-center gap-2.5 rounded-[24px] p-14 text-sm text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-blue-700" />
            <span>Memuat pengaturan sekolah...</span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Strip Ringkasan Identitas & Progres */}
            <section className="glass-hero relative overflow-hidden rounded-[24px] p-5 text-white sm:p-6">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-12 -right-10 h-44 w-44 rounded-full bg-sky-400/20 blur-3xl"
              />
              <div className="relative flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div className="flex min-w-0 items-center gap-3.5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/25 bg-white/15 backdrop-blur-md">
                    <School className="h-6 w-6 text-sky-100" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="truncate text-lg font-bold tracking-tight">
                      {form.namaSekolah.trim() || "Sekolah Belum Dinamai"}
                    </h2>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-blue-100">
                      <span className="rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5">
                        NPSN: {form.npsn.trim() || "-"}
                      </span>
                      <span className="rounded-full border border-emerald-300/30 bg-emerald-400/20 px-2.5 py-0.5 text-emerald-100">
                        TA {form.tahunAjaran || "-"} • {form.semester}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="w-full shrink-0 sm:w-52">
                  <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-sky-100">
                    <span>Kelengkapan Data</span>
                    <span>
                      {completeness.filled}/{completeness.total} (
                      {completeness.percent}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-white/20">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-sky-300 to-emerald-300 transition-all duration-500"
                      style={{ width: `${completeness.percent}%` }}
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* Identitas & Kepala Sekolah */}
            <section className="glass-card rounded-[24px] p-5 sm:p-6">
              <div className="mb-5 flex items-center gap-2.5 border-b border-slate-200/60 pb-3.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-slate-900 to-blue-800 text-white shadow-sm">
                  <School className="h-4 w-4" />
                </div>
                <h3 className="text-sm font-bold tracking-tight text-slate-900">
                  Identitas &amp; Pimpinan
                </h3>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className={labelCls}>
                    Nama Sekolah <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="UPTD SD NEGERI BATES 3"
                    value={form.namaSekolah}
                    onChange={(e) =>
                      handleChange("namaSekolah", e.target.value)
                    }
                    className={inputCls}
                    required
                  />
                </div>

                <div>
                  <label className={labelCls}>NPSN</label>
                  <input
                    type="text"
                    placeholder="20531728"
                    value={form.npsn}
                    onChange={(e) => handleChange("npsn", e.target.value)}
                    className={`${inputCls} font-mono`}
                  />
                </div>

                <div>
                  <label className={labelCls}>
                    <span className="inline-flex items-center gap-1">
                      <UserCheck className="h-3.5 w-3.5 text-slate-400" />
                      Nama Kepala Sekolah
                    </span>
                  </label>
                  <input
                    type="text"
                    placeholder="Lengkap dengan gelar"
                    value={form.kepalaSekolah}
                    onChange={(e) =>
                      handleChange("kepalaSekolah", e.target.value)
                    }
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>NIP Kepala Sekolah</label>
                  <input
                    type="text"
                    placeholder="NIP 18 digit atau -"
                    value={form.nipKepsek}
                    onChange={(e) => handleChange("nipKepsek", e.target.value)}
                    className={`${inputCls} font-mono`}
                  />
                </div>

                <div className="md:col-span-2">
                  <label className={labelCls}>
                    <span className="inline-flex items-center gap-1">
                      <ImageIcon className="h-3.5 w-3.5 text-slate-400" />
                      URL / Path Logo Cover (Opsional)
                    </span>
                  </label>
                  <input
                    type="text"
                    placeholder="/logo-tut-wuri.png"
                    value={form.logoUrl ?? ""}
                    onChange={(e) => handleChange("logoUrl", e.target.value)}
                    className={inputCls}
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Biarkan kosong untuk memakai gambar bawaan{" "}
                    <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px] text-slate-700">
                      public/logo-tut-wuri.png
                    </code>{" "}
                    di Cover rapor Kelas 1.
                  </p>
                </div>
              </div>
            </section>

            {/* Alamat & Kontak Sekolah */}
            <section className="glass-card rounded-[24px] p-5 sm:p-6">
              <div className="mb-5 flex items-center gap-2.5 border-b border-slate-200/60 pb-3.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-blue-600 text-white shadow-sm">
                  <MapPin className="h-4 w-4" />
                </div>
                <h3 className="text-sm font-bold tracking-tight text-slate-900">
                  Alamat &amp; Kontak Sekolah (Identitas 1)
                </h3>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="md:col-span-2">
                  <label className={labelCls}>Alamat Sekolah</label>
                  <input
                    type="text"
                    placeholder="Jl. Masjid Al- Ikhlas Gudur Bates"
                    value={form.alamat}
                    onChange={(e) => handleChange("alamat", e.target.value)}
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>Desa / Kelurahan</label>
                  <input
                    type="text"
                    placeholder="Bates"
                    value={form.desaKelurahan}
                    onChange={(e) =>
                      handleChange("desaKelurahan", e.target.value)
                    }
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>Kecamatan</label>
                  <input
                    type="text"
                    placeholder="Blega"
                    value={form.kecamatan}
                    onChange={(e) => handleChange("kecamatan", e.target.value)}
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>Kabupaten / Kota</label>
                  <input
                    type="text"
                    placeholder="Bangkalan"
                    value={form.kabupatenKota}
                    onChange={(e) =>
                      handleChange("kabupatenKota", e.target.value)
                    }
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>Provinsi &amp; Kode Pos</label>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      placeholder="Jawa Timur"
                      value={form.provinsi}
                      onChange={(e) => handleChange("provinsi", e.target.value)}
                      className={`${inputCls} col-span-2`}
                    />
                    <input
                      type="text"
                      placeholder="69174"
                      value={form.kodePos}
                      onChange={(e) => handleChange("kodePos", e.target.value)}
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                </div>

                <div>
                  <label className={labelCls}>
                    <span className="inline-flex items-center gap-1">
                      <Globe className="h-3.5 w-3.5 text-slate-400" />
                      Website (Opsional)
                    </span>
                  </label>
                  <input
                    type="text"
                    placeholder="Kosongkan jika belum ada"
                    value={form.website ?? ""}
                    onChange={(e) => handleChange("website", e.target.value)}
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>
                    <span className="inline-flex items-center gap-1">
                      <Mail className="h-3.5 w-3.5 text-slate-400" />
                      E-mail Sekolah
                    </span>
                  </label>
                  <input
                    type="email"
                    placeholder="sdnbates.3@gmail.com"
                    value={form.email ?? ""}
                    onChange={(e) => handleChange("email", e.target.value)}
                    className={inputCls}
                  />
                </div>
              </div>
            </section>

            {/* Periode Aktif & Penetapan Rapor */}
            <section className="glass-card rounded-[24px] p-5 sm:p-6">
              <div className="mb-5 flex items-center gap-2.5 border-b border-slate-200/60 pb-3.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-600 to-teal-500 text-white shadow-sm">
                  <Calendar className="h-4 w-4" />
                </div>
                <h3 className="text-sm font-bold tracking-tight text-slate-900">
                  Periode Aktif &amp; Tanggal Rapor
                </h3>
              </div>

              {legacyTaNotice && (
                <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <span>{legacyTaNotice}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className={labelCls}>
                    Tahun Ajaran <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={form.tahunAjaran}
                    onChange={(e) =>
                      handleChange("tahunAjaran", e.target.value)
                    }
                    className={`${inputCls} font-semibold`}
                    required
                  >
                    {academicYearOptions.map((ta) => (
                      <option key={ta} value={ta}>
                        {ta}
                        {ta === currentAcademicYear ? " (Berjalan)" : ""}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Daftar disusun otomatis berurutan 1 tahun agar tidak terjadi
                    salah ketik (mis. 2026/2028).
                  </p>
                </div>

                <div>
                  <label className={labelCls}>Semester</label>
                  <select
                    value={form.semester}
                    onChange={(e) =>
                      handleChange("semester", e.target.value as Semester)
                    }
                    className={inputCls}
                  >
                    <option value="Ganjil">Ganjil (Semester 1)</option>
                    <option value="Genap">Genap (Semester 2)</option>
                  </select>
                </div>

                <div>
                  <label className={labelCls}>Tempat Penetapan</label>
                  <input
                    type="text"
                    placeholder="Bangkalan"
                    value={form.tempatRapor}
                    onChange={(e) =>
                      handleChange("tempatRapor", e.target.value)
                    }
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>Tanggal Rapor (DD/MM/YYYY)</label>
                  <DateInputDMY
                    value={form.tanggalRapor}
                    onChange={(val) => handleChange("tanggalRapor", val)}
                    placeholder="DD/MM/YYYY"
                    className={inputCls}
                  />
                </div>

                <div className="md:col-span-2">
                  <label className={labelCls}>
                    Tanggal Lembar Identitas 2 — Khusus Kelas 1 (DD/MM/YYYY,
                    Opsional)
                  </label>
                  <DateInputDMY
                    value={form.tanggalIdentitas ?? ""}
                    onChange={(val) => handleChange("tanggalIdentitas", val)}
                    placeholder="DD/MM/YYYY"
                    className={inputCls}
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Jika dikosongkan, tanda tangan Kepala Sekolah di lembar
                    Identitas Peserta Didik otomatis mengikuti Tanggal Rapor.
                  </p>
                </div>
              </div>
            </section>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex cursor-pointer items-center gap-2 rounded-2xl bg-gradient-to-r from-slate-900 via-blue-900 to-blue-800 px-6 py-3 text-sm font-semibold text-white shadow-[0_14px_28px_-10px_rgba(15,23,42,0.5),inset_0_1px_0_rgba(255,255,255,0.2)] transition hover:from-slate-800 hover:via-blue-800 hover:to-blue-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    <span>Simpan Pengaturan</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}

        <FloatingToast toast={toast} onClose={clearToast} />
      </DashboardLayout>
    </ProtectedRoute>
  );
}
