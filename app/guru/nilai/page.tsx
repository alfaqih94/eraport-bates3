"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import Link from "next/link";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  writeBatch,
} from "firebase/firestore";
import * as XLSX from "xlsx";
import { db } from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import ProtectedRoute from "@/components/ProtectedRoute";
import DashboardLayout from "@/components/DashboardLayout";
import {
  computeFinalScore,
  generateDescriptions,
  makeGradeDocId,
  parseScoreInput,
  sortTPs,
} from "@/lib/grades";
import {
  canTeacherAccessClassSubject,
  formatClassLabel,
  getAllowedClassesForTeacher,
  getAllowedSubjectsForTeacher,
  sortClasses,
  sortSubjects,
} from "@/lib/teaching";
import {
  ClassData,
  GradeData,
  LearningObjective,
  SchoolSettings,
  StudentData,
  SubjectData,
} from "@/types";
import {
  Save,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Download,
  SlidersHorizontal,
  Pencil,
  RotateCcw,
  X,
  ArrowRight,
  Info,
  BookOpen,
  Lock,
} from "lucide-react";

interface RowDraft {
  tpInputs: Record<string, string>;
  sasInput: string;
  deskripsiManual: boolean;
  customTertinggi: string;
  customTerendah: string;
}

const WEIGHT_PRESETS: { label: string; bobotTP: number; bobotSAS: number }[] = [
  { label: "100% TP", bobotTP: 100, bobotSAS: 0 },
  { label: "70 / 30", bobotTP: 70, bobotSAS: 30 },
  { label: "60 / 40", bobotTP: 60, bobotSAS: 40 },
  { label: "50 / 50", bobotTP: 50, bobotSAS: 50 },
];

