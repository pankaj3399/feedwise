export type Block =
  | { type: "p"; text: string }
  | { type: "list"; ordered?: boolean; items: string[] }
  | { type: "quote"; text: string }
  | { type: "code"; lang: string; text: string }
  | { type: "table"; rows: string[][] }
  | { type: "h3"; text: string };

export type InsightType =
  | "thesis"
  | "concept"
  | "pattern"
  | "tradeoff"
  | "failure"
  | "action"
  | "result"
  | "primer"
  | "outro";

export type GlossaryTerm = {
  term: string;
  definition: string;
  why?: string;
};

export type EssayArc = {
  problem: string;
  terms: GlossaryTerm[];
  arc: string[];
  primer: string;
  outro: string;
  next: string[];
};

export type Idea = {
  id: string;
  article: string;
  title: string;
  anchor: string;
  part: number;
  parts: number;
  lead: string | null;
  blocks: Block[];
  words: number;
  kind: "intro" | "section" | "insight";
  /** What this card does for the reader, when the card was editorially typed. */
  type?: InsightType | null;
  /** One-line reason the idea is worth knowing. */
  takeaway?: string | null;
  /** What the idea was part of: the experiment, essay series or system. */
  context?: string | null;
  /** How it was actually implemented or how to apply it. */
  how?: string | null;
  /** Practical steps the reader can follow. */
  steps?: string[] | null;
  /** Terms explained by a primer card. */
  terms?: GlossaryTerm[] | null;
  /** Reading path shown by a primer card. */
  arc?: string[] | null;
  /** Follow-ups shown by an outro card. */
  next?: string[] | null;
  /** A real external source that supports the concept. */
  reference?: { title: string; url: string } | null;
  /** Essay section the insight came from, when it has one. */
  section?: string | null;
  /** A worked example with concrete numbers. */
  example?: string | null;
  /** The common wrong belief this card corrects. */
  misconception?: string | null;
  /** Learning track this card belongs to; `part`/`parts` give its step. */
  track?: string | null;
  trackTitle?: string | null;
};

export type Track = {
  id: string;
  /** Position in the curriculum: lower tracks are prerequisites for higher ones. */
  order: number;
  title: string;
  summary: string;
  category: string;
};

export type Article = {
  slug: string;
  title: string;
  url: string;
  date: string;
  category: string;
  categoryLabel: string;
  topics: string[];
  wordCount: number;
};

export type FeedData = {
  generatedAt: string;
  articles: Record<string, Article>;
  ideas: Idea[];
  arcs?: Record<string, EssayArc>;
  tracks?: Track[];
};

export type Quiz = {
  id: string;
  ideaId: string;
  article: string;
  question: string;
  options: string[];
  answer: number;
  explanation: string;
  kind: "number" | "code" | "concept";
};

export type Collection = {
  id: string;
  name: string;
  emoji: string;
  ideaIds: string[];
};

export type User = {
  id: string;
  email: string;
  name: string | null;
  dailyGoal: number;
  onboarded: boolean;
  timezone: string;
  createdAt: string;
};

export type UserState = {
  liked: string[];
  saved: string[];
  read: string[];
  collected: string[];
  interests: string[];
  collections: Collection[];
};

export type Mastery = {
  category: string;
  label: string;
  color: string;
  read: number;
  total: number;
  level: number;
};

export type Stats = {
  xp: number;
  level: number;
  levelProgress: number;
  xpIntoLevel: number;
  xpForLevel: number;
  streak: number;
  todayReads: number;
  todayReadIds: string[];
  goal: number;
  goalMet: boolean;
  goalDays: number;
  totalRead: number;
  totalLikes: number;
  totalSaves: number;
  totalHighlights: number;
  quizzesCorrect: number;
  weekly: { day: string; label: string; count: number }[];
  heatmap: { day: string; count: number }[];
  mastery: Mastery[];
};

/** A highlight, split into the rendered blocks it covered when it was made. */
export type HighlightSegment = { block: number; text: string };

export type Highlight = {
  id: string;
  ideaId: string;
  text: string;
  note: string | null;
  /** Null for highlights saved before segments were recorded. */
  segments: HighlightSegment[] | null;
  createdAt: string;
};

export type NewHighlight = {
  text: string;
  note: string;
  segments: HighlightSegment[];
};

export type HighlightSaveResult = {
  id: string;
  duplicate: boolean;
  /** The re-selection contained an existing highlight, which was grown. */
  extended?: boolean;
};

export type FeedMode = "for-you" | "following" | string;
