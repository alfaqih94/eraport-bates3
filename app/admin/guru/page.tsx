"use client";

import { useEffect, useState, FormEvent } from "react";
import {
  collection,
  doc,
  getDocs,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
} from "firebase/auth";
import { FirebaseError } from "firebase/app";
import { auth, db, getSecondaryAuth } from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import ProtectedRoute from "@/components/ProtectedRoute";
import DashboardLayout from "@/components/DashboardLayout";
import TeachingAssignmentModal from "@/components/TeachingAssignmentModal";
import { ClassData, SubjectData, UserProfile, UserRole } from "@/types";
import {
  formatClassLabel,
  getTeacherSummaryLabel,
  getWaliKelasClasses,
  sortClasses,
  sortSubjects,
} from "@/lib/teaching";
import {
  Plus,
  Pencil,
  X,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Search,
  KeyRound,
  UserCheck,
  UserX,
  Shield,
  Settings2,
} from "lucide-react";

export default function GuruPage() {
  const { profile: currentAdmin } = useAuth();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [classes, setClasses] = useState<ClassData[]>([]);
  const [subjects, setSubjects] = useState<SubjectData[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [assignTeacher, setAssignTeacher] = useState<UserProfile | null>(null);

  const [nama, setNama] = useState("");
  const [nip, setNip] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("guru");
  const [aktif, setAktif] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const fetchData = async () => {
    try {
      const [usersSnap, classesSnap, subjectsSnap] = await Promise.all([
        getDocs(collection(db, "users")),
        getDocs(collection(db, "classes")),
        getDocs(collection(db, "subjects")),
      ]);

      const userList: UserProfile[] = usersSnap.docs.map((d) => ({
        ...(d.data() as Omit<UserProfile, "uid">),
        uid: d.id,
      }));
      userList.sort((a, b) => a.nama.localeCompare(b.nama, "id"));

      const classList: ClassData[] = sortClasses(
        classesSnap.docs.map((d) => ({
          ...(d.data() as Omit<ClassData, "id">),
          id: d.id,
        })),
      );

      const subjectList: SubjectData[] = sortSubjects(
        subjectsSnap.docs.map((d) => ({
          ...(d.data() as Omit<SubjectData, "id">),
          id: d.id,
        })),
      );

      setUsers(userList);
      setClasses(classList);
      setSubjects(subjectList);
    } catch (err) {
      console.error(err);
      setNotice({ type: "error", text: "Gagal memuat data pengguna." });
    }
  };

  useEffect(() => {
    async function init() {
      await fetchData();
      setLoading(false);
    }
    init();
  }, []);

  const filteredUsers = users.filter((u) => {
    const q = search.toLowerCase();
    return (
      u.nama.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.nip || "").toLowerCase().includes(q)
    );
  });

  const openCreateModal = () => {
    setEditingUser(null);
    setNama("");
    setNip("");
    setEmail("");
    setPassword("");
    setRole("guru");
    setAktif(true);
    setNotice(null);
    setModalOpen(true);
  };

  const openEditModal = (u: UserProfile) => {
    setEditingUser(u);
    setNama(u.nama);
    setNip(u.nip || "");
    setEmail(u.email);
    setPassword("");
    setRole(u.role);
    setAktif(u.aktif !== false);
    setNotice(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);

    if (!nama.trim()) {
      setNotice({ type: "error", text: "Nama lengkap wajib diisi." });
      return;
    }

    setSubmitting(true);

    try {
      if (editingUser) {
        const isSelf = editingUser.uid === currentAdmin?.uid;
        await updateDoc(doc(db, "users", editingUser.uid), {
          nama: nama.trim(),
          nip: nip.trim(),
          role: isSelf ? "admin" : role,
          aktif: isSelf ? true : aktif,
        });
        setNotice({
          type: "success",
          text: `Data ${nama.trim()} berhasil diperbarui.`,
        });
      } else {
        if (!email.trim() || password.length < 6) {
          setNotice({
            type: "error",
            text: "Email wajib diisi dan kata sandi minimal 6 karakter.",
          });
          setSubmitting(false);
          return;
        }

        const secondaryAuth = getSecondaryAuth();
        const credential = await createUserWithEmailAndPassword(
          secondaryAuth,
          email.trim(),
          password,
        );
        const newUid = credential.user.uid;

        await signOut(secondaryAuth);

        await setDoc(doc(db, "users", newUid), {
          uid: newUid,
          nama: nama.trim(),
          nip: nip.trim(),
          email: email.trim().toLowerCase(),
          role,
          waliKelasId: null,
          aktif,
          ...(role === "guru" ? { teacherType: "guru_kelas" } : {}),
          teachingAssignments: [],
          assignedClassIds: [],
          assignedSubjectIds: [],
        });

        setNotice({
          type: "success",
          text: `Akun ${nama.trim()} (${email.trim()}) berhasil dibuat dan siap digunakan login.`,
        });
      }

      setModalOpen(false);
      await fetchData();
    } catch (err: unknown) {
      if (err instanceof FirebaseError) {
        if (err.code === "auth/email-already-in-use") {
          setNotice({
            type: "error",
            text: "Email tersebut sudah terdaftar di Firebase Authentication.",
          });
        } else if (err.code === "auth/invalid-email") {
          setNotice({
            type: "error",
            text: "Format email tidak valid.",
          });
        } else if (err.code === "auth/weak-password") {
          setNotice({
            type: "error",
            text: "Kata sandi terlalu lemah (minimal 6 karakter).",
          });
        } else {
          setNotice({ type: "error", text: `Gagal: ${err.message}` });
        }
      } else {
        setNotice({
          type: "error",
          text: "Terjadi kesalahan saat menyimpan data guru.",
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (u: UserProfile) => {
    if (u.uid === currentAdmin?.uid) return;
    try {
      await updateDoc(doc(db, "users", u.uid), {
        aktif: u.aktif === false ? true : false,
      });
      setNotice({
        type: "success",
        text: `Akun ${u.nama} berhasil ${
          u.aktif === false ? "diaktifkan" : "dinonaktifkan"
        }.`,
      });
      await fetchData();
    } catch (err) {
      console.error(err);
      setNotice({ type: "error", text: "Gagal mengubah status akun." });
    }
  };

  const handleResetPassword = async (targetEmail: string) => {
    try {
      await sendPasswordResetEmail(auth, targetEmail);
      setNotice({
        type: "success",
        text: `Tautan reset kata sandi telah dikirim ke ${targetEmail} (berfungsi untuk alamat email aktif).`,
      });
    } catch (err) {
      console.error(err);
      setNotice({
        type: "error",
        text: "Gagal mengirim email reset password. Untuk email uji coba non-aktif, ubah password langsung dari Firebase Console.",
      });
    }
  };

  return (
    <ProtectedRoute allowedRoles={["admin"]}>
      <DashboardLayout title="Data Guru & Akun Login">
        {notice && !modalOpen && (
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
        <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Cari nama, NIP, atau email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <button
            onClick={openCreateModal}
            className="bg-blue-700 hover:bg-blue-800 text-white font-semibold px-4 py-2 rounded-xl text-sm flex items-center justify-center gap-2 transition cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Guru / Akun</span>
          </button>
        </div>

        {/* Tabel */}
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          {loading ? (
            <div className="p-12 flex items-center justify-center gap-2 text-slate-500 text-sm">
              <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
              <span>Memuat data guru...</span>
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">
              Belum ada data pengguna yang cocok.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 text-xs uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Nama & NIP</th>
                    <th className="px-4 py-3 font-semibold">Email Login</th>
                    <th className="px-4 py-3 font-semibold">Role</th>
                    <th className="px-4 py-3 font-semibold">Status Mengajar</th>
                    <th className="px-4 py-3 font-semibold">Wali Kelas</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredUsers.map((u) => {
                    const isSelf = u.uid === currentAdmin?.uid;
                    const waliClasses = getWaliKelasClasses(u.uid, classes);
                    const teachingInfo = getTeacherSummaryLabel(
                      u,
                      classes,
                      subjects,
                    );

                    return (
                      <tr key={u.uid} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-800">
                            {u.nama}
                            {isSelf && (
                              <span className="ml-2 text-[10px] font-medium bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded">
                                Anda
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-slate-500">
                            NIP: {u.nip || "-"}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{u.email}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                              u.role === "admin"
                                ? "bg-indigo-100 text-indigo-700"
                                : "bg-emerald-100 text-emerald-700"
                            }`}
                          >
                            {u.role === "admin" && (
                              <Shield className="w-3 h-3" />
                            )}
                            {u.role === "admin" ? "Admin" : "Guru"}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {u.role === "admin" ? (
                            <span className="text-xs text-slate-400">
                              Operator / Cetak Semua Kelas
                            </span>
                          ) : (
                            <div>
                              <span
                                className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                  teachingInfo.isConfigured
                                    ? "bg-blue-50 text-blue-700"
                                    : "bg-amber-50 text-amber-700"
                                }`}
                              >
                                {teachingInfo.typeLabel}
                              </span>
                              <p className="mt-0.5 text-xs text-slate-500">
                                {teachingInfo.detailLabel}
                              </p>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {waliClasses.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {waliClasses.map((cls) => (
                                <span
                                  key={cls.id}
                                  className="bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded-md text-xs font-medium"
                                >
                                  {formatClassLabel(cls.namaKelas)}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${
                              u.aktif === false
                                ? "bg-red-100 text-red-700"
                                : "bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            {u.aktif === false ? "Nonaktif" : "Aktif"}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            {u.role === "guru" && (
                              <button
                                type="button"
                                onClick={() => setAssignTeacher(u)}
                                title="Atur Status & Penugasan Mengajar"
                                className="p-2 text-indigo-600 hover:bg-indigo-50 rounded-lg transition cursor-pointer"
                              >
                                <Settings2 className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditModal(u)}
                              title="Edit Profil"
                              className="p-2 text-slate-600 hover:bg-blue-50 hover:text-blue-700 rounded-lg transition cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleResetPassword(u.email)}
                              title="Kirim Email Reset Password"
                              className="p-2 text-slate-600 hover:bg-amber-50 hover:text-amber-700 rounded-lg transition cursor-pointer"
                            >
                              <KeyRound className="w-4 h-4" />
                            </button>
                            {!isSelf && (
                              <button
                                type="button"
                                onClick={() => handleToggleActive(u)}
                                title={
                                  u.aktif === false
                                    ? "Aktifkan Akun"
                                    : "Nonaktifkan Akun"
                                }
                                className={`p-2 rounded-lg transition cursor-pointer ${
                                  u.aktif === false
                                    ? "text-emerald-600 hover:bg-emerald-50"
                                    : "text-red-600 hover:bg-red-50"
                                }`}
                              >
                                {u.aktif === false ? (
                                  <UserCheck className="w-4 h-4" />
                                ) : (
                                  <UserX className="w-4 h-4" />
                                )}
                              </button>
                            )}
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

        <p className="text-xs text-slate-400 mt-3">
          Catatan: Demi keamanan Firebase Client SDK, penghapusan permanen akun
          Authentication dilakukan dari Firebase Console. Di aplikasi ini, Anda
          cukup menonaktifkan akun guru yang sudah pindah/pensiun agar tidak
          bisa login lagi namun riwayat nilai tetap utuh.
        </p>

        {/* Modal Tambah / Edit Profil */}
        {modalOpen && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 className="font-bold text-slate-800">
                  {editingUser
                    ? "Edit Profil Pengguna"
                    : "Tambah Guru / Akun Baru"}
                </h3>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="p-6 space-y-4">
                {notice && (
                  <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{notice.text}</span>
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Nama Lengkap <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: Siti Aminah, S.Pd."
                    value={nama}
                    onChange={(e) => setNama(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    NIP (Opsional)
                  </label>
                  <input
                    type="text"
                    placeholder="Isi - jika non-PNS"
                    value={nip}
                    onChange={(e) => setNip(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Email Login <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="email"
                    placeholder="nama@bates3.sch.id"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={!!editingUser}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-500"
                    required
                  />
                </div>

                {!editingUser && (
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Kata Sandi Awal <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="password"
                      placeholder="Minimal 6 karakter"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      required
                      minLength={6}
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Role
                    </label>
                    <select
                      value={role}
                      disabled={editingUser?.uid === currentAdmin?.uid}
                      onChange={(e) => setRole(e.target.value as UserRole)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white text-slate-900 disabled:bg-slate-100 disabled:text-slate-500"
                    >
                      <option value="guru">Guru</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Status Akun
                    </label>
                    <select
                      value={aktif ? "aktif" : "nonaktif"}
                      disabled={editingUser?.uid === currentAdmin?.uid}
                      onChange={(e) => setAktif(e.target.value === "aktif")}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white text-slate-900 disabled:bg-slate-100 disabled:text-slate-500"
                    >
                      <option value="aktif">Aktif</option>
                      <option value="nonaktif">Nonaktif</option>
                    </select>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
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
                    <span>
                      {editingUser ? "Simpan Perubahan" : "Buat Akun"}
                    </span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal Atur Status & Penugasan Mengajar */}
        {assignTeacher && (
          <TeachingAssignmentModal
            isOpen={Boolean(assignTeacher)}
            onClose={() => setAssignTeacher(null)}
            teacher={assignTeacher}
            classes={classes}
            subjects={subjects}
            onSaved={async (msg) => {
              setNotice({ type: "success", text: msg });
              await fetchData();
            }}
          />
        )}
      </DashboardLayout>
    </ProtectedRoute>
  );
}
