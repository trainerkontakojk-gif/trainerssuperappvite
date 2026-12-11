import { useEffect, useState, type ComponentProps } from "react";
import PdktSimulation from "../../routes/pdkt/simulation";
import {
  usePdktSettings,
  type PdktSettingsResource,
} from "../../routes/pdkt/utils/usePdktSettings";
import type { PdktAppSettings } from "../../routes/pdkt/pdktSettings";

type Props = Omit<
  ComponentProps<typeof PdktSimulation>,
  | "selectedId"
  | "onSelectedIdChange"
  | "canPickParticipant"
  | "settingsResource"
> & {
  /** Mirrors the URL's selected email, e.g. `replay_<id>` for a replay. */
  urlSelectedId?: string | null;
  canPickParticipant?: boolean;
  settingsResource?: PdktSettingsResource;
  initialSettings?: PdktAppSettings | null;
  initialSettingsVersion?: string;
  onSettingsChange?: (
    settings: PdktAppSettings,
    version: string | undefined,
  ) => void;
};

/** Legacy fixture adapter: production selection is owned by the URL. */
export default function PdktSimulationHarness({
  canPickParticipant = false,
  settingsResource,
  initialSettings,
  initialSettingsVersion,
  onSettingsChange,
  urlSelectedId,
  ...props
}: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(
    urlSelectedId ?? null,
  );
  // A new URL selection replaces the current one, as navigation would.
  useEffect(() => {
    if (urlSelectedId !== undefined) setSelectedId(urlSelectedId);
  }, [urlSelectedId]);
  // Mirrors the URL's Telaah flag so a test can open a review stage.
  const [reviewOpen, setReviewOpen] = useState(false);
  const loaded = usePdktSettings(
    "legacy-fixture",
    initialSettings,
    initialSettingsVersion,
  );
  const resource = settingsResource ?? {
    ...loaded,
    save: async (settings: PdktAppSettings) => {
      await loaded.save(settings);
      onSettingsChange?.(settings, loaded.version);
    },
  };
  return (
    <PdktSimulation
      {...props}
      settingsResource={resource}
      canPickParticipant={canPickParticipant}
      selectedId={selectedId}
      isReviewOpen={props.isReviewOpen ?? reviewOpen}
      onSelectedIdChange={async (id, _replace, review) => {
        setSelectedId(id);
        setReviewOpen(Boolean(id && review));
      }}
    />
  );
}
