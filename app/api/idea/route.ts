import crypto from "node:crypto";
import { z } from "zod";
import { currentUser, apiError, assertSameOrigin, json, readJson } from "@/lib/api";
import { execute, query } from "@/lib/db";
import { ideaById } from "@/lib/content";
import { todayIn } from "@/lib/utils";

import { parseHighlightSegments } from "@/lib/highlight";
import type { HighlightSegment } from "@/lib/types";

export const runtime = "nodejs";

type ExistingRow = {
  id: string;
  text: string;
  segments: unknown;
};

/**
 * Compare two anchored highlights per block. Returns whether one contains the
 * other, so a re-selection that grows or shrinks an existing line updates it
 * instead of creating a second, overlapping row.
 */
function compareSegments(
  existing: HighlightSegment[] | null,
  incoming: HighlightSegment[] | null,
): "existing-covers-new" | "new-covers-existing" | null {
  if (!existing?.length || !incoming?.length) return null;

  const byBlock = (segments: HighlightSegment[]) => {
    const map = new Map<number, string>();
    for (const segment of segments) {
      map.set(segment.block, [map.get(segment.block), segment.text].filter(Boolean).join(" "));
    }
    return map;
  };

  const a = byBlock(existing);
  const b = byBlock(incoming);

  let relation: "existing-covers-new" | "new-covers-existing" | null = null;
  for (const [block, incomingText] of b) {
    const existingText = a.get(block);
    if (!existingText) return null;
    if (!existingText.includes(incomingText) && !incomingText.includes(existingText)) {
      return null;
    }
    if (existingText.includes(incomingText) && incomingText.length < existingText.length) {
      relation = "existing-covers-new";
    } else if (incomingText.includes(existingText) && existingText.length < incomingText.length) {
      relation = "new-covers-existing";
    }
  }
  return relation;
}

