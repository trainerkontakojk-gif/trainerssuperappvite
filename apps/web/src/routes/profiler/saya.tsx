import { useNavigate, useSearch } from "@tanstack/react-router";
import {
  labelJabatan,
  type AgentKtpSelf,
  type ProfilerPeserta,
} from "@trainers/types";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import QaStatePanel from "../../components/ui/QaStatePanel";
import { Button } from "../../components/ui/button";
import { Skeleton } from "../../components/ui/skeleton";
import { useApi } from "../../hooks/useApi";
import { getPhotoFrame, getPhotoImageStyle } from "../../lib/photo-frame";
import { useAuthStore } from "../../store/authStore";
import { SlideStage } from "./components/slides/SlideStage";
import { timTheme } from "./utils/profilerFormatters";
import { ProfileFields } from "./components/detail/ProfilerParticipantDetail";
import type { KtpSayaSearch } from "./saya-search";

type KtpSayaView = "profil" | "slide";

/**
 * KTP saya: the agent's own participant row, read-only (`GET /profiler/me`),
 * as a profile or as the same slide trainers see in the KTP workspace.
 */
export default function KtpSayaPage() {
  const { data, error, refetch } = useApi<AgentKtpSelf>("/profiler/me");
  const email = useAuthStore((s) => s.profile?.email);
  const { view } = useSearch({ strict: false }) as KtpSayaSearch;
  const navigate = useNavigate();
  const current: KtpSayaView = view === "slide" ? "slide" : "profil";

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-8 px-4 pt-6 pb-28 sm:px-6">
      {error ? (
        <>
          <PageTitle />
          <QaStatePanel
            type="error"
            title="Data KTP Anda belum dapat dimuat"
            description={error}
            action={
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px]"
                onClick={() => void refetch()}
              >
                Coba lagi
              </Button>
            }
          />
        </>
      ) : !data ? (
        <>
          <PageTitle />
          <div className="space-y-3" aria-busy="true">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-64 w-full" />
            <span className="sr-only">Memuat data KTP Anda</span>
          </div>
        </>
      ) : !data.linked ? (
        <>
          <PageTitle />
          <QaStatePanel
            type="empty"
            title="Akun Anda belum ditautkan ke data peserta"
            description="Hubungi admin atau trainer untuk menautkan akun Anda ke data KTP."
          />
        </>
      ) : (
        <section aria-label="Profil saya" className="flex flex-col gap-5">
          <header className="flex min-w-0 flex-wrap items-center gap-5">
            <Avatar className="!size-[88px] shrink-0 overflow-hidden rounded-full">
              {data.peserta.foto_url ? (
                <AvatarImage
                  src={data.peserta.foto_url}
                  alt=""
                  style={getPhotoImageStyle(
                    getPhotoFrame(data.peserta.id, data.peserta.photo_frame),
                  )}
                  referrerPolicy="no-referrer"
                />
              ) : null}
              <AvatarFallback className="rounded-full text-2xl">
                {initials(data.peserta.nama)}
              </AvatarFallback>
            </Avatar>
            <div className="flex min-w-0 flex-[1_1_18rem] flex-col gap-1">
              <p className="flex items-center gap-2 text-[0.875rem] font-medium text-fg2">
                <span
                  aria-hidden="true"
                  className="size-2 shrink-0 rounded-full"
                  style={{
                    background: timTheme(data.peserta.tim || "").accent,
                  }}
                />
                KTP saya · {data.peserta.batch_name}
              </p>
              <h1
                tabIndex={-1}
                className="font-outfit text-2xl font-bold tracking-tight break-words text-foreground focus:outline-none sm:text-[2.25rem] sm:leading-tight"
              >
                {data.peserta.nama || "Tanpa nama"}
              </h1>
              <p className="text-fg2">{headline(data.peserta)}</p>
            </div>
          </header>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
            <p className="text-[0.9375rem] text-fg2">
              Data ini hanya bisa dilihat. Jika ada yang salah, hubungi admin
              atau trainer Anda.
            </p>
            <Tabs
              value={current}
              onValueChange={(value) =>
                void navigate({
                  to: "/profiler/saya",
                  search: value === "slide" ? { view: "slide" } : {},
                  replace: true,
                })
              }
            >
              <TabsList
                aria-label="Tampilan"
                variant="default"
                className="h-11"
              >
                <TabsTrigger value="profil" className="h-9 px-4">
                  Profil
                </TabsTrigger>
                <TabsTrigger value="slide" className="h-9 px-4">
                  Slide saya
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
          {current === "slide" ? (
            <SlideStage
              participant={data.peserta}
              batchName={data.peserta.batch_name}
            />
          ) : (
            <ProfileFields p={data.peserta} account={email ?? null} showNotes />
          )}
        </section>
      )}
    </div>
  );
}

function PageTitle() {
  return (
    <h1
      tabIndex={-1}
      className="font-display text-2xl font-bold tracking-tight text-foreground focus:outline-none"
    >
      KTP saya
    </h1>
  );
}

const initials = (nama: string | null | undefined) =>
  (nama || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

/** "Jabatan · Tim · bergabung Mei 2020" di bawah nama. */
function headline(p: ProfilerPeserta) {
  const joined = p.bergabung_date
    ? new Date(`${p.bergabung_date.slice(0, 10)}T00:00:00`)
    : null;
  return [
    p.jabatan ? labelJabatan[p.jabatan] || p.jabatan : null,
    p.tim,
    joined && !Number.isNaN(joined.getTime())
      ? `bergabung ${joined.toLocaleDateString("id-ID", { month: "long", year: "numeric" })}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
