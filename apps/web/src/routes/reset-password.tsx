import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { CheckCircle, KeyRound, Loader2, X } from "lucide-react";
import { supabase } from "../lib/supabase";

export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [sessionReady, setSessionReady] = useState(false);
  const [sessionError, setSessionError] = useState(false);
  const sessionReadyRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (cancelled) return;
      if (session) {
        sessionReadyRef.current = true;
        setSessionReady(true);
        return;
      }

      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((event) => {
        if (event === "PASSWORD_RECOVERY" && !cancelled) {
          sessionReadyRef.current = true;
          setSessionReady(true);
        }
      });

      const timeout = setTimeout(() => {
        if (!cancelled && !sessionReadyRef.current) setSessionError(true);
      }, 5000);

      return () => {
        cancelled = true;
        subscription.unsubscribe();
        clearTimeout(timeout);
      };
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (password !== confirm) {
      setError("Password dan konfirmasi password tidak cocok.");
      return;
    }
    if (password.length < 8) {
      setError("Password minimal 8 karakter.");
      return;
    }
    if (!/[A-Z]/.test(password)) {
      setError("Password harus mengandung minimal 1 huruf besar (A-Z).");
      return;
    }
    if (!/[0-9]/.test(password)) {
      setError("Password harus mengandung minimal 1 angka (0-9).");
      return;
    }

    setLoading(true);
    setError(null);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) {
      setError(updateError.message);
      setLoading(false);
      return;
    }
    setSuccess(true);
    setTimeout(() => navigate({ to: "/dashboard" }), 2500);
  };

  return (
    <div className="min-h-dvh bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-h2 font-bold text-fg">
            Trainers SuperApp
          </h1>
          <p className="text-label text-fg2 mt-1">Workspace internal</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-6">
          {sessionError ? (
            <div className="py-8 text-center">
              <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-surface text-destructive-text">
                <X className="h-8 w-8" />
              </div>
              <h2 className="text-xl font-semibold text-fg">
                Tautan tidak valid
              </h2>
              <p className="mt-3 text-label text-fg2">
                Tautan pemulihan mungkin sudah kedaluwarsa atau tidak valid.
              </p>
              <button
                onClick={() => navigate({ to: "/" })}
                className="mt-6 inline-flex items-center justify-center rounded-[10px] bg-primary px-5 py-3 text-label font-semibold text-primary-foreground hover:opacity-90 transition"
              >
                Kembali ke Login
              </button>
            </div>
          ) : !sessionReady ? (
            <div className="py-12 text-center">
              <Loader2 className="mx-auto mb-5 h-10 w-10 animate-spin text-muted-foreground motion-reduce:animate-none" />
              <h2 className="text-xl font-semibold text-fg">
                Memvalidasi tautan reset
              </h2>
              <p className="mt-3 text-label text-fg2">
                Mohon tunggu sebentar, kami sedang memastikan sesi pemulihan
                Anda aktif.
              </p>
            </div>
          ) : success ? (
            <div className="py-8 text-center">
              <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-surface text-success">
                <CheckCircle className="h-8 w-8" />
              </div>
              <h2 className="text-xl font-semibold text-fg">
                Password berhasil diubah
              </h2>
              <p className="mt-3 text-label text-fg2">
                Anda akan diarahkan kembali ke dashboard dalam beberapa detik.
              </p>
            </div>
          ) : (
            <>
              <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-xl bg-surface text-foreground">
                <KeyRound className="h-6 w-6" />
              </div>
              <h2 className="text-xl font-semibold text-fg">
                Buat password baru
              </h2>
              <p className="mt-2 text-label text-fg2">
                Gunakan password yang kuat agar akses ke platform tetap aman.
              </p>
              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                <label className="block">
                  <span className="mb-2 block text-caption font-bold uppercase tracking-wider text-fg2">
                    Password baru
                  </span>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    className="w-full rounded-xl border border-border px-4 py-2.5 text-label outline-none focus:border-fg transition"
                    placeholder="••••••••"
                  />
                </label>
                <label className="block">
                  <span className="mb-2 block text-caption font-bold uppercase tracking-wider text-fg2">
                    Konfirmasi password
                  </span>
                  <input
                    type="password"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    required
                    className="w-full rounded-xl border border-border px-4 py-2.5 text-label outline-none focus:border-fg transition"
                    placeholder="••••••••"
                  />
                </label>
                {error && (
                  <p className="border-y border-border py-3 text-body font-medium text-destructive-text">
                    {error}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-[10px] bg-primary px-5 py-3 text-label font-semibold text-primary-foreground hover:opacity-90 transition disabled:opacity-60"
                >
                  {loading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    "Simpan Password Baru"
                  )}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
