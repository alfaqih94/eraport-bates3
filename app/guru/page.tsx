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
import { ClassData, UserProfile, UserRole } from "@/types";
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
  Eye,
  EyeOff,
  RefreshCw,
  Copy,
  Check,
} from "lucide-react";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function generateTempPassword(length = 10): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = new Uint32Array(length);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

export default function GuruPage() {
  const { profile: currentAdmin } = useAuth();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [classes, setClasses] = useState<ClassData[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  // State Modal Tambah / Edit (termasuk edit Email & Password langsung)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [nama, setNama] = useState("");
  const [nip, setNip] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<UserRole>("guru");
  const [aktif, setAktif] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // State loading kirim email reset per baris
  const [sendingResetUid, setSendingResetUid] = useState<string | null>(null);

  // Notifikasi halaman utama (opsional menyertakan kredensial baru untuk disalin)
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
    savedEmail?: string;
    savedPassword?: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const fetchData = async () => {
    try {
      const [usersSnap, classesSnap] = await Promise.all([
        getDocs(collection(db, "users")),
        getDocs(collection(db, "classes")),
      ]);

      const userList: UserProfile[] = usersSnap.docs.map((d) => ({
        ...(d.data() as Omit<UserProfile, "uid">),
        uid: d.id,
      }));
      userList.sort((a, b) => a.nama.localeCompare(b.nama));

      const classList: ClassData[] = classesSnap.docs.map((d) => ({
        ...(d.data() as Omit<ClassData, "id">),
        id: d.id,
      }));

      setUsers(userList);
      setClasses(classList);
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

  const classMap = new Map(classes.map((c) => [c.id, c.namaKelas]));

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
    setConfirmPassword("");
    setShowPassword(false);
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
    setConfirmPassword("");
    setShowPassword(false);
    setRole(u.role);
    setAktif(u.aktif !== false);
    setModalError(null);
    setModalOpen(true);
  };

  const handleGeneratePassword = () => {
    const generated = generateTempPassword(10);
    setPassword(generated);
    setConfirmPassword(generated);
    setShowPassword(true);
    setModalError(null);
  };

  const handleCopyPassword = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setNotice((prev) =>
        prev
          ? {
              ...prev,
              text: `${prev.text} (Salin otomatis gagal, silakan blok dan salin manual.)`,
            }
          : null,
      );
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setNotice(null);
    setCopied(false);

    const cleanNama = nama.trim();
    const cleanNip = nip.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanNama) {
      setModalError("Nama lengkap wajib diisi.");
      return;
    }

    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      setModalError("Format alamat email tidak valid.");
      return;
    }

    setSubmitting(true);

    try {
      if (editingUser) {
        const isSelf = editingUser.uid === currentAdmin?.uid;
        const emailChanged =
          cleanEmail !== editingUser.email.trim().toLowerCase();
        const hasNewPassword = password.length > 0;

        if (hasNewPassword) {
          if (password.length < 6) {
            setModalError("Kata sandi baru minimal 6 karakter.");
            setSubmitting(false);
            return;
          }
          if (password !== confirmPassword) {
            setModalError("Konfirmasi kata sandi baru tidak cocok.");
            setSubmitting(false);
            return;
          }
        }

        if (emailChanged || hasNewPassword) {
          // Gunakan API Server Firebase Admin SDK agar email & password di Auth + Firestore sinkron
          const idToken = await auth.currentUser?.getIdToken();
          if (!idToken) {
            setModalError("Sesi login tidak ditemukan. Silakan login ulang.");
            setSubmitting(false);
            return;
          }

          const res = await fetch("/api/admin/update-user", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              targetUid: editingUser.uid,
              nama: cleanNama,
              nip: cleanNip,
              role: isSelf ? "admin" : role,
              aktif: isSelf ? true : aktif,
              newEmail: emailChanged ? cleanEmail : undefined,
              newPassword: hasNewPassword ? password : undefined,
            }),
          });

          const data = (await res.json()) as {
            error?: string;
            message?: string;
          };

          if (!res.ok) {
            setModalError(data.error || "Gagal memperbarui akun pengguna.");
            setSubmitting(false);
            return;
          }

          setNotice({
            type: "success",
            text: data.message || `Data ${cleanNama} berhasil diperbarui.`,
            savedEmail: hasNewPassword || emailChanged ? cleanEmail : undefined,
            savedPassword: hasNewPassword ? password : undefined,
          });
        } else {
          // Hanya perubahan profil non-kredensial (Nama, NIP, Role, Status)
          await updateDoc(doc(db, "users", editingUser.uid), {
            nama: cleanNama,
            nip: cleanNip,
            role: isSelf ? "admin" : role,
            aktif: isSelf ? true : aktif,
          });

          setNotice({
            type: "success",
            text: `Data ${cleanNama} berhasil diperbarui.`,
          });
        }
      } else {
        if (password.length < 6) {
          setModalError("Kata sandi awal minimal 6 karakter.");
          setSubmitting(false);
          return;
        }

        const secondaryAuth = getSecondaryAuth();
        const credential = await createUserWithEmailAndPassword(
          secondaryAuth,
          cleanEmail,
          password,
        );
        const newUid = credential.user.uid;

        await signOut(secondaryAuth);

        await setDoc(doc(db, "users", newUid), {
          uid: newUid,
          nama: cleanNama,
          nip: cleanNip,
          email: cleanEmail,
          role,
          waliKelasId: null,
          aktif,
        });

        setNotice({
          type: "success",
          text: `Akun ${cleanNama} berhasil dibuat dan siap digunakan login.`,
          savedEmail: cleanEmail,
          savedPassword: password,
        });
      }

      setModalOpen(false);
      await fetchData();
    } catch (err: unknown) {
      if (err instanceof FirebaseError) {
        if (err.code === "auth/email-already-in-use") {
          setModalError(
            "Email tersebut sudah terdaftar di Firebase Authentication.",
          );
        } else if (err.code === "auth/invalid-email") {
          setModalError("Format email tidak valid.");
        } else if (err.code === "auth/weak-password") {
          setModalError("Kata sandi terlalu lemah (minimal 6 karakter).");
        } else {
          setModalError(`Gagal: ${err.message}`);
        }
      } else {
        setModalError(
          "Terjadi kesalahan saat menyimpan data guru. Pastikan server berjalan dan kredensial Firebase Admin di .env.local sudah benar.",
        );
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

  const handleSendResetEmail = async (u: UserProfile) => {
    const confirmed = window.confirm(
      `Kirim tautan reset kata sandi ke email ${u.email}?`,
    );
    if (!confirmed) return;

    setSendingResetUid(u.uid);
    setNotice(null);
    setCopied(false);

    try {
      await sendPasswordResetEmail(auth, u.email);
      setNotice({
        type: "success",
        text: `Tautan reset kata sandi telah dikirim ke ${u.email}. Minta pengguna memeriksa kotak masuk atau folder Spam.`,
      });
    } catch (err) {
      console.error(err);
      setNotice({
        type: "error",
        text: "Gagal mengirim email reset password. Untuk email uji coba atau non-aktif, ubah kata sandi langsung melalui tombol Edit Profil.",
      });
    } finally {
      setSendingResetUid(null);
    }
  };

  const isEditingSelf = editingUser?.uid === currentAdmin?.uid;

  return (
    <ProtectedRoute allowedRoles={["admin"]}>
      <DashboardLayout title="Data Guru & Akun Login">
        {notice && (
          <div
            className={`mb-5 rounded-xl p-4 border text-sm space-y-2.5 ${
              notice.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-red-50 border-red-200 text-red-700"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                {notice.type === "success" ? (
                  <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-600" />
                ) : (
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-600" />
                )}
                <span>{notice.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                aria-label="Tutup notifikasi"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {notice.savedPassword && (
              <div className="bg-white border border-emerald-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs space-y-0.5">
                  <p className="text-slate-500">
                    Kredensial login (catat untuk diberikan ke guru):
                  </p>
                  {notice.savedEmail && (
                    <p className="text-slate-700">
                      Email:{" "}
                      <span className="font-semibold text-slate-900 select-all">
                        {notice.savedEmail}
                      </span>
                    </p>
                  )}
                  <p className="text-slate-700">
                    Password:{" "}
                    <span className="font-mono font-bold text-slate-900 select-all">
                      {notice.savedPassword}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyPassword(notice.savedPassword!)}
                  className="shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Disalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Salin Password</span>
                    </>
                  )}
                </button>
              </div>
            )}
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
              className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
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
                    <th className="px-4 py-3 font-semibold">Wali Kelas</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredUsers.map((u) => {
                    const isSelf = u.uid === currentAdmin?.uid;
                    const waliClassName = u.waliKelasId
                      ? classMap.get(u.waliKelasId)
                      : null;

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
                        <td className="px-4 py-3 text-slate-700">{u.email}</td>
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
                        <td className="px-4 py-3 text-slate-600">
                          {waliClassName ? (
                            <span className="bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded-md text-xs font-medium">
                              Kelas {waliClassName}
                            </span>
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
                            <button
                              onClick={() => openEditModal(u)}
                              title="Edit Profil, Email & Password"
                              className="p-2 text-slate-600 hover:bg-blue-50 hover:text-blue-700 rounded-lg transition cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleSendResetEmail(u)}
                              disabled={sendingResetUid === u.uid}
                              title="Kirim Link Reset Password ke Email"
                              className="p-2 text-slate-600 hover:bg-amber-50 hover:text-amber-700 rounded-lg transition cursor-pointer disabled:opacity-50"
                            >
                              {sendingResetUid === u.uid ? (
                                <Loader2 className="w-4 h-4 animate-spin text-amber-600" />
                              ) : (
                                <KeyRound className="w-4 h-4" />
                              )}
                            </button>
                            {!isSelf && (
                              <button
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

        <p className="text-xs text-slate-500 mt-3">
          Catatan: Klik ikon <strong>pensil</strong> untuk mengubah nama, NIP,{" "}
          <strong>email</strong>, dan <strong>kata sandi</strong> secara
          langsung. Klik ikon <strong>kunci</strong> untuk mengirim tautan reset
          kata sandi ke alamat email aktif guru.
        </p>

        {/* Modal Tambah / Edit Guru */}
        {modalOpen && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-xl w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
                <h3 className="font-bold text-slate-800">
                  {editingUser
                    ? "Edit Profil & Akun Login"
                    : "Tambah Guru / Akun Baru"}
                </h3>
                <button
                  onClick={() => setModalOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form
                onSubmit={handleSubmit}
                className="p-6 space-y-4 overflow-y-auto"
              >
                {modalError && (
                  <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{modalError}</span>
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
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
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
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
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
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    required
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-sm font-medium text-slate-700">
                      {editingUser ? (
                        "Kata Sandi Baru (Opsional)"
                      ) : (
                        <>
                          Kata Sandi Awal{" "}
                          <span className="text-red-500">*</span>
                        </>
                      )}
                    </label>
                    <button
                      type="button"
                      onClick={handleGeneratePassword}
                      className="text-xs font-medium text-blue-700 hover:text-blue-800 flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Buat Acak</span>
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      placeholder={
                        editingUser
                          ? "Kosongkan jika tidak diubah"
                          : "Minimal 6 karakter"
                      }
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (!e.target.value) setConfirmPassword("");
                      }}
                      autoComplete="new-password"
                      className="w-full pl-3.5 pr-10 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      required={!editingUser}
                      minLength={
                        !editingUser || password.length > 0 ? 6 : undefined
                      }
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((p) => !p)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      aria-label="Tampilkan kata sandi"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  {editingUser && (
                    <p className="text-[11px] text-slate-500 mt-1">
                      Minimal 6 karakter jika ingin mengganti kata sandi.
                    </p>
                  )}
                </div>

                {editingUser && password.length > 0 && (
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Ulangi Kata Sandi Baru{" "}
                      <span className="text-red-500">*</span>
                    </label>
                    <input
                      type={showPassword ? "text" : "password"}
                      placeholder="Ketik ulang kata sandi baru"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      autoComplete="new-password"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      required
                      minLength={6}
                    />
                  </div>
                )}

                {isEditingSelf &&
                  (email.trim().toLowerCase() !==
                    editingUser.email.trim().toLowerCase() ||
                    password.length > 0) && (
                    <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-xl p-3 text-xs">
                      Anda sedang mengubah email atau kata sandi akun Anda
                      sendiri. Gunakan kredensial baru saat login berikutnya.
                    </div>
                  )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Role
                    </label>
                    <select
                      value={role}
                      disabled={isEditingSelf}
                      onChange={(e) => setRole(e.target.value as UserRole)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-500"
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
                      disabled={isEditingSelf}
                      onChange={(e) => setAktif(e.target.value === "aktif")}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-500"
                    >
                      <option value="aktif">Aktif</option>
                      <option value="nonaktif">Nonaktif</option>
                    </select>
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
                    <span>
                      {editingUser ? "Simpan Perubahan" : "Buat Akun"}
                    </span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </DashboardLayout>
    </ProtectedRoute>
  );
}
