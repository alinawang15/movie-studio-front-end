import { engine } from "@/lib/server/engine";
import { toSources } from "@/lib/server/answer";
import { badRequest, readBody, str, withUser } from "@/lib/server/http";
import type { ChatTurn } from "@/lib/types";

/**
 * POST /api/ask { question, history }
 * One answer with citations, from the files the user can read. Engine keeps no
 * conversation, so the browser sends the earlier turns back each time.
 */
export async function POST(request: Request) {
  const body = await readBody<{ question: string; history: ChatTurn[] }>(request);
  const question = str(body.question);
  if (!question) return badRequest("Type a question.");
  const history = (Array.isArray(body.history) ? body.history : [])
    .filter((t) => (t?.role === "user" || t?.role === "assistant") && typeof t.content === "string")
    .slice(-16)
    .map((t) => ({ role: t.role, content: t.content.slice(0, 32_000) }));

  return withUser("answer that", async (user) => {
    const res = await engine.answer({ query: question, history, principals: user.principals, sources: "all", include: ["highlight"] });
    return Response.json({ answer: res.answer, sources: toSources(res.sources) });
  });
}
