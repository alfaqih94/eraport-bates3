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
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import ProtectedRoute from "@/components/ProtectedRoute";
import DashboardLayout from "@/components/DashboardLayout";
import FloatingToast, { useToast } from "@/components/FloatingToast";
import ConfirmModal, { useConfirm } from "@/components/ConfirmModal";
import { exportLegerExcel } from "@/lib/exportLeger";
import {
  CATATAN_WALI_TEMPLATES,
  EXTRACURRICULAR_SUGGESTIONS,
  formatTingkatRapor,
  getDefaultKeputusan,
  makeClassReportDocId,
  parseAttendanceNumber,
} from "@/lib/reports";
import {
  formatClassLabel,
  getWaliKelasClasses,
  isWaliKelasOfClass,
  sortClasses,
  sortSubjects,
} from "@/lib/teaching";
import {
  ClassData,
  ClassReportData,
  ExtracurricularItem,
  ExtracurricularPredikat,
  GradeData,
  SchoolSettings,
  StudentData,
  SubjectData,
} from "@/types";
import {
  Save,
  Loader2,
  AlertCircle,
  Download,
  Printer,
  ClipboardEdit,
  Plus,
  Trash2,
  X,
  Users,
  BookOpen,
  FileCheck2,
  MessageSquareText,
  ShieldAlert,
  Sparkles,
  RotateCcw,
  Check,
  Search,
  LayoutGrid,
  Table2,
  Minus,
} from "lucide-react";

interface AttendanceDraft {
  sakit: string;
  izin: string;
  alfa: string;
}

interface KarakterOption {
  id: string;
  label: string;
  clause: string;
  polarity: "positif" | "negatif";
}

interface KarakterCategory {
  key: string;
  name: string;
  positif: KarakterOption;
  negatif: KarakterOption;
}

type ViewMode = "auto" | "card" | "table";
type StatusFilter = "all" | "no_note" | "incomplete_grades" | "dirty";

const NO_SPINNER_CLS =
  "[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none";

const KARAKTER_CATEGORIES: KarakterCategory[] = [
  {
    key: "akademik",
    name: "Akademik & Belajar",
    positif: {
      id: "akademik_pos",
      label: "Cepat Memahami",
      clause:
        "menunjukkan pemahaman yang baik serta mampu mengikuti materi pelajaran secara optimal",
      polarity: "positif",
    },
    negatif: {
      id: "akademik_neg",
      label: "Perlu Bimbingan",
      clause:
        "masih memerlukan bimbingan tambahan dalam memahami beberapa materi pelajaran",
      polarity: "negatif",
    },
  },
  {
    key: "disiplin",
    name: "Kedisiplinan",
    positif: {
      id: "disiplin_pos",
      label: "Disiplin & Tepat Waktu",
      clause:
        "sangat disiplin, hadir tepat waktu, dan selalu menaati tata tertib sekolah",
      polarity: "positif",
    },
    negatif: {
      id: "disiplin_neg",
      label: "Kurang Disiplin",
      clause:
        "perlu meningkatkan kedisiplinan dalam menaati tata tertib sekolah serta ketepatan waktu hadir",
      polarity: "negatif",
    },
  },
  {
    key: "tanggung_jawab",
    name: "Tanggung Jawab",
    positif: {
      id: "tanggung_jawab_pos",
      label: "Tertib Tugas",
      clause:
        "memiliki rasa tanggung jawab yang tinggi dan selalu menyelesaikan tugas tepat waktu",
      polarity: "positif",
    },
    negatif: {
      id: "tanggung_jawab_neg",
      label: "Sering Menunda Tugas",
      clause:
        "perlu membiasakan diri menyelesaikan tugas tepat waktu tanpa sering diingatkan",
      polarity: "negatif",
    },
  },
  {
    key: "sikap",
    name: "Sikap & Sopan Santun",
    positif: {
      id: "sikap_pos",
      label: "Sopan & Santun",
      clause:
        "menunjukkan sikap ramah, sopan santun, serta menghormati guru dan teman",
      polarity: "positif",
    },
    negatif: {
      id: "sikap_neg",
      label: "Perlu Jaga Sikap",
      clause:
        "perlu lebih menjaga sikap, tutur kata, dan rasa hormat kepada guru maupun teman",
      polarity: "negatif",
    },
  },
  {
    key: "keaktifan",
    name: "Keaktifan & Percaya Diri",
    positif: {
      id: "keaktifan_pos",
      label: "Aktif & Percaya Diri",
      clause:
        "aktif berpartisipasi, berani bertanya, dan percaya diri menyampaikan pendapat di kelas",
      polarity: "positif",
    },
    negatif: {
      id: "keaktifan_neg",
      label: "Pasif / Kurang PD",
      clause:
        "perlu didorong agar lebih percaya diri, aktif bertanya, dan berani terlibat dalam kegiatan kelas",
      polarity: "negatif",
    },
  },
  {
    key: "fokus",
    name: "Fokus Belajar",
    positif: {
      id: "fokus_pos",
      label: "Fokus & Tekun",
      clause:
        "mampu berkonsentrasi dengan baik dan tekun mengikuti proses pembelajaran",
      polarity: "positif",
    },
    negatif: {
      id: "fokus_neg",
      label: "Kurang Fokus",
      clause:
        "perlu melatih konsentrasi agar tidak mudah teralihkan atau bercanda saat belajar berlangsung",
      polarity: "negatif",
    },
  },
  {
    key: "sosial",
    name: "Kerja Sama & Sosial",
    positif: {
      id: "sosial_pos",
      label: "Kompak & Peduli",
      clause: "mudah bekerja sama dalam kelompok serta senang membantu teman",
      polarity: "positif",
    },
    negatif: {
      id: "sosial_neg",
      label: "Perlu Kerja Sama",
      clause:
        "perlu belajar lebih sabar, mau berbagi peran, dan bekerja sama dengan teman sebaya",
      polarity: "negatif",
    },
  },
  {
    key: "mandiri",
    name: "Kemandirian",
    positif: {
      id: "mandiri_pos",
      label: "Mandiri",
      clause:
        "sudah mampu belajar serta menyiapkan perlengkapan sekolah secara mandiri",
      polarity: "positif",
    },
    negatif: {
      id: "mandiri_neg",
      label: "Masih Bergantung",
      clause:
        "perlu dilatih agar lebih mandiri dalam belajar serta menyiapkan kebutuhan sekolah sendiri",
      polarity: "negatif",
    },
  },
  {
    key: "kerapian",
    name: "Kerapian & Kebersihan",
    positif: {
      id: "kerapian_pos",
      label: "Rapi & Bersih",
      clause:
        "selalu menjaga kerapian berpakaian, tulisan, serta kebersihan lingkungan kelas",
      polarity: "positif",
    },
    negatif: {
      id: "kerapian_neg",
      label: "Kurang Rapi",
      clause:
        "perlu lebih memperhatikan kerapian tulisan, seragam, serta kebersihan meja dan kelas",
      polarity: "negatif",
    },
  },
  {
    key: "kehadiran",
    name: "Kehadiran",
    positif: {
      id: "kehadiran_pos",
      label: "Rajin Hadir",
      clause:
        "rajin hadir ke sekolah dan hampir tidak pernah absen selama semester ini",
      polarity: "positif",
    },
    negatif: {
      id: "kehadiran_neg",
      label: "Sering Absen",
      clause:
        "perlu meningkatkan kehadiran di sekolah agar tidak tertinggal materi pembelajaran",
      polarity: "negatif",
    },
  },
];

const ALL_KARAKTER_OPTIONS: KarakterOption[] = KARAKTER_CATEGORIES.flatMap(
  (c) => [c.positif, c.negatif],
);

const KARAKTER_BY_ID = new Map(ALL_KARAKTER_OPTIONS.map((o) => [o.id, o]));

const PREDIKAT_OPTIONS: ExtracurricularPredikat[] = [
  "Sangat Baik",
  "Baik",
  "Cukup",
  "Kurang",
];

function adjustAttendanceValue(raw: string, delta: number): string {
  const current = parseAttendanceNumber(raw);
  return String(Math.max(0, current + delta));
}

function formatCallName(raw: string): string {
  const clean = raw.trim();
  if (!clean) return "";
  if (clean === clean.toLowerCase()) {
    return clean.charAt(0).toUpperCase() + clean.slice(1);
  }
  return clean;
}

function getStudentCallName(student: StudentData): string {
  const panggilan = student.namaPanggilan?.trim();
  if (panggilan) return formatCallName(panggilan);
  const firstWord = (student.namaLengkap || "").trim().split(/\s+/)[0] || "";
  return formatCallName(firstWord) || "Siswa";
}

