import { z } from "zod";
export const employmentChangeSchema = z
  .object({
    action: z.enum(["schedule", "change", "cancel", "resume", "correct"]),
    date: z.string().date().optional(),
    note: z.string().trim().max(500).optional(),
    version: z.number().int().nonnegative(),
  })
  .strict()
  .refine(
    (x) => !["schedule", "change", "resume"].includes(x.action) || !!x.date,
  )
  .refine((x) => x.action !== "correct" || !!x.note);
export type EmploymentChange = z.infer<typeof employmentChangeSchema>;
export type Employment = {
  status: "active" | "scheduled" | "resigned";
  lastWorkingDate: string | null;
  version: number;
};
