/** numerator / denominator × scale; null when the denominator is 0 (blank cell, never 0 or ∞). */
export function ratio(numerator: number, denominator: number, scale = 1): number | null {
  return denominator === 0 ? null : (scale * numerator) / denominator;
}
