import type { KetikScenario } from "@trainers/types";
import { SettingsScenarioList } from "@/components/settings/SettingsScenarioList";

interface KetikScenariosTabProps {
  /** Tempat daftar dropdown dirender (wadah dialog Pengaturan). */
  container?: HTMLElement | null;
  scenarios: KetikScenario[];
  onScenariosChange: (scenarios: KetikScenario[]) => void;
  onAdd: () => void;
  onEdit: (scenario: KetikScenario) => void;
}

export function KetikScenariosTab(props: KetikScenariosTabProps) {
  return (
    <SettingsScenarioList
      {...props}
      description="Setiap sesi mengambil satu skenario aktif secara acak. Peserta baru melihat nama skenario di Telaah, setelah chat selesai."
      searchText={(scenario) => scenario.description}
      renderMeta={(scenario) => (
        <>
          <span className="whitespace-nowrap text-fg2">
            {scenario.script?.trim() ? "Ikuti skrip" : "Bebas"}
          </span>
          {scenario.images && scenario.images.length > 0 && (
            <span className="whitespace-nowrap">
              {scenario.images.length} lampiran
            </span>
          )}
        </>
      )}
    />
  );
}
