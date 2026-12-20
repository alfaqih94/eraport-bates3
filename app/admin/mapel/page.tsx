"use client";

import {
  useEffect,
  useState,
  useRef,
  useMemo,
  useCallback,
  FormEvent,
} from "react";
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
import FloatingToast, { useToast } from "@/components/FloatingToast";
import ConfirmModal, { useConfirm } from "@/components/ConfirmModal";
import { SubjectData, SubjectGroup } from "@/types";
import {
  Plus,
  Pencil,
  Trash2,
  X,
  Loader2,
  AlertCircle,
  Sparkles,
  BookOpen,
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

const inputCls =
  "w-full rounded-xl border border-slate-200/90 bg-white/85 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-[inset_0_1px_2px_rgba(15,23,42,0.03)] transition focus:border-blue-500/50 focus:bg-white focus:ring-2 focus:ring-blue-600/20 focus:outline-none";

const primaryBtnCls =
  "inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-slate-900 via-blue-900 to-blue-800 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_10px_22px_-10px_rgba(15,23,42,0.5),inset_0_1px_0_rgba(255,255,255,0.2)] transition hover:from-slate-800 hover:via-blue-800 hover:to-blue-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer";

export default function MapelPage() {
  const { toast, showToast, clearToast } = useToast();
  const { confirmState, confirm, closeConfirm } = useConfirm();
  const showToastRef = useRef(showToast);
  useEffect(() => {
    showToastRef.current = showToast;
  }, [showToast]);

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
  const [modalError, setModalError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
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
      showToastRef.current("error", "Gagal memuat data mata pelajaran.");
    }
  }, []);

  useEffect(() => {
    async function init() {
      await fetchData();
      setLoading(false);
    }
    init();
  }, [fetchData]);

  const counts = useMemo(() => {
    const wajib = subjects.filter((s) => s.kelompok === "Wajib").length;
    const mulok = subjects.length - wajib;
    return { wajib, mulok };
  }, [subjects]);

  const handleLoadTemplate = async () => {
    setImportingTemplate(true);
    showToast("loading", "Memeriksa dan menambahkan template mapel SD...");
    try {
      const existingCodes = new Set(
        subjects.map((s) => s.kodeMapel.toUpperCase()),
      );
      const toAdd = TEMPLATE_MAPEL.filter(
        (m) => !existingCodes.has(m.kodeMapel.toUpperCase()),
      );

      if (toAdd.length === 0) {
        showToast(
          "success",
          "Semua mata pelajaran template SD sudah tersedia.",
        );
        return;
      }

      const batch = writeBatch(db);
      for (const item of toAdd) {
        const ref = doc(collection(db, "subjects"));
        batch.set(ref, item);
      }
      await batch.commit();

      showToast(
        "success",
        `${toAdd.length} mata pelajaran template SD berhasil ditambahkan.`,
      );
      await fetchData();
    } catch (err) {
      console.error(err);
      showToast("error", "Gagal memuat template mapel.");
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
    setModalError(null);
    setModalOpen(true);
  };

  const openEditModal = (sub: SubjectData) => {
    setEditingSubject(sub);
    setKodeMapel(sub.kodeMapel);
    setNamaMapel(sub.namaMapel);
    setKelompok(sub.kelompok);
    setTingkatList(sub.tingkatList || [1, 2, 3, 4, 5, 6]);
    setUrutan(sub.urutan);
    setModalError(null);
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
    setModalError(null);

    const cleanKode = kodeMapel.trim().toUpperCase();
    const cleanNama = namaMapel.trim();

    if (!cleanKode || !cleanNama) {
      setModalError("Kode dan Nama mapel wajib diisi.");
      return;
    }

    if (tingkatList.length === 0) {
      setModalError("Pilih minimal 1 tingkat kelas.");
      return;
    }

    const dup = subjects.find(
      (s) =>
        s.id !== editingSubject?.id && s.kodeMapel.toUpperCase() === cleanKode,
    );
    if (dup) {
      setModalError(`Kode mapel "${cleanKode}" sudah digunakan.`);
      return;
    }

    setSubmitting(true);
    showToast(
      "loading",
      editingSubject
        ? `Memperbarui mapel ${cleanNama}...`
        : `Menyimpan mapel ${cleanNama}...`,
    );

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
      showToast(
        "success",
        editingSubject
          ? `Mapel ${cleanNama} berhasil diperbarui.`
          : `Mapel ${cleanNama} berhasil ditambahkan.`,
      );
      await fetchData();
    } catch (err) {
      console.error(err);
      const errMsg = "Gagal menyimpan mata pelajaran.";
      setModalError(errMsg);
      showToast("error", errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (sub: SubjectData) => {
    const sortedTingkat = [...(sub.tingkatList || [])].sort((a, b) => a - b);
    const tingkatText =
      sortedTingkat.length > 0
        ? `Kelas ${sortedTingkat.join(", ")}`
        : "Semua tingkat";

    const ok = await confirm({
      title: "Hapus Mata Pelajaran",
      message:
        "Mata pelajaran ini akan dihapus permanen dari daftar mapel. Tindakan ini tidak dapat dibatalkan.",
      itemLabel: "Mapel yang akan dihapus",
      itemName: `${sub.kodeMapel} — ${sub.namaMapel}`,
      note: `Kelompok ${sub.kelompok} • ${tingkatText}. Periksa kembali apakah masih ada TP, penugasan guru, atau nilai yang mengacu pada mata pelajaran ini.`,
      confirmLabel: "Ya, Hapus Mapel",
      cancelLabel: "Batal",
      variant: "danger",
    });
    if (!ok) return;

    showToast("loading", `Menghapus mapel ${sub.namaMapel}...`);
    try {
      await deleteDoc(doc(db, "subjects", sub.id));
      showToast("success", `Mapel ${sub.namaMapel} berhasil dihapus.`);
      await fetchData();
    } catch (err) {
      console.error(err);
      showToast("error", "Gagal menghapus mata pelajaran.");
    }
  };

  return (
    <ProtectedRoute allowedRoles={["admin"]}>
      <>
        <DashboardLayout title="Data Mata Pelajaran">
          {/* Toolbar & KPI Chips */}
          <section className="glass-card mb-5 flex flex-col justify-between gap-3 rounded-[24px] p-4 sm:flex-row sm:items-center">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/85 bg-white/75 px-3 py-1.5 text-xs font-bold text-slate-800 shadow-sm">
                <BookOpen className="h-3.5 w-3.5 text-blue-700" />
                {subjects.length} Mapel
              </span>
              <span className="rounded-full border border-blue-200/70 bg-blue-50/80 px-3 py-1.5 text-xs font-bold text-blue-700">
                {counts.wajib} Wajib
              </span>
              <span className="rounded-full border border-amber-200/70 bg-amber-50/80 px-3 py-1.5 text-xs font-bold text-amber-700">
                {counts.mulok} Mulok
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleLoadTemplate}
                disabled={importingTemplate}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-200/80 bg-emerald-50/85 px-4 py-2.5 text-sm font-semibold text-emerald-700 transition hover:bg-emerald-100/90 disabled:opacity-60"
              >
                {importingTemplate ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                <span>Template Mapel SD</span>
              </button>
              <button
                type="button"
                onClick={openCreateModal}
                className={primaryBtnCls}
              >
                <Plus className="h-4 w-4" />
                <span>Tambah Mapel</span>
              </button>
            </div>
          </section>

          {/* Tabel Mapel */}
          <section className="glass-card overflow-hidden rounded-[24px]">
            {loading ? (
              <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
                <Loader2 className="h-5 w-5 animate-spin text-blue-700" />
                <span>Memuat mata pelajaran...</span>
              </div>
            ) : subjects.length === 0 ? (
              <div className="flex flex-col items-center gap-3 p-12 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/80 text-slate-400 ring-1 ring-slate-200/80">
                  <BookOpen className="h-6 w-6" />
                </div>
                <p className="text-sm font-semibold text-slate-700">
                  Belum ada mata pelajaran
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleLoadTemplate}
                    disabled={importingTemplate}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:from-emerald-500 hover:to-teal-500"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>Muat Template SD</span>
                  </button>
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className={primaryBtnCls}
                  >
                    <Plus className="h-4 w-4" />
                    <span>Tambah Manual</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200/60 bg-white/45 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                    <tr>
                      <th className="w-16 px-5 py-3.5">No</th>
                      <th className="px-4 py-3.5">Kode</th>
                      <th className="px-4 py-3.5">Mata Pelajaran</th>
                      <th className="px-4 py-3.5">Kelompok</th>
                      <th className="px-4 py-3.5">Tingkat (1–6)</th>
                      <th className="px-5 py-3.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/50">
                    {subjects.map((sub) => (
                      <tr key={sub.id} className="transition hover:bg-white/65">
                        <td className="px-5 py-3.5 font-mono text-xs font-bold text-slate-400">
                          {String(sub.urutan).padStart(2, "0")}
                        </td>
                        <td className="px-4 py-3.5">
                          <span className="inline-flex rounded-lg border border-slate-200/80 bg-white/90 px-2 py-0.5 font-mono text-xs font-bold text-slate-700 shadow-sm">
                            {sub.kodeMapel}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 font-semibold text-slate-800">
                          {sub.namaMapel}
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                              sub.kelompok === "Wajib"
                                ? "border-blue-200/80 bg-blue-50 text-blue-700"
                                : "border-amber-200/80 bg-amber-50 text-amber-700"
                            }`}
                          >
                            {sub.kelompok}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-1">
                            {[1, 2, 3, 4, 5, 6].map((t) => {
                              const active = (sub.tingkatList || []).includes(
                                t,
                              );
                              return (
                                <span
                                  key={t}
                                  className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold ${
                                    active
                                      ? "bg-gradient-to-br from-slate-900 to-blue-800 text-white shadow-sm"
                                      : "bg-slate-200/65 text-slate-400"
                                  }`}
                                >
                                  {t}
                                </span>
                              );
                            })}
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(sub)}
                              className="cursor-pointer rounded-xl p-2 text-slate-500 transition hover:bg-blue-50 hover:text-blue-700"
                              title="Edit Mapel"
                              aria-label={`Edit ${sub.namaMapel}`}
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDelete(sub)}
                              className="cursor-pointer rounded-xl p-2 text-slate-500 transition hover:bg-red-50 hover:text-red-600"
                              title="Hapus Mapel"
                              aria-label={`Hapus ${sub.namaMapel}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Modal Tambah / Edit Mapel */}
          {modalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm">
              <div className="w-full max-w-md overflow-hidden rounded-[26px] border border-white/90 bg-white/95 shadow-2xl backdrop-blur-2xl">
                <div className="flex items-center justify-between border-b border-slate-200/70 px-6 py-4">
                  <h3 className="text-base font-bold text-slate-900">
                    {editingSubject
                      ? "Edit Mata Pelajaran"
                      : "Tambah Mata Pelajaran"}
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

                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                        Kode <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        placeholder="MTK"
                        value={kodeMapel}
                        onChange={(e) => setKodeMapel(e.target.value)}
                        className={`${inputCls} font-mono uppercase`}
                        required
                      />
                    </div>
                    <div className="col-span-2">
                      <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                        Kelompok
                      </label>
                      <select
                        value={kelompok}
                        onChange={(e) =>
                          setKelompok(e.target.value as SubjectGroup)
                        }
                        className={inputCls}
                      >
                        <option value="Wajib">Wajib</option>
                        <option value="Muatan Lokal">Muatan Lokal</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                      Nama Mapel <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="Bahasa Madura"
                      value={namaMapel}
                      onChange={(e) => setNamaMapel(e.target.value)}
                      className={inputCls}
                      required
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                      Urutan di Rapor
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={urutan}
                      onChange={(e) => setUrutan(Number(e.target.value))}
                      className={inputCls}
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                      Tingkat Kelas
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {[1, 2, 3, 4, 5, 6].map((t) => {
                        const active = tingkatList.includes(t);
                        return (
                          <button
                            key={t}
                            type="button"
                            onClick={() => toggleTingkat(t)}
                            className={`cursor-pointer rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                              active
                                ? "border-transparent bg-gradient-to-r from-slate-900 to-blue-800 text-white shadow-sm"
                                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            {t}
                          </button>
                        );
                      })}
                    </div>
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