function replaceAnanda(text: string, panggilan: string): string {
  const safeName = formatCallName(panggilan) || "Siswa";
  return text.replace(/\bananda\b/gi, safeName);
}

function buildCatatanWali(selectedIds: string[], panggilan: string): string {
  const name = formatCallName(panggilan) || "Siswa";
  const selectedSet = new Set(selectedIds);
  const orderedSelected = ALL_KARAKTER_OPTIONS.filter((opt) =>
    selectedSet.has(opt.id),
  );
  if (orderedSelected.length === 0) return "";

  const positives = orderedSelected.filter((o) => o.polarity === "positif");
  const negatives = orderedSelected.filter((o) => o.polarity === "negatif");

  const sentences: string[] = [];

  positives.forEach((item, idx) => {
    if (idx === 0) {
      sentences.push(`Pada semester ini, ${name} ${item.clause}.`);
    } else if (idx === 1) {
      sentences.push(`Selain itu, ${name} juga ${item.clause}.`);
    } else if (idx === 2) {
      sentences.push(`${name} pun ${item.clause}.`);
    } else if (idx === 3) {
      sentences.push(`Tidak hanya itu, ${name} ${item.clause}.`);
    } else {
      sentences.push(`Lebih lanjut, ${name} ${item.clause}.`);
    }
  });

  negatives.forEach((item, idx) => {
    if (idx === 0) {
      sentences.push(
        positives.length > 0
          ? `Namun, ${name} ${item.clause}.`
          : `Pada semester ini, ${name} ${item.clause}.`,
      );
    } else if (idx === 1) {
      sentences.push(`Selain itu, ${name} juga ${item.clause}.`);
    } else if (idx === 2) {
      sentences.push(`Di samping itu, ${name} ${item.clause}.`);
    } else if (idx === 3) {
      sentences.push(`Tidak hanya itu, ${name} ${item.clause}.`);
    } else {
      sentences.push(`Lebih lanjut, ${name} ${item.clause}.`);
    }
  });

  if (positives.length > 0 && negatives.length === 0) {
    sentences.push(
      `Pertahankan terus semangat belajar dan sikap baik tersebut. Semoga ${name} semakin berkembang dan meraih hasil yang lebih baik pada semester berikutnya.`,
    );
  } else if (positives.length === 0 && negatives.length > 0) {
    sentences.push(
      `Dengan semangat berlatih serta pendampingan bersama antara sekolah dan orang tua, ${name} diharapkan dapat menunjukkan perkembangan yang jauh lebih baik pada semester berikutnya.`,
    );
  } else {
    sentences.push(
      `Terus pertahankan kebaikan yang sudah dimiliki. Dengan bimbingan bersama antara guru dan orang tua, ${name} pasti mampu memperbaiki hal-hal tersebut dan berkembang lebih optimal pada semester berikutnya.`,
    );
  }

  return sentences.join(" ");
}

