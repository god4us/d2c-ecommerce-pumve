export function formatIDR(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const absFormatted = new Intl.NumberFormat("id-ID", {
    maximumFractionDigits: 0,
  }).format(Math.abs(safe));
  return safe < 0 ? `-Rp ${absFormatted}` : `Rp ${absFormatted}`;
}

export interface CountdownParts {
  days: string;
  hours: string;
  minutes: string;
  seconds: string;
  formatted: string;
  shortFormatted: string;
  totalMs: number;
  isExpired: boolean;
}

const pad2 = (n: number): string => String(Math.max(0, Math.floor(n))).padStart(2, "0");

export function formatCountdown(ms: number): CountdownParts {
  if (!Number.isFinite(ms) || ms <= 0) {
    return {
      days: "00",
      hours: "00",
      minutes: "00",
      seconds: "00",
      formatted: "00D : 00H : 00M : 00S",
      shortFormatted: "00:00",
      totalMs: 0,
      isExpired: true,
    };
  }

  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const dStr = pad2(days);
  const hStr = pad2(hours);
  const mStr = pad2(minutes);
  const sStr = pad2(seconds);

  const totalMins = Math.floor(totalSeconds / 60);

  return {
    days: dStr,
    hours: hStr,
    minutes: mStr,
    seconds: sStr,
    formatted: `${dStr}D : ${hStr}H : ${mStr}M : ${sStr}S`,
    shortFormatted: `${pad2(totalMins)}:${sStr}`,
    totalMs: ms,
    isExpired: false,
  };
}

export function formatDateWIB(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const formatted = new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Jakarta",
  }).format(date);
  return `${formatted.replace(".", ":")} WIB`;
}
