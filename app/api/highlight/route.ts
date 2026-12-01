import { z } from "zod";
import { currentUser, apiError, assertSameOrigin, json, readJson } from "@/lib/api";
import { execute, query } from "@/lib/db";
import { allIdeas, ideaById } from "@/lib/content";
import { parseHighlightSegments } from "@/lib/highlight";
import type { Highlight } from "@/lib/types";

export const runtime = "nodejs";

const schema = z.object({ id: z.string().min(1).max(80) });

type Row = {
  id: string;
  idea_id: string;
  text: string;
  note: string | null;
  segments: unknown;
  created_at: string;
};

function toHighlight(row: Row): Highlight {
  return {
    id: row.id,
    ideaId: row.idea_id,
    text: row.text,
    note: row.note,
    segments: parseHighlightSegments(row.segments),
    createdAt: new Date(row.created_at).toISOString(),
  };
}

const COLUMNS = "id, idea_id, text, note, segments, created_at";

export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) return apiError("Unauthorized.", 401);

  const params = new URL(request.url).searchParams;
  const ideaId = params.get("ideaId");
  const article = params.get("article");

  if (ideaId) {
    if (!ideaById.has(ideaId)) return apiError("Unknown idea.", 404);
    const rows = await query<Row>(
      `SELECT ${COLUMNS} FROM highlights WHERE user_id = $1 AND idea_id = $2 ORDER BY created_at ASC`,
      [user.id, ideaId],
    );
    return json({ highlights: rows.map(toHighlight) });
  }

  if (article) {
    const ids = allIdeas.filter((idea) => idea.article === article).map((idea) => idea.id);
    if (!ids.length) return json({ highlights: [] });

    const placeholders = ids.map((_, index) => `$${index + 2}`).join(", ");
    const rows = await query<Row>(
      `SELECT ${COLUMNS} FROM highlights WHERE user_id = $1 AND idea_id IN (${placeholders}) ORDER BY created_at ASC`,
      [user.id, ...ids],
    );
    return json({ highlights: rows.map(toHighlight) });
  }

  return apiError("Missing ideaId or article.", 400);
}

export async function DELETE(request: Request) {
  if (!assertSameOrigin(request)) return apiError("Invalid request origin.", 403);
  const user = await currentUser();
  if (!user) return apiError("Unauthorized.", 401);

  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) return apiError("Invalid request.", 400);

  await execute("DELETE FROM highlights WHERE id = $1 AND user_id = $2", [parsed.data.id, user.id]);
  return json({ ok: true });
}
