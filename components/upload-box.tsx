"use client";

import { useRef, useState } from "react";
import { stageLabel, uploadFile, type UploadState } from "@/lib/client/upload";
import { extensionOf, KIND_OPTIONS, MAX_UPLOAD_BYTES, UPLOAD_TYPES } from "@/lib/uploads";
import type { PersonaId } from "@/lib/types";
import { filmLabel } from "@/components/search-panel";

const DESTINATION: Record<PersonaId, { label: string; tone: string }> = {
  editor: { label: "Editorial: only editors will see these files.", tone: "editorial" },
  marketing: { label: "Marketing: only marketing will see these files.", tone: "marketing" },
  program_manager: { label: "Released canon: editors and marketing will both see these files.", tone: "shared" },
};

const DEFAULT_KIND: Record<PersonaId, string> = { editor: "script", marketing: "marketing_asset", program_manager: "bible" };

type Item = { id: number; name: string; state: UploadState };

export default function UploadBox({ persona, films, onAdded, maxBytes = MAX_UPLOAD_BYTES }: { persona: PersonaId; films: string[]; onAdded: () => void; maxBytes?: number }) {
  const limitText = maxBytes >= 1024 ** 3 ? `${Math.round(maxBytes / 1024 ** 3)} GB` : `${Math.round(maxBytes / 1024 ** 2)} MB`;
  const [film, setFilm] = useState("");
  const [kind, setKind] = useState(DEFAULT_KIND[persona]);
  const [items, setItems] = useState<Item[]>([]);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const nextId = useRef(1);
  const dest = DESTINATION[persona];

  async function add(files: FileList | null) {
    if (!files?.length) return;
    // One at a time: simpler to follow, and kinder to a slow connection.
    for (const file of Array.from(files)) {
      const id = nextId.current++;
      const set = (state: UploadState) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, state } : x)));
      setItems((xs) => [{ id, name: file.name, state: { phase: "starting" } }, ...xs]);
      if (!UPLOAD_TYPES[extensionOf(file.name)]) {
        set({ phase: "failed", message: "This type of file can't be added yet." });
        continue;
      }
      if (file.size > maxBytes) {
        set({ phase: "failed", message: `Larger than ${limitText}, the limit here.` });
        continue;
      }
      if (file.size === 0) {
        set({ phase: "failed", message: "This file is empty." });
        continue;
      }
      await uploadFile(file, { film, kind }, (s) => {
        set(s);
        if (s.phase === "ready") onAdded();
      });
    }
    if (input.current) input.current.value = "";
  }

  return (
    <div className="upload">
      <div className="upload-head">
        <h3>Add files</h3>
        <span className={`badge badge-${dest.tone}`}>{dest.label}</span>
      </div>
      <div className="filters">
        <label>
          Film
          <select value={film} onChange={(e) => setFilm(e.target.value)}>
            <option value="">No specific film</option>
            {films.map((f) => (
              <option key={f} value={f}>
                {filmLabel(f)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Kind of file
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            {KIND_OPTIONS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div
        className={dragging ? "drop dragging" : "drop"}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void add(e.dataTransfer.files);
        }}
      >
        <p>
          Drag files here, or{" "}
          <button className="link inline" onClick={() => input.current?.click()}>
            choose files
          </button>
        </p>
        <p className="muted small">Scripts, documents, video, audio and images, up to {limitText} each.</p>
        <input ref={input} type="file" multiple hidden accept={Object.keys(UPLOAD_TYPES).join(",")} onChange={(e) => void add(e.target.files)} aria-label="Choose files to add" />
      </div>
      {items.length > 0 && (
        <ul className="uploads">
          {items.map((it) => (
            <li key={it.id}>
              <span className="upload-name">{it.name}</span>
              <UploadStatus s={it.state} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function UploadStatus({ s }: { s: UploadState }) {
  switch (s.phase) {
    case "starting":
      return <span className="muted small">Starting…</span>;
    case "sending":
      return (
        <span className="progress">
          <progress max={100} value={s.percent} aria-label="Upload progress" />
          <span className="small">{s.percent}%</span>
        </span>
      );
    case "indexing":
      return (
        <span className="muted small spinner">
          <span className="dot" /> {stageLabel(s.stage)}…
        </span>
      );
    case "ready":
      return <span className="ok small">Ready: searchable now</span>;
    case "failed":
      return <span className="error-inline">{s.message}</span>;
  }
}
