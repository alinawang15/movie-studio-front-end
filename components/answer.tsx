"use client";

import { Fragment, useState } from "react";
import { splitCitations } from "@/lib/present";
import type { AnswerResult, AnswerSource, FeedbackKind } from "@/lib/types";
import { OpenButton, PassageView, VisibilityBadge } from "@/components/bits";
import FeedbackBar from "@/components/feedback-bar";

/**
 * An answer with each [[SRC:0001]] marker as a numbered button. Clicking one
 * highlights its source below. A marker with no matching source stays as text.
 */
export default function Answer({ result, feedback }: { result: AnswerResult; feedback?: { kind: FeedbackKind; question: string } }) {
  const [focus, setFocus] = useState<string | null>(null);
  const byRef = new Map(result.sources.map((s) => [s.ref, s]));
  const number = (ref: string) => ref.replace(/^SRC:0*/, "");
  const shown = result.sources.filter((s) => s.cited || result.sources.length <= 4);

  return (
    <div className="answer">
      <div className="answer-text">
        {splitCitations(result.answer).map((part, i) => {
          if (i % 2 === 0) return <Fragment key={i}>{part}</Fragment>;
          const s = byRef.get(part);
          if (!s) return <Fragment key={i}>[{part}]</Fragment>;
          return (
            <button key={i} className="cite" title={s.title} onClick={() => setFocus(s.ref)}>
              {number(s.ref)}
            </button>
          );
        })}
      </div>
      {feedback && <FeedbackBar kind={feedback.kind} question={feedback.question} result={result} />}
      {shown.length > 0 && (
        <ol className="sources">
          {shown.map((s) => (
            <SourceItem key={s.ref} s={s} n={number(s.ref)} focused={focus === s.ref} />
          ))}
        </ol>
      )}
    </div>
  );
}

function SourceItem({ s, n, focused }: { s: AnswerSource; n: string; focused: boolean }) {
  return (
    <li className={focused ? "source focused" : "source"} ref={(el) => void (focused && el?.scrollIntoView({ block: "nearest", behavior: "smooth" }))}>
      <div className="source-head">
        <span className="cite static">{n}</span>
        <strong>{s.title}</strong>
        <VisibilityBadge v={s.visibility} />
        <OpenButton path={s.path} />
      </div>
      {s.passage && <PassageView p={s.passage} />}
    </li>
  );
}
