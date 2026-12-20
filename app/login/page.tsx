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
      <div className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden bg-gradient-to-br from-slate-100 via-blue-50/80 to-indigo-100/70">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full bg-blue-300/35 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -bottom-24 h-80 w-80 rounded-full bg-indigo-300/30 blur-3xl"
        />
        <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-white/80 bg-white/60 shadow-[0_20px_50px_-15px_rgba(15,23,42,0.12)] backdrop-blur-2xl">
          <Loader2 className="h-7 w-7 animate-spin text-blue-800" />
        </div>
      </div>
    );
  }

  return (
    <main className="relative flex min-h-[100dvh] flex-col justify-between overflow-x-hidden bg-gradient-to-br from-slate-100 via-blue-50/75 to-indigo-100/65 text-slate-900">
      {/* Latar Ambient & Tekstur Halus untuk Efek Refraksi Kaca */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="absolute inset-0 bg-[radial-gradient(#94a3b8_0.8px,transparent_0.8px)] [background-size:28px_28px] opacity-[0.22]" />
        <div className="absolute -top-32 left-[8%] h-96 w-96 rounded-full bg-sky-300/35 blur-3xl" />
        <div className="absolute top-[18%] -right-28 h-[26rem] w-[26rem] rounded-full bg-indigo-300/30 blur-3xl" />
        <div className="absolute -bottom-32 left-1/3 h-80 w-80 rounded-full bg-amber-200/25 blur-3xl" />
      </div>

      {/* Area Utama Kartu Login */}
      <div className="relative z-10 flex w-full flex-1 items-center justify-center px-4 py-2 sm:px-6 sm:py-3">
        <div className="relative w-full max-w-[420px] rounded-[26px] border border-white/85 bg-white/55 p-5 shadow-[0_28px_70px_-18px_rgba(15,23,42,0.16),0_8px_24px_-12px_rgba(30,58,138,0.08),inset_0_1px_0_0_rgba(255,255,255,0.95)] backdrop-blur-2xl sm:px-7 sm:py-5">
          {/* Kilau Halus pada Sisi Atas Kaca */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white to-transparent"
          />

          {/* Identitas Aplikasi */}
          <div className="text-center">
            <div className="mx-auto mb-2.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-900 via-blue-900 to-blue-700 text-white shadow-[0_14px_30px_-8px_rgba(30,58,138,0.45),inset_0_1px_0_rgba(255,255,255,0.3)] ring-4 ring-white/75">
              <School className="h-6 w-6" />
            </div>

            <h1 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
              e-Raport UPTD SDN BATES 3
            </h1>
            <p className="mt-0.5 text-xs font-medium tracking-wide text-slate-500">
              Sistem e-Raport Kurikulum Merdeka
            </p>
          </div>

          {/* Pemisah Halus */}
          <div className="my-3.5 h-px w-full bg-gradient-to-r from-transparent via-slate-300/75 to-transparent" />

          {/* Pengantar Form */}
          <div className="mb-3">
            <h2 className="text-sm font-semibold tracking-tight text-slate-800">
              Masuk ke Akun Anda
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
              Gunakan email dan kata sandi dari Operator / Admin Sekolah.
            </p>
          </div>

          {/* Pesan Error */}
          {errorMsg && (
            <div
              role="alert"
              aria-live="polite"
              className="mb-3 flex items-start gap-2 rounded-2xl border border-red-300/60 bg-red-50/75 p-2.5 text-xs leading-relaxed text-red-700 shadow-sm backdrop-blur-md"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Form Login */}
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label
                htmlFor="email"
                className="mb-1 block text-xs font-semibold tracking-wide text-slate-700"
              >
                Alamat Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="nama@bates3.sch.id"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={submitting}
                  className="w-full rounded-2xl border border-white/90 bg-white/65 py-2.5 pr-4 pl-10 text-sm text-slate-900 shadow-[inset_0_1px_2px_rgba(15,23,42,0.04)] ring-1 ring-slate-200/80 placeholder:text-slate-400 transition hover:bg-white/80 focus:border-blue-500/40 focus:bg-white/95 focus:ring-2 focus:ring-blue-600/30 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100/70"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-1 block text-xs font-semibold tracking-wide text-slate-700"
              >
                Kata Sandi
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Masukkan kata sandi"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={submitting}
                  className="w-full rounded-2xl border border-white/90 bg-white/65 py-2.5 pr-11 pl-10 text-sm text-slate-900 shadow-[inset_0_1px_2px_rgba(15,23,42,0.04)] ring-1 ring-slate-200/80 placeholder:text-slate-400 transition hover:bg-white/80 focus:border-blue-500/40 focus:bg-white/95 focus:ring-2 focus:ring-blue-600/30 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100/70"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer rounded-lg p-1 text-slate-400 transition hover:bg-slate-200/50 hover:text-slate-700"
                  aria-label={
                    showPassword
                      ? "Sembunyikan kata sandi"
                      : "Tampilkan kata sandi"
                  }
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div className="pt-1">
              <button
                type="submit"
                disabled={submitting}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-slate-900 via-blue-900 to-blue-800 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_14px_28px_-10px_rgba(15,23,42,0.5),inset_0_1px_0_rgba(255,255,255,0.2)] transition hover:from-slate-800 hover:via-blue-800 hover:to-blue-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-65"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Memverifikasi Akun</span>
                  </>
                ) : (
                  <>
                    <LogIn className="h-4 w-4" />
                    <span>Masuk</span>
                  </>
                )}
              </button>
            </div>
          </form>

          <p className="mt-3.5 text-center text-[11px] leading-snug text-slate-500 italic">
            Lupa kata sandi atau belum memiliki akun? Hubungi Admin / Operator
            Sekolah.
          </p>
        </div>
      </div>

      {/* Footer */}
      <footer className="relative z-10 w-full shrink-0 px-4 pt-1 pb-[max(0.625rem,env(safe-area-inset-bottom))] text-center">
        <p className="text-xs tracking-wide text-slate-500">
          Dikembangkan oleh{" "}
          <span className="font-semibold text-slate-700">
            ABD. FAQIH, S.Pd.
          </span>
        </p>
      </footer>
    </main>
  );
}
