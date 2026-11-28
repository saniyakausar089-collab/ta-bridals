/**
 * Studio-wide effective shoot status calculation.
 * Uses Asia/Kolkata (+05:30) consistently as the studio timezone.
 */

const KOLKATA_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/**
 * Returns the YYYY-MM-DD date string in Asia/Kolkata (+05:30) for a given Date.
 */
export function getKolkataDateString(now: Date = new Date()): string {
  const kolkataTime = new Date(now.getTime() + KOLKATA_OFFSET_MS);
  const year = kolkataTime.getUTCFullYear();
  const month = String(kolkataTime.getUTCMonth() + 1).padStart(2, "0");
  const day = String(kolkataTime.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Returns a YYYY-MM-DD date string offset by `days` from the given Kolkata date.
 */
export function addDaysToKolkataDate(baseDateStr: string, days: number): string {
  const parts = baseDateStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return baseDateStr;
  const utc = Date.UTC(parts[0], parts[1] - 1, parts[2] + days);
  const d = new Date(utc);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Computes the effective display/analytics status for a shoot event:
 * - Cancelled events always remain "Cancelled".
 * - Manually Completed events always remain "Completed".
 * - In Progress events remain "In Progress".
 * - Upcoming events whose event_date is strictly before today in Asia/Kolkata
 *   are treated as "Completed".
 */
export function getEffectiveShootStatus(
  shoot: { status: string; event_date: string },
  now: Date = new Date(),
): string {
  if (shoot.status === "Cancelled") return "Cancelled";
  if (shoot.status === "Completed") return "Completed";
  if (shoot.status === "In Progress") return "In Progress";

  const cleanDate = shoot.event_date?.trim();
  if (cleanDate && /^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    const todayKolkata = getKolkataDateString(now);
    if (cleanDate < todayKolkata) {
      return "Completed";
    }
  }

  return shoot.status || "Upcoming";
}
