"use client";

import { useEffect, useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { signInWithEmailAndPassword, signOut } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { FirebaseError } from "firebase/app";
import { auth, db } from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import { UserProfile } from "@/types";
import {
  School,
  Mail,
  Lock,
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  LogIn,
} from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const { user, profile, loading } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  // Jika sudah login & memiliki profil valid, langsung arahkan ke dashboard
  useEffect(() => {
    if (!loading && user && profile) {
      if (profile.role === "admin") {
        router.replace("/admin");
      } else {
        router.replace("/guru");
      }
    }
  }, [loading, user, profile, router]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    if (!email.trim() || !password) {
      setErrorMsg("Email dan kata sandi wajib diisi.");
      return;
    }

    setSubmitting(true);

    try {
      const credential = await signInWithEmailAndPassword(
        auth,
        email.trim(),
        password,
      );

      // Ambil profil & role dari Firestore
      const userDocRef = doc(db, "users", credential.user.uid);
      const userDocSnap = await getDoc(userDocRef);

      if (!userDocSnap.exists()) {
        await signOut(auth);
        setErrorMsg(
          "Akun terdaftar di Authentication, tetapi data profil belum ada di koleksi Firestore 'users' dengan UID yang cocok. Hubungi Administrator.",
        );
        return;
      }

      const data = userDocSnap.data() as UserProfile;

      if (data.aktif === false) {
        await signOut(auth);
        setErrorMsg(
          "Akun Anda sedang dinonaktifkan. Hubungi Administrator sekolah.",
        );
        return;
      }

      if (data.role === "admin") {
        router.replace("/admin");
      } else if (data.role === "guru") {
        router.replace("/guru");
      } else {
        await signOut(auth);
        setErrorMsg(
          "Role pengguna tidak valid. Pastikan field 'role' bernilai 'admin' atau 'guru'.",
        );
      }
    } catch (err: unknown) {
      if (err instanceof FirebaseError) {
        switch (err.code) {
          case "auth/invalid-credential":
          case "auth/user-not-found":
          case "auth/wrong-password":
            setErrorMsg(
              "Email atau kata sandi salah. Silakan periksa kembali.",
            );
            break;
          case "auth/invalid-email":
            setErrorMsg("Format alamat email tidak valid.");
            break;
          case "auth/too-many-requests":
            setErrorMsg(
              "Terlalu banyak percobaan gagal. Silakan tunggu beberapa saat lalu coba lagi.",
            );
            break;
          default:
            setErrorMsg(`Gagal masuk: ${err.message}`);
        }
      } else {
        setErrorMsg("Terjadi kesalahan sistem saat mencoba masuk.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-gradient-to-br from-blue-50 via-slate-50 to-indigo-50 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-lg border border-slate-200 overflow-hidden">
        {/* Header Card */}
        <div className="bg-blue-700 px-6 py-8 text-center text-white">
          <div className="w-14 h-14 bg-white/15 rounded-2xl flex items-center justify-center mx-auto mb-4 backdrop-blur-sm">
            <School className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">
            e-Raport UPTD SDN BATES 3
          </h1>
          <p className="text-blue-100 text-sm mt-1">
            Sistem e-Raport Kurikulum Merdeka
          </p>
        </div>

        {/* Form Login */}
        <div className="p-6 sm:p-8">
          <h2 className="text-lg font-semibold text-slate-800 mb-1">
            Masuk ke Akun Anda
          </h2>
          <p className="text-sm font-italic text-slate-500 mb-6">
            Gunakan email dan kata sandi yang diberikan oleh Operator/Admin
            Sekolah.
          </p>

          {errorMsg && (
            <div className="mb-5 bg-red-50 border border-red-200 rounded-xl p-3.5 flex items-start gap-2.5 text-red-700 text-sm">
              <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="email"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Alamat Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="nama@bates3.sch.id"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={submitting}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 disabled:bg-slate-100 transition"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="password"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Kata Sandi
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Masukkan kata sandi"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={submitting}
                  className="w-full pl-10 pr-11 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 disabled:bg-slate-100 transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
                  aria-label="Tampilkan kata sandi"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full mt-2 bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white font-semibold py-2.5 px-4 rounded-xl text-sm flex items-center justify-center gap-2 transition shadow-sm cursor-pointer disabled:cursor-not-allowed"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Memverifikasi Akun</span>
                </>
              ) : (
                <>
                  <LogIn className="w-4 h-4" />
                  <span>Masuk</span>
                </>
              )}
            </button>
          </form>

          <p className="text-center font-italic text-xs text-slate-400 mt-6">
            Lupa kata sandi atau belum memiliki akun? Hubungi Admin / Operator
            Sekolah.
          </p>
        </div>
      </div>
    </main>
  );
}
