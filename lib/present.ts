/** Plain-language labels for paths, rules and passages. Safe for client and server. */
import { governingRule } from "@/lib/access.mjs";
import { ACCESS_RULES, GROUPS } from "@/lib/config.mjs";
import type { Passage, Visibility } from "@/lib/types";

/** "draft-v4.txt" → "Draft v4"; the film folder is shown separately. */
export function titleFromPath(path: string): string {
  const name = path.split("/").pop() ?? path;
  let base = name.replace(/\.[a-z0-9]+$/i, "");
  // Uploads end in a short random suffix that keeps paths unique; people don't need to see it.
  if (path.includes("/uploads/")) base = base.replace(/-[0-9a-f]{6}$/, "");
  base = base.replace(/[-_]+/g, " ").trim();
  return base.charAt(0).toUpperCase() + base.slice(1);
}

/** "/shared/films/saltglass-2-ember-tide/x.txt" → "Saltglass 2 · Ember tide" */
export function contextFromPath(path: string): string {
  const all = path.split("/").filter(Boolean).slice(1, -1);
  const parts = all.filter((p) => p !== "uploads" && p !== "general");
  if (!parts.length && all.includes("uploads")) return "Uploads";
  const film = parts.find((p) => /^saltglass-\d/.test(p));
  if (film) {
    const [, n, rest] = film.match(/^saltglass-(\d+)-?(.*)$/) ?? [];
    return `Saltglass ${n}${rest ? ` · ${rest.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase())}` : ""}`;
  }
  return parts.length ? parts.map((p) => p.replace(/-/g, " ")).join(" · ") : "Series";
}

/** Who can read a path under the pilot's intended rules. */
export function visibilityOf(path: string): Visibility {
  const rule = governingRule(ACCESS_RULES, path) as { folder?: string; readers: string[] } | null;
  const readers = rule?.readers ?? [];
  const ed = readers.includes(GROUPS.editors), mk = readers.includes(GROUPS.marketing);
  const folder = rule?.folder ?? "/";
  if (ed && mk) return { folder, label: "Editors and marketing", tone: "shared" };
  if (ed) return { folder, label: "Editors only", tone: "editorial" };
  if (mk) return { folder, label: "Marketing only", tone: "marketing" };
  return { folder, label: "Nobody", tone: "none" };
}

function clock(seconds: number): string {
  const s = Math.floor(seconds), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
}

/** Turns one of Engine's typed matched segments into text plus a position. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function passageFromSegment(seg: any): Passage | null {
  if (!seg) return null;
  const transcript = Array.isArray(seg.transcript) ? seg.transcript.map((t: { text: string }) => t.text).join(" ") : "";
  const text = String(seg.highlight ?? seg.text ?? transcript ?? "").trim();
  let where: string | null = null;
  if (typeof seg.start_seconds === "number") where = `At ${clock(seg.start_seconds)}`;
  else if (typeof seg.start_page === "number") where = `Page ${seg.start_page}`;
  else if (typeof seg.start_line === "number") where = `Line ${seg.start_line}`;
  return text || where ? { text, where } : null;
}

/** Splits an answer around its [[SRC:0001]] markers: odd items are the refs. */
export function splitCitations(answer: string): string[] {
  return answer.split(/\[\[(SRC:\d+)\]\]/g);
}