export default function InputNilaiPage() {
  const { profile } = useAuth();

  const [settings, setSettings] = useState<SchoolSettings | null>(null);
  const [classes, setClasses] = useState<ClassData[]>([]);
  const [subjects, setSubjects] = useState<SubjectData[]>([]);
  const [initLoading, setInitLoading] = useState(true);

  const [selectedClassId, setSelectedClassId] = useState("");
  const [selectedSubjectId, setSelectedSubjectId] = useState("");

  const [students, setStudents] = useState<StudentData[]>([]);
  const [tps, setTps] = useState<LearningObjective[]>([]);
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [existingDocIds, setExistingDocIds] = useState<Set<string>>(new Set());

  const [bobotTP, setBobotTP] = useState(60);
  const [bobotSAS, setBobotSAS] = useState(40);

  const [loadingTable, setLoadingTable] = useState(false);
  const [saving, setSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);

  // Modal Edit Deskripsi Manual
  const [editingStudent, setEditingStudent] = useState<StudentData | null>(
    null,
  );
  const [modalTertinggi, setModalTertinggi] = useState("");
  const [modalTerendah, setModalTerendah] = useState("");

  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Muat profil sekolah, daftar kelas, dan mapel
  useEffect(() => {
    async function init() {
      try {
        const [settingsSnap, classesSnap, subjectsSnap] = await Promise.all([
          getDoc(doc(db, "settings", "sekolah")),
          getDocs(collection(db, "classes")),
          getDocs(collection(db, "subjects")),
        ]);

        if (settingsSnap.exists()) {
          setSettings(settingsSnap.data() as SchoolSettings);
        }

        const classList: ClassData[] = sortClasses(
          classesSnap.docs.map((d) => ({
            ...(d.data() as Omit<ClassData, "id">),
            id: d.id,
          })),
        );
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
          text: "Gagal memuat data kelas, mapel, dan pengaturan sekolah.",
        });
      } finally {
        setInitLoading(false);
      }
    }

    init();
  }, []);

  // Filter kelas dan mapel sesuai penugasan mengajar guru
  const allowedClasses = useMemo(
    () => getAllowedClassesForTeacher(profile, classes),
    [profile, classes],
  );

  // Sinkronkan selectedClassId agar selalu berada di dalam allowedClasses
  useEffect(() => {
    if (initLoading) return;
    if (allowedClasses.length === 0) {
      setSelectedClassId("");
      return;
    }
    const stillValid = allowedClasses.some((c) => c.id === selectedClassId);
    if (!stillValid) {
      const ownClass = profile?.waliKelasId
        ? allowedClasses.find((c) => c.id === profile.waliKelasId)
        : null;
      setSelectedClassId((ownClass || allowedClasses[0]).id);
    }
  }, [initLoading, allowedClasses, selectedClassId, profile?.waliKelasId]);

  const selectedClass = useMemo(
    () => allowedClasses.find((c) => c.id === selectedClassId) || null,
    [allowedClasses, selectedClassId],
  );

  const availableSubjects = useMemo(
    () =>
      getAllowedSubjectsForTeacher(profile, selectedClassId, subjects, classes),
    [profile, selectedClassId, subjects, classes],
  );

  const selectedSubject = useMemo(
    () => availableSubjects.find((s) => s.id === selectedSubjectId) || null,
    [availableSubjects, selectedSubjectId],
  );

  // Pastikan selectedSubjectId valid ketika kelas berubah
  useEffect(() => {
    if (initLoading || !selectedClassId) return;
    if (availableSubjects.length === 0) {
      setSelectedSubjectId("");
      return;
    }
    const valid = availableSubjects.some((m) => m.id === selectedSubjectId);
    if (!valid) {
      setSelectedSubjectId(availableSubjects[0].id);
    }
  }, [availableSubjects, selectedSubjectId, selectedClassId, initLoading]);

  // Muat siswa, TP, dan nilai tersimpan
  const loadGradeTable = useCallback(async () => {
    if (
      !selectedClass ||
      !selectedSubjectId ||
      !settings?.tahunAjaran ||
      !settings?.semester ||
      !canTeacherAccessClassSubject(
        profile,
        selectedClass.id,
        selectedSubjectId,
      )
    ) {
      setStudents([]);
      setTps([]);
      setDrafts({});
      setExistingDocIds(new Set());
      return;
    }

    setLoadingTable(true);
    setNotice(null);

    try {
      const [studentsSnap, tpSnap, gradesSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, "students"),
            where("classId", "==", selectedClass.id),
          ),
        ),
        getDocs(
          query(
            collection(db, "learning_objectives"),
            where("subjectId", "==", selectedSubjectId),
            where("tingkat", "==", selectedClass.tingkat),
            where("semester", "==", settings.semester),
          ),
        ),
        getDocs(
          query(
            collection(db, "grades"),
            where("classId", "==", selectedClass.id),
            where("subjectId", "==", selectedSubjectId),
            where("tahunAjaran", "==", settings.tahunAjaran),
            where("semester", "==", settings.semester),
          ),
        ),
      ]);

      const studentList: StudentData[] = studentsSnap.docs.map((d) => ({
        ...(d.data() as Omit<StudentData, "id">),
        id: d.id,
      }));
      studentList.sort((a, b) => a.namaLengkap.localeCompare(b.namaLengkap));

      const tpList: LearningObjective[] = sortTPs(
        tpSnap.docs.map((d) => ({
          ...(d.data() as Omit<LearningObjective, "id">),
          id: d.id,
        })),
      );

      const gradeByStudent = new Map<string, GradeData>();
      const docIds = new Set<string>();
      let savedBobotTP: number | null = null;
      let savedBobotSAS: number | null = null;

      gradesSnap.docs.forEach((d) => {
        const data = d.data() as GradeData;
        gradeByStudent.set(data.studentId, { ...data, id: d.id });
        docIds.add(d.id);
        if (
          savedBobotTP === null &&
          typeof data.bobotTP === "number" &&
          typeof data.bobotSAS === "number" &&
          data.bobotTP + data.bobotSAS === 100
        ) {
          savedBobotTP = data.bobotTP;
          savedBobotSAS = data.bobotSAS;
        }
      });

      if (savedBobotTP !== null && savedBobotSAS !== null) {
        setBobotTP(savedBobotTP);
        setBobotSAS(savedBobotSAS);
      } else {
        setBobotTP(60);
        setBobotSAS(40);
      }

      const initialDrafts: Record<string, RowDraft> = {};
      for (const s of studentList) {
        const existing = gradeByStudent.get(s.id);
        const tpInputs: Record<string, string> = {};
        for (const tp of tpList) {
          const val = existing?.nilaiTP?.[tp.id];
          tpInputs[tp.id] =
            typeof val === "number" && Number.isFinite(val) ? String(val) : "";
        }

        initialDrafts[s.id] = {
          tpInputs,
          sasInput:
            typeof existing?.nilaiSAS === "number" &&
            Number.isFinite(existing.nilaiSAS)
              ? String(existing.nilaiSAS)
              : "",
          deskripsiManual: Boolean(existing?.deskripsiManual),
          customTertinggi: existing?.deskripsiTertinggi || "",
          customTerendah: existing?.deskripsiTerendah || "",
        };
      }

      setStudents(studentList);
      setTps(tpList);
      setDrafts(initialDrafts);
      setExistingDocIds(docIds);
      setIsDirty(false);
    } catch (err) {
      console.error(err);
      setNotice({
        type: "error",
        text: "Gagal memuat data siswa dan nilai dari Firestore.",
      });
    } finally {
      setLoadingTable(false);
    }
  }, [selectedClass, selectedSubjectId, settings, profile]);

  useEffect(() => {
    if (!initLoading) {
      loadGradeTable();
    }
  }, [initLoading, loadGradeTable]);

  // Konfirmasi jika pindah kelas/mapel saat ada nilai belum disimpan
  const handleSelectClass = (nextClassId: string) => {
    if (
      isDirty &&
      !window.confirm(
        "Ada perubahan nilai yang belum disimpan. Yakin ingin pindah kelas tanpa menyimpan?",
      )
    ) {
      return;
    }
    setSelectedClassId(nextClassId);
  };

  const handleSelectSubject = (nextSubjectId: string) => {
    if (
      isDirty &&
      !window.confirm(
        "Ada perubahan nilai yang belum disimpan. Yakin ingin pindah mata pelajaran tanpa menyimpan?",
      )
    ) {
      return;
    }
    setSelectedSubjectId(nextSubjectId);
  };

  const updateTPInput = (studentId: string, tpId: string, value: string) => {
    setDrafts((prev) => {
      const current = prev[studentId] || {
        tpInputs: {},
        sasInput: "",
        deskripsiManual: false,
        customTertinggi: "",
        customTerendah: "",
      };
      return {
        ...prev,
        [studentId]: {
          ...current,
          tpInputs: {
            ...current.tpInputs,
            [tpId]: value,
          },
        },
      };
    });
    setIsDirty(true);
    if (notice) setNotice(null);
  };

  const updateSASInput = (studentId: string, value: string) => {
    setDrafts((prev) => {
      const current = prev[studentId] || {
        tpInputs: {},
        sasInput: "",
        deskripsiManual: false,
        customTertinggi: "",
        customTerendah: "",
      };
      return {
        ...prev,
        [studentId]: {
          ...current,
          sasInput: value,
        },
      };
    });
    setIsDirty(true);
    if (notice) setNotice(null);
  };

  const handleWeightChange = (nextBobotTP: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(nextBobotTP)));
    setBobotTP(clamped);
    setBobotSAS(100 - clamped);
    setIsDirty(true);
    if (notice) setNotice(null);
  };

  // Hitung nilai akhir, validasi, dan deskripsi secara langsung per siswa
  const computedRows = useMemo(() => {
    return students.map((student) => {
      const draft: RowDraft = drafts[student.id] || {
        tpInputs: {},
        sasInput: "",
        deskripsiManual: false,
        customTertinggi: "",
        customTerendah: "",
      };

      const nilaiTP: Record<string, number | null> = {};
      const invalidTPIds = new Set<string>();
      let scoredTPCount = 0;

      for (const tp of tps) {
        const parsed = parseScoreInput(draft.tpInputs[tp.id] ?? "");
        if (parsed.invalid) invalidTPIds.add(tp.id);
        nilaiTP[tp.id] = parsed.value;
        if (parsed.value !== null) scoredTPCount++;
      }

      const sasParsed = parseScoreInput(draft.sasInput);
      const { rataTP, nilaiAkhir } = computeFinalScore(
        nilaiTP,
        tps,
        sasParsed.value,
        bobotTP,
        bobotSAS,
      );

      const autoDesc = generateDescriptions(nilaiTP, tps);
      const deskripsiTertinggi = draft.deskripsiManual
        ? draft.customTertinggi
        : autoDesc.deskripsiTertinggi;
      const deskripsiTerendah = draft.deskripsiManual
        ? draft.customTerendah
        : autoDesc.deskripsiTerendah;

      return {
        student,
        draft,
        nilaiTP,
        invalidTPIds,
        sasValue: sasParsed.value,
        sasInvalid: sasParsed.invalid,
        scoredTPCount,
        rataTP,
        nilaiAkhir,
        autoDesc,
        deskripsiTertinggi,
        deskripsiTerendah,
        hasInvalid: invalidTPIds.size > 0 || sasParsed.invalid,
      };
    });
  }, [students, drafts, tps, bobotTP, bobotSAS]);

  const invalidCellCount = useMemo(() => {
    let total = 0;
    for (const r of computedRows) {
      total += r.invalidTPIds.size + (r.sasInvalid ? 1 : 0);
    }
    return total;
  }, [computedRows]);

  const filledStudentsCount = useMemo(
    () => computedRows.filter((r) => r.nilaiAkhir !== null).length,
    [computedRows],
  );

  // Modal Edit Deskripsi Manual
  const openDescModal = (row: (typeof computedRows)[number]) => {
    setEditingStudent(row.student);
    setModalTertinggi(row.deskripsiTertinggi);
    setModalTerendah(row.deskripsiTerendah);
  };

  const handleSaveManualDesc = () => {
    if (!editingStudent) return;
    setDrafts((prev) => {
      const current = prev[editingStudent.id];
      if (!current) return prev;
      return {
        ...prev,
        [editingStudent.id]: {
          ...current,
          deskripsiManual: true,
          customTertinggi: modalTertinggi.trim(),
          customTerendah: modalTerendah.trim(),
        },
      };
    });
    setEditingStudent(null);
    setIsDirty(true);
  };

  const handleResetDescToAuto = () => {
    if (!editingStudent) return;
    setDrafts((prev) => {
      const current = prev[editingStudent.id];
      if (!current) return prev;
      return {
        ...prev,
        [editingStudent.id]: {
          ...current,
          deskripsiManual: false,
          customTertinggi: "",
          customTerendah: "",
        },
      };
    });
    setEditingStudent(null);
    setIsDirty(true);
  };

  // Simpan semua nilai ke Firestore via writeBatch
  const handleSaveAll = async () => {
    if (!selectedClass || !selectedSubject || !settings) return;
    setNotice(null);

    if (
      !canTeacherAccessClassSubject(
        profile,
        selectedClass.id,
        selectedSubject.id,
      )
    ) {
      setNotice({
        type: "error",
        text: "Anda tidak memiliki penugasan mengajar untuk kelas dan mata pelajaran ini.",
      });
      return;
    }

    if (invalidCellCount > 0) {
      setNotice({
        type: "error",
        text: `Terdapat ${invalidCellCount} kolom nilai tidak valid. Pastikan seluruh nilai berada di rentang 0 sampai 100.`,
      });
      return;
    }

    setSaving(true);
    try {
      const docsToWrite: { id: string; data: GradeData }[] = [];
      const nowIso = new Date().toISOString();

      for (const row of computedRows) {
        const docId = makeGradeDocId(
          row.student.id,
          selectedSubject.id,
          settings.tahunAjaran,
          settings.semester,
        );

        const hasAnyData =
          row.scoredTPCount > 0 ||
          row.sasValue !== null ||
          row.draft.deskripsiManual;

        if (!hasAnyData && !existingDocIds.has(docId)) {
          continue;
        }

        docsToWrite.push({
          id: docId,
          data: {
            id: docId,
            studentId: row.student.id,
            subjectId: selectedSubject.id,
            classId: selectedClass.id,
            tahunAjaran: settings.tahunAjaran,
            semester: settings.semester,
            nilaiTP: row.nilaiTP,
            rataTP: row.rataTP,
            nilaiSAS: row.sasValue,
            bobotTP,
            bobotSAS,
            nilaiAkhir: row.nilaiAkhir,
            deskripsiTertinggi: row.deskripsiTertinggi,
            deskripsiTerendah: row.deskripsiTerendah,
            deskripsiManual: row.draft.deskripsiManual,
            updatedBy: profile?.uid || "",
            updatedAt: nowIso,
          },
        });
      }

      if (docsToWrite.length === 0) {
        setNotice({
          type: "error",
          text: "Belum ada nilai yang diisi untuk disimpan.",
        });
        return;
      }

      const CHUNK_SIZE = 400;
      const updatedIds = new Set(existingDocIds);

      for (let i = 0; i < docsToWrite.length; i += CHUNK_SIZE) {
        const batch = writeBatch(db);
        const slice = docsToWrite.slice(i, i + CHUNK_SIZE);
        for (const item of slice) {
          batch.set(doc(db, "grades", item.id), item.data);
          updatedIds.add(item.id);
        }
        await batch.commit();
      }

      setExistingDocIds(updatedIds);
      setIsDirty(false);
      setNotice({
        type: "success",
        text: `Berhasil menyimpan nilai ${docsToWrite.length} siswa untuk ${selectedSubject.namaMapel} ${formatClassLabel(selectedClass.namaKelas)}.`,
      });
    } catch (err) {
      console.error(err);
      setNotice({
        type: "error",
        text: "Gagal menyimpan nilai ke database. Periksa koneksi internet Anda.",
      });
    } finally {
      setSaving(false);
    }
  };

  // Export rekap nilai ke Excel
  const handleExportExcel = () => {
    if (
      !selectedClass ||
      !selectedSubject ||
      !settings ||
      computedRows.length === 0
    ) {
      return;
    }

    const rows = computedRows.map((row, idx) => {
      const record: Record<string, string | number> = {
        No: idx + 1,
        NIS: row.student.nis || "",
        NISN: row.student.nisn || "",
        "Nama Siswa": row.student.namaLengkap,
      };

      for (const tp of tps) {
        record[tp.kodeTP] =
          row.nilaiTP[tp.id] !== null ? row.nilaiTP[tp.id]! : "";
      }

      record["Rata-rata TP"] = row.rataTP !== null ? row.rataTP : "";
      record["Nilai SAS"] = row.sasValue !== null ? row.sasValue : "";
      record["Nilai Akhir"] = row.nilaiAkhir !== null ? row.nilaiAkhir : "";
      record["Deskripsi Tertinggi"] = row.deskripsiTertinggi;
      record["Deskripsi Terendah"] = row.deskripsiTerendah;
      return record;
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Rekap Nilai");

    const taSafe = settings.tahunAjaran.replace(/[\/\s]+/g, "-");
    const classSafe = selectedClass.namaKelas.replace(/[\/\s]+/g, "-");
    const fileName = `Nilai_${classSafe}_${selectedSubject.kodeMapel}_${taSafe}_${settings.semester}.xlsx`;
    XLSX.writeFile(wb, fileName);
  };

  const activeModalRow = useMemo(
    () =>
      editingStudent
        ? computedRows.find((r) => r.student.id === editingStudent.id) || null
        : null,
    [editingStudent, computedRows],
  );

  return (
    <ProtectedRoute allowedRoles={["guru"]}>
      <DashboardLayout title="Input Nilai & Deskripsi Otomatis">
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
            <span>Menyiapkan lembar penilaian...</span>
          </div>
        ) : !settings?.tahunAjaran ? (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-6 text-amber-800 text-sm flex items-start gap-3">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-amber-600" />
            <div>
              <p className="font-semibold">
                Pengaturan Tahun Ajaran & Semester belum diisi
              </p>
              <p className="mt-1">
                Minta Administrator melengkapi menu{" "}
                <strong>Profil Sekolah & TA</strong> terlebih dahulu agar nilai
                tersimpan pada semester yang tepat.
              </p>
            </div>
          </div>
        ) : classes.length === 0 || subjects.length === 0 ? (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-6 text-amber-800 text-sm flex items-start gap-3">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-amber-600" />
            <div>
              <p className="font-semibold">
                Data Kelas atau Mata Pelajaran belum lengkap
              </p>
              <p className="mt-1">
                Minta Administrator memastikan data Kelas, Mata Pelajaran, dan
                Siswa sudah tersedia.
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
            {/* Panel Filter Kelas, Mapel & Bobot */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 mb-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div className="text-xs text-slate-600">
                  Periode Aktif:{" "}
                  <span className="font-bold text-slate-900">
                    TA {settings.tahunAjaran} • Semester {settings.semester}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  {isDirty && (
                    <span className="bg-amber-100 text-amber-800 px-2.5 py-0.5 rounded-full font-semibold">
                      Belum disimpan
                    </span>
                  )}
                  <span className="bg-slate-100 text-slate-700 px-2.5 py-0.5 rounded-full font-medium">
                    Terisi: {filledStudentsCount} / {students.length} siswa
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                <div className="md:col-span-4">
                  <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                    Pilih Kelas
                  </label>
                  <select
                    value={selectedClassId}
                    onChange={(e) => handleSelectClass(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {allowedClasses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {formatClassLabel(c.namaKelas)} (Fase {c.fase})
                        {c.waliKelasId === profile?.uid
                          ? " — Wali Kelas Anda"
                          : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-4">
                  <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                    Pilih Mata Pelajaran
                  </label>
                  <select
                    value={selectedSubjectId}
                    onChange={(e) => handleSelectSubject(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    disabled={availableSubjects.length === 0}
                  >
                    {availableSubjects.length === 0 ? (
                      <option value="">
                        Tidak ada mapel yang diampu di kelas ini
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

                <div className="md:col-span-4 flex flex-wrap md:justify-end gap-2">
                  <button
                    type="button"
                    onClick={handleExportExcel}
                    disabled={loadingTable || computedRows.length === 0}
                    className="bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 border border-slate-300 font-semibold px-3.5 py-2.5 rounded-xl text-sm flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Export Excel</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSaveAll}
                    disabled={
                      saving ||
                      loadingTable ||
                      students.length === 0 ||
                      !selectedSubjectId
                    }
                    className="bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white font-semibold px-5 py-2.5 rounded-xl text-sm flex items-center gap-2 transition cursor-pointer shadow-sm"
                  >
                    {saving ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4" />
                    )}
                    <span>Simpan Semua Nilai</span>
                  </button>
                </div>
              </div>

              {/* Pengaturan Bobot Nilai Akhir */}
              <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-blue-700" />
                    Bobot Nilai Akhir:
                  </span>
                  <label className="inline-flex items-center gap-1.5">
                    <span>Rata TP</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={bobotTP}
                      onWheel={(e) => e.currentTarget.blur()}
                      onChange={(e) =>
                        handleWeightChange(Number(e.target.value) || 0)
                      }
                      className="w-16 px-2 py-1 rounded-lg border border-slate-300 bg-white text-center text-xs font-semibold text-slate-900"
                    />
                    <span>%</span>
                  </label>
                  <span className="text-slate-400">+</span>
                  <span className="font-semibold">
                    SAS <span className="text-blue-700">{bobotSAS}%</span>
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {WEIGHT_PRESETS.map((preset) => {
                    const active =
                      bobotTP === preset.bobotTP &&
                      bobotSAS === preset.bobotSAS;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => handleWeightChange(preset.bobotTP)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                          active
                            ? "bg-blue-700 border-blue-700 text-white"
                            : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Notifikasi jika belum ada TP */}
            {!loadingTable && selectedSubjectId && tps.length === 0 && (
              <div className="mb-5 bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-800 text-sm">
                <div className="flex items-start gap-2.5">
                  <Info className="w-5 h-5 shrink-0 mt-0.5 text-amber-600" />
                  <span>
                    Belum ada <strong>Tujuan Pembelajaran (TP)</strong> untuk{" "}
                    <strong>{selectedSubject?.namaMapel}</strong> Kelas{" "}
                    {selectedClass?.tingkat} Semester {settings.semester}. Anda
                    tetap bisa menginput nilai SAS, atau tambahkan TP terlebih
                    dahulu agar deskripsi capaian otomatis tersusun.
                  </span>
                </div>
                <Link
                  href="/guru/tp"
                  className="shrink-0 bg-amber-600 hover:bg-amber-700 text-white font-semibold px-3.5 py-2 rounded-xl text-xs inline-flex items-center gap-1.5"
                >
                  <span>Kelola TP</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            )}

            {/* Tabel Input Nilai */}
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              {loadingTable ? (
                <div className="p-12 flex items-center justify-center gap-2 text-slate-500 text-sm">
                  <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                  <span>Memuat daftar siswa dan nilai...</span>
                </div>
              ) : students.length === 0 ? (
                <div className="p-12 text-center text-sm text-slate-500">
                  Belum ada siswa terdaftar di{" "}
                  <strong>
                    {selectedClass
                      ? formatClassLabel(selectedClass.namaKelas)
                      : "-"}
                  </strong>
                  .
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left border-collapse">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 text-xs uppercase tracking-wider">
                      <tr>
                        <th className="px-3 py-3 font-semibold text-center sticky left-0 z-10 bg-slate-50 border-r border-slate-200 w-11">
                          No
                        </th>
                        <th className="px-3 py-3 font-semibold sticky left-11 z-10 bg-slate-50 border-r border-slate-200 min-w-[190px]">
                          Nama Siswa
                        </th>
                        {tps.map((tp) => (
                          <th
                            key={tp.id}
                            title={tp.deskripsiTP}
                            className="px-2 py-3 font-semibold text-center min-w-[82px] cursor-help"
                          >
                            <span className="inline-block bg-blue-50 text-blue-700 px-2 py-0.5 rounded font-mono text-[11px]">
                              {tp.kodeTP}
                            </span>
                          </th>
                        ))}
                        <th className="px-2.5 py-3 font-semibold text-center min-w-[78px] bg-slate-100/80">
                          Rata TP
                        </th>
                        <th className="px-2 py-3 font-semibold text-center min-w-[82px]">
                          SAS
                        </th>
                        <th className="px-2.5 py-3 font-semibold text-center min-w-[72px] bg-blue-50/70 text-blue-800">
                          NA
                        </th>
                        <th className="px-3 py-3 font-semibold min-w-[290px]">
                          Deskripsi Capaian Kompetensi
                        </th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-100">
                      {computedRows.map((row, index) => (
                        <tr
                          key={row.student.id}
                          className="hover:bg-slate-50/60"
                        >
                          <td className="px-3 py-2.5 text-center text-xs text-slate-500 sticky left-0 z-10 bg-white border-r border-slate-200 align-top">
                            {index + 1}
                          </td>
                          <td className="px-3 py-2.5 sticky left-11 z-10 bg-white border-r border-slate-200 align-top">
                            <p className="font-semibold text-slate-800 text-xs sm:text-sm leading-snug">
                              {row.student.namaLengkap}
                            </p>
                            <p className="text-[11px] text-slate-400 font-mono">
                              {row.student.nisn || row.student.nis || "-"}
                            </p>
                          </td>

                          {tps.map((tp) => {
                            const isInvalid = row.invalidTPIds.has(tp.id);
                            return (
                              <td
                                key={tp.id}
                                className="px-1.5 py-2 text-center align-top"
                              >
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  step="any"
                                  placeholder="-"
                                  value={row.draft.tpInputs[tp.id] ?? ""}
                                  onWheel={(e) => e.currentTarget.blur()}
                                  onChange={(e) =>
                                    updateTPInput(
                                      row.student.id,
                                      tp.id,
                                      e.target.value,
                                    )
                                  }
                                  className={`w-16 px-1.5 py-1.5 rounded-lg border text-center text-xs font-semibold focus:outline-none focus:ring-2 ${
                                    isInvalid
                                      ? "border-red-500 bg-red-50 text-red-700 focus:ring-red-400"
                                      : "border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:ring-blue-500"
                                  }`}
                                />
                              </td>
                            );
                          })}

                          <td className="px-2 py-2.5 text-center text-xs font-semibold text-slate-700 bg-slate-50/70 align-top">
                            {row.rataTP !== null ? row.rataTP.toFixed(1) : "-"}
                          </td>

                          <td className="px-1.5 py-2 text-center align-top">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="any"
                              placeholder="-"
                              value={row.draft.sasInput}
                              onWheel={(e) => e.currentTarget.blur()}
                              onChange={(e) =>
                                updateSASInput(row.student.id, e.target.value)
                              }
                              className={`w-16 px-1.5 py-1.5 rounded-lg border text-center text-xs font-semibold focus:outline-none focus:ring-2 ${
                                row.sasInvalid
                                  ? "border-red-500 bg-red-50 text-red-700 focus:ring-red-400"
                                  : "border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:ring-blue-500"
                              }`}
                            />
                          </td>

                          <td className="px-2 py-2.5 text-center bg-blue-50/40 align-top">
                            {row.nilaiAkhir !== null ? (
                              <span
                                className={`inline-block min-w-[38px] px-2 py-1 rounded-lg text-xs font-bold ${
                                  row.nilaiAkhir >= 70
                                    ? "bg-emerald-100 text-emerald-800"
                                    : "bg-red-100 text-red-700"
                                }`}
                              >
                                {row.nilaiAkhir}
                              </span>
                            ) : (
                              <span className="text-slate-400 text-xs">-</span>
                            )}
                          </td>

                          <td className="px-3 py-2 align-top">
                            <div className="flex items-start justify-between gap-2">
                              <div className="text-[11px] leading-relaxed space-y-1 flex-1">
                                {row.draft.deskripsiManual && (
                                  <span className="inline-block text-[10px] font-semibold bg-purple-100 text-purple-700 px-1.5 py-0.5 rounded mb-0.5">
                                    Manual
                                  </span>
                                )}
                                {row.deskripsiTertinggi ? (
                                  <p className="text-emerald-800">
                                    {row.deskripsiTertinggi}
                                  </p>
                                ) : null}
                                {row.deskripsiTerendah ? (
                                  <p className="text-amber-800">
                                    {row.deskripsiTerendah}
                                  </p>
                                ) : null}
                                {!row.deskripsiTertinggi &&
                                  !row.deskripsiTerendah && (
                                    <p className="text-slate-400 italic">
                                      Isi skor TP untuk menyusun deskripsi
                                      otomatis.
                                    </p>
                                  )}
                              </div>

                              <button
                                type="button"
                                onClick={() => openDescModal(row)}
                                title="Edit Deskripsi Manual / Reset Otomatis"
                                className="p-1.5 text-slate-500 hover:bg-blue-50 hover:text-blue-700 rounded-lg transition shrink-0 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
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

            {/* Keterangan Lengkap TP di Bawah Tabel */}
            {tps.length > 0 && (
              <div className="mt-5 bg-white rounded-2xl border border-slate-200 p-5">
                <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3 flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-blue-700" />
                  <span>
                    Referensi Tujuan Pembelajaran ({selectedSubject?.namaMapel})
                  </span>
                </h3>
                <ul className="space-y-1.5 text-xs text-slate-600">
                  {tps.map((tp) => (
                    <li key={tp.id} className="flex items-start gap-2">
                      <span className="font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded shrink-0">
                        {tp.kodeTP}
                      </span>
                      <span className="pt-0.5">{tp.deskripsiTP}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}

        {/* Modal Edit Deskripsi Manual */}
        {editingStudent && activeModalRow && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-slate-800 text-sm">
                    Edit Deskripsi Capaian Kompetensi
                  </h3>
                  <p className="text-xs text-slate-500">
                    {editingStudent.namaLengkap}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingStudent(null)}
                  className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-emerald-800 mb-1">
                    Capaian Tertinggi
                  </label>
                  <textarea
                    rows={3}
                    value={modalTertinggi}
                    onChange={(e) => setModalTertinggi(e.target.value)}
                    placeholder="Contoh: Menunjukkan penguasaan yang baik dalam..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-amber-800 mb-1">
                    Capaian yang Perlu Pendampingan / Peningkatan
                  </label>
                  <textarea
                    rows={3}
                    value={modalTerendah}
                    onChange={(e) => setModalTerendah(e.target.value)}
                    placeholder="Contoh: Perlu bimbingan dan pendampingan dalam..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={handleResetDescToAuto}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-blue-700 hover:bg-blue-50 px-3 py-2 rounded-xl transition cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset ke Otomatis</span>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingStudent(null)}
                      className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveManualDesc}
                      className="bg-blue-700 hover:bg-blue-800 text-white font-semibold px-4 py-2 rounded-xl text-sm cursor-pointer"
                    >
                      Terapkan Manual
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </DashboardLayout>
    </ProtectedRoute>
  );
}
