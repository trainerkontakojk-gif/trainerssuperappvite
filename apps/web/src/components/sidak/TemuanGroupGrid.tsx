import TemuanGroupCard, {
  type TemuanGroup,
  type TemuanGroupCardProps,
} from "./TemuanGroupCard";

type CardHandlers = Omit<TemuanGroupCardProps, "group" | "justSaved">;

interface TemuanGroupGridProps extends CardHandlers {
  groups: TemuanGroup[];
  /** Id temuan yang baru disimpan atau diubah; blok tiketnya disorot. */
  savedIds?: ReadonlySet<string>;
  savedRun?: "a" | "b";
}

/** Daftar satu kolom, satu blok per tiket (mockup Input temuan). */
export default function TemuanGroupGrid({
  groups,
  savedIds,
  savedRun,
  ...cardProps
}: TemuanGroupGridProps) {
  return (
    <ul
      data-testid="temuan-group-grid"
      aria-label="Temuan per tiket"
      className="space-y-3"
    >
      {groups.map((group) => (
        <TemuanGroupCard
          key={group.key}
          group={group}
          justSaved={
            savedRun && group.items.some((item) => savedIds?.has(item.id))
              ? savedRun
              : undefined
          }
          {...cardProps}
        />
      ))}
    </ul>
  );
}
