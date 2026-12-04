"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  BookOpen,
  FolderPlus,
  Heart,
  Layers,
  List,
  Share2,
  X,
} from "lucide-react";
import type {
  Article,
  GlossaryTerm,
  Highlight,
  HighlightSaveResult,
  Idea,
  NewHighlight,
} from "@/lib/types";
import { categoryOf } from "@/lib/categories";
import { insightTypeOf } from "@/lib/insightTypes";
import { readingTime, relativeDate } from "@/lib/utils";
import { HighlightableContent } from "@/components/highlights/HighlightableContent";
import { Sheet } from "@/components/ui/Sheet";
import { RichText } from "@/components/content/RichText";
import { cn } from "@/lib/utils";

export function IdeaReader({
  idea,
  article,
  liked,
  saved,
  related,
  onClose,
  onLike,
  onSave,
  onSource,
  onShare,
  onAddToCollection,
  onHighlight,
  onOpenRelated,
  onReadExplainer,
  terms = [],
  series = [],
}: {
  idea: Idea;
  article: Article;
  liked: boolean;
  saved: boolean;
  related: Idea[];
  terms?: GlossaryTerm[];
  series?: Idea[];
  onReadExplainer?: () => void;
  onClose: () => void;
  onLike: () => void;
  onSave: () => void;
  onSource: () => void;
  onShare: () => void;
  onAddToCollection: () => void;
  onHighlight: (ideaId: string, highlight: NewHighlight) => Promise<HighlightSaveResult | null>;
  onOpenRelated: (idea: Idea) => void;
}) {
  const category = categoryOf(article.category);
  const insightType = insightTypeOf(idea.type);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [termsOpen, setTermsOpen] = useState(false);
  const [seriesOpen, setSeriesOpen] = useState(false);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setHighlights([]);
    fetch(`/api/highlight?ideaId=${encodeURIComponent(idea.id)}`)
      .then(async (response) => {
        if (!response.ok) return null;
        return (await response.json()) as { highlights?: Highlight[] };
      })
      .then((payload) => {
        if (cancelled || !payload?.highlights) return;
        const fetched = payload.highlights;
        setHighlights((current) => {
          const byId = new Map(fetched.map((item) => [item.id, item]));
          for (const item of current) if (!byId.has(item.id)) byId.set(item.id, item);
          return [...byId.values()];
        });
      })
      .catch(() => {
        /* Painting is progressive: the reader still works without saved marks. */
      });
    return () => {
      cancelled = true;
    };
  }, [idea.id]);

  const saveHighlight = useCallback(
    async (input: NewHighlight): Promise<HighlightSaveResult | null> => {
      const result = await onHighlight(idea.id, input);
      if (result) {
        setHighlights((current) => {
          if (current.some((item) => item.id === result.id)) {
            return current.map((item) =>
              item.id === result.id
                ? {
                    ...item,
                    text: result.extended ? input.text : item.text,
                    segments: result.extended ? input.segments : item.segments,
                    note: input.note || item.note,
                  }
                : item,
            );
          }
          return [
            ...current,
            {
              id: result.id,
              ideaId: idea.id,
              text: input.text,
              note: input.note || null,
              segments: input.segments,
              createdAt: new Date().toISOString(),
            },
          ];
        });
      }
      return result;
    },
    [idea.id, onHighlight],
  );

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-ink">
      <header className="z-20 flex h-[60px] shrink-0 items-center gap-2 border-b border-white/[0.06] bg-ink/95 px-3 backdrop-blur-xl">
        <button
          onClick={onClose}
          aria-label="Close reader"
          className="tap grid size-9 place-items-center rounded-full text-cream hover:bg-white/5"
        >
          <ArrowLeft size={20} />
        </button>
        <span
          className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.13em]"
          style={{ color: category.color, background: category.soft }}
        >
          <span className="size-1.5 rounded-full" style={{ background: category.color }} />
          {category.short}
        </span>
        <div className="ml-auto flex items-center gap-0.5">
          <button
            onClick={onLike}
            aria-label={liked ? "Unlike" : "Like"}
            className={cn(
              "tap grid size-9 place-items-center rounded-full hover:bg-white/5",
              liked ? "text-rose-400" : "text-muted",
            )}
          >
            <Heart size={19} className={liked ? "fill-rose-400" : ""} />
          </button>
          <button
            onClick={onSave}
            aria-label={saved ? "Remove from saved" : "Save"}
            className={cn(
              "tap grid size-9 place-items-center rounded-full hover:bg-white/5",
              saved ? "text-lime" : "text-muted",
            )}
          >
            <Bookmark size={19} className={saved ? "fill-lime" : ""} />
          </button>
          <button
            onClick={onClose}
            aria-label="Close"
            className="tap grid size-9 place-items-center rounded-full text-muted hover:bg-white/5"
          >
            <X size={18} />
          </button>
        </div>
      </header>

      <div className="no-scrollbar flex-1 overflow-y-auto overscroll-contain px-5 pb-36 pt-6">
        <div className="mx-auto max-w-[620px]">
          <div className="flex flex-wrap items-center gap-2 text-[10px] font-medium uppercase tracking-[0.14em] text-muted">
            <span>{readingTime(idea.words)} min read</span>
            <span className="text-white/15">/</span>
            <span>{relativeDate(article.date)}</span>
            {idea.parts > 1 ? (
              <>
                <span className="text-white/15">/</span>
                <span>
                  part {idea.part} of {idea.parts}
                </span>
              </>
            ) : null}
          </div>

          <h1
            className={cn(
              "mt-3 text-balance font-serif tracking-[-0.02em] text-cream",
              idea.title.length > 130
                ? "text-[clamp(1.7rem,6.2vw,2.35rem)] leading-[1.1]"
                : idea.title.length > 82
                  ? "text-[clamp(2rem,7.2vw,2.8rem)] leading-[1.02]"
                  : "text-[clamp(2.2rem,9vw,3.4rem)] leading-[0.98]",
            )}
          >
            {idea.title}
          </h1>
          <p className="mt-3 text-[12px] text-muted">
            From <span className="text-cream/70">{article.title}</span>
            {idea.section ? <span className="text-muted/70"> · {idea.section}</span> : null} by
            Arpit Bhayani
          </p>

          {series.length > 1 || terms.length ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {onReadExplainer ? (
                <button
                  onClick={onReadExplainer}
                  className="tap inline-flex items-center gap-1.5 rounded-full border border-lime/30 bg-lime/10 px-3 py-1.5 text-[10px] font-semibold text-lime hover:bg-lime/15"
                >
                  <Layers size={12} /> Read all
                </button>
              ) : null}
              {series.length > 1 ? (
                <button
                  onClick={() => setSeriesOpen(true)}
                  className="tap inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-[10px] font-medium text-cream/75 hover:bg-white/[0.06]"
                >
                  <List size={12} /> Contents · {series.length}
                </button>
              ) : null}
              {terms.length ? (
                <button
                  onClick={() => setTermsOpen(true)}
                  className="tap inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-[10px] font-medium text-cream/75 hover:bg-white/[0.06]"
                >
                  <BookOpen size={12} /> Terms · {terms.length}
                </button>
              ) : null}
            </div>
          ) : null}

          {insightType ? (
            <span
              className="mt-4 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.14em]"
              style={{ color: insightType.color, background: insightType.soft }}
            >
              <span className="size-1.5 rounded-full" style={{ background: insightType.color }} />
              {insightType.label}
            </span>
          ) : null}

          {idea.takeaway ? (
            <p className="mt-4 border-l-2 border-lime/40 pl-4 text-[14px] leading-relaxed text-cream/75">
              <span className="font-semibold text-lime/90">Why it matters · </span>
              {idea.takeaway}
            </p>
          ) : null}

          <HighlightableContent
            className="mt-6"
            blocks={idea.blocks}
            variant={idea.type === "action" ? "action" : "default"}
            highlights={highlights}
            onSave={saveHighlight}
            pillClassName="bottom-[88px]"
          />

          {idea.type === "primer" && idea.terms?.length ? (
            <section className="mt-7">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-lime/80">
                Terms you need
              </p>
              <div className="mt-3 space-y-3">
                {idea.terms.map((term) => (
                  <div
                    key={term.term}
                    className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5"
                  >
                    <p className="text-[13px] font-semibold text-cream">{term.term}</p>
                    <p className="mt-1 text-[13px] leading-relaxed text-cream/75">{term.definition}</p>
                    {term.why ? (
                      <p className="mt-1.5 text-[11px] leading-relaxed text-lime/70">
                        Why it matters: {term.why}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {idea.type === "primer" && idea.arc?.length ? (
            <section className="mt-6">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
                What you'll learn
              </p>
              <ol className="mt-3 space-y-2.5">
                {idea.arc.map((step, index) => (
                  <li key={`${idea.id}-arc-${index}`} className="flex gap-3 text-[13px] leading-relaxed text-cream/75">
                    <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-white/[0.06] text-[10px] font-semibold text-muted">
                      {index + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}

          {idea.example ? (
            <section className="mt-7 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-lime/80">
                Worked example
              </p>
              <p className="mt-2 text-[13.5px] leading-relaxed text-cream/75">
                <RichText text={idea.example} />
              </p>
            </section>
          ) : null}

          {idea.how ? (
            <section className="mt-7 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-lime/80">
                {idea.type === "result"
                  ? "How it was done"
                  : idea.type === "action"
                    ? "How to do it"
                    : "How to apply it"}
              </p>
              <p className="mt-2 text-[13.5px] leading-relaxed text-cream/75">
                <RichText text={idea.how} />
              </p>
            </section>
          ) : null}

          {idea.misconception ? (
            <section className="mt-7 rounded-2xl border border-rose-400/20 bg-rose-400/[0.04] p-4">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-rose-300/90">
                Common misconception
              </p>
              <p className="mt-2 text-[13.5px] leading-relaxed text-cream/75">
                <RichText text={idea.misconception} />
              </p>
            </section>
          ) : null}

          {idea.steps?.length ? (
            <section className="mt-6">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
                Try it yourself
              </p>
              <ol className="mt-3 space-y-3">
                {idea.steps.map((step, index) => (
                  <li
                    key={`${idea.id}-step-${index}`}
                    className="flex gap-3 text-[13.5px] leading-relaxed text-cream/75"
                  >
                    <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-lime/10 text-[10px] font-semibold text-lime">
                      {index + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}

          {idea.context ? (
            <p className="mt-6 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3 text-[11px] leading-relaxed text-muted">
              {idea.context}
            </p>
          ) : null}

          {idea.reference ? (
            <a
              href={idea.reference.url}
              target="_blank"
              rel="noreferrer"
              className="mt-6 flex items-center gap-3 rounded-2xl border border-lime/20 bg-lime/[0.04] p-4 transition-colors hover:bg-lime/[0.07]"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-lime/15 text-lime">
                <BookOpen size={16} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[12px] font-medium text-cream">Further reading</span>
                <span className="mt-0.5 block truncate text-[11px] text-muted">
                  {idea.reference.title}
                </span>
              </span>
              <ArrowUpRight size={14} className="shrink-0 text-lime/70" />
            </a>
          ) : null}

          <a
            href={`${article.url}${idea.anchor ? `#${idea.anchor}` : ""}`}
            target="_blank"
            rel="noreferrer"
            className="mt-8 flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.035] p-4 transition-colors hover:bg-white/[0.06]"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-lime text-ink">
              <ArrowUpRight size={17} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[12px] font-medium text-cream">Read the original essay</span>
              <span className="mt-0.5 block truncate text-[11px] text-muted">{article.title}</span>
            </span>
          </a>

          {related.length ? (
            <div className="mt-8">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
                {idea.track ? "More in this track" : "More from this essay"}
              </p>
              <div className="mt-3 space-y-2">
                {related.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => onOpenRelated(item)}
                    className="tap flex w-full items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3.5 py-3 text-left hover:bg-white/[0.05]"
                  >
                    <span className="min-w-0 flex-1 truncate text-[13px] text-cream/85">{item.title}</span>
                    <ArrowUpRight size={14} className="shrink-0 text-muted" />
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <p className="mt-8 text-center text-[10px] leading-relaxed text-muted/60">
            Ideas and words by Arpit Bhayani.
            <br />
            Feedwise is a personal reading layer, not affiliated with the author.
          </p>
        </div>
      </div>

      <div className="z-20 flex shrink-0 items-center gap-1 border-t border-white/[0.06] bg-ink/95 px-3 pb-safe pt-2 backdrop-blur-xl">
        <button
          onClick={onLike}
          className={cn(
            "tap flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-muted",
            liked && "text-rose-400",
          )}
        >
          <Heart size={20} className={liked ? "fill-rose-400" : ""} />
          <span className="text-[9px]">{liked ? "Liked" : "Like"}</span>
        </button>
        <button
          onClick={onSave}
          className={cn(
            "tap flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-muted",
            saved && "text-lime",
          )}
        >
          <Bookmark size={20} className={saved ? "fill-lime" : ""} />
          <span className="text-[9px]">{saved ? "Saved" : "Save"}</span>
        </button>
        <button
          onClick={onAddToCollection}
          className="tap flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-muted"
        >
          <FolderPlus size={20} />
          <span className="text-[9px]">Collect</span>
        </button>
        <button
          onClick={onShare}
          className="tap flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-muted"
        >
          <Share2 size={19} />
          <span className="text-[9px]">Share</span>
        </button>
        <button
          onClick={onSource}
          className="tap flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-muted"
        >
          <ArrowUpRight size={20} />
          <span className="text-[9px]">Original</span>
        </button>
      </div>

      <Sheet
        open={termsOpen}
        onClose={() => setTermsOpen(false)}
        title="Terms in this explainer"
        description={article.title}
      >
        <div className="space-y-3">
          {terms.map((term) => (
            <div
              key={term.term}
              className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-3.5"
            >
              <p className="text-[13px] font-semibold text-cream">{term.term}</p>
              <p className="mt-1 text-[12.5px] leading-relaxed text-cream/75">{term.definition}</p>
              {term.why ? (
                <p className="mt-1.5 text-[11px] leading-relaxed text-lime/70">{term.why}</p>
              ) : null}
            </div>
          ))}
        </div>
      </Sheet>

      <Sheet
        open={seriesOpen}
        onClose={() => setSeriesOpen(false)}
        title={idea.trackTitle ?? "Inside this explainer"}
        description={`${series.length} cards, in learning order`}
      >
        <div className="space-y-1.5">
          {series.map((item, index) => {
            const itemType = insightTypeOf(item.type);
            return (
              <button
                key={item.id}
                onClick={() => {
                  setSeriesOpen(false);
                  onOpenRelated(item);
                }}
                className={cn(
                  "tap flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left",
                  item.id === idea.id
                    ? "border-lime/30 bg-lime/[0.07]"
                    : "border-white/[0.06] bg-white/[0.025] hover:bg-white/[0.05]",
                )}
              >
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-white/[0.06] text-[9px] font-semibold text-muted">
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[12.5px] leading-snug text-cream/85">{item.title}</span>
                  {itemType ? (
                    <span
                      className="mt-0.5 block text-[9px] font-semibold uppercase tracking-[0.12em]"
                      style={{ color: itemType.color }}
                    >
                      {itemType.label}
                    </span>
                  ) : null}
                </span>
                {item.id === idea.id ? (
                  <span className="shrink-0 text-[8px] font-semibold uppercase tracking-[0.12em] text-lime">
                    Here
                  </span>
                ) : (
                  <ArrowUpRight size={13} className="shrink-0 text-muted" />
                )}
              </button>
            );
          })}
        </div>
      </Sheet>
    </div>
  );
}
