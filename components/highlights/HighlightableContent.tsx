"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Highlighter } from "lucide-react";
import type {
  Block,
  Highlight,
  HighlightSaveResult,
  HighlightSegment,
  NewHighlight,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  MAX_HIGHLIGHT_LENGTH,
  MIN_HIGHLIGHT_LENGTH,
  clearHighlights,
  paintHighlights,
  readSelection,
} from "@/lib/highlight";
import { Blocks } from "@/components/feed/Blocks";
import { Sheet } from "@/components/ui/Sheet";

/**
 * Article body plus the highlight workflow.
 *
 * Selection is tracked from `selectionchange` (so dragging the native iOS /
 * Android selection handles keeps the pill in sync) with pointer-up as a
 * fallback. Saved highlights are painted back into the rendered text after
 * every render of the body.
 */
export function HighlightableContent({
  blocks,
  highlights,
  onSave,
  variant = "default",
  className,
  pillClassName = "bottom-[88px]",
}: {
  blocks: Block[];
  highlights: Highlight[];
  onSave: (highlight: NewHighlight) => Promise<HighlightSaveResult | null>;
  variant?: "default" | "action";
  className?: string;
  pillClassName?: string;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const captureTimer = useRef<number | undefined>(undefined);
  const noteOpenRef = useRef(false);

  const [selected, setSelected] = useState<string | null>(null);
  const [segments, setSegments] = useState<HighlightSegment[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const capture = useCallback(() => {
    const root = rootRef.current;
    if (!root || noteOpenRef.current) return;

    const selection = window.getSelection();
    const anchor = selection?.anchorNode;
    const anchorElement =
      anchor && anchor.nodeType === Node.ELEMENT_NODE
        ? (anchor as Element)
        : anchor?.parentElement ?? null;
    if (anchorElement?.closest("textarea, input")) return;

    const result = readSelection(root);
    if (!result) {
      setSelected(null);
      setSegments([]);
      return;
    }

    if (result.text.length < MIN_HIGHLIGHT_LENGTH) {
      setSelected(null);
      setSegments([]);
      setNotice(`Select at least ${MIN_HIGHLIGHT_LENGTH} characters.`);
      return;
    }
    if (result.text.length > MAX_HIGHLIGHT_LENGTH) {
      setSelected(null);
      setSegments([]);
      setNotice(`Highlights are capped at ${MAX_HIGHLIGHT_LENGTH} characters.`);
      return;
    }

    setSelected(result.text);
    setSegments(result.segments);
    setNotice(null);
  }, []);

  const scheduleCapture = useCallback(
    (delay = 160) => {
      window.clearTimeout(captureTimer.current);
      captureTimer.current = window.setTimeout(capture, delay);
    },
    [capture],
  );

  useEffect(() => {
    const onSelectionChange = () => {
      if (noteOpenRef.current) return;
      scheduleCapture();
    };
    document.addEventListener("selectionchange", onSelectionChange);
    return () => {
      document.removeEventListener("selectionchange", onSelectionChange);
      window.clearTimeout(captureTimer.current);
    };
  }, [scheduleCapture]);

  useEffect(() => {
    noteOpenRef.current = noteOpen;
    if (noteOpen) window.clearTimeout(captureTimer.current);
  }, [noteOpen]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 2600);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    paintHighlights(root, highlights);
    return () => clearHighlights(root);
  }, [highlights, blocks]);

  // Reusing the element lets React skip this subtree on pill / sheet state
  // changes, so the marks painted into the DOM are not reconciled away.
  const content = useMemo(
    () => <Blocks rootRef={rootRef} blocks={blocks} variant={variant} className="select-text" />,
    [blocks, variant],
  );

  async function save() {
    if (!selected || !segments.length || saving) return;
    setSaving(true);
    try {
      const result = await onSave({ text: selected, note: note.trim(), segments });
      if (!result) return;
      setNoteOpen(false);
      setNote("");
      setSelected(null);
      setSegments([]);
      setNotice(null);
      window.getSelection()?.removeAllRanges();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={cn("relative", className)}>
      <div onPointerUp={() => scheduleCapture(40)}>{content}</div>

      {selected ? (
        <button
          type="button"
          onClick={() => {
            // Freeze capture before the OS collapses the selection on some
            // mobile browsers, otherwise the sheet can open empty.
            noteOpenRef.current = true;
            setNoteOpen(true);
          }}
          className={cn(
            "animate-rise fixed left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full bg-lime px-4 py-2.5 text-[12px] font-semibold text-ink shadow-2xl shadow-black/40",
            pillClassName,
          )}
        >
          <Highlighter size={14} /> Highlight selection
        </button>
      ) : notice ? (
        <div
          className={cn(
            "animate-fade-in pointer-events-none fixed left-1/2 z-30 -translate-x-1/2 whitespace-nowrap rounded-full border border-white/10 bg-black/80 px-3 py-1.5 text-[11px] text-cream/75 backdrop-blur-md",
            pillClassName,
          )}
        >
          {notice}
        </div>
      ) : null}

      <Sheet
        open={noteOpen}
        onClose={() => {
          noteOpenRef.current = false;
          setNoteOpen(false);
        }}
        title="Save a highlight"
        description="Keep the line that made you stop scrolling."
      >
        <blockquote className="max-h-32 overflow-y-auto rounded-xl border-l-2 border-lime/60 bg-white/[0.03] px-4 py-3 font-serif text-[17px] italic leading-snug text-cream/90">
          {selected}
        </blockquote>
        <textarea
          value={note}
          onChange={(event) => setNote(event.target.value)}
          onFocus={(event) => {
            const field = event.currentTarget;
            window.setTimeout(() => field.scrollIntoView({ block: "center", behavior: "smooth" }), 240);
          }}
          placeholder="Add a thought, a question, or why it matters…"
          rows={3}
          className="mt-3 w-full resize-none rounded-xl border border-white/10 bg-black/25 px-3.5 py-3 text-[13px] text-cream outline-none placeholder:text-muted/60 focus:border-lime/40"
        />
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="tap mt-3 w-full rounded-xl bg-lime py-3 text-[13px] font-semibold text-ink disabled:opacity-60"
        >
          {saving ? "Saving…" : "Save highlight"}
        </button>
      </Sheet>
    </div>
  );
}
