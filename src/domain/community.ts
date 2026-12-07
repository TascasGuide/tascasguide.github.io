import { z } from "zod";

/** Limits enforced again by the database; see db/migrations. */
export const LIMITS = {
  author: { min: 2, max: 40 },
  body: { min: 10, max: 1000 },
  name: { min: 2, max: 80 },
  town: { min: 2, max: 80 },
  why: { min: 10, max: 1000 },
  dishes: { max: 200 },
  link: { max: 300 },
  contact: { max: 120 },
} as const;

/* ---------- Reviews ---------- */

/** An approved review, as the API returns it. */
export const reviewSchema = z.object({
  id: z.number().int(),
  place_id: z.string(),
  author: z.string(),
  rating: z.number().int().min(1).max(5),
  body: z.string(),
  moto_parking: z.boolean(),
  good_for_groups: z.boolean(),
  created_at: z.string(),
});

export type Review = z.infer<typeof reviewSchema>;
export const reviewListSchema = z.array(reviewSchema);

/** What the form holds while the person types. A rating of 0 means "not chosen yet". */
export interface ReviewDraft {
  author: string;
  rating: number;
  body: string;
  motoParking: boolean;
  goodForGroups: boolean;
}

export const EMPTY_REVIEW: ReviewDraft = {
  author: "",
  rating: 0,
  body: "",
  motoParking: false,
  goodForGroups: false,
};

/** The row we send: column names as in the database. */
export interface ReviewRow {
  place_id: string;
  author: string;
  rating: number;
  body: string;
  moto_parking: boolean;
  good_for_groups: boolean;
}

export type Checked<Row, Field extends string> =
  { ok: true; row: Row } | { ok: false; errors: Partial<Record<Field, string>> };

const squeeze = (text: string): string => text.replace(/\s+/g, " ").trim();
/** Keeps paragraph breaks, drops everything else that is only spacing. */
const tidy = (text: string): string => text.split(/\n+/).map(squeeze).filter(Boolean).join("\n");

export function checkReview(
  placeId: string,
  draft: ReviewDraft,
): Checked<ReviewRow, "author" | "rating" | "body"> {
  const author = squeeze(draft.author);
  const body = tidy(draft.body);
  const errors: Partial<Record<"author" | "rating" | "body", string>> = {};
  if (author.length < LIMITS.author.min) errors.author = "Diz-nos como te chamas (ou uma alcunha).";
  else if (author.length > LIMITS.author.max) {
    errors.author = `O nome não pode passar de ${LIMITS.author.max} letras.`;
  }
  if (!Number.isInteger(draft.rating) || draft.rating < 1 || draft.rating > 5) {
    errors.rating = "Escolhe uma nota de 1 a 5.";
  }
  if (body.length < LIMITS.body.min) errors.body = "Conta um pouco mais: o que comeste, como foi.";
  else if (body.length > LIMITS.body.max) {
    errors.body = `O texto não pode passar de ${LIMITS.body.max} caracteres.`;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    row: {
      place_id: placeId,
      author,
      rating: draft.rating,
      body,
      moto_parking: draft.motoParking,
      good_for_groups: draft.goodForGroups,
    },
  };
}

export interface ReviewSummary {
  count: number;
  /** Mean rating, or null when there are no reviews. */
  average: number | null;
  motoParking: number;
  goodForGroups: number;
}

export function summarize(reviews: readonly Review[]): ReviewSummary {
  const count = reviews.length;
  return {
    count,
    average: count === 0 ? null : reviews.reduce((sum, r) => sum + r.rating, 0) / count,
    motoParking: reviews.filter((r) => r.moto_parking).length,
    goodForGroups: reviews.filter((r) => r.good_for_groups).length,
  };
}

/* ---------- Suggestions ---------- */

export interface SuggestionDraft {
  name: string;
  town: string;
  why: string;
  dishes: string;
  link: string;
  contact: string;
}

export const EMPTY_SUGGESTION: SuggestionDraft = {
  name: "",
  town: "",
  why: "",
  dishes: "",
  link: "",
  contact: "",
};

export interface SuggestionRow {
  name: string;
  town: string;
  why: string;
  dishes: string | null;
  link: string | null;
  contact: string | null;
}

type SuggestionField = "name" | "town" | "why" | "dishes" | "link" | "contact";

