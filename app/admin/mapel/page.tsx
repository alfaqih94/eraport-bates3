"use client";

import { useEffect, useState, FormEvent } from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import ProtectedRoute from "@/components/ProtectedRoute";
import DashboardLayout from "@/components/DashboardLayout";
import { SubjectData, SubjectGroup } from "@/types";
import {
  Plus,
  Pencil,
  Trash2,
  X,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Sparkles,
} from "lucide-react";

const TEMPLATE_MAPEL: Omit<SubjectData, "id">[] = [
  {
    kodeMapel: "PAI",
    namaMapel: "Pendidikan Agama dan Budi Pekerti",
    kelompok: "Wajib",
    tingkatList: [1, 2, 3, 4, 5, 6],
    urutan: 1,
  },
  {
    kodeMapel: "PP",
    namaMapel: "Pendidikan Pancasila",
    kelompok: "Wajib",
    tingkatList: [1, 2, 3, 4, 5, 6],
    urutan: 2,
  },
  {
    kodeMapel: "BIND",
    namaMapel: "Bahasa Indonesia",
    kelompok: "Wajib",
    tingkatList: [1, 2, 3, 4, 5, 6],
    urutan: 3,
  },
  {
    kodeMapel: "MTK",
    namaMapel: "Matematika",
    kelompok: "Wajib",
    tingkatList: [1, 2, 3, 4, 5, 6],
    urutan: 4,
  },
  {
    kodeMapel: "IPAS",
    namaMapel: "Ilmu Pengetahuan Alam dan Sosial (IPAS)",
    kelompok: "Wajib",
    tingkatList: [3, 4, 5, 6],
    urutan: 5,
  },
  {
    kodeMapel: "PJOK",
    namaMapel: "Pendidikan Jasmani, Olahraga, dan Kesehatan",
    kelompok: "Wajib",
    tingkatList: [1, 2, 3, 4, 5, 6],
    urutan: 6,
  },
  {
    kodeMapel: "SENI",
    namaMapel: "Seni dan Budaya",
    kelompok: "Wajib",
    tingkatList: [1, 2, 3, 4, 5, 6],
    urutan: 7,
  },
  {
    kodeMapel: "BING",
    namaMapel: "Bahasa Inggris",
    kelompok: "Wajib",
    tingkatList: [3, 4, 5, 6],
    urutan: 8,
  },
  {
    kodeMapel: "BD",
    namaMapel: "Bahasa Daerah",
    kelompok: "Muatan Lokal",
    tingkatList: [1, 2, 3, 4, 5, 6],
    urutan: 9,
  },
];

