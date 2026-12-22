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
  const [signInError, setSignInError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState<PersonaId | null>(null);
  const [tab, setTab] = useState<Tab>("ask");

  const load = useCallback(
    () =>
      fetchSession().then((res) => {
        if (res.ok) {
          setSession(res.data);
          setError(null);
        } else setError(res.error.message);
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
    // A failed sign-in shows next to the desks, so the next click simply tries again.
    setSignInError(null);
    setSigningIn(persona);
    const res = await api("/api/session", { body: { persona } });
    setSigningIn(null);
    if (!res.ok) return setSignInError(res.error.message);
    setTab("ask");
    await load();
  }

  async function signOut() {
    await api("/api/session", { method: "DELETE" });
    await load();
  }

  if (error)
    return (
      <main className="wrap">
        <ErrorNote message={error} />
        <button className="ghost retry" onClick={() => window.location.reload()}>
          Try again
        </button>
      </main>
    );
  if (!session) return <main className="wrap"><Spinner label="Loading…" /></main>;

  if (!session.user) {
    return (
      <div className="site">
        <header className="topbar">
          <div className="topbar-inner">
            <Wordmark small />
          </div>
        </header>
        {session.demo && <DemoBanner />}
        <section className="hero">
          <div className="hero-art" aria-hidden />
          <div className="hero-copy">
            <Emblem large />
            <p className="hero-kicker">The continuity desk</p>
            <h1 className="hero-title">Saltglass</h1>
            <p className="hero-lede">Ask about characters, places and timelines. Check new scenes against released canon. Find any file. Each team sees only what it should.</p>
          </div>
        </section>
        <div className="rails">
          <section className="rail" aria-labelledby="choose">
            <div className="rail-head">
              <h2 id="choose">Choose your desk</h2>
            </div>
            {signInError && <ErrorNote message={`${signInError} Pick a desk to try again.`} />}
            <div className="posters">
              {session.personas.map((p) => (
                <button key={p.id} className="poster-card" onClick={() => signIn(p.id)} disabled={signingIn !== null} aria-busy={signingIn === p.id}>
                  <span className={`poster art-${p.id}`}>
                    <span className="poster-tag">Sign in</span>
                    <span className="poster-name">{p.label}</span>
                  </span>
                  <span className="poster-caption">{PERSONA_NOTES[p.id]}</span>
                </button>
              ))}
            </div>
          </section>
          <section className="rail" aria-labelledby="franchise">
            <div className="rail-head">
              <h2 id="franchise">The Saltglass films</h2>
            </div>
            <div className="posters">
              {FILMS.map((f) => (
                <div key={f.n} className="poster-card static">
                  <span className={`poster film-${f.n}`}>
                    <span className="poster-tag">Saltglass {f.n}</span>
                    <span className="poster-name">{f.title}</span>
                  </span>
                  <span className="poster-caption">{f.note}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
        <SiteFooter />
      </div>
    );
  }

  const user = session.user;
  const tabs = TABS.filter((t) => !t.only || t.only === user.persona);
  const current = tabs.some((t) => t.id === tab) ? tab : "ask";

  return (
    <div className="site">
      <header className="topbar">
        <div className="topbar-inner">
          <Wordmark small />
          <nav className="tabs" role="tablist">
            {tabs.map((t) => (
              <button key={t.id} role="tab" aria-selected={current === t.id} className={current === t.id ? "tab active" : "tab"} onClick={() => setTab(t.id)}>
                {t.label}
              </button>
            ))}
          </nav>
          <div className="who">
            <span className="who-label">{user.label}</span>
            <button className="ghost" onClick={signOut}>
              Switch desk
            </button>
          </div>
        </div>
      </header>
      {session.demo && <DemoBanner />}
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
      <SiteFooter />
    </div>
  );
}

const FILMS = [
  { n: 1, title: "The Drowned Coast", note: "Released. Canon." },
  { n: 2, title: "Ember Tide", note: "Released. Canon." },
  { n: 3, title: "In production", note: "Details for signed-in teams only." },
];

function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div className="footer-cols">
          <div>
            <h3>The pilot</h3>
            <p>A continuity desk for the editor and marketing groups, built on Graphon Engine.</p>
          </div>
          <div>
            <h3>Who sees what</h3>
            <p>Released canon: both groups. Editorial: editors only. Marketing: marketing only.</p>
          </div>
          <div>
            <h3>Sign-in</h3>
            <p>Demo sign-in for the pilot. The real version will use the studio&apos;s own login.</p>
          </div>
        </div>
        <div className="footer-base">
          <Emblem />
          <span>Saltglass is an invented franchise used for this pilot.</span>
        </div>
      </div>
    </footer>
  );
}

/** The app's own mark: a sea-glass lantern in a ring. Invented for this pilot. */
function Emblem({ large = false }: { large?: boolean }) {
  const id = large ? "glass-l" : "glass";
  return (
    <svg viewBox="0 0 40 40" className={large ? "emblem large" : "emblem"} aria-hidden>
      <defs>
        <radialGradient id={id} cx="50%" cy="40%" r="60%">
          <stop offset="0%" stopColor="#e6f4ff" />
          <stop offset="55%" stopColor="#5fb4e8" />
          <stop offset="100%" stopColor="#163a73" />
        </radialGradient>
      </defs>
      <circle cx="20" cy="20" r="18.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M15 12h10l-1.5 3h-7z" fill="currentColor" />
      <rect x="15.5" y="15" width="9" height="12" rx="2" fill={`url(#${id})`} />
      <path d="M14.5 27h11v2h-11z" fill="currentColor" />
      <path d="M5 31.5h30" stroke="currentColor" strokeWidth="1" opacity="0.6" />
    </svg>
  );
}

function Wordmark({ small = false }: { small?: boolean }) {
  return (
    <div className={small ? "wordmark small" : "wordmark"}>
      <Emblem />
      <span className="wm-text">
        <span className="wm-name">Saltglass</span>
        <span className="wm-sub">Continuity desk</span>
      </span>
    </div>
  );
}
