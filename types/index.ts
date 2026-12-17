export type UserRole = "admin" | "guru";

export interface UserProfile {
  uid: string;
  nama: string;
  nip?: string;
  email: string;
  role: UserRole;
  waliKelasId?: string | null;
  aktif: boolean;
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
  jenisKelamin: Gender;
  tempatLahir: string;
  tanggalLahir: string; // format YYYY-MM-DD
  agama: string;
  alamat: string;
  namaAyah: string;
  namaIbu: string;
  classId: string;
}
