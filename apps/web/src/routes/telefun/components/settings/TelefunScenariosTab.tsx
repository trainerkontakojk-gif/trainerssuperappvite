import { SettingsScenarioList } from "@/components/settings/SettingsScenarioList";
import type { TelefunScenario } from "../../telefunSettings";

interface TelefunScenariosTabProps {
  /** Tempat daftar dropdown dirender (wadah dialog Pengaturan). */
  container?: HTMLElement | null;
  scenarios: TelefunScenario[];
  onScenariosChange: (scenarios: TelefunScenario[]) => void;
  onAdd: () => void;
  onEdit: (scenario: TelefunScenario) => void;
}

export function TelefunScenariosTab(props: TelefunScenariosTabProps) {
  return (
    <SettingsScenarioList
      {...props}
      description="Setiap panggilan mengambil satu skenario aktif secara acak. Peserta baru melihat nama skenario di Telaah, setelah panggilan selesai."
      searchText={(scenario) => scenario.instruction}
      renderMeta={(scenario) => (
        <span className="whitespace-nowrap text-fg2">
          {scenario.script?.trim() ? "Ikuti skrip" : "Bebas"}
        </span>
      )}
    />
  );
}
