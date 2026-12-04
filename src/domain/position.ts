/* How long a position fix is worth keeping. A rider covers kilometres in minutes, so a fix taken
   in Porto must not still be "where I am" an hour later in Bragança. */

/** Reused as it is, with no new request. */
export const POSITION_FRESH_MS = 3 * 60_000;
/** After a failed refresh, a fix up to this old is kept (and the person is told); older is dropped. */
export const POSITION_KEEP_MS = 15 * 60_000;

export type PositionAge = "fresh" | "keep" | "stale";

/** `takenAt` and `now` are epoch milliseconds. A clock that went backwards counts as stale. */
export function positionAge(takenAt: number, now: number): PositionAge {
  const age = now - takenAt;
  if (age < 0) return "stale";
  if (age <= POSITION_FRESH_MS) return "fresh";
  if (age <= POSITION_KEEP_MS) return "keep";
  return "stale";
}
