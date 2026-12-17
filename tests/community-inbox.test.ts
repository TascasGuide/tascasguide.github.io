import { describe, expect, it } from "vitest";
import {
  extractMarkers,
  formatReviewIssue,
  formatSuggestionIssue,
  reviewMarker,
  suggestionMarker,
} from "../scripts/community-inbox.ts";

const suggestion = {
  id: 7,
  name: "Tasca do Zé",
  town: "Braga",
  why: "Boa e barata\n@alguem <img src=x> ~~~ fim",
  dishes: "Rojões",
  link: "https://example.com/ze",
  created_at: "2026-12-10T09:00:00Z",
};

describe("community inbox issues", () => {
  it("drafts a new-place issue with a marker and fenced visitor text", () => {
    const draft = formatSuggestionIssue(suggestion);

    expect(draft.title).toBe("[Tasca] Tasca do Zé (Braga)");
    expect(draft.labels).toEqual(["new-place"]);
    expect(draft.body).toContain(suggestionMarker(7));
    expect(draft.body).toContain("~~~text\nBoa e barata\n@alguem <img src=x> ~ ~ ~ fim\n~~~");
    expect(draft.body).toContain("2026-12-10");
  });

  it("files a correction as a data fix", () => {
    const draft = formatSuggestionIssue({
      ...suggestion,
      name: "Correção · Tasca do Zé",
      why: "Fechou",
    });

    expect(draft.title).toBe("[Correção] Tasca do Zé (Braga)");
    expect(draft.labels).toEqual(["data-fix"]);
  });

  it("drafts a moderation issue for a pending review", () => {
    const draft = formatReviewIssue({
      id: 3,
      place_id: "bem-haja-nelas",
      author: "Ana\nMaria",
      rating: 5,
      body: "Muito bom",
      moto_parking: true,
      good_for_groups: false,
      created_at: "2026-12-11T10:00:00Z",
    });

    expect(draft.title).toBe("[Opinião] bem-haja-nelas (5/5 — Ana Maria)");
    expect(draft.labels).toEqual(["community"]);
    expect(draft.body).toContain(reviewMarker(3));
    expect(draft.body).toContain("Bom estacionamento para motas");
    expect(draft.body).not.toContain("Bom para grupos");
  });

  it("finds the markers of items already filed", () => {
    const found = extractMarkers([
      `texto\n${suggestionMarker(7)}`,
      null,
      undefined,
      `${reviewMarker(3)} e ${suggestionMarker(12)}`,
      "<!-- supabase-suggestion-id: abc -->",
    ]);

    expect([...found].sort()).toEqual(
      [reviewMarker(3), suggestionMarker(7), suggestionMarker(12)].sort(),
    );
  });
});
