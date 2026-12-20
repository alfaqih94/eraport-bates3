export type UserRole = "admin" | "guru";

export type TeacherType = "guru_kelas" | "guru_mapel" | "keduanya";

export interface TeachingAssignment {
  classId: string;
  subjectIds: string[];
}

export interface UserProfile {
  uid: string;
  nama: string;
  nip?: string;
  email: string;
  role: UserRole;
  waliKelasId?: string | null;
  aktif: boolean;
  teacherType?: TeacherType;
  teachingAssignments?: TeachingAssignment[];
  assignedClassIds?: string[];
  assignedSubjectIds?: string[];
}

export type Semester = "Ganjil" | "Genap";

export interface SchoolSettings {
  namaSekolah: string;
  npsn: string;
  alamat: string;
  desaKelurahan: string;
  kecamatan: string;
  kabupatenKota: string;
  provinsi: string;
  kodePos: string;
  kepalaSekolah: string;
  nipKepsek: string;
  tahunAjaran: string;
  semester: Semester;
  tempatRapor: string;
  tanggalRapor: string;
  // Tambahan untuk Cover, Identitas 1 (Sekolah), dan Identitas 2 (Peserta Didik)
  website?: string;
  email?: string;
  logoUrl?: string;
  tanggalIdentitas?: string;
}

export type FaseSD = "A" | "B" | "C";

export interface ClassData {
  id: string;
  namaKelas: string;
  tingkat: number; // 1 sampai 6
  fase: FaseSD;
  waliKelasId: string | null;
}

export type SubjectGroup = "Wajib" | "Muatan Lokal";

export interface SubjectData {
  id: string;
  kodeMapel: string;
  namaMapel: string;
  kelompok: SubjectGroup;
  tingkatList: number[]; // contoh: [1,2,3,4,5,6] atau IPAS [3,4,5,6]
  urutan: number;
}

export type Gender = "L" | "P";

export interface StudentData {
  id: string;
  nis: string;
  nisn: string;
  namaLengkap: string;
  namaPanggilan?: string;
  jenisKelamin: Gender;
  tempatLahir: string;
  tanggalLahir: string; // format YYYY-MM-DD
  agama: string;
  alamat: string;
  namaAyah: string;
  namaIbu: string;
  classId: string;
  // Tambahan sesuai lembar Identitas Peserta Didik (opsional untuk kompatibilitas data lama)
  pendidikanSebelumnya?: string;
  pekerjaanAyah?: string;
  pekerjaanIbu?: string;
  alamatOrtuJalan?: string;
  alamatOrtuDesa?: string;
  alamatOrtuKecamatan?: string;
  alamatOrtuKabupaten?: string;
  alamatOrtuProvinsi?: string;
  namaWali?: string;
  pekerjaanWali?: string;
  alamatWali?: string;
}

export interface LearningObjective {
  id: string;
  subjectId: string;
  tingkat: number; // 1 sampai 6
  semester: Semester;
  kodeTP: string; // contoh: TP.1
  deskripsiTP: string;
  createdBy?: string;
}

export interface GradeData {
  id: string;
  studentId: string;
  subjectId: string;
  classId: string;
  tahunAjaran: string;
  semester: Semester;
  nilaiTP: Record<string, number | null>;
  rataTP: number | null;
  nilaiSAS: number | null;
  bobotTP: number;
  bobotSAS: number;
  nilaiAkhir: number | null;
  deskripsiTertinggi: string;
  deskripsiTerendah: string;
  deskripsiManual: boolean;
  updatedBy?: string;
  updatedAt?: string;
  nilaiSTS?: number | null;
  bobotSTS?: number;
  tpStatus?: Record<string, boolean | null>;
}

export type ExtracurricularPredikat =
  | "Sangat Baik"
  | "Baik"
  | "Cukup"
  | "Kurang";

export interface ExtracurricularItem {
  nama: string;
  predikat: ExtracurricularPredikat;
  keterangan: string;
}

export interface ClassReportData {
  id: string;
  studentId: string;
  classId: string;
  tahunAjaran: string;
  semester: Semester;
  sakit: number;
  izin: number;
  alfa: number;
  ekstrakurikuler: ExtracurricularItem[];
  catatanWali: string;
  keputusanNaik: string;
  updatedBy?: string;
  updatedAt?: string;
}
