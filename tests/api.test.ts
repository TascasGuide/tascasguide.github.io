import { afterEach, describe, expect, it, vi } from "vitest";
import { failureText, headersFor, readConfig, reviewsUrl } from "../src/api/community.ts";
import { parseSpots, searchUrl } from "../src/api/geocode.ts";
import { ApiError, kindOfStatus, request } from "../src/api/http.ts";
import { parseRoute, routeUrl } from "../src/api/routing.ts";

const from = { lat: 41.14961, lon: -8.61099 };
const to = { lat: 41.5454, lon: -8.42651 };

function stubFetch(response: Response): ReturnType<typeof vi.fn<typeof fetch>> {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("HTTP failures", () => {
  it.each([
    [429, "busy"],
    [400, "rejected"],
    [404, "rejected"],
    [499, "rejected"],
    [500, "broken"],
    [503, "broken"],
  ] as const)("maps status %i to %s", (status, kind) => {
    expect(kindOfStatus(status)).toBe(kind);
  });
});

describe("request", () => {
  it("parses a JSON response body", async () => {
    const fetchMock = stubFetch(
      new Response(JSON.stringify({ answer: 42, items: ["a"] }), { status: 200 }),
    );

    await expect(request("https://api.example.test/data")).resolves.toEqual({
      answer: 42,
      items: ["a"],
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://api.example.test/data");
  });

  it("returns null for an empty response body", async () => {
    stubFetch(new Response(null, { status: 204 }));

    await expect(request("https://api.example.test/empty")).resolves.toBeNull();
  });

  it.each([
    [429, "busy"],
    [403, "rejected"],
    [500, "broken"],
  ] as const)("throws the right ApiError kind for HTTP %i: %s", async (status, kind) => {
    stubFetch(new Response("", { status }));

    const promise = request("https://api.example.test/failure");
    await expect(promise).rejects.toBeInstanceOf(ApiError);
    await expect(promise).rejects.toMatchObject({ kind });
  });

  it("classifies a rejected fetch as offline", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new TypeError("network down"));
    vi.stubGlobal("fetch", fetchMock);

    await expect(request("https://api.example.test/offline")).rejects.toMatchObject({
      name: "ApiError",
      kind: "offline",
    });
  });

  it("classifies a non-JSON success response as broken", async () => {
    stubFetch(new Response("plain text, not JSON", { status: 200 }));

    await expect(request("https://api.example.test/broken")).rejects.toMatchObject({
      name: "ApiError",
      kind: "broken",
    });
  });
});

describe("motorcycle routing API", () => {
  it("encodes motorcycle costing, coordinates and no motorway use for back roads", () => {
    const url = new URL(routeUrl(from, to, true));
    const query: unknown = JSON.parse(url.searchParams.get("json") ?? "null");

    expect(url.hostname).toBe("valhalla1.openstreetmap.de");
    expect(url.pathname).toBe("/route");
    expect(query).toEqual({
      locations: [
        { lat: 41.14961, lon: -8.61099 },
        { lat: 41.5454, lon: -8.42651 },
      ],
      costing: "motorcycle",
      costing_options: { motorcycle: { use_highways: 0, use_tolls: 0 } },
      units: "kilometers",
      directions_type: "none",
    });
  });

  it("leaves motorway preferences empty when back roads are disabled", () => {
    const url = new URL(routeUrl(from, to, false));
    const query: unknown = JSON.parse(url.searchParams.get("json") ?? "null");

    expect(query).toMatchObject({ costing: "motorcycle", costing_options: { motorcycle: {} } });
  });

  it("parses a valid route and converts seconds to minutes", () => {
    const ride = parseRoute({
      trip: {
        summary: { length: 12.5, time: 750 },
        legs: [{ shape: "_p~iF~ps|U_ulLnnqC_mqNvxq`@" }],
      },
    });

    expect(ride.routed).toBe(true);
    expect(ride.km).toBe(12.5);
    expect(ride.minutes).toBe(12.5);
    expect(ride.path).toEqual([
      { lat: 3.85, lon: -12.02 },
      { lat: 4.07, lon: -12.095 },
      { lat: 4.3252, lon: -12.6453 },
    ]);
  });

  it("throws a broken ApiError for a malformed payload", () => {
    let thrown: unknown;
    try {
      parseRoute({ trip: { summary: { length: 0, time: 60 }, legs: [] } });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(ApiError);
    expect(thrown).toMatchObject({ kind: "broken" });
  });
});

describe("town search API", () => {
  it("builds the query with the Iberian bounding box and all three layers", () => {
    const url = new URL(searchUrl("Bragança centro"));

    expect(url.hostname).toBe("photon.komoot.io");
    expect(url.pathname).toBe("/api/");
    expect(url.searchParams.get("q")).toBe("Bragança centro");
    expect(url.searchParams.get("limit")).toBe("6");
    expect(url.searchParams.get("bbox")).toBe("-10.5,35.5,4.5,44.5");
    expect(url.searchParams.getAll("layer")).toEqual(["city", "district", "locality"]);
  });

  it("labels spots, adds the Spanish country suffix and drops unusable rows", () => {
    const mirandela = {
      geometry: { coordinates: [-7.17748, 41.48962] },
      properties: { name: "Mirandela", county: "Bragança", countrycode: "PT" },
    };
    const spots = parseSpots({
      features: [
        mirandela,
        {
          geometry: { coordinates: [-8.65, 42.05] },
          properties: { name: "Tui", state: "Pontevedra", countrycode: "es" },
        },
        mirandela,
        { geometry: { coordinates: [-8, 41] }, properties: { county: "Porto" } },
        { geometry: { coordinates: [2.35, 48.85] }, properties: { name: "Paris" } },
      ],
    });

    expect(spots).toEqual([
      { name: "Mirandela, Bragança", lat: 41.48962, lon: -7.17748 },
      { name: "Tui, Pontevedra, Espanha", lat: 42.05, lon: -8.65 },
    ]);
  });

  it("returns an empty list for garbage payloads", () => {
    expect(parseSpots(null)).toEqual([]);
    expect(parseSpots({ features: "not-an-array" })).toEqual([]);
    expect(parseSpots({ features: [{ unexpected: true }] })).toEqual([]);
  });
});

describe("community API configuration and URLs", () => {
  it("rejects unset, blank and non-HTTP endpoint configuration", () => {
    expect(readConfig({})).toBeNull();
    expect(readConfig({ VITE_COMMUNITY_URL: "  " })).toBeNull();
    expect(readConfig({ VITE_COMMUNITY_URL: "ftp://example.com/rest" })).toBeNull();
    expect(readConfig({ VITE_COMMUNITY_URL: "//example.com/rest" })).toBeNull();
  });

  it("trims the endpoint's trailing slashes and the API key", () => {
    expect(
      readConfig({
        VITE_COMMUNITY_URL: "  https://db.example.test/rest///  ",
        VITE_COMMUNITY_KEY: "  secret-key \n",
      }),
    ).toEqual({ url: "https://db.example.test/rest", key: "secret-key" });
  });

  it("omits authentication headers without a key", () => {
    expect(headersFor("", false)).toEqual({ Accept: "application/json" });
    expect(headersFor("", true)).toEqual({
      Accept: "application/json",
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    });
  });

  it("adds authentication and write headers when required", () => {
    expect(headersFor("secret", true)).toEqual({
      Accept: "application/json",
      apikey: "secret",
      Authorization: "Bearer secret",
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    });
  });

  it("builds the approved-reviews query with an explicit public column list", () => {
    const url = new URL(reviewsUrl("https://db.example.test/rest", "casa-teste"));

    expect(url.pathname).toBe("/rest/reviews");
    expect(url.searchParams.get("place_id")).toBe("eq.casa-teste");
    expect(url.searchParams.get("order")).toBe("created_at.desc");
    expect(url.searchParams.get("limit")).toBe("50");
    expect(url.searchParams.get("select")).toBe(
      "id,place_id,author,rating,body,moto_parking,good_for_groups,created_at",
    );
    expect(url.searchParams.get("select")).not.toContain("status");
  });

  it("has a distinct, non-empty Portuguese sentence for every failure kind", () => {
    const messages = (["offline", "busy", "rejected", "broken"] as const).map((kind) =>
      failureText(new ApiError(kind, "test")),
    );

    expect(new Set(messages).size).toBe(4);
    for (const message of messages) {
      expect(message.trim().length).toBeGreaterThan(20);
      expect(message.endsWith(".")).toBe(true);
    }
    expect(failureText(new Error("other"))).toBe(failureText(new ApiError("broken", "test")));
  });
});
