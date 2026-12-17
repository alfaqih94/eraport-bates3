"use client";

import { useEffect, useState, FormEvent } from "react";
import { collection, doc, getDocs, writeBatch } from "firebase/firestore";
import { db } from "@/lib/firebase";
import ProtectedRoute from "@/components/ProtectedRoute";
import DashboardLayout from "@/components/DashboardLayout";
import { ClassData, FaseSD, UserProfile } from "@/types";
import {
  Plus,
  Pencil,
  Trash2,
  X,
  Loader2,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";

function getFaseFromTingkat(tingkat: number): FaseSD {
  if (tingkat <= 2) return "A";
  if (tingkat <= 4) return "B";
  return "C";
}

export default function KelasPage() {
  const [classes, setClasses] = useState<ClassData[]>([]);
  const [gurus, setGurus] = useState<UserProfile[]>([]);
  const [studentCounts, setStudentCounts] = useState<Record<string, number>>(
    {},
  );
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<ClassData | null>(null);
  const [namaKelas, setNamaKelas] = useState("");
  const [tingkat, setTingkat] = useState(1);
  const [waliKelasId, setWaliKelasId] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const fetchData = async () => {
    try {
      const [classesSnap, usersSnap, studentsSnap] = await Promise.all([
        getDocs(collection(db, "classes")),
        getDocs(collection(db, "users")),
        getDocs(collection(db, "students")),
      ]);

      const classList: ClassData[] = classesSnap.docs.map((d) => ({
        ...(d.data() as Omit<ClassData, "id">),
        id: d.id,
      }));
      classList.sort((a, b) =>
        a.tingkat !== b.tingkat
          ? a.tingkat - b.tingkat
          : a.namaKelas.localeCompare(b.namaKelas),
      );

      const guruList: UserProfile[] = usersSnap.docs
        .map((d) => ({
          ...(d.data() as Omit<UserProfile, "uid">),
          uid: d.id,
        }))
        .filter((u) => u.role === "guru" && u.aktif !== false);
      guruList.sort((a, b) => a.nama.localeCompare(b.nama));

      const counts: Record<string, number> = {};
      studentsSnap.docs.forEach((d) => {
        const cid = d.data().classId as string | undefined;
        if (cid) counts[cid] = (counts[cid] || 0) + 1;
      });

      setClasses(classList);
      setGurus(guruList);
      setStudentCounts(counts);
    } catch (err) {
      console.error(err);
      setNotice({ type: "error", text: "Gagal memuat data kelas." });
    }
  };

  useEffect(() => {
    async function init() {
      await fetchData();
      setLoading(false);
    }
    init();
  }, []);

  const guruMap = new Map(gurus.map((g) => [g.uid, g.nama]));

  const openCreateModal = () => {
    setEditingClass(null);
    setNamaKelas("");
    setTingkat(1);
    setWaliKelasId("");
    setNotice(null);
    setModalOpen(true);
  };

  const openEditModal = (cls: ClassData) => {
    setEditingClass(cls);
    setNamaKelas(cls.namaKelas);
    setTingkat(cls.tingkat);
    setWaliKelasId(cls.waliKelasId || "");
    setNotice(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);

    const cleanName = namaKelas.trim();
    if (!cleanName) {
      setNotice({ type: "error", text: "Nama kelas wajib diisi." });
      return;
    }

    const dupName = classes.find(
      (c) =>
        c.id !== editingClass?.id &&
        c.namaKelas.toLowerCase() === cleanName.toLowerCase(),
    );
    if (dupName) {
      setNotice({
        type: "error",
        text: `Nama kelas "${cleanName}" sudah ada.`,
      });
      return;
    }

    const selectedWali = waliKelasId || null;
    if (selectedWali) {
      const dupWali = classes.find(
        (c) => c.id !== editingClass?.id && c.waliKelasId === selectedWali,
      );
      if (dupWali) {
        setNotice({
          type: "error",
          text: `Guru tersebut sudah menjadi wali kelas ${dupWali.namaKelas}. Kosongkan dulu di kelas tersebut jika ingin dipindahkan.`,
        });
        return;
      }
    }

    setSubmitting(true);
    try {
      const batch = writeBatch(db);
      const fase = getFaseFromTingkat(tingkat);

      if (editingClass) {
        const classRef = doc(db, "classes", editingClass.id);
        batch.update(classRef, {
          namaKelas: cleanName,
          tingkat,
          fase,
          waliKelasId: selectedWali,
        });

        // Lepas wali kelas lama jika diganti
        if (
          editingClass.waliKelasId &&
          editingClass.waliKelasId !== selectedWali
        ) {
          batch.update(doc(db, "users", editingClass.waliKelasId), {
            waliKelasId: null,
          });
        }

        // Pasang wali kelas baru
        if (selectedWali) {
          batch.update(doc(db, "users", selectedWali), {
            waliKelasId: editingClass.id,
          });
        }
      } else {
        const newClassRef = doc(collection(db, "classes"));
        batch.set(newClassRef, {
          namaKelas: cleanName,
          tingkat,
          fase,
          waliKelasId: selectedWali,
        });

        if (selectedWali) {
          batch.update(doc(db, "users", selectedWali), {
            waliKelasId: newClassRef.id,
          });
        }
      }

      await batch.commit();
      setModalOpen(false);
      setNotice({
        type: "success",
        text: editingClass
          ? `Kelas ${cleanName} berhasil diperbarui.`
          : `Kelas ${cleanName} berhasil ditambahkan.`,
      });
      await fetchData();
    } catch (err) {
      console.error(err);
      setNotice({ type: "error", text: "Gagal menyimpan data kelas." });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (cls: ClassData) => {
    const count = studentCounts[cls.id] || 0;
    if (count > 0) {
      setNotice({
        type: "error",
        text: `Kelas ${cls.namaKelas} tidak dapat dihapus karena masih memiliki ${count} siswa. Pindahkan atau hapus siswanya terlebih dahulu.`,
      });
      return;
    }

    if (!window.confirm(`Hapus kelas "${cls.namaKelas}"?`)) return;

    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, "classes", cls.id));
      if (cls.waliKelasId) {
        batch.update(doc(db, "users", cls.waliKelasId), {
          waliKelasId: null,
        });
      }
      await batch.commit();
      setNotice({
        type: "success",
        text: `Kelas ${cls.namaKelas} berhasil dihapus.`,
      });
      await fetchData();
    } catch (err) {
      console.error(err);
      setNotice({ type: "error", text: "Gagal menghapus kelas." });
    }
  };

  return (
    <ProtectedRoute allowedRoles={["admin"]}>
      <DashboardLayout title="Data Kelas & Wali Kelas">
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
            Kelola rombongan belajar (Kelas 1–6). Fase Kurikulum Merdeka terisi
            otomatis.
          </p>
          <button
            onClick={openCreateModal}
            className="bg-blue-700 hover:bg-blue-800 text-white font-semibold px-4 py-2 rounded-xl text-sm flex items-center justify-center gap-2 transition cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Kelas</span>
          </button>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          {loading ? (
            <div className="p-12 flex items-center justify-center gap-2 text-slate-500 text-sm">
              <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
              <span>Memuat data kelas...</span>
            </div>
          ) : classes.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">
              Belum ada data kelas. Klik <strong>Tambah Kelas</strong> untuk
              memulai (contoh: 1A, 2A, ..., 6A).
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 text-xs uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Nama Kelas</th>
                    <th className="px-4 py-3 font-semibold">Tingkat</th>
                    <th className="px-4 py-3 font-semibold">Fase</th>
                    <th className="px-4 py-3 font-semibold">Wali Kelas</th>
                    <th className="px-4 py-3 font-semibold">Jumlah Siswa</th>
                    <th className="px-4 py-3 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {classes.map((cls) => (
                    <tr key={cls.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-bold text-slate-800">
                        {cls.namaKelas}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        Kelas {cls.tingkat}
                      </td>
                      <td className="px-4 py-3">
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700">
                          Fase {cls.fase}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {cls.waliKelasId && guruMap.get(cls.waliKelasId) ? (
                          guruMap.get(cls.waliKelasId)
                        ) : (
                          <span className="text-slate-400 italic text-xs">
                            Belum ditentukan
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {studentCounts[cls.id] || 0} siswa
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => openEditModal(cls)}
                            className="p-2 text-slate-600 hover:bg-blue-50 hover:text-blue-700 rounded-lg cursor-pointer"
                            title="Edit Kelas"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(cls)}
                            className="p-2 text-slate-600 hover:bg-red-50 hover:text-red-600 rounded-lg cursor-pointer"
                            title="Hapus Kelas"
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
                  {editingClass ? "Edit Kelas" : "Tambah Kelas Baru"}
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

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Nama Kelas <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: 1A, 4B, atau Kelas 1"
                    value={namaKelas}
                    onChange={(e) => setNamaKelas(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Tingkat
                    </label>
                    <select
                      value={tingkat}
                      onChange={(e) => setTingkat(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      {[1, 2, 3, 4, 5, 6].map((t) => (
                        <option key={t} value={t}>
                          Kelas {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Fase (Otomatis)
                    </label>
                    <div className="px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold text-blue-700">
                      Fase {getFaseFromTingkat(tingkat)}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Wali Kelas (Opsional)
                  </label>
                  <select
                    value={waliKelasId}
                    onChange={(e) => setWaliKelasId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="">-- Belum ditentukan --</option>
                    {gurus.map((g) => {
                      const usedBy = classes.find(
                        (c) =>
                          c.id !== editingClass?.id && c.waliKelasId === g.uid,
                      );
                      return (
                        <option key={g.uid} value={g.uid}>
                          {g.nama}
                          {usedBy ? ` (Wali ${usedBy.namaKelas})` : ""}
                        </option>
                      );
                    })}
                  </select>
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
