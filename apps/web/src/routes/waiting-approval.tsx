import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Clock, LogOut } from "lucide-react";
import { supabase } from "../lib/supabase";
import { normalizeProfileStatus } from "../lib/profile";
import { signOutLocalSession } from "../lib/session-logout";
import { getHomePath } from "../lib/app-config";
import {
  shouldPollWaitingApproval,
  WAITING_APPROVAL_POLL_INTERVAL_MS,
} from "./waitingApprovalPolling";

type WaitingApprovalProfile = {
  status?: string | null;
  is_deleted?: boolean | null;
  role?: string | null;
};

export default function WaitingApprovalPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");

  const handleLogout = async () => {
    await signOutLocalSession({ markLoggedOut: true, redirectTo: "/" });
  };

  useEffect(() => {
    const checkStatus = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        navigate({ to: "/" });
        return;
      }

      setEmail(user.email || "");

      const { data: profile, error } = await supabase
        .from("profiles")
        .select("status, is_deleted, role")
        .eq("id", user.id)
        .maybeSingle();

      const isMissingColumn = error?.code === "42703" || error?.message?.toLowerCase().includes("is_deleted");

      const resolvedProfile: WaitingApprovalProfile = isMissingColumn
        ? ((await supabase
            .from("profiles")
            .select("status, role")
            .eq("id", user.id)
            .maybeSingle()
          ).data as WaitingApprovalProfile | null) ?? { status: null, is_deleted: false }
        : (profile as WaitingApprovalProfile | null) ?? { status: null, is_deleted: false };

      const profileStatus = normalizeProfileStatus(resolvedProfile?.status);

      if (resolvedProfile?.is_deleted) {
        await signOutLocalSession({ markLoggedOut: true, redirectTo: "/" });
        return;
      }

      if (profileStatus === "active") {
        navigate({ to: getHomePath(resolvedProfile.role) });
      } else if (profileStatus === "inactive") {
        await signOutLocalSession({ markLoggedOut: true, redirectTo: "/" });
      }
    };

    const checkVisibleStatus = () => {
      if (shouldPollWaitingApproval(document)) {
        void checkStatus();
      }
    };

    void checkStatus();
    const interval = setInterval(
      checkVisibleStatus,
      WAITING_APPROVAL_POLL_INTERVAL_MS,
    );
    document.addEventListener("visibilitychange", checkVisibleStatus);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", checkVisibleStatus);
    };
  }, [navigate]);

  return (
    <div className="min-h-dvh bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-h2 font-bold text-foreground">
            Trainers SuperApp
          </h1>
          <p className="text-label text-fg2 mt-1">Workspace internal</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-6 text-center">
          <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-surface text-foreground">
            <Clock className="h-8 w-8" />
          </div>
          <h2 className="text-xl font-semibold text-foreground">
            Menunggu persetujuan
          </h2>
          <p className="mt-4 text-label text-fg2">
            Akun {email && <>({email}) </>}berhasil dibuat dan sedang menunggu
            verifikasi trainer. Halaman ini akan memeriksa status secara
            berkala.
          </p>
          <div className="mt-6 rounded-[10px] border border-border bg-surface p-4 text-label text-fg2">
            Estimasi normal sekitar 1x24 jam. Jika akses dibutuhkan segera,
            hubungi trainer atau admin Anda.
          </div>
          <button
            onClick={handleLogout}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-[10px] border border-border bg-card px-5 py-3 text-label font-semibold text-foreground hover:bg-muted transition"
          >
            <LogOut className="h-4 w-4" />
            Keluar dari Akun
          </button>
        </div>
      </div>
    </div>
  );
}
