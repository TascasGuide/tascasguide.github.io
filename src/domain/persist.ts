import { z } from "zod";

// Light unless the visitor asks for dark. There used to be an "auto" value that followed the
// device; whatever was stored under it now reads as light.
export const THEMES = ["light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

/** What the guide remembers on this device. */
export interface Stored {
  /** "Quero ir". */
  saved: string[];
  /** "Já fui". */
  visited: string[];
  /** The person's own route, in order. */
  route: string[];
  theme: Theme;
}

export const EMPTY_STORED: Stored = { saved: [], visited: [], route: [], theme: "light" };

export const STORAGE_KEY = "tascas-do-norte:v1";

/**
 * Bumped when the default theme changed to light, so returning visitors who previously had "dark"
 * stored from the old auto-dark era start fresh in light mode once without losing their lists.
 */
export const THEME_VERSION = 2;

const idList = z.array(z.string().max(120)).max(500).catch([]);

const storedSchema = z.object({
  saved: idList,
  visited: idList,
  route: idList,
  theme: z.enum(THEMES).catch("light"),
  themeV: z.number().int().optional().catch(undefined),
});

/**
 * Reads what was stored, tolerating anything: broken JSON, an older shape, or ids of houses that
 * have since left the guide (those are dropped).
 */
export function parseStored(raw: string | null, knownIds: ReadonlySet<string>): Stored {
  if (raw === null) return { ...EMPTY_STORED };
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ...EMPTY_STORED };
  }
  const parsed = storedSchema.safeParse(json);
  if (!parsed.success) return { ...EMPTY_STORED };
  const clean = (ids: string[]): string[] => [...new Set(ids)].filter((id) => knownIds.has(id));
  const theme: Theme = parsed.data.themeV === THEME_VERSION ? parsed.data.theme : "light";
  return {
    saved: clean(parsed.data.saved),
    visited: clean(parsed.data.visited),
    route: clean(parsed.data.route),
    theme,
  };
}

export function serializeStored(stored: Stored): string {
  return JSON.stringify({ ...stored, themeV: THEME_VERSION });
}
