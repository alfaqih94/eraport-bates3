"use client";

import {
  useEffect,
  useState,
  useRef,
  useMemo,
  useCallback,
  FormEvent,
} from "react";
import Link from "next/link";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import ProtectedRoute from "@/components/ProtectedRoute";
import DashboardLayout from "@/components/DashboardLayout";
import FloatingToast, { useToast } from "@/components/FloatingToast";
import ConfirmModal, { useConfirm } from "@/components/ConfirmModal";
import { cleanTPText, sortTPs } from "@/lib/grades";
import {
  getAllowedClassesForTeacher,
  getAllowedSubjectsForTeacher,
  sortSubjects,
} from "@/lib/teaching";
import {
  ClassData,
  LearningObjective,
  SchoolSettings,
  Semester,
  SubjectData,
} from "@/types";
import {
  Plus,
  Pencil,
  Trash2,
  X,
  Loader2,
  AlertCircle,
  BookOpen,
  Sparkles,
  ArrowRight,
  Lock,
  Calendar,
} from "lucide-react";

function getFaseLabel(tingkat: number): string {
  if (tingkat <= 2) return "Fase A";
  if (tingkat <= 4) return "Fase B";
  return "Fase C";
}

const inputCls =
  "w-full rounded-xl border border-slate-200/90 bg-white/85 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-[inset_0_1px_2px_rgba(15,23,42,0.03)] transition focus:border-blue-500/50 focus:bg-white focus:ring-2 focus:ring-blue-600/20 focus:outline-none disabled:bg-slate-100/80 disabled:text-slate-500";

const primaryBtnCls =
  "inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-slate-900 via-blue-900 to-blue-800 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_10px_22px_-10px_rgba(15,23,42,0.5),inset_0_1px_0_rgba(255,255,255,0.2)] transition hover:from-slate-800 hover:via-blue-800 hover:to-blue-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer";

