import { allFeedback, saveFeedback } from "@/lib/server/feedback-store";
import { badRequest, errorResponse, readBody, str, withUser } from "@/lib/server/http";
import type { FeedbackKind, FeedbackRecord, FeedbackSummary } from "@/lib/types";

/** POST /api/feedback { kind, rating, comment?, question, answer, sources } */
export async function POST(request: Request) {
  const body = await readBody<{ kind: string; rating: string; comment: string; question: string; answer: string; sources: unknown }>(request);
  const kind: FeedbackKind | null = body.kind === "check" ? "check" : body.kind === "ask" ? "ask" : null;
  const rating = body.rating === "up" || body.rating === "down" ? body.rating : null;
  if (!kind || !rating) return badRequest("Pick thumbs up or thumbs down.");
  const sources = Array.isArray(body.sources)
    ? body.sources.filter((s): s is string => typeof s === "string").slice(0, 20).map((s) => s.slice(0, 1024))
    : [];

  return withUser("save your feedback", async (user) => {
    const saved = await saveFeedback({
      persona: user.persona, // from the session, never from the request
      kind,
      rating,
      comment: str(body.comment, 1000),
      question: str(body.question, 2000),
      answer: str(body.answer, 4000),
      sources,
    });
    return Response.json({ id: saved.id }, { status: 201 });
  });
}

const csvCell = (v: string) => `"${v.replace(/"/g, '""')}"`;

/**
 * GET /api/feedback (program manager only) → { summary, items }, newest first.
 * GET /api/feedback?format=csv → the same rows as a spreadsheet download.
 */
export async function GET(request: Request) {
  return withUser("load the feedback", async (user) => {
    if (user.persona !== "program_manager") return errorResponse(403, { code: "forbidden", message: "Only the program manager can see pilot results." });
    const items = (await allFeedback()).reverse();

    if (new URL(request.url).searchParams.get("format") === "csv") {
      const header = ["When", "Person", "Where", "Rating", "Comment", "Question", "Answer", "Sources"];
      const rows = items.map((r) => [r.at, r.persona, r.kind, r.rating, r.comment, r.question, r.answer, r.sources.join("; ")]);
      const csv = [header, ...rows].map((row) => row.map((c) => csvCell(String(c))).join(",")).join("\r\n");
      return new Response("﻿" + csv, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="pilot-feedback-${new Date().toISOString().slice(0, 10)}.csv"`,
        },
      });
    }

    const tally = (key: (r: FeedbackRecord) => string) =>
      items.reduce<Record<string, { up: number; down: number }>>((acc, r) => {
        const k = key(r);
        acc[k] ??= { up: 0, down: 0 };
        acc[k][r.rating]++;
        return acc;
      }, {});
    const summary: FeedbackSummary = {
      total: items.length,
      up: items.filter((r) => r.rating === "up").length,
      down: items.filter((r) => r.rating === "down").length,
      byPersona: tally((r) => r.persona),
      byKind: tally((r) => r.kind),
    };
    return Response.json({ summary, items: items.slice(0, 200) });
  });
}
