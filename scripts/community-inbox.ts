/**
 * Syncs unmoderated Supabase community submissions (`suggestions` with status='new' and
 * `reviews` with status='pending') into GitHub Issues for triage.
 *
 * Privacy: `suggestions.contact` is NEVER requested from Supabase or written to GitHub Issues.
 * Deduplication: each created issue embeds a hidden marker (`<!-- supabase-suggestion-id: N -->`
 * or `<!-- supabase-review-id: N -->`); existing open or closed issues with that marker are skipped.
 */

export interface SuggestionItem {
  id: number;
  name: string;
  town: string;
  why: string;
  dishes: string | null;
  link: string | null;
  created_at: string;
}

export interface ReviewItem {
  id: number;
  place_id: string;
  author: string;
  rating: number;
  body: string;
  moto_parking: boolean;
  good_for_groups: boolean;
  created_at: string;
}

export interface IssueDraft {
  title: string;
  body: string;
  labels: string[];
  marker: string;
}

const CORRECTION_PREFIX = "Correção · ";
const SITE_URL = "https://tascasguide.github.io";

/** Wrap untrusted visitor text in a tilde code fence so HTML, links, and @mentions cannot execute. */
function safeBlock(text: string): string {
  const cleaned = text.replaceAll("\r\n", "\n").replaceAll("~~~", "~ ~ ~").trim();
  return `~~~text\n${cleaned}\n~~~`;
}

/** Single-line plain text safe for titles and metadata bullets. */
function oneLine(text: string): string {
  return text
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isoDate(timestamp: string): string {
  return timestamp.slice(0, 10);
}

export function suggestionMarker(id: number): string {
  return `<!-- supabase-suggestion-id: ${id} -->`;
}

export function reviewMarker(id: number): string {
  return `<!-- supabase-review-id: ${id} -->`;
}

export function formatSuggestionIssue(row: SuggestionItem): IssueDraft {
  const marker = suggestionMarker(row.id);
  const isCorrection = row.name.startsWith(CORRECTION_PREFIX);
  const cleanName = oneLine(isCorrection ? row.name.slice(CORRECTION_PREFIX.length) : row.name);
  const cleanTown = oneLine(row.town);

  if (isCorrection) {
    const lines = [
      `Relatório enviado pelo guia em **${isoDate(row.created_at)}** (Supabase \`suggestions.id = ${row.id}\`).`,
      "",
      `- **Casa**: \`${cleanName}\``,
      `- **Localidade**: \`${cleanTown}\``,
      "",
      "### Detalhes",
      safeBlock(row.why),
      "",
      "### Como resolver",
      "- Verifica os factos contra fontes reais seguindo `AGENTS.md`.",
      "- Atualiza ou remove a entrada em `src/data/places.json` (e verifica `src/data/routes.ts` se fechou).",
      `- Depois de tratado, atualiza \`status\` em Supabase (\`update suggestions set status = 'added' where id = ${row.id};\`).`,
      "",
      "_Nota: qualquer contacto privado enviado pelo visitante permanece apenas no Supabase._",
      "",
      marker,
    ];
    return {
      title: `[Correção] ${cleanName} (${cleanTown})`,
      body: lines.join("\n"),
      labels: ["data-fix"],
      marker,
    };
  }

  const lines = [
    `Sugestão enviada pelo guia em **${isoDate(row.created_at)}** (Supabase \`suggestions.id = ${row.id}\`).`,
    "",
    `- **Casa**: \`${cleanName}\``,
    `- **Localidade**: \`${cleanTown}\``,
  ];
  if (row.dishes) lines.push(`- **Pratos**: \`${oneLine(row.dishes)}\``);
  if (row.link) lines.push(`- **Link**: ${oneLine(row.link)}`);
  lines.push(
    "",
    "### Porque merece entrar no guia",
    safeBlock(row.why),
    "",
    "### Como contribuir (humanos ou agentes de IA)",
    "- Lê `AGENTS.md` e verifica existência, estado aberto (2025–2026), morada, coordenadas, preço, telefone, folgas e fontes.",
    "- Se cumprir os critérios editoriais, adiciona a casa a `src/data/places.json` e corre `pnpm lint && pnpm typecheck && pnpm test && pnpm build`.",
    `- Depois de tratado, atualiza \`status\` em Supabase (\`update suggestions set status = 'added' where id = ${row.id};\` ou \`'declined'\`).`,
    "",
    "_Nota: qualquer contacto privado enviado pelo visitante permanece apenas no Supabase._",
    "",
    marker,
  );

  return {
    title: `[Tasca] ${cleanName} (${cleanTown})`,
    body: lines.join("\n"),
    labels: ["new-place"],
    marker,
  };
}

export function formatReviewIssue(row: ReviewItem): IssueDraft {
  const marker = reviewMarker(row.id);
  const author = oneLine(row.author);
  const placeId = oneLine(row.place_id);
  const flags: string[] = [];
  if (row.moto_parking) flags.push("Bom estacionamento para motas");
  if (row.good_for_groups) flags.push("Bom para grupos");

  const lines = [
    `Opinião pendente de moderação enviada em **${isoDate(row.created_at)}** (Supabase \`reviews.id = ${row.id}\`).`,
    "",
    `- **Casa**: [\`${placeId}\`](${SITE_URL}/#/casa/${encodeURIComponent(placeId)})`,
    `- **Autor**: \`${author}\``,
    `- **Nota**: ${row.rating}/5`,
    ...(flags.length > 0 ? [`- **Sinais**: ${flags.join(", ")}`] : []),
    "",
    "### Texto",
    safeBlock(row.body),
    "",
    "### Moderação (Supabase)",
    "```sql",
    `update reviews set status = 'approved' where id = ${row.id}; -- ou 'rejected'`,
    "```",
    "",
    marker,
  ];

  return {
    title: `[Opinião] ${placeId} (${row.rating}/5 — ${author})`,
    body: lines.join("\n"),
    labels: ["community"],
    marker,
  };
}

export function extractMarkers(bodies: readonly (string | null | undefined)[]): Set<string> {
  const found = new Set<string>();
  const re = /<!-- supabase-(?:suggestion|review)-id: \d+ -->/g;
  for (const body of bodies) {
    if (!body) continue;
    for (const match of body.matchAll(re)) {
      found.add(match[0]);
    }
  }
  return found;
}

function supabaseHeaders(secretKey: string): Record<string, string> {
  const headers: Record<string, string> = { apikey: secretKey };
  if (secretKey.startsWith("eyJ")) {
    headers["Authorization"] = `Bearer ${secretKey}`;
  }
  return headers;
}

async function fetchJson<T>(url: string, headers: Record<string, string>): Promise<T> {
  const res = await fetch(url, { headers });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`GET ${url} failed (${res.status}): ${body.slice(0, 300)}`);
  }
  return (await res.json()) as T;
}

