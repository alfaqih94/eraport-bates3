"use client";

import { useEffect, useMemo, useState } from "react";
import { doc, serverTimestamp, updateDoc } from "firebase/firestore";
import {
  AlertTriangle,
  Check,
  Layers,
  Loader2,
  Sparkles,
  UserCheck,
  X,
} from "lucide-react";
import { db } from "@/lib/firebase";
import ConfirmModal, { useConfirm } from "@/components/ConfirmModal";
import type {
  ClassData,
  SubjectData,
  TeacherType,
  TeachingAssignment,
  UserProfile,
} from "@/types";
import {
  buildUniformAssignments,
  formatClassLabel,
  getDefaultClassTeacherSubjectIds,
  getWaliKelasClasses,
  isAgamaOrPjokSubject,
  isAgamaSubject,
  isPjokSubject,
  isSubjectAvailableForClass,
  normalizeTeachingAssignments,
  sortClasses,
  sortSubjects,
} from "@/lib/teaching";

interface TeachingAssignmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  teacher: UserProfile;
  classes: ClassData[];
  subjects: SubjectData[];
  onSaved: (message: string) => void;
}

type EditorMode = "uniform" | "per_class";

function isUniformAssignments(assignments: TeachingAssignment[]): boolean {
  if (assignments.length <= 1) return true;
  const baseline = [...assignments[0].subjectIds].sort().join("|");
  return assignments.every(
    (a) => [...a.subjectIds].sort().join("|") === baseline,
  );
}

