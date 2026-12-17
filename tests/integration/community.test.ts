import { randomBytes } from "node:crypto";
import pg from "pg";
import type { Client, QueryResultRow } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migrate } from "../../db/migrate.ts";

interface ReviewInput {
  place_id: string;
  author: string;
  rating: number;
  body: string;
  moto_parking: boolean;
  good_for_groups: boolean;
}

interface SuggestionInput {
  name: string;
  town: string;
  why: string;
  dishes: string | null;
  link: string | null;
  contact: string | null;
}

interface IdRow extends QueryResultRow {
  id: string;
}

interface StatusRow extends QueryResultRow {
  status: string;
}

interface MigrationRow extends QueryResultRow {
  name: string;
}

interface PublicReviewRow extends QueryResultRow {
  id: string;
  place_id: string;
  author: string;
  rating: number;
  body: string;
  moto_parking: boolean;
  good_for_groups: boolean;
  created_at: Date;
}

const databaseUrl = process.env.DATABASE_URL;
const defaultReview: ReviewInput = {
  place_id: "casa-teste",
  author: "Ana",
  rating: 5,
  body: "Uma refeição muito boa.",
  moto_parking: false,
  good_for_groups: true,
};
const defaultSuggestion: SuggestionInput = {
  name: "Tasca Nova",
  town: "Braga",
  why: "Uma sugestão com comida excelente.",
  dishes: null,
  link: null,
  contact: null,
};

const EXPECTED_MIGRATIONS = ["0001_community.sql", "0002_service_role_grants.sql"];

let admin: Client | undefined;
let owner: Client | undefined;
let visitor: Client | undefined;
let testDatabaseName = "";
let testConnectionString = "";
let appliedMigrations: string[] = [];

function requireOwner(): Client {
  if (owner === undefined) throw new Error("The owner client was not initialized");
  return owner;
}

function requireVisitor(): Client {
  if (visitor === undefined) throw new Error("The visitor client was not initialized");
  return visitor;
}

function postgresErrorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
  const code = error.code;
  return typeof code === "string" ? code : undefined;
}

async function rejectedCode(query: Promise<unknown>): Promise<string | undefined> {
  try {
    await query;
    return undefined;
  } catch (error: unknown) {
    const code = postgresErrorCode(error);
    if (code === undefined) throw error;
    return code;
  }
}

async function expectCode(query: Promise<unknown>, expected: string): Promise<void> {
  expect(await rejectedCode(query)).toBe(expected);
}

async function insertReview(
  client: Client,
  overrides: Partial<ReviewInput> = {},
): Promise<pg.QueryResult> {
  const review = { ...defaultReview, ...overrides };
  return client.query(
    `insert into reviews
      (place_id, author, rating, body, moto_parking, good_for_groups)
     values ($1, $2, $3, $4, $5, $6)`,
    [
      review.place_id,
      review.author,
      review.rating,
      review.body,
      review.moto_parking,
      review.good_for_groups,
    ],
  );
}

async function insertOwnedReview(status: "pending" | "approved" | "rejected"): Promise<string> {
  const result = await requireOwner().query<IdRow>(
    `insert into reviews
      (place_id, author, rating, body, moto_parking, good_for_groups, status)
     values ($1, $2, $3, $4, $5, $6, $7)
     returning id`,
    [
      defaultReview.place_id,
      defaultReview.author,
      defaultReview.rating,
      defaultReview.body,
      defaultReview.moto_parking,
      defaultReview.good_for_groups,
      status,
    ],
  );
  const row = result.rows[0];
  if (row === undefined) throw new Error("The owner review insert returned no id");
  return row.id;
}

async function insertSuggestion(
  client: Client,
  overrides: Partial<SuggestionInput> = {},
): Promise<pg.QueryResult> {
  const suggestion = { ...defaultSuggestion, ...overrides };
  return client.query(
    `insert into suggestions (name, town, why, dishes, link, contact)
     values ($1, $2, $3, $4, $5, $6)`,
    [
      suggestion.name,
      suggestion.town,
      suggestion.why,
      suggestion.dishes,
      suggestion.link,
      suggestion.contact,
    ],
  );
}

