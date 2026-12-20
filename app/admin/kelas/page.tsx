"use client";

import {
  useEffect,
  useState,
  useRef,
  useMemo,
  useCallback,
  FormEvent,
} from "react";
import { collection, doc, getDocs, writeBatch } from "firebase/firestore";
import { db } from "@/lib/firebase";
import ProtectedRoute from "@/components/ProtectedRoute";
import DashboardLayout from "@/components/DashboardLayout";
import FloatingToast, { useToast } from "@/components/FloatingToast";
import ConfirmModal, { useConfirm } from "@/components/ConfirmModal";
import { ClassData, FaseSD, UserProfile } from "@/types";
import {
  Plus,
  Pencil,
  Trash2,
  X,
  Loader2,
  AlertCircle,
  School,
  Users,
  UserCheck,
} from "lucide-react";

function getFaseFromTingkat(tingkat: number): FaseSD {
  if (tingkat <= 2) return "A";
  if (tingkat <= 4) return "B";
  return "C";
}

function getFaseBadgeStyle(fase: FaseSD): string {
  if (fase === "A") return "bg-sky-50 text-sky-700 border-sky-200/80";
  if (fase === "B") return "bg-indigo-50 text-indigo-700 border-indigo-200/80";
  return "bg-emerald-50 text-emerald-700 border-emerald-200/80";
}

const inputCls =
  "w-full rounded-xl border border-slate-200/90 bg-white/85 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-[inset_0_1px_2px_rgba(15,23,42,0.03)] transition focus:border-blue-500/50 focus:bg-white focus:ring-2 focus:ring-blue-600/20 focus:outline-none";

const primaryBtnCls =
  "inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-slate-900 via-blue-900 to-blue-800 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_10px_22px_-10px_rgba(15,23,42,0.5),inset_0_1px_0_rgba(255,255,255,0.2)] transition hover:from-slate-800 hover:via-blue-800 hover:to-blue-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer";

