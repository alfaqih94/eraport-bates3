"use client";

import {
  useEffect,
  useState,
  useRef,
  useMemo,
  useCallback,
  FormEvent,
  ChangeEvent,
} from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import * as XLSX from "xlsx";
import { db } from "@/lib/firebase";
import ProtectedRoute from "@/components/ProtectedRoute";
import DashboardLayout from "@/components/DashboardLayout";
import FloatingToast, { useToast } from "@/components/FloatingToast";
import ConfirmModal, { useConfirm } from "@/components/ConfirmModal";
import { ClassData, Gender, SchoolSettings, StudentData } from "@/types";
import {
  Plus,
  Pencil,
  Trash2,
  X,
  Loader2,
  AlertCircle,
  Search,
  Download,
  Upload,
  FileSpreadsheet,
  GraduationCap,
  Copy,
  MapPin,
  CheckCircle2,
} from "lucide-react";

const AGAMA_LIST = [
  "Islam",
  "Kristen",
  "Katolik",
  "Hindu",
  "Buddha",
  "Konghucu",
];

interface StudentForm {
  nis: string;
  nisn: string;
  namaLengkap: string;
  jenisKelamin: Gender;
  tempatLahir: string;
  tanggalLahir: string;
  agama: string;
  pendidikanSebelumnya: string;
  alamat: string;
  namaAyah: string;
  namaIbu: string;
  pekerjaanAyah: string;
  pekerjaanIbu: string;
  alamatOrtuJalan: string;
  alamatOrtuDesa: string;
  alamatOrtuKecamatan: string;
  alamatOrtuKabupaten: string;
  alamatOrtuProvinsi: string;
  namaWali: string;
  pekerjaanWali: string;
  alamatWali: string;
  classId: string;
}

const emptyForm: StudentForm = {
  nis: "",
  nisn: "",
  namaLengkap: "",
  jenisKelamin: "L",
  tempatLahir: "",
  tanggalLahir: "",
  agama: "Islam",
  pendidikanSebelumnya: "",
  alamat: "",
  namaAyah: "",
  namaIbu: "",
  pekerjaanAyah: "",
  pekerjaanIbu: "",
  alamatOrtuJalan: "",
  alamatOrtuDesa: "",
  alamatOrtuKecamatan: "",
  alamatOrtuKabupaten: "",
  alamatOrtuProvinsi: "",
  namaWali: "",
  pekerjaanWali: "",
  alamatWali: "",
  classId: "",
};

interface ImportPreviewRow {
  rowNum: number;
  data: StudentForm | null;
  displayNama: string;
  displayKelas: string;
  displayNisn: string;
  error: string | null;
}

const inputCls =
  "w-full rounded-xl border border-slate-200/90 bg-white/85 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-[inset_0_1px_2px_rgba(15,23,42,0.03)] transition focus:border-blue-500/50 focus:bg-white focus:ring-2 focus:ring-blue-600/20 focus:outline-none";

const primaryBtnCls =
  "inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-slate-900 via-blue-900 to-blue-800 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_10px_22px_-10px_rgba(15,23,42,0.5),inset_0_1px_0_rgba(255,255,255,0.2)] transition hover:from-slate-800 hover:via-blue-800 hover:to-blue-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer";

function normalizeText(value: unknown): string {
  return String(value ?? "").trim();
}

function normalizeKey(value: string): string {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

function formatDateInput(val: unknown): string {
  const s = normalizeText(val);
  if (!s) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const day = dmy[1].padStart(2, "0");
    const month = dmy[2].padStart(2, "0");
    return `${dmy[3]}-${month}-${day}`;
  }

  return s;
}

function getColumnValue(
  row: Record<string, unknown>,
  candidates: string[],
): unknown {
  const entries = Object.entries(row);
  for (const key of candidates) {
    const found = entries.find(([k]) => normalizeKey(k) === key);
    if (found) return found[1];
  }
  return "";
}

function isIdentityComplete(s: StudentData): boolean {
  return Boolean(
    s.namaAyah?.trim() &&
    s.namaIbu?.trim() &&
    s.pekerjaanAyah?.trim() &&
    s.pekerjaanIbu?.trim() &&
    (s.alamatOrtuJalan?.trim() || s.alamat?.trim()) &&
    s.alamatOrtuDesa?.trim() &&
    s.alamatOrtuKecamatan?.trim() &&
    s.alamatOrtuKabupaten?.trim() &&
    s.alamatOrtuProvinsi?.trim(),
  );
}

