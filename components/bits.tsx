"use client";

import { useState } from "react";
import { openFile } from "@/lib/client/api";
import type { Passage, Visibility } from "@/lib/types";

export function VisibilityBadge({ v }: { v: Visibility }) {
  return (
    <span className={`badge badge-${v.tone}`} title={`Governed by the rule on ${v.folder}`}>
      {v.label}
    </span>
  );
}

export function PassageView({ p }: { p: Passage }) {
  return (
    <blockquote className="passage">
      {p.where && <span className="where">{p.where}</span>}
      {p.text}
    </blockquote>
  );
}

export function OpenButton({ path, label = "Open file" }: { path: string; label?: string }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button className="link" onClick={async () => setError(await openFile(path))}>
        {label}
      </button>
      {error && <span className="error-inline">{error}</span>}
    </>
  );
}

export function ErrorNote({ message }: { message: string }) {
  return <p className="error" role="alert">{message}</p>;
}

export function Spinner({ label }: { label: string }) {
  return (
    <p className="muted spinner" role="status">
      <span className="dot" /> {label}
    </p>
  );
}
