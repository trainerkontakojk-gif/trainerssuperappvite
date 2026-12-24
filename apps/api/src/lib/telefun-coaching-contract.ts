import { z } from "zod";

export const coachingSummarySchema = z.object({
  recommendations: z
    .array(
      z.object({
        text: z.string().trim().min(1),
        priority: z.number(),
      }),
    )
    .min(1),
});

export const COACHING_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    recommendations: {
      type: "array",
      items: {
        type: "object",
        properties: {
          text: { type: "string" },
          priority: { type: "number" },
        },
        required: ["text", "priority"],
      },
    },
  },
  required: ["recommendations"],
};

export type CoachingSummary = z.infer<typeof coachingSummarySchema>;