export default function WaliKelasPage() {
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

  const [selectedClassId, setSelectedClassId] = useState("");
  const [students, setStudents] = useState<StudentData[]>([]);
  const [gradesByStudentSubject, setGradesByStudentSubject] = useState<
    Record<string, Record<string, GradeData>>
  >({});
  const [reportsByStudent, setReportsByStudent] = useState<
    Record<string, ClassReportData>
  >({});
  const [attendanceDrafts, setAttendanceDrafts] = useState<
    Record<string, AttendanceDraft>
  >({});
  const [dirtyStudentIds, setDirtyStudentIds] = useState<Set<string>>(
    new Set(),
  );

  const [viewMode, setViewMode] = useState<ViewMode>("auto");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const [loadingTable, setLoadingTable] = useState(false);
  const [savingAttendance, setSavingAttendance] = useState(false);
  const [exportingLeger, setExportingLeger] = useState(false);

  const [editingStudent, setEditingStudent] = useState<StudentData | null>(
    null,
  );
  const [modalSakit, setModalSakit] = useState("0");
  const [modalIzin, setModalIzin] = useState("0");
  const [modalAlfa, setModalAlfa] = useState("0");
  const [modalEkskul, setModalEkskul] = useState<ExtracurricularItem[]>([]);
  const [modalCatatan, setModalCatatan] = useState("");
  const [modalPanggilan, setModalPanggilan] = useState("");
  const [modalSelectedTraits, setModalSelectedTraits] = useState<string[]>([]);
  const [modalKeputusan, setModalKeputusan] = useState("");
  const [savingModal, setSavingModal] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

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
          "Gagal memuat data kelas dan pengaturan sekolah.",
        );
      } finally {
        setInitLoading(false);
      }
    }

    init();
  }, []);

  const waliClasses = useMemo(
    () => getWaliKelasClasses(profile?.uid, classes),
    [profile?.uid, classes],
  );

  useEffect(() => {
    if (initLoading) return;
    if (waliClasses.length === 0) {
      setSelectedClassId("");
      return;
    }
    if (!waliClasses.some((c) => c.id === selectedClassId)) {
      setSelectedClassId(waliClasses[0].id);
    }
  }, [initLoading, waliClasses, selectedClassId]);

  const selectedClass = useMemo(
    () => waliClasses.find((c) => c.id === selectedClassId) || null,
    [waliClasses, selectedClassId],
  );

  const classSubjects = useMemo(() => {
    if (!selectedClass) return [];
    return subjects.filter((m) =>
      (m.tingkatList || []).includes(selectedClass.tingkat),
    );
  }, [subjects, selectedClass]);

  const loadClassData = useCallback(async () => {
    if (
      !selectedClass ||
      !settings?.tahunAjaran ||
      !settings?.semester ||
      !isWaliKelasOfClass(profile?.uid, selectedClass.id, classes)
    ) {
      setStudents([]);
      setGradesByStudentSubject({});
      setReportsByStudent({});
      setAttendanceDrafts({});
      setDirtyStudentIds(new Set());
      return;
    }

    setLoadingTable(true);

    try {
      const [studentsSnap, gradesSnap, reportsSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, "students"),
            where("classId", "==", selectedClass.id),
          ),
        ),
        getDocs(
          query(
            collection(db, "grades"),
            where("tahunAjaran", "==", settings.tahunAjaran),
            where("semester", "==", settings.semester),
          ),
        ),
        getDocs(
          query(
            collection(db, "class_reports"),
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
      const studentIdSet = new Set(studentList.map((s) => s.id));

      const gMap: Record<string, Record<string, GradeData>> = {};
      gradesSnap.docs.forEach((d) => {
        const g = d.data() as GradeData;
        if (!studentIdSet.has(g.studentId)) return;
        if (!gMap[g.studentId]) gMap[g.studentId] = {};
        gMap[g.studentId][g.subjectId] = { ...g, id: d.id };
      });

      const rMap: Record<string, ClassReportData> = {};
      reportsSnap.docs.forEach((d) => {
        const r = d.data() as ClassReportData;
        if (!studentIdSet.has(r.studentId)) return;
        rMap[r.studentId] = { ...r, id: d.id };
      });

      const attDrafts: Record<string, AttendanceDraft> = {};
      for (const s of studentList) {
        const rep = rMap[s.id];
        attDrafts[s.id] = {
          sakit: String(rep?.sakit ?? 0),
          izin: String(rep?.izin ?? 0),
          alfa: String(rep?.alfa ?? 0),
        };
      }

      setStudents(studentList);
      setGradesByStudentSubject(gMap);
      setReportsByStudent(rMap);
      setAttendanceDrafts(attDrafts);
      setDirtyStudentIds(new Set());
    } catch (err) {
      console.error(err);
      showToastRef.current("error", "Gagal memuat rekap kelas dari Firestore.");
    } finally {
      setLoadingTable(false);
    }
  }, [selectedClass, settings, profile?.uid, classes]);

  useEffect(() => {
    if (!initLoading) {
      loadClassData();
    }
  }, [initLoading, loadClassData]);

  const handleSelectClass = async (nextId: string) => {
    if (nextId === selectedClassId) return;
    if (dirtyStudentIds.size > 0) {
      const ok = await confirm({
        title: "Absensi Belum Disimpan",
        message: `Ada ${dirtyStudentIds.size} perubahan absensi yang belum disimpan. Jika Anda pindah kelas sekarang, perubahan tersebut akan hilang.`,
        confirmLabel: "Tetap Pindah",
        cancelLabel: "Batal",
        variant: "warning",
      });
      if (!ok) return;
    }
    setSearchQuery("");
    setStatusFilter("all");
    setSelectedClassId(nextId);
  };

  const updateAttendance = (
    studentId: string,
    field: keyof AttendanceDraft,
    value: string,
  ) => {
    setAttendanceDrafts((prev) => ({
      ...prev,
      [studentId]: {
        ...(prev[studentId] || { sakit: "0", izin: "0", alfa: "0" }),
        [field]: value,
      },
    }));
    setDirtyStudentIds((prev) => {
      const next = new Set(prev);
      next.add(studentId);
      return next;
    });
  };

  const summaryRows = useMemo(() => {
    return students.map((student, index) => {
      const gSubMap = gradesByStudentSubject[student.id] || {};
      let scoredCount = 0;
      let sumNA = 0;

      for (const sub of classSubjects) {
        const na = gSubMap[sub.id]?.nilaiAkhir;
        if (typeof na === "number" && Number.isFinite(na)) {
          scoredCount++;
          sumNA += na;
        }
      }

      const avgNA =
        scoredCount > 0 ? Math.round((sumNA / scoredCount) * 10) / 10 : null;
      const report = reportsByStudent[student.id] || null;
      const att = attendanceDrafts[student.id] || {
        sakit: "0",
        izin: "0",
        alfa: "0",
      };

      return {
        index,
        student,
        scoredCount,
        totalSubjects: classSubjects.length,
        isGradeComplete:
          classSubjects.length > 0 && scoredCount === classSubjects.length,
        avgNA,
        report,
        att,
      };
    });
  }, [
    students,
    gradesByStudentSubject,
    classSubjects,
    reportsByStudent,
    attendanceDrafts,
  ]);

  const classStats = useMemo(() => {
    const completeGrades = summaryRows.filter((r) => r.isGradeComplete).length;
    const filledNotes = summaryRows.filter((r) =>
      Boolean(r.report?.catatanWali?.trim()),
    ).length;
    return {
      totalStudents: students.length,
      totalSubjects: classSubjects.length,
      completeGrades,
      filledNotes,
      missingNotes: students.length - filledNotes,
      incompleteGrades: students.length - completeGrades,
    };
  }, [summaryRows, students.length, classSubjects.length]);

  const filteredSummaryRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return summaryRows.filter((row) => {
      if (statusFilter === "no_note" && row.report?.catatanWali?.trim()) {
        return false;
      }
      if (statusFilter === "incomplete_grades" && row.isGradeComplete) {
        return false;
      }
      if (statusFilter === "dirty" && !dirtyStudentIds.has(row.student.id)) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        row.student.namaLengkap,
        row.student.namaPanggilan ?? "",
        row.student.nis ?? "",
        row.student.nisn ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [summaryRows, searchQuery, statusFilter, dirtyStudentIds]);

  const handleSaveAllAttendance = async () => {
    if (!selectedClass || !settings || dirtyStudentIds.size === 0) return;

    if (!isWaliKelasOfClass(profile?.uid, selectedClass.id, classes)) {
      showToast(
        "error",
        "Hanya Wali Kelas yang berhak menyimpan absensi kelas ini.",
      );
      return;
    }

    const targets = Array.from(dirtyStudentIds);
    setSavingAttendance(true);
    showToast("loading", `Menyimpan absensi ${targets.length} siswa...`);

    try {
      const nowIso = new Date().toISOString();
      const updatedReports = { ...reportsByStudent };
      const normalizedDrafts = { ...attendanceDrafts };

      const CHUNK_SIZE = 400;
      for (let i = 0; i < targets.length; i += CHUNK_SIZE) {
        const batch = writeBatch(db);
        const slice = targets.slice(i, i + CHUNK_SIZE);

        for (const studentId of slice) {
          const docId = makeClassReportDocId(
            studentId,
            settings.tahunAjaran,
            settings.semester,
          );
          const existing = reportsByStudent[studentId];
          const draft = attendanceDrafts[studentId] || {
            sakit: "0",
            izin: "0",
            alfa: "0",
          };
          const sakit = parseAttendanceNumber(draft.sakit);
          const izin = parseAttendanceNumber(draft.izin);
          const alfa = parseAttendanceNumber(draft.alfa);

          const payload: ClassReportData = {
            id: docId,
            studentId,
            classId: selectedClass.id,
            tahunAjaran: settings.tahunAjaran,
            semester: settings.semester,
            sakit,
            izin,
            alfa,
            ekstrakurikuler: existing?.ekstrakurikuler || [],
            catatanWali: existing?.catatanWali || "",
            keputusanNaik: existing?.keputusanNaik || "",
            updatedBy: profile?.uid || "",
            updatedAt: nowIso,
          };

          batch.set(doc(db, "class_reports", docId), payload);
          updatedReports[studentId] = payload;
          normalizedDrafts[studentId] = {
            sakit: String(sakit),
            izin: String(izin),
            alfa: String(alfa),
          };
        }

        await batch.commit();
      }

      setReportsByStudent(updatedReports);
      setAttendanceDrafts(normalizedDrafts);
      setDirtyStudentIds(new Set());
      showToast(
        "success",
        `Absensi untuk ${targets.length} siswa berhasil disimpan.`,
      );
    } catch (err) {
      console.error(err);
      showToast(
        "error",
        "Gagal menyimpan data absensi. Periksa koneksi internet Anda.",
      );
    } finally {
      setSavingAttendance(false);
    }
  };

  const openDetailModal = (student: StudentData) => {
    const existing = reportsByStudent[student.id];
    const att = attendanceDrafts[student.id] || {
      sakit: String(existing?.sakit ?? 0),
      izin: String(existing?.izin ?? 0),
      alfa: String(existing?.alfa ?? 0),
    };

    setEditingStudent(student);
    setModalSakit(att.sakit);
    setModalIzin(att.izin);
    setModalAlfa(att.alfa);
    setModalEkskul(
      existing?.ekstrakurikuler
        ? existing.ekstrakurikuler.map((e) => ({ ...e }))
        : [],
    );
    setModalCatatan(existing?.catatanWali || "");
    setModalPanggilan(getStudentCallName(student));
    setModalSelectedTraits([]);

    const defaultDecision =
      settings?.semester === "Genap" && selectedClass
        ? getDefaultKeputusan(selectedClass.tingkat)
        : "";
    setModalKeputusan(existing?.keputusanNaik || defaultDecision);
    setModalError(null);
  };

  const effectiveCallName = useMemo(() => {
    if (modalPanggilan.trim()) return formatCallName(modalPanggilan);
    if (editingStudent) return getStudentCallName(editingStudent);
    return "Siswa";
  }, [modalPanggilan, editingStudent]);

  const selectedTraitCounts = useMemo(() => {
    let positif = 0;
    let negatif = 0;
    for (const id of modalSelectedTraits) {
      const opt = KARAKTER_BY_ID.get(id);
      if (opt?.polarity === "positif") positif++;
      else if (opt?.polarity === "negatif") negatif++;
    }
    return { positif, negatif };
  }, [modalSelectedTraits]);

  const hasAnandaInNote = useMemo(
    () => /\bananda\b/i.test(modalCatatan),
    [modalCatatan],
  );

  const handleToggleKarakter = (
    category: KarakterCategory,
    traitId: string,
  ) => {
    const nextIds = modalSelectedTraits.includes(traitId)
      ? modalSelectedTraits.filter((id) => id !== traitId)
      : [
          ...modalSelectedTraits.filter(
            (id) => id !== category.positif.id && id !== category.negatif.id,
          ),
          traitId,
        ];

    setModalSelectedTraits(nextIds);
    setModalCatatan(
      nextIds.length > 0 ? buildCatatanWali(nextIds, effectiveCallName) : "",
    );
  };

  const handleChangeModalPanggilan = (value: string) => {
    setModalPanggilan(value);
    if (modalSelectedTraits.length > 0 && editingStudent) {
      const nextCall =
        formatCallName(value) || getStudentCallName(editingStudent);
      setModalCatatan(buildCatatanWali(modalSelectedTraits, nextCall));
    }
  };

  const handleResetKarakter = () => {
    setModalSelectedTraits([]);
    setModalCatatan("");
  };

  const handleApplyLegacyTemplate = (tplText: string) => {
    setModalSelectedTraits([]);
    setModalCatatan(replaceAnanda(tplText, effectiveCallName));
  };

  const handleReplaceAnandaInNote = () => {
    setModalCatatan((prev) => replaceAnanda(prev, effectiveCallName));
  };

  const handleAddEkskul = () => {
    setModalEkskul((prev) => [
      ...prev,
      { nama: "", predikat: "Baik", keterangan: "" },
    ]);
  };

  const handleUpdateEkskul = (
    idx: number,
    field: keyof ExtracurricularItem,
    value: string,
  ) => {
    setModalEkskul((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item)),
    );
  };

  const handleRemoveEkskul = (idx: number) => {
    setModalEkskul((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveModal = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingStudent || !selectedClass || !settings) return;
    setModalError(null);

    if (!isWaliKelasOfClass(profile?.uid, selectedClass.id, classes)) {
      const errMsg = "Hanya Wali Kelas yang berhak mengubah data rapor ini.";
      setModalError(errMsg);
      showToast("error", errMsg);
      return;
    }

    const cleanedEkskul = modalEkskul
      .map((item) => ({
        nama: item.nama.trim(),
        predikat: item.predikat,
        keterangan: item.keterangan.trim(),
      }))
      .filter((item) => item.nama.length > 0);

    const sakit = parseAttendanceNumber(modalSakit);
    const izin = parseAttendanceNumber(modalIzin);
    const alfa = parseAttendanceNumber(modalAlfa);
    const docId = makeClassReportDocId(
      editingStudent.id,
      settings.tahunAjaran,
      settings.semester,
    );

    const payload: ClassReportData = {
      id: docId,
      studentId: editingStudent.id,
      classId: selectedClass.id,
      tahunAjaran: settings.tahunAjaran,
      semester: settings.semester,
      sakit,
      izin,
      alfa,
      ekstrakurikuler: cleanedEkskul,
      catatanWali: modalCatatan.trim(),
      keputusanNaik: settings.semester === "Genap" ? modalKeputusan.trim() : "",
      updatedBy: profile?.uid || "",
      updatedAt: new Date().toISOString(),
    };

    setSavingModal(true);
    showToast("loading", `Menyimpan data ${editingStudent.namaLengkap}...`);
    try {
      await setDoc(doc(db, "class_reports", docId), payload);

      setReportsByStudent((prev) => ({
        ...prev,
        [editingStudent.id]: payload,
      }));
      setAttendanceDrafts((prev) => ({
        ...prev,
        [editingStudent.id]: {
          sakit: String(sakit),
          izin: String(izin),
          alfa: String(alfa),
        },
      }));
      setDirtyStudentIds((prev) => {
        const next = new Set(prev);
        next.delete(editingStudent.id);
        return next;
      });

      showToast(
        "success",
        `Data rapor wali kelas untuk ${editingStudent.namaLengkap} berhasil disimpan.`,
      );
      setEditingStudent(null);
    } catch (err) {
      console.error(err);
      const errMsg = "Gagal menyimpan data wali kelas. Coba lagi.";
      setModalError(errMsg);
      showToast("error", errMsg);
    } finally {
      setSavingModal(false);
    }
  };

  const handleExportLegerExcel = async () => {
    if (!selectedClass || !settings || students.length === 0) return;
    setExportingLeger(true);
    showToast("loading", "Menyiapkan file Leger Excel...");
    try {
      await exportLegerExcel({
        settings,
        cls: selectedClass,
        students,
        subjects: classSubjects,
        gradesByStudentSubject,
        waliKelas: {
          nama: profile?.nama || "",
          nip: profile?.nip,
        },
      });
      showToast("success", "File Leger Excel berhasil diunduh.");
    } catch (err) {
      console.error(err);
      showToast(
        "error",
        err instanceof Error ? err.message : "Gagal membuat file Leger Excel.",
      );
    } finally {
      setExportingLeger(false);
    }
  };

  const cardContainerCls =
    viewMode === "card"
      ? "block"
      : viewMode === "table"
        ? "hidden"
        : "block lg:hidden";

  const tableContainerCls =
    viewMode === "table"
      ? "block"
      : viewMode === "card"
        ? "hidden"
        : "hidden lg:block";

  const showMobileBar = !initLoading && !loadingTable && summaryRows.length > 0;

  return (
    <ProtectedRoute allowedRoles={["guru"]}>
      <>
        <DashboardLayout title="Data Wali Kelas">
          {initLoading ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 flex items-center justify-center gap-2 text-slate-500 text-sm">
              <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
              <span>Memuat data wali kelas...</span>
            </div>
          ) : !settings?.tahunAjaran || classes.length === 0 ? (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-6 text-amber-800 text-sm flex items-start gap-3">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-amber-600" />
              <div>
                <p className="font-semibold">
                  Pengaturan Sekolah atau Data Kelas belum siap
                </p>
                <p className="mt-1">
                  Minta Administrator melengkapi menu{" "}
                  <strong>Profil Sekolah &amp; TA</strong> dan{" "}
                  <strong>Data Kelas</strong> terlebih dahulu.
                </p>
              </div>
            </div>
          ) : waliClasses.length === 0 ? (
            <div className="mx-auto mt-10 max-w-lg rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center text-slate-900">
              <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-amber-600" />
              <h2 className="text-lg font-bold">Akses Khusus Wali Kelas</h2>
              <p className="mt-2 text-sm text-slate-700">
                Pengisian ekstrakurikuler, absensi (sakit/izin/alfa), catatan
                wali kelas, keputusan kenaikan, dan cetak rapor hanya dapat
                diakses oleh guru yang ditetapkan sebagai Wali Kelas di menu{" "}
                <strong>Data Kelas</strong>.
              </p>
            </div>
          ) : (
            <div className={showMobileBar ? "pb-24 lg:pb-0" : ""}>
              {/* Filter Kelas & Tombol Aksi */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 mb-4 space-y-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="text-xs text-slate-600">
                    Periode Aktif:{" "}
                    <strong className="text-slate-900">
                      TA {settings.tahunAjaran} • Semester {settings.semester}
                    </strong>
                  </div>
                  {dirtyStudentIds.size > 0 && (
                    <span className="text-xs bg-amber-100 text-amber-800 px-2.5 py-0.5 rounded-full font-semibold">
                      {dirtyStudentIds.size} perubahan absensi belum disimpan
                    </span>
                  )}
                </div>

                <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 sm:gap-4">
                  <div className="w-full lg:max-w-sm">
                    <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                      Kelas Perwalian Anda
                    </label>
                    <select
                      value={selectedClassId}
                      onChange={(e) => void handleSelectClass(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {waliClasses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {formatClassLabel(c.namaKelas)} (Fase {c.fase})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleSaveAllAttendance}
                      disabled={savingAttendance || dirtyStudentIds.size === 0}
                      className="col-span-2 sm:col-span-1 min-h-[44px] justify-center bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 text-white font-semibold px-4 py-2.5 rounded-xl text-sm flex items-center gap-1.5 transition cursor-pointer"
                    >
                      {savingAttendance ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Save className="w-4 h-4" />
                      )}
                      <span>
                        Simpan Absensi
                        {dirtyStudentIds.size > 0
                          ? ` (${dirtyStudentIds.size})`
                          : ""}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleExportLegerExcel}
                      disabled={
                        loadingTable ||
                        exportingLeger ||
                        summaryRows.length === 0 ||
                        classSubjects.length === 0
                      }
                      className="min-h-[44px] justify-center bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 border border-slate-300 font-semibold px-3.5 py-2.5 rounded-xl text-sm flex items-center gap-1.5 transition cursor-pointer"
                    >
                      {exportingLeger ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Download className="w-4 h-4" />
                      )}
                      <span>Leger Excel</span>
                    </button>

                    <Link
                      href={`/guru/cetak?classId=${selectedClassId}&mode=all`}
                      className="min-h-[44px] justify-center bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-4 py-2.5 rounded-xl text-sm flex items-center gap-1.5 transition"
                    >
                      <Printer className="w-4 h-4" />
                      <span>Cetak 1 Kelas</span>
                    </Link>
                  </div>
                </div>
              </div>

              {/* Kartu Progres Kelengkapan */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 mb-4">
                <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 flex items-center gap-2.5 sm:gap-3 shadow-sm">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                    <Users className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-slate-500 truncate">
                      Jumlah Siswa
                    </p>
                    <p className="text-lg sm:text-xl font-bold text-slate-800">
                      {classStats.totalStudents}
                    </p>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 flex items-center gap-2.5 sm:gap-3 shadow-sm">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
                    <BookOpen className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-slate-500 truncate">
                      Mapel Aktif
                    </p>
                    <p className="text-lg sm:text-xl font-bold text-slate-800">
                      {classStats.totalSubjects}
                    </p>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 flex items-center gap-2.5 sm:gap-3 shadow-sm">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                    <FileCheck2 className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-slate-500 truncate">
                      Nilai Lengkap
                    </p>
                    <p className="text-lg sm:text-xl font-bold text-slate-800">
                      {classStats.completeGrades}
                      <span className="text-xs font-normal text-slate-400">
                        {" "}
                        / {classStats.totalStudents}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 flex items-center gap-2.5 sm:gap-3 shadow-sm">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                    <MessageSquareText className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-slate-500 truncate">
                      Catatan Terisi
                    </p>
                    <p className="text-lg sm:text-xl font-bold text-slate-800">
                      {classStats.filledNotes}
                      <span className="text-xs font-normal text-slate-400">
                        {" "}
                        / {classStats.totalStudents}
                      </span>
                    </p>
                  </div>
                </div>
              </div>

              {/* Pencarian, Filter Status & Toggle Kartu/Tabel */}
              {!loadingTable && summaryRows.length > 0 && (
                <div className="bg-white rounded-2xl border border-slate-200 p-3 sm:p-4 mb-4 space-y-3 shadow-sm">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Cari nama siswa, panggilan, atau NISN..."
                        className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white pr-9 pl-9 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery("")}
                          aria-label="Hapus pencarian"
                          className="absolute top-1/2 right-2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>

                    <div
                      className="inline-flex shrink-0 self-start sm:self-auto rounded-xl border border-slate-200 bg-slate-100 p-1"
                      role="group"
                      aria-label="Mode tampilan"
                    >
                      <button
                        type="button"
                        onClick={() => setViewMode("card")}
                        className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                          viewMode === "card"
                            ? "bg-blue-700 text-white shadow-sm"
                            : viewMode === "auto"
                              ? "bg-blue-700 text-white shadow-sm lg:bg-transparent lg:text-slate-600 lg:shadow-none lg:hover:bg-white"
                              : "text-slate-600 hover:bg-white"
                        }`}
                      >
                        <LayoutGrid className="h-3.5 w-3.5" />
                        <span>Kartu</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode("table")}
                        className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                          viewMode === "table"
                            ? "bg-blue-700 text-white shadow-sm"
                            : viewMode === "auto"
                              ? "text-slate-600 hover:bg-white lg:bg-blue-700 lg:text-white lg:shadow-sm"
                              : "text-slate-600 hover:bg-white"
                        }`}
                      >
                        <Table2 className="h-3.5 w-3.5" />
                        <span>Tabel</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setStatusFilter("all")}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
                        statusFilter === "all"
                          ? "bg-slate-900 border-slate-900 text-white"
                          : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      Semua ({summaryRows.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatusFilter("no_note")}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
                        statusFilter === "no_note"
                          ? "bg-amber-600 border-amber-600 text-white"
                          : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      Belum Catatan ({classStats.missingNotes})
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatusFilter("incomplete_grades")}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
                        statusFilter === "incomplete_grades"
                          ? "bg-indigo-600 border-indigo-600 text-white"
                          : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      Nilai Belum Lengkap ({classStats.incompleteGrades})
                    </button>
                    {(dirtyStudentIds.size > 0 || statusFilter === "dirty") && (
                      <button
                        type="button"
                        onClick={() => setStatusFilter("dirty")}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
                          statusFilter === "dirty"
                            ? "bg-orange-600 border-orange-600 text-white"
                            : "bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100"
                        }`}
                      >
                        Absensi Diubah ({dirtyStudentIds.size})
                      </button>
                    )}

                    {(searchQuery || statusFilter !== "all") && (
                      <span className="ml-auto text-[11px] font-medium text-slate-500">
                        Menampilkan {filteredSummaryRows.length} dari{" "}
                        {summaryRows.length} siswa
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Area Rekap Wali Kelas */}
              {loadingTable ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-12 flex items-center justify-center gap-2 text-slate-500 text-sm">
                  <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                  <span>Memuat rekap kelas...</span>
                </div>
              ) : summaryRows.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-sm text-slate-500">
                  Belum ada siswa terdaftar di{" "}
                  <strong>
                    {selectedClass
                      ? formatClassLabel(selectedClass.namaKelas)
                      : "-"}
                  </strong>
                  .
                </div>
              ) : filteredSummaryRows.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
                  <p className="text-sm text-slate-600">
                    Tidak ada siswa yang cocok dengan pencarian atau filter saat
                    ini.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setStatusFilter("all");
                    }}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Tampilkan Semua Siswa</span>
                  </button>
                </div>
              ) : (
                <>
                  {/* MODE KARTU (Nyaman untuk HP, seluruh isi terlihat langsung) */}
                  <div className={`${cardContainerCls} space-y-3.5`}>
                    {filteredSummaryRows.map((row) => {
                      const ekskulList = row.report?.ekstrakurikuler || [];
                      const noteText = row.report?.catatanWali?.trim() || "";
                      const isDirtyRow = dirtyStudentIds.has(row.student.id);
                      const keputusan = row.report?.keputusanNaik?.trim() || "";

                      return (
                        <article
                          key={row.student.id}
                          className={`rounded-2xl border overflow-hidden shadow-sm transition ${
                            isDirtyRow
                              ? "border-amber-300 bg-amber-50/20"
                              : "border-slate-200 bg-white"
                          }`}
                        >
                          {/* Header Kartu */}
                          <div
                            className={`px-4 py-3 border-b flex items-start justify-between gap-2.5 ${
                              isDirtyRow
                                ? "bg-amber-50/70 border-amber-200/80"
                                : "bg-slate-50/80 border-slate-100"
                            }`}
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-white">
                                {row.index + 1}
                              </span>
                              <div className="min-w-0">
                                <h3 className="font-bold text-slate-900 text-sm leading-snug break-words">
                                  {row.student.namaLengkap}
                                </h3>
                                <p className="mt-0.5 text-[11px] text-slate-500 font-mono break-all">
                                  {row.student.nisn || row.student.nis || "-"}
                                  {row.student.namaPanggilan?.trim()
                                    ? ` • ${row.student.namaPanggilan.trim()}`
                                    : ""}
                                </p>
                                {isDirtyRow && (
                                  <span className="mt-1 inline-block rounded-full bg-amber-200/80 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                                    Absensi belum disimpan
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-col items-end gap-1 shrink-0">
                              <span
                                className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                  row.isGradeComplete
                                    ? "bg-emerald-100 text-emerald-700"
                                    : row.scoredCount > 0
                                      ? "bg-amber-100 text-amber-800"
                                      : "bg-slate-100 text-slate-500"
                                }`}
                              >
                                Mapel {row.scoredCount}/{row.totalSubjects}
                              </span>
                              <span className="text-[11px] font-semibold text-slate-600">
                                Rata NA:{" "}
                                <strong className="text-slate-900">
                                  {row.avgNA !== null
                                    ? row.avgNA.toFixed(1)
                                    : "-"}
                                </strong>
                              </span>
                            </div>
                          </div>

                          <div className="p-4 space-y-3.5">
                            {/* Absensi Inline dengan Tombol - / + */}
                            <div>
                              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-2">
                                Ketidakhadiran (Hari)
                              </p>
                              <div className="grid grid-cols-3 gap-2">
                                {(
                                  [
                                    { key: "sakit", label: "Sakit" },
                                    { key: "izin", label: "Izin" },
                                    { key: "alfa", label: "Alfa" },
                                  ] as const
                                ).map(({ key, label }) => (
                                  <div key={key} className="space-y-1">
                                    <span className="block text-center text-[11px] font-semibold text-slate-600">
                                      {label}
                                    </span>
                                    <div className="flex h-11 items-center overflow-hidden rounded-xl border border-slate-300 bg-white focus-within:ring-2 focus-within:ring-blue-500">
                                      <button
                                        type="button"
                                        aria-label={`Kurangi ${label} ${row.student.namaLengkap}`}
                                        onClick={() =>
                                          updateAttendance(
                                            row.student.id,
                                            key,
                                            adjustAttendanceValue(
                                              row.att[key],
                                              -1,
                                            ),
                                          )
                                        }
                                        className="flex h-full w-7 sm:w-9 shrink-0 items-center justify-center border-r border-slate-200 bg-slate-50 text-slate-600 active:bg-slate-200 cursor-pointer"
                                      >
                                        <Minus className="h-3.5 w-3.5" />
                                      </button>
                                      <input
                                        type="number"
                                        inputMode="numeric"
                                        min={0}
                                        aria-label={`${label} ${row.student.namaLengkap}`}
                                        value={row.att[key]}
                                        onWheel={(e) => e.currentTarget.blur()}
                                        onChange={(e) =>
                                          updateAttendance(
                                            row.student.id,
                                            key,
                                            e.target.value,
                                          )
                                        }
                                        className={`min-w-0 flex-1 h-full bg-white px-0.5 text-center text-base font-bold text-slate-900 focus:outline-none ${NO_SPINNER_CLS}`}
                                      />
                                      <button
                                        type="button"
                                        aria-label={`Tambah ${label} ${row.student.namaLengkap}`}
                                        onClick={() =>
                                          updateAttendance(
                                            row.student.id,
                                            key,
                                            adjustAttendanceValue(
                                              row.att[key],
                                              1,
                                            ),
                                          )
                                        }
                                        className="flex h-full w-7 sm:w-9 shrink-0 items-center justify-center border-l border-slate-200 bg-slate-50 text-slate-700 active:bg-slate-200 cursor-pointer"
                                      >
                                        <Plus className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>

                            {/* Ringkasan Ekskul, Catatan & Keputusan (langsung terbaca) */}
                            <div className="space-y-2.5 pt-2 border-t border-slate-100 text-xs">
                              <div>
                                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                                  Ekstrakurikuler ({ekskulList.length})
                                </p>
                                {ekskulList.length === 0 ? (
                                  <p className="text-slate-400 italic">
                                    Belum ada kegiatan ekstrakurikuler.
                                  </p>
                                ) : (
                                  <div className="space-y-1.5">
                                    {ekskulList.map((eks, i) => (
                                      <div
                                        key={i}
                                        className="rounded-lg border border-blue-100 bg-blue-50/50 px-2.5 py-1.5"
                                      >
                                        <div className="flex flex-wrap items-center justify-between gap-1">
                                          <span className="font-semibold text-blue-900">
                                            {eks.nama}
                                          </span>
                                          <span className="rounded bg-white border border-blue-200 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">
                                            {eks.predikat}
                                          </span>
                                        </div>
                                        {eks.keterangan && (
                                          <p className="mt-0.5 text-[11px] text-slate-600 leading-snug">
                                            {eks.keterangan}
                                          </p>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>

                              <div>
                                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                                  Catatan Wali Kelas
                                </p>
                                {noteText ? (
                                  <p className="rounded-xl border border-slate-200/80 bg-slate-50 p-2.5 text-xs leading-relaxed text-slate-700">
                                    {noteText}
                                  </p>
                                ) : (
                                  <p className="text-slate-400 italic">
                                    Catatan wali belum diisi.
                                  </p>
                                )}
                              </div>

                              {settings.semester === "Genap" && (
                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                    Keputusan:
                                  </span>
                                  {keputusan ? (
                                    <span
                                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                                        keputusan.startsWith("Naik") ||
                                        keputusan === "Lulus"
                                          ? "bg-emerald-100 text-emerald-800"
                                          : keputusan.startsWith("Tinggal") ||
                                              keputusan === "Tidak Lulus"
                                            ? "bg-red-100 text-red-700"
                                            : "bg-slate-100 text-slate-800"
                                      }`}
                                    >
                                      {keputusan}
                                    </span>
                                  ) : (
                                    <span className="text-slate-400 italic">
                                      Belum diisi
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Tombol Aksi Kartu */}
                            <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                              <button
                                type="button"
                                onClick={() => openDetailModal(row.student)}
                                className="flex-1 min-h-[44px] justify-center rounded-xl text-xs sm:text-sm font-semibold bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <ClipboardEdit className="w-4 h-4 shrink-0" />
                                <span>Isi / Edit Detail</span>
                              </button>
                              <Link
                                href={`/guru/cetak?classId=${selectedClassId}&studentId=${row.student.id}`}
                                title="Pratinjau & Cetak Rapor Siswa"
                                className="min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 transition inline-flex items-center gap-1.5 shrink-0"
                              >
                                <Printer className="w-4 h-4 shrink-0" />
                                <span>Rapor</span>
                              </Link>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>

                  {/* MODE TABEL (Default Desktop, bisa dipilih manual di HP) */}
                  <div
                    className={`${tableContainerCls} bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm`}
                  >
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm text-left border-collapse">
                        <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 text-xs uppercase tracking-wider">
                          <tr>
                            <th className="hidden sm:table-cell px-3 py-3 font-semibold text-center sticky left-0 z-20 bg-slate-50 border-r border-slate-200 w-11 min-w-[44px]">
                              No
                            </th>
                            <th className="px-3 py-3 font-semibold sticky left-0 sm:left-11 z-20 bg-slate-50 border-r border-slate-200 min-w-[140px] max-w-[165px] sm:min-w-[185px] sm:max-w-none shadow-[2px_0_6px_-4px_rgba(15,23,42,0.12)]">
                              Nama Siswa
                            </th>
                            <th className="px-3 py-3 font-semibold text-center min-w-[92px]">
                              Nilai Mapel
                            </th>
                            <th className="px-3 py-3 font-semibold text-center min-w-[78px]">
                              Rata NA
                            </th>
                            <th
                              className="px-2 py-3 font-semibold text-center w-16"
                              title="Sakit (hari)"
                            >
                              S
                            </th>
                            <th
                              className="px-2 py-3 font-semibold text-center w-16"
                              title="Izin (hari)"
                            >
                              I
                            </th>
                            <th
                              className="px-2 py-3 font-semibold text-center w-16"
                              title="Tanpa Keterangan / Alfa (hari)"
                            >
                              A
                            </th>
                            <th className="px-3 py-3 font-semibold text-center">
                              Ekskul
                            </th>
                            <th className="px-3 py-3 font-semibold text-center">
                              Catatan
                            </th>
                            {settings.semester === "Genap" && (
                              <th className="px-3 py-3 font-semibold min-w-[140px]">
                                Keputusan
                              </th>
                            )}
                            <th className="px-3 py-3 font-semibold text-right min-w-[140px]">
                              Aksi
                            </th>
                          </tr>
                        </thead>

                        <tbody className="divide-y divide-slate-100">
                          {filteredSummaryRows.map((row) => {
                            const ekskulCount =
                              row.report?.ekstrakurikuler?.length || 0;
                            const hasNote = Boolean(
                              row.report?.catatanWali?.trim(),
                            );
                            const isDirtyRow = dirtyStudentIds.has(
                              row.student.id,
                            );
                            const stickyBg = isDirtyRow
                              ? "bg-amber-50"
                              : "bg-white";

                            return (
                              <tr
                                key={row.student.id}
                                className={`hover:bg-slate-50/70 ${
                                  isDirtyRow ? "bg-amber-50/40" : ""
                                }`}
                              >
                                <td
                                  className={`hidden sm:table-cell px-3 py-2.5 text-center text-xs text-slate-500 sticky left-0 z-10 border-r border-slate-200 ${stickyBg}`}
                                >
                                  {row.index + 1}
                                </td>
                                <td
                                  className={`px-3 py-2.5 sticky left-0 sm:left-11 z-10 border-r border-slate-200 shadow-[2px_0_6px_-4px_rgba(15,23,42,0.12)] ${stickyBg}`}
                                >
                                  <p className="font-semibold text-slate-800 text-xs sm:text-sm leading-snug">
                                    <span className="sm:hidden text-[11px] font-bold text-slate-400 mr-1">
                                      {row.index + 1}.
                                    </span>
                                    {row.student.namaLengkap}
                                  </p>
                                  <p className="text-[11px] text-slate-400 font-mono">
                                    {row.student.nisn || row.student.nis || "-"}
                                    {row.student.namaPanggilan?.trim()
                                      ? ` • ${row.student.namaPanggilan.trim()}`
                                      : ""}
                                  </p>
                                </td>

                                <td className="px-3 py-2.5 text-center">
                                  <span
                                    className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold ${
                                      row.isGradeComplete
                                        ? "bg-emerald-100 text-emerald-700"
                                        : row.scoredCount > 0
                                          ? "bg-amber-100 text-amber-800"
                                          : "bg-slate-100 text-slate-500"
                                    }`}
                                  >
                                    {row.scoredCount} / {row.totalSubjects}
                                  </span>
                                </td>

                                <td className="px-3 py-2.5 text-center text-xs font-bold text-slate-700">
                                  {row.avgNA !== null
                                    ? row.avgNA.toFixed(1)
                                    : "-"}
                                </td>

                                <td className="px-1.5 py-2 text-center">
                                  <input
                                    type="number"
                                    inputMode="numeric"
                                    min={0}
                                    value={row.att.sakit}
                                    onWheel={(e) => e.currentTarget.blur()}
                                    onChange={(e) =>
                                      updateAttendance(
                                        row.student.id,
                                        "sakit",
                                        e.target.value,
                                      )
                                    }
                                    className={`w-14 px-1 py-1.5 rounded-lg border border-slate-300 bg-white text-center text-base md:text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 ${NO_SPINNER_CLS}`}
                                  />
                                </td>

                                <td className="px-1.5 py-2 text-center">
                                  <input
                                    type="number"
                                    inputMode="numeric"
                                    min={0}
                                    value={row.att.izin}
                                    onWheel={(e) => e.currentTarget.blur()}
                                    onChange={(e) =>
                                      updateAttendance(
                                        row.student.id,
                                        "izin",
                                        e.target.value,
                                      )
                                    }
                                    className={`w-14 px-1 py-1.5 rounded-lg border border-slate-300 bg-white text-center text-base md:text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 ${NO_SPINNER_CLS}`}
                                  />
                                </td>

                                <td className="px-1.5 py-2 text-center">
                                  <input
                                    type="number"
                                    inputMode="numeric"
                                    min={0}
                                    value={row.att.alfa}
                                    onWheel={(e) => e.currentTarget.blur()}
                                    onChange={(e) =>
                                      updateAttendance(
                                        row.student.id,
                                        "alfa",
                                        e.target.value,
                                      )
                                    }
                                    className={`w-14 px-1 py-1.5 rounded-lg border border-slate-300 bg-white text-center text-base md:text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 ${NO_SPINNER_CLS}`}
                                  />
                                </td>

                                <td className="px-3 py-2.5 text-center text-xs text-slate-600">
                                  {ekskulCount > 0 ? (
                                    <span className="bg-blue-50 text-blue-700 font-semibold px-2 py-0.5 rounded-md">
                                      {ekskulCount} keg.
                                    </span>
                                  ) : (
                                    <span className="text-slate-400">-</span>
                                  )}
                                </td>

                                <td className="px-3 py-2.5 text-center">
                                  <span
                                    className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                                      hasNote
                                        ? "bg-emerald-50 text-emerald-700"
                                        : "bg-slate-100 text-slate-500"
                                    }`}
                                  >
                                    {hasNote ? "Sudah" : "Belum"}
                                  </span>
                                </td>

                                {settings.semester === "Genap" && (
                                  <td className="px-3 py-2.5 text-xs text-slate-700 max-w-[160px] truncate">
                                    {row.report?.keputusanNaik || (
                                      <span className="text-slate-400 italic">
                                        Belum diisi
                                      </span>
                                    )}
                                  </td>
                                )}

                                <td className="px-3 py-2.5">
                                  <div className="flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openDetailModal(row.student)
                                      }
                                      className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100 transition inline-flex items-center gap-1 cursor-pointer"
                                      title="Isi Ekskul, Catatan & Keputusan"
                                    >
                                      <ClipboardEdit className="w-3.5 h-3.5" />
                                      <span>Detail</span>
                                    </button>
                                    <Link
                                      href={`/guru/cetak?classId=${selectedClassId}&studentId=${row.student.id}`}
                                      title="Pratinjau & Cetak Rapor Siswa"
                                      className="p-2 rounded-lg text-emerald-700 bg-emerald-50 hover:bg-emerald-100 transition"
                                    >
                                      <Printer className="w-3.5 h-3.5" />
                                    </Link>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Bar Simpan Absensi Melayang khusus HP/Tablet */}
          {showMobileBar && (
            <div className="fixed right-0 bottom-0 left-0 z-30 lg:hidden border-t border-slate-200/90 bg-white/95 backdrop-blur-md px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-10px_28px_-12px_rgba(15,23,42,0.22)]">
              <div className="mx-auto flex max-w-xl items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-800 truncate">
                    Catatan {classStats.filledNotes}/{classStats.totalStudents}{" "}
                    • Nilai {classStats.completeGrades}/
                    {classStats.totalStudents}
                  </p>
                  {dirtyStudentIds.size > 0 ? (
                    <p className="text-[11px] font-semibold text-amber-700 truncate">
                      {dirtyStudentIds.size} perubahan absensi belum disimpan
                    </p>
                  ) : (
                    <p className="text-[11px] text-slate-500 truncate">
                      Semua absensi sudah tersimpan
                    </p>
                  )}
                </div>

                {dirtyStudentIds.size > 0 ? (
                  <button
                    type="button"
                    onClick={handleSaveAllAttendance}
                    disabled={savingAttendance}
                    className="shrink-0 min-h-[44px] bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white font-semibold px-4 py-2.5 rounded-xl text-sm flex items-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    {savingAttendance ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4" />
                    )}
                    <span>Simpan ({dirtyStudentIds.size})</span>
                  </button>
                ) : (
                  <Link
                    href={`/guru/cetak?classId=${selectedClassId}&mode=all`}
                    className="shrink-0 min-h-[44px] bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-4 py-2.5 rounded-xl text-sm flex items-center gap-1.5 shadow-sm"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Cetak Kelas</span>
                  </Link>
                )}
              </div>
            </div>
          )}

          {/* Modal Detail Wali Kelas (Bottom Sheet di HP) */}
          {editingStudent && selectedClass && settings && (
            <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4">
              <div className="bg-white rounded-t-3xl sm:rounded-2xl shadow-xl w-full max-w-3xl max-h-[92dvh] flex flex-col overflow-hidden">
                <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
                  <div className="min-w-0 pr-2">
                    <h3 className="font-bold text-slate-800 text-sm sm:text-base truncate">
                      {editingStudent.namaLengkap}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {formatClassLabel(selectedClass.namaKelas)} • TA{" "}
                      {settings.tahunAjaran} Semester {settings.semester}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingStudent(null)}
                    aria-label="Tutup modal"
                    className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl cursor-pointer shrink-0"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <form
                  onSubmit={handleSaveModal}
                  className="flex flex-1 min-h-0 flex-col"
                >
                  <div className="p-4 sm:p-6 overflow-y-auto flex-1 min-h-0 space-y-5">
                    {modalError && (
                      <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-xs flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{modalError}</span>
                      </div>
                    )}

                    {/* 1. Ketidakhadiran */}
                    <div>
                      <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                        1. Ketidakhadiran (Hari)
                      </h4>
                      <div className="grid grid-cols-3 gap-2.5">
                        {(
                          [
                            {
                              label: "Sakit",
                              value: modalSakit,
                              setter: setModalSakit,
                            },
                            {
                              label: "Izin",
                              value: modalIzin,
                              setter: setModalIzin,
                            },
                            {
                              label: "Alfa",
                              value: modalAlfa,
                              setter: setModalAlfa,
                            },
                          ] as const
                        ).map(({ label, value, setter }) => (
                          <div key={label} className="space-y-1">
                            <label className="block text-center text-xs font-medium text-slate-600">
                              {label}
                            </label>
                            <div className="flex h-11 items-center overflow-hidden rounded-xl border border-slate-300 bg-white focus-within:ring-2 focus-within:ring-blue-500">
                              <button
                                type="button"
                                aria-label={`Kurangi ${label}`}
                                onClick={() =>
                                  setter(adjustAttendanceValue(value, -1))
                                }
                                className="flex h-full w-7 sm:w-9 shrink-0 items-center justify-center border-r border-slate-200 bg-slate-50 text-slate-600 active:bg-slate-200 cursor-pointer"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <input
                                type="number"
                                inputMode="numeric"
                                min={0}
                                value={value}
                                onWheel={(e) => e.currentTarget.blur()}
                                onChange={(e) => setter(e.target.value)}
                                className={`min-w-0 flex-1 h-full bg-white px-1 text-center text-base sm:text-sm font-bold text-slate-900 focus:outline-none ${NO_SPINNER_CLS}`}
                              />
                              <button
                                type="button"
                                aria-label={`Tambah ${label}`}
                                onClick={() =>
                                  setter(adjustAttendanceValue(value, 1))
                                }
                                className="flex h-full w-7 sm:w-9 shrink-0 items-center justify-center border-l border-slate-200 bg-slate-50 text-slate-700 active:bg-slate-200 cursor-pointer"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* 2. Ekstrakurikuler */}
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                          2. Ekstrakurikuler
                        </h4>
                        <button
                          type="button"
                          onClick={handleAddEkskul}
                          className="min-h-[34px] text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 px-3 py-1 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Tambah</span>
                        </button>
                      </div>

                      <datalist id="ekskul-suggestions">
                        {EXTRACURRICULAR_SUGGESTIONS.map((item) => (
                          <option key={item} value={item} />
                        ))}
                      </datalist>

                      {modalEkskul.length === 0 ? (
                        <p className="text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-300 rounded-xl p-3 text-center">
                          Belum ada ekstrakurikuler. Klik{" "}
                          <strong>Tambah</strong> jika siswa mengikuti ekskul.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {modalEkskul.map((item, idx) => (
                            <div
                              key={idx}
                              className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5"
                            >
                              <div className="flex flex-col sm:grid sm:grid-cols-12 gap-2 sm:items-center">
                                <input
                                  type="text"
                                  list="ekskul-suggestions"
                                  placeholder="Nama kegiatan (mis. Pramuka)"
                                  value={item.nama}
                                  onChange={(e) =>
                                    handleUpdateEkskul(
                                      idx,
                                      "nama",
                                      e.target.value,
                                    )
                                  }
                                  className="w-full sm:col-span-7 min-h-[42px] sm:min-h-[38px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-base sm:text-sm text-slate-900 placeholder:text-slate-500"
                                />
                                <div className="flex items-center gap-2 sm:col-span-5">
                                  <select
                                    value={item.predikat}
                                    onChange={(e) =>
                                      handleUpdateEkskul(
                                        idx,
                                        "predikat",
                                        e.target.value,
                                      )
                                    }
                                    className="flex-1 min-h-[42px] sm:min-h-[38px] px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-base sm:text-xs text-slate-900"
                                  >
                                    {PREDIKAT_OPTIONS.map((p) => (
                                      <option key={p} value={p}>
                                        {p}
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveEkskul(idx)}
                                    className="min-h-[42px] min-w-[42px] sm:min-h-[38px] sm:min-w-[38px] flex items-center justify-center text-red-600 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer shrink-0"
                                    title="Hapus kegiatan"
                                    aria-label="Hapus kegiatan"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                              <input
                                type="text"
                                placeholder="Keterangan singkat (mis. Aktif dan disiplin dalam kegiatan)"
                                value={item.keterangan}
                                onChange={(e) =>
                                  handleUpdateEkskul(
                                    idx,
                                    "keterangan",
                                    e.target.value,
                                  )
                                }
                                className="w-full min-h-[42px] sm:min-h-[38px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-base sm:text-xs text-slate-900 placeholder:text-slate-500"
                              />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* 3. Catatan Wali Kelas dengan Multi-Karakter */}
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                          <span>3. Catatan Wali Kelas</span>
                        </h4>

                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          {selectedTraitCounts.positif > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-semibold">
                              {selectedTraitCounts.positif} Positif
                            </span>
                          )}
                          {selectedTraitCounts.negatif > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-semibold">
                              {selectedTraitCounts.negatif} Perlu Bimbingan
                            </span>
                          )}
                          {(modalSelectedTraits.length > 0 || modalCatatan) && (
                            <button
                              type="button"
                              onClick={handleResetKarakter}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 font-semibold cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Reset</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 sm:p-3.5 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
                          <div className="text-[11px] text-slate-600 leading-snug">
                            Pilih 1 atau beberapa karakter di bawah (otomatis
                            menyusun kalimat positif &amp; perbaikan menggunakan
                            nama panggilan).
                            {!editingStudent.namaPanggilan?.trim() && (
                              <span className="block text-amber-700 font-medium mt-0.5">
                                Nama panggilan belum diatur di Data Siswa —
                                sementara memakai kata pertama nama lengkap.
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <label className="text-[11px] font-semibold text-slate-600 whitespace-nowrap">
                              Panggilan:
                            </label>
                            <input
                              type="text"
                              value={modalPanggilan}
                              onChange={(e) =>
                                handleChangeModalPanggilan(e.target.value)
                              }
                              placeholder={getStudentCallName(editingStudent)}
                              className="w-32 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-base sm:text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          {KARAKTER_CATEGORIES.map((cat) => {
                            const isPos = modalSelectedTraits.includes(
                              cat.positif.id,
                            );
                            const isNeg = modalSelectedTraits.includes(
                              cat.negatif.id,
                            );

                            return (
                              <div
                                key={cat.key}
                                className="bg-white border border-slate-200/80 rounded-xl p-2.5 space-y-1.5"
                              >
                                <p className="text-[11px] font-bold text-slate-700">
                                  {cat.name}
                                </p>
                                <div className="grid grid-cols-2 gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleToggleKarakter(cat, cat.positif.id)
                                    }
                                    className={`min-h-[40px] px-2.5 py-1.5 rounded-lg text-[11px] font-medium border text-left transition flex items-center gap-1 cursor-pointer leading-tight ${
                                      isPos
                                        ? "bg-emerald-600 border-emerald-600 text-white font-semibold"
                                        : "bg-emerald-50/50 border-emerald-200 text-emerald-800 hover:bg-emerald-100/70"
                                    }`}
                                  >
                                    {isPos ? (
                                      <Check className="w-3.5 h-3.5 shrink-0" />
                                    ) : (
                                      <span className="font-bold shrink-0">
                                        +
                                      </span>
                                    )}
                                    <span>{cat.positif.label}</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleToggleKarakter(cat, cat.negatif.id)
                                    }
                                    className={`min-h-[40px] px-2.5 py-1.5 rounded-lg text-[11px] font-medium border text-left transition flex items-center gap-1 cursor-pointer leading-tight ${
                                      isNeg
                                        ? "bg-rose-600 border-rose-600 text-white font-semibold"
                                        : "bg-rose-50/50 border-rose-200 text-rose-800 hover:bg-rose-100/70"
                                    }`}
                                  >
                                    {isNeg ? (
                                      <Check className="w-3.5 h-3.5 shrink-0" />
                                    ) : (
                                      <span className="font-bold shrink-0">
                                        −
                                      </span>
                                    )}
                                    <span>{cat.negatif.label}</span>
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {CATATAN_WALI_TEMPLATES.length > 0 && (
                          <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide mr-1">
                              Template singkat:
                            </span>
                            {CATATAN_WALI_TEMPLATES.map((tpl) => (
                              <button
                                key={tpl.label}
                                type="button"
                                onClick={() =>
                                  handleApplyLegacyTemplate(tpl.text)
                                }
                                className="min-h-[32px] text-[11px] font-medium bg-white hover:bg-blue-50 hover:text-blue-700 text-slate-600 border border-slate-200 px-2.5 py-1 rounded-lg transition cursor-pointer"
                              >
                                {tpl.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        {hasAnandaInNote && (
                          <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-[11px] text-amber-800">
                            <span>
                              Ditemukan kata{" "}
                              <strong>&ldquo;ananda&rdquo;</strong> di catatan
                              saat ini.
                            </span>
                            <button
                              type="button"
                              onClick={handleReplaceAnandaInNote}
                              className="font-semibold underline underline-offset-2 hover:text-amber-950 cursor-pointer shrink-0"
                            >
                              Ganti jadi &ldquo;{effectiveCallName}&rdquo;
                            </button>
                          </div>
                        )}
                        <textarea
                          rows={4}
                          placeholder="Pilih karakter di atas untuk membuat catatan otomatis, atau tulis manual..."
                          value={modalCatatan}
                          onChange={(e) => setModalCatatan(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-base sm:text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 leading-relaxed"
                        />
                      </div>
                    </div>

                    {/* 4. Keputusan Kenaikan / Kelulusan */}
                    {settings.semester === "Genap" && (
                      <div>
                        <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                          4. Keputusan{" "}
                          {selectedClass.tingkat >= 6
                            ? "Kelulusan"
                            : "Kenaikan Kelas"}
                        </h4>
                        <div className="flex flex-wrap gap-2 mb-2">
                          {selectedClass.tingkat >= 6 ? (
                            <>
                              <button
                                type="button"
                                onClick={() => setModalKeputusan("Lulus")}
                                className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                                  modalKeputusan === "Lulus"
                                    ? "bg-emerald-600 border-emerald-600 text-white"
                                    : "bg-white border-slate-300 text-slate-700"
                                }`}
                              >
                                Lulus
                              </button>
                              <button
                                type="button"
                                onClick={() => setModalKeputusan("Tidak Lulus")}
                                className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                                  modalKeputusan === "Tidak Lulus"
                                    ? "bg-red-600 border-red-600 text-white"
                                    : "bg-white border-slate-300 text-slate-700"
                                }`}
                              >
                                Tidak Lulus
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setModalKeputusan(
                                    `Naik ke Kelas ${formatTingkatRapor(
                                      selectedClass.tingkat + 1,
                                    )}`,
                                  )
                                }
                                className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                                  modalKeputusan.startsWith("Naik")
                                    ? "bg-emerald-600 border-emerald-600 text-white"
                                    : "bg-white border-slate-300 text-slate-700"
                                }`}
                              >
                                Naik ke Kelas {selectedClass.tingkat + 1}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setModalKeputusan(
                                    `Tinggal di Kelas ${formatTingkatRapor(
                                      selectedClass.tingkat,
                                    )}`,
                                  )
                                }
                                className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                                  modalKeputusan.startsWith("Tinggal")
                                    ? "bg-red-600 border-red-600 text-white"
                                    : "bg-white border-slate-300 text-slate-700"
                                }`}
                              >
                                Tinggal di Kelas {selectedClass.tingkat}
                              </button>
                            </>
                          )}
                        </div>
                        <input
                          type="text"
                          value={modalKeputusan}
                          onChange={(e) => setModalKeputusan(e.target.value)}
                          placeholder="Contoh: Naik ke Kelas V (Lima)"
                          className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-base sm:text-sm text-slate-900"
                        />
                      </div>
                    )}
                  </div>

                  {/* Footer Modal Terkunci */}
                  <div className="shrink-0 flex justify-end gap-2 px-4 sm:px-6 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-slate-200 bg-slate-50/60">
                    <button
                      type="button"
                      onClick={() => setEditingStudent(null)}
                      className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-200/70 cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={savingModal}
                      className="min-h-[44px] bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white font-semibold px-5 py-2 rounded-xl text-sm flex items-center gap-2 cursor-pointer"
                    >
                      {savingModal && (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      )}
                      <span>Simpan Detail</span>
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
