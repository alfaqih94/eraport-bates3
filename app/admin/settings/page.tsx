"use client";

import { useEffect, useState, FormEvent } from "react";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import ProtectedRoute from "@/components/ProtectedRoute";
import DashboardLayout from "@/components/DashboardLayout";
import { SchoolSettings, Semester } from "@/types";
import {
  Save,
  Loader2,
  CheckCircle2,
  AlertCircle,
  School,
  Calendar,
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

export default function SettingsPage() {
  const [form, setForm] = useState<SchoolSettings>(defaultSettings);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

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
        setStatus({
          type: "error",
          text: "Gagal memuat profil sekolah dari Firestore.",
        });
      } finally {
        setLoading(false);
      }
    }

    loadSettings();
  }, []);

  const handleChange = (field: keyof SchoolSettings, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (status) setStatus(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setStatus(null);

    if (!form.namaSekolah.trim() || !form.tahunAjaran.trim()) {
      setStatus({
        type: "error",
        text: "Nama Sekolah dan Tahun Ajaran wajib diisi.",
      });
      return;
    }

    setSaving(true);
    try {
      await setDoc(doc(db, "settings", "sekolah"), {
        ...form,
        namaSekolah: form.namaSekolah.trim(),
        npsn: form.npsn.trim(),
        tahunAjaran: form.tahunAjaran.trim(),
      });
      setStatus({
        type: "success",
        text: "Profil sekolah dan pengaturan tahun ajaran berhasil disimpan.",
      });
    } catch (err) {
      console.error(err);
      setStatus({
        type: "error",
        text: "Gagal menyimpan data. Periksa koneksi internet Anda.",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <ProtectedRoute allowedRoles={["admin"]}>
      <DashboardLayout title="Profil Sekolah & Tahun Ajaran">
        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 flex items-center justify-center gap-3 text-slate-500">
            <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
            <span className="text-sm">Memuat pengaturan sekolah...</span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            {status && (
              <div
                className={`rounded-xl p-4 border flex items-start gap-2.5 text-sm ${
                  status.type === "success"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                    : "bg-red-50 border-red-200 text-red-700"
                }`}
              >
                {status.type === "success" ? (
                  <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                )}
                <span>{status.text}</span>
              </div>
            )}

            {/* Identitas Sekolah */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6">
              <div className="flex items-center gap-2.5 mb-5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
                  <School className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-semibold text-slate-800">
                    Identitas Sekolah
                  </h2>
                  <p className="text-xs text-slate-500">
                    Digunakan pada kop surat dan lembar identitas rapor.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Nama Sekolah <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: SDN Batang-Batang Daya III"
                    value={form.namaSekolah}
                    onChange={(e) =>
                      handleChange("namaSekolah", e.target.value)
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    NPSN
                  </label>
                  <input
                    type="text"
                    placeholder="8 digit NPSN"
                    value={form.npsn}
                    onChange={(e) => handleChange("npsn", e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Alamat Jalan
                  </label>
                  <input
                    type="text"
                    placeholder="Jl. Raya ..."
                    value={form.alamat}
                    onChange={(e) => handleChange("alamat", e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Desa / Kelurahan
                  </label>
                  <input
                    type="text"
                    value={form.desaKelurahan}
                    onChange={(e) =>
                      handleChange("desaKelurahan", e.target.value)
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Kecamatan
                  </label>
                  <input
                    type="text"
                    value={form.kecamatan}
                    onChange={(e) => handleChange("kecamatan", e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Kabupaten / Kota
                  </label>
                  <input
                    type="text"
                    value={form.kabupatenKota}
                    onChange={(e) =>
                      handleChange("kabupatenKota", e.target.value)
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Provinsi & Kode Pos
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      placeholder="Provinsi"
                      value={form.provinsi}
                      onChange={(e) => handleChange("provinsi", e.target.value)}
                      className="col-span-2 px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <input
                      type="text"
                      placeholder="Kode Pos"
                      value={form.kodePos}
                      onChange={(e) => handleChange("kodePos", e.target.value)}
                      className="px-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Nama Kepala Sekolah
                  </label>
                  <input
                    type="text"
                    placeholder="Lengkap dengan gelar"
                    value={form.kepalaSekolah}
                    onChange={(e) =>
                      handleChange("kepalaSekolah", e.target.value)
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    NIP Kepala Sekolah
                  </label>
                  <input
                    type="text"
                    placeholder="Kosongkan atau isi - jika non-PNS"
                    value={form.nipKepsek}
                    onChange={(e) => handleChange("nipKepsek", e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            </div>

            {/* Tahun Ajaran & Rapor */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6">
              <div className="flex items-center gap-2.5 mb-5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <Calendar className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-semibold text-slate-800">
                    Periode Aktif & Tanggal Rapor
                  </h2>
                  <p className="text-xs text-slate-500">
                    Menentukan semester penilaian yang sedang berjalan.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Tahun Ajaran Aktif <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: 2026/2027"
                    value={form.tahunAjaran}
                    onChange={(e) =>
                      handleChange("tahunAjaran", e.target.value)
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Semester Aktif
                  </label>
                  <select
                    value={form.semester}
                    onChange={(e) =>
                      handleChange("semester", e.target.value as Semester)
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="Ganjil">Ganjil (Semester 1)</option>
                    <option value="Genap">Genap (Semester 2)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Tempat Penetapan Rapor
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: Sumenep"
                    value={form.tempatRapor}
                    onChange={(e) =>
                      handleChange("tempatRapor", e.target.value)
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Tanggal Pembagian Rapor
                  </label>
                  <input
                    type="date"
                    value={form.tanggalRapor}
                    onChange={(e) =>
                      handleChange("tanggalRapor", e.target.value)
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white font-semibold px-6 py-2.5 rounded-xl text-sm flex items-center gap-2 transition shadow-sm cursor-pointer disabled:cursor-not-allowed"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Simpan Pengaturan</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </DashboardLayout>
    </ProtectedRoute>
  );
}
