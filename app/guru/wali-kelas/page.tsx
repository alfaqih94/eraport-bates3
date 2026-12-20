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
    return students.map((student) => {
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
    };
  }, [summaryRows, students.length, classSubjects.length]);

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
                  <strong>Profil Sekolah & TA</strong> dan{" "}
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
            <>
              {/* Filter Kelas & Tombol Aksi */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 mb-5 space-y-4">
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

                <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                  <div className="w-full lg:max-w-sm">
                    <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                      Kelas Perwalian Anda
                    </label>
                    <select
                      value={selectedClassId}
                      onChange={(e) => void handleSelectClass(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {waliClasses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {formatClassLabel(c.namaKelas)} (Fase {c.fase})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleSaveAllAttendance}
                      disabled={savingAttendance || dirtyStudentIds.size === 0}
                      className="bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 text-white font-semibold px-4 py-2.5 rounded-xl text-sm flex items-center gap-1.5 transition cursor-pointer"
                    >
                      {savingAttendance ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Save className="w-4 h-4" />
                      )}
                      <span>Simpan Absensi</span>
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
                      className="bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 border border-slate-300 font-semibold px-3.5 py-2.5 rounded-xl text-sm flex items-center gap-1.5 transition cursor-pointer"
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
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-4 py-2.5 rounded-xl text-sm flex items-center gap-1.5 transition"
                    >
                      <Printer className="w-4 h-4" />
                      <span>Cetak 1 Kelas</span>
                    </Link>
                  </div>
                </div>
              </div>

              {/* Kartu Progres Kelengkapan */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
                <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                    <Users className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-[11px] font-medium text-slate-500">
                      Jumlah Siswa
                    </p>
                    <p className="text-xl font-bold text-slate-800">
                      {classStats.totalStudents}
                    </p>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
                    <BookOpen className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-[11px] font-medium text-slate-500">
                      Mapel Aktif
                    </p>
                    <p className="text-xl font-bold text-slate-800">
                      {classStats.totalSubjects}
                    </p>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                    <FileCheck2 className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-[11px] font-medium text-slate-500">
                      Nilai Lengkap
                    </p>
                    <p className="text-xl font-bold text-slate-800">
                      {classStats.completeGrades}
                      <span className="text-xs font-normal text-slate-400">
                        {" "}
                        / {classStats.totalStudents}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                    <MessageSquareText className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-[11px] font-medium text-slate-500">
                      Catatan Terisi
                    </p>
                    <p className="text-xl font-bold text-slate-800">
                      {classStats.filledNotes}
                      <span className="text-xs font-normal text-slate-400">
                        {" "}
                        / {classStats.totalStudents}
                      </span>
                    </p>
                  </div>
                </div>
              </div>

              {/* Tabel Rekap Wali Kelas */}
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                {loadingTable ? (
                  <div className="p-12 flex items-center justify-center gap-2 text-slate-500 text-sm">
                    <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                    <span>Memuat rekap kelas...</span>
                  </div>
                ) : summaryRows.length === 0 ? (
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
                    <table className="w-full text-sm text-left">
                      <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 text-xs uppercase tracking-wider">
                        <tr>
                          <th className="px-3 py-3 font-semibold text-center w-11">
                            No
                          </th>
                          <th className="px-3 py-3 font-semibold min-w-[180px]">
                            Nama Siswa
                          </th>
                          <th className="px-3 py-3 font-semibold text-center">
                            Nilai Mapel
                          </th>
                          <th className="px-3 py-3 font-semibold text-center">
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
                            <th className="px-3 py-3 font-semibold">
                              Keputusan
                            </th>
                          )}
                          <th className="px-3 py-3 font-semibold text-right min-w-[140px]">
                            Aksi
                          </th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-slate-100">
                        {summaryRows.map((row, idx) => {
                          const ekskulCount =
                            row.report?.ekstrakurikuler?.length || 0;
                          const hasNote = Boolean(
                            row.report?.catatanWali?.trim(),
                          );
                          const isDirtyRow = dirtyStudentIds.has(
                            row.student.id,
                          );

                          return (
                            <tr
                              key={row.student.id}
                              className={`hover:bg-slate-50/70 ${
                                isDirtyRow ? "bg-amber-50/40" : ""
                              }`}
                            >
                              <td className="px-3 py-2.5 text-center text-xs text-slate-500">
                                {idx + 1}
                              </td>
                              <td className="px-3 py-2.5">
                                <p className="font-semibold text-slate-800 text-xs sm:text-sm">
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
                                  className="w-12 px-1 py-1 rounded-lg border border-slate-300 bg-white text-center text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                              </td>

                              <td className="px-1.5 py-2 text-center">
                                <input
                                  type="number"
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
                                  className="w-12 px-1 py-1 rounded-lg border border-slate-300 bg-white text-center text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                              </td>

                              <td className="px-1.5 py-2 text-center">
                                <input
                                  type="number"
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
                                  className="w-12 px-1 py-1 rounded-lg border border-slate-300 bg-white text-center text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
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
                                <td className="px-3 py-2.5 text-xs text-slate-700 max-w-[150px] truncate">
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
                                    onClick={() => openDetailModal(row.student)}
                                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100 transition inline-flex items-center gap-1 cursor-pointer"
                                    title="Isi Ekskul, Catatan & Keputusan"
                                  >
                                    <ClipboardEdit className="w-3.5 h-3.5" />
                                    <span>Detail</span>
                                  </button>
                                  <Link
                                    href={`/guru/cetak?classId=${selectedClassId}&studentId=${row.student.id}`}
                                    title="Pratinjau & Cetak Rapor Siswa"
                                    className="p-1.5 rounded-lg text-emerald-700 bg-emerald-50 hover:bg-emerald-100 transition"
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
                )}
              </div>
            </>
          )}

          {/* Modal Detail Wali Kelas */}
          {editingStudent && selectedClass && settings && (
            <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
                  <div>
                    <h3 className="font-bold text-slate-800">
                      Data Wali Kelas — {editingStudent.namaLengkap}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {formatClassLabel(selectedClass.namaKelas)} • TA{" "}
                      {settings.tahunAjaran} Semester {settings.semester}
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

                <form
                  onSubmit={handleSaveModal}
                  className="p-6 overflow-y-auto space-y-5"
                >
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
                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Sakit
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={modalSakit}
                          onWheel={(e) => e.currentTarget.blur()}
                          onChange={(e) => setModalSakit(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Izin
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={modalIzin}
                          onWheel={(e) => e.currentTarget.blur()}
                          onChange={(e) => setModalIzin(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Tanpa Keterangan
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={modalAlfa}
                          onWheel={(e) => e.currentTarget.blur()}
                          onChange={(e) => setModalAlfa(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900"
                        />
                      </div>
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
                        className="text-xs font-semibold text-blue-700 hover:bg-blue-50 px-2.5 py-1 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Tambah Kegiatan</span>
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
                        <strong>Tambah Kegiatan</strong> jika siswa mengikuti
                        ekskul.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {modalEkskul.map((item, idx) => (
                          <div
                            key={idx}
                            className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5"
                          >
                            <div className="grid grid-cols-12 gap-2 items-center">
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
                                className="col-span-7 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-500"
                              />
                              <select
                                value={item.predikat}
                                onChange={(e) =>
                                  handleUpdateEkskul(
                                    idx,
                                    "predikat",
                                    e.target.value,
                                  )
                                }
                                className="col-span-4 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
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
                                className="col-span-1 flex justify-center p-1.5 text-red-500 hover:bg-red-50 rounded-lg cursor-pointer"
                                title="Hapus kegiatan"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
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
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-500"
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
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 font-semibold cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reset</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Panel Nama Panggilan & Pemilih Multi-Karakter */}
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3">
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
                            className="w-28 px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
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
                              className="bg-white border border-slate-200/80 rounded-lg p-2 space-y-1.5"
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
                                  className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border text-left transition flex items-center gap-1 cursor-pointer ${
                                    isPos
                                      ? "bg-emerald-600 border-emerald-600 text-white font-semibold"
                                      : "bg-emerald-50/50 border-emerald-200 text-emerald-800 hover:bg-emerald-100/70"
                                  }`}
                                >
                                  {isPos ? (
                                    <Check className="w-3 h-3 shrink-0" />
                                  ) : (
                                    <span className="font-bold shrink-0">
                                      +
                                    </span>
                                  )}
                                  <span className="truncate">
                                    {cat.positif.label}
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    handleToggleKarakter(cat, cat.negatif.id)
                                  }
                                  className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border text-left transition flex items-center gap-1 cursor-pointer ${
                                    isNeg
                                      ? "bg-rose-600 border-rose-600 text-white font-semibold"
                                      : "bg-rose-50/50 border-rose-200 text-rose-800 hover:bg-rose-100/70"
                                  }`}
                                >
                                  {isNeg ? (
                                    <Check className="w-3 h-3 shrink-0" />
                                  ) : (
                                    <span className="font-bold shrink-0">
                                      −
                                    </span>
                                  )}
                                  <span className="truncate">
                                    {cat.negatif.label}
                                  </span>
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
                              className="text-[11px] font-medium bg-white hover:bg-blue-50 hover:text-blue-700 text-slate-600 border border-slate-200 px-2 py-0.5 rounded-lg transition cursor-pointer"
                            >
                              {tpl.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      {hasAnandaInNote && (
                        <div className="flex items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5 text-[11px] text-amber-800">
                          <span>
                            Ditemukan kata <strong>&ldquo;ananda&rdquo;</strong>{" "}
                            di catatan saat ini.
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
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 leading-relaxed"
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
                              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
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
                              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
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
                              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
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
                              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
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
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900"
                      />
                    </div>
                  )}

                  <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setEditingStudent(null)}
                      className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={savingModal}
                      className="bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white font-semibold px-5 py-2 rounded-xl text-sm flex items-center gap-2 cursor-pointer"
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
