"use client";

import { useEffect, useState, useRef, useMemo, useCallback } from "react";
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
import FloatingToast, { useToast } from "@/components/FloatingToast";
import {
  cleanTPText,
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
  AlertCircle,
  Download,
  SlidersHorizontal,
  Eye,
  RotateCcw,
  X,
  ArrowRight,
  Info,
  BookOpen,
  Lock,
  Check,
} from "lucide-react";

interface RowDraft {
  tpInputs: Record<string, string>;
  tpStatus: Record<string, boolean | null>;
  stsInput: string;
  sasInput: string;
  deskripsiManual: boolean;
  customTertinggi: string;
  customTerendah: string;
}

const WEIGHT_PRESETS: { label: string; bobotSTS: number; bobotSAS: number }[] =
  [
    { label: "TP 100%", bobotSTS: 0, bobotSAS: 0 },
    { label: "60 / 20 / 20", bobotSTS: 20, bobotSAS: 20 },
    { label: "50 / 25 / 25", bobotSTS: 25, bobotSAS: 25 },
    { label: "40 / 30 / 30", bobotSTS: 30, bobotSAS: 30 },
  ];

function joinIndonesianList(items: string[]): string {
  if (items.length === 0) return "";
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} dan ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, dan ${items[items.length - 1]}`;
}

function generateDescriptionsFromStatus(
  tpStatus: Record<string, boolean | null>,
  tps: LearningObjective[],
): { deskripsiTertinggi: string; deskripsiTerendah: string } {
  const achieved = tps
    .filter((tp) => tpStatus[tp.id] === true)
    .map((tp) => cleanTPText(tp.deskripsiTP))
    .filter(Boolean);
  const notAchieved = tps
    .filter((tp) => tpStatus[tp.id] === false)
    .map((tp) => cleanTPText(tp.deskripsiTP))
    .filter(Boolean);

  return {
    deskripsiTertinggi:
      achieved.length > 0
        ? `Menunjukkan penguasaan yang baik dalam ${joinIndonesianList(achieved)}.`
        : "",
    deskripsiTerendah:
      notAchieved.length > 0
        ? `Perlu bimbingan dan pendampingan dalam ${joinIndonesianList(notAchieved)}.`
        : "",
  };
}

function computeScoreWithSTS(
  nilaiTP: Record<string, number | null>,
  tps: LearningObjective[],
  nilaiSTS: number | null,
  nilaiSAS: number | null,
  bobotTP: number,
  bobotSTS: number,
  bobotSAS: number,
): { rataTP: number | null; nilaiAkhir: number | null } {
  const tpValues = tps
    .map((tp) => nilaiTP[tp.id])
    .filter((v): v is number => v !== null && Number.isFinite(v));

  const rataTP =
    tpValues.length > 0
      ? tpValues.reduce((acc, v) => acc + v, 0) / tpValues.length
      : null;

  let weightedSum = 0;
  let activeWeight = 0;

  if (rataTP !== null && bobotTP > 0) {
    weightedSum += rataTP * bobotTP;
    activeWeight += bobotTP;
  }
  if (nilaiSTS !== null && bobotSTS > 0) {
    weightedSum += nilaiSTS * bobotSTS;
    activeWeight += bobotSTS;
  }
  if (nilaiSAS !== null && bobotSAS > 0) {
    weightedSum += nilaiSAS * bobotSAS;
    activeWeight += bobotSAS;
  }

  const nilaiAkhir =
    activeWeight > 0 ? Math.round(weightedSum / activeWeight) : null;

  return { rataTP, nilaiAkhir };
}

export default function InputNilaiPage() {
  const { profile } = useAuth();
  const { toast, showToast, clearToast } = useToast();
  const showToastRef = useRef(showToast);
  useEffect(() => {
    showToastRef.current = showToast;
  }, [showToast]);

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

  // 2 input persentase manual: STS dan SAS; TP otomatis mengikuti sisa persentase
  const [bobotSTS, setBobotSTS] = useState(20);
  const [bobotSAS, setBobotSAS] = useState(20);
  const bobotTP = Math.max(0, 100 - bobotSTS - bobotSAS);

  const [loadingTable, setLoadingTable] = useState(false);
  const [saving, setSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);

  // Modal Pratinjau / Edit Deskripsi Manual
  const [editingStudent, setEditingStudent] = useState<StudentData | null>(
    null,
  );
  const [modalTertinggi, setModalTertinggi] = useState("");
  const [modalTerendah, setModalTerendah] = useState("");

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
        showToastRef.current(
          "error",
          "Gagal memuat data kelas, mapel, dan pengaturan sekolah.",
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
      let loadedBobotSTS: number | null = null;
      let loadedBobotSAS: number | null = null;

      gradesSnap.docs.forEach((d) => {
        const data = d.data() as GradeData;
        gradeByStudent.set(data.studentId, { ...data, id: d.id });
        docIds.add(d.id);

        if (loadedBobotSTS === null && loadedBobotSAS === null) {
          if (
            typeof data.bobotSTS === "number" &&
            typeof data.bobotSAS === "number" &&
            data.bobotSTS >= 0 &&
            data.bobotSAS >= 0 &&
            data.bobotSTS + data.bobotSAS <= 100
          ) {
            loadedBobotSTS = data.bobotSTS;
            loadedBobotSAS = data.bobotSAS;
          } else if (
            typeof data.bobotTP === "number" &&
            typeof data.bobotSAS === "number" &&
            data.bobotTP + data.bobotSAS === 100
          ) {
            // Kompatibel dengan data nilai lama sebelum kolom STS ditambahkan
            loadedBobotSTS = 0;
            loadedBobotSAS = data.bobotSAS;
          }
        }
      });

      if (loadedBobotSTS !== null && loadedBobotSAS !== null) {
        setBobotSTS(loadedBobotSTS);
        setBobotSAS(loadedBobotSAS);
      } else {
        setBobotSTS(20);
        setBobotSAS(20);
      }

      const initialDrafts: Record<string, RowDraft> = {};
      for (const s of studentList) {
        const existing = gradeByStudent.get(s.id);
        const tpInputs: Record<string, string> = {};
        const tpStatus: Record<string, boolean | null> = {};

        for (const tp of tpList) {
          const val = existing?.nilaiTP?.[tp.id];
          tpInputs[tp.id] =
            typeof val === "number" && Number.isFinite(val) ? String(val) : "";

          const st = existing?.tpStatus?.[tp.id];
          tpStatus[tp.id] = typeof st === "boolean" ? st : null;
        }

        initialDrafts[s.id] = {
          tpInputs,
          tpStatus,
          stsInput:
            typeof existing?.nilaiSTS === "number" &&
            Number.isFinite(existing.nilaiSTS)
              ? String(existing.nilaiSTS)
              : "",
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
      showToastRef.current(
        "error",
        "Gagal memuat data siswa dan nilai dari Firestore.",
      );
    } finally {
      setLoadingTable(false);
    }
  }, [selectedClass, selectedSubjectId, settings, profile]);

  useEffect(() => {
    if (!initLoading) {
      loadGradeTable();
    }
  }, [initLoading, loadGradeTable]);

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

  const emptyDraft = (): RowDraft => ({
    tpInputs: {},
    tpStatus: {},
    stsInput: "",
    sasInput: "",
    deskripsiManual: false,
    customTertinggi: "",
    customTerendah: "",
  });

  const updateTPInput = (studentId: string, tpId: string, value: string) => {
    setDrafts((prev) => {
      const current = prev[studentId] || emptyDraft();
      return {
        ...prev,
        [studentId]: {
          ...current,
          tpInputs: { ...current.tpInputs, [tpId]: value },
        },
      };
    });
    setIsDirty(true);
  };

  const toggleTPStatus = (
    studentId: string,
    tpId: string,
    nextVal: boolean,
  ) => {
    setDrafts((prev) => {
      const current = prev[studentId] || emptyDraft();
      const prevVal = current.tpStatus[tpId];
      // Klik ulang tombol aktif untuk mengosongkan pilihan
      const finalVal: boolean | null = prevVal === nextVal ? null : nextVal;
      return {
        ...prev,
        [studentId]: {
          ...current,
          tpStatus: { ...current.tpStatus, [tpId]: finalVal },
          // Mengubah status TP otomatis beralih dari mode manual ke otomatis
          deskripsiManual: false,
        },
      };
    });
    setIsDirty(true);
  };

  const setAllTPStatusForStudent = (
    studentId: string,
    value: boolean | null,
  ) => {
    setDrafts((prev) => {
      const current = prev[studentId] || emptyDraft();
      const nextStatus: Record<string, boolean | null> = {};
      for (const tp of tps) {
        nextStatus[tp.id] = value;
      }
      return {
        ...prev,
        [studentId]: {
          ...current,
          tpStatus: nextStatus,
          deskripsiManual: false,
        },
      };
    });
    setIsDirty(true);
  };

  const updateSTSInput = (studentId: string, value: string) => {
    setDrafts((prev) => {
      const current = prev[studentId] || emptyDraft();
      return {
        ...prev,
        [studentId]: { ...current, stsInput: value },
      };
    });
    setIsDirty(true);
  };

  const updateSASInput = (studentId: string, value: string) => {
    setDrafts((prev) => {
      const current = prev[studentId] || emptyDraft();
      return {
        ...prev,
        [studentId]: { ...current, sasInput: value },
      };
    });
    setIsDirty(true);
  };

  // Input manual STS dan SAS, menjaga total tidak melebihi 100% (TP otomatis sisanya)
  const handleSTSWeightChange = (raw: number) => {
    const val = Math.max(0, Math.min(100, Math.round(raw || 0)));
    setBobotSTS(val);
    if (val + bobotSAS > 100) {
      setBobotSAS(100 - val);
    }
    setIsDirty(true);
  };

  const handleSASWeightChange = (raw: number) => {
    const val = Math.max(0, Math.min(100, Math.round(raw || 0)));
    setBobotSAS(val);
    if (bobotSTS + val > 100) {
      setBobotSTS(100 - val);
    }
    setIsDirty(true);
  };

  const applyPreset = (sts: number, sas: number) => {
    setBobotSTS(sts);
    setBobotSAS(sas);
    setIsDirty(true);
  };

  const computedRows = useMemo(() => {
    return students.map((student) => {
      const draft: RowDraft = drafts[student.id] || emptyDraft();

      const nilaiTP: Record<string, number | null> = {};
      const invalidTPIds = new Set<string>();
      let scoredTPCount = 0;

      for (const tp of tps) {
        const parsed = parseScoreInput(draft.tpInputs[tp.id] ?? "");
        if (parsed.invalid) invalidTPIds.add(tp.id);
        nilaiTP[tp.id] = parsed.value;
        if (parsed.value !== null) scoredTPCount++;
      }

      const stsParsed = parseScoreInput(draft.stsInput);
      const sasParsed = parseScoreInput(draft.sasInput);

      const { rataTP, nilaiAkhir } = computeScoreWithSTS(
        nilaiTP,
        tps,
        stsParsed.value,
        sasParsed.value,
        bobotTP,
        bobotSTS,
        bobotSAS,
      );

      const hasChosenTPStatus = tps.some(
        (tp) => typeof draft.tpStatus[tp.id] === "boolean",
      );

      // Utamakan pilihan tombol Tercapai/Belum; bila belum dipilih sama sekali, fallback ke skor TP
      const autoDesc = hasChosenTPStatus
        ? generateDescriptionsFromStatus(draft.tpStatus, tps)
        : generateDescriptions(nilaiTP, tps);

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
        stsValue: stsParsed.value,
        stsInvalid: stsParsed.invalid,
        sasValue: sasParsed.value,
        sasInvalid: sasParsed.invalid,
        scoredTPCount,
        hasChosenTPStatus,
        rataTP,
        nilaiAkhir,
        autoDesc,
        deskripsiTertinggi,
        deskripsiTerendah,
        hasInvalid:
          invalidTPIds.size > 0 || stsParsed.invalid || sasParsed.invalid,
      };
    });
  }, [students, drafts, tps, bobotTP, bobotSTS, bobotSAS]);

  const invalidCellCount = useMemo(() => {
    let total = 0;
    for (const r of computedRows) {
      total +=
        r.invalidTPIds.size + (r.stsInvalid ? 1 : 0) + (r.sasInvalid ? 1 : 0);
    }
    return total;
  }, [computedRows]);

  const filledStudentsCount = useMemo(
    () => computedRows.filter((r) => r.nilaiAkhir !== null).length,
    [computedRows],
  );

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

  const handleSaveAll = async () => {
    if (!selectedClass || !selectedSubject || !settings) return;

    if (
      !canTeacherAccessClassSubject(
        profile,
        selectedClass.id,
        selectedSubject.id,
      )
    ) {
      showToast(
        "error",
        "Anda tidak memiliki penugasan mengajar untuk kelas dan mata pelajaran ini.",
      );
      return;
    }

    if (invalidCellCount > 0) {
      showToast(
        "error",
        `Terdapat ${invalidCellCount} kolom nilai tidak valid. Pastikan seluruh nilai berada di rentang 0 sampai 100.`,
      );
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
          row.hasChosenTPStatus ||
          row.stsValue !== null ||
          row.sasValue !== null ||
          row.draft.deskripsiManual;

        if (!hasAnyData && !existingDocIds.has(docId)) {
          continue;
        }

        const cleanTpStatus: Record<string, boolean | null> = {};
        for (const tp of tps) {
          const val = row.draft.tpStatus[tp.id];
          cleanTpStatus[tp.id] = typeof val === "boolean" ? val : null;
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
            tpStatus: cleanTpStatus,
            rataTP: row.rataTP,
            nilaiSTS: row.stsValue,
            nilaiSAS: row.sasValue,
            bobotTP,
            bobotSTS,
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
        showToast(
          "error",
          "Belum ada nilai atau ketercapaian TP yang diisi untuk disimpan.",
        );
        return;
      }

      const CHUNK_SIZE = 400;
      const updatedIds = new Set(existingDocIds);
      const total = docsToWrite.length;
      let saved = 0;

      showToast("loading", `Menyimpan nilai 0/${total} siswa...`, {
        title: "Menyimpan Nilai",
        progress: 5,
      });

      for (let i = 0; i < total; i += CHUNK_SIZE) {
        const batch = writeBatch(db);
        const slice = docsToWrite.slice(i, i + CHUNK_SIZE);
        for (const item of slice) {
          batch.set(doc(db, "grades", item.id), item.data);
          updatedIds.add(item.id);
        }
        await batch.commit();
        saved += slice.length;
        showToast("loading", `Menyimpan nilai ${saved}/${total} siswa...`, {
          title: "Menyimpan Nilai",
          progress: Math.round((saved / total) * 100),
        });
      }

      setExistingDocIds(updatedIds);
      setIsDirty(false);
      showToast(
        "success",
        `Berhasil menyimpan nilai ${total} siswa untuk ${selectedSubject.namaMapel} ${formatClassLabel(selectedClass.namaKelas)}.`,
      );
    } catch (err) {
      console.error(err);
      showToast(
        "error",
        "Gagal menyimpan nilai ke database. Periksa koneksi internet Anda.",
      );
    } finally {
      setSaving(false);
    }
  };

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
        const st = row.draft.tpStatus[tp.id];
        record[`Status ${tp.kodeTP}`] =
          st === true ? "Tercapai" : st === false ? "Belum" : "";
      }

      record["Rata-rata TP"] =
        row.rataTP !== null ? Number(row.rataTP.toFixed(1)) : "";
      record["Nilai STS"] = row.stsValue !== null ? row.stsValue : "";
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
    showToast("success", `File ${fileName} berhasil diunduh.`);
  };

  const activeModalRow = useMemo(
    () =>
      editingStudent
        ? computedRows.find((r) => r.student.id === editingStudent.id) || null
        : null,
    [editingStudent, computedRows],
  );

  // Sinkronkan preview di modal saat toggle cepat status TP diklik
  useEffect(() => {
    if (activeModalRow && !activeModalRow.draft.deskripsiManual) {
      setModalTertinggi(activeModalRow.autoDesc.deskripsiTertinggi);
      setModalTerendah(activeModalRow.autoDesc.deskripsiTerendah);
    }
  }, [activeModalRow]);

  return (
    <ProtectedRoute allowedRoles={["guru"]}>
      <>
        <DashboardLayout title="Input Nilai & Ketercapaian TP">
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
                  <strong>Profil Sekolah & TA</strong> terlebih dahulu agar
                  nilai tersimpan pada semester yang tepat.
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
                ampu. Silakan hubungi operator sekolah untuk melengkapi
                pengaturan di menu <strong>Data Guru</strong>.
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

                {/* Bobot Nilai Akhir: 2 Input Manual (STS & SAS), TP Otomatis Sisa */}
                <div className="pt-3 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                      <SlidersHorizontal className="w-3.5 h-3.5 text-blue-700" />
                      Bobot Nilai Akhir:
                    </span>

                    <label className="inline-flex items-center gap-1.5">
                      <span>STS</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={bobotSTS}
                        onWheel={(e) => e.currentTarget.blur()}
                        onChange={(e) =>
                          handleSTSWeightChange(Number(e.target.value))
                        }
                        className="w-16 px-2 py-1 rounded-lg border border-slate-300 bg-white text-center text-xs font-semibold text-slate-900"
                      />
                      <span>%</span>
                    </label>

                    <span className="text-slate-400">+</span>

                    <label className="inline-flex items-center gap-1.5">
                      <span>SAS</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={bobotSAS}
                        onWheel={(e) => e.currentTarget.blur()}
                        onChange={(e) =>
                          handleSASWeightChange(Number(e.target.value))
                        }
                        className="w-16 px-2 py-1 rounded-lg border border-slate-300 bg-white text-center text-xs font-semibold text-slate-900"
                      />
                      <span>%</span>
                    </label>

                    <span className="text-slate-400">+</span>

                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-semibold ${
                        bobotTP > 0
                          ? "bg-blue-50 text-blue-800 border border-blue-200"
                          : "bg-slate-100 text-slate-500 border border-slate-200"
                      }`}
                    >
                      <span>TP (otomatis sisa):</span>
                      <span className="font-bold">{bobotTP}%</span>
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {WEIGHT_PRESETS.map((preset) => {
                      const active =
                        bobotSTS === preset.bobotSTS &&
                        bobotSAS === preset.bobotSAS;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() =>
                            applyPreset(preset.bobotSTS, preset.bobotSAS)
                          }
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

              {!loadingTable && selectedSubjectId && tps.length === 0 && (
                <div className="mb-5 bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-800 text-sm">
                  <div className="flex items-start gap-2.5">
                    <Info className="w-5 h-5 shrink-0 mt-0.5 text-amber-600" />
                    <span>
                      Belum ada <strong>Tujuan Pembelajaran (TP)</strong> untuk{" "}
                      <strong>{selectedSubject?.namaMapel}</strong> Kelas{" "}
                      {selectedClass?.tingkat} Semester {settings.semester}.
                      Anda tetap bisa mengisi nilai STS & SAS, atau tambahkan TP
                      agar tombol ketercapaian muncul.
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
                {tps.length > 0 && (
                  <div className="px-4 py-2 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                    <span>
                      Pilihan ketercapaian TP:{" "}
                      <strong className="text-emerald-700">✓ Tercapai</strong> •{" "}
                      <strong className="text-rose-600">✕ Belum</strong> (klik
                      ulang tombol aktif untuk mengosongkan).
                    </span>
                    <span className="text-slate-500">
                      Ikon mata membuka pratinjau deskripsi rapor otomatis.
                    </span>
                  </div>
                )}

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
                          <th className="px-3 py-3 font-semibold sticky left-11 z-10 bg-slate-50 border-r border-slate-200 min-w-[185px]">
                            Nama Siswa
                          </th>
                          {tps.map((tp) => (
                            <th
                              key={tp.id}
                              title={tp.deskripsiTP}
                              className="px-1.5 py-3 font-semibold text-center min-w-[74px] cursor-help"
                            >
                              <span className="inline-block bg-blue-50 text-blue-700 px-2 py-0.5 rounded font-mono text-[11px]">
                                {tp.kodeTP}
                              </span>
                            </th>
                          ))}
                          <th className="px-2 py-3 font-semibold text-center min-w-[72px] bg-slate-100/80">
                            Rata TP
                          </th>
                          <th className="px-1.5 py-3 font-semibold text-center min-w-[76px]">
                            STS
                          </th>
                          <th className="px-1.5 py-3 font-semibold text-center min-w-[76px]">
                            SAS
                          </th>
                          <th className="px-2 py-3 font-semibold text-center min-w-[68px] bg-blue-50/70 text-blue-800">
                            NA
                          </th>
                          <th className="px-3 py-3 font-semibold min-w-[235px]">
                            Ketercapaian TP
                          </th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-slate-100">
                        {computedRows.map((row, index) => (
                          <tr
                            key={row.student.id}
                            className="hover:bg-slate-50/60"
                          >
                            <td className="px-3 py-2 text-center text-xs text-slate-500 sticky left-0 z-10 bg-white border-r border-slate-200 align-middle">
                              {index + 1}
                            </td>
                            <td className="px-3 py-2 sticky left-11 z-10 bg-white border-r border-slate-200 align-middle">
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
                                  className="px-1.5 py-2 text-center align-middle"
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

                            <td className="px-2 py-2 text-center text-xs font-semibold text-slate-700 bg-slate-50/70 align-middle">
                              {row.rataTP !== null
                                ? row.rataTP.toFixed(1)
                                : "-"}
                            </td>

                            <td className="px-1.5 py-2 text-center align-middle">
                              <input
                                type="number"
                                min={0}
                                max={100}
                                step="any"
                                placeholder="-"
                                value={row.draft.stsInput}
                                onWheel={(e) => e.currentTarget.blur()}
                                onChange={(e) =>
                                  updateSTSInput(row.student.id, e.target.value)
                                }
                                className={`w-16 px-1.5 py-1.5 rounded-lg border text-center text-xs font-semibold focus:outline-none focus:ring-2 ${
                                  row.stsInvalid
                                    ? "border-red-500 bg-red-50 text-red-700 focus:ring-red-400"
                                    : "border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:ring-blue-500"
                                }`}
                              />
                            </td>

                            <td className="px-1.5 py-2 text-center align-middle">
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

                            <td className="px-2 py-2 text-center bg-blue-50/40 align-middle">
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
                                <span className="text-slate-400 text-xs">
                                  -
                                </span>
                              )}
                            </td>

                            {/* Tombol Ringkas Ketercapaian TP: Tercapai (✓) / Belum (✕) */}
                            <td className="px-3 py-2 align-middle">
                              <div className="flex items-center justify-between gap-2">
                                {tps.length === 0 ? (
                                  <span className="text-[11px] text-slate-400 italic">
                                    Belum ada TP
                                  </span>
                                ) : (
                                  <div className="flex flex-wrap gap-1 flex-1">
                                    {tps.map((tp) => {
                                      const st = row.draft.tpStatus[tp.id];
                                      return (
                                        <div
                                          key={tp.id}
                                          className="inline-flex items-center rounded-md border border-slate-200 overflow-hidden bg-white"
                                        >
                                          <span
                                            title={tp.deskripsiTP}
                                            className="px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700 bg-slate-50 border-r border-slate-200 cursor-help"
                                          >
                                            {tp.kodeTP}
                                          </span>
                                          <button
                                            type="button"
                                            title={`${tp.kodeTP}: Tercapai`}
                                            onClick={() =>
                                              toggleTPStatus(
                                                row.student.id,
                                                tp.id,
                                                true,
                                              )
                                            }
                                            className={`px-1.5 py-0.5 text-[10px] font-bold transition cursor-pointer ${
                                              st === true
                                                ? "bg-emerald-600 text-white"
                                                : "text-slate-400 hover:bg-emerald-50 hover:text-emerald-700"
                                            }`}
                                          >
                                            ✓
                                          </button>
                                          <button
                                            type="button"
                                            title={`${tp.kodeTP}: Belum Tercapai`}
                                            onClick={() =>
                                              toggleTPStatus(
                                                row.student.id,
                                                tp.id,
                                                false,
                                              )
                                            }
                                            className={`px-1.5 py-0.5 text-[10px] font-bold border-l border-slate-200 transition cursor-pointer ${
                                              st === false
                                                ? "bg-rose-500 text-white"
                                                : "text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                            }`}
                                          >
                                            ✕
                                          </button>
                                        </div>
                                      );
                                    })}
                                    {row.draft.deskripsiManual && (
                                      <span className="text-[10px] font-semibold bg-purple-100 text-purple-700 px-1.5 py-0.5 rounded self-center">
                                        Manual
                                      </span>
                                    )}
                                  </div>
                                )}

                                <button
                                  type="button"
                                  onClick={() => openDescModal(row)}
                                  title="Pratinjau / Edit Deskripsi Rapor"
                                  className="p-1.5 text-slate-500 hover:bg-blue-50 hover:text-blue-700 rounded-lg transition shrink-0 cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5" />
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
                <div className="mt-5 bg-white rounded-2xl border border-slate-200 p-5">
                  <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3 flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-blue-700" />
                    <span>
                      Referensi Tujuan Pembelajaran (
                      {selectedSubject?.namaMapel})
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

          {/* Modal Pratinjau & Pengaturan Cepat Ketercapaian / Deskripsi Rapor */}
          {editingStudent && activeModalRow && (
            <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl shadow-xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
                  <div>
                    <h3 className="font-bold text-slate-800 text-sm">
                      Ketercapaian & Deskripsi Rapor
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

                <div className="p-6 overflow-y-auto space-y-5">
                  {tps.length > 0 && (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                          Pilih Ketercapaian per TP
                        </p>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setAllTPStatusForStudent(editingStudent.id, true)
                            }
                            className="text-[11px] font-semibold px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                            <span>Semua Tercapai</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setAllTPStatusForStudent(editingStudent.id, false)
                            }
                            className="text-[11px] font-semibold px-2 py-1 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
                          >
                            Semua Belum
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setAllTPStatusForStudent(editingStudent.id, null)
                            }
                            className="text-[11px] font-medium px-2 py-1 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer"
                          >
                            Kosongkan
                          </button>
                        </div>
                      </div>

                      <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                        {tps.map((tp) => {
                          const st = activeModalRow.draft.tpStatus[tp.id];
                          return (
                            <div
                              key={tp.id}
                              className="p-2.5 flex items-center justify-between gap-3 text-xs"
                            >
                              <div className="flex items-start gap-2 flex-1">
                                <span className="font-mono font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded shrink-0">
                                  {tp.kodeTP}
                                </span>
                                <span className="text-slate-700 leading-snug">
                                  {tp.deskripsiTP}
                                </span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    toggleTPStatus(
                                      editingStudent.id,
                                      tp.id,
                                      true,
                                    )
                                  }
                                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                                    st === true
                                      ? "bg-emerald-600 border-emerald-600 text-white"
                                      : "bg-white border-slate-300 text-slate-600 hover:bg-emerald-50"
                                  }`}
                                >
                                  Tercapai
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    toggleTPStatus(
                                      editingStudent.id,
                                      tp.id,
                                      false,
                                    )
                                  }
                                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                                    st === false
                                      ? "bg-rose-500 border-rose-500 text-white"
                                      : "bg-white border-slate-300 text-slate-600 hover:bg-rose-50"
                                  }`}
                                >
                                  Belum
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="space-y-3 pt-2 border-t border-slate-100">
                    <p className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                      Teks Deskripsi yang Dicetak di Rapor
                    </p>
                    <div>
                      <label className="block text-xs font-medium text-emerald-800 mb-1">
                        Capaian Tercapai / Tertinggi
                      </label>
                      <textarea
                        rows={2}
                        value={modalTertinggi}
                        onChange={(e) => setModalTertinggi(e.target.value)}
                        placeholder="Akan terisi otomatis saat memilih Tercapai..."
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-rose-700 mb-1">
                        Capaian yang Perlu Pendampingan
                      </label>
                      <textarea
                        rows={2}
                        value={modalTerendah}
                        onChange={(e) => setModalTerendah(e.target.value)}
                        placeholder="Akan terisi otomatis saat memilih Belum..."
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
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
                        Tutup
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveManualDesc}
                        className="bg-blue-700 hover:bg-blue-800 text-white font-semibold px-4 py-2 rounded-xl text-sm cursor-pointer"
                      >
                        Simpan Teks Manual
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </DashboardLayout>

        <FloatingToast toast={toast} onClose={clearToast} />
      </>
    </ProtectedRoute>
  );
}
