"use client";

import { useState } from "react";
import { api, describe } from "@/lib/client/api";
import type { AnswerResult, FeedbackKind } from "@/lib/types";

/**
 * "Was this helpful?" under an answer. A thumb opens an optional comment;
 * the rating is saved when the person sends or skips the comment.
 */
export default function FeedbackBar({ kind, question, result }: { kind: FeedbackKind; question: string; result: AnswerResult }) {
  const [rating, setRating] = useState<"up" | "down" | null>(null);
  const [comment, setComment] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);

  async function send(withComment: boolean) {
    if (!rating) return;
    setState("saving");
    setError(null);
    const res = await api("/api/feedback", {
      body: {
        kind,
        rating,
        comment: withComment ? comment : "",
        question,
        answer: result.answer,
        sources: result.sources.map((s) => s.path),
      },
    });
    if (res.ok) setState("saved");
    else {
      setState("idle");
      setError(describe(res.error));
    }
  }

  if (state === "saved") return <p className="feedback muted small">Thanks. Your feedback goes to the pilot team.</p>;

  return (
    <div className="feedback">
      <span className="muted small">Was this helpful?</span>
      <button className={rating === "up" ? "thumb on" : "thumb"} aria-pressed={rating === "up"} onClick={() => setRating("up")} aria-label="Yes, helpful">
        👍
      </button>
      <button className={rating === "down" ? "thumb on" : "thumb"} aria-pressed={rating === "down"} onClick={() => setRating("down")} aria-label="No, not helpful">
        👎
      </button>
      {rating && (
        <div className="feedback-more">
          <input
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            maxLength={1000}
            placeholder={rating === "up" ? "What helped? (optional)" : "What was wrong or missing? (optional)"}
            aria-label="Comment"
          />
          <button className="primary" onClick={() => send(true)} disabled={state === "saving"}>
            Send
          </button>
          {!comment && (
            <button className="ghost" onClick={() => send(false)} disabled={state === "saving"}>
              Skip comment
            </button>
          )}
        </div>
      )}
      {error && <span className="error-inline">{error}</span>}
    </div>
  );
}
