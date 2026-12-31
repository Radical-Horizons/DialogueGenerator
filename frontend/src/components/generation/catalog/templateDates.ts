function formatted(iso: string, options: Intl.DateTimeFormatOptions): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString('fr-FR', options);
}

/** « 31/12/26 », pour une ligne. */
export const templateDay = (iso: string) =>
  formatted(iso, { day: '2-digit', month: '2-digit', year: '2-digit' });

/** « 31/12/2026 02:05 », pour le détail. */
export const templateDayAndTime = (iso: string) => formatted(iso, { dateStyle: 'short', timeStyle: 'short' });
