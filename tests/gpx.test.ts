import { describe, expect, it } from "vitest";
import { gpxFileName, toGpx } from "../src/domain/gpx.ts";

const twoPoints = [
  { name: "Casa A", desc: "Almoço caseiro", lat: 41.1234567, lon: -8.5 },
  { name: "Casa B", lat: 41.2, lon: -8.4 },
];

const occurrences = (text: string, tag: string): number => text.split(tag).length - 1;

describe("toGpx", () => {
  it("writes points as waypoints and, by default, as a route", () => {
    const gpx = toGpx({ name: "Passeio do Minho", points: twoPoints });

    expect(gpx.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<gpx ')).toBe(true);
    expect(gpx.endsWith("</gpx>\n")).toBe(true);
    expect(gpx).toContain("<metadata><name>Passeio do Minho</name></metadata>");
    expect(occurrences(gpx, "<wpt ")).toBe(2);
    expect(occurrences(gpx, "<rte>")).toBe(1);
    expect(occurrences(gpx, "<rtept ")).toBe(2);
    expect(occurrences(gpx, "<trk>")).toBe(0);
    expect(gpx).toContain('<wpt lat="41.123457" lon="-8.500000">');
    expect(gpx).toContain("<name>Casa A</name><desc>Almoço caseiro</desc><sym>Restaurant</sym>");
    expect(gpx).toContain("<name>Casa B</name><sym>Restaurant</sym>");
  });

  it("omits the route when asRoute is false", () => {
    const gpx = toGpx({ name: "Casas", points: twoPoints, asRoute: false });

    expect(occurrences(gpx, "<wpt ")).toBe(2);
    expect(gpx).not.toContain("<rte>");
    expect(gpx).not.toContain("<rtept ");
  });

  it("does not write a route for a single point", () => {
    const gpx = toGpx({ name: "Uma casa", points: [twoPoints[0]].filter((p) => p !== undefined) });

    expect(occurrences(gpx, "<wpt ")).toBe(1);
    expect(gpx).not.toContain("<rte>");
  });

  it("writes every supplied track point", () => {
    const track = [
      { lat: 41, lon: -8 },
      { lat: 41.1, lon: -8.1 },
      { lat: 41.2, lon: -8.2 },
    ];
    const gpx = toGpx({ name: "Estrada", points: twoPoints, track });

    expect(occurrences(gpx, "<trk>")).toBe(1);
    expect(occurrences(gpx, "<trkseg>")).toBe(1);
    expect(occurrences(gpx, "<trkpt ")).toBe(3);
    expect(gpx).toContain('<trkpt lat="41.200000" lon="-8.200000"/>');
  });

  it("escapes all XML metacharacters in names and descriptions", () => {
    const special = `A & <B> "C" 'D'`;
    const escaped = "A &amp; &lt;B&gt; &quot;C&quot; &apos;D&apos;";
    const gpx = toGpx({
      name: special,
      points: [{ name: special, desc: special, lat: 41, lon: -8 }],
      asRoute: false,
    });

    expect(gpx).toContain(`<metadata><name>${escaped}</name></metadata>`);
    expect(gpx).toContain(`<name>${escaped}</name><desc>${escaped}</desc>`);
    expect(gpx).not.toContain(special);
  });
});

describe("gpxFileName", () => {
  it("strips accents and turns spaces and arrows into dashes", () => {
    expect(gpxFileName("N222 Régua → Pinhão")).toBe("n222-regua-pinhao.gpx");
  });

  it("uses a fallback for an empty or entirely non-alphanumeric title", () => {
    expect(gpxFileName("")).toBe("tascas-do-norte.gpx");
    expect(gpxFileName(" → *** ")).toBe("tascas-do-norte.gpx");
  });

  it("caps the slug at sixty characters and always adds the GPX extension", () => {
    const fileName = gpxFileName("a".repeat(100));

    expect(fileName).toBe(`${"a".repeat(60)}.gpx`);
    expect(fileName).toHaveLength(64);
    expect(fileName.endsWith(".gpx")).toBe(true);
  });
});
