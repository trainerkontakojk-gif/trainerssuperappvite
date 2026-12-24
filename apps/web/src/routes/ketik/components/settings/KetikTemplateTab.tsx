import { Plus } from "lucide-react";
import type { KetikQuickTemplate } from "@trainers/types";
import {
  SettingsDivider,
  SettingsSection,
} from "@/components/settings/SettingsSection";
import { Button } from "@/components/ui/button";
import type { KetikTemplateScope } from "./useKetikSettingsDraft";

interface KetikTemplateTabProps {
  globalTemplates: KetikQuickTemplate[];
  personalTemplates: KetikQuickTemplate[];
  canManageTemplates: boolean;
  onAdd: (scope: KetikTemplateScope) => void;
  onEdit: (scope: KetikTemplateScope, template: KetikQuickTemplate) => void;
}

function TemplateList({
  templates,
  empty,
  onEdit,
}: {
  templates: KetikQuickTemplate[];
  empty: string;
  /** Kosong bila template hanya bisa dipakai. */
  onEdit?: (template: KetikQuickTemplate) => void;
}) {
  if (templates.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-label text-muted-foreground">
        {empty}
      </p>
    );
  }
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
      {templates.map((template) => (
        <li
          key={template.id}
          className="flex min-h-[52px] items-center gap-3 py-1 pr-2 pl-4 transition-colors hover:bg-muted/40"
        >
          <span className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:gap-3">
            <span className="shrink-0 truncate font-mono text-label font-medium text-foreground sm:w-36">
              /{template.keyword}
            </span>
            <span className="min-w-0 flex-1 truncate text-label text-fg2">
              {template.content}
            </span>
          </span>
          {onEdit && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onEdit(template)}
              aria-label={`Ubah template ${template.keyword}`}
              className="min-h-[44px] shrink-0"
            >
              Ubah
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}

export function KetikTemplateTab({
  globalTemplates,
  personalTemplates,
  canManageTemplates,
  onAdd,
  onEdit,
}: KetikTemplateTabProps) {
  return (
    <div className="flex flex-col gap-7">
      <SettingsSection
        id="ketik-personal-templates"
        title="Template pribadi"
        description="Balasan cepat yang muncul saat Anda mengetik / di kotak chat. Hanya untuk akun Anda."
        action={
          <Button
            type="button"
            variant="outline"
            onClick={() => onAdd("personal")}
            className="min-h-[44px] shrink-0"
          >
            <Plus data-icon="inline-start" />
            Template pribadi baru
          </Button>
        }
      >
        <TemplateList
          templates={personalTemplates}
          empty="Belum ada template pribadi."
          onEdit={(template) => onEdit("personal", template)}
        />
      </SettingsSection>
      <SettingsDivider />
      <SettingsSection
        id="ketik-global-templates"
        title="Template standar"
        description={
          canManageTemplates
            ? "Dipakai oleh seluruh pengguna KETIK."
            : "Bisa dipakai, tetapi tidak bisa diubah dari akun Anda."
        }
        action={
          canManageTemplates && (
            <Button
              type="button"
              variant="outline"
              onClick={() => onAdd("global")}
              className="min-h-[44px] shrink-0"
            >
              <Plus data-icon="inline-start" />
              Template standar baru
            </Button>
          )
        }
      >
        <TemplateList
          templates={globalTemplates}
          empty="Belum ada template standar."
          onEdit={
            canManageTemplates
              ? (template) => onEdit("global", template)
              : undefined
          }
        />
      </SettingsSection>
    </div>
  );
}
