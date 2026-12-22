import { contextFromPath, passageFromSegment, titleFromPath, visibilityOf } from "@/lib/present";
import { engine, type Filter } from "@/lib/server/engine";
import { badRequest, readBody, str, withUser } from "@/lib/server/http";
import type { Passage, SearchHit } from "@/lib/types";

/**
 * POST /api/search { query, mode, film?, kind? }
 * Searches with the signed-in user's reader labels. Results include the
 * matched passages and who can read each file.
 */
export async function POST(request: Request) {
  const body = await readBody<{ query: string; mode: string; film: string; kind: string }>(request);
  const query = str(body.query);
  if (!query) return badRequest("Type something to search for.");
  const mode = body.mode === "keyword" ? "keyword" : "hybrid";
  const clauses: Filter[] = [];
  if (str(body.film)) clauses.push({ field: "metadata.film", op: "eq", value: str(body.film) });
  if (str(body.kind)) clauses.push({ field: "metadata.kind", op: "eq", value: str(body.kind) });

  return withUser("search", async (user) => {
    const res = await engine.search({
      query,
      mode,
      principals: user.principals,
      limit: 20,
      include: ["highlight"],
      ...(clauses.length ? { filter: clauses.length === 1 ? clauses[0] : { and: clauses } } : {}),
    });
    const results: SearchHit[] = res.results.map((r) => ({
      path: r.path,
      title: `${titleFromPath(r.path)} — ${contextFromPath(r.path)}`,
      contentType: r.content_type,
      visibility: visibilityOf(r.path),
      passages: r.matched_segments.map(passageFromSegment).filter((p): p is Passage => Boolean(p)),
    }));
    return Response.json({ results, warnings: res.warnings });
  });
}
