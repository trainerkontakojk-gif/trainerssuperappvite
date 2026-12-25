/** Scenario text is untrusted: neutralize control codes and role markers in it. */
export function sanitizeScenarioText(value: string | undefined): string {
  return (value ?? "")
    .replace(/\[TELEFUN_CONTROL\s*:\s*([A-Z_]+)\]/gi, "[TELEFUN_CONTROL : $1]")
    .replace(/--- (MULAI|SELESAI) DATA SKENARIO ---/gi, "[$1 DATA SKENARIO]")
    .replace(/\[(SYSTEM|DEVELOPER|ASSISTANT|USER)\]/gi, "[$1 DATA]");
}
