"use client";

import {
  useEffect,
  useState,
  useRef,
  useMemo,
  FormEvent,
  ChangeEvent,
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
import * as XLSX from "xlsx";
import { db } from "@/lib/firebase";
import ProtectedRoute from "@/components/ProtectedRoute";
import DashboardLayout from "@/components/DashboardLayout";
import { ClassData, Gender, StudentData } from "@/types";
import {
  Plus,
  Pencil,
  Trash2,
  X,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Search,
  Download,
  Upload,
  FileSpreadsheet,
} from "lucide-react";

const AGAMA_LIST = [
  "Islam",
  "Kristen",
  "Katolik",
  "Hindu",
  "Buddha",
  "Konghucu",
];

type StudentForm = Omit<StudentData, "id">;

const emptyForm: StudentForm = {
  nis: "",
  nisn: "",
  namaLengkap: "",
  jenisKelamin: "L",
  tempatLahir: "",
  tanggalLahir: "",
  agama: "Islam",
  alamat: "",
  namaAyah: "",
  namaIbu: "",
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

export default function SiswaPage() {
  const [students, setStudents] = useState<StudentData[]>([]);
  const [classes, setClasses] = useState<ClassData[]>([]);
  const [loading, setLoading] = useState(true);

  const [filterClass, setFilterClass] = useState("all");
  const [search, setSearch] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<StudentData | null>(
    null,
  );
  const [form, setForm] = useState<StudentForm>(emptyForm);
  const [submitting, setSubmitting] = useState(false);

  const [importModalOpen, setImportModalOpen] = useState(false);
  const [previewRows, setPreviewRows] = useState<ImportPreviewRow[]>([]);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const fetchData = async () => {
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
    } catch (err) {
      console.error(err);
      setNotice({ type: "error", text: "Gagal memuat data siswa." });
    }
  };

  useEffect(() => {
    async function init() {
      await fetchData();
      setLoading(false);
    }
    init();
  }, []);

  const classMap = useMemo(
    () => new Map(classes.map((c) => [c.id, c.namaKelas])),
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

  const openCreateModal = () => {
    if (classes.length === 0) {
      setNotice({
        type: "error",
        text: "Buat minimal 1 Data Kelas terlebih dahulu sebelum menambahkan siswa.",
      });
      return;
    }
    setEditingStudent(null);
    setForm({
      ...emptyForm,
      classId: filterClass !== "all" ? filterClass : classes[0].id,
    });
    setNotice(null);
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
      alamat: s.alamat || "",
      namaAyah: s.namaAyah || "",
      namaIbu: s.namaIbu || "",
      classId: s.classId || "",
    });
    setNotice(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);

    if (!form.namaLengkap.trim() || !form.classId) {
      setNotice({
        type: "error",
        text: "Nama lengkap dan Kelas wajib diisi.",
      });
      return;
    }

    setSubmitting(true);
    try {
      const payload: StudentForm = {
        nis: form.nis.trim(),
        nisn: form.nisn.trim(),
        namaLengkap: form.namaLengkap.trim(),
        jenisKelamin: form.jenisKelamin,
        tempatLahir: form.tempatLahir.trim(),
        tanggalLahir: form.tanggalLahir.trim(),
        agama: form.agama,
        alamat: form.alamat.trim(),
        namaAyah: form.namaAyah.trim(),
        namaIbu: form.namaIbu.trim(),
        classId: form.classId,
      };

      if (editingStudent) {
        await updateDoc(doc(db, "students", editingStudent.id), payload);
      } else {
        await addDoc(collection(db, "students"), payload);
      }

      setModalOpen(false);
      setNotice({
        type: "success",
        text: editingStudent
          ? `Data ${payload.namaLengkap} berhasil diperbarui.`
          : `Siswa ${payload.namaLengkap} berhasil ditambahkan.`,
      });
      await fetchData();
    } catch (err) {
      console.error(err);
      setNotice({ type: "error", text: "Gagal menyimpan data siswa." });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (s: StudentData) => {
    if (!window.confirm(`Hapus siswa "${s.namaLengkap}"?`)) return;
    try {
      await deleteDoc(doc(db, "students", s.id));
      setNotice({
        type: "success",
        text: `Siswa ${s.namaLengkap} berhasil dihapus.`,
      });
      await fetchData();
    } catch (err) {
      console.error(err);
      setNotice({ type: "error", text: "Gagal menghapus data siswa." });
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
        "Tempat Lahir": "Sumenep",
        "Tanggal Lahir": "2019-05-12",
        Agama: "Islam",
        Alamat: "Desa Contoh RT 01/02",
        "Nama Ayah": "Bapak Ahmad",
        "Nama Ibu": "Ibu Ahmad",
        Kelas: contohKelas,
      },
      {
        NIS: "26002",
        NISN: "0177654321",
        "Nama Lengkap": "Siti Nurhaliza",
        JK: "P",
        "Tempat Lahir": "Sumenep",
        "Tanggal Lahir": "2019-08-21",
        Agama: "Islam",
        Alamat: "Desa Contoh RT 03/01",
        "Nama Ayah": "Bapak Siti",
        "Nama Ibu": "Ibu Siti",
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
      { wch: 26 },
      { wch: 18 },
      { wch: 18 },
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
        Kolom: "Kelas",
        Keterangan: `Wajib sama persis dengan nama kelas di aplikasi. Kelas aktif saat ini: ${
          classes.length > 0
            ? classes.map((c) => c.namaKelas).join(", ")
            : "(belum ada kelas)"
        }`,
      },
    ];
    const wsPetunjuk = XLSX.utils.json_to_sheet(petunjukRows);
    wsPetunjuk["!cols"] = [{ wch: 18 }, { wch: 80 }];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, wsData, "Data Siswa");
    XLSX.utils.book_append_sheet(wb, wsPetunjuk, "Petunjuk");
    XLSX.writeFile(wb, "Template_Siswa_ERAPORT_BATES3.xlsx");
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (classes.length === 0) {
      setNotice({
        type: "error",
        text: "Buat minimal 1 Data Kelas terlebih dahulu sebelum mengimpor siswa.",
      });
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
          const rowNum = index + 2; // baris 1 adalah header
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
          const alamat = normalizeText(getColumnValue(raw, ["alamat"]));
          const namaAyah = normalizeText(getColumnValue(raw, ["nama ayah"]));
          const namaIbu = normalizeText(getColumnValue(raw, ["nama ibu"]));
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
                    alamat,
                    namaAyah,
                    namaIbu,
                    classId: matchedClass.id,
                  }
                : null,
          };
        });

        setPreviewRows(parsed);
        setNotice(null);
        setImportModalOpen(true);
      } catch (err) {
        console.error(err);
        setNotice({
          type: "error",
          text: "File Excel tidak dapat dibaca. Pastikan formatnya .xlsx, .xls, atau .csv.",
        });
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
    setImporting(true);
    try {
      const CHUNK_SIZE = 400;
      for (let i = 0; i < validImportRows.length; i += CHUNK_SIZE) {
        const batch = writeBatch(db);
        const slice = validImportRows.slice(i, i + CHUNK_SIZE);
        for (const item of slice) {
          const ref = doc(collection(db, "students"));
          batch.set(ref, item.data);
        }
        await batch.commit();
      }

      setImportModalOpen(false);
      setPreviewRows([]);
      setNotice({
        type: "success",
        text: `Berhasil mengimpor ${validImportRows.length} data siswa ke database.`,
      });
      await fetchData();
    } catch (err) {
      console.error(err);
      setNotice({
        type: "error",
        text: "Terjadi kesalahan saat menyimpan data impor.",
      });
    } finally {
      setImporting(false);
    }
  };

  return (
    <ProtectedRoute allowedRoles={["admin"]}>
      <DashboardLayout title="Data Siswa">
        {notice && !modalOpen && !importModalOpen && (
          <div
            className={`mb-5 rounded-xl p-3.5 border flex items-start gap-2.5 text-sm ${
              notice.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                : "bg-red-50 border-red-200 text-red-700"
            }`}
          >
            {notice.type === "success" ? (
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            )}
            <span>{notice.text}</span>
          </div>
        )}

        {/* Toolbar */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
            <div className="relative flex-1 max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Cari nama, NIS, NISN..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <select
              value={filterClass}
              onChange={(e) => setFilterClass(e.target.value)}
              className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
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
              onClick={handleDownloadTemplate}
              className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 font-semibold px-3.5 py-2 rounded-xl text-sm flex items-center gap-1.5 transition cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Template Excel</span>
            </button>

            <label className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-3.5 py-2 rounded-xl text-sm flex items-center gap-1.5 transition cursor-pointer">
              <Upload className="w-4 h-4" />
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
              onClick={openCreateModal}
              className="bg-blue-700 hover:bg-blue-800 text-white font-semibold px-4 py-2 rounded-xl text-sm flex items-center gap-1.5 transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Siswa</span>
            </button>
          </div>
        </div>

        {/* Tabel */}
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          {loading ? (
            <div className="p-12 flex items-center justify-center gap-2 text-slate-500 text-sm">
              <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
              <span>Memuat data siswa...</span>
            </div>
          ) : filteredStudents.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">
              Belum ada data siswa yang cocok. Tambahkan manual atau gunakan
              tombol <strong>Import Excel</strong>.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 text-xs uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3 font-semibold">NIS / NISN</th>
                    <th className="px-4 py-3 font-semibold">Nama Lengkap</th>
                    <th className="px-4 py-3 font-semibold">JK</th>
                    <th className="px-4 py-3 font-semibold">Kelas</th>
                    <th className="px-4 py-3 font-semibold">TTL</th>
                    <th className="px-4 py-3 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStudents.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">
                        <div>{s.nis || "-"}</div>
                        <div className="text-slate-400">{s.nisn || "-"}</div>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-800">
                          {s.namaLengkap}
                        </p>
                        <p className="text-xs text-slate-400">{s.agama}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                            s.jenisKelamin === "L"
                              ? "bg-blue-50 text-blue-700"
                              : "bg-pink-50 text-pink-700"
                          }`}
                        >
                          {s.jenisKelamin}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-700">
                        {classMap.get(s.classId) || "-"}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {s.tempatLahir || "-"}
                        {s.tanggalLahir ? `, ${s.tanggalLahir}` : ""}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => openEditModal(s)}
                            className="p-2 text-slate-600 hover:bg-blue-50 hover:text-blue-700 rounded-lg cursor-pointer"
                            title="Edit Siswa"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(s)}
                            className="p-2 text-slate-600 hover:bg-red-50 hover:text-red-600 rounded-lg cursor-pointer"
                            title="Hapus Siswa"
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

        {/* Modal Tambah / Edit Manual */}
        {modalOpen && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
                <h3 className="font-bold text-slate-800">
                  {editingStudent ? "Edit Data Siswa" : "Tambah Siswa Baru"}
                </h3>
                <button
                  onClick={() => setModalOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form
                onSubmit={handleSubmit}
                className="p-6 overflow-y-auto space-y-4"
              >
                {notice && (
                  <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{notice.text}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Nama Lengkap <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={form.namaLengkap}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, namaLengkap: e.target.value }))
                      }
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      NIS
                    </label>
                    <input
                      type="text"
                      value={form.nis}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, nis: e.target.value }))
                      }
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      NISN
                    </label>
                    <input
                      type="text"
                      value={form.nisn}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, nisn: e.target.value }))
                      }
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Kelas <span className="text-red-500">*</span>
                    </label>
                    <select
                      value={form.classId}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, classId: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                      required
                    >
                      {classes.map((c) => (
                        <option key={c.id} value={c.id}>
                          Kelas {c.namaKelas} (Fase {c.fase})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        JK
                      </label>
                      <select
                        value={form.jenisKelamin}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            jenisKelamin: e.target.value as Gender,
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                      >
                        <option value="L">Laki-laki (L)</option>
                        <option value="P">Perempuan (P)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Agama
                      </label>
                      <select
                        value={form.agama}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, agama: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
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
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Tempat Lahir
                    </label>
                    <input
                      type="text"
                      value={form.tempatLahir}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, tempatLahir: e.target.value }))
                      }
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Tanggal Lahir
                    </label>
                    <input
                      type="date"
                      value={form.tanggalLahir}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, tanggalLahir: e.target.value }))
                      }
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Nama Ayah
                    </label>
                    <input
                      type="text"
                      value={form.namaAyah}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, namaAyah: e.target.value }))
                      }
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Nama Ibu
                    </label>
                    <input
                      type="text"
                      value={form.namaIbu}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, namaIbu: e.target.value }))
                      }
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Alamat
                    </label>
                    <textarea
                      rows={2}
                      value={form.alamat}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, alamat: e.target.value }))
                      }
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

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
                    <span>Simpan</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal Pratinjau Import Excel */}
        {importModalOpen && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
                  <h3 className="font-bold text-slate-800">
                    Pratinjau Import Excel
                  </h3>
                </div>
                <button
                  onClick={() => setImportModalOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 text-xs flex flex-wrap gap-4 shrink-0">
                <span>
                  Total baris: <strong>{previewRows.length}</strong>
                </span>
                <span className="text-emerald-700">
                  Siap impor: <strong>{validImportRows.length}</strong>
                </span>
                <span className="text-red-600">
                  Dilewati / error:{" "}
                  <strong>{previewRows.length - validImportRows.length}</strong>
                </span>
              </div>

              <div className="overflow-y-auto flex-1">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 sticky top-0 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2">Baris</th>
                      <th className="px-4 py-2">NISN</th>
                      <th className="px-4 py-2">Nama</th>
                      <th className="px-4 py-2">Kelas</th>
                      <th className="px-4 py-2">Status Validasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {previewRows.map((row) => (
                      <tr
                        key={row.rowNum}
                        className={row.error ? "bg-red-50/50" : ""}
                      >
                        <td className="px-4 py-2 text-slate-500">
                          {row.rowNum}
                        </td>
                        <td className="px-4 py-2 font-mono">
                          {row.displayNisn}
                        </td>
                        <td className="px-4 py-2 font-medium text-slate-800">
                          {row.displayNama}
                        </td>
                        <td className="px-4 py-2">{row.displayKelas}</td>
                        <td className="px-4 py-2">
                          {row.error ? (
                            <span className="text-red-600 font-medium">
                              {row.error}
                            </span>
                          ) : (
                            <span className="text-emerald-700 font-semibold">
                              Siap diimpor
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="px-6 py-4 border-t border-slate-200 flex justify-end gap-2 shrink-0">
                <button
                  onClick={() => setImportModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  onClick={handleConfirmImport}
                  disabled={importing || validImportRows.length === 0}
                  className="bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white font-semibold px-5 py-2 rounded-xl text-sm flex items-center gap-2 cursor-pointer"
                >
                  {importing && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Impor {validImportRows.length} Siswa Valid</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </DashboardLayout>
    </ProtectedRoute>
  );
}