describe.skipIf(!process.env.DATABASE_URL)("community SQL migration integration", () => {
  beforeAll(async () => {
    if (databaseUrl === undefined) throw new Error("DATABASE_URL is required for this suite");

    admin = new pg.Client({ connectionString: databaseUrl });
    await admin.connect();

    testDatabaseName = `tascas_test_${randomBytes(8).toString("hex")}`;
    await admin.query(`create database "${testDatabaseName}"`);

    const testUrl = new URL(databaseUrl);
    testUrl.pathname = `/${testDatabaseName}`;
    testConnectionString = testUrl.toString();
    appliedMigrations = await migrate(testConnectionString);

    owner = new pg.Client({ connectionString: testConnectionString });
    await owner.connect();
    visitor = new pg.Client({ connectionString: testConnectionString });
    await visitor.connect();
    await visitor.query("set role anon");
  });

  afterAll(async () => {
    await Promise.allSettled([visitor?.end(), owner?.end()]);
    try {
      if (admin !== undefined && testDatabaseName !== "") {
        await admin.query(`drop database if exists "${testDatabaseName}" with (force)`);
      }
    } finally {
      if (admin !== undefined) await admin.end();
    }
  });

  beforeEach(async () => {
    await requireOwner().query("truncate reviews, suggestions restart identity");
  });

  describe("migration runner", () => {
    it("applies every migration once and records each schema_migrations row", async () => {
      expect(appliedMigrations).toEqual(EXPECTED_MIGRATIONS);
      expect(await migrate(testConnectionString)).toEqual([]);

      const result = await requireOwner().query<MigrationRow>(
        "select name from schema_migrations order by name",
      );
      expect(result.rows.map((row) => row.name)).toEqual(EXPECTED_MIGRATIONS);
    });
  });

  describe("reviews as anon", () => {
    it("accepts a visitor review and leaves it pending", async () => {
      const result = await insertReview(requireVisitor());
      expect(result.rowCount).toBe(1);

      const rows = await requireOwner().query<StatusRow>("select status from reviews");
      expect(rows.rows.map((row) => row.status)).toEqual(["pending"]);
    });

    it("does not allow visitors to set status or created_at", async () => {
      const statements = [
        `insert into reviews
          (place_id, author, rating, body, moto_parking, good_for_groups, status)
         values ('casa-teste', 'Ana', 5, 'Uma refeição muito boa.', false, false, 'approved')`,
        `insert into reviews
          (place_id, author, rating, body, moto_parking, good_for_groups, created_at)
         values ('casa-teste', 'Ana', 5, 'Uma refeição muito boa.', false, false, now())`,
      ];

      for (const statement of statements) {
        await expectCode(requireVisitor().query(statement), "42501");
      }
    });

    // An explicit id is refused by the identity column itself (428C9) before the missing
    // column grant would be (42501). Either way the visitor cannot choose it.
    it("rejects explicit ids with the actual identity error and inserts no row", async () => {
      await expectCode(
        requireVisitor().query(
          `insert into reviews
            (id, place_id, author, rating, body, moto_parking, good_for_groups)
           values (1, 'casa-teste', 'Ana', 5, 'Uma refeição muito boa.', false, false)`,
        ),
        "428C9",
      );
      const rows = await requireOwner().query("select id from reviews");
      expect(rows.rows).toHaveLength(0);
    });

    it("shows only approved rows through the granted columns", async () => {
      await insertOwnedReview("pending");
      await insertOwnedReview("rejected");
      const approvedId = await insertOwnedReview("approved");

      const result = await requireVisitor().query<PublicReviewRow>(
        `select id, place_id, author, rating, body, moto_parking, good_for_groups, created_at
         from reviews order by id`,
      );
      expect(result.rows.map((row) => row.id)).toEqual([approvedId]);
      expect(result.rows[0]?.place_id).toBe(defaultReview.place_id);
    });

    it("rejects selecting status or every column", async () => {
      await expectCode(requireVisitor().query("select status from reviews"), "42501");
      await expectCode(requireVisitor().query("select * from reviews"), "42501");
    });

    it("rejects update, delete, and truncate even for approved rows", async () => {
      const id = await insertOwnedReview("approved");

      await expectCode(
        requireVisitor().query("update reviews set author = $1 where id = $2", ["Novo Nome", id]),
        "42501",
      );
      await expectCode(requireVisitor().query("delete from reviews where id = $1", [id]), "42501");
      await expectCode(requireVisitor().query("truncate reviews"), "42501");
    });

    it("enforces review check constraints", async () => {
      const invalidReviews: Array<{ description: string; overrides: Partial<ReviewInput> }> = [
        { description: "rating 0", overrides: { rating: 0 } },
        { description: "rating 6", overrides: { rating: 6 } },
        { description: "one-character author", overrides: { author: "A" } },
        { description: "41-character author", overrides: { author: "a".repeat(41) } },
        { description: "spaces-only author", overrides: { author: "   " } },
        { description: "short body", overrides: { body: "short" } },
        { description: "long body", overrides: { body: "x".repeat(1001) } },
        { description: "uppercase place id", overrides: { place_id: "Casa-Teste" } },
        { description: "place id with spaces", overrides: { place_id: "casa teste" } },
        { description: "leading-dash place id", overrides: { place_id: "-casa-teste" } },
        { description: "long place id", overrides: { place_id: "a".repeat(121) } },
      ];

      for (const { description, overrides } of invalidReviews) {
        expect(await rejectedCode(insertReview(requireVisitor(), overrides)), description).toBe(
          "23514",
        );
      }
    });

    it("accepts review constraint boundary values", async () => {
      const validReviews: ReviewInput[] = [
        { ...defaultReview, rating: 1 },
        { ...defaultReview, rating: 5 },
        { ...defaultReview, author: "Ab" },
        { ...defaultReview, author: "a".repeat(40) },
        { ...defaultReview, body: "x".repeat(10) },
        { ...defaultReview, body: "x".repeat(1000) },
      ];

      for (const review of validReviews) {
        expect((await insertReview(requireVisitor(), review)).rowCount).toBe(1);
      }
      const count = await requireOwner().query<{ count: string } & QueryResultRow>(
        "select count(*) as count from reviews",
      );
      expect(count.rows[0]?.count).toBe(String(validReviews.length));
    });

    it("rejects insert returning id because the pending row is not visible", async () => {
      await expectCode(
        requireVisitor().query<IdRow>(
          `insert into reviews
            (place_id, author, rating, body, moto_parking, good_for_groups)
           values ($1, $2, $3, $4, $5, $6)
           returning id`,
          [
            defaultReview.place_id,
            defaultReview.author,
            defaultReview.rating,
            defaultReview.body,
            defaultReview.moto_parking,
            defaultReview.good_for_groups,
          ],
        ),
        "42501",
      );
      const rows = await requireOwner().query("select id from reviews");
      expect(rows.rows).toHaveLength(0);
    });
  });

  describe("suggestions as anon", () => {
    it("accepts required, optional, and NULL fields and leaves suggestions new", async () => {
      expect(
        (
          await insertSuggestion(requireVisitor(), {
            dishes: "Petiscos",
            link: "http://example.com/tasca",
            contact: "owner@example.com",
          })
        ).rowCount,
      ).toBe(1);
      expect(
        (
          await requireVisitor().query(
            `insert into suggestions (name, town, why)
             values ('Tasca Sem Opcionais', 'Guimarães', 'Uma sugestão sem campos opcionais.')`,
          )
        ).rowCount,
      ).toBe(1);
      expect((await insertSuggestion(requireVisitor())).rowCount).toBe(1);

      const rows = await requireOwner().query<StatusRow>(
        "select status from suggestions order by id",
      );
      expect(rows.rows.map((row) => row.status)).toEqual(["new", "new", "new"]);
    });

    it("does not allow selecting, updating, deleting, or setting status", async () => {
      await requireOwner().query(
        `insert into suggestions (name, town, why)
         values ('Tasca Existente', 'Braga', 'Uma sugestão para testar permissões.')`,
      );

      await expectCode(requireVisitor().query("select name from suggestions"), "42501");
      await expectCode(requireVisitor().query("select contact from suggestions"), "42501");
      await expectCode(requireVisitor().query("select * from suggestions"), "42501");
      await expectCode(
        requireVisitor().query("update suggestions set name = $1", ["Nome Novo"]),
        "42501",
      );
      await expectCode(requireVisitor().query("delete from suggestions"), "42501");
      await expectCode(
        requireVisitor().query(
          `insert into suggestions (name, town, why, status)
           values ('Tasca Nova', 'Braga', 'Uma sugestão com estado escolhido.', 'added')`,
        ),
        "42501",
      );
    });

    it("enforces suggestion check constraints", async () => {
      const invalidSuggestions: Array<{
        description: string;
        overrides: Partial<SuggestionInput>;
      }> = [
        { description: "one-character name", overrides: { name: "A" } },
        { description: "81-character name", overrides: { name: "a".repeat(81) } },
        { description: "one-character town", overrides: { town: "B" } },
        { description: "81-character town", overrides: { town: "b".repeat(81) } },
        { description: "short why", overrides: { why: "short" } },
        { description: "long why", overrides: { why: "x".repeat(1001) } },
        { description: "non-http link", overrides: { link: "ftp://example.com" } },
        { description: "long link", overrides: { link: `https://${"a".repeat(294)}` } },
        { description: "long contact", overrides: { contact: "c".repeat(121) } },
        { description: "long dishes", overrides: { dishes: "d".repeat(201) } },
      ];

      for (const { description, overrides } of invalidSuggestions) {
        expect(await rejectedCode(insertSuggestion(requireVisitor(), overrides)), description).toBe(
          "23514",
        );
      }
    });

    it("accepts suggestion boundaries and NULL optional fields", async () => {
      const atBoundaries: SuggestionInput = {
        name: "Ab",
        town: "Cd",
        why: "x".repeat(10),
        dishes: "d".repeat(200),
        link: `https://${"a".repeat(292)}`,
        contact: "c".repeat(120),
      };
      expect((await insertSuggestion(requireVisitor(), atBoundaries)).rowCount).toBe(1);
      expect(
        (
          await insertSuggestion(requireVisitor(), {
            name: "a".repeat(80),
            town: "b".repeat(80),
            why: "x".repeat(1000),
          })
        ).rowCount,
      ).toBe(1);
    });
  });

  describe("other database objects", () => {
    it("keeps schema_migrations away from visitors", async () => {
      await expectCode(requireVisitor().query("select name from schema_migrations"), "42501");
    });

    it("keeps schema_migrations closed even where the host grants visitors every table", async () => {
      // Supabase's default privileges hand its API roles all rights on tables in "public".
      // Row-level security with no policy must still leave the table empty and read-only to them.
      const owner = requireOwner();
      await owner.query("grant all on schema_migrations to anon");
      try {
        const seen = await requireVisitor().query("select name from schema_migrations");
        expect(seen.rows).toHaveLength(0);
        await expectCode(
          requireVisitor().query("insert into schema_migrations (name) values ('9999_fake.sql')"),
          "42501",
        );
        const removed = await requireVisitor().query("delete from schema_migrations");
        expect(removed.rowCount).toBe(0);
      } finally {
        await owner.query("revoke all on schema_migrations from anon");
      }
      const kept = await owner.query("select name from schema_migrations");
      expect(kept.rows).toHaveLength(EXPECTED_MIGRATIONS.length);
    });

    it("does not allow anon to create tables in public", async () => {
      const tableName = `anon_create_${randomBytes(4).toString("hex")}`;
      await expectCode(requireVisitor().query(`create table ${tableName} (id integer)`), "42501");
    });
  });

  describe("hourly submission caps", () => {
    it("allows 40 reviews, rejects the 41st, and ignores rows older than an hour", async () => {
      await requireOwner().query("truncate reviews restart identity");
      for (let index = 0; index < 39; index += 1) {
        expect((await insertReview(requireVisitor())).rowCount).toBe(1);
      }
      expect((await insertReview(requireVisitor())).rowCount).toBe(1);
      await expectCode(insertReview(requireVisitor()), "PT429");

      await requireOwner().query("update reviews set created_at = now() - interval '2 hours'");
      expect((await insertReview(requireVisitor())).rowCount).toBe(1);
    });

    it("counts pending and rejected reviews even though anon cannot see them", async () => {
      await requireOwner().query(
        `insert into reviews (place_id, author, rating, body, status)
         select 'place-' || g, 'Owner', 5, 'This review is hidden from visitors.',
                case when g % 2 = 0 then 'rejected' else 'pending' end
         from generate_series(1, 40) as g`,
      );

      const visible = await requireVisitor().query<PublicReviewRow>(
        `select id, place_id, author, rating, body, moto_parking, good_for_groups, created_at
         from reviews`,
      );
      expect(visible.rows).toHaveLength(0);
      await expectCode(insertReview(requireVisitor()), "PT429");
    });

    it("allows 20 suggestions, rejects the 21st, and ignores old rows", async () => {
      await requireOwner().query("truncate suggestions restart identity");
      for (let index = 0; index < 19; index += 1) {
        expect((await insertSuggestion(requireVisitor())).rowCount).toBe(1);
      }
      expect((await insertSuggestion(requireVisitor())).rowCount).toBe(1);
      await expectCode(insertSuggestion(requireVisitor()), "PT429");

      await requireOwner().query("update suggestions set created_at = now() - interval '2 hours'");
      expect((await insertSuggestion(requireVisitor())).rowCount).toBe(1);
    });
  });
});
