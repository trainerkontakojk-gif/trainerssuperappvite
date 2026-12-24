import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SettingsRadioCard } from "./SettingsRadioCard";
import { SettingsSection } from "./SettingsSection";

interface SettingsCharacter {
  id: string;
  name: string;
  description: string;
}

interface SettingsCharacterSectionProps<T extends SettingsCharacter> {
  /** Unik per modul; menamai kelompok radio. */
  name: string;
  description: string;
  randomDescription: string;
  characters: T[];
  difficultyLabel: (character: T) => string;
  /** "random" berarti Acak. */
  selectedId: string;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onEdit: (character: T) => void;
}

/** Pilihan karakter konsumen: Acak atau salah satu karakter tersimpan. */
export function SettingsCharacterSection<T extends SettingsCharacter>({
  name,
  description,
  randomDescription,
  characters,
  difficultyLabel,
  selectedId,
  onSelect,
  onAdd,
  onEdit,
}: SettingsCharacterSectionProps<T>) {
  const headingId = `${name}-heading`;
  return (
    <SettingsSection
      id={headingId}
      title="Karakter"
      description={description}
      action={
        <Button
          type="button"
          variant="outline"
          onClick={onAdd}
          className="min-h-[44px] shrink-0"
        >
          <Plus data-icon="inline-start" />
          Karakter baru
        </Button>
      }
    >
      <div
        role="radiogroup"
        aria-labelledby={headingId}
        className="grid grid-cols-1 gap-2.5 md:grid-cols-2"
      >
        <SettingsRadioCard
          name={name}
          title="Acak"
          description={randomDescription}
          selected={selectedId === "random"}
          onSelect={() => onSelect("random")}
        />
        {characters.map((character) => (
          <SettingsRadioCard
            key={character.id}
            name={name}
            title={character.name}
            meta={difficultyLabel(character)}
            description={character.description}
            selected={selectedId === character.id}
            onSelect={() => onSelect(character.id)}
            action={
              <Button
                type="button"
                variant="ghost"
                onClick={() => onEdit(character)}
                aria-label={`Ubah ${character.name}`}
                className="min-h-[44px] min-w-[44px]"
              >
                Ubah
              </Button>
            }
          />
        ))}
      </div>
    </SettingsSection>
  );
}
