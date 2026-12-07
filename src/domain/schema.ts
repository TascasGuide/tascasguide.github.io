import { z } from "zod";

export const PLACE_TYPES = ["tasca", "sandes", "cachorro", "peixe", "carne", "regional"] as const;
export type PlaceType = (typeof PLACE_TYPES)[number];

export const TYPE_LABEL: Record<PlaceType, string> = {
  tasca: "Tasca e petiscos",
  sandes: "Bifanas e sandes",
  cachorro: "Cachorrinhos e francesinhas",
  peixe: "Peixe e marisco",
  carne: "Carne e grelhados",
  regional: "Cozinha regional",
};

export const TYPE_SHORT: Record<PlaceType, string> = {
  tasca: "Tascas",
  sandes: "Sandes",
  cachorro: "Cachorrinhos",
  peixe: "Peixe",
  carne: "Carne",
  regional: "Regional",
};

export const PRICES = [1, 2] as const;
export type Price = (typeof PRICES)[number];

/** What each tier means, per person and without wine. */
export const PRICE_BAND: Record<Price, string> = {
  1: "até 12\u00a0€",
  2: "12 a 25\u00a0€",
};

/** "12–18 €", or "15 €" when both ends agree. The space before the euro sign does not break. */
export function formatPriceRange([low, high]: readonly [number, number]): string {
  return low === high ? `${low}\u00a0€` : `${low}–${high}\u00a0€`;
}

// The guide runs from Pombal in the south to the first towns across the Galician border.
const LAT_RANGE = { min: 39.5, max: 42.6 };
const LON_RANGE = { min: -9.3, max: -6.0 };

export const placeSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  name: z.string().min(1),
  /** Town, optionally followed by the parish in brackets: "Braga (Celeirós)". */
  city: z.string().min(1),
  /** Portuguese district, or "Galiza" for the houses across the border. */
  region: z.string().min(1),
  country: z.literal("Espanha").optional(),
  type: z.enum(PLACE_TYPES),
  price: z.union([z.literal(1), z.literal(2)]),
  /** Typical bill per person without wine, in whole euros, where the price audit found one. */
  priceRange: z
    .tuple([z.number().int().positive(), z.number().int().positive()])
    .refine(([low, high]) => low <= high, { message: "priceRange min must be <= max" })
    .optional(),
  lat: z.number().min(LAT_RANGE.min).max(LAT_RANGE.max),
  lon: z.number().min(LON_RANGE.min).max(LON_RANGE.max),
  /** Geocoded to the street rather than the door. */
  approx: z.literal(true).optional(),
  /** Street address, where we have one. */
  address: z.string().min(1).optional(),
  /** For tap-to-call: country code, then groups of digits, e.g. "+351 222 001 234". */
  phone: z
    .string()
    .regex(/^\+(?:351|34) \d{3} \d{3} \d{3}$/)
    .optional(),
  dishes: z.array(z.string().min(1)).min(1).max(5),
  note: z.string().min(1),
  /** Google Maps rating and review count on the `checked` date. */
  rating: z.number().min(1).max(5).optional(),
  reviews: z.number().int().positive().optional(),
  special: z.literal(true).optional(),
  cashOnly: z.literal(true).optional(),
  /** Serves lunch only: closed in the evening on every day it opens. */
  lunchOnly: z.literal(true).optional(),
  bookAhead: z.literal(true).optional(),
  /** Weekly closing day(s) in Portuguese ("Domingo", "Segunda e terça"), or "Todos os dias"
      when the hours were checked and the house opens every day. */
  closedDays: z.string().min(1).max(120).optional(),
  /** Month the entry was last verified, as YYYY-MM. */
  checked: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  sources: z.array(z.url()).min(1).optional(),
});

export type Place = z.infer<typeof placeSchema>;

export const placeListSchema = z.array(placeSchema).superRefine((places, ctx) => {
  const seen = new Set<string>();
  places.forEach((place, index) => {
    if (seen.has(place.id)) {
      ctx.addIssue({ code: "custom", message: `duplicate id "${place.id}"`, path: [index, "id"] });
    }
    seen.add(place.id);
    if ((place.rating === undefined) !== (place.reviews === undefined)) {
      ctx.addIssue({
        code: "custom",
        message: "rating and reviews must be given together",
        path: [index, "rating"],
      });
    }
    if ((place.region === "Galiza") !== (place.country === "Espanha")) {
      ctx.addIssue({
        code: "custom",
        message: 'region "Galiza" and country "Espanha" must be given together',
        path: [index, "region"],
      });
    }
  });
});

/** Town name without the parish suffix: "Braga (Celeirós)" → "Braga". */
export function townOf(place: Pick<Place, "city">): string {
  return place.city.replace(/\s*\(.*\)\s*$/, "");
}

/** "tel:+351222001234": the number as dialled, without the spacing. */
export function telHref(phone: string): string {
  return `tel:${phone.replace(/\s+/g, "")}`;
}

/** "Folga: Domingo", or "Aberto todos os dias" for a house with no closing day. */
export function scheduleLabel(closedDays: string): string {
  const everyDay = "Todos os dias";
  return closedDays.startsWith(everyDay)
    ? `Aberto todos os dias${closedDays.slice(everyDay.length)}`
    : `Folga: ${closedDays}`;
}
