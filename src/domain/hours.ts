import type { Place } from "./schema.ts";

/** Weekday as `Date.getDay()` counts it: 0 is Sunday, 6 is Saturday. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

const DAY_INDEX: Record<string, Weekday> = {
  domingo: 0,
  segunda: 1,
  terca: 2,
  quarta: 3,
  quinta: 4,
  sexta: 5,
  sabado: 6,
};

const WEEKDAY_NAMES = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
] as const;

/** "quinta-feira": the weekday as it reads in a sentence. */
export function weekdayName(day: Weekday): string {
  return WEEKDAY_NAMES[day];
}

/** Part of a day: a house that closes only then still opens that day. */
const PART_OF_DAY = /\b(jantar|almoco|tarde|manha|noite)\b/;

function fold(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function dayOf(word: string): Weekday | undefined {
  return DAY_INDEX[word.trim().replace(/-feira$/, "")];
}

/**
 * The weekdays a house is shut all day, read from its `closedDays` phrase.
 *
 * - "Todos os dias…" → none.
 * - "Segunda e terça" → Monday and Tuesday; "Segunda a quinta" → Monday through Thursday.
 * - "Domingo ao jantar", "Segunda (jantar)" → none: the house still opens for part of that day.
 * - "Segunda (e domingo à tarde)" → Monday: the aside adds a part of another day.
 * - "Segunda e terça, de julho a dezembro" → Monday and Tuesday: a seasonal rest day counts all
 *   year, because telling someone a closed house is open is the worse mistake.
 *
 * Returns null when the phrase cannot be read, so the caller can treat the house as unknown.
 */
export function closedWeekdays(closedDays: string): Weekday[] | null {
  const text = fold(closedDays).trim();
  if (text.startsWith("todos os dias")) return [];

  let partial = false;
  const withoutAsides = text.replace(/\(([^)]*)\)/g, (_all, inside: string) => {
    if (!/^\s*e\s/.test(inside) && PART_OF_DAY.test(inside)) partial = true;
    return " ";
  });
  const main = (withoutAsides.split(",")[0] ?? "").trim();
  if (main === "") return null;
  if (partial || PART_OF_DAY.test(main)) return [];

  const days = new Set<Weekday>();
  for (const part of main.split(/\s+e\s+/)) {
    const range = part.split(/\s+a\s+/);
    const from = dayOf(range[0] ?? "");
    const to = range.length === 2 ? dayOf(range[1] ?? "") : from;
    if (range.length > 2 || from === undefined || to === undefined) return null;
    for (let day = from; ; day = ((day + 1) % 7) as Weekday) {
      days.add(day);
      if (day === to) break;
    }
  }
  return [...days].sort((a, b) => a - b);
}

const parsed = new Map<string, Weekday[] | null>();

/**
 * Whether the house opens at some point on that weekday, going by its weekly rest day alone
 * (holidays and annual leave are not in the data). Null when the guide does not know.
 */
export function isOpenOn(place: Pick<Place, "closedDays">, day: Weekday): boolean | null {
  if (place.closedDays === undefined) return null;
  let closed = parsed.get(place.closedDays);
  if (closed === undefined) {
    closed = closedWeekdays(place.closedDays);
    parsed.set(place.closedDays, closed);
  }
  return closed === null ? null : !closed.includes(day);
}

const lisbonDay = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Lisbon", weekday: "short" });
const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Today's weekday where the houses are, whatever the clock of the device says. */
export function lisbonWeekday(now: Date = new Date()): Weekday {
  const index = SHORT_DAYS.indexOf(lisbonDay.format(now));
  return (index === -1 ? now.getDay() : index) as Weekday;
}
