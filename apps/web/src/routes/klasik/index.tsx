import { Suspense, useState, type ReactElement, type ReactNode } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { can, normalizeRole } from "@trainers/types";
import { ArrowRight, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { LG_MEDIA_QUERY, useMediaQuery } from "@/hooks/useMediaQuery";
import { Button } from "../../components/ui/button";
import { HeaderActions } from "../../components/layout/HeaderActions";
import {
  LandingMobile,
  LeadStrong,
  MobileExampleInline,
  MobileSection,
  mobileToolClass,
} from "../../components/simulation/landing/LandingMobile";
import {
  landingHeadingClass,
  landingNavButtonClass,
  landingPressClass,
} from "../../components/simulation/landing/LandingParts";
import { APP_MODULES } from "../../lib/app-config";
import { lazyPage as lazy } from "../../lib/lazyPage";
import { useAuthStore } from "../../store/authStore";
import { KlasikAssignmentDialog } from "./components/KlasikAssignmentDialog";
import { KlasikRooms } from "./components/KlasikRooms";
import { KlasikHistory } from "./components/KlasikHistory";
import { KlasikStagePreview } from "./components/KlasikStagePreview";
import { KlasikStartDialog } from "./components/KlasikStartDialog";
import { WalkinVerification } from "./verification/WalkinVerification";
import { VerificationPractice } from "./verification/VerificationPractice";
import { WalkinPractice } from "./walkin/WalkinPractice";
import { usePracticeRun } from "./practiceRun";

/** Dimuat saat dibuka: hanya pengelola kasus yang memakainya. */
const KlasikSettingsDialog = lazy(
  () => import("./components/settings/KlasikSettingsDialog"),
);

/** Kepanjangan KLASIK dari metadata modul kanonik (`lib/app-config.ts`). */
const KLASIK_EXPANDED_TITLE = APP_MODULES.find(
  (module) => module.id === "klasik",
)?.expandedTitle;

const START_STATUS_ID = "klasik-start-status";

const MODES = [
  {
    title: "Walk-in",
    description:
      "Anda berperan sebagai petugas yang melayani pemohon tatap muka. Gali keperluannya, minta dokumen yang tepat, dan jelaskan SLIK tanpa menjanjikan hasil.",
  },
  {
    title: "Verifikasi data",
    description:
      "Anda memeriksa permohonan iDeb. Cocokkan identitas, foto, dan dokumen, lalu setujui atau tolak dengan alasan yang lengkap.",
  },
] as const;

function StartStatus() {
  return (
    <p id={START_STATUS_ID} className="text-label text-fg2">
      Walk-in dan Verifikasi data sudah bisa dicoba.
    </p>
  );
}

function ModeList({ className }: { className?: string }) {
  return (
    <ul
      className={cn(
        "grid divide-y divide-border rounded-xl border border-border bg-surface-elevated lg:grid-cols-2 lg:divide-x lg:divide-y-0",
        className,
      )}
    >
      {MODES.map((mode) => (
        <li key={mode.title} className="p-4 lg:px-7 lg:py-6">
          <h3 className="text-body font-semibold text-foreground">
            {mode.title}
          </h3>
          <p className="mt-1 max-w-[52ch] text-body text-pretty text-fg2">
            {mode.description}
          </p>
        </li>
      ))}
    </ul>
  );
}

interface LandingViewProps {
  onStart: () => void;
  /** Tombol Pengaturan; kosong bila akun tidak boleh mengaturnya. */
  tools: ReactNode;
}

function KlasikDesktop({ onStart, tools }: LandingViewProps) {
  return (
    <>
      {tools && (
        <HeaderActions>
          <nav aria-label="Menu KLASIK" className="flex gap-0.5">
            {tools}
          </nav>
        </HeaderActions>
      )}
      <section
        aria-labelledby="klasik-hero-title"
        className="mx-auto flex w-full max-w-6xl flex-col items-center px-6 pt-12 text-center"
      >
        <h1
          id="klasik-hero-title"
          className="max-w-[22ch] font-display text-[3.25rem] leading-[1.06] font-extrabold tracking-[-0.035em] text-balance text-foreground"
        >
          Layani pemohonnya.{" "}
          <span className="block text-module-klasik">
            Periksa datanya dengan teliti.
          </span>
        </h1>
        <p className="mt-4 max-w-[58ch] text-body leading-7 text-pretty text-fg2">
          KLASIK (
          <span className="font-semibold text-foreground">
            {KLASIK_EXPANDED_TITLE}
          </span>
          ) adalah latihan untuk petugas SLIK: melayani pemohon yang datang
          langsung dan memverifikasi data permohonan iDeb.
        </p>
        <Button
          type="button"
          size="lg"
          onClick={onStart}
          aria-describedby={START_STATUS_ID}
          className={cn(
            landingPressClass,
            "mt-6 min-h-[44px] gap-2.5 px-5 font-semibold",
          )}
        >
          Mulai simulasi
          <ArrowRight data-icon="inline-end" />
        </Button>
        <div className="mt-3">
          <StartStatus />
        </div>
        <div className="mt-10 w-full">
          <KlasikStagePreview />
        </div>
      </section>

      <section
        aria-labelledby="klasik-modes-title"
        className="mx-auto w-full max-w-6xl px-6 pt-12 pb-16"
      >
        <h2 id="klasik-modes-title" className={landingHeadingClass}>
          Dua jenis latihan
        </h2>
        <ModeList className="mt-3" />
      </section>
    </>
  );
}

function KlasikMobile({ onStart, tools }: LandingViewProps) {
  return (
    <LandingMobile
      module="KLASIK"
      description="latihan layanan dan verifikasi SLIK"
      lead={
        <p>
          <LeadStrong>Latihan untuk petugas SLIK.</LeadStrong> Layani pemohon
          yang datang langsung dan periksa data permohonan iDeb dengan teliti.
        </p>
      }
      tools={tools}
      start={{
        onClick: onStart,
        disabled: false,
        describedBy: START_STATUS_ID,
        note: <StartStatus />,
      }}
    >
      <MobileSection title="Dua jenis latihan">
        <ModeList />
      </MobileSection>
      <MobileExampleInline>
        <KlasikStagePreview layout="plain" />
      </MobileExampleInline>
    </LandingMobile>
  );
}

/** Tipe hasil ditulis agar tipe router tidak melingkar lewat halaman ini. */
export default function KlasikLanding(): ReactElement {
  const navigate = useNavigate();
  const { tahap, paket, sesi, permohonan, walkin, layanan } = useSearch({
    from: "/klasik",
  });
  const isDesktop = useMediaQuery(LG_MEDIA_QUERY);
  const role = normalizeRole(useAuthStore((state) => state.profile?.role));
  const [openDialog, setOpenDialog] = useState<
    "start" | "settings" | "assignments" | "rooms" | "history" | null
  >(null);
  const [run, setRun] = usePracticeRun();

  const verifyWalkin = (id: string) =>
    void navigate({
      to: "/klasik",
      search: {
        tahap: "verifikasi",
        walkin: id,
        ...(paket ? { paket } : {}),
      },
    });

  if (tahap === "walk-in" || tahap === "alur")
    return (
      <WalkinPractice
        mode={tahap}
        participantName={run.participantName}
        onContinue={verifyWalkin}
        onExit={() => void navigate({ to: "/klasik", search: {} })}
      />
    );

  if (tahap === "verifikasi" && walkin && layanan !== "online")
    return (
      <WalkinVerification
        key={walkin}
        walkinId={walkin}
        packageId={paket}
        sessionId={sesi}
        opened={permohonan === walkin}
      />
    );

  if (tahap === "verifikasi" && paket)
    return (
      <VerificationPractice
        key={paket}
        sessionId={sesi}
        packageId={paket}
        applicationId={permohonan}
        walkinId={walkin}
        participantName={run.participantName}
        startedAt={run.startedAt}
      />
    );

  const landing = {
    onStart: () => setOpenDialog("start"),
    tools: can(role, "klasik.settings.manage") ? (
      <>
        <Button
          variant="ghost"
          className={isDesktop ? landingNavButtonClass : mobileToolClass}
          onClick={() => setOpenDialog("assignments")}
        >
          Penugasan
        </Button>
        <Button
          variant="ghost"
          className={isDesktop ? landingNavButtonClass : mobileToolClass}
          onClick={() => setOpenDialog("rooms")}
        >
          Latihan bersama
        </Button>
        <Button
          variant="ghost"
          className={isDesktop ? landingNavButtonClass : mobileToolClass}
          onClick={() => setOpenDialog("history")}
        >
          Riwayat latihan
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => setOpenDialog("settings")}
          className={isDesktop ? landingNavButtonClass : mobileToolClass}
        >
          <SlidersHorizontal data-icon="inline-start" />
          Pengaturan
        </Button>
      </>
    ) : null,
  };
  return (
    <div className="font-sans lg:min-h-screen">
      {isDesktop ? (
        <KlasikDesktop {...landing} />
      ) : (
        <KlasikMobile {...landing} />
      )}
      {openDialog === "assignments" && (
        <KlasikAssignmentDialog onClose={() => setOpenDialog(null)} />
      )}
      {openDialog === "rooms" && (
        <KlasikRooms
          onClose={() => setOpenDialog(null)}
          onJoin={(item) => {
            setOpenDialog(null);
            setRun({
              participantName: item.participantName,
              startedAt: null,
            });
            void navigate({
              to: "/klasik",
              search: {
                tahap: "verifikasi",
                paket: item.packageId,
                sesi: item.id,
              },
            });
          }}
        />
      )}
      {openDialog === "history" && (
        <KlasikHistory
          onClose={() => setOpenDialog(null)}
          onVerifyWalkin={(id) => {
            setOpenDialog(null);
            verifyWalkin(id);
          }}
          onOpen={(item) => {
            setOpenDialog(null);
            setRun({
              participantName: item.participantName,
              startedAt: null,
            });
            void navigate({
              to: "/klasik",
              search: {
                tahap: "verifikasi",
                paket: item.packageId,
                sesi: item.id,
              },
            });
          }}
        />
      )}
      {openDialog === "start" && (
        <KlasikStartDialog
          onCancel={() => setOpenDialog(null)}
          onStart={(name, packageId, mode) => {
            setOpenDialog(null);
            setRun({
              participantName: name,
              startedAt: new Date().toISOString(),
            });
            void navigate({
              to: "/klasik",
              search:
                mode === "walk-in"
                  ? { tahap: "walk-in" }
                  : {
                      tahap: mode === "alur" ? "alur" : "verifikasi",
                      ...(packageId ? { paket: packageId } : {}),
                    },
            });
          }}
        />
      )}
      {openDialog === "settings" && (
        <Suspense fallback={null}>
          <KlasikSettingsDialog onClose={() => setOpenDialog(null)} />
        </Suspense>
      )}
    </div>
  );
}
