import { AlertCircle } from "lucide-react";
import {
  can,
  DEFAULT_TELEFUN_LIVE_MODEL_ID,
  normalizeRole,
  TELEFUN_LIVE_MODELS,
  TELEFUN_MAX_CALL_MINUTES,
} from "@trainers/types";
import { SettingsDurationField } from "@/components/settings/SettingsDurationField";
import {
  SettingsDivider,
  SettingsSection,
} from "@/components/settings/SettingsSection";
import {
  SettingsModelSection,
  SettingsPacingSection,
} from "@/components/settings/SettingsSessionSections";
import { useAuthStore } from "../../../../store/authStore";
import type { TelefunAppSettings as AppSettings } from "../../telefunSettings";
import { TelefunLivePolicySwitch } from "./TelefunLivePolicySwitch";

interface TelefunSystemTabProps {
  draft: AppSettings;
  onChange: (patch: Partial<AppSettings>) => void;
  onModelChange: (modelId: string) => void;
  /** Alasan model tersimpan diganti; kosong setelah model lain dipilih. */
  modelWarningReason: AppSettings["telefunModelWarningReason"];
  /** Tempat daftar dropdown dirender (wadah dialog Pengaturan). */
  container?: HTMLElement | null;
}

const PACING_MODES = [
  {
    id: "realistic",
    label: "Realistis",
    description: "Kecepatan bicara normal dengan jeda seperti orang sungguhan.",
  },
  {
    id: "training_fast",
    label: "Cepat",
    description: "Konsumen menjawab lebih cepat, cocok untuk latihan singkat.",
  },
] as const;

function modelWarning(reason: AppSettings["telefunModelWarningReason"]) {
  if (reason === "unknown-model") {
    return "Model tersimpan tidak dikenali. Pilihan dikembalikan ke model bawaan.";
  }
  if (reason === "provider-unavailable") {
    return "Pilihan model lama telah dikembalikan ke model bawaan.";
  }
  return reason ? "Pilihan model lama telah dikembalikan ke model bawaan." : null;
}

export function TelefunSystemTab({
  draft,
  onChange,
  onModelChange,
  modelWarningReason,
  container,
}: TelefunSystemTabProps) {
  const warning = modelWarning(modelWarningReason);
  const role = useAuthStore((state) => state.profile?.role);

  return (
    <div className="flex flex-col gap-7">
      <SettingsSection
        id="telefun-duration-heading"
        title="Durasi panggilan"
        description="Konsumen diberi tahu sisa waktu menjelang akhir, lalu panggilan berakhir otomatis saat waktu habis."
      >
        <SettingsDurationField
          labelledBy="telefun-duration-heading"
          value={draft.maxCallDuration || 5}
          max={TELEFUN_MAX_CALL_MINUTES}
          onChange={(maxCallDuration) => onChange({ maxCallDuration })}
        />
      </SettingsSection>
      <SettingsDivider />
      <SettingsPacingSection
        title="Tempo bicara konsumen"
        options={PACING_MODES}
        value={draft.responsePacingMode || "realistic"}
        onChange={(responsePacingMode) => onChange({ responsePacingMode })}
      />
      <SettingsDivider />
      <SettingsModelSection
        description="Model suara yang memerankan konsumen selama panggilan."
        models={TELEFUN_LIVE_MODELS}
        defaultModelId={
          draft.telefunDefaultModelId ?? DEFAULT_TELEFUN_LIVE_MODEL_ID
        }
        value={draft.telefunModelId}
        onChange={onModelChange}
        container={container}
      >
        <p className="text-label leading-5 text-fg2">
          Bawaan ditetapkan admin atau trainer di Monitoring. Pilihan Anda hanya
          berlaku untuk akun ini.
        </p>
        {warning && (
          <p
            role="status"
            className="flex items-start gap-2 text-label text-fg2"
          >
            <AlertCircle
              aria-hidden="true"
              className="mt-0.5 size-3.5 shrink-0 text-chart-amber"
            />
            <span>{warning}</span>
          </p>
        )}
      </SettingsModelSection>
      {can(normalizeRole(role), "monitoring.models.write") && (
        <>
          <SettingsDivider />
          <TelefunLivePolicySwitch />
          <SettingsDivider />
          <TelefunLivePolicySwitch tiny />
        </>
      )}
    </div>
  );
}
