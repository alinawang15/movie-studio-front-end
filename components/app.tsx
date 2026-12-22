"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import type { PersonaId, SessionInfo } from "@/lib/types";
import AskPanel from "@/components/ask-panel";
import CheckPanel from "@/components/check-panel";
import LibraryPanel from "@/components/library-panel";
import PermissionsPanel from "@/components/permissions-panel";
import ResultsPanel from "@/components/results-panel";
import SearchPanel from "@/components/search-panel";
import { ErrorNote, Spinner } from "@/components/bits";

type Tab = "ask" | "check" | "search" | "library" | "permissions" | "results";
const TABS: { id: Tab; label: string; only?: PersonaId }[] = [
  { id: "ask", label: "Ask" },
  { id: "check", label: "Check a scene" },
  { id: "search", label: "Search" },
  { id: "library", label: "Library" },
  { id: "permissions", label: "Permissions", only: "program_manager" },
  { id: "results", label: "Pilot results", only: "program_manager" },
];

const PERSONA_NOTES: Record<PersonaId, string> = {
  editor: "Scripts, cuts in progress and editor notes, plus released canon.",
  marketing: "Campaigns, trailers and launch plans, plus released canon.",
  program_manager: "Everything both groups can see, plus the permissions view.",
};

type SessionResponse = { user: SessionInfo | null; personas: { id: PersonaId; label: string }[]; demo: { maxUploadBytes: number } | null };

function DemoBanner() {
  return (
    <p className="demo-banner" role="note">
      <strong>Demo</strong> Sample files from an invented franchise, running without the studio&apos;s systems. Uploads and ratings are kept only until the demo resets.
    </p>
  );
}
const fetchSession = () => api<SessionResponse>("/api/session");

export default function App() {
  const [session, setSession] = useState<SessionResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("ask");

  const load = useCallback(
    () =>
      fetchSession().then((res) => {
        if (res.ok) setSession(res.data);
        else setError(res.error.message);
      }),
    [],
  );

  useEffect(() => {
    void fetchSession().then((res) => (res.ok ? setSession(res.data) : setError(res.error.message)));
    const onSignedOut = () => void load();
    window.addEventListener("signed-out", onSignedOut);
    return () => window.removeEventListener("signed-out", onSignedOut);
  }, [load]);

  async function signIn(persona: PersonaId) {
    const res = await api("/api/session", { body: { persona } });
    if (!res.ok) return setError(res.error.message);
    setTab("ask");
    await load();
  }

  async function signOut() {
    await api("/api/session", { method: "DELETE" });
    await load();
  }

  if (error) return <main className="wrap"><ErrorNote message={error} /></main>;
  if (!session) return <main className="wrap"><Spinner label="Loading…" /></main>;

  if (!session.user) {
    return (
      <div className="stage">
        {session.demo && <DemoBanner />}
        <header className="marquee">
          <Wordmark />
        </header>
        <section className="hero">
          <p className="eyebrow">The continuity desk</p>
          <h1 className="title">Saltglass</h1>
          <p className="tagline">The story world, kept straight.</p>
          <p className="lede">Ask about characters, places and timelines. Check new scenes against released canon. Find any file. Each team sees only what it should.</p>
        </section>
        <section className="cast" aria-labelledby="choose">
          <h2 id="choose" className="eyebrow">Choose your desk</h2>
          <div className="personas">
            {session.personas.map((p, i) => (
              <button key={p.id} className="persona" onClick={() => signIn(p.id)}>
                <span className="reel">{String(i + 1).padStart(2, "0")}</span>
                <strong>{p.label}</strong>
                <span className="note">{PERSONA_NOTES[p.id]}</span>
                <span className="enter" aria-hidden>Enter →</span>
              </button>
            ))}
          </div>
        </section>
        <footer className="credits">Demo sign-in for the pilot. The real version will use the studio&apos;s own login.</footer>
      </div>
    );
  }

  const user = session.user;
  const tabs = TABS.filter((t) => !t.only || t.only === user.persona);
  const current = tabs.some((t) => t.id === tab) ? tab : "ask";

  return (
    <div className="app">
      {session.demo && <DemoBanner />}
      <header className="bar">
        <div className="bar-inner">
          <Wordmark small />
          <div className="who">
            <span className="who-label">Signed in as</span> <strong>{user.label}</strong>
            <button className="ghost" onClick={signOut}>
              Switch desk
            </button>
          </div>
        </div>
        <nav className="tabs" role="tablist">
          {tabs.map((t) => (
            <button key={t.id} role="tab" aria-selected={current === t.id} className={current === t.id ? "tab active" : "tab"} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </nav>
      </header>
      <main className="wrap">
        {/* Keyed by persona so switching person never shows the previous person's results. */}
        <div key={user.persona}>
          {current === "ask" && <AskPanel persona={user.persona} />}
          {current === "check" && <CheckPanel />}
          {current === "search" && <SearchPanel />}
          {current === "library" && <LibraryPanel persona={user.persona} maxUploadBytes={session.demo?.maxUploadBytes} />}
          {current === "permissions" && <PermissionsPanel />}
          {current === "results" && <ResultsPanel />}
        </div>
      </main>
    </div>
  );
}

/** The app's own mark: a sea-glass lantern over a horizon. Invented for this pilot. */
function Wordmark({ small = false }: { small?: boolean }) {
  return (
    <div className={small ? "wordmark small" : "wordmark"}>
      <svg viewBox="0 0 40 40" className="emblem" aria-hidden>
        <defs>
          <radialGradient id="glass" cx="50%" cy="40%" r="60%">
            <stop offset="0%" stopColor="#bff0e4" />
            <stop offset="55%" stopColor="#4fa89b" />
            <stop offset="100%" stopColor="#1d4a44" />
          </radialGradient>
        </defs>
        <circle cx="20" cy="20" r="18.5" fill="none" stroke="currentColor" strokeWidth="1.2" />
        <path d="M15 12h10l-1.5 3h-7z" fill="currentColor" />
        <rect x="15.5" y="15" width="9" height="12" rx="2" fill="url(#glass)" />
        <path d="M14.5 27h11v2h-11z" fill="currentColor" />
        <path d="M5 31.5h30" stroke="currentColor" strokeWidth="1" opacity="0.6" />
      </svg>
      <span className="wm-text">
        <span className="wm-name">Saltglass</span>
        <span className="wm-sub">Continuity desk</span>
      </span>
    </div>
  );
}
