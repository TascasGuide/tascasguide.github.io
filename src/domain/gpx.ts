import type { LatLon } from "./geo.ts";

export interface GpxPoint extends LatLon {
  name: string;
  desc?: string;
}

export interface GpxDoc {
  name: string;
  /** Stops, in order. Always written as waypoints (points of interest). */
  points: readonly GpxPoint[];
  /**
   * Also write the stops as a route for the GPS unit to ride through in order. Leave it off
   * when the stops are options along a road rather than an itinerary.
   */
  asRoute?: boolean;
  /** The exact line of a road, when we have it. Written as a track. */
  track?: readonly LatLon[];
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

const coords = (p: LatLon): string => `lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}"`;

function pointBody(p: GpxPoint): string {
  const desc = p.desc ? `<desc>${escapeXml(p.desc)}</desc>` : "";
  return `<name>${escapeXml(p.name)}</name>${desc}`;
}

/**
 * GPX 1.1, the format Garmin, TomTom Rider, Calimoto, Kurviger and OsmAnd all import. In an
 * itinerary the stops go in twice on purpose: as waypoints (points of interest) and as a route
 * (the order to ride them).
 */
export function toGpx(doc: GpxDoc): string {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="Tascas do Norte" xmlns="http://www.topografix.com/GPX/1/1">',
    `  <metadata><name>${escapeXml(doc.name)}</name></metadata>`,
  ];
  for (const p of doc.points) {
    lines.push(`  <wpt ${coords(p)}>${pointBody(p)}<sym>Restaurant</sym></wpt>`);
  }
  if (doc.asRoute !== false && doc.points.length > 1) {
    lines.push(`  <rte><name>${escapeXml(doc.name)}</name>`);
    for (const p of doc.points) lines.push(`    <rtept ${coords(p)}>${pointBody(p)}</rtept>`);
    lines.push("  </rte>");
  }
  if (doc.track && doc.track.length > 1) {
    lines.push(`  <trk><name>${escapeXml(doc.name)}</name><trkseg>`);
    for (const p of doc.track) lines.push(`    <trkpt ${coords(p)}/>`);
    lines.push("  </trkseg></trk>");
  }
  lines.push("</gpx>", "");
  return lines.join("\n");
}

/** "N222 Régua → Pinhão" → "n222-regua-pinhao.gpx". */
export function gpxFileName(title: string): string {
  const slug = title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${slug || "tascas-do-norte"}.gpx`;
}
