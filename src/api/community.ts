import type { Review, ReviewRow, SuggestionRow } from "../domain/community.ts";
import { reviewListSchema } from "../domain/community.ts";
import { ApiError, request } from "./http.ts";

/**
 * Reviews and suggestions live in a small Postgres database behind PostgREST (Supabase's REST
 * API is PostgREST, and so is the local one in docker-compose.yml). The guide talks to it
 * directly: row-level security in the database decides what an anonymous visitor may do.
 */
export interface CommunityConfig {
  url: string;
  key: string;
}

export function readConfig(env: {
  VITE_COMMUNITY_URL?: string | undefined;
  VITE_COMMUNITY_KEY?: string | undefined;
}): CommunityConfig | null {
  const url = (env.VITE_COMMUNITY_URL ?? "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\//.test(url)) return null;
  return { url, key: (env.VITE_COMMUNITY_KEY ?? "").trim() };
}

const config = readConfig(import.meta.env);

/** False when the guide was built without a reviews API: the forms are then left out. */
export const communityEnabled = config !== null;

export function headersFor(key: string, write: boolean): Record<string, string> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (key !== "") {
    headers.apikey = key;
    headers.Authorization = `Bearer ${key}`;
  }
  if (write) {
    headers["Content-Type"] = "application/json";
    // Anonymous visitors may insert but not read back what is awaiting moderation.
    headers.Prefer = "return=minimal";
  }
  return headers;
}

export function reviewsUrl(base: string, placeId: string): string {
  const params = new URLSearchParams({
    select: "id,place_id,author,rating,body,moto_parking,good_for_groups,created_at",
    place_id: `eq.${placeId}`,
    order: "created_at.desc",
    limit: "50",
  });
  return `${base}/reviews?${params.toString()}`;
}

function need(): CommunityConfig {
  if (!config) throw new ApiError("broken", "community API is not configured");
  return config;
}

export async function fetchReviews(placeId: string, signal?: AbortSignal): Promise<Review[]> {
  const { url, key } = need();
  const json = await request(
    reviewsUrl(url, placeId),
    signal ? { headers: headersFor(key, false), signal } : { headers: headersFor(key, false) },
  );
  const parsed = reviewListSchema.safeParse(json);
  if (!parsed.success) throw new ApiError("broken", "unexpected reviews payload");
  return parsed.data;
}

async function insert(table: "reviews" | "suggestions", row: object): Promise<void> {
  const { url, key } = need();
  await request(`${url}/${table}`, {
    method: "POST",
    headers: headersFor(key, true),
    body: JSON.stringify(row),
  });
}

export const sendReview = (row: ReviewRow): Promise<void> => insert("reviews", row);
export const sendSuggestion = (row: SuggestionRow): Promise<void> => insert("suggestions", row);

/** What to tell the person when sending failed. */
export function failureText(error: unknown): string {
  const kind = error instanceof ApiError ? error.kind : "broken";
  switch (kind) {
    case "offline":
      return "Sem ligação. O que escreveste continua aqui: tenta de novo quando tiveres rede.";
    case "busy":
      return "Recebemos muitas mensagens na última hora. Tenta outra vez daqui a pouco.";
    case "rejected":
      return "O servidor não aceitou a mensagem. Revê o texto e tenta de novo.";
    case "broken":
      return "Algo falhou do nosso lado. Tenta outra vez daqui a pouco.";
  }
}
