/** Display formatting shared by server and client. Output uses plain spaces. */

const plain = (s: string) => s.replace(/[  ]/g, " ");

export function formatUsd(value: number): string {
  const digits = value !== 0 && Math.abs(value) < 0.01 ? 6 : Math.abs(value) < 1 ? 4 : 2;
  return plain(
    new Intl.NumberFormat("es-CO", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: digits,
    }).format(value),
  );
}

export function formatCop(value: number): string {
  return plain(
    new Intl.NumberFormat("es-CO", {
      style: "currency",
      currency: "COP",
      minimumFractionDigits: 0,
      maximumFractionDigits: value !== 0 && Math.abs(value) < 10 ? 2 : 0,
    }).format(value),
  );
}

export function formatMoney(value: number, currency: string): string {
  try {
    return plain(
      new Intl.NumberFormat("es-CO", {
        style: "currency",
        currency,
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      }).format(value),
    );
  } catch {
    return `${value.toLocaleString("es-CO")} ${currency}`;
  }
}

export function formatNumber(value: number): string {
  return plain(value.toLocaleString("es-CO"));
}

export function formatMs(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

export function formatDateTime(date: Date | string): string {
  return plain(
    new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeStyle: "short" }).format(new Date(date)),
  );
}