export default function SiswaPage() {
  const { toast, showToast, clearToast } = useToast();
  const { confirmState, confirm, closeConfirm } = useConfirm();
  const showToastRef = useRef(showToast);
  useEffect(() => {
    showToastRef.current = showToast;
  }, [showToast]);

  const [students, setStudents] = useState<StudentData[]>([]);
  const [classes, setClasses] = useState<ClassData[]>([]);
  const [schoolSettings, setSchoolSettings] = useState<SchoolSettings | null>(
    null,
  );
  const [loading, setLoading] = useState(true);

  const [filterClass, setFilterClass] = useState("all");
  const [search, setSearch] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<StudentData | null>(
    null,
  );
  const [form, setForm] = useState<StudentForm>(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const [importModalOpen, setImportModalOpen] = useState(false);
  const [previewRows, setPreviewRows] = useState<ImportPreviewRow[]>([]);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const [studentsSnap, classesSnap] = await Promise.all([
        getDocs(collection(db, "students")),
        getDocs(collection(db, "classes")),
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

      const studentList: StudentData[] = studentsSnap.docs.map((d) => ({
        ...(d.data() as Omit<StudentData, "id">),
        id: d.id,
      }));
      studentList.sort((a, b) => a.namaLengkap.localeCompare(b.namaLengkap));

      setClasses(classList);
      setStudents(studentList);

      try {
        const settingsSnap = await getDoc(doc(db, "settings", "sekolah"));
        if (settingsSnap.exists()) {
          setSchoolSettings(settingsSnap.data() as SchoolSettings);
        }
      } catch {
        // Biarkan schoolSettings null jika gagal dibaca
      }
    } catch (err) {
      console.error(err);
      showToastRef.current("error", "Gagal memuat data siswa.");
    }
  }, []);

  useEffect(() => {
    async function init() {
      await fetchData();
      setLoading(false);
    }
    init();
  }, [fetchData]);

  const classById = useMemo(
    () => new Map(classes.map((c) => [c.id, c])),
    [classes],
  );

  const filteredStudents = useMemo(() => {
    const q = search.toLowerCase();
    return students.filter((s) => {
      if (filterClass !== "all" && s.classId !== filterClass) return false;
      if (!q) return true;
      return (
        s.namaLengkap.toLowerCase().includes(q) ||
        s.nis.toLowerCase().includes(q) ||
        s.nisn.toLowerCase().includes(q)
      );
    });
  }, [students, filterClass, search]);

  const genderCounts = useMemo(() => {
    let male = 0;
    let female = 0;
    for (const s of filteredStudents) {
      if (s.jenisKelamin === "L") male++;
      else if (s.jenisKelamin === "P") female++;
    }
    return { male, female };
  }, [filteredStudents]);

  const openCreateModal = () => {
    if (classes.length === 0) {
      showToast("error", "Buat minimal 1 Data Kelas terlebih dahulu.");
      return;
    }
    setEditingStudent(null);
    setForm({
      ...emptyForm,
      classId: filterClass !== "all" ? filterClass : classes[0].id,
    });
    setModalError(null);
    setModalOpen(true);
  };

  const openEditModal = (s: StudentData) => {
    setEditingStudent(s);
    setForm({
      nis: s.nis || "",
      nisn: s.nisn || "",
      namaLengkap: s.namaLengkap || "",
      jenisKelamin: s.jenisKelamin || "L",
      tempatLahir: s.tempatLahir || "",
      tanggalLahir: s.tanggalLahir || "",
      agama: s.agama || "Islam",
      pendidikanSebelumnya: s.pendidikanSebelumnya || "",
      alamat: s.alamat || "",
      namaAyah: s.namaAyah || "",
      namaIbu: s.namaIbu || "",
      pekerjaanAyah: s.pekerjaanAyah || "",
      pekerjaanIbu: s.pekerjaanIbu || "",
      alamatOrtuJalan: s.alamatOrtuJalan || "",
      alamatOrtuDesa: s.alamatOrtuDesa || "",
      alamatOrtuKecamatan: s.alamatOrtuKecamatan || "",
      alamatOrtuKabupaten: s.alamatOrtuKabupaten || "",
      alamatOrtuProvinsi: s.alamatOrtuProvinsi || "",
      namaWali: s.namaWali || "",
      pekerjaanWali: s.pekerjaanWali || "",
      alamatWali: s.alamatWali || "",
      classId: s.classId || "",
    });
    setModalError(null);
    setModalOpen(true);
  };

  const handleCopyAddressToOrtu = () => {
    setForm((prev) => ({
      ...prev,
      alamatOrtuJalan: prev.alamat.trim(),
    }));
  };

  const handleFillDefaultRegion = () => {
    const desa = schoolSettings?.desaKelurahan?.trim() || "Bates";
    const kecamatan = schoolSettings?.kecamatan?.trim() || "Blega";
    const kabupaten = schoolSettings?.kabupatenKota?.trim() || "Bangkalan";
    const provinsi = schoolSettings?.provinsi?.trim() || "Jawa Timur";

    setForm((prev) => ({
      ...prev,
      alamatOrtuDesa: prev.alamatOrtuDesa.trim() || desa,
      alamatOrtuKecamatan: prev.alamatOrtuKecamatan.trim() || kecamatan,
      alamatOrtuKabupaten: prev.alamatOrtuKabupaten.trim() || kabupaten,
      alamatOrtuProvinsi: prev.alamatOrtuProvinsi.trim() || provinsi,
    }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setModalError(null);

    if (!form.namaLengkap.trim() || !form.classId) {
      setModalError("Nama lengkap dan Kelas wajib diisi.");
      return;
    }

    const payload: StudentForm = {
      nis: form.nis.trim(),
      nisn: form.nisn.trim(),
      namaLengkap: form.namaLengkap.trim(),
      jenisKelamin: form.jenisKelamin,
      tempatLahir: form.tempatLahir.trim(),
      tanggalLahir: form.tanggalLahir.trim(),
      agama: form.agama,
      pendidikanSebelumnya: form.pendidikanSebelumnya.trim(),
      alamat: form.alamat.trim(),
      namaAyah: form.namaAyah.trim(),
      namaIbu: form.namaIbu.trim(),
      pekerjaanAyah: form.pekerjaanAyah.trim(),
      pekerjaanIbu: form.pekerjaanIbu.trim(),
      alamatOrtuJalan: form.alamatOrtuJalan.trim(),
      alamatOrtuDesa: form.alamatOrtuDesa.trim(),
      alamatOrtuKecamatan: form.alamatOrtuKecamatan.trim(),
      alamatOrtuKabupaten: form.alamatOrtuKabupaten.trim(),
      alamatOrtuProvinsi: form.alamatOrtuProvinsi.trim(),
      namaWali: form.namaWali.trim(),
      pekerjaanWali: form.pekerjaanWali.trim(),
      alamatWali: form.alamatWali.trim(),
      classId: form.classId,
    };

    setSubmitting(true);
    showToast(
      "loading",
      editingStudent
        ? `Memperbarui data ${payload.namaLengkap}...`
        : `Menyimpan siswa ${payload.namaLengkap}...`,
    );

    try {
      if (editingStudent) {
        await updateDoc(doc(db, "students", editingStudent.id), { ...payload });
      } else {
        await addDoc(collection(db, "students"), { ...payload });
      }

      setModalOpen(false);
      showToast(
        "success",
        editingStudent
          ? `Data ${payload.namaLengkap} berhasil diperbarui.`
          : `Siswa ${payload.namaLengkap} berhasil ditambahkan.`,
      );
      await fetchData();
    } catch (err) {
      console.error(err);
      const errMsg = "Gagal menyimpan data siswa.";
      setModalError(errMsg);
      showToast("error", errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (s: StudentData) => {
    const namaKelas = classById.get(s.classId)?.namaKelas;
    const ok = await confirm({
      title: "Hapus Data Siswa",
      message:
        "Siswa ini akan dihapus permanen dari daftar kelas. Tindakan ini tidak dapat dibatalkan.",
      itemLabel: "Siswa yang akan dihapus",
      itemName: namaKelas
        ? `${s.namaLengkap} • Kelas ${namaKelas}`
        : s.namaLengkap,
      note: "Pastikan data nilai terkait tidak lagi dibutuhkan sebelum melanjutkan.",
      confirmLabel: "Ya, Hapus",
      cancelLabel: "Batal",
      variant: "danger",
    });
    if (!ok) return;

    showToast("loading", `Menghapus siswa ${s.namaLengkap}...`);
    try {
      await deleteDoc(doc(db, "students", s.id));
      showToast("success", `Siswa ${s.namaLengkap} berhasil dihapus.`);
      await fetchData();
    } catch (err) {
      console.error(err);
      showToast("error", "Gagal menghapus data siswa.");
    }
  };

  const handleDownloadTemplate = () => {
    const contohKelas = classes.length > 0 ? classes[0].namaKelas : "1A";
    const sampleRows = [
      {
        NIS: "26001",
        NISN: "0171234567",
        "Nama Lengkap": "Ahmad Fauzi",
        JK: "L",
        "Tempat Lahir": "Bangkalan",
        "Tanggal Lahir": "2019-05-12",
        Agama: "Islam",
        "Pendidikan Sebelumnya": "TK Dharma Wanita",
        Alamat: "Dusun Mangkaan RT 01/02",
        "Nama Ayah": "Bapak Ahmad",
        "Nama Ibu": "Ibu Ahmad",
        "Pekerjaan Ayah": "Wiraswasta",
        "Pekerjaan Ibu": "Rumah Tangga",
        "Alamat Ortu Jalan": "Dusun Mangkaan RT 01/02",
        "Kelurahan/Desa Ortu": "Bates",
        "Kecamatan Ortu": "Blega",
        "Kabupaten/Kota Ortu": "Bangkalan",
        "Provinsi Ortu": "Jawa Timur",
        "Nama Wali": "",
        "Pekerjaan Wali": "",
        "Alamat Wali": "",
        Kelas: contohKelas,
      },
      {
        NIS: "26002",
        NISN: "0177654321",
        "Nama Lengkap": "Siti Nurhaliza",
        JK: "P",
        "Tempat Lahir": "Bangkalan",
        "Tanggal Lahir": "2019-08-21",
        Agama: "Islam",
        "Pendidikan Sebelumnya": "",
        Alamat: "Dusun Mangkaan RT 03/01",
        "Nama Ayah": "Bapak Siti",
        "Nama Ibu": "Ibu Siti",
        "Pekerjaan Ayah": "Petani",
        "Pekerjaan Ibu": "Rumah Tangga",
        "Alamat Ortu Jalan": "Dusun Mangkaan RT 03/01",
        "Kelurahan/Desa Ortu": "Bates",
        "Kecamatan Ortu": "Blega",
        "Kabupaten/Kota Ortu": "Bangkalan",
        "Provinsi Ortu": "Jawa Timur",
        "Nama Wali": "",
        "Pekerjaan Wali": "",
        "Alamat Wali": "",
        Kelas: contohKelas,
      },
    ];

    const wsData = XLSX.utils.json_to_sheet(sampleRows);
    wsData["!cols"] = [
      { wch: 10 },
      { wch: 14 },
      { wch: 24 },
      { wch: 6 },
      { wch: 15 },
      { wch: 15 },
      { wch: 10 },
      { wch: 22 },
      { wch: 24 },
      { wch: 18 },
      { wch: 18 },
      { wch: 18 },
      { wch: 18 },
      { wch: 24 },
      { wch: 18 },
      { wch: 16 },
      { wch: 18 },
      { wch: 16 },
      { wch: 18 },
      { wch: 18 },
      { wch: 22 },
      { wch: 10 },
    ];

    const petunjukRows = [
      {
        Kolom: "NIS / NISN",
        Keterangan:
          "Format sebagai Teks (tambahkan tanda petik ' di depan agar angka 0 di awal tidak hilang).",
      },
      { Kolom: "Nama Lengkap", Keterangan: "Wajib diisi." },
      { Kolom: "JK", Keterangan: "Wajib diisi huruf L atau P." },
      {
        Kolom: "Tanggal Lahir",
        Keterangan: "Gunakan format YYYY-MM-DD (contoh: 2019-05-12).",
      },
      {
        Kolom: "Pendidikan Sebelumnya & Wali",
        Keterangan:
          "Opsional. Kosongkan jika tidak ada (data wali akan tercetak '-' di rapor Kelas 1).",
      },
      {
        Kolom: "Alamat Ortu Jalan",
        Keterangan:
          "Opsional. Jika dikosongkan, cetakan Identitas 2 otomatis memakai kolom Alamat.",
      },
      {
        Kolom: "Kelas",
        Keterangan: `Wajib sama persis dengan nama kelas di aplikasi. Kelas aktif saat ini: ${
          classes.length > 0
            ? classes.map((c) => c.namaKelas).join(", ")
            : "(belum ada kelas)"
        }`,
      },
    ];
    const wsPetunjuk = XLSX.utils.json_to_sheet(petunjukRows);
    wsPetunjuk["!cols"] = [{ wch: 28 }, { wch: 82 }];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, wsData, "Data Siswa");
    XLSX.utils.book_append_sheet(wb, wsPetunjuk, "Petunjuk");
    XLSX.writeFile(wb, "Template_Siswa_ERAPORT_BATES3.xlsx");
    showToast("success", "Template Excel berhasil diunduh.");
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (classes.length === 0) {
      showToast(
        "error",
        "Buat minimal 1 Data Kelas terlebih dahulu sebelum mengimpor siswa.",
      );
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const buffer = evt.target?.result;
        const workbook = XLSX.read(buffer, { type: "array" });
        const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
          firstSheet,
          { defval: "", raw: false },
        );

        const classByName = new Map(
          classes.map((c) => [normalizeKey(c.namaKelas), c]),
        );
        const existingNisn = new Set(
          students.map((s) => s.nisn.trim()).filter(Boolean),
        );
        const existingNis = new Set(
          students.map((s) => s.nis.trim()).filter(Boolean),
        );
        const seenNisn = new Set<string>();
        const seenNis = new Set<string>();

        const parsed: ImportPreviewRow[] = rows.map((raw, index) => {
          const rowNum = index + 2;
          const nis = normalizeText(getColumnValue(raw, ["nis"]));
          const nisn = normalizeText(getColumnValue(raw, ["nisn"]));
          const namaLengkap = normalizeText(
            getColumnValue(raw, ["nama lengkap", "nama", "nama siswa"]),
          );
          const jkRaw = normalizeText(
            getColumnValue(raw, ["jk", "jenis kelamin", "l/p"]),
          ).toUpperCase();
          const tempatLahir = normalizeText(
            getColumnValue(raw, ["tempat lahir"]),
          );
          const tanggalLahir = formatDateInput(
            getColumnValue(raw, ["tanggal lahir", "tgl lahir"]),
          );
          const agama =
            normalizeText(getColumnValue(raw, ["agama"])) || "Islam";
          const pendidikanSebelumnya = normalizeText(
            getColumnValue(raw, [
              "pendidikan sebelumnya",
              "asal tk",
              "sekolah asal",
            ]),
          );
          const alamat = normalizeText(
            getColumnValue(raw, [
              "alamat",
              "alamat peserta didik",
              "alamat siswa",
            ]),
          );
          const namaAyah = normalizeText(getColumnValue(raw, ["nama ayah"]));
          const namaIbu = normalizeText(getColumnValue(raw, ["nama ibu"]));
          const pekerjaanAyah = normalizeText(
            getColumnValue(raw, ["pekerjaan ayah"]),
          );
          const pekerjaanIbu = normalizeText(
            getColumnValue(raw, ["pekerjaan ibu"]),
          );
          const alamatOrtuJalan = normalizeText(
            getColumnValue(raw, [
              "alamat ortu jalan",
              "jalan orang tua",
              "alamat orang tua",
              "jalan",
            ]),
          );
          const alamatOrtuDesa = normalizeText(
            getColumnValue(raw, [
              "kelurahan/desa ortu",
              "desa/kelurahan ortu",
              "kelurahan/desa",
              "desa/kelurahan",
              "desa",
              "kelurahan",
            ]),
          );
          const alamatOrtuKecamatan = normalizeText(
            getColumnValue(raw, ["kecamatan ortu", "kecamatan"]),
          );
          const alamatOrtuKabupaten = normalizeText(
            getColumnValue(raw, [
              "kabupaten/kota ortu",
              "kabupaten/kota",
              "kabupaten",
              "kota",
            ]),
          );
          const alamatOrtuProvinsi = normalizeText(
            getColumnValue(raw, ["provinsi ortu", "provinsi"]),
          );
          const namaWali = normalizeText(
            getColumnValue(raw, ["nama wali", "wali"]),
          );
          const pekerjaanWali = normalizeText(
            getColumnValue(raw, ["pekerjaan wali"]),
          );
          const alamatWali = normalizeText(
            getColumnValue(raw, ["alamat wali"]),
          );
          const kelasRaw = normalizeText(getColumnValue(raw, ["kelas"]));

          const matchedClass = classByName.get(normalizeKey(kelasRaw));

          let error: string | null = null;
          if (!namaLengkap) {
            error = "Nama lengkap kosong";
          } else if (jkRaw !== "L" && jkRaw !== "P") {
            error = `JK "${jkRaw || "-"}" tidak valid (harus L/P)`;
          } else if (!matchedClass) {
            error = `Kelas "${kelasRaw || "-"}" tidak ditemukan`;
          } else if (nisn && (existingNisn.has(nisn) || seenNisn.has(nisn))) {
            error = `NISN ${nisn} sudah terdaftar / duplikat`;
          } else if (nis && (existingNis.has(nis) || seenNis.has(nis))) {
            error = `NIS ${nis} sudah terdaftar / duplikat`;
          }

          if (!error && matchedClass) {
            if (nisn) seenNisn.add(nisn);
            if (nis) seenNis.add(nis);
          }

          return {
            rowNum,
            displayNama: namaLengkap || "(kosong)",
            displayKelas: kelasRaw || "-",
            displayNisn: nisn || "-",
            error,
            data:
              !error && matchedClass
                ? {
                    nis,
                    nisn,
                    namaLengkap,
                    jenisKelamin: jkRaw as Gender,
                    tempatLahir,
                    tanggalLahir,
                    agama,
                    pendidikanSebelumnya,
                    alamat,
                    namaAyah,
                    namaIbu,
                    pekerjaanAyah,
                    pekerjaanIbu,
                    alamatOrtuJalan,
                    alamatOrtuDesa,
                    alamatOrtuKecamatan,
                    alamatOrtuKabupaten,
                    alamatOrtuProvinsi,
                    namaWali,
                    pekerjaanWali,
                    alamatWali,
                    classId: matchedClass.id,
                  }
                : null,
          };
        });

        setPreviewRows(parsed);
        setImportModalOpen(true);
      } catch (err) {
        console.error(err);
        showToast(
          "error",
          "File Excel tidak dapat dibaca. Gunakan format .xlsx, .xls, atau .csv.",
        );
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const validImportRows = previewRows.filter(
    (r): r is ImportPreviewRow & { data: StudentForm } => r.data !== null,
  );

  const handleConfirmImport = async () => {
    if (validImportRows.length === 0) return;

    const total = validImportRows.length;
    let imported = 0;
    setImporting(true);
    showToast("loading", `Mengimpor 0/${total} data siswa...`, {
      title: "Mengirim Data Excel",
      progress: 5,
    });

    try {
      const CHUNK_SIZE = 400;
      for (let i = 0; i < total; i += CHUNK_SIZE) {
        const batch = writeBatch(db);
        const slice = validImportRows.slice(i, i + CHUNK_SIZE);
        for (const item of slice) {
          const ref = doc(collection(db, "students"));
          batch.set(ref, { ...item.data });
        }
        await batch.commit();
        imported += slice.length;
        showToast("loading", `Mengimpor ${imported}/${total} data siswa...`, {
          title: "Mengirim Data Excel",
          progress: Math.round((imported / total) * 100),
        });
      }

      setImportModalOpen(false);
      setPreviewRows([]);
      showToast("success", `Berhasil mengimpor ${total} data siswa.`);
      await fetchData();
    } catch (err) {
      console.error(err);
      showToast("error", "Terjadi kesalahan saat menyimpan data impor.");
    } finally {
      setImporting(false);
    }
  };

  return (
    <ProtectedRoute allowedRoles={["admin"]}>
      <>
        <DashboardLayout title="Data Siswa">
          {/* Toolbar & Stat Chips */}
          <section className="glass-card mb-5 space-y-3 rounded-[24px] p-4">
            <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
              <div className="flex flex-1 flex-col gap-2.5 sm:flex-row">
                <div className="relative max-w-xs flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Cari nama, NIS, NISN..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className={`${inputCls} pl-10`}
                  />
                </div>

                <select
                  value={filterClass}
                  onChange={(e) => setFilterClass(e.target.value)}
                  className={`${inputCls} sm:w-48`}
                >
                  <option value="all">Semua Kelas ({students.length})</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      Kelas {c.namaKelas}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/90 bg-white/80 px-3.5 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-white"
                >
                  <Download className="h-4 w-4" />
                  <span>Template</span>
                </button>

                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-3.5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:from-emerald-500 hover:to-teal-500">
                  <Upload className="h-4 w-4" />
                  <span>Import Excel</span>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>

                <button
                  type="button"
                  onClick={openCreateModal}
                  className={primaryBtnCls}
                >
                  <Plus className="h-4 w-4" />
                  <span>Tambah</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/85 bg-white/75 px-3 py-1 text-[11px] font-bold text-slate-800 shadow-sm">
                <GraduationCap className="h-3.5 w-3.5 text-blue-700" />
                {filteredStudents.length} Siswa
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200/70 bg-blue-50/80 px-3 py-1 text-[11px] font-bold text-blue-700">
                <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />L :{" "}
                {genderCounts.male}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200/70 bg-rose-50/80 px-3 py-1 text-[11px] font-bold text-rose-700">
                <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />P :{" "}
                {genderCounts.female}
              </span>
            </div>
          </section>

          {/* Tabel Siswa */}
          <section className="glass-card overflow-hidden rounded-[24px]">
            {loading ? (
              <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
                <Loader2 className="h-5 w-5 animate-spin text-blue-700" />
                <span>Memuat data siswa...</span>
              </div>
            ) : filteredStudents.length === 0 ? (
              <div className="flex flex-col items-center gap-3 p-12 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/80 text-slate-400 ring-1 ring-slate-200/80">
                  <GraduationCap className="h-6 w-6" />
                </div>
                <p className="text-sm font-semibold text-slate-700">
                  Belum ada data siswa
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadTemplate}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Template Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className={primaryBtnCls}
                  >
                    <Plus className="h-4 w-4" />
                    <span>Tambah Siswa</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200/60 bg-white/45 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                    <tr>
                      <th className="px-5 py-3.5">Nama Lengkap</th>
                      <th className="px-4 py-3.5">NIS / NISN</th>
                      <th className="px-4 py-3.5">JK</th>
                      <th className="px-4 py-3.5">Kelas</th>
                      <th className="px-4 py-3.5">TTL</th>
                      <th className="px-4 py-3.5">Identitas Cetak</th>
                      <th className="px-5 py-3.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/50">
                    {filteredStudents.map((s) => {
                      const isMale = s.jenisKelamin === "L";
                      const cls = classById.get(s.classId);
                      const isKelas1 = cls?.tingkat === 1;
                      const complete = isIdentityComplete(s);
                      return (
                        <tr key={s.id} className="transition hover:bg-white/65">
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-3">
                              <div
                                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold ring-1 ring-white ${
                                  isMale
                                    ? "bg-blue-100 text-blue-800"
                                    : "bg-rose-100 text-rose-700"
                                }`}
                              >
                                {(s.namaLengkap || "S").charAt(0).toUpperCase()}
                              </div>
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-slate-900">
                                  {s.namaLengkap}
                                </p>
                                <p className="text-[11px] font-medium text-slate-400">
                                  {s.agama}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs text-slate-600">
                            <div className="font-semibold text-slate-700">
                              {s.nis || "-"}
                            </div>
                            <div className="text-slate-400">
                              {s.nisn || "-"}
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            <span
                              className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${
                                isMale
                                  ? "bg-blue-50 text-blue-700 ring-1 ring-blue-200/80"
                                  : "bg-rose-50 text-rose-700 ring-1 ring-rose-200/80"
                              }`}
                            >
                              {s.jenisKelamin}
                            </span>
                          </td>
                          <td className="px-4 py-3.5">
                            <span className="inline-flex rounded-lg bg-white/85 px-2.5 py-1 text-xs font-bold text-slate-800 ring-1 ring-slate-200/80">
                              {cls?.namaKelas || "-"}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-xs text-slate-600">
                            {s.tempatLahir || "-"}
                            {s.tanggalLahir ? `, ${s.tanggalLahir}` : ""}
                          </td>
                          <td className="px-4 py-3.5">
                            {!isKelas1 ? (
                              <span className="text-[11px] text-slate-400">
                                Kelas {cls?.tingkat ?? "-"} (tanpa sampul)
                              </span>
                            ) : complete ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200/80">
                                <CheckCircle2 className="h-3 w-3" />
                                Lengkap
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 ring-1 ring-amber-200/80">
                                Belum Lengkap
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-3.5">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => openEditModal(s)}
                                className="cursor-pointer rounded-xl p-2 text-slate-500 transition hover:bg-blue-50 hover:text-blue-700"
                                title="Edit Siswa"
                                aria-label={`Edit ${s.namaLengkap}`}
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDelete(s)}
                                className="cursor-pointer rounded-xl p-2 text-slate-500 transition hover:bg-red-50 hover:text-red-600"
                                title="Hapus Siswa"
                                aria-label={`Hapus ${s.namaLengkap}`}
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

          {/* Modal Tambah / Edit Manual */}
          {modalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm">
              <div className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-[26px] border border-white/90 bg-white/95 shadow-2xl backdrop-blur-2xl">
                <div className="flex shrink-0 items-center justify-between border-b border-slate-200/70 px-6 py-4">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      {editingStudent
                        ? "Edit Identitas Peserta Didik"
                        : "Tambah Siswa Baru"}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Digunakan untuk cetak Cover & Identitas 2 khusus siswa
                      Kelas 1.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="cursor-pointer rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <form
                  onSubmit={handleSubmit}
                  className="space-y-6 overflow-y-auto p-6"
                >
                  {modalError && (
                    <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50/90 p-3 text-xs font-medium text-red-700">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{modalError}</span>
                    </div>
                  )}

                  {/* Bagian 1: Identitas Peserta Didik */}
                  <div className="space-y-4">
                    <h4 className="border-b border-slate-200/70 pb-1.5 text-xs font-bold tracking-wider text-blue-900 uppercase">
                      1. Data Peserta Didik
                    </h4>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                          Nama Peserta Didik{" "}
                          <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="text"
                          value={form.namaLengkap}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              namaLengkap: e.target.value,
                            }))
                          }
                          className={inputCls}
                          required
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                          NIS
                        </label>
                        <input
                          type="text"
                          value={form.nis}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, nis: e.target.value }))
                          }
                          className={`${inputCls} font-mono`}
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                          NISN
                        </label>
                        <input
                          type="text"
                          value={form.nisn}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, nisn: e.target.value }))
                          }
                          className={`${inputCls} font-mono`}
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                          Kelas <span className="text-red-500">*</span>
                        </label>
                        <select
                          value={form.classId}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, classId: e.target.value }))
                          }
                          className={inputCls}
                          required
                        >
                          {classes.map((c) => (
                            <option key={c.id} value={c.id}>
                              Kelas {c.namaKelas} (Fase {c.fase})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                            Jenis Kelamin
                          </label>
                          <select
                            value={form.jenisKelamin}
                            onChange={(e) =>
                              setForm((p) => ({
                                ...p,
                                jenisKelamin: e.target.value as Gender,
                              }))
                            }
                            className={inputCls}
                          >
                            <option value="L">Laki-laki</option>
                            <option value="P">Perempuan</option>
                          </select>
                        </div>
                        <div>
                          <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                            Agama
                          </label>
                          <select
                            value={form.agama}
                            onChange={(e) =>
                              setForm((p) => ({ ...p, agama: e.target.value }))
                            }
                            className={inputCls}
                          >
                            {AGAMA_LIST.map((ag) => (
                              <option key={ag} value={ag}>
                                {ag}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                          Tempat Lahir
                        </label>
                        <input
                          type="text"
                          placeholder="Contoh: Bangkalan"
                          value={form.tempatLahir}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              tempatLahir: e.target.value,
                            }))
                          }
                          className={inputCls}
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                          Tanggal Lahir
                        </label>
                        <input
                          type="date"
                          value={form.tanggalLahir}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              tanggalLahir: e.target.value,
                            }))
                          }
                          className={inputCls}
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                          Pendidikan Sebelumnya
                        </label>
                        <input
                          type="text"
                          placeholder="Contoh: TK / RA / Kosongkan jika tidak ada"
                          value={form.pendidikanSebelumnya}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              pendidikanSebelumnya: e.target.value,
                            }))
                          }
                          className={inputCls}
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                          Alamat Peserta Didik
                        </label>
                        <input
                          type="text"
                          placeholder="Contoh: Dusun Mangkaan"
                          value={form.alamat}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, alamat: e.target.value }))
                          }
                          className={inputCls}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Bagian 2: Orang Tua */}
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-1.5">
                      <h4 className="text-xs font-bold tracking-wider text-blue-900 uppercase">
                        2. Data Orang Tua
                      </h4>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={handleCopyAddressToOrtu}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-200"
                        >
                          <Copy className="h-3 w-3" />
                          <span>Salin Alamat Siswa</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleFillDefaultRegion}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 transition hover:bg-blue-100"
                        >
                          <MapPin className="h-3 w-3" />
                          <span>Isi Wilayah Sekolah</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                          Nama Ayah
                        </label>
                        <input
                          type="text"
                          value={form.namaAyah}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, namaAyah: e.target.value }))
                          }
                          className={inputCls}
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                          Pekerjaan Ayah
                        </label>
                        <input
                          type="text"
                          placeholder="Contoh: Wiraswasta / Petani"
                          value={form.pekerjaanAyah}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              pekerjaanAyah: e.target.value,
                            }))
                          }
                          className={inputCls}
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                          Nama Ibu
                        </label>
                        <input
                          type="text"
                          value={form.namaIbu}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, namaIbu: e.target.value }))
                          }
                          className={inputCls}
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                          Pekerjaan Ibu
                        </label>
                        <input
                          type="text"
                          placeholder="Contoh: Rumah Tangga"
                          value={form.pekerjaanIbu}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              pekerjaanIbu: e.target.value,
                            }))
                          }
                          className={inputCls}
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                          Alamat Orang Tua — Jalan / Dusun
                        </label>
                        <input
                          type="text"
                          placeholder="Contoh: Dusun Mangkaan"
                          value={form.alamatOrtuJalan}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              alamatOrtuJalan: e.target.value,
                            }))
                          }
                          className={inputCls}
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                          Kelurahan / Desa
                        </label>
                        <input
                          type="text"
                          placeholder="Contoh: Bates"
                          value={form.alamatOrtuDesa}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              alamatOrtuDesa: e.target.value,
                            }))
                          }
                          className={inputCls}
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                          Kecamatan
                        </label>
                        <input
                          type="text"
                          placeholder="Contoh: Blega"
                          value={form.alamatOrtuKecamatan}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              alamatOrtuKecamatan: e.target.value,
                            }))
                          }
                          className={inputCls}
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                          Kabupaten / Kota
                        </label>
                        <input
                          type="text"
                          placeholder="Contoh: Bangkalan"
                          value={form.alamatOrtuKabupaten}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              alamatOrtuKabupaten: e.target.value,
                            }))
                          }
                          className={inputCls}
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                          Provinsi
                        </label>
                        <input
                          type="text"
                          placeholder="Contoh: Jawa Timur"
                          value={form.alamatOrtuProvinsi}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              alamatOrtuProvinsi: e.target.value,
                            }))
                          }
                          className={inputCls}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Bagian 3: Wali Peserta Didik */}
                  <div className="space-y-4">
                    <h4 className="border-b border-slate-200/70 pb-1.5 text-xs font-bold tracking-wider text-blue-900 uppercase">
                      3. Wali Peserta Didik (Opsional)
                    </h4>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                          Nama Wali
                        </label>
                        <input
                          type="text"
                          placeholder="Kosongkan jika tidak ada (cetak '-')"
                          value={form.namaWali}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, namaWali: e.target.value }))
                          }
                          className={inputCls}
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                          Pekerjaan Wali
                        </label>
                        <input
                          type="text"
                          placeholder="Kosongkan jika tidak ada"
                          value={form.pekerjaanWali}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              pekerjaanWali: e.target.value,
                            }))
                          }
                          className={inputCls}
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                          Alamat Wali
                        </label>
                        <input
                          type="text"
                          placeholder="Kosongkan jika tidak ada"
                          value={form.alamatWali}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              alamatWali: e.target.value,
                            }))
                          }
                          className={inputCls}
                        />
                      </div>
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

          {/* Modal Pratinjau Import Excel */}
          {importModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm">
              <div className="flex max-h-[85dvh] w-full max-w-3xl flex-col overflow-hidden rounded-[26px] border border-white/90 bg-white/95 shadow-2xl backdrop-blur-2xl">
                <div className="flex shrink-0 items-center justify-between border-b border-slate-200/70 px-6 py-4">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-600 to-teal-500 text-white shadow-sm">
                      <FileSpreadsheet className="h-4 w-4" />
                    </div>
                    <h3 className="text-base font-bold text-slate-900">
                      Pratinjau Import Excel
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setImportModalOpen(false)}
                    className="cursor-pointer rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="flex shrink-0 flex-wrap gap-2 border-b border-slate-200/60 bg-slate-50/70 px-6 py-3 text-xs">
                  <span className="rounded-full bg-white px-3 py-1 font-bold text-slate-700 ring-1 ring-slate-200">
                    Total: {previewRows.length}
                  </span>
                  <span className="rounded-full bg-emerald-100 px-3 py-1 font-bold text-emerald-700">
                    Valid: {validImportRows.length}
                  </span>
                  <span className="rounded-full bg-red-100 px-3 py-1 font-bold text-red-700">
                    Error: {previewRows.length - validImportRows.length}
                  </span>
                </div>

                <div className="flex-1 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 border-b border-slate-200/70 bg-slate-50/95 text-[11px] font-bold tracking-wider text-slate-500 uppercase backdrop-blur">
                      <tr>
                        <th className="px-4 py-2.5">Baris</th>
                        <th className="px-4 py-2.5">NISN</th>
                        <th className="px-4 py-2.5">Nama</th>
                        <th className="px-4 py-2.5">Kelas</th>
                        <th className="px-4 py-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {previewRows.map((row) => (
                        <tr
                          key={row.rowNum}
                          className={row.error ? "bg-red-50/60" : ""}
                        >
                          <td className="px-4 py-2.5 font-mono text-slate-500">
                            {row.rowNum}
                          </td>
                          <td className="px-4 py-2.5 font-mono">
                            {row.displayNisn}
                          </td>
                          <td className="px-4 py-2.5 font-semibold text-slate-800">
                            {row.displayNama}
                          </td>
                          <td className="px-4 py-2.5">{row.displayKelas}</td>
                          <td className="px-4 py-2.5">
                            {row.error ? (
                              <span className="font-semibold text-red-600">
                                {row.error}
                              </span>
                            ) : (
                              <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-bold text-emerald-700">
                                Siap
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex shrink-0 justify-end gap-2 border-t border-slate-200/60 px-6 py-4">
                  <button
                    type="button"
                    onClick={() => setImportModalOpen(false)}
                    className="cursor-pointer rounded-xl px-4 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-100"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmImport}
                    disabled={importing || validImportRows.length === 0}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:from-emerald-500 hover:to-teal-500 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {importing && <Loader2 className="h-4 w-4 animate-spin" />}
                    <span>Impor {validImportRows.length} Valid</span>
                  </button>
                </div>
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
