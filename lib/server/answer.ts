import "server-only";
import { contextFromPath, passageFromSegment, titleFromPath, visibilityOf } from "@/lib/present";
import type { EngineSource } from "@/lib/server/engine";
import type { AnswerSource } from "@/lib/types";

export function toSources(sources: EngineSource[]): AnswerSource[] {
  return sources.map((s) => ({
    ref: s.ref,
    path: s.path,
    title: `${titleFromPath(s.path)} — ${contextFromPath(s.path)}`,
    cited: s.cited,
    visibility: visibilityOf(s.path),
    passage: passageFromSegment(s.segment),
  }));
}
