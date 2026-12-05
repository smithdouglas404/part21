// MySQL 8 rejects ISO-8601 timestamps that end in "Z" (e.g. 2026-12-05T13:57:26.628Z)
// for DATETIME columns, which TiDB accepted. Many writers in this codebase pass
// `new Date().toISOString()` values as query parameters. This adapter converts such
// parameters to Date objects (which mysql2 serialises correctly) on every promise pool
// and connection, so behaviour matches the previous database without changing each writer.
import * as mysqlNamespace from "mysql2/promise";

const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?Z$/;

function convert(value: unknown): unknown {
  if (typeof value === "string" && ISO_UTC.test(value)) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date;
  }
  if (Array.isArray(value)) return value.map(convert);
  return value;
}

function patch(proto: any) {
  if (!proto || proto.__part21DatetimeCompat) return;
  for (const method of ["query", "execute"]) {
    const original = proto[method];
    if (typeof original !== "function") continue;
    proto[method] = function (this: unknown, sql: unknown, values?: unknown, ...rest: unknown[]) {
      if (Array.isArray(values)) values = values.map(convert);
      else if (sql && typeof sql === "object" && Array.isArray((sql as any).values)) (sql as any).values = (sql as any).values.map(convert);
      return original.call(this, sql, values, ...rest);
    };
  }
  proto.__part21DatetimeCompat = true;
}

// Tests replace the driver with mocks that have no default export or classes; skip quietly then.
function driver(): any {
  try { return (mysqlNamespace as any).default ?? mysqlNamespace; } catch { return mysqlNamespace; }
}
for (const name of ["PromisePool", "PromiseConnection", "PromisePoolConnection"]) {
  try { patch(driver()[name]?.prototype); } catch { /* mocked driver: nothing to patch */ }
}
