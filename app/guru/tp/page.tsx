"use client";

import { useEffect, useState, useMemo, useCallback, FormEvent } from "react";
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
  CheckCircle2,
  AlertCircle,
  BookOpen,
  Sparkles,
  ArrowRight,
  Lock,
} from "lucide-react";

function getFaseLabel(tingkat: number): string {
  if (tingkat <= 2) return "Fase A";
  if (tingkat <= 4) return "Fase B";
  return "Fase C";
}

export default function TujuanPembelajaranPage() {
  const { profile } = useAuth();

  const [settings, setSettings] = useState<SchoolSettings | null>(null);
  const [classes, setClasses] = useState<ClassData[]>([]);
  const [subjects, setSubjects] = useState<SubjectData[]>([]);
  const [initLoading, setInitLoading] = useState(true);

  const [tingkat, setTingkat] = useState<number>(1);
  const [semester, setSemester] = useState<Semester>("Ganjil");
  const [subjectId, setSubjectId] = useState<string>("");

  const [tps, setTps] = useState<LearningObjective[]>([]);
  const [loadingTP, setLoadingTP] = useState(false);

  // State Modal Tambah / Edit TP
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTP, setEditingTP] = useState<LearningObjective | null>(null);
  const [kodeTP, setKodeTP] = useState("");
  const [deskripsiTP, setDeskripsiTP] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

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
        setNotice({
          type: "error",
          text: "Gagal memuat data mata pelajaran dan pengaturan sekolah.",
        });
      } finally {
        setInitLoading(false);
      }
    }

    init();
  }, []);

  // Kelas yang diampu guru sesuai penugasan Admin
  const allowedClasses = useMemo(
    () => getAllowedClassesForTeacher(profile, classes),
    [profile, classes],
  );

  // Tingkat unik yang diampu (mis. Guru Kelas 4 -> [4], Guru Agama 1-6 -> [1,2,3,4,5,6])
  const allowedTingkatList = useMemo(() => {
    const unique = Array.from(new Set(allowedClasses.map((c) => c.tingkat)));
    return unique.sort((a, b) => a - b);
  }, [allowedClasses]);

  // Sinkronkan tingkat terpilih agar selalu berada di dalam penugasan guru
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

  // Gabungkan mapel yang diizinkan pada seluruh kelas di tingkat terpilih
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

  // Pastikan subjectId selalu valid saat tingkat berubah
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
      setNotice({
        type: "error",
        text: "Gagal memuat daftar Tujuan Pembelajaran.",
      });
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
      setNotice({
        type: "error",
        text: "Anda tidak memiliki penugasan mengajar untuk kombinasi kelas dan mata pelajaran ini.",
      });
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
    setNotice(null);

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
      setModalError(
        `Kode "${cleanKode}" sudah digunakan pada mapel dan tingkat ini.`,
      );
      return;
    }

    setSubmitting(true);
    try {
      if (editingTP) {
        await updateDoc(doc(db, "learning_objectives", editingTP.id), {
          kodeTP: cleanKode,
          deskripsiTP: cleanDesc,
        });
        setNotice({
          type: "success",
          text: `${cleanKode} berhasil diperbarui.`,
        });
      } else {
        await addDoc(collection(db, "learning_objectives"), {
          subjectId,
          tingkat,
          semester,
          kodeTP: cleanKode,
          deskripsiTP: cleanDesc,
          createdBy: profile?.uid || "",
        });
        setNotice({
          type: "success",
          text: `${cleanKode} berhasil ditambahkan.`,
        });
      }

      setModalOpen(false);
      await fetchTPs();
    } catch (err) {
      console.error(err);
      setModalError("Gagal menyimpan Tujuan Pembelajaran. Coba lagi.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (tp: LearningObjective) => {
    if (!isSelectionAllowed) return;
    const ok = window.confirm(
      `Hapus ${tp.kodeTP}?\n\nCatatan: Jika TP ini sudah pernah diberi nilai pada menu Input Nilai, skornya tidak lagi dihitung ke rata-rata TP.`,
    );
    if (!ok) return;

    setNotice(null);
    try {
      await deleteDoc(doc(db, "learning_objectives", tp.id));
      setNotice({
        type: "success",
        text: `${tp.kodeTP} berhasil dihapus.`,
      });
      await fetchTPs();
    } catch (err) {
      console.error(err);
      setNotice({
        type: "error",
        text: "Gagal menghapus Tujuan Pembelajaran.",
      });
    }
  };

  const previewClean = cleanTPText(deskripsiTP);

  return (
    <ProtectedRoute allowedRoles={["guru"]}>
      <DashboardLayout title="Tujuan Pembelajaran (TP)">
        {notice && (
          <div
            className={`mb-5 rounded-xl p-3.5 border flex items-start justify-between gap-2 text-sm ${
              notice.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-red-50 border-red-200 text-red-700"
            }`}
          >
            <div className="flex items-start gap-2.5">
              {notice.type === "success" ? (
                <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-600" />
              ) : (
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-600" />
              )}
              <span>{notice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {initLoading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 flex items-center justify-center gap-2 text-slate-500 text-sm">
            <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
            <span>Memuat mata pelajaran...</span>
          </div>
        ) : subjects.length === 0 ? (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-6 text-amber-800 text-sm flex items-start gap-3">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-amber-600" />
            <div>
              <p className="font-semibold">
                Data Mata Pelajaran belum tersedia
              </p>
              <p className="mt-1">
                Minta Administrator menambahkan Mata Pelajaran terlebih dahulu
                di menu <strong>Mata Pelajaran</strong> (Panel Admin).
              </p>
            </div>
          </div>
        ) : allowedClasses.length === 0 ? (
          <div className="mx-auto mt-10 max-w-lg rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center text-slate-900">
            <Lock className="mx-auto mb-3 h-10 w-10 text-amber-600" />
            <h2 className="text-lg font-bold">
              Penugasan Mengajar Belum Diatur
            </h2>
            <p className="mt-2 text-sm text-slate-700">
              Admin/Operator belum mengatur kelas dan mata pelajaran yang Anda
              ampu. Silakan hubungi operator sekolah untuk melengkapi pengaturan
              di menu <strong>Data Guru</strong>.
            </p>
          </div>
        ) : (
          <>
            {/* Filter Tingkat, Semester, dan Mapel */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 mb-5">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                    Tingkat Kelas
                  </label>
                  <select
                    value={tingkat}
                    onChange={(e) => setTingkat(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {allowedTingkatList.map((t) => (
                      <option key={t} value={t}>
                        Kelas {t} ({getFaseLabel(t)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                    Semester
                  </label>
                  <select
                    value={semester}
                    onChange={(e) => setSemester(e.target.value as Semester)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="Ganjil">Ganjil (Semester 1)</option>
                    <option value="Genap">Genap (Semester 2)</option>
                  </select>
                </div>

                <div className="md:col-span-4">
                  <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                    Mata Pelajaran
                  </label>
                  <select
                    value={subjectId}
                    onChange={(e) => setSubjectId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    disabled={availableSubjects.length === 0}
                  >
                    {availableSubjects.length === 0 ? (
                      <option value="">
                        Tidak ada mapel yang diampu di Kelas {tingkat}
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
                    onClick={openCreateModal}
                    disabled={!isSelectionAllowed}
                    className="w-full bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 text-white font-semibold px-4 py-2.5 rounded-xl text-sm flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Tambah TP</span>
                  </button>
                </div>
              </div>

              {settings && (
                <p className="text-xs text-slate-500 mt-3">
                  Periode aktif sekolah:{" "}
                  <strong className="text-slate-700">
                    TA {settings.tahunAjaran} • Semester {settings.semester}
                  </strong>
                  . Pilihan tingkat & mapel disesuaikan otomatis dengan
                  penugasan mengajar Anda.
                </p>
              )}
            </div>

            {/* Tabel TP */}
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-blue-700" />
                  <h2 className="font-semibold text-slate-800 text-sm">
                    {selectedSubject?.namaMapel || "Mata Pelajaran"} — Kelas{" "}
                    {tingkat} ({getFaseLabel(tingkat)}) • Semester {semester}
                  </h2>
                </div>
                <span className="text-xs font-medium bg-blue-50 text-blue-700 px-2.5 py-0.5 rounded-full">
                  {tps.length} TP
                </span>
              </div>

              {loadingTP ? (
                <div className="p-12 flex items-center justify-center gap-2 text-slate-500 text-sm">
                  <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                  <span>Memuat daftar TP...</span>
                </div>
              ) : tps.length === 0 ? (
                <div className="p-12 text-center space-y-2">
                  <p className="text-sm font-medium text-slate-700">
                    Belum ada Tujuan Pembelajaran untuk kombinasi ini.
                  </p>
                  <p className="text-xs text-slate-500">
                    Klik tombol <strong>Tambah TP</strong> di atas untuk
                    menambahkan lingkup materi yang akan dinilai pada rapor.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50/70 text-slate-600 border-b border-slate-200 text-xs uppercase tracking-wider">
                      <tr>
                        <th className="px-4 py-3 font-semibold w-28">Kode</th>
                        <th className="px-4 py-3 font-semibold">
                          Deskripsi Tujuan Pembelajaran
                        </th>
                        <th className="px-4 py-3 font-semibold">
                          Contoh Kalimat Rapor (Tertinggi)
                        </th>
                        <th className="px-4 py-3 font-semibold text-right w-28">
                          Aksi
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {tps.map((tp) => (
                        <tr key={tp.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 align-top">
                            <span className="font-mono text-xs font-bold bg-blue-50 text-blue-700 px-2.5 py-1 rounded-md">
                              {tp.kodeTP}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-800 align-top">
                            {tp.deskripsiTP}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-500 italic align-top">
                            &ldquo;Menunjukkan penguasaan yang baik dalam{" "}
                            {cleanTPText(tp.deskripsiTP)}.&rdquo;
                          </td>
                          <td className="px-4 py-3 align-top">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                onClick={() => openEditModal(tp)}
                                title="Edit TP"
                                className="p-2 text-slate-600 hover:bg-blue-50 hover:text-blue-700 rounded-lg transition cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => handleDelete(tp)}
                                title="Hapus TP"
                                className="p-2 text-slate-600 hover:bg-red-50 hover:text-red-600 rounded-lg transition cursor-pointer"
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

            {tps.length > 0 && (
              <div className="mt-4 flex justify-end">
                <Link
                  href="/guru/nilai"
                  className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-4 py-2 rounded-xl transition"
                >
                  <span>Lanjut ke Input Nilai</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            )}
          </>
        )}

        {/* Modal Tambah / Edit TP */}
        {modalOpen && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 className="font-bold text-slate-800">
                  {editingTP
                    ? `Edit ${editingTP.kodeTP}`
                    : "Tambah Tujuan Pembelajaran"}
                </h3>
                <button
                  onClick={() => setModalOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="p-6 space-y-4">
                {modalError && (
                  <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{modalError}</span>
                  </div>
                )}

                <div className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-600">
                  <strong>{selectedSubject?.namaMapel}</strong> • Kelas{" "}
                  {tingkat} ({getFaseLabel(tingkat)}) • Semester {semester}
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Kode TP <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: TP.1"
                    value={kodeTP}
                    onChange={(e) => setKodeTP(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-500 uppercase focus:outline-none focus:ring-2 focus:ring-blue-500"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Deskripsi Tujuan Pembelajaran{" "}
                    <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    rows={3}
                    placeholder="Contoh: Memahami konsep pecahan sederhana dan membandingkan nilainya"
                    value={deskripsiTP}
                    onChange={(e) => setDeskripsiTP(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    required
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Tips: Tulis ringkas dan spesifik (1 kompetensi). Awalan
                    &ldquo;Peserta didik mampu...&rdquo; akan dirapikan otomatis
                    saat dicetak.
                  </p>
                </div>

                {previewClean && (
                  <div className="bg-blue-50 border border-blue-200 rounded-xl p-3.5 text-xs space-y-1">
                    <p className="font-semibold text-blue-800 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Pratinjau Deskripsi Rapor Otomatis</span>
                    </p>
                    <p className="text-slate-700">
                      <span className="font-medium text-emerald-700">
                        Tertinggi:
                      </span>{" "}
                      &ldquo;Menunjukkan penguasaan yang baik dalam{" "}
                      {previewClean}.&rdquo;
                    </p>
                    <p className="text-slate-700">
                      <span className="font-medium text-amber-700">
                        Terendah:
                      </span>{" "}
                      &ldquo;Perlu bimbingan dan pendampingan dalam{" "}
                      {previewClean}.&rdquo;
                    </p>
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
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
                    <span>{editingTP ? "Simpan Perubahan" : "Simpan TP"}</span>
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
