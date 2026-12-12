import type { PdktExpectedAnswerAlignment } from "@trainers/types";

interface Props {
  alignment: PdktExpectedAnswerAlignment;
}

export function ExpectedAnswerAlignmentCard({ alignment }: Props) {
  return (
    <div className="rounded-xl border border-border bg-muted/20 px-4 py-3">
      <h4 className="text-caption font-medium text-muted-foreground">
        Kesesuaian dengan kunci jawaban
      </h4>
      <p className="mt-1 text-label font-semibold text-foreground">
        {alignment.category}
      </p>
      <p className="mt-1 text-caption leading-relaxed text-muted-foreground">
        {alignment.reason}
      </p>
    </div>
  );
}