export default function TeachingAssignmentModal({
  isOpen,
  onClose,
  teacher,
  classes,
  subjects,
  onSaved,
}: TeachingAssignmentModalProps) {
  const { confirmState, confirm, closeConfirm } = useConfirm();

  const sortedClasses = useMemo(() => sortClasses(classes), [classes]);
  const sortedSubjects = useMemo(() => sortSubjects(subjects), [subjects]);
  const waliClasses = useMemo(
    () => getWaliKelasClasses(teacher.uid, sortedClasses),
    [teacher.uid, sortedClasses],
  );

  const [teacherType, setTeacherType] = useState<TeacherType>("guru_kelas");
  const [editorMode, setEditorMode] = useState<EditorMode>("uniform");
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const [perClassMap, setPerClassMap] = useState<Record<string, string[]>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    const existing = normalizeTeachingAssignments(teacher);
    const uniform = isUniformAssignments(existing);

    setTeacherType(teacher.teacherType ?? "guru_kelas");
    setEditorMode(uniform ? "uniform" : "per_class");
    setError(null);

    if (existing.length > 0) {
      const nextClassIds = existing.map((a) => a.classId);
      const nextPerClass: Record<string, string[]> = {};
      for (const a of existing) {
        nextPerClass[a.classId] = [...a.subjectIds];
      }
      setPerClassMap(nextPerClass);
      setSelectedClassIds(nextClassIds);
      setSelectedSubjectIds(
        uniform
          ? [...existing[0].subjectIds]
          : Array.from(new Set(existing.flatMap((a) => a.subjectIds))),
      );
    } else {
      setSelectedClassIds(waliClasses.map((c) => c.id));
      setSelectedSubjectIds(
        waliClasses.length > 0
          ? getDefaultClassTeacherSubjectIds(sortedSubjects)
          : [],
      );
      setPerClassMap({});
    }
  }, [isOpen, teacher, waliClasses, sortedSubjects]);

  if (!isOpen) return null;

  const toggleItem = (list: string[], id: string): string[] =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  const handleSelectTeacherType = (nextType: TeacherType) => {
    setTeacherType(nextType);
    if (
      nextType === "guru_kelas" &&
      editorMode === "uniform" &&
      selectedSubjectIds.length === 0
    ) {
      setSelectedSubjectIds(getDefaultClassTeacherSubjectIds(sortedSubjects));
    }
  };

  const handleSwitchMode = (nextMode: EditorMode) => {
    if (nextMode === editorMode) return;

    if (nextMode === "per_class") {
      const nextMap: Record<string, string[]> = {};
      const built = buildUniformAssignments(
        selectedClassIds,
        selectedSubjectIds,
        sortedClasses,
        sortedSubjects,
      );
      for (const cid of selectedClassIds) {
        const match = built.find((a) => a.classId === cid);
        nextMap[cid] = match ? [...match.subjectIds] : [];
      }
      setPerClassMap(nextMap);
    } else {
      const classIds = Object.keys(perClassMap).filter(
        (cid) => (perClassMap[cid] ?? []).length > 0,
      );
      const unionSubjects = Array.from(
        new Set(classIds.flatMap((cid) => perClassMap[cid] ?? [])),
      );
      setSelectedClassIds(classIds);
      setSelectedSubjectIds(unionSubjects);
    }
    setEditorMode(nextMode);
  };

  const toggleClassInPerClass = (cls: ClassData) => {
    setPerClassMap((prev) => {
      if (prev[cls.id] !== undefined) {
        const clone = { ...prev };
        delete clone[cls.id];
        return clone;
      }
      const defaultSubjects =
        teacherType === "guru_kelas"
          ? sortedSubjects
              .filter(
                (s) =>
                  !isAgamaOrPjokSubject(s) &&
                  isSubjectAvailableForClass(s, cls),
              )
              .map((s) => s.id)
          : [];
      return { ...prev, [cls.id]: defaultSubjects };
    });
  };

  const toggleSubjectInPerClass = (classId: string, subjectId: string) => {
    setPerClassMap((prev) => ({
      ...prev,
      [classId]: toggleItem(prev[classId] ?? [], subjectId),
    }));
  };

  const applyPresetToUniform = (
    preset: "non_agama_pjok" | "agama" | "pjok" | "all" | "clear",
  ) => {
    if (preset === "non_agama_pjok") {
      setSelectedSubjectIds(getDefaultClassTeacherSubjectIds(sortedSubjects));
    } else if (preset === "agama") {
      setSelectedSubjectIds(
        sortedSubjects.filter((s) => isAgamaSubject(s)).map((s) => s.id),
      );
    } else if (preset === "pjok") {
      setSelectedSubjectIds(
        sortedSubjects.filter((s) => isPjokSubject(s)).map((s) => s.id),
      );
    } else if (preset === "all") {
      setSelectedSubjectIds(sortedSubjects.map((s) => s.id));
    } else {
      setSelectedSubjectIds([]);
    }
  };

  const applyNonAgamaPjokToClass = (cls: ClassData) => {
    setPerClassMap((prev) => ({
      ...prev,
      [cls.id]: sortedSubjects
        .filter(
          (s) => !isAgamaOrPjokSubject(s) && isSubjectAvailableForClass(s, cls),
        )
        .map((s) => s.id),
    }));
  };

  const buildCurrentAssignments = (): TeachingAssignment[] => {
    if (editorMode === "uniform") {
      return buildUniformAssignments(
        selectedClassIds,
        selectedSubjectIds,
        sortedClasses,
        sortedSubjects,
      );
    }
    return Object.entries(perClassMap)
      .filter(([, subjIds]) => subjIds.length > 0)
      .map(([classId, subjIds]) => ({
        classId,
        subjectIds: Array.from(new Set(subjIds)),
      }));
  };

  const handleSave = async () => {
    const assignments = buildCurrentAssignments();
    if (assignments.length === 0) {
      setError("Pilih minimal 1 kelas dan 1 mata pelajaran sebelum menyimpan.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const assignedClassIds = assignments.map((a) => a.classId);
      const assignedSubjectIds = Array.from(
        new Set(assignments.flatMap((a) => a.subjectIds)),
      );

      await updateDoc(doc(db, "users", teacher.uid), {
        teacherType,
        teachingAssignments: assignments,
        assignedClassIds,
        assignedSubjectIds,
        updatedAt: serverTimestamp(),
      });

      onSaved(`Penugasan mengajar ${teacher.nama} berhasil disimpan.`);
      onClose();
    } catch (err) {
      console.error("Gagal menyimpan penugasan mengajar:", err);
      setError(
        "Gagal menyimpan penugasan mengajar. Periksa koneksi & Firestore Rules.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleClearAll = async () => {
    const ok = await confirm({
      title: "Kosongkan Penugasan Mengajar",
      message:
        "Seluruh penugasan kelas dan mata pelajaran untuk guru ini akan dikosongkan.",
      itemLabel: "Guru yang akan dikosongkan",
      itemName: `${teacher.nama} (${teacher.email})`,
      note: "Guru tidak akan melihat kelas maupun mapel di Input TP & Nilai sampai diatur kembali.",
      confirmLabel: "Ya, Kosongkan",
      cancelLabel: "Batal",
      variant: "danger",
    });
    if (!ok) return;

    setSaving(true);
    setError(null);
    try {
      await updateDoc(doc(db, "users", teacher.uid), {
        teachingAssignments: [],
        assignedClassIds: [],
        assignedSubjectIds: [],
        updatedAt: serverTimestamp(),
      });
      onSaved(`Penugasan mengajar ${teacher.nama} telah dikosongkan.`);
      onClose();
    } catch (err) {
      console.error("Gagal mengosongkan penugasan:", err);
      setError("Gagal mengosongkan penugasan mengajar.");
    } finally {
      setSaving(false);
    }
  };

  const previewAssignments = buildCurrentAssignments();

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
        <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
          {/* Header */}
          <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Atur Status & Penugasan Mengajar
              </h2>
              <p className="text-sm text-slate-600">
                {teacher.nama} ({teacher.email})
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              aria-label="Tutup"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5 text-slate-900">
            {error && (
              <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Info Wali Kelas otomatis */}
            <div className="flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
              <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
              <div>
                {waliClasses.length > 0 ? (
                  <p>
                    <strong>Tugas Wali Kelas aktif:</strong>{" "}
                    {waliClasses
                      .map((c) => formatClassLabel(c.namaKelas))
                      .join(", ")}
                    . Pengisian ekstrakurikuler, absensi (sakit/izin/alfa), dan
                    cetak rapor otomatis tetap mengikuti penetapan Wali Kelas di
                    menu <strong>Data Kelas</strong>.
                  </p>
                ) : (
                  <p>
                    Guru ini <strong>bukan Wali Kelas</strong>, sehingga menu
                    Data Wali Kelas dan Cetak Rapor tidak akan muncul di
                    akunnya. Penetapan Wali Kelas diatur dari menu{" "}
                    <strong>Data Kelas</strong>.
                  </p>
                )}
              </div>
            </div>

            {/* 1. Status Guru */}
            <div className="space-y-2">
              <label className="block text-sm font-semibold text-slate-800">
                1. Status Peran Mengajar
              </label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {[
                  {
                    id: "guru_kelas" as const,
                    title: "Guru Kelas",
                    desc: "Default selain Agama & PJOK",
                  },
                  {
                    id: "guru_mapel" as const,
                    title: "Guru Mapel",
                    desc: "Agama, PJOK, B. Inggris, dll.",
                  },
                  {
                    id: "keduanya" as const,
                    title: "Guru Kelas + Mapel",
                    desc: "Kombinasi di kelas berbeda",
                  },
                ].map((opt) => {
                  const active = teacherType === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectTeacherType(opt.id)}
                      className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                        active
                          ? "border-blue-600 bg-blue-50 ring-2 ring-blue-200"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-slate-900">
                          {opt.title}
                        </span>
                        {active && <Check className="h-4 w-4 text-blue-600" />}
                      </div>
                      <p className="mt-1 text-xs text-slate-600">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Mode Pengaturan */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
                <Layers className="h-4 w-4 text-slate-600" />
                <span>Mode Penugasan:</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleSwitchMode("uniform")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    editorMode === "uniform"
                      ? "bg-slate-900 text-white"
                      : "bg-white text-slate-700 ring-1 ring-slate-300 hover:bg-slate-100"
                  }`}
                >
                  Mode Cepat (Mapel Sama)
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchMode("per_class")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    editorMode === "per_class"
                      ? "bg-slate-900 text-white"
                      : "bg-white text-slate-700 ring-1 ring-slate-300 hover:bg-slate-100"
                  }`}
                >
                  Mode Per Kelas (Mapel Berbeda)
                </button>
              </div>
            </div>

            {/* 3. Checklist Kelas & Mapel */}
            {editorMode === "uniform" ? (
              <div className="space-y-5">
                {/* Pilih Kelas */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-semibold text-slate-800">
                      2. Pilih Kelas yang Diajar (bisa lebih dari 1)
                    </label>
                    <div className="flex gap-3 text-xs">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedClassIds(sortedClasses.map((c) => c.id))
                        }
                        className="font-medium text-blue-600 hover:underline cursor-pointer"
                      >
                        Pilih semua
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedClassIds([])}
                        className="font-medium text-slate-500 hover:underline cursor-pointer"
                      >
                        Kosongkan
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                    {sortedClasses.map((cls) => {
                      const checked = selectedClassIds.includes(cls.id);
                      return (
                        <label
                          key={cls.id}
                          className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition ${
                            checked
                              ? "border-blue-600 bg-blue-50 text-blue-900"
                              : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedClassIds((prev) =>
                                toggleItem(prev, cls.id),
                              )
                            }
                            className="h-4 w-4 accent-blue-600"
                          />
                          <span className="truncate font-medium">
                            {formatClassLabel(cls.namaKelas)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Pilih Mapel */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-sm font-semibold text-slate-800">
                      3. Pilih Mata Pelajaran (bisa lebih dari 1)
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => applyPresetToUniform("non_agama_pjok")}
                        className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100 cursor-pointer"
                      >
                        <Sparkles className="h-3 w-3" />
                        Selain Agama & PJOK
                      </button>
                      <button
                        type="button"
                        onClick={() => applyPresetToUniform("agama")}
                        className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 ring-1 ring-amber-200 hover:bg-amber-100 cursor-pointer"
                      >
                        Khusus Agama
                      </button>
                      <button
                        type="button"
                        onClick={() => applyPresetToUniform("pjok")}
                        className="rounded-full bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 ring-1 ring-sky-200 hover:bg-sky-100 cursor-pointer"
                      >
                        Khusus PJOK
                      </button>
                      <button
                        type="button"
                        onClick={() => applyPresetToUniform("all")}
                        className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200 cursor-pointer"
                      >
                        Semua
                      </button>
                      <button
                        type="button"
                        onClick={() => applyPresetToUniform("clear")}
                        className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-slate-500 ring-1 ring-slate-200 hover:bg-slate-50 cursor-pointer"
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {sortedSubjects.map((subj) => {
                      const checked = selectedSubjectIds.includes(subj.id);
                      const special = isAgamaOrPjokSubject(subj);
                      const isLimitedTingkat =
                        subj.tingkatList &&
                        subj.tingkatList.length > 0 &&
                        subj.tingkatList.length < 6;

                      return (
                        <label
                          key={subj.id}
                          className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm transition ${
                            checked
                              ? "border-blue-600 bg-blue-50 text-blue-900"
                              : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50"
                          }`}
                        >
                          <span className="flex items-center gap-2 truncate">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedSubjectIds((prev) =>
                                  toggleItem(prev, subj.id),
                                )
                              }
                              className="h-4 w-4 accent-blue-600 shrink-0"
                            />
                            <span className="truncate font-medium">
                              {subj.namaMapel}
                            </span>
                          </span>
                          <span className="flex shrink-0 items-center gap-1">
                            {isLimitedTingkat && (
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                Kls {subj.tingkatList.join(",")}
                              </span>
                            )}
                            {special && (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                Khusus
                              </span>
                            )}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Mapel dengan batas tingkat (mis. IPAS Kls 3–6) otomatis
                    hanya diterapkan pada kelas yang sesuai saat disimpan.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-slate-600">
                  Centang kelas yang diampu, lalu pilih mapel khusus untuk
                  masing-masing kelas.
                </p>
                {sortedClasses.map((cls) => {
                  const isActive = perClassMap[cls.id] !== undefined;
                  const activeSubjects = perClassMap[cls.id] ?? [];
                  const classSubjects = sortedSubjects.filter((s) =>
                    isSubjectAvailableForClass(s, cls),
                  );

                  return (
                    <div
                      key={cls.id}
                      className={`rounded-xl border transition ${
                        isActive
                          ? "border-blue-300 bg-blue-50/40"
                          : "border-slate-200 bg-white"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                        <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-900">
                          <input
                            type="checkbox"
                            checked={isActive}
                            onChange={() => toggleClassInPerClass(cls)}
                            className="h-4 w-4 accent-blue-600"
                          />
                          <span>{formatClassLabel(cls.namaKelas)}</span>
                          {isActive && (
                            <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-800">
                              {activeSubjects.length} mapel
                            </span>
                          )}
                        </label>
                        {isActive && (
                          <button
                            type="button"
                            onClick={() => applyNonAgamaPjokToClass(cls)}
                            className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                          >
                            Isi otomatis: Selain Agama & PJOK
                          </button>
                        )}
                      </div>
                      {isActive && (
                        <div className="grid grid-cols-1 gap-2 border-t border-blue-200/70 px-4 py-3 sm:grid-cols-2">
                          {classSubjects.map((subj) => {
                            const checked = activeSubjects.includes(subj.id);
                            return (
                              <label
                                key={subj.id}
                                className="flex cursor-pointer items-center gap-2 rounded-lg bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 ring-1 ring-slate-200 hover:bg-slate-50"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    toggleSubjectInPerClass(cls.id, subj.id)
                                  }
                                  className="h-3.5 w-3.5 accent-blue-600 shrink-0"
                                />
                                <span className="truncate">
                                  {subj.namaMapel}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Ringkasan */}
            <div className="rounded-xl bg-slate-100 px-4 py-3 text-xs text-slate-700">
              <strong>Ringkasan tersimpan:</strong>{" "}
              {previewAssignments.length === 0
                ? "Belum ada kelas & mapel terpilih."
                : `${previewAssignments.length} kelas aktif (${previewAssignments
                    .map((a) => {
                      const cls = sortedClasses.find((c) => c.id === a.classId);
                      const name = cls ? formatClassLabel(cls.namaKelas) : "?";
                      return `${name}: ${a.subjectIds.length} mapel`;
                    })
                    .join(" • ")})`}
            </div>
          </div>

          {/* Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-6 py-4">
            <button
              type="button"
              onClick={() => void handleClearAll()}
              disabled={saving}
              className="rounded-lg px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50 cursor-pointer"
            >
              Kosongkan Penugasan
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Simpan Penugasan</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <ConfirmModal state={confirmState} onClose={closeConfirm} />
    </>
  );
}