export default function MapelPage() {
  const [subjects, setSubjects] = useState<SubjectData[]>([]);
  const [loading, setLoading] = useState(true);
  const [importingTemplate, setImportingTemplate] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<SubjectData | null>(
    null,
  );
  const [kodeMapel, setKodeMapel] = useState("");
  const [namaMapel, setNamaMapel] = useState("");
  const [kelompok, setKelompok] = useState<SubjectGroup>("Wajib");
  const [tingkatList, setTingkatList] = useState<number[]>([1, 2, 3, 4, 5, 6]);
  const [urutan, setUrutan] = useState(1);
  const [submitting, setSubmitting] = useState(false);

  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const fetchData = async () => {
    try {
      const snap = await getDocs(collection(db, "subjects"));
      const list: SubjectData[] = snap.docs.map((d) => ({
        ...(d.data() as Omit<SubjectData, "id">),
        id: d.id,
      }));
      list.sort((a, b) => a.urutan - b.urutan);
      setSubjects(list);
    } catch (err) {
      console.error(err);
      setNotice({ type: "error", text: "Gagal memuat data mata pelajaran." });
    }
  };

  useEffect(() => {
    async function init() {
      await fetchData();
      setLoading(false);
    }
    init();
  }, []);

  const handleLoadTemplate = async () => {
    setNotice(null);
    setImportingTemplate(true);
    try {
      const existingCodes = new Set(
        subjects.map((s) => s.kodeMapel.toUpperCase()),
      );
      const toAdd = TEMPLATE_MAPEL.filter(
        (m) => !existingCodes.has(m.kodeMapel.toUpperCase()),
      );

      if (toAdd.length === 0) {
        setNotice({
          type: "success",
          text: "Semua mata pelajaran template SD sudah tersedia.",
        });
        return;
      }

      const batch = writeBatch(db);
      for (const item of toAdd) {
        const ref = doc(collection(db, "subjects"));
        batch.set(ref, item);
      }
      await batch.commit();

      setNotice({
        type: "success",
        text: `Berhasil menambahkan ${toAdd.length} mata pelajaran standar Kurikulum Merdeka SD.`,
      });
      await fetchData();
    } catch (err) {
      console.error(err);
      setNotice({ type: "error", text: "Gagal memuat template mapel." });
    } finally {
      setImportingTemplate(false);
    }
  };

  const openCreateModal = () => {
    setEditingSubject(null);
    setKodeMapel("");
    setNamaMapel("");
    setKelompok("Wajib");
    setTingkatList([1, 2, 3, 4, 5, 6]);
    setUrutan(subjects.length + 1);
    setNotice(null);
    setModalOpen(true);
  };

  const openEditModal = (sub: SubjectData) => {
    setEditingSubject(sub);
    setKodeMapel(sub.kodeMapel);
    setNamaMapel(sub.namaMapel);
    setKelompok(sub.kelompok);
    setTingkatList(sub.tingkatList || [1, 2, 3, 4, 5, 6]);
    setUrutan(sub.urutan);
    setNotice(null);
    setModalOpen(true);
  };

  const toggleTingkat = (t: number) => {
    setTingkatList((prev) =>
      prev.includes(t)
        ? prev.filter((item) => item !== t)
        : [...prev, t].sort((a, b) => a - b),
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);

    const cleanKode = kodeMapel.trim().toUpperCase();
    const cleanNama = namaMapel.trim();

    if (!cleanKode || !cleanNama) {
      setNotice({ type: "error", text: "Kode dan Nama mapel wajib diisi." });
      return;
    }

    if (tingkatList.length === 0) {
      setNotice({ type: "error", text: "Pilih minimal 1 tingkat kelas." });
      return;
    }

    const dup = subjects.find(
      (s) =>
        s.id !== editingSubject?.id && s.kodeMapel.toUpperCase() === cleanKode,
    );
    if (dup) {
      setNotice({
        type: "error",
        text: `Kode mapel "${cleanKode}" sudah digunakan.`,
      });
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        kodeMapel: cleanKode,
        namaMapel: cleanNama,
        kelompok,
        tingkatList: [...tingkatList].sort((a, b) => a - b),
        urutan: Number(urutan) || 1,
      };

      if (editingSubject) {
        await updateDoc(doc(db, "subjects", editingSubject.id), payload);
      } else {
        await addDoc(collection(db, "subjects"), payload);
      }

      setModalOpen(false);
      setNotice({
        type: "success",
        text: editingSubject
          ? `Mapel ${cleanNama} berhasil diperbarui.`
          : `Mapel ${cleanNama} berhasil ditambahkan.`,
      });
      await fetchData();
    } catch (err) {
      console.error(err);
      setNotice({ type: "error", text: "Gagal menyimpan mata pelajaran." });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (sub: SubjectData) => {
    if (!window.confirm(`Hapus mata pelajaran "${sub.namaMapel}"?`)) return;
    try {
      await deleteDoc(doc(db, "subjects", sub.id));
      setNotice({
        type: "success",
        text: `Mapel ${sub.namaMapel} berhasil dihapus.`,
      });
      await fetchData();
    } catch (err) {
      console.error(err);
      setNotice({ type: "error", text: "Gagal menghapus mata pelajaran." });
    }
  };

  return (
    <ProtectedRoute allowedRoles={["admin"]}>
      <DashboardLayout title="Data Mata Pelajaran">
        {notice && !modalOpen && (
          <div
            className={`mb-5 rounded-xl p-3.5 border flex items-start gap-2.5 text-sm ${
              notice.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                : "bg-red-50 border-red-200 text-red-700"
            }`}
          >
            {notice.type === "success" ? (
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            )}
            <span>{notice.text}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <p className="text-sm text-slate-500">
            Atur urutan tampil mata pelajaran pada lembar rapor dan tingkat
            kelasnya.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={handleLoadTemplate}
              disabled={importingTemplate}
              className="bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-semibold px-4 py-2 rounded-xl text-sm flex items-center gap-2 transition cursor-pointer disabled:opacity-60"
            >
              {importingTemplate ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>Muat Template Mapel SD</span>
            </button>
            <button
              onClick={openCreateModal}
              className="bg-blue-700 hover:bg-blue-800 text-white font-semibold px-4 py-2 rounded-xl text-sm flex items-center gap-2 transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Mapel</span>
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          {loading ? (
            <div className="p-12 flex items-center justify-center gap-2 text-slate-500 text-sm">
              <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
              <span>Memuat mata pelajaran...</span>
            </div>
          ) : subjects.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">
              Belum ada mata pelajaran. Klik{" "}
              <strong>Muat Template Mapel SD</strong> untuk mengisi daftar mapel
              standar secara otomatis.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 text-xs uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3 font-semibold w-16">Urut</th>
                    <th className="px-4 py-3 font-semibold">Kode</th>
                    <th className="px-4 py-3 font-semibold">
                      Nama Mata Pelajaran
                    </th>
                    <th className="px-4 py-3 font-semibold">Kelompok</th>
                    <th className="px-4 py-3 font-semibold">Tingkat Kelas</th>
                    <th className="px-4 py-3 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {subjects.map((sub) => (
                    <tr key={sub.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 text-slate-500 font-medium">
                        {sub.urutan}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-mono text-xs font-semibold bg-slate-100 text-slate-700 px-2 py-1 rounded-md">
                          {sub.kodeMapel}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-800">
                        {sub.namaMapel}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                            sub.kelompok === "Wajib"
                              ? "bg-blue-50 text-blue-700"
                              : "bg-amber-50 text-amber-700"
                          }`}
                        >
                          {sub.kelompok}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        Kelas {(sub.tingkatList || []).join(", ")}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => openEditModal(sub)}
                            className="p-2 text-slate-600 hover:bg-blue-50 hover:text-blue-700 rounded-lg cursor-pointer"
                            title="Edit Mapel"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(sub)}
                            className="p-2 text-slate-600 hover:bg-red-50 hover:text-red-600 rounded-lg cursor-pointer"
                            title="Hapus Mapel"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Modal */}
        {modalOpen && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 className="font-bold text-slate-800">
                  {editingSubject
                    ? "Edit Mata Pelajaran"
                    : "Tambah Mata Pelajaran"}
                </h3>
                <button
                  onClick={() => setModalOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="p-6 space-y-4">
                {notice && (
                  <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{notice.text}</span>
                  </div>
                )}

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Kode <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="MTK"
                      value={kodeMapel}
                      onChange={(e) => setKodeMapel(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-blue-500"
                      required
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Kelompok
                    </label>
                    <select
                      value={kelompok}
                      onChange={(e) =>
                        setKelompok(e.target.value as SubjectGroup)
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      <option value="Wajib">Wajib</option>
                      <option value="Muatan Lokal">Muatan Lokal</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Nama Mata Pelajaran <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: Bahasa Madura"
                    value={namaMapel}
                    onChange={(e) => setNamaMapel(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Urutan di Rapor
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={urutan}
                    onChange={(e) => setUrutan(Number(e.target.value))}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">
                    Diberikan pada Tingkat Kelas
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {[1, 2, 3, 4, 5, 6].map((t) => {
                      const active = tingkatList.includes(t);
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => toggleTingkat(t)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                            active
                              ? "bg-blue-700 border-blue-700 text-white"
                              : "bg-white border-slate-300 text-slate-600 hover:bg-slate-50"
                          }`}
                        >
                          Kelas {t}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white font-semibold px-5 py-2 rounded-xl text-sm flex items-center gap-2 cursor-pointer"
                  >
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>Simpan</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </DashboardLayout>
    </ProtectedRoute>
  );
}