async function listExistingIssueBodies(repo: string, token: string): Promise<string[]> {
  const bodies: string[] = [];
  for (let page = 1; page <= 10; page += 1) {
    const url = `https://api.github.com/repos/${repo}/issues?state=all&per_page=100&page=${page}`;
    const items = await fetchJson<Array<{ body?: string | null; pull_request?: unknown }>>(url, {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    });
    for (const item of items) {
      if (item.pull_request !== undefined) continue;
      if (typeof item.body === "string") bodies.push(item.body);
    }
    if (items.length < 100) break;
  }
  return bodies;
}

async function createIssue(repo: string, token: string, draft: IssueDraft): Promise<string> {
  const res = await fetch(`https://api.github.com/repos/${repo}/issues`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    body: JSON.stringify({
      title: draft.title,
      body: draft.body,
      labels: draft.labels,
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`POST issue "${draft.title}" failed (${res.status}): ${text.slice(0, 300)}`);
  }
  const created = (await res.json()) as { html_url: string };
  return created.html_url;
}

async function main(): Promise<void> {
  const communityUrl = process.env["VITE_COMMUNITY_URL"]?.replace(/\/+$/, "");
  const secretKey = process.env["SUPABASE_SECRET_KEY"]?.trim();
  const githubToken = process.env["GITHUB_TOKEN"]?.trim();
  const repo = process.env["GITHUB_REPOSITORY"]?.trim();
  const dryRun = process.env["DRY_RUN"] === "1";

  if (!communityUrl || !secretKey) {
    console.log(
      "SUPABASE_SECRET_KEY or VITE_COMMUNITY_URL not set; skipping community inbox sync.",
    );
    return;
  }
  if (!dryRun && (!githubToken || !repo)) {
    throw new Error("GITHUB_TOKEN and GITHUB_REPOSITORY are required unless DRY_RUN=1.");
  }

  const sbHeaders = supabaseHeaders(secretKey);
  const [suggestions, reviews] = await Promise.all([
    fetchJson<SuggestionItem[]>(
      `${communityUrl}/suggestions?select=id,name,town,why,dishes,link,created_at&status=eq.new&order=id.asc`,
      sbHeaders,
    ),
    fetchJson<ReviewItem[]>(
      `${communityUrl}/reviews?select=id,place_id,author,rating,body,moto_parking,good_for_groups,created_at&status=eq.pending&order=id.asc`,
      sbHeaders,
    ),
  ]);

  const drafts: IssueDraft[] = [
    ...suggestions.map(formatSuggestionIssue),
    ...reviews.map(formatReviewIssue),
  ];

  console.log(
    `Found ${suggestions.length} new suggestion(s) and ${reviews.length} pending review(s).`,
  );
  if (drafts.length === 0) return;

  const existingMarkers =
    githubToken && repo
      ? extractMarkers(await listExistingIssueBodies(repo, githubToken))
      : new Set<string>();

  let createdCount = 0;
  for (const draft of drafts) {
    if (existingMarkers.has(draft.marker)) {
      console.log(`Skipping already-tracked item: ${draft.marker}`);
      continue;
    }
    if (dryRun) {
      console.log(`[DRY_RUN] Would create issue: ${draft.title} (${draft.labels.join(", ")})`);
      continue;
    }
    const url = await createIssue(repo!, githubToken!, draft);
    console.log(`Created issue: ${url}`);
    createdCount += 1;
  }

  console.log(`Done. Created ${createdCount} new issue(s).`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
}
