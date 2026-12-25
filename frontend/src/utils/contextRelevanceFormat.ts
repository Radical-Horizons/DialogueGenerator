export function formatContextScorePercent(score: number): string {
  if (Number.isNaN(score)) return '—'
  return `${Math.round(score)} %`
}