export default function TujuanPembelajaranPage() {
  const { profile } = useAuth();
  const { toast, showToast, clearToast } = useToast();
  const { confirmState, confirm, closeConfirm } = useConfirm();
  const showToastRef = useRef(showToast);
  useEffect(() => {
    showToastRef.current = showToast;
  }, [showToast]);

  const [settings, setSettings] = useState<SchoolSettings | null>(null);
  const [classes, setClasses] = useState<ClassData[]>([]);
  const [subjects, setSubjects] = useState<SubjectData[]>([]);
  const [initLoading, setInitLoading] = useState(true);

  const [tingkat, setTingkat] = useState<number>(1);
  const [semester, setSemester] = useState<Semester>("Ganjil");
  const [subjectId, setSubjectId] = useState<string>("");

  const [tps, setTps] = useState<LearningObjective[]>([]);
  const [loadingTP, setLoadingTP] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTP, setEditingTP] = useState<LearningObjective | null>(null);
  const [kodeTP, setKodeTP] = useState("");
  const [deskripsiTP, setDeskripsiTP] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    async function init() {
      try {
        const [settingsSnap, subjectsSnap, classesSnap] = await Promise.all([
          getDoc(doc(db, "settings", "sekolah")),
          getDocs(collection(db, "subjects")),
          getDocs(collection(db, "classes")),
        ]);

        if (settingsSnap.exists()) {
          const s = settingsSnap.data() as SchoolSettings;
          setSettings(s);
          setSemester(s.semester || "Ganjil");
        }

        const classList: ClassData[] = classesSnap.docs.map((d) => ({
          ...(d.data() as Omit<ClassData, "id">),
          id: d.id,
        }));
        setClasses(classList);

        const subjectList: SubjectData[] = sortSubjects(
          subjectsSnap.docs.map((d) => ({
            ...(d.data() as Omit<SubjectData, "id">),
            id: d.id,
          })),
        );
        setSubjects(subjectList);
      } catch (err) {
        console.error(err);
        showToastRef.current(
          "error",
          "Gagal memuat data mata pelajaran dan pengaturan sekolah.",
        );
      } finally {
        setInitLoading(false);
      }
    }

    init();
  }, []);

  const allowedClasses = useMemo(
    () => getAllowedClassesForTeacher(profile, classes),
    [profile, classes],
  );

  const allowedTingkatList = useMemo(() => {
    const unique = Array.from(new Set(allowedClasses.map((c) => c.tingkat)));
    return unique.sort((a, b) => a - b);
  }, [allowedClasses]);

  useEffect(() => {
    if (initLoading || allowedTingkatList.length === 0) return;
    if (!allowedTingkatList.includes(tingkat)) {
      const ownClass = profile?.waliKelasId
        ? allowedClasses.find((c) => c.id === profile.waliKelasId)
        : null;
      setTingkat(ownClass ? ownClass.tingkat : allowedTingkatList[0]);
    }
  }, [
    initLoading,
    allowedTingkatList,
    tingkat,
    allowedClasses,
    profile?.waliKelasId,
  ]);

  const availableSubjects = useMemo(() => {
    const classesInTingkat = allowedClasses.filter(
      (c) => c.tingkat === tingkat,
    );
    const allowedSubjIds = new Set<string>();
    for (const cls of classesInTingkat) {
      for (const subj of getAllowedSubjectsForTeacher(
        profile,
        cls.id,
        subjects,
        classes,
      )) {
        allowedSubjIds.add(subj.id);
      }
    }
    return sortSubjects(subjects.filter((s) => allowedSubjIds.has(s.id)));
  }, [allowedClasses, tingkat, profile, subjects, classes]);

  useEffect(() => {
    if (initLoading) return;
    if (availableSubjects.length === 0) {
      setSubjectId("");
      return;
    }
    const stillValid = availableSubjects.some((m) => m.id === subjectId);
    if (!stillValid) {
      setSubjectId(availableSubjects[0].id);
    }
  }, [availableSubjects, subjectId, initLoading]);

  const isSelectionAllowed = useMemo(
    () =>
      allowedTingkatList.includes(tingkat) &&
      availableSubjects.some((m) => m.id === subjectId),
    [allowedTingkatList, tingkat, availableSubjects, subjectId],
  );

  const fetchTPs = useCallback(async () => {
    if (!subjectId || !isSelectionAllowed) {
      setTps([]);
      return;
    }
    setLoadingTP(true);
    try {
      const q = query(
        collection(db, "learning_objectives"),
        where("subjectId", "==", subjectId),
        where("tingkat", "==", tingkat),
        where("semester", "==", semester),
      );
      const snap = await getDocs(q);
      const list: LearningObjective[] = snap.docs.map((d) => ({
        ...(d.data() as Omit<LearningObjective, "id">),
        id: d.id,
      }));
      setTps(sortTPs(list));
    } catch (err) {
      console.error(err);
      showToastRef.current("error", "Gagal memuat daftar Tujuan Pembelajaran.");
    } finally {
      setLoadingTP(false);
    }
  }, [subjectId, tingkat, semester, isSelectionAllowed]);

  useEffect(() => {
    if (!initLoading) {
      fetchTPs();
    }
  }, [initLoading, fetchTPs]);

  const selectedSubject = useMemo(
    () => subjects.find((s) => s.id === subjectId) || null,
    [subjects, subjectId],
  );

  const suggestNextCode = () => {
    let maxNum = 0;
    for (const tp of tps) {
      const m = tp.kodeTP.match(/(\d+)/);
      if (m) {
        const n = Number(m[1]);
        if (n > maxNum) maxNum = n;
      }
    }
    return `TP.${maxNum + 1}`;
  };

  const openCreateModal = () => {
    if (!isSelectionAllowed) {
      showToast(
        "error",
        "Anda tidak memiliki penugasan mengajar untuk kombinasi kelas dan mata pelajaran ini.",
      );
      return;
    }
    setEditingTP(null);
    setKodeTP(suggestNextCode());
    setDeskripsiTP("");
    setModalError(null);
    setModalOpen(true);
  };

  const openEditModal = (tp: LearningObjective) => {
    setEditingTP(tp);
    setKodeTP(tp.kodeTP);
    setDeskripsiTP(tp.deskripsiTP);
    setModalError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setModalError(null);

    if (!isSelectionAllowed) {
      setModalError(
        "Anda tidak memiliki penugasan mengajar untuk kelas dan mata pelajaran ini.",
      );
      return;
    }

    const cleanKode = kodeTP.trim().toUpperCase();
    const cleanDesc = deskripsiTP.trim();

    if (!cleanKode || !cleanDesc) {
      setModalError("Kode TP dan Deskripsi wajib diisi.");
      return;
    }

    const dup = tps.find(
      (item) =>
        item.id !== editingTP?.id && item.kodeTP.toUpperCase() === cleanKode,
    );
    if (dup) {
      setModalError(`Kode "${cleanKode}" sudah digunakan pada kombinasi ini.`);
      return;
    }

    setSubmitting(true);
    showToast(
      "loading",
      editingTP ? `Memperbarui ${cleanKode}...` : `Menyimpan ${cleanKode}...`,
    );

    try {
      if (editingTP) {
        await updateDoc(doc(db, "learning_objectives", editingTP.id), {
          kodeTP: cleanKode,
          deskripsiTP: cleanDesc,
        });
        setModalOpen(false);
        showToast("success", `${cleanKode} berhasil diperbarui.`);
      } else {
        await addDoc(collection(db, "learning_objectives"), {
          subjectId,
          tingkat,
          semester,
          kodeTP: cleanKode,
          deskripsiTP: cleanDesc,
          createdBy: profile?.uid || "",
        });
        setModalOpen(false);
        showToast("success", `${cleanKode} berhasil ditambahkan.`);
      }

      await fetchTPs();
    } catch (err) {
      console.error(err);
      const errMsg = "Gagal menyimpan Tujuan Pembelajaran. Coba lagi.";
      setModalError(errMsg);
      showToast("error", errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (tp: LearningObjective) => {
    if (!isSelectionAllowed) return;
    const ok = await confirm({
      title: "Hapus Tujuan Pembelajaran",
      message:
        "Tujuan Pembelajaran ini akan dihapus permanen. Tindakan ini tidak dapat dibatalkan.",
      itemLabel: `${selectedSubject?.namaMapel || "Tujuan Pembelajaran"} • Kelas ${tingkat} • Sem ${semester}`,
      itemName: `${tp.kodeTP} — ${tp.deskripsiTP}`,
      note: "Skor terkait tidak lagi dihitung ke rata-rata TP.",
      confirmLabel: "Ya, Hapus TP",
      cancelLabel: "Batal",
      variant: "danger",
    });
    if (!ok) return;

    showToast("loading", `Menghapus ${tp.kodeTP}...`);
    try {
      await deleteDoc(doc(db, "learning_objectives", tp.id));
      showToast("success", `${tp.kodeTP} berhasil dihapus.`);
      await fetchTPs();
    } catch (err) {
      console.error(err);
      showToast("error", "Gagal menghapus Tujuan Pembelajaran.");
    }
  };

  const previewClean = cleanTPText(deskripsiTP);

  return (
    <ProtectedRoute allowedRoles={["guru"]}>
      <>
        <DashboardLayout title="Tujuan Pembelajaran (TP)">
          {initLoading ? (
            <div className="glass-card flex items-center justify-center gap-2.5 rounded-[24px] p-14 text-sm text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin text-blue-700" />
              <span>Memuat mata pelajaran...</span>
            </div>
          ) : subjects.length === 0 ? (
            <div className="glass-card mx-auto mt-8 flex max-w-md flex-col items-center gap-3 rounded-[24px] p-8 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-600">
                <AlertCircle className="h-6 w-6" />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                Mata Pelajaran Belum Tersedia
              </h2>
              <p className="text-xs text-slate-500">
                Hubungi Administrator sekolah untuk menambahkan data mapel.
              </p>
            </div>
          ) : allowedClasses.length === 0 ? (
            <div className="glass-card mx-auto mt-8 flex max-w-md flex-col items-center gap-3 rounded-[24px] p-8 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-600">
                <Lock className="h-6 w-6" />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                Penugasan Mengajar Belum Diatur
              </h2>
              <p className="text-xs text-slate-500">
                Hubungi operator sekolah untuk melengkapi penugasan di menu Data
                Guru.
              </p>
            </div>
          ) : (
            <>
              {/* Filter Glass Card */}
              <section className="glass-card mb-5 rounded-[24px] p-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {settings?.tahunAjaran && (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/85 bg-white/75 px-3 py-1 text-[11px] font-semibold text-slate-700 shadow-sm">
                        <Calendar className="h-3.5 w-3.5 text-blue-700" />
                        TA {settings.tahunAjaran} • Sem {settings.semester}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/70 bg-emerald-50/75 px-3 py-1 text-[11px] font-semibold text-emerald-700">
                      <Lock className="h-3 w-3" />
                      Sesuai Penugasan
                    </span>
                  </div>

                  <span className="rounded-full bg-gradient-to-r from-slate-900 to-blue-800 px-3 py-1 text-[11px] font-bold text-white shadow-sm">
                    {tps.length} TP
                  </span>
                </div>

                <div className="grid grid-cols-1 items-end gap-3.5 md:grid-cols-12">
                  <div className="md:col-span-3">
                    <label className="mb-1.5 block text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                      Tingkat Kelas
                    </label>
                    <select
                      value={tingkat}
                      onChange={(e) => setTingkat(Number(e.target.value))}
                      className={inputCls}
                    >
                      {allowedTingkatList.map((t) => (
                        <option key={t} value={t}>
                          Kelas {t} ({getFaseLabel(t)})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-3">
                    <label className="mb-1.5 block text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                      Semester
                    </label>
                    <select
                      value={semester}
                      onChange={(e) => setSemester(e.target.value as Semester)}
                      className={inputCls}
                    >
                      <option value="Ganjil">Ganjil (Semester 1)</option>
                      <option value="Genap">Genap (Semester 2)</option>
                    </select>
                  </div>

                  <div className="md:col-span-4">
                    <label className="mb-1.5 block text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                      Mata Pelajaran
                    </label>
                    <select
                      value={subjectId}
                      onChange={(e) => setSubjectId(e.target.value)}
                      disabled={availableSubjects.length === 0}
                      className={inputCls}
                    >
                      {availableSubjects.length === 0 ? (
                        <option value="">
                          Tidak ada mapel di Kelas {tingkat}
                        </option>
                      ) : (
                        availableSubjects.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.namaMapel}
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <div className="md:col-span-2">
                    <button
                      type="button"
                      onClick={openCreateModal}
                      disabled={!isSelectionAllowed}
                      className={`${primaryBtnCls} w-full`}
                    >
                      <Plus className="h-4 w-4" />
                      <span>Tambah TP</span>
                    </button>
                  </div>
                </div>
              </section>

              {/* Daftar TP */}
              <section className="glass-card overflow-hidden rounded-[24px]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/60 bg-white/55 px-5 py-3.5">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-slate-900 to-blue-800 text-white shadow-sm">
                      <BookOpen className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="truncate text-sm font-bold text-slate-900">
                        {selectedSubject?.namaMapel || "Mata Pelajaran"}
                      </h2>
                      <p className="text-[11px] font-medium text-slate-500">
                        Kelas {tingkat} • {getFaseLabel(tingkat)} • Semester{" "}
                        {semester}
                      </p>
                    </div>
                  </div>
                </div>

                {loadingTP ? (
                  <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
                    <Loader2 className="h-5 w-5 animate-spin text-blue-700" />
                    <span>Memuat daftar TP...</span>
                  </div>
                ) : tps.length === 0 ? (
                  <div className="flex flex-col items-center gap-3 p-12 text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/80 text-slate-400 ring-1 ring-slate-200/80">
                      <BookOpen className="h-6 w-6" />
                    </div>
                    <p className="text-sm font-semibold text-slate-700">
                      Belum ada TP
                    </p>
                    <button
                      type="button"
                      onClick={openCreateModal}
                      disabled={!isSelectionAllowed}
                      className={primaryBtnCls}
                    >
                      <Plus className="h-4 w-4" />
                      <span>Tambah TP Pertama</span>
                    </button>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-slate-200/60 bg-white/45 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                        <tr>
                          <th className="w-28 px-5 py-3">Kode</th>
                          <th className="px-4 py-3">Deskripsi TP</th>
                          <th className="px-4 py-3">Pratinjau Narasi Rapor</th>
                          <th className="w-28 px-5 py-3 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/50">
                        {tps.map((tp) => (
                          <tr
                            key={tp.id}
                            className="transition hover:bg-white/65"
                          >
                            <td className="px-5 py-3.5 align-top">
                              <span className="inline-flex rounded-lg border border-blue-200/80 bg-blue-50/90 px-2.5 py-1 font-mono text-xs font-bold text-blue-800">
                                {tp.kodeTP}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 align-top font-medium text-slate-800">
                              {tp.deskripsiTP}
                            </td>
                            <td className="px-4 py-3.5 align-top text-xs text-slate-500 italic">
                              &ldquo;Menunjukkan penguasaan yang baik dalam{" "}
                              {cleanTPText(tp.deskripsiTP)}.&rdquo;
                            </td>
                            <td className="px-5 py-3.5 align-top">
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditModal(tp)}
                                  title="Edit TP"
                                  aria-label={`Edit ${tp.kodeTP}`}
                                  className="cursor-pointer rounded-xl p-2 text-slate-500 transition hover:bg-blue-50 hover:text-blue-700"
                                >
                                  <Pencil className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDelete(tp)}
                                  title="Hapus TP"
                                  aria-label={`Hapus ${tp.kodeTP}`}
                                  className="cursor-pointer rounded-xl p-2 text-slate-500 transition hover:bg-red-50 hover:text-red-600"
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

              {tps.length > 0 && (
                <div className="mt-4 flex justify-end">
                  <Link
                    href="/guru/nilai"
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md transition hover:from-emerald-500 hover:to-teal-500"
                  >
                    <span>Lanjut ke Input Nilai</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              )}
            </>
          )}

          {/* Modal Tambah / Edit TP */}
          {modalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm">
              <div className="w-full max-w-lg overflow-hidden rounded-[26px] border border-white/90 bg-white/95 shadow-2xl backdrop-blur-2xl">
                <div className="flex items-center justify-between border-b border-slate-200/70 px-6 py-4">
                  <h3 className="text-base font-bold text-slate-900">
                    {editingTP
                      ? `Edit ${editingTP.kodeTP}`
                      : "Tambah Tujuan Pembelajaran"}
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

                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200/70 bg-slate-50/80 px-3.5 py-2.5 text-xs">
                    <span className="font-bold text-slate-900">
                      {selectedSubject?.namaMapel}
                    </span>
                    <span className="text-slate-300">•</span>
                    <span className="rounded-md bg-blue-100/80 px-2 py-0.5 font-semibold text-blue-800">
                      Kelas {tingkat} ({getFaseLabel(tingkat)})
                    </span>
                    <span className="rounded-md bg-slate-200/70 px-2 py-0.5 font-semibold text-slate-700">
                      Sem {semester}
                    </span>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                      Kode TP <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="TP.1"
                      value={kodeTP}
                      onChange={(e) => setKodeTP(e.target.value)}
                      className={`${inputCls} font-mono uppercase`}
                      required
                    />
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label className="text-xs font-bold tracking-wide text-slate-700 uppercase">
                        Deskripsi TP <span className="text-red-500">*</span>
                      </label>
                      <span className="text-[11px] font-medium text-slate-400">
                        {deskripsiTP.trim().length} karakter
                      </span>
                    </div>
                    <textarea
                      rows={3}
                      placeholder="Memahami konsep pecahan sederhana dan membandingkan nilainya"
                      value={deskripsiTP}
                      onChange={(e) => setDeskripsiTP(e.target.value)}
                      className={inputCls}
                      required
                    />
                  </div>

                  {previewClean && (
                    <div className="space-y-2 rounded-2xl border border-blue-200/70 bg-blue-50/70 p-3.5 text-xs">
                      <p className="flex items-center gap-1.5 font-bold text-blue-900">
                        <Sparkles className="h-3.5 w-3.5" />
                        Pratinjau Otomatis
                      </p>
                      <div className="space-y-1.5 text-slate-700">
                        <p className="flex items-start gap-2">
                          <span className="mt-0.5 shrink-0 rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                            Tinggi
                          </span>
                          <span>
                            &ldquo;Menunjukkan penguasaan yang baik dalam{" "}
                            {previewClean}.&rdquo;
                          </span>
                        </p>
                        <p className="flex items-start gap-2">
                          <span className="mt-0.5 shrink-0 rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">
                            Rendah
                          </span>
                          <span>
                            &ldquo;Perlu bimbingan dan pendampingan dalam{" "}
                            {previewClean}.&rdquo;
                          </span>
                        </p>
                      </div>
                    </div>
                  )}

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
                      <span>
                        {editingTP ? "Simpan Perubahan" : "Simpan TP"}
                      </span>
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
