import { describe, expect, it } from "vitest";
import type { Review, ReviewDraft, SuggestionDraft } from "../src/domain/community.ts";
import {
  checkReview,
  checkSuggestion,
  LIMITS,
  monthOf,
  reviewSchema,
  summarize,
} from "../src/domain/community.ts";

function makeReviewDraft(overrides: Partial<ReviewDraft> = {}): ReviewDraft {
  return {
    author: "Ana Maria",
    rating: 5,
    body: "Comida caseira, doses generosas.",
    motoParking: true,
    goodForGroups: false,
    ...overrides,
  };
}

function makeSuggestion(overrides: Partial<SuggestionDraft> = {}): SuggestionDraft {
  return {
    name: "Tasca da Esquina",
    town: "Bragança",
    why: "Comida caseira e preços justos.",
    dishes: "",
    link: "",
    contact: "",
    ...overrides,
  };
}

function makeReview(
  id: number,
  rating: number,
  motoParking: boolean,
  goodForGroups: boolean,
): Review {
  return {
    id,
    place_id: "casa-teste",
    author: "Autor",
    rating,
    body: "Uma avaliação suficientemente comprida.",
    moto_parking: motoParking,
    good_for_groups: goodForGroups,
    created_at: "2026-12-04T12:00:00Z",
  };
}

describe("checkReview", () => {
  it("normalizes whitespace, preserves paragraphs and returns snake_case columns", () => {
    const result = checkReview(
      "casa-teste",
      makeReviewDraft({
        author: "  Ana   Maria \n",
        body: "  Comi   bacalhau. \n\n Gostei   muito. \n\n\n",
        rating: 4,
        motoParking: true,
        goodForGroups: true,
      }),
    );

    expect(result).toEqual({
      ok: true,
      row: {
        place_id: "casa-teste",
        author: "Ana Maria",
        rating: 4,
        body: "Comi bacalhau.\nGostei muito.",
        moto_parking: true,
        good_for_groups: true,
      },
    });
  });

  it.each([0, 6, 2.5])("rejects an invalid rating of %s", (rating) => {
    const result = checkReview("casa-teste", makeReviewDraft({ rating }));

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.rating).toBe("Escolhe uma nota de 1 a 5.");
  });

  it("rejects an author below or above the configured limits", () => {
    const tooShort = checkReview("casa-teste", makeReviewDraft({ author: " A " }));
    const tooLong = checkReview(
      "casa-teste",
      makeReviewDraft({ author: "a".repeat(LIMITS.author.max + 1) }),
    );

    expect(tooShort.ok).toBe(false);
    expect(tooLong.ok).toBe(false);
    if (!tooShort.ok) expect(tooShort.errors.author).toBeDefined();
    if (!tooLong.ok) expect(tooLong.errors.author).toBeDefined();
  });

  it("rejects a body below or above the configured limits after tidying", () => {
    const tooShort = checkReview("casa-teste", makeReviewDraft({ body: " Bom \n\n " }));
    const tooLong = checkReview(
      "casa-teste",
      makeReviewDraft({ body: "a".repeat(LIMITS.body.max + 1) }),
    );

    expect(tooShort.ok).toBe(false);
    expect(tooLong.ok).toBe(false);
    if (!tooShort.ok) expect(tooShort.errors.body).toBeDefined();
    if (!tooLong.ok) expect(tooLong.errors.body).toBeDefined();
  });
});

describe("checkSuggestion", () => {
  it("requires a restaurant name, town and reason", () => {
    const result = checkSuggestion(makeSuggestion({ name: "", town: "", why: "" }));

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.name).toBeDefined();
      expect(result.errors.town).toBeDefined();
      expect(result.errors.why).toBeDefined();
    }
  });

  it("cleans required fields and turns blank optional fields into null", () => {
    const result = checkSuggestion(
      makeSuggestion({
        name: "  Tasca   da Esquina ",
        town: " Bragança \n",
        why: " Boa   comida. \n\n Preços   justos. ",
        dishes: "   ",
        link: "  ",
        contact: "\n ",
      }),
    );

    expect(result).toEqual({
      ok: true,
      row: {
        name: "Tasca da Esquina",
        town: "Bragança",
        why: "Boa comida.\nPreços justos.",
        dishes: null,
        link: null,
        contact: null,
      },
    });
  });

  it.each(["https://example.com/tasca", "http://example.com/tasca"])(
    "accepts an HTTP web link: %s",
    (link) => {
      expect(checkSuggestion(makeSuggestion({ link })).ok).toBe(true);
    },
  );

  it.each(["ftp://example.com/tasca", "javascript:alert(1)", "not a URL"])(
    "rejects a non-HTTP web link: %s",
    (link) => {
      const result = checkSuggestion(makeSuggestion({ link }));

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors.link).toBeDefined();
    },
  );

  it("enforces the link length limit", () => {
    const prefix = "https://example.com/";
    const atLimit = `${prefix}${"a".repeat(LIMITS.link.max - prefix.length)}`;
    const overLimit = `${atLimit}a`;

    expect(atLimit).toHaveLength(LIMITS.link.max);
    expect(checkSuggestion(makeSuggestion({ link: atLimit })).ok).toBe(true);
    const result = checkSuggestion(makeSuggestion({ link: overLimit }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.link).toBeDefined();
  });

  it("enforces every other configured text limit", () => {
    const cases = [
      { field: "name", value: "a".repeat(LIMITS.name.max + 1) },
      { field: "town", value: "a".repeat(LIMITS.town.max + 1) },
      { field: "why", value: "a".repeat(LIMITS.why.max + 1) },
      { field: "dishes", value: "a".repeat(LIMITS.dishes.max + 1) },
      { field: "contact", value: "a".repeat(LIMITS.contact.max + 1) },
    ] as const;

    for (const { field, value } of cases) {
      const result = checkSuggestion(makeSuggestion({ [field]: value }));
      expect(result.ok, field).toBe(false);
      if (!result.ok) expect(result.errors[field], field).toBeDefined();
    }
  });
});

describe("summarize", () => {
  it("returns a null average and zero counts without reviews", () => {
    expect(summarize([])).toEqual({ count: 0, average: null, motoParking: 0, goodForGroups: 0 });
  });

  it("calculates the mean and counts both facility flags", () => {
    expect(
      summarize([
        makeReview(1, 5, true, false),
        makeReview(2, 4, true, true),
        makeReview(3, 2, false, false),
      ]),
    ).toEqual({ count: 3, average: 11 / 3, motoParking: 2, goodForGroups: 1 });
  });
});

describe("monthOf", () => {
  it("formats a valid timestamp as a Portuguese UTC month and year", () => {
    expect(monthOf("2026-12-04T18:20:00+00:00")).toBe("dezembro de 2026");
  });

  it("returns an empty string for an invalid timestamp", () => {
    expect(monthOf("not-a-date")).toBe("");
  });
});

describe("reviewSchema", () => {
  it("accepts a rating of five but rejects six", () => {
    expect(reviewSchema.safeParse(makeReview(1, 5, false, false)).success).toBe(true);
    expect(reviewSchema.safeParse(makeReview(1, 6, false, false)).success).toBe(false);
  });
});
