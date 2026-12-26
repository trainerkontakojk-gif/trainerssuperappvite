import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, LogOut } from "lucide-react";
import { Alert, AlertDescription } from "../components/ui/alert";
import { Button } from "../components/ui/button";
import { PageHeader } from "../components/ui/page-header";
import { ConfirmDialog } from "../components/ConfirmDialog";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import {
  authErrorMessage,
  newPasswordProblem,
  PASSWORD_HINT,
} from "../lib/auth-messages";
import { supabase } from "../lib/supabase";
import { useAuthStore } from "../store/authStore";
import { accountApi } from "../lib/accountApi";
import { signOutLocalSession } from "../lib/session-logout";
import { getErrorMessage } from "../lib/api";

export default function AccountPage() {
  const profile = useAuthStore((s) => s.profile);
  const setProfile = useAuthStore((s) => s.setProfile);

  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [savingName, setSavingName] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [nameMessage, setNameMessage] = useState<string | null>(null);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revokingSessions, setRevokingSessions] = useState(false);
  const [confirmRevokeOpen, setConfirmRevokeOpen] = useState(false);
  const [sessionActionError, setSessionActionError] = useState<string | null>(
    null,
  );

  useEffect(() => {
    async function loadUser() {
      setLoadingProfile(true);
      setError(null);
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        setError("Sesi Anda berakhir. Silakan masuk lagi.");
        setLoadingProfile(false);
        return;
      }
      setEmail(user.email || "");
      setFullName(profile?.full_name || "");
      setLoadingProfile(false);
    }
    loadUser();
  }, [profile]);

  async function handleSaveName(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSavingName(true);
    setNameMessage(null);
    setError(null);

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setError("Sesi Anda berakhir. Silakan masuk lagi.");
      setSavingName(false);
      return;
    }

    const { error: updateError } = await supabase
      .from("profiles")
      .update({ full_name: fullName.trim() || null })
      .eq("id", user.id);

    if (updateError) {
      setError("Nama belum dapat disimpan. Silakan coba lagi.");
    } else {
      setNameMessage("Nama berhasil diperbarui.");
      setProfile({ ...profile!, full_name: fullName.trim() });
    }
    setSavingName(false);
  }

  async function handleSavePassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSavingPassword(true);
    setPasswordMessage(null);
    setError(null);

    const problem = newPasswordProblem(newPassword);
    if (problem) {
      setError(problem);
      setSavingPassword(false);
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("Konfirmasi kata sandi tidak cocok.");
      setSavingPassword(false);
      return;
    }

    const { error: updateError } = await supabase.auth.updateUser({
      password: newPassword,
    });
    if (updateError) {
      setError(
        authErrorMessage(
          updateError,
          "Kata sandi belum dapat disimpan. Silakan coba lagi.",
        ),
      );
    } else {
      setPasswordMessage("Kata sandi berhasil diperbarui.");
      setNewPassword("");
      setConfirmPassword("");
    }
    setSavingPassword(false);
  }

  async function handleRevokeAllSessions() {
    setConfirmRevokeOpen(false);
    setRevokingSessions(true);
    setSessionActionError(null);

    try {
      await accountApi.revokeAllSessions();
      await signOutLocalSession({ markLoggedOut: true, redirectTo: "/" });
    } catch (error) {
      setSessionActionError(
        getErrorMessage(error, "Gagal keluar dari semua perangkat."),
      );
    } finally {
      setRevokingSessions(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <PageHeader
        title="Pengaturan akun"
        description="Kelola nama tampilan dan kata sandi akun Anda dari satu halaman."
      />

      {error && (
        <Alert variant="destructive" className="items-start">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Profil pengguna</CardTitle>
          <CardDescription>
            Email akun: {loadingProfile ? "Memuat…" : email || "-"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveName} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="account-full-name">Nama tampilan</Label>
              <Input
                id="account-full-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Masukkan nama"
                className="min-h-[44px]"
              />
            </div>
            <Button
              type="submit"
              disabled={savingName || loadingProfile}
              className="min-h-[44px]"
            >
              {savingName ? "Menyimpan…" : "Simpan nama"}
            </Button>
            {nameMessage && (
              <p className="text-label text-success" role="status">
                {nameMessage}
              </p>
            )}
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Ganti kata sandi</CardTitle>
          <CardDescription>
            {PASSWORD_HINT}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSavePassword} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="account-new-password">Kata sandi baru</Label>
              <Input
                id="account-new-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="••••••••"
                className="min-h-[44px]"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="account-confirm-password">
                Konfirmasi kata sandi
              </Label>
              <Input
                id="account-confirm-password"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                className="min-h-[44px]"
              />
            </div>
            <Button
              type="submit"
              disabled={savingPassword}
              className="min-h-[44px]"
            >
              {savingPassword ? "Menyimpan…" : "Perbarui kata sandi"}
            </Button>
            {passwordMessage && (
              <p className="text-label text-success" role="status">
                {passwordMessage}
              </p>
            )}
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Keamanan sesi</CardTitle>
          <CardDescription>
            Keluar dari browser ini sekarang. Perangkat lain akan diminta masuk
            lagi saat sesi mereka dipakai kembali.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            type="button"
            variant="destructive"
            onClick={() => setConfirmRevokeOpen(true)}
            disabled={revokingSessions}
            className="min-h-[44px]"
          >
            <LogOut aria-hidden="true" />
            {revokingSessions ? "Memproses…" : "Keluar dari semua perangkat"}
          </Button>
          {sessionActionError ? (
            <p className="mt-3 text-label text-destructive-text" role="alert">
              {sessionActionError}
            </p>
          ) : null}
        </CardContent>
      </Card>
      <ConfirmDialog
        open={confirmRevokeOpen}
        title="Keluar dari semua perangkat?"
        description="Anda akan diminta masuk kembali di browser ini. Perangkat lain diminta masuk lagi saat sesinya dipakai."
        confirmLabel="Ya, keluar"
        onConfirm={() => void handleRevokeAllSessions()}
        onCancel={() => setConfirmRevokeOpen(false)}
      />
    </div>
  );
}
