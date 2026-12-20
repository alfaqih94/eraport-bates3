# e-Raport UPTD SDN BATES 3

Sistem Informasi Pengolahan Nilai dan Rapor Kurikulum Merdeka berbasis web yang dirancang khusus untuk **UPTD SD Negeri Bates 3**, Kecamatan Blega, Kabupaten Bangkalan, Jawa Timur.

Aplikasi ini memudahkan Administrator/Operator Sekolah dan Wali Kelas (Guru) dalam mengelola data master, input nilai, catatan wali kelas, hingga pencetakan dokumen rapor (Cover, Identitas Sekolah, Identitas Peserta Didik, dan Laporan Hasil Belajar).

---

## Fitur Utama

### 1. Autentikasi & Hak Akses (Role-Based Access Control)

- Login aman menggunakan **Firebase Authentication** (Email & Kata Sandi).
- Pemisahan hak akses berdasarkan koleksi `users` di Firestore:
  - **Admin / Operator**: Akses penuh ke pengaturan sekolah, data kelas, data siswa, dan manajemen akun.
  - **Guru / Wali Kelas**: Akses khusus ke dashboard guru untuk pengelolaan kelas dan penilaian.
- Proteksi rute otomatis (`ProtectedRoute`) dan validasi status aktif akun (`aktif: true/false`).
- Tampilan halaman login modern bergaya _glassmorphism_ dengan logo resmi **Tut Wuri Handayani** (`public/logo-tut-wuri.png`).

### 2. Manajemen Data Siswa (`/admin/siswa`)

- **Pengelompokan Kelas Otomatis (1 – 6)**: Pada filter _Semua Kelas_, daftar siswa diurutkan dari tingkat 1 hingga 6 dan dipisahkan dalam tabel masing-masing kelas lengkap dengan nomor urut, statistik jenis kelamin (L/P), serta tombol tambah cepat per kelas.
- **Pencarian & Filter**: Pencarian real-time berdasarkan Nama Lengkap, Nama Panggilan, NIS, atau NISN.
- **Indikator Kelengkapan Identitas Cetak**: Penanda otomatis (_Lengkap_ / _Belum Lengkap_) khusus untuk siswa Kelas 1 yang membutuhkan halaman Cover & Identitas Peserta Didik.
- **Input & Edit Data Lengkap**:
  - Data Peserta Didik (NIS, NISN, Nama Lengkap, Nama Panggilan untuk sapaan catatan wali kelas, JK, Agama, TTL, Pendidikan Sebelumnya, Alamat).
  - Data Orang Tua & Wali (dilengkapi tombol cepat _Salin Alamat Siswa_ dan _Isi Wilayah Sekolah_).
- **Format Tanggal `DD/MM/YYYY` (`DDMMYYYY`)**: Komponen input tanggal kustom (`DateInputDMY`) yang mendukung pengetikan langsung `DDMMYYYY`/`DD/MM/YYYY` maupun pemilihan via ikon kalender, namun tetap menyimpan format ISO `YYYY-MM-DD` di Firestore demi konsistensi cetak rapor.
- **Import & Template Excel (`.xlsx`, `.xls`, `.csv`)**:
  - Unduh template Excel siap pakai beserta sheet _Petunjuk_.
  - Pratinjau data sebelum impor dengan validasi otomatis (cek duplikasi NIS/NISN, validitas JK `L/P`, kecocokan nama kelas, dan validasi format tanggal lahir).
  - Impor massal (_batch write_ Firestore) dengan indikator progres.
- **Kenaikan Kelas Massal (Batch Promotion)**:
  - Memindahkan seluruh siswa ke tingkat kelas berikutnya secara sekaligus di akhir tahun ajaran (mendukung pemetaan kelas paralel, misalnya `1A → 2A`).
  - Fitur **Pengecualian** bagi siswa yang tinggal kelas/tidak ikut dipindahkan.
  - Deteksi dini potensi tabrakan kelas (misalnya jika Kelas 5 akan naik ke Kelas 6 tetapi siswa Kelas 6 belum diluluskan).
  - Opsi **Lulus & Hapus Permanen** khusus untuk siswa Kelas 6.
  - Tombol **Unduh Backup Excel** seluruh siswa sebelum menjalankan proses kenaikan kelas.

### 3. Pengaturan Profil Sekolah & Tahun Ajaran (`/admin/settings`)

