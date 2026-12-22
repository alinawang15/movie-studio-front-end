"use client";

import { useCallback, useEffect, useState } from "react";
import { api, describe } from "@/lib/client/api";
import { contextFromPath } from "@/lib/present";
import type { LibraryFile, PersonaId } from "@/lib/types";
import { ErrorNote, OpenButton, Spinner, VisibilityBadge } from "@/components/bits";
import { kindLabel } from "@/components/search-panel";
import UploadBox from "@/components/upload-box";

const fetchFiles = () => api<{ files: LibraryFile[] }>("/api/files");

const GROUPS: { tone: LibraryFile["visibility"]["tone"]; title: string; note: string }[] = [
  { tone: "shared", title: "Released canon", note: "Shared by editors and marketing." },
  { tone: "editorial", title: "Editorial", note: "Only editors can see these." },
  { tone: "marketing", title: "Marketing", note: "Only marketing can see these." },
];

export default function LibraryPanel({ persona, maxUploadBytes }: { persona: PersonaId; maxUploadBytes?: number }) {
  const [files, setFiles] = useState<LibraryFile[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(() => {
    void fetchFiles().then((res) => (res.ok ? setFiles(res.data.files) : setError(describe(res.error))));
  }, []);

  useEffect(() => {
    void fetchFiles().then((res) => (res.ok ? setFiles(res.data.files) : setError(describe(res.error))));
  }, []);

  const films = [...new Set((files ?? []).map((f) => f.film).filter((f): f is string => Boolean(f) && f !== "series"))].sort();

  if (error) return <section className="panel"><ErrorNote message={error} /></section>;
  if (!files) return <section className="panel"><Spinner label="Loading your library…" /></section>;

  return (
    <section className="panel">
      <h2>Your library</h2>
      <p className="muted">{files.length} files you can see. Anything else in the studio&apos;s archive is hidden from you, and from search and answers.</p>
      <UploadBox persona={persona} films={films} onAdded={reload} maxBytes={maxUploadBytes} />
      {GROUPS.map((g) => {
        const list = files.filter((f) => f.visibility.tone === g.tone);
        if (!list.length) return null;
        return (
          <div key={g.tone} className="group">
            <h3>
              {g.title} <span className="muted small">{g.note}</span>
            </h3>
            <table className="table">
              <thead>
                <tr>
                  <th>File</th>
                  <th>Film</th>
                  <th>Type</th>
                  <th>Who can see it</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.map((f) => (
                  <tr key={f.path}>
                    <td>
                      {f.title}
                      {f.status !== "ready" && <span className="muted small"> · {f.status}</span>}
                    </td>
                    <td>{contextFromPath(f.path)}</td>
                    <td>{f.kind ? kindLabel(f.kind) : "—"}</td>
                    <td>
                      <VisibilityBadge v={f.visibility} />
                    </td>
                    <td className="right">
                      <OpenButton path={f.path} label="Open" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </section>
  );
}
