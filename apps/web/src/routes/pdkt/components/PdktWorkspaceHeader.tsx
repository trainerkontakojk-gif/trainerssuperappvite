import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import type { PdktMailboxListItem } from "@trainers/types";
import { Button } from "../../../components/ui/button";
import { normalizeRoleLabel } from "../../../lib/app-config";
import { ReadOnlyBadge } from "../../../components/ReadOnlyBadge";
import { formatPdktSubjectLabel } from "../utils/sessionHistory";
import { PdktStageNav, type PdktStage } from "./PdktStageNav";

type ParticipantSource = Pick<
  PdktMailboxListItem,
  "simulationSubject" | "created_by_user"
>;

/** Metadata pembuat email, terpisah dari peserta yang dipilih saat membalas. */
function describePdktParticipant(item: ParticipantSource) {
  const subject = item.simulationSubject;
  const participant =
    subject?.type === "participant"
      ? [formatPdktSubjectLabel(subject), subject.batchName, subject.team]
          .filter(Boolean)
          .join(" · ")
      : formatPdktSubjectLabel(subject);

  const creator = item.created_by_user;
  const executor = !creator
    ? "Tidak tercatat"
    : creator.is_current_user
      ? "Anda"
      : `${creator.full_name}${creator.role ? ` · ${normalizeRoleLabel(creator.role)}` : ""}`;

  return { participant, executor };
}

export function ParticipantInfo({ item }: { item: ParticipantSource }) {
  const { participant, executor } = describePdktParticipant(item);
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-fg2">
      <span>
        Email dibuat untuk:{" "}
        <strong className="font-semibold text-foreground">{participant}</strong>
      </span>
      <span>Pembuat email: {executor}</span>
    </p>
  );
}

const iconButton =
  "flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

interface InboxProps {
  mode: "inbox";
  /** Kembali ke landing PDKT; tanpa ini tombol menjadi tautan `/pdkt`. */
  onBack?: () => void;
  /**
   * Di HP panel email punya tombol kembali ke daftar sendiri; tombol ke landing
   * disembunyikan supaya tidak ada dua panah bertumpuk.
   */
  hideBackOnMobile?: boolean;
  item?: ParticipantSource | null;
  /** Peserta yang sedang memakai ruang ini; hanya admin dan trainer. */
  participant?: { name: string; onChange: () => void };
}

interface FocusProps {
  mode: "focus";
  stage: PdktStage;
  onInbox: () => void;
  backLabel?: string;
  onBack?: () => void;
  onSelectStage?: Partial<Record<"pahami" | "tanggapi", () => void>>;
  item: ParticipantSource;
  /** Hanya-baca (Riwayat Admin & Trainer): label "Hanya baca" di kepala. */
  readOnly?: boolean;
  actions?: ReactNode;
}

/** Header ruang kerja: versi kotak masuk (Pahami) atau versi fokus (Tanggapi/Telaah). */
export function PdktWorkspaceHeader(props: InboxProps | FocusProps) {
  let content: ReactNode;

  if (props.mode === "inbox") {
    const label = "Kembali ke halaman awal PDKT";
    const backClass = props.hideBackOnMobile
      ? `${iconButton} max-md:hidden`
      : iconButton;
    content = (
      <>
        {props.onBack ? (
          <button
            type="button"
            onClick={props.onBack}
            aria-label={label}
            className={backClass}
          >
            <ArrowLeft aria-hidden="true" className="size-5" />
          </button>
        ) : (
          <Link to="/pdkt" aria-label={label} className={backClass}>
            <ArrowLeft aria-hidden="true" className="size-5" />
          </Link>
        )}
        <h1 className="font-display text-h3 font-semibold tracking-tight text-foreground">
          Simulasi PDKT
        </h1>
        {props.item && (
          <div className="ml-auto max-lg:hidden">
            <ParticipantInfo item={props.item} />
          </div>
        )}
        {props.participant && (
          <div
            className={cn(
              "ml-auto flex min-w-0 items-center gap-2",
              props.item && "lg:ml-0",
              props.hideBackOnMobile && "max-md:hidden",
            )}
          >
            <p className="min-w-0 truncate text-caption text-fg2">
              Peserta:{" "}
              <strong className="font-semibold text-foreground">
                {props.participant.name}
              </strong>
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={props.participant.onChange}
              aria-label="Ganti peserta"
              className="min-h-[44px] px-3 text-caption font-semibold"
            >
              Ganti
            </Button>
          </div>
        )}
      </>
    );
  } else {
    content = (
      <>
        <button
          type="button"
          onClick={props.onBack ?? props.onInbox}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg px-3 text-label font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          {props.backLabel ?? "Kotak masuk"}
        </button>
        <PdktStageNav
          current={props.stage}
          onSelect={props.onSelectStage}
          className={
            props.stage === "telaah" && props.actions
              ? "max-lg:hidden"
              : undefined
          }
        />
        {props.stage === "telaah" && props.actions && (
          <span className="text-label font-semibold lg:hidden">Telaah</span>
        )}
        {props.readOnly && <ReadOnlyBadge />}
        {props.stage !== "telaah" && (
          <div className="ml-auto max-lg:hidden">
            <ParticipantInfo item={props.item} />
          </div>
        )}
        {props.actions}
      </>
    );
  }

  return (
    <header className="z-10 flex min-h-14 shrink-0 flex-wrap items-center gap-3 border-b border-border bg-card px-4 py-1.5">
      {content}
    </header>
  );
}
