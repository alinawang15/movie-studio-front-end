"use client";

import { useEffect, useState } from "react";
import { api, describe } from "@/lib/client/api";
import type { LibraryFile, SearchHit } from "@/lib/types";
import { ErrorNote, OpenButton, PassageView, Spinner, VisibilityBadge } from "@/components/bits";

const KIND_LABELS: Record<string, string> = {
  bible: "Series bible",
  script: "Scripts",
  editor_notes: "Editor notes",
  campaign_brief: "Campaign briefs",
  trailer_cut_list: "Trailer cut lists",
};
export const kindLabel = (k: string) => KIND_LABELS[k] ?? k.replace(/_/g, " ");
export const filmLabel = (f: string) => (f === "series" ? "Whole series" : f.replace(/^saltglass-/, "Saltglass "));

export default function SearchPanel() {
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"hybrid" | "keyword">("hybrid");
  const [film, setFilm] = useState("");
  const [kind, setKind] = useState("");
  const [options, setOptions] = useState<{ films: string[]; kinds: string[] }>({ films: [], kinds: [] });
  const [results, setResults] = useState<SearchHit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Filter choices come from the user's own library, so they never name a film or type they can't see.
  useEffect(() => {
    void api<{ files: LibraryFile[] }>("/api/files").then((res) => {
      if (!res.ok) return;
      const uniq = (xs: (string | null)[]) => [...new Set(xs.filter((x): x is string => Boolean(x)))].sort();
      setOptions({ films: uniq(res.data.files.map((f) => f.film)), kinds: uniq(res.data.files.map((f) => f.kind)) });
    });
  }, []);

  async function run(e?: React.FormEvent) {
    e?.preventDefault();
    if (!query.trim()) return;
    setBusy(true);
    setError(null);
    const res = await api<{ results: SearchHit[] }>("/api/search", { body: { query, mode, film, kind } });
    setBusy(false);
    if (res.ok) setResults(res.data.results);
    else {
      setError(describe(res.error));
      setResults(null);
    }
  }

  return (
    <section className="panel">
      <h2>Search the files</h2>
      <form className="search-form" onSubmit={run}>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="A character, a place, a prop, a line of dialogue…" aria-label="Search" />
        <button className="primary" disabled={busy || !query.trim()}>
          Search
        </button>
      </form>
      <div className="filters">
        <label>
          Match
          <select value={mode} onChange={(e) => setMode(e.target.value as "hybrid" | "keyword")}>
            <option value="hybrid">Words and meaning</option>
            <option value="keyword">Exact words only</option>
          </select>
        </label>
        <label>
          Film
          <select value={film} onChange={(e) => setFilm(e.target.value)}>
            <option value="">All films</option>
            {options.films.map((f) => (
              <option key={f} value={f}>
                {filmLabel(f)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Type
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">All types</option>
            {options.kinds.map((k) => (
              <option key={k} value={k}>
                {kindLabel(k)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {busy && <Spinner label="Searching…" />}
      {error && <ErrorNote message={error} />}
      {results && !busy && (
        <>
          <p className="muted">{results.length ? `${results.length} file${results.length === 1 ? "" : "s"} matched.` : "Nothing matched in the files you can see."}</p>
          <ul className="results">
            {results.map((r) => (
              <li key={r.path} className="result">
                <div className="source-head">
                  <strong>{r.title}</strong>
                  <VisibilityBadge v={r.visibility} />
                  <OpenButton path={r.path} />
                </div>
                {r.passages.slice(0, 3).map((p, i) => (
                  <PassageView key={i} p={p} />
                ))}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