- **Identitas & Pimpinan**: Nama Sekolah, NPSN, Nama & NIP Kepala Sekolah, serta opsi kustomisasi path/URL logo cover.
- **Alamat & Kontak Sekolah (Identitas 1)**: Alamat lengkap, Desa/Kelurahan, Kecamatan, Kabupaten/Kota, Provinsi, Kode Pos, Website, dan Email.
- **Indikator Kelengkapan Data**: Progress bar otomatis yang menghitung persentase kelengkapan profil sekolah.
- **Dropdown Tahun Ajaran Otomatis**: Menggantikan input manual menjadi pilihan otomatis berurutan 1 tahun (`YYYY/(YYYY+1)`) untuk mencegah kesalahan ketik seperti `2026/2028`. Dilengkapi peringatan & penyesuaian otomatis jika mendeteksi nilai lama yang tidak valid di database.
- **Semester & Tanggal Penetapan Rapor**: Pengaturan semester (`Ganjil`/`Genap`), tempat penetapan, **Tanggal Rapor**, dan **Tanggal Lembar Identitas 2** (opsional, khusus Kelas 1) menggunakan format `DD/MM/YYYY` dengan pratinjau format panjang Bahasa Indonesia.

---

## Teknologi yang Digunakan

- **Framework**: [Next.js](https://nextjs.org/) (App Router)
- **Bahasa**: TypeScript
- **Styling**: Tailwind CSS
- **Database & Auth**: [Firebase](https://firebase.google.com/) (Firestore & Firebase Authentication)
- **Ikon**: [Lucide React](https://lucide.dev/)
- **Pengolahan Excel**: [SheetJS (`xlsx`)](https://sheetjs.com/)

---

## Struktur Direktori Utama

```text
├── public/
│   └── logo-tut-wuri.png        # Logo Tut Wuri Handayani (Login & Cover Rapor)
├── src/ (atau root app/)
│   ├── app/
│   │   ├── login/
│   │   │   └── page.tsx         # Halaman Login
│   │   └── admin/
│   │       ├── settings/
│   │       │   └── page.tsx     # Pengaturan Profil Sekolah & Tahun Ajaran
│   │       └── siswa/
│   │           └── page.tsx     # Manajemen Data Siswa, Import Excel & Naik Kelas Massal
│   ├── components/              # ProtectedRoute, DashboardLayout, FloatingToast, ConfirmModal
│   ├── context/                 # AuthContext
│   ├── lib/                     # Konfigurasi Firebase (firebase.ts)
│   └── types/                   # Definisi tipe TypeScript (ClassData, StudentData, SchoolSettings, dll.)
```

---

## Instalasi & Menjalankan Secara Lokal

1. **Clone repositori**

   ```bash
   git clone <url-repositori-anda>
   cd e-raport-bates3
   ```

2. **Install dependensi**

   ```bash
   npm install
   ```

3. **Konfigurasi Environment Variables** Buat file `.env.local` di root proyek dan masukkan konfigurasi Firebase Anda:

   ```env
   NEXT_PUBLIC_FIREBASE_API_KEY=...
   NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=...
   NEXT_PUBLIC_FIREBASE_PROJECT_ID=...
   NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=...
   NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...
   NEXT_PUBLIC_FIREBASE_APP_ID=...
   ```

4. **Jalankan server development**

   ```bash
   npm run dev
   ```

   Buka <http://localhost:3000> di browser Anda.

5. **Build untuk produksi**

   ```bash
   npm run build
   npm start
   ```

---

## Catatan Penting

- **Struktur Firestore**:
  - `users/{uid}`: menyimpan profil dan `role` (`"admin"` atau `"guru"`).
  - `settings/sekolah`: menyimpan konfigurasi profil sekolah, tahun ajaran, semester, dan tanggal rapor.
  - `classes/{classId}`: menyimpan data kelas (`namaKelas`, `tingkat`, `fase`).
  - `students/{studentId}`: menyimpan data lengkap siswa dan relasi `classId`.
- **Format Tanggal**: Seluruh tanggal di UI & Excel menggunakan format `DD/MM/YYYY` (`DDMMYYYY`), sedangkan di Firestore disimpan sebagai `YYYY-MM-DD` agar kompatibel dengan logika cetak rapor.
- **Prerender Next.js**: Seluruh pembacaan waktu saat ini (`new Date()`) pada Client Component diletakkan di dalam `useEffect` atau event handler agar `npm run build` berjalan lancar tanpa error prerender.

---

## Pengembang

Dikembangkan oleh **ABD. FAQIH, S.Pd.** untuk **UPTD SD Negeri Bates 3**.
