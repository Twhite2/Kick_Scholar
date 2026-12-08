/**
 * Whether a stored match says a stated rule rules the student out (a factor
 * with hardFail): not a weak match, but one they cannot apply for. Stored
 * factor scores are JSON, so this reads them defensively.
 */
export function isRuledOut(factorScores: unknown): boolean {
  return Array.isArray(factorScores) && factorScores.some((f) => (f as { hardFail?: boolean } | null)?.hardFail === true);
}
