"use client";

import { useEffect, useState } from "react";
import { api, describe } from "@/lib/client/api";
import type { PermissionsView } from "@/lib/types";
import { ErrorNote, Spinner } from "@/components/bits";

const readerLabel = (r: string) => ({ "group:editors": "Editors", "group:marketing": "Marketing" })[r] ?? r;

/** For the program manager: the live rules, and Engine's own answer to "who can read each file". */
export default function PermissionsPanel() {
  const [view, setView] = useState<PermissionsView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api<PermissionsView>("/api/permissions").then((res) => (res.ok ? setView(res.data) : setError(describe(res.error))));
  }, []);

  if (error) return <section className="panel"><ErrorNote message={error} /></section>;
  if (!view) return <section className="panel"><Spinner label="Asking the search service who can read what…" /></section>;

  return (
    <section className="panel">
      <h2>Who can see what</h2>
      <p className="muted">
        These answers come from the search service itself, not from this app. A file a person can&apos;t read never shows up for them in search, answers or the library.
      </p>

      <h3>Folder rules</h3>
      <table className="table">
        <thead>
          <tr>
            <th>Folder</th>
            <th>Who can read</th>
            <th>Locked</th>
          </tr>
        </thead>
        <tbody>
          {view.rules.map((r) => (
            <tr key={r.target}>
              <td><code>{r.target}</code></td>
              <td>{r.readers.length ? r.readers.map(readerLabel).join(", ") : <span className="muted">Nobody</span>}</td>
              <td>{r.sealed ? "Yes: no rule inside can widen access" : "No"}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3>Every file, checked for each person</h3>
      <table className="table matrix">
        <thead>
          <tr>
            <th>File</th>
            {view.personas.map((p) => (
              <th key={p.id}>{p.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {view.matrix.map((row) => (
            <tr key={row.path}>
              <td><code>{row.path}</code></td>
              {view.personas.map((p) => (
                <td key={p.id} className={row.readable[p.id] ? "yes" : "no"}>
                  {row.readable[p.id] ? "Can read" : "Hidden"}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
