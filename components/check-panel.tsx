"use client";

import { useState } from "react";
import { api, describe } from "@/lib/client/api";
import type { AnswerResult } from "@/lib/types";
import Answer from "@/components/answer";
import { ErrorNote, Spinner } from "@/components/bits";

/** Written for this screen, not taken from any file, so every persona may see it. */
const EXAMPLE = `INT. GANNET'S WAKE — DECK — NIGHT

Mara grips the wheel with her scarred right hand. Above her, both pale masts creak in the wind.

On the cliff, Old Hessa swings a lantern from the lighthouse door.

                    MARA
          My mother would have loved this sea.
          I can still see her face, every line of it.`;

export default function CheckPanel() {
  const [scene, setScene] = useState("");
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [checked, setChecked] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function check() {
    setBusy(true);
    setError(null);
    setResult(null);
    const res = await api<AnswerResult>("/api/check-scene", { body: { scene } });
    setBusy(false);
    if (res.ok) {
      setResult(res.data);
      setChecked(scene);
    } else setError(describe(res.error));
  }

  return (
    <section className="panel">
      <h2>Check a scene against canon</h2>
      <p className="muted">
        Paste a new scene, a synopsis or a line of marketing copy. It is compared with the released films and the series bible only. Drafts never count as canon.
      </p>
      <textarea value={scene} onChange={(e) => setScene(e.target.value)} rows={12} placeholder="Paste a scene here" aria-label="Scene to check" />
      <div className="row">
        <button className="primary" onClick={check} disabled={busy || scene.trim().length < 20}>
          Check against canon
        </button>
        <button className="ghost" onClick={() => setScene(EXAMPLE)} disabled={busy}>
          Try an example
        </button>
      </div>
      {busy && <Spinner label="Comparing with canon…" />}
      {error && <ErrorNote message={error} />}
      {result && <Answer result={result} feedback={{ kind: "check", question: checked }} />}
    </section>
  );
}
