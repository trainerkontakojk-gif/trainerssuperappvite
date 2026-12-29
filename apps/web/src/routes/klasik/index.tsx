import { useEffect, useRef, useState, type ReactElement } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Eye } from "lucide-react";
import { cn } from "@/lib/utils";
import { LG_MEDIA_QUERY, useMediaQuery } from "@/hooks/useMediaQuery";
import { Button } from "../../components/ui/button";
import {
  LandingMobile,
  LeadStrong,
  MobileExampleInline,
  MobileSection,
} from "../../components/simulation/landing/LandingMobile";
import {
  landingHeadingClass,
  landingPressClass,
} from "../../components/simulation/landing/LandingParts";
import { APP_MODULES } from "../../lib/app-config";
import { KlasikStagePreview } from "./components/KlasikStagePreview";
import { KlasikStartDialog } from "./components/KlasikStartDialog";
import { VERIFICATION_CASES } from "./verification/cases";
import { focusClass } from "./verification/idebkuStyles";
import { IdebkuShell } from "./verification/IdebkuShell";
import {
  VerificationQueue,
  type CaseResults,
} from "./verification/VerificationQueue";
import { VerificationWorkspace } from "./verification/VerificationWorkspace";

/** Kepanjangan KLASIK dari metadata modul kanonik (`lib/app-config.ts`). */
const KLASIK_EXPANDED_TITLE = APP_MODULES.find(
  (module) => module.id === "klasik",
)?.expandedTitle;

const START_STATUS_ID = "klasik-start-status";

/** Tombol di bilah judul iDebKu: "Proses" dan "Kembali Ke Daftar". */
const titleActionClass = cn(
  "inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[3px] px-3 font-display text-caption font-medium disabled:cursor-not-allowed disabled:opacity-50 lg:min-h-[34px]",
  focusClass,
);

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
      Verifikasi data sudah bisa dicoba. Walk-in menyusul.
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

function KlasikDesktop({ onStart }: { onStart: () => void }) {
  return (
    <>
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

function KlasikMobile({ onStart }: { onStart: () => void }) {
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
  const { tahap, permohonan } = useSearch({ from: "/klasik" });
  const isDesktop = useMediaQuery(LG_MEDIA_QUERY);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [participantName, setParticipantName] = useState<string | null>(null);
  const [results, setResults] = useState<CaseResults>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const activeCase = VERIFICATION_CASES.find((item) => item.id === permohonan);

  // Pindah antara daftar dan detail: mulai dari judulnya, bukan dari posisi
  // gulir layar sebelumnya.
  useEffect(() => headingRef.current?.focus(), [tahap, activeCase]);

  const openQueue = () =>
    void navigate({ to: "/klasik", search: { tahap: "verifikasi" } });

  const openCase = (id: string) =>
    void navigate({
      to: "/klasik",
      search: { tahap: "verifikasi", permohonan: id },
    });

  if (tahap === "verifikasi") {
    const crumbs = ["Verifikasi Dokumen", "Layanan Online"];
    const shell = {
      headingRef,
      participantName,
      onQueue: openQueue,
      onExit: () => void navigate({ to: "/klasik", search: {} }),
    };
    return activeCase ? (
      <IdebkuShell
        {...shell}
        title="Verifikasi Layanan Online"
        crumbs={[...crumbs, "Verifikasi Layanan Online"]}
        action={
          <button
            type="button"
            onClick={openQueue}
            className={cn(
              titleActionClass,
              "bg-(--idebku-back-bg) text-(--idebku-back)",
            )}
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Kembali Ke Daftar
          </button>
        }
      >
        <VerificationWorkspace
          key={activeCase.id}
          item={activeCase}
          onBack={openQueue}
          submitted={results[activeCase.id]?.attempt}
          onSubmitted={(attempt) => {
            setResults((current) => ({
              ...current,
              [activeCase.id]: { attempt, reviewedAt: new Date() },
            }));
            setSelectedId(null);
          }}
        />
      </IdebkuShell>
    ) : (
      <IdebkuShell
        {...shell}
        title="Layanan Online"
        crumbs={crumbs}
        action={
          <button
            type="button"
            disabled={!selectedId}
            onClick={() => selectedId && openCase(selectedId)}
            className={cn(
              titleActionClass,
              "bg-(--idebku-process-bg) text-(--idebku-process)",
            )}
          >
            <Eye aria-hidden="true" className="size-4" />
            Proses
          </button>
        }
      >
        <VerificationQueue
          officer={participantName ?? "Anda"}
          results={results}
          selectedId={selectedId}
          onSelect={setSelectedId}
        />
      </IdebkuShell>
    );
  }

  const openPicker = () => setPickerOpen(true);
  return (
    <div className="font-sans lg:min-h-screen">
      {isDesktop ? (
        <KlasikDesktop onStart={openPicker} />
      ) : (
        <KlasikMobile onStart={openPicker} />
      )}
      {pickerOpen && (
        <KlasikStartDialog
          onCancel={() => setPickerOpen(false)}
          onStart={(name) => {
            setPickerOpen(false);
            setParticipantName(name);
            setResults({});
            setSelectedId(null);
            openQueue();
          }}
        />
      )}
    </div>
  );
}
