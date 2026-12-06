/** DATETIME columns hold UTC (written with UTC_TIMESTAMP()); mysql2 reads them as local time, so undo that. */
export function utcIso(v: unknown): string | null {
  if (v == null) return null;
  if (v instanceof Date) return new Date(Date.UTC(v.getFullYear(), v.getMonth(), v.getDate(), v.getHours(), v.getMinutes(), v.getSeconds(), v.getMilliseconds())).toISOString();
  const t = String(v); return new Date(/Z|[+-]\d\d:?\d\d$/.test(t) ? t : `${t.replace(" ", "T")}Z`).toISOString();
}
