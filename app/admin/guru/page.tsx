"use client";

import { useEffect, useState, useMemo, useCallback, FormEvent } from "react";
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
import FloatingToast, { useToast } from "@/components/FloatingToast";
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
  AlertCircle,
  Search,
  KeyRound,
  UserCheck,
  UserX,
  Shield,
  Settings2,
  Users,
} from "lucide-react";

const inputCls =
  "w-full rounded-xl border border-slate-200/90 bg-white/85 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-[inset_0_1px_2px_rgba(15,23,42,0.03)] transition focus:border-blue-500/50 focus:bg-white focus:ring-2 focus:ring-blue-600/20 focus:outline-none disabled:bg-slate-100/80 disabled:text-slate-500";

const primaryBtnCls =
  "inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-slate-900 via-blue-900 to-blue-800 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_10px_22px_-10px_rgba(15,23,42,0.5),inset_0_1px_0_rgba(255,255,255,0.2)] transition hover:from-slate-800 hover:via-blue-800 hover:to-blue-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer";

export default function GuruPage() {
  const { profile: currentAdmin } = useAuth();
  const { toast, showToast, clearToast } = useToast();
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
  const [modalError, setModalError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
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
      showToast("error", "Gagal memuat data pengguna.");
    }
  }, [showToast]);

  useEffect(() => {
    async function init() {
      await fetchData();
      setLoading(false);
    }
    init();
  }, [fetchData]);

  const stats = useMemo(() => {
    const guruList = users.filter((u) => u.role === "guru");
    const aktifCount = users.filter((u) => u.aktif !== false).length;
    const nonaktifCount = users.length - aktifCount;
    const adminCount = users.length - guruList.length;
    return {
      guru: guruList.length,
      aktif: aktifCount,
      nonaktif: nonaktifCount,
      admin: adminCount,
    };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = search.toLowerCase();
    return users.filter(
      (u) =>
        u.nama.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.nip || "").toLowerCase().includes(q),
    );
  }, [users, search]);

  const openCreateModal = () => {
    setEditingUser(null);
    setNama("");
    setNip("");
    setEmail("");
    setPassword("");
    setRole("guru");
    setAktif(true);
    setModalError(null);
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
    setModalError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setModalError(null);

    if (!nama.trim()) {
      setModalError("Nama lengkap wajib diisi.");
      return;
    }

    if (!editingUser && (!email.trim() || password.length < 6)) {
      setModalError("Email wajib diisi dan kata sandi minimal 6 karakter.");
      return;
    }

    setSubmitting(true);
    showToast(
      "loading",
      editingUser
        ? `Memperbarui data ${nama.trim()}...`
        : `Membuat akun ${nama.trim()}...`,
    );

    try {
      if (editingUser) {
        const isSelf = editingUser.uid === currentAdmin?.uid;
        await updateDoc(doc(db, "users", editingUser.uid), {
          nama: nama.trim(),
          nip: nip.trim(),
          role: isSelf ? "admin" : role,
          aktif: isSelf ? true : aktif,
        });
        setModalOpen(false);
        showToast("success", `Data ${nama.trim()} berhasil diperbarui.`);
      } else {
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

        setModalOpen(false);
        showToast(
          "success",
          `Akun ${nama.trim()} (${email.trim()}) berhasil dibuat.`,
        );
      }

      await fetchData();
    } catch (err: unknown) {
      let errMsg = "Terjadi kesalahan saat menyimpan data guru.";
      if (err instanceof FirebaseError) {
        if (err.code === "auth/email-already-in-use") {
          errMsg = "Email tersebut sudah terdaftar.";
        } else if (err.code === "auth/invalid-email") {
          errMsg = "Format email tidak valid.";
        } else if (err.code === "auth/weak-password") {
          errMsg = "Kata sandi minimal 6 karakter.";
        } else {
          errMsg = `Gagal: ${err.message}`;
        }
      }
      setModalError(errMsg);
      showToast("error", errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (u: UserProfile) => {
    if (u.uid === currentAdmin?.uid) return;
    const willActivate = u.aktif === false;
    showToast(
      "loading",
      `${willActivate ? "Mengaktifkan" : "Menonaktifkan"} akun ${u.nama}...`,
    );
    try {
      await updateDoc(doc(db, "users", u.uid), {
        aktif: willActivate,
      });
      showToast(
        "success",
        `Akun ${u.nama} berhasil ${
          willActivate ? "diaktifkan" : "dinonaktifkan"
        }.`,
      );
      await fetchData();
    } catch (err) {
      console.error(err);
      showToast("error", "Gagal mengubah status akun.");
    }
  };

  const handleResetPassword = async (targetEmail: string) => {
    showToast("loading", `Mengirim tautan reset ke ${targetEmail}...`);
    try {
      await sendPasswordResetEmail(auth, targetEmail);
      showToast(
        "success",
        `Tautan reset kata sandi dikirim ke ${targetEmail}.`,
      );
    } catch (err) {
      console.error(err);
      showToast("error", "Gagal mengirim email reset password.");
    }
  };

  return (
    <ProtectedRoute allowedRoles={["admin"]}>
      <DashboardLayout title="Data Guru & Akun Login">
        {/* Toolbar & Stat Chips */}
        <section className="glass-card mb-5 space-y-3 rounded-[24px] p-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="relative max-w-sm flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Cari nama, NIP, atau email..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className={`${inputCls} pl-10`}
              />
            </div>

            <button
              type="button"
              onClick={openCreateModal}
              className={`${primaryBtnCls} shrink-0`}
            >
              <Plus className="h-4 w-4" />
              <span>Tambah Akun</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/85 bg-white/75 px-3 py-1 text-[11px] font-bold text-slate-800 shadow-sm">
              <Users className="h-3.5 w-3.5 text-blue-700" />
              {stats.guru} Guru
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200/70 bg-indigo-50/80 px-3 py-1 text-[11px] font-bold text-indigo-700">
              <Shield className="h-3 w-3" />
              {stats.admin} Admin
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/70 bg-emerald-50/80 px-3 py-1 text-[11px] font-bold text-emerald-700">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              {stats.aktif} Aktif
            </span>
            {stats.nonaktif > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-red-200/70 bg-red-50/80 px-3 py-1 text-[11px] font-bold text-red-700">
                <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
                {stats.nonaktif} Nonaktif
              </span>
            )}
          </div>
        </section>

        {/* Tabel Guru */}
        <section className="glass-card overflow-hidden rounded-[24px]">
          {loading ? (
            <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin text-blue-700" />
              <span>Memuat data guru...</span>
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="flex flex-col items-center gap-2 p-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/80 text-slate-400 ring-1 ring-slate-200/80">
                <Users className="h-6 w-6" />
              </div>
              <p className="text-sm font-semibold text-slate-700">
                Tidak ada data yang cocok
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200/60 bg-white/45 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                  <tr>
                    <th className="px-5 py-3.5">Nama & NIP</th>
                    <th className="px-4 py-3.5">Email</th>
                    <th className="px-4 py-3.5">Role</th>
                    <th className="px-4 py-3.5">Penugasan</th>
                    <th className="px-4 py-3.5">Wali</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-5 py-3.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/50">
                  {filteredUsers.map((u) => {
                    const isSelf = u.uid === currentAdmin?.uid;
                    const waliClasses = getWaliKelasClasses(u.uid, classes);
                    const teachingInfo = getTeacherSummaryLabel(
                      u,
                      classes,
                      subjects,
                    );
                    const initial = (u.nama || "U").charAt(0).toUpperCase();

                    return (
                      <tr key={u.uid} className="transition hover:bg-white/65">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <div
                              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold ring-1 ring-white ${
                                u.role === "admin"
                                  ? "bg-gradient-to-br from-slate-900 to-blue-800 text-white"
                                  : "bg-gradient-to-br from-blue-100 to-indigo-100 text-blue-800"
                              }`}
                            >
                              {initial}
                            </div>
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-slate-900">
                                {u.nama}
                                {isSelf && (
                                  <span className="ml-1.5 rounded-md bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-800">
                                    Anda
                                  </span>
                                )}
                              </p>
                              <p className="font-mono text-[11px] text-slate-500">
                                {u.nip || "-"}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-600">
                          {u.email}
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                              u.role === "admin"
                                ? "border-indigo-200/80 bg-indigo-50 text-indigo-700"
                                : "border-emerald-200/80 bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            {u.role === "admin" && (
                              <Shield className="h-3 w-3" />
                            )}
                            {u.role === "admin" ? "Admin" : "Guru"}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          {u.role === "admin" ? (
                            <span className="text-xs font-medium text-slate-400">
                              Semua Kelas
                            </span>
                          ) : (
                            <div>
                              <span
                                className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                  teachingInfo.isConfigured
                                    ? "bg-blue-50 text-blue-700"
                                    : "bg-amber-50 text-amber-700"
                                }`}
                              >
                                {teachingInfo.typeLabel}
                              </span>
                              <p className="mt-0.5 text-[11px] text-slate-500">
                                {teachingInfo.detailLabel}
                              </p>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          {waliClasses.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {waliClasses.map((cls) => (
                                <span
                                  key={cls.id}
                                  className="rounded-lg border border-amber-200/80 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700"
                                >
                                  {formatClassLabel(cls.namaKelas)}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-slate-300">-</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              u.aktif === false
                                ? "bg-red-50 text-red-700"
                                : "bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                u.aktif === false
                                  ? "bg-red-500"
                                  : "bg-emerald-500"
                              }`}
                            />
                            {u.aktif === false ? "Nonaktif" : "Aktif"}
                          </span>
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center justify-end gap-1">
                            {u.role === "guru" && (
                              <button
                                type="button"
                                onClick={() => setAssignTeacher(u)}
                                title="Atur Penugasan Mengajar"
                                aria-label={`Atur penugasan ${u.nama}`}
                                className="cursor-pointer rounded-xl p-2 text-indigo-600 transition hover:bg-indigo-50"
                              >
                                <Settings2 className="h-4 w-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditModal(u)}
                              title="Edit Profil"
                              aria-label={`Edit ${u.nama}`}
                              className="cursor-pointer rounded-xl p-2 text-slate-500 transition hover:bg-blue-50 hover:text-blue-700"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleResetPassword(u.email)}
                              title="Kirim Reset Password"
                              aria-label={`Reset password ${u.nama}`}
                              className="cursor-pointer rounded-xl p-2 text-slate-500 transition hover:bg-amber-50 hover:text-amber-700"
                            >
                              <KeyRound className="h-4 w-4" />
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
                                aria-label={
                                  u.aktif === false
                                    ? `Aktifkan ${u.nama}`
                                    : `Nonaktifkan ${u.nama}`
                                }
                                className={`cursor-pointer rounded-xl p-2 transition ${
                                  u.aktif === false
                                    ? "text-emerald-600 hover:bg-emerald-50"
                                    : "text-red-500 hover:bg-red-50"
                                }`}
                              >
                                {u.aktif === false ? (
                                  <UserCheck className="h-4 w-4" />
                                ) : (
                                  <UserX className="h-4 w-4" />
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
        </section>

        {/* Modal Tambah / Edit Profil */}
        {modalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md overflow-hidden rounded-[26px] border border-white/90 bg-white/95 shadow-2xl backdrop-blur-2xl">
              <div className="flex items-center justify-between border-b border-slate-200/70 px-6 py-4">
                <h3 className="text-base font-bold text-slate-900">
                  {editingUser
                    ? "Edit Profil Pengguna"
                    : "Tambah Guru / Akun Baru"}
                </h3>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="cursor-pointer rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4 p-6">
                {modalError && (
                  <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50/90 p-3 text-xs font-medium text-red-700">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{modalError}</span>
                  </div>
                )}

                <div>
                  <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                    Nama Lengkap <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="Siti Aminah, S.Pd."
                    value={nama}
                    onChange={(e) => setNama(e.target.value)}
                    className={inputCls}
                    required
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                    NIP
                  </label>
                  <input
                    type="text"
                    placeholder="NIP 18 digit atau -"
                    value={nip}
                    onChange={(e) => setNip(e.target.value)}
                    className={`${inputCls} font-mono`}
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                    Email Login <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="email"
                    placeholder="nama@bates3.sch.id"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={!!editingUser}
                    className={inputCls}
                    required
                  />
                </div>

                {!editingUser && (
                  <div>
                    <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                      Kata Sandi Awal <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="password"
                      placeholder="Minimal 6 karakter"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className={inputCls}
                      required
                      minLength={6}
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                      Role
                    </label>
                    <select
                      value={role}
                      disabled={editingUser?.uid === currentAdmin?.uid}
                      onChange={(e) => setRole(e.target.value as UserRole)}
                      className={inputCls}
                    >
                      <option value="guru">Guru</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-700 uppercase">
                      Status Akun
                    </label>
                    <select
                      value={aktif ? "aktif" : "nonaktif"}
                      disabled={editingUser?.uid === currentAdmin?.uid}
                      onChange={(e) => setAktif(e.target.value === "aktif")}
                      className={inputCls}
                    >
                      <option value="aktif">Aktif</option>
                      <option value="nonaktif">Nonaktif</option>
                    </select>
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
                    {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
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
              showToast("success", msg);
              await fetchData();
            }}
          />
        )}

        <FloatingToast toast={toast} onClose={clearToast} />
      </DashboardLayout>
    </ProtectedRoute>
  );
}
