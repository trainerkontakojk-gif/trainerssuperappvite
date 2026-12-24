/** The part of a Gemini response schema our reviews use. */
export interface GeminiResponseSchema {
  type: string;
  properties?: Record<string, GeminiResponseSchema>;
  required?: readonly string[];
  items?: GeminiResponseSchema;
  enum?: readonly string[];
  nullable?: boolean;
}

/**
 * Converts a Gemini response schema to the strict JSON Schema OpenAI Structured
 * Outputs accepts. Strict mode wants every property required and no extra
 * ones, so a property that Gemini may leave out becomes nullable instead.
 */
export function toOpenAIJsonSchema(
  schema: GeminiResponseSchema,
  optional = false,
): Record<string, unknown> {
  const nullable = optional || schema.nullable === true;
  const type = schema.type.toLowerCase();
  return {
    type: nullable ? [type, "null"] : type,
    ...(schema.enum
      ? { enum: nullable ? [...schema.enum, null] : [...schema.enum] }
      : {}),
    ...(schema.items ? { items: toOpenAIJsonSchema(schema.items) } : {}),
    ...(schema.properties
      ? {
          properties: Object.fromEntries(
            Object.entries(schema.properties).map(([key, value]) => [
              key,
              toOpenAIJsonSchema(value, !schema.required?.includes(key)),
            ]),
          ),
          required: Object.keys(schema.properties),
          additionalProperties: false,
        }
      : {}),
  };
}