export default function KelasPage() {
  const { toast, showToast, clearToast } = useToast();
  const { confirmState, confirm, closeConfirm } = useConfirm();
  const showToastRef = useRef(showToast);
  useEffect(() => {
    showToastRef.current = showToast;
  }, [showToast]);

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
  const [modalError, setModalError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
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
      showToastRef.current("error", "Gagal memuat data kelas.");
    }
  }, []);

  useEffect(() => {
    async function init() {
      await fetchData();
      setLoading(false);
    }
    init();
  }, [fetchData]);

  const guruMap = useMemo(
    () => new Map(gurus.map((g) => [g.uid, g.nama])),
    [gurus],
  );

  const summary = useMemo(() => {
    const waliCount = classes.filter(
      (c) => c.waliKelasId && guruMap.has(c.waliKelasId),
    ).length;
    const totalStudents = Object.values(studentCounts).reduce(
      (sum, n) => sum + n,
      0,
    );
    return { waliCount, totalStudents };
  }, [classes, guruMap, studentCounts]);

  const openCreateModal = () => {
    setEditingClass(null);
    setNamaKelas("");
    setTingkat(1);
    setWaliKelasId("");
    setModalError(null);
    setModalOpen(true);
  };

  const openEditModal = (cls: ClassData) => {
    setEditingClass(cls);
    setNamaKelas(cls.namaKelas);
    setTingkat(cls.tingkat);
    setWaliKelasId(cls.waliKelasId || "");
    setModalError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setModalError(null);

    const cleanName = namaKelas.trim();
    if (!cleanName) {
      setModalError("Nama kelas wajib diisi.");
      return;
    }

    const dupName = classes.find(
      (c) =>
        c.id !== editingClass?.id &&
        c.namaKelas.toLowerCase() === cleanName.toLowerCase(),
    );
    if (dupName) {
      setModalError(`Nama kelas "${cleanName}" sudah ada.`);
      return;
    }

    const selectedWali = waliKelasId || null;
    if (selectedWali) {
      const dupWali = classes.find(
        (c) => c.id !== editingClass?.id && c.waliKelasId === selectedWali,
      );
      if (dupWali) {
        setModalError(
          `Guru tersebut sudah menjadi wali kelas ${dupWali.namaKelas}.`,
        );
        return;
      }
    }

    setSubmitting(true);
    showToast(
      "loading",
      editingClass
        ? `Memperbarui kelas ${cleanName}...`
        : `Menyimpan kelas ${cleanName}...`,
    );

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

        if (
          editingClass.waliKelasId &&
          editingClass.waliKelasId !== selectedWali
        ) {
          batch.update(doc(db, "users", editingClass.waliKelasId), {
            waliKelasId: null,
          });
        }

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
      showToast(
        "success",
        editingClass
          ? `Kelas ${cleanName} berhasil diperbarui.`
          : `Kelas ${cleanName} berhasil ditambahkan.`,
      );
      await fetchData();
    } catch (err) {
      console.error(err);
      const errMsg = "Gagal menyimpan data kelas.";
      setModalError(errMsg);
      showToast("error", errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (cls: ClassData) => {
    const count = studentCounts[cls.id] || 0;
    if (count > 0) {
      showToast(
        "error",
        `Kelas ${cls.namaKelas} masih memiliki ${count} siswa.`,
      );
      return;
    }

    const waliNama = cls.waliKelasId ? guruMap.get(cls.waliKelasId) : null;
    const ok = await confirm({
      title: "Hapus Data Kelas",
      message:
        "Kelas ini akan dihapus dari daftar kelas aktif. Tindakan ini tidak dapat dibatalkan.",
      itemLabel: "Kelas yang akan dihapus",
      itemName: waliNama
        ? `Kelas ${cls.namaKelas} (Fase ${cls.fase}) • Wali: ${waliNama}`
        : `Kelas ${cls.namaKelas} (Fase ${cls.fase})`,
      note: cls.waliKelasId
        ? "Penugasan wali kelas pada akun guru terkait akan otomatis dilepas."
        : "Pastikan kelas ini sudah tidak digunakan pada data penilaian atau penugasan.",
      confirmLabel: "Ya, Hapus Kelas",
      cancelLabel: "Batal",
      variant: "danger",
    });
    if (!ok) return;

    showToast("loading", `Menghapus kelas ${cls.namaKelas}...`);
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, "classes", cls.id));
      if (cls.waliKelasId) {
        batch.update(doc(db, "users", cls.waliKelasId), {
          waliKelasId: null,
        });
      }
      await batch.commit();
      showToast("success", `Kelas ${cls.namaKelas} berhasil dihapus.`);
      await fetchData();
    } catch (err) {
      console.error(err);
      showToast("error", "Gagal menghapus kelas.");
    }
  };

  return (
    <ProtectedRoute allowedRoles={["admin"]}>
      <>
        <DashboardLayout title="Data Kelas & Wali Kelas">
          {/* Toolbar & KPI Chips */}
          <section className="glass-card mb-5 flex flex-col justify-between gap-3 rounded-[24px] p-4 sm:flex-row sm:items-center">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/85 bg-white/75 px-3 py-1.5 text-xs font-bold text-slate-800 shadow-sm">
                <School className="h-3.5 w-3.5 text-blue-700" />
                {classes.length} Kelas
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/70 bg-emerald-50/80 px-3 py-1.5 text-xs font-bold text-emerald-700">
                <UserCheck className="h-3.5 w-3.5" />
                {summary.waliCount}/{classes.length} Wali
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200/70 bg-indigo-50/80 px-3 py-1.5 text-xs font-bold text-indigo-700">
                <Users className="h-3.5 w-3.5" />
                {summary.totalStudents} Siswa
              </span>
            </div>

            <button
              type="button"
              onClick={openCreateModal}
              className={`${primaryBtnCls} shrink-0`}
            >
              <Plus className="h-4 w-4" />
              <span>Tambah Kelas</span>
            </button>
          </section>

          {/* Tabel Kelas */}
          <section className="glass-card overflow-hidden rounded-[24px]">
            {loading ? (
              <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
                <Loader2 className="h-5 w-5 animate-spin text-blue-700" />
                <span>Memuat data kelas...</span>
              </div>
            ) : classes.length === 0 ? (
              <div className="flex flex-col items-center gap-3 p-12 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/80 text-slate-400 ring-1 ring-slate-200/80">
                  <School className="h-6 w-6" />
                </div>
                <p className="text-sm font-semibold text-slate-700">
                  Belum ada kelas
                </p>
                <button
                  type="button"
                  onClick={openCreateModal}
                  className={primaryBtnCls}
                >
                  <Plus className="h-4 w-4" />
                  <span>Tambah Kelas</span>
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200/60 bg-white/45 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                    <tr>
                      <th className="px-5 py-3.5">Nama Kelas</th>
                      <th className="px-4 py-3.5">Tingkat</th>
                      <th className="px-4 py-3.5">Fase</th>
                      <th className="px-4 py-3.5">Wali Kelas</th>
                      <th className="px-4 py-3.5">Siswa</th>
                      <th className="px-5 py-3.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/50">
                    {classes.map((cls) => {
                      const waliNama = cls.waliKelasId
                        ? guruMap.get(cls.waliKelasId)
                        : null;
                      return (
                        <tr
                          key={cls.id}
                          className="transition hover:bg-white/65"
                        >
                          <td className="px-5 py-3.5">
                            <span className="inline-flex h-8 min-w-8 items-center justify-center rounded-xl bg-gradient-to-br from-slate-900 to-blue-800 px-2.5 text-xs font-bold text-white shadow-sm">
                              {cls.namaKelas}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 font-medium text-slate-700">
                            Kelas {cls.tingkat}
                          </td>
                          <td className="px-4 py-3.5">
                            <span
                              className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-bold ${getFaseBadgeStyle(
                                cls.fase,
                              )}`}
                            >
                              Fase {cls.fase}
                            </span>
                          </td>
                          <td className="px-4 py-3.5">
                            {waliNama ? (
                              <span className="font-semibold text-slate-800">
                                {waliNama}
                              </span>
                            ) : (
                              <span className="inline-flex rounded-full bg-slate-200/70 px-2.5 py-0.5 text-[11px] font-semibold text-slate-500">
                                Kosong
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3.5">
                            <span className="inline-flex items-center gap-1 rounded-full bg-white/80 px-2.5 py-0.5 text-xs font-bold text-slate-700 ring-1 ring-slate-200/80">
                              <Users className="h-3 w-3 text-slate-400" />
                              {studentCounts[cls.id] || 0}
                            </span>
                          </td>
                          <td className="px-5 py-3.5">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => openEditModal(cls)}
                                className="cursor-pointer rounded-xl p-2 text-slate-500 transition hover:bg-blue-50 hover:text-blue-700"
                                title="Edit Kelas"
                                aria-label={`Edit ${cls.namaKelas}`}
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDelete(cls)}
                                className="cursor-pointer rounded-xl p-2 text-slate-500 transition hover:bg-red-50 hover:text-red-600"
                                title="Hapus Kelas"
                                aria-label={`Hapus ${cls.namaKelas}`}
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Modal Tambah / Edit Kelas */}
          {modalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm">
              <div className="w-full max-w-md overflow-hidden rounded-[26px] border border-white/90 bg-white/95 shadow-2xl backdrop-blur-2xl">
                <div className="flex items-center justify-between border-b border-slate-200/70 px-6 py-4">
                  <h3 className="text-base font-bold text-slate-900">
                    {editingClass ? "Edit Kelas" : "Tambah Kelas Baru"}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="cursor-pointer rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4 p-6">
                  {modalError && (
                    <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50/90 p-3 text-xs font-medium text-red-700">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{modalError}</span>
                    </div>
                  )}

                  <div>
                    <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                      Nama Kelas <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="1A, 4B, atau Kelas 1"
                      value={namaKelas}
                      onChange={(e) => setNamaKelas(e.target.value)}
                      className={inputCls}
                      required
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                        Tingkat
                      </label>
                      <select
                        value={tingkat}
                        onChange={(e) => setTingkat(Number(e.target.value))}
                        className={inputCls}
                      >
                        {[1, 2, 3, 4, 5, 6].map((t) => (
                          <option key={t} value={t}>
                            Kelas {t}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                        Fase
                      </label>
                      <div
                        className={`flex h-[42px] items-center justify-center rounded-xl border text-sm font-bold ${getFaseBadgeStyle(
                          getFaseFromTingkat(tingkat),
                        )}`}
                      >
                        Fase {getFaseFromTingkat(tingkat)}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                      Wali Kelas
                    </label>
                    <select
                      value={waliKelasId}
                      onChange={(e) => setWaliKelasId(e.target.value)}
                      className={inputCls}
                    >
                      <option value="">-- Kosong --</option>
                      {gurus.map((g) => {
                        const usedBy = classes.find(
                          (c) =>
                            c.id !== editingClass?.id &&
                            c.waliKelasId === g.uid,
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

                  <div className="flex justify-end gap-2 border-t border-slate-200/60 pt-3">
                    <button
                      type="button"
                      onClick={() => setModalOpen(false)}
                      className="cursor-pointer rounded-xl px-4 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-100"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className={primaryBtnCls}
                    >
                      {submitting && (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      )}
                      <span>Simpan</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </DashboardLayout>

        <FloatingToast toast={toast} onClose={clearToast} />
        <ConfirmModal state={confirmState} onClose={closeConfirm} />
      </>
    </ProtectedRoute>
  );
}
