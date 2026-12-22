"use client";

import { useState } from "react";
import { api, describe } from "@/lib/client/api";
import type { AnswerResult, ChatTurn, PersonaId } from "@/lib/types";
import Answer from "@/components/answer";
import { ErrorNote, Spinner } from "@/components/bits";

type Turn = { question: string; result: AnswerResult | null; error: string | null };

const SUGGESTIONS: Record<PersonaId, string[]> = {
  editor: ["Which hand is Mara's scar on, and when did she get it?", "What happened to Elias Reyes?", "Is Old Hessa still alive in film 3?"],
  marketing: ["Which hand is Mara's scar on, and when did she get it?", "What does the Saltglass Lantern cost the person who uses it?", "What colour is the Gannet's Wake mainmast now?"],
  program_manager: ["Which hand is Mara's scar on, and when did she get it?", "What happened to Elias Reyes?", "What colour is the Gannet's Wake mainmast now?"],
};

export default function AskPanel({ persona }: { persona: PersonaId }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);

  async function ask(q: string) {
    const text = q.trim();
    if (!text || busy) return;
    const history: ChatTurn[] = turns
      .filter((t) => t.result)
      .flatMap((t) => [
        { role: "user" as const, content: t.question },
        { role: "assistant" as const, content: t.result!.answer },
      ]);
    setTurns((ts) => [...ts, { question: text, result: null, error: null }]);
    setQuestion("");
    setBusy(true);
    const res = await api<AnswerResult>("/api/ask", { body: { question: text, history } });
    setBusy(false);
    setTurns((ts) => ts.map((t, i) => (i === ts.length - 1 ? { ...t, result: res.ok ? res.data : null, error: res.ok ? null : describe(res.error) } : t)));
  }

  return (
    <section className="panel">
      <h2>Ask about the world</h2>
      <p className="muted">Answers come only from files you can see, with a numbered source for every claim.</p>

      {turns.length === 0 && (
        <div className="chips">
          {SUGGESTIONS[persona].map((s) => (
            <button key={s} className="chip" onClick={() => ask(s)}>
              {s}
            </button>
          ))}
        </div>
      )}

      <div className="thread">
        {turns.map((t, i) => (
          <div key={i} className="turn">
            <p className="question">{t.question}</p>
            {t.result && <Answer result={t.result} feedback={{ kind: "ask", question: t.question }} />}
            {t.error && <ErrorNote message={t.error} />}
            {!t.result && !t.error && <Spinner label="Reading the files…" />}
          </div>
        ))}
      </div>

      <form
        className="ask-form"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(question);
        }}
      >
        <input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={turns.length ? "Ask a follow-up…" : "Ask a question about the story, characters or timeline"} aria-label="Question" />
        <button className="primary" disabled={busy || !question.trim()}>
          Ask
        </button>
        {turns.length > 0 && (
          <button type="button" className="ghost" onClick={() => setTurns([])} disabled={busy}>
            New conversation
          </button>
        )}
      </form>
    </section>
  );
}
