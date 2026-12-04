import { clearCommunity } from "./db.ts";

/** Checks the local stack is up and starts the run with empty review tables. */
export default async function globalSetup(): Promise<void> {
  const base = process.env["E2E_BASE_URL"] ?? "http://localhost:8080";
  const page = await fetch(base).catch(() => null);
  if (!page?.ok) {
    throw new Error(`The guide is not answering at ${base}. Run: docker compose up --build -d`);
  }
  if (process.env["E2E_SKIP_DB"] !== "1") await clearCommunity();
}