async function updateNote(id: string, userId: string, note: string) {
  await execute("UPDATE highlights SET note = $1 WHERE id = $2 AND user_id = $3", [note, id, userId]);
}

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("like"), ideaId: z.string().min(1).max(160), value: z.boolean() }),
  z.object({ action: z.literal("save"), ideaId: z.string().min(1).max(160), value: z.boolean() }),
  z.object({
    action: z.literal("read"),
    ideaId: z.string().min(1).max(160),
    seconds: z.number().int().min(0).max(3600).optional(),
  }),
  z.object({
    action: z.literal("highlight"),
    ideaId: z.string().min(1).max(160),
    text: z.string().trim().min(2).max(800),
    note: z.string().trim().max(500).optional(),
    segments: z
      .array(
        z.object({
          block: z.number().int().min(0).max(400),
          text: z.string().trim().min(1).max(800),
        }),
      )
      .max(100)
      .optional(),
  }),
  z.object({
    action: z.literal("collection"),
    ideaId: z.string().min(1).max(160),
    collectionId: z.string().min(1).max(80),
    value: z.boolean(),
  }),
]);

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) return apiError("Invalid request origin.", 403);
  const user = await currentUser();
  if (!user) return apiError("Unauthorized.", 401);

  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) return apiError("Invalid request.", 400);
  const body = parsed.data;

  if (!ideaById.has(body.ideaId)) return apiError("Unknown idea.", 404);

  if (body.action === "like" || body.action === "save") {
    const column = body.action === "like" ? "liked" : "saved";
    await execute(
      `INSERT INTO idea_state (user_id, idea_id, ${column})
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id, idea_id)
       DO UPDATE SET ${column} = $3, updated_at = now()`,
      [user.id, body.ideaId, body.value],
    );
    return json({ ok: true });
  }

  if (body.action === "read") {
    const day = todayIn(user.timezone);
    await execute(
      `INSERT INTO idea_state (user_id, idea_id, read_count)
       VALUES ($1, $2, 1)
       ON CONFLICT (user_id, idea_id)
       DO UPDATE SET read_count = idea_state.read_count + 1, updated_at = now()`,
      [user.id, body.ideaId],
    );
    await execute(
      "INSERT INTO reads (id, user_id, idea_id, day, seconds) VALUES ($1, $2, $3, $4, $5)",
      [crypto.randomUUID(), user.id, body.ideaId, day, body.seconds ?? 0],
    );
    return json({ ok: true, day });
  }

  if (body.action === "highlight") {
    const text = body.text.replace(/\s+/g, " ").trim();
    if (text.length < 2) return apiError("Highlight is too short.", 400);
    const note = body.note?.trim() || null;
    const segments = body.segments?.length
      ? body.segments
          .map((segment) => ({
            block: segment.block,
            text: segment.text.replace(/\s+/g, " ").trim(),
          }))
          .filter((segment) => segment.text.length > 0)
      : null;

    // Repeat saves of the same line (or of a larger selection containing it)
    // update the existing row. That keeps the gallery de-duped and never earns
    // XP twice for the same passage.
    const existing = await query<ExistingRow>(
      "SELECT id, text, segments FROM highlights WHERE user_id = $1 AND idea_id = $2",
      [user.id, body.ideaId],
    );

    const normalized = existing.map((row) => ({
      ...row,
      normalized: row.text.replace(/\s+/g, " ").trim(),
      parsed: parseHighlightSegments(row.segments),
    }));

    const exact = normalized.find((row) => row.normalized === text);
    if (exact) {
      if (note) await updateNote(exact.id, user.id, note);
      return json({ ok: true, id: exact.id, duplicate: true });
    }

    const covering = normalized.find(
      (row) => compareSegments(row.parsed, segments) === "existing-covers-new",
    );
    if (covering) {
      if (note) await updateNote(covering.id, user.id, note);
      return json({ ok: true, id: covering.id, duplicate: true });
    }

    // A larger selection that fully contains an existing highlight grows the
    // longest matching row and absorbs any smaller rows it now covers.
    const extendable = normalized
      .filter((row) => compareSegments(row.parsed, segments) === "new-covers-existing")
      .sort((a, b) => b.normalized.length - a.normalized.length)[0];

    if (extendable) {
      await execute(
        "UPDATE highlights SET text = $1, segments = $2::jsonb, note = COALESCE($3, note) WHERE id = $4 AND user_id = $5",
        [text, JSON.stringify(segments), note, extendable.id, user.id],
      );
      const absorbed = normalized
        .filter(
          (row) =>
            row.id !== extendable.id &&
            compareSegments(row.parsed, segments) === "new-covers-existing",
        )
        .map((row) => row.id);
      if (absorbed.length) {
        const placeholders = absorbed.map((_, index) => `$${index + 2}`).join(", ");
        await execute(
          `DELETE FROM highlights WHERE user_id = $1 AND id IN (${placeholders})`,
          [user.id, ...absorbed],
        );
      }
      return json({ ok: true, id: extendable.id, duplicate: true, extended: true });
    }

    const id = crypto.randomUUID();
    await execute(
      "INSERT INTO highlights (id, user_id, idea_id, text, note, segments) VALUES ($1, $2, $3, $4, $5, $6::jsonb) ON CONFLICT DO NOTHING",
      [id, user.id, body.ideaId, text, note, segments ? JSON.stringify(segments) : null],
    );
    return json({ ok: true, id, duplicate: false });
  }

  // collection toggle
  const owned = await query<{ id: string }>(
    "SELECT id FROM collections WHERE id = $1 AND user_id = $2 LIMIT 1",
    [body.collectionId, user.id],
  );
  if (!owned.length) return apiError("Collection not found.", 404);

  if (body.value) {
    await execute(
      "INSERT INTO collection_items (collection_id, idea_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
      [body.collectionId, body.ideaId],
    );
    await execute(
      `INSERT INTO idea_state (user_id, idea_id, saved)
       VALUES ($1, $2, TRUE)
       ON CONFLICT (user_id, idea_id)
       DO UPDATE SET saved = TRUE, updated_at = now()`,
      [user.id, body.ideaId],
    );
  } else {
    await execute("DELETE FROM collection_items WHERE collection_id = $1 AND idea_id = $2", [
      body.collectionId,
      body.ideaId,
    ]);
  }
  return json({ ok: true });
}
