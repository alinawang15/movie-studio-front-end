import { engine } from "@/lib/server/engine";
import { toSources } from "@/lib/server/answer";
import { badRequest, readBody, str, withUser } from "@/lib/server/http";

const INSTRUCTIONS = `You are a continuity editor for a film franchise. The user gives you a new scene or piece of copy.
Compare it only against the established canon in the sources.
List every contradiction as a separate bullet: what the new text says, what canon says, and a citation.
Then list facts that are consistent and worth keeping, briefly.
If you find no contradictions, say so plainly. Do not invent canon that is not in the sources.`;

/**
 * POST /api/check-scene { scene }
 * Checks a new scene against released canon only: /shared/ holds the released
 * films and the series bible. Drafts never count as canon.
 */
export async function POST(request: Request) {
  const body = await readBody<{ scene: string }>(request);
  const scene = str(body.scene, 30_000);
  if (scene.length < 20) return badRequest("Paste a scene or a few lines of copy to check.");

  return withUser("check that scene", async (user) => {
    const res = await engine.answer({
      query: `Check this against canon:\n\n${scene}`,
      instructions: INSTRUCTIONS,
      paths: { include: ["/shared/"] },
      principals: user.principals,
      sources: "all",
      include: ["highlight"],
      effort: "medium",
    });
    return Response.json({ answer: res.answer, sources: toSources(res.sources) });
  });
}
