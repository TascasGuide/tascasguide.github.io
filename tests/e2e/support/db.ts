import pg from "pg";

// Direct access to the LOCAL test database, for what a moderator does in production
// (approving a review) and for starting each run from empty tables.
const DATABASE_URL = process.env["E2E_DATABASE_URL"] ?? "postgres://app:app@localhost:5433/app";

async function run<T extends pg.QueryResultRow>(sql: string, values: unknown[] = []): Promise<T[]> {
  const host = new URL(DATABASE_URL).hostname;
  if (host !== "localhost" && host !== "127.0.0.1") {
    throw new Error(`E2E tests only write to a local database, not to ${host}`);
  }
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    return (await client.query<T>(sql, values)).rows;
  } finally {
    await client.end();
  }
}

/** Empties both tables. Also resets the hourly cap, which counts recent rows. */
export async function clearCommunity(): Promise<void> {
  await run("truncate reviews, suggestions restart identity");
}

export async function approveReviews(placeId: string): Promise<number> {
  const rows = await run(
    "update reviews set status = 'approved' where place_id = $1 and status = 'pending' returning id",
    [placeId],
  );
  return rows.length;
}

export type StoredReview = {
  place_id: string;
  author: string;
  rating: number;
  body: string;
  moto_parking: boolean;
  good_for_groups: boolean;
  status: string;
};

export async function reviewsBy(author: string): Promise<StoredReview[]> {
  return run<StoredReview>(
    "select place_id, author, rating, body, moto_parking, good_for_groups, status from reviews where author = $1 order by id",
    [author],
  );
}

export type StoredSuggestion = {
  name: string;
  town: string;
  why: string;
  dishes: string | null;
  link: string | null;
  contact: string | null;
  status: string;
};

export async function suggestionsNamed(name: string): Promise<StoredSuggestion[]> {
  return run<StoredSuggestion>(
    "select name, town, why, dishes, link, contact, status from suggestions where name = $1 order by id",
    [name],
  );
}

/** Suggestions by their contact field: a correction is named after its house, so the test's
    own contact is what tells its row apart from other runs. */
export async function suggestionsFrom(contact: string): Promise<StoredSuggestion[]> {
  return run<StoredSuggestion>(
    "select name, town, why, dishes, link, contact, status from suggestions where contact = $1 order by id",
    [contact],
  );
}
