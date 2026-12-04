import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { z } from "zod";

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), "migrations");

/**
 * Applies every .sql file in db/migrations that has not run yet, in name order, each inside its
 * own transaction, and records it in schema_migrations. Returns the names it applied.
 */
export async function migrate(connectionString: string): Promise<string[]> {
  const client = new pg.Client({ connectionString });
  await client.connect();
  const applied: string[] = [];
  try {
    await client.query(
      "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    const files = (await readdir(migrationsDir)).filter((f) => f.endsWith(".sql")).sort();
    for (const file of files) {
      const done = await client.query("select 1 from schema_migrations where name = $1", [file]);
      if (done.rowCount) continue;
      const sql = await readFile(join(migrationsDir, file), "utf8");
      await client.query("begin");
      try {
        await client.query(sql);
        await client.query("insert into schema_migrations (name) values ($1)", [file]);
        await client.query("commit");
        applied.push(file);
      } catch (error) {
        await client.query("rollback");
        throw error;
      }
    }
  } finally {
    await client.end();
  }
  return applied;
}

/**
 * The same migrations as one SQL script, for pasting into a hosted SQL editor when the database
 * cannot be reached from here. It records each file in schema_migrations like `migrate` does,
 * so running the runner afterwards finds nothing left to do.
 */
export async function bundle(): Promise<string> {
  const files = (await readdir(migrationsDir)).filter((f) => f.endsWith(".sql")).sort();
  const parts = [
    "begin;",
    "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now());",
  ];
  for (const file of files) {
    parts.push(`-- ${file}`, (await readFile(join(migrationsDir, file), "utf8")).trim());
    parts.push(`insert into schema_migrations (name) values ('${file}');`);
  }
  parts.push("commit;", "");
  return parts.join("\n\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv.includes("--print")) {
  process.stdout.write(await bundle());
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const env = z.object({ DATABASE_URL: z.url() }).safeParse(process.env);
  if (!env.success) {
    console.error("DATABASE_URL is missing or is not a URL (postgres://user:password@host/db).");
    process.exit(1);
  }
  migrate(env.data.DATABASE_URL)
    .then((applied) => {
      console.log(applied.length ? `applied: ${applied.join(", ")}` : "no pending migrations");
    })
    .catch((error: unknown) => {
      console.error(error);
      process.exit(1);
    });
}
