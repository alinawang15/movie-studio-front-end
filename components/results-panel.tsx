"use client";

import { useEffect, useState } from "react";
import { api, describe } from "@/lib/client/api";
import type { FeedbackRecord, FeedbackSummary } from "@/lib/types";
import { ErrorNote, Spinner } from "@/components/bits";

const PERSONA_LABELS: Record<string, string> = { editor: "Editors", marketing: "Marketing", program_manager: "Program manager" };
const KIND_LABELS: Record<string, string> = { ask: "Ask", check: "Check a scene" };

const rate = (t: { up: number; down: number }) => (t.up + t.down ? `${Math.round((t.up / (t.up + t.down)) * 100)}%` : "—");

/** For the program manager: how the pilot is going, in numbers people can repeat. */
export default function ResultsPanel() {
  const [data, setData] = useState<{ summary: FeedbackSummary; items: FeedbackRecord[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api<{ summary: FeedbackSummary; items: FeedbackRecord[] }>("/api/feedback").then((res) => (res.ok ? setData(res.data) : setError(describe(res.error))));
  }, []);

  if (error) return <section className="panel"><ErrorNote message={error} /></section>;
  if (!data) return <section className="panel"><Spinner label="Loading pilot results…" /></section>;
  const { summary: s, items } = data;

  return (
    <section className="panel">
      <div className="upload-head">
        <h2>Pilot results</h2>
        {s.total > 0 && (
          <a className="link" href="/api/feedback?format=csv" download>
            Download as a spreadsheet
          </a>
        )}
      </div>
      <p className="muted">Every 👍 or 👎 people give an answer, with their comments. Use it in check-ins and to decide whether the pilot worked.</p>

      {s.total === 0 ? (
        <p>No feedback yet. It appears here as soon as someone rates an answer.</p>
      ) : (
        <>
          <div className="stats">
            <div className="stat"><div className="num">{rate(s)}</div><div className="lbl">of answers rated helpful</div></div>
            <div className="stat"><div className="num">{s.total}</div><div className="lbl">ratings</div></div>
            <div className="stat"><div className="num">{s.up}</div><div className="lbl">👍 helpful</div></div>
            <div className="stat"><div className="num">{s.down}</div><div className="lbl">👎 not helpful</div></div>
          </div>

          <h3>By team and by feature</h3>
          <table className="table">
            <thead>
              <tr><th>Group</th><th>Helpful</th><th>👍</th><th>👎</th></tr>
            </thead>
            <tbody>
              {Object.entries(s.byPersona).map(([k, t]) => (
                <tr key={`p-${k}`}><td>{PERSONA_LABELS[k] ?? k}</td><td>{rate(t)}</td><td>{t.up}</td><td>{t.down}</td></tr>
              ))}
              {Object.entries(s.byKind).map(([k, t]) => (
                <tr key={`k-${k}`}><td>{KIND_LABELS[k] ?? k}</td><td>{rate(t)}</td><td>{t.up}</td><td>{t.down}</td></tr>
              ))}
            </tbody>
          </table>

          <h3>Latest ratings</h3>
          <table className="table">
            <thead>
              <tr><th>When</th><th>Who</th><th>Rating</th><th>Question</th><th>Comment</th></tr>
            </thead>
            <tbody>
              {items.slice(0, 50).map((r) => (
                <tr key={r.id}>
                  <td>{new Date(r.at).toLocaleString()}</td>
                  <td>{PERSONA_LABELS[r.persona] ?? r.persona}</td>
                  <td className={r.rating === "up" ? "rating-up" : "rating-down"}>{r.rating === "up" ? "👍" : "👎"}</td>
                  <td className="clip" title={r.question}>{r.question}</td>
                  <td>{r.comment || <span className="muted">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}
