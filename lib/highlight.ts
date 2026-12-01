import type { Highlight, HighlightSegment } from "./types";

export const MIN_HIGHLIGHT_LENGTH = 4;
export const MAX_HIGHLIGHT_LENGTH = 800;

const MARK_ATTRIBUTE = "data-fw-highlight";
export const HIGHLIGHT_MARK_ATTRIBUTE = MARK_ATTRIBUTE;

/** Collapse whitespace so the same sentence always de-dupes to the same string. */
export function normalizeHighlightText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function parseHighlightSegments(value: unknown): HighlightSegment[] | null {
  let parsed: unknown = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(parsed)) return null;
  const segments: HighlightSegment[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== "object") continue;
    const block = (item as { block?: unknown }).block;
    const text = (item as { text?: unknown }).text;
    if (typeof block !== "number" || !Number.isInteger(block) || block < 0) continue;
    if (typeof text !== "string") continue;
    const normalized = normalizeHighlightText(text);
    if (normalized) segments.push({ block, text: normalized });
  }
  return segments.length ? segments : null;
}

function elementRange(element: Element): Range {
  const range = document.createRange();
  range.selectNodeContents(element);
  return range;
}

/** Overlap of two ranges, or null when they do not intersect. */
function intersectRanges(a: Range, b: Range): Range | null {
  const [startContainer, startOffset] =
    a.compareBoundaryPoints(Range.START_TO_START, b) >= 0
      ? [a.startContainer, a.startOffset]
      : [b.startContainer, b.startOffset];
  const [endContainer, endOffset] =
    a.compareBoundaryPoints(Range.END_TO_END, b) <= 0
      ? [a.endContainer, a.endOffset]
      : [b.endContainer, b.endOffset];

  const overlap = document.createRange();
  try {
    overlap.setStart(startContainer, startOffset);
    overlap.setEnd(endContainer, endOffset);
  } catch {
    return null;
  }
  return overlap.collapsed ? null : overlap;
}

/**
 * Read the current native selection, clamped to the article body.
 *
 * Returns the selected text plus per-block segments, which lets the reader
 * paint the highlight back exactly where it came from, across paragraphs.
 */
export function readSelection(root: HTMLElement): { text: string; segments: HighlightSegment[] } | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;

  const raw = selection.getRangeAt(0);
  if (!root.contains(raw.commonAncestorContainer)) return null;
  if (!raw.intersectsNode(root)) return null;

  const clipped = intersectRanges(raw, elementRange(root));
  if (!clipped) return null;

  const segments: HighlightSegment[] = [];
  Array.from(root.children).forEach((block, index) => {
    if (!clipped.intersectsNode(block)) return;
    const part = intersectRanges(clipped, elementRange(block));
    if (!part) return;
    const text = normalizeHighlightText(part.toString());
    if (text) segments.push({ block: index, text });
  });

  if (!segments.length) return null;
  const text = normalizeHighlightText(segments.map((segment) => segment.text).join(" "));
  if (!text) return null;
  return { text, segments };
}

type PositionedTextNode = { node: Text; start: number; end: number };

function collectTextNodes(root: Node): PositionedTextNode[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: PositionedTextNode[] = [];
  let offset = 0;
  let current = walker.nextNode();
  while (current) {
    const node = current as Text;
    const length = node.data.length;
    if (length) {
      nodes.push({ node, start: offset, end: offset + length });
      offset += length;
    }
    current = walker.nextNode();
  }
  return nodes;
}

/** Whitespace-tolerant pattern: rendered text may have collapsed differently. */
function textPattern(text: string): RegExp {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(escaped.split(/\s+/).join("\\s+"), "g");
}

function wrapTextRange(nodes: PositionedTextNode[], start: number, end: number) {
  for (const item of nodes) {
    if (item.end <= start) continue;
    if (item.start >= end) break;

    const localStart = Math.max(start, item.start) - item.start;
    const localEnd = Math.min(end, item.end) - item.start;
    if (localEnd <= localStart) continue;

    const node = item.node;
    if (!node.isConnected) continue;

    // Split so the selected characters live in their own text node. Ranges are
    // applied last-to-first, so earlier offsets stay valid after a split.
    const target = localStart > 0 ? node.splitText(localStart) : node;
    const length = localEnd - localStart;
    if (length < target.data.length) target.splitText(length);
    if (!target.data.length) continue;

    const mark = document.createElement("mark");
    mark.setAttribute(MARK_ATTRIBUTE, "true");
    mark.className = "fw-highlight";
    target.parentNode?.insertBefore(mark, target);
    mark.appendChild(target);
  }
}

function paintBlock(block: HTMLElement, texts: string[]) {
  const nodes = collectTextNodes(block);
  if (!nodes.length) return;
  const raw = nodes.map((item) => item.node.data).join("");
  if (!raw) return;

  const matches: { start: number; end: number }[] = [];
  for (const text of texts) {
    const pattern = textPattern(text);
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(raw))) {
      const start = match.index;
      const end = start + match[0].length;
      if (!matches.some((range) => start < range.end && end > range.start)) {
        matches.push({ start, end });
      }
      if (pattern.lastIndex === match.index) pattern.lastIndex += 1;
    }
  }

  matches.sort((a, b) => b.start - a.start);
  for (const match of matches) wrapTextRange(nodes, match.start, match.end);
}

export function clearHighlights(root: ParentNode) {
  root.querySelectorAll(`mark[${MARK_ATTRIBUTE}]`).forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
    parent.removeChild(mark);
    parent.normalize();
  });
}

/**
 * Paint saved highlights back into the rendered article.
 *
 * Newer highlights carry per-block segments; older rows fall back to finding
 * their text inside the first matching block.
 */
export function paintHighlights(root: HTMLElement, highlights: Highlight[]) {
  clearHighlights(root);

  const blocks = Array.from(root.children) as HTMLElement[];
  if (!blocks.length) return;

  const byBlock = new Map<number, string[]>();

  for (const highlight of highlights) {
    const segments: HighlightSegment[] = highlight.segments?.length
      ? highlight.segments
      : [{ block: -1, text: highlight.text }];

    for (const segment of segments) {
      const text = normalizeHighlightText(segment.text);
      if (!text) continue;

      let block = segment.block;
      if (block < 0 || block >= blocks.length) {
        block = blocks.findIndex((element) =>
          normalizeHighlightText(element.textContent ?? "").includes(text),
        );
      }
      if (block < 0 || block >= blocks.length) continue;

      const texts = byBlock.get(block) ?? [];
      if (!texts.includes(text)) texts.push(text);
      byBlock.set(block, texts);
    }
  }

  for (const [block, texts] of byBlock) paintBlock(blocks[block], texts);
}

export function groupHighlightsByIdea(highlights: Highlight[]) {
  const grouped = new Map<string, Highlight[]>();
  for (const highlight of highlights) {
    const list = grouped.get(highlight.ideaId) ?? [];
    list.push(highlight);
    grouped.set(highlight.ideaId, list);
  }
  return grouped;
}