function isWebLink(text: string): boolean {
  try {
    const url = new URL(text);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export function checkSuggestion(draft: SuggestionDraft): Checked<SuggestionRow, SuggestionField> {
  const name = squeeze(draft.name);
  const town = squeeze(draft.town);
  const why = tidy(draft.why);
  const dishes = squeeze(draft.dishes);
  const link = draft.link.trim();
  const contact = squeeze(draft.contact);
  const errors: Partial<Record<SuggestionField, string>> = {};

  if (name.length < LIMITS.name.min) errors.name = "Falta o nome da casa.";
  else if (name.length > LIMITS.name.max) errors.name = "O nome é demasiado comprido.";
  if (town.length < LIMITS.town.min) errors.town = "Diz-nos em que terra fica.";
  else if (town.length > LIMITS.town.max) errors.town = "O nome da terra é demasiado comprido.";
  if (why.length < LIMITS.why.min) errors.why = "Conta porque merece entrar no guia.";
  else if (why.length > LIMITS.why.max) {
    errors.why = `O texto não pode passar de ${LIMITS.why.max} caracteres.`;
  }
  if (dishes.length > LIMITS.dishes.max) errors.dishes = "Lista demasiado comprida.";
  if (link !== "" && (link.length > LIMITS.link.max || !isWebLink(link))) {
    errors.link = "O link tem de começar por https://";
  }
  if (contact.length > LIMITS.contact.max) errors.contact = "Contacto demasiado comprido.";

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    row: {
      name,
      town,
      why,
      dishes: dishes === "" ? null : dishes,
      link: link === "" ? null : link,
      contact: contact === "" ? null : contact,
    },
  };
}

/* ---------- Corrections: "Assinalar erro ou fecho" ---------- */

/** What is wrong with a house's entry. The empty string means "not chosen yet". */
export const CORRECTION_KINDS = ["closed", "moved", "price", "map", "other"] as const;
export type CorrectionKind = (typeof CORRECTION_KINDS)[number];

export const CORRECTION_LABEL: Record<CorrectionKind, string> = {
  closed: "Fechou de vez",
  moved: "Mudou de morada ou de nome",
  price: "O preço já não é este",
  map: "O ponto no mapa está errado",
  other: "Outra coisa",
};

export interface CorrectionDraft {
  kind: CorrectionKind | "";
  detail: string;
  contact: string;
}

export const EMPTY_CORRECTION: CorrectionDraft = { kind: "", detail: "", contact: "" };

/** Longest the free text may be, so the whole message fits the suggestions table. */
export const CORRECTION_DETAIL_MAX = 800;

function isCorrectionKind(value: string): value is CorrectionKind {
  return (CORRECTION_KINDS as readonly string[]).includes(value);
}

/**
 * A report that a house's entry is wrong travels as a suggestion, so it needs no table of its
 * own: the name says it is a correction and for which house, and the text ends with the id.
 */
export function checkCorrection(
  place: { id: string; name: string; city: string },
  draft: CorrectionDraft,
): Checked<SuggestionRow, "kind" | "detail" | "contact"> {
  const kind = draft.kind;
  const detail = tidy(draft.detail);
  const contact = squeeze(draft.contact);
  const errors: Partial<Record<"kind" | "detail" | "contact", string>> = {};

  if (!isCorrectionKind(kind)) errors.kind = "Escolhe o que está errado.";
  else if (kind === "other" && detail.length < 10) {
    errors.detail = "Conta o que está errado, em duas linhas.";
  }
  if (detail.length > CORRECTION_DETAIL_MAX) {
    errors.detail = `O texto não pode passar de ${CORRECTION_DETAIL_MAX} caracteres.`;
  }
  if (contact.length > LIMITS.contact.max) errors.contact = "Contacto demasiado comprido.";
  if (Object.keys(errors).length > 0 || !isCorrectionKind(kind)) return { ok: false, errors };

  const sentence = `${CORRECTION_LABEL[kind]}.`;
  const tail = `Ficha: ${place.id}`;
  // The kind and the id always fit; the person's text gives way if the three together would not.
  const room = LIMITS.why.max - sentence.length - tail.length - 2;
  const clipped = detail.length > room ? `${detail.slice(0, room - 1).trimEnd()}…` : detail;
  const why = [sentence, clipped, tail].filter(Boolean).join("\n");

  return {
    ok: true,
    row: {
      name: `Correção · ${place.name}`.slice(0, LIMITS.name.max),
      town: place.city.slice(0, LIMITS.town.max),
      why,
      dishes: null,
      link: null,
      contact: contact === "" ? null : contact,
    },
  };
}

/** "2026-12-04T18:20:00+00:00" → "dezembro de 2026". */
export function monthOf(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("pt-PT", { month: "long", year: "numeric", timeZone: "UTC" });
}
