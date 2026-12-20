"use client";

import { useEffect, useState, useMemo, FormEvent } from "react";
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
} from "lucide-react";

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
  tahunAjaran: "2026/2027",
  semester: "Ganjil",
  tempatRapor: "",
  tanggalRapor: "",
};

const inputCls =
  "w-full rounded-xl border border-slate-200/90 bg-white/85 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-[inset_0_1px_2px_rgba(15,23,42,0.03)] transition focus:border-blue-500/50 focus:bg-white focus:ring-2 focus:ring-blue-600/20 focus:outline-none";

const labelCls =
  "mb-1.5 block text-[11px] font-bold tracking-wider text-slate-600 uppercase";

export default function SettingsPage() {
  const { toast, showToast, clearToast } = useToast();
  const [form, setForm] = useState<SchoolSettings>(defaultSettings);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    async function loadSettings() {
      try {
        const snap = await getDoc(doc(db, "settings", "sekolah"));
        if (snap.exists()) {
          setForm({
            ...defaultSettings,
            ...(snap.data() as Partial<SchoolSettings>),
          });
        }
      } catch (err) {
        console.error(err);
        showToast("error", "Gagal memuat profil sekolah dari Firestore.");
      } finally {
        setLoading(false);
      }
    }

    loadSettings();
  }, [showToast]);

  const handleChange = (field: keyof SchoolSettings, value: string) => {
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

    setSaving(true);
    showToast("loading", "Menyimpan profil sekolah dan periode aktif...");
    try {
      await setDoc(doc(db, "settings", "sekolah"), {
        ...form,
        namaSekolah: form.namaSekolah.trim(),
        npsn: form.npsn.trim(),
        tahunAjaran: form.tahunAjaran.trim(),
      });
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
                  Identitas & Pimpinan
                </h3>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className={labelCls}>
                    Nama Sekolah <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="UPTD SDN BATES 3"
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
                    placeholder="8 digit NPSN"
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
              </div>
            </section>

            {/* Alamat Sekolah */}
            <section className="glass-card rounded-[24px] p-5 sm:p-6">
              <div className="mb-5 flex items-center gap-2.5 border-b border-slate-200/60 pb-3.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-blue-600 text-white shadow-sm">
                  <MapPin className="h-4 w-4" />
                </div>
                <h3 className="text-sm font-bold tracking-tight text-slate-900">
                  Alamat Sekolah
                </h3>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="md:col-span-2">
                  <label className={labelCls}>Alamat Jalan</label>
                  <input
                    type="text"
                    placeholder="Jl. Raya ..."
                    value={form.alamat}
                    onChange={(e) => handleChange("alamat", e.target.value)}
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>Desa / Kelurahan</label>
                  <input
                    type="text"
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
                    value={form.kecamatan}
                    onChange={(e) => handleChange("kecamatan", e.target.value)}
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>Kabupaten / Kota</label>
                  <input
                    type="text"
                    value={form.kabupatenKota}
                    onChange={(e) =>
                      handleChange("kabupatenKota", e.target.value)
                    }
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>Provinsi & Kode Pos</label>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      placeholder="Provinsi"
                      value={form.provinsi}
                      onChange={(e) => handleChange("provinsi", e.target.value)}
                      className={`${inputCls} col-span-2`}
                    />
                    <input
                      type="text"
                      placeholder="Pos"
                      value={form.kodePos}
                      onChange={(e) => handleChange("kodePos", e.target.value)}
                      className={`${inputCls} font-mono`}
                    />
                  </div>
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
                  Periode Aktif & Tanggal Rapor
                </h3>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className={labelCls}>
                    Tahun Ajaran <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="2026/2027"
                    value={form.tahunAjaran}
                    onChange={(e) =>
                      handleChange("tahunAjaran", e.target.value)
                    }
                    className={inputCls}
                    required
                  />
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
                    placeholder="Sumenep"
                    value={form.tempatRapor}
                    onChange={(e) =>
                      handleChange("tempatRapor", e.target.value)
                    }
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>Tanggal Rapor</label>
                  <input
                    type="date"
                    value={form.tanggalRapor}
                    onChange={(e) =>
                      handleChange("tanggalRapor", e.target.value)
                    }
                    className={inputCls}
                  />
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
