/** Shapes shared by the app's routes and its components. */

export type PersonaId = "editor" | "marketing" | "program_manager";

export interface SessionInfo {
  persona: PersonaId;
  label: string;
}

/** Who can read a file, in plain words, from the rule that governs it. */
export interface Visibility {
  folder: string;
  label: string;
  tone: "shared" | "editorial" | "marketing" | "none";
}

/** One place in a file that matched: text, or a moment in a recording. */
export interface Passage {
  text: string;
  /** "Page 3", "Line 40", "At 12:30", or null when Engine gave no position. */
  where: string | null;
}

export interface SearchHit {
  path: string;
  title: string;
  contentType: string;
  visibility: Visibility;
  passages: Passage[];
}

export interface AnswerSource {
  ref: string;
  path: string;
  title: string;
  cited: boolean;
  visibility: Visibility;
  passage: Passage | null;
}

export interface AnswerResult {
  answer: string;
  sources: AnswerSource[];
}

export interface LibraryFile {
  path: string;
  title: string;
  film: string | null;
  kind: string | null;
  status: string;
  visibility: Visibility;
  updatedAt: string;
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface PermissionsView {
  rules: { target: string; readers: string[]; sealed: boolean }[];
  personas: { id: PersonaId; label: string; principals: string[] }[];
  matrix: { path: string; readable: Record<PersonaId, boolean> }[];
}

export type FeedbackKind = "ask" | "check";

export interface FeedbackRecord {
  id: string;
  at: string;
  persona: PersonaId;
  kind: FeedbackKind;
  rating: "up" | "down";
  comment: string;
  question: string;
  answer: string;
  sources: string[];
}

export interface FeedbackSummary {
  total: number;
  up: number;
  down: number;
  byPersona: Record<string, { up: number; down: number }>;
  byKind: Record<string, { up: number; down: number }>;
}

export interface AppError {
  code: string;
  message: string;
  requestId?: string;
}
