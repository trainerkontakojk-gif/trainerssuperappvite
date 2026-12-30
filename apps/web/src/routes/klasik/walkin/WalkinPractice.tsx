import { useEffect, useReducer, useState } from "react";
import type { KlasikWalkinMode } from "@trainers/types";
import "./walkin.css";
import portal from "./assets/portal.png";
import ojk from "./assets/ojk.png";
import { Home, Mail, Phone } from "lucide-react";
import { cn } from "@/lib/utils";
import { focusClass, plainButtonClass } from "../verification/idebkuStyles";
import { formatDeadline } from "./walkinData";
import {
  PortalInfoModal,
  PreRegisterConfirmModal,
  RegistrationSuccessModal,
  SelfieGuideModal,
  SessionExpiredModal,
} from "./WalkinModals";
import { WalkinStep1 } from "./WalkinStep1";
import { WalkinStep2 } from "./WalkinStep2";
import { WalkinStep3 } from "./WalkinStep3";
import { WalkinStep4 } from "./WalkinStep4";
import { submitWalkin } from "./submitWalkin";
import { createInitialWalkinState, walkinReducer } from "./walkinState";

function stepMetadata(
  status: ReturnType<typeof createInitialWalkinState>["status"],
  deadlineAt: number | null,
): { number: number; title: string } {
  const timer = `BATAS WAKTU PENDAFTARAN : ${deadlineAt === null ? "" : formatDeadline(deadlineAt)}`;
  switch (status) {
    case "step1":
    case "confirming-pre-register":
      return { number: 1, title: "CEK KETERSEDIAAN LAYANAN" };
    case "step2":
      return { number: 2, title: `DATA REGISTRASI (${timer})` };
    case "step3":
      return { number: 3, title: `UNGGAH DOKUMEN PENDUKUNG (${timer})` };
    case "step4":
    case "saving":
    case "save-failed":
    case "submitted":
    case "expired":
      return { number: 4, title: `KONFIRMASI REGISTRASI (${timer})` };
  }
}

