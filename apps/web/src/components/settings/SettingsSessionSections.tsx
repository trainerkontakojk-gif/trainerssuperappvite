import type { ReactNode } from "react";
import { sortModelOptionsByRecency, type AiModelInfo } from "@trainers/types";
import { SettingsDropdown } from "./SettingsDropdown";
import { SettingsRadioCard } from "./SettingsRadioCard";
import { SettingsSection } from "./SettingsSection";

/** Pilihan model AI, terbaru di atas; model bawaan diberi tanda. */
export function SettingsModelSection({
  description,
  models,
  defaultModelId,
  value,
  onChange,
  container,
  children,
}: {
  description: string;
  models: readonly AiModelInfo[];
  defaultModelId: string;
  value: string;
  onChange: (modelId: string) => void;
  container?: HTMLElement | null;
  /** Catatan di bawah dropdown. */
  children?: ReactNode;
}) {
  return (
    <SettingsSection
      id="settings-model-heading"
      title="Model AI"
      description={description}
    >
      <SettingsDropdown
        id="settings-model"
        label="Model AI"
        container={container}
        value={value}
        options={sortModelOptionsByRecency(models).map((model) => ({
          value: model.id,
          label:
            model.id === defaultModelId ? `${model.name} (bawaan)` : model.name,
        }))}
        onValueChange={onChange}
        className="sm:max-w-sm"
      />
      {children}
    </SettingsSection>
  );
}

/** Tempo balasan konsumen sebagai kartu radio. */
export function SettingsPacingSection<T extends string>({
  title,
  options,
  value,
  onChange,
}: {
  title: string;
  options: readonly { id: T; label: string; description: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <SettingsSection id="settings-pacing-heading" title={title}>
      <div
        role="radiogroup"
        aria-labelledby="settings-pacing-heading"
        className="grid grid-cols-1 gap-2.5 md:grid-cols-2"
      >
        {options.map((option) => (
          <SettingsRadioCard
            key={option.id}
            name="settings-pacing"
            title={option.label}
            description={option.description}
            selected={value === option.id}
            onSelect={() => onChange(option.id)}
          />
        ))}
      </div>
    </SettingsSection>
  );
}