export function WalkinPractice({
  mode,
  participantName,
  onContinue,
  onExit,
}: {
  mode: KlasikWalkinMode;
  participantName: string | null;
  /** Verifikasi permohonan yang baru didaftarkan. */
  onContinue: (id: string) => void;
  onExit: () => void;
}) {
  const [state, dispatch] = useReducer(
    walkinReducer,
    undefined,
    createInitialWalkinState,
  );

  const [infoModal, setInfoModal] = useState<
    "informasi" | "faq" | "swafoto" | null
  >(null);

  const isTimerActive =
    state.status === "step2" ||
    state.status === "step3" ||
    state.status === "step4";

  useEffect(() => {
    const deadlineAt = state.deadlineAt;
    if (!isTimerActive || deadlineAt === null) return;
    const timerId = window.setTimeout(
      () => dispatch({ type: "EXPIRE", deadlineAt }),
      Math.max(0, deadlineAt - Date.now()),
    );
    return () => window.clearTimeout(timerId);
  }, [isTimerActive, state.deadlineAt]);

  const step = stepMetadata(state.status, state.deadlineAt);

  useEffect(() => {
    document.querySelector("#konten-halaman")?.scrollTo(0, 0);
    window.scrollTo(0, 0);
  }, [step.number]);

  const submit = async () => {
    const event = { type: "SUBMIT_APPLICATION", now: Date.now() } as const;
    const next = walkinReducer(state, event);
    dispatch(event);
    if (next.status === "saving")
      dispatch(await submitWalkin(next, mode, participantName));
  };

  const handleCopyCode = async () => {
    if (!state.registrationCode) return;
    try {
      await navigator.clipboard.writeText(state.registrationCode);
      dispatch({ type: "COPY_RESULT", result: "copied" });
    } catch {
      dispatch({ type: "COPY_RESULT", result: "failed" });
    }
  };

  return (
    <div
      data-step={step.number}
      className="walkin idebku flex min-h-dvh flex-col bg-surface-elevated font-sans text-foreground"
    >
      {/* Kepala portal simulasi iDebKu */}
      <header className="border-b border-border bg-surface-elevated">
        <div className="mx-auto flex min-h-[60px] w-full max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6">
          {step.number === 1 ? (
            <img src={portal} width={220} alt="OJK dan iDebKu" />
          ) : (
            <img src={ojk} width={94} alt="OJK" />
          )}
          <nav
            aria-label="Navigasi portal simulasi"
            className="flex flex-wrap items-center gap-2 sm:gap-4"
          >
            <button
              type="button"
              onClick={() => setInfoModal("informasi")}
              className={cn(
                "inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 px-2 font-display text-caption font-semibold text-foreground hover:text-(--idebku-line)",
                focusClass,
              )}
            >
              <Home
                aria-hidden="true"
                className="size-4 text-(--idebku-line)"
              />
              INFORMASI
            </button>
            <button
              type="button"
              onClick={() => setInfoModal("faq")}
              className={cn(
                "inline-flex min-h-[44px] cursor-pointer items-center px-2 font-display text-caption font-semibold text-foreground hover:text-(--idebku-line)",
                focusClass,
              )}
            >
              FAQ
            </button>
            <span className="sr-only">{participantName ?? "Diri sendiri"}</span>
            <button type="button" onClick={onExit} className={plainButtonClass}>
              Selesai latihan
            </button>
          </nav>
        </div>
      </header>

      {/* Pemberitahuan penyimpanan */}
      <div role="note" className="px-4 py-1 text-center text-caption text-fg2">
        Simulasi pelatihan KLASIK · Data dan foto disimpan untuk pembahasan,
        jadi sebaiknya pakai KTP contoh.
      </div>

      {/* Konten utama */}
      {state.status === "submitted" ? (
        <section className="walkin-home flex flex-1 flex-col items-center gap-10 px-4 pt-14 pb-20 text-center sm:gap-20">
          <div
            aria-hidden="true"
            className="font-display text-[clamp(64px,11dvh,120px)] font-bold leading-none tracking-[-0.08em] text-[#998e72]"
          >
            <span className="text-(--idebku-line)">i</span>debku
          </div>
          <h1 className="font-display text-h2 font-bold">
            PERMOHONAN INFORMASI DEBITUR SLIK OJK
          </h1>
          <div
            aria-hidden="true"
            className="flex w-full max-w-4xl flex-wrap justify-between gap-4 font-display text-white"
          >
            <span className="rounded bg-[#b41b29] px-6 py-4 sm:text-left">
              PENDAFTARAN
            </span>
            <span className="rounded bg-[#507e7e] px-6 py-4 sm:text-right">
              STATUS LAYANAN
            </span>
          </div>
        </section>
      ) : (
        <section aria-label={step.title} className="walkin-form flex-1">
          <div>
            <div className="walkin-heading flex items-center gap-3 border-b-2 border-[#d71920] pb-3">
              <span
                aria-hidden="true"
                className="flex size-10 shrink-0 items-center justify-center rounded-full border border-[#4b5563] font-display text-h3 font-medium text-foreground"
              >
                {step.number}
              </span>
              <h1 className="font-display text-body font-semibold tracking-wide text-foreground uppercase sm:text-h3">
                {step.title}
              </h1>
            </div>

            <div className="pt-6">
              {(state.status === "step1" ||
                state.status === "confirming-pre-register") && (
                <WalkinStep1
                  state={state}
                  dispatch={dispatch}
                  onExit={onExit}
                />
              )}
              {state.status === "step2" && (
                <WalkinStep2 state={state} dispatch={dispatch} />
              )}
              {state.status === "step3" && (
                <WalkinStep3
                  state={state}
                  dispatch={dispatch}
                  onOpenSelfieGuide={() => setInfoModal("swafoto")}
                />
              )}
              {(state.status === "step4" ||
                state.status === "saving" ||
                state.status === "save-failed" ||
                state.status === "expired") && (
                <WalkinStep4
                  state={state}
                  dispatch={dispatch}
                  onSubmit={() => void submit()}
                />
              )}
            </div>
          </div>
        </section>
      )}

      {/* Kaki halaman merah gelap khas iDebKu */}
      <footer className="border-t-4 border-[#82181b] bg-[#9d1f21] px-4 py-6 text-caption text-white sm:px-6">
        <div className="mx-auto grid w-full max-w-7xl gap-4 sm:grid-cols-2">
          <div>
            <p className="font-semibold">Menara Radius Prawiro</p>
            <p>Komplek Perkantoran Bank Indonesia</p>
            <p>Jl. MH Thamrin No. 2</p>
            <p>Jakarta Pusat</p>
          </div>
          <div className="flex flex-col gap-1 sm:pl-8">
            <p className="flex items-center gap-3">
              <Phone size={15} fill="currentColor" />
              Kontak OJK 157
            </p>
            <p className="flex items-center gap-3">
              <Mail size={15} />
              konsumen@ojk.go.id
            </p>
            <p className="mt-2 text-white/90">
              Simulasi Pelatihan KLASIK • Bukan situs resmi OJK/iDebKu
            </p>
          </div>
        </div>
      </footer>

      {state.status === "confirming-pre-register" && (
        <PreRegisterConfirmModal
          nomorIdentitas={state.draft.nomorIdentitas}
          onConfirm={() =>
            dispatch({ type: "CONFIRM_PRE_REGISTER", now: Date.now() })
          }
          onCancel={() => dispatch({ type: "CANCEL_PRE_REGISTER" })}
        />
      )}

      {infoModal === "swafoto" && (
        <SelfieGuideModal
          instruction={state.pose.instruction}
          onClose={() => setInfoModal(null)}
        />
      )}

      {state.status === "submitted" && state.registrationCode && (
        <RegistrationSuccessModal
          registrationCode={state.registrationCode}
          copyStatus={state.copyStatus}
          onContinue={mode === "alur" ? () => onContinue(state.id) : undefined}
          onCopy={handleCopyCode}
          onClose={() => dispatch({ type: "RESET" })}
        />
      )}

      {state.status === "expired" && (
        <SessionExpiredModal onReset={() => dispatch({ type: "RESET" })} />
      )}

      {infoModal && infoModal !== "swafoto" && (
        <PortalInfoModal mode={infoModal} onClose={() => setInfoModal(null)} />
      )}
    </div>
  );
}
