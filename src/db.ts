/**
 * Доступ к общей Postgres-базе сайта (та же схема, что создаёт midora-site).
 */
import { neon } from "@neondatabase/serverless";
import { config } from "./config.js";

const sql = neon(config.databaseUrl);

export type Row = Record<string, unknown>;

export async function query<T extends Row = Row>(text: string, params: unknown[] = []): Promise<T[]> {
  return (await sql(text, params)) as T[];
}

export type ComplaintRow = {
  id: number;
  thread_id: number;
  server_id: string;
  kind: string;
  title: string;
  url: string;
  author: string | null;
  static_ids: string[];
  status: string;
  verdict: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
};

export async function upsertComplaint(input: {
  threadId: number;
  serverId: string;
  kind: string;
  title: string;
  url: string;
  author: string | null;
  staticIds: string[];
  firstPost: string | null;
  createdAt: Date;
}): Promise<{ id: number; inserted: boolean }> {
  const rows = await query<{ id: number; inserted: boolean }>(
    `INSERT INTO complaints (thread_id, server_id, kind, title, url, author, static_ids, first_post, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (thread_id) DO UPDATE SET
       title = EXCLUDED.title,
       author = EXCLUDED.author,
       static_ids = EXCLUDED.static_ids,
       first_post = COALESCE(EXCLUDED.first_post, complaints.first_post),
       updated_at = now()
     RETURNING id, (xmax = 0) AS inserted`,
    [
      input.threadId,
      input.serverId,
      input.kind,
      input.title,
      input.url,
      input.author,
      input.staticIds,
      input.firstPost,
      input.createdAt.toISOString(),
    ],
  );
  return rows[0];
}

/** Пользователи, отслеживающие любой из данных ID на данном сервере. */
export async function findMatchingUsers(serverId: string, staticIds: string[]): Promise<
  { user_id: string; notify_new_complaint: boolean; notify_verdict: boolean }[]
> {
  if (staticIds.length === 0) return [];
  return query(
    `SELECT DISTINCT u.id AS user_id, u.notify_new_complaint, u.notify_verdict
     FROM tracked_ids t
     JOIN users u ON u.id = t.user_id
     WHERE t.server_id = $1 AND t.static_id = ANY ($2)`,
    [serverId, staticIds],
  );
}

export async function insertNotification(input: {
  userId: string;
  type: "new_complaint" | "verdict";
  complaintId: number;
  title: string;
  body: string | null;
  link: string;
}): Promise<void> {
  await query(
    `INSERT INTO notifications (user_id, type, complaint_id, title, body, link)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [input.userId, input.type, input.complaintId, input.title, input.body, input.link],
  );
}

export async function markResolved(threadId: number, verdict: string | null): Promise<number | null> {
  const rows = await query<{ id: number }>(
    `UPDATE complaints SET status = 'resolved', verdict = COALESCE($2, verdict), resolved_at = now(), updated_at = now()
     WHERE thread_id = $1 AND status != 'resolved'
     RETURNING id`,
    [threadId, verdict],
  );
  return rows[0]?.id ?? null;
}

export async function getComplaintByThread(threadId: number): Promise<ComplaintRow | null> {
  const rows = await query<ComplaintRow>(`SELECT * FROM complaints WHERE thread_id = $1`, [threadId]);
  return rows[0] ?? null;
}

/** Открытые жалобы для периодической перепроверки статуса (страница темы может уже иметь вердикт). */
export async function listOpenComplaints(limit = 300): Promise<ComplaintRow[]> {
  return query<ComplaintRow>(
    `SELECT * FROM complaints WHERE status != 'resolved' ORDER BY updated_at ASC LIMIT $1`,
    [limit],
  );
}

export async function setStatus(id: number, status: "new" | "in_review" | "resolved", verdict?: string | null): Promise<void> {
  await query(
    `UPDATE complaints SET status = $2, verdict = COALESCE($3, verdict),
       resolved_at = CASE WHEN $2 = 'resolved' THEN now() ELSE resolved_at END,
       updated_at = now()
     WHERE id = $1`,
    [id, status, verdict ?? null],
  );
}

/* ---------- Мониторинг самого бота (админ-панель сайта) ---------- */

/** Гарантирует наличие таблиц мониторинга (на случай запуска бота раньше сайта). */
export async function ensureMonitorTables(): Promise<void> {
  // Neon не принимает несколько команд за один запрос — по одному выражению.
  await query(`CREATE TABLE IF NOT EXISTS bot_status (
    id INTEGER PRIMARY KEY,
    last_poll_at TIMESTAMPTZ,
    last_ok BOOLEAN,
    latency_ms INTEGER,
    complaints_total INTEGER,
    notifications_sent INTEGER,
    dm_sent INTEGER,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await query(`CREATE TABLE IF NOT EXISTS bot_logs (
    id BIGSERIAL PRIMARY KEY,
    level TEXT NOT NULL DEFAULT 'info',
    message TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await query(`CREATE INDEX IF NOT EXISTS bot_logs_created_idx ON bot_logs(created_at DESC)`);
  await query(`CREATE TABLE IF NOT EXISTS moderators (
    discord_id TEXT PRIMARY KEY,
    note TEXT,
    added_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await query(`CREATE TABLE IF NOT EXISTS support_requests (
    id BIGSERIAL PRIMARY KEY,
    user_id TEXT NOT NULL,
    username TEXT,
    subject TEXT,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await query(`CREATE INDEX IF NOT EXISTS support_requests_status_idx ON support_requests(status, created_at DESC)`);
}

/** Heartbeat после цикла поллинга: время, задержка форума, счётчики. */
export async function heartbeat(input: {
  ok: boolean;
  latencyMs: number | null;
  notificationsSent?: number;
  dmSent?: number;
}): Promise<void> {
  try {
    await query(
      `INSERT INTO bot_status (id, last_poll_at, last_ok, latency_ms, complaints_total, notifications_sent, dm_sent, updated_at)
       VALUES (1, now(), $1, $2,
               (SELECT count(*) FROM complaints),
               COALESCE((SELECT count(*) FROM notifications), 0),
               $3, now())
       ON CONFLICT (id) DO UPDATE SET
         last_poll_at = now(),
         last_ok = EXCLUDED.last_ok,
         latency_ms = EXCLUDED.latency_ms,
         complaints_total = EXCLUDED.complaints_total,
         notifications_sent = EXCLUDED.notifications_sent,
         dm_sent = bot_status.dm_sent + EXCLUDED.dm_sent,
         updated_at = now()`,
      [input.ok, input.latencyMs, input.dmSent ?? 0],
    );
  } catch (err) {
    console.warn("[db] heartbeat не записался:", (err as Error).message);
  }
}

/** Строка в «консоль» админ-панели. Храним не более 500 последних записей. */
export async function logBot(level: "info" | "ok" | "warn" | "error", message: string): Promise<void> {
  try {
    await query(`INSERT INTO bot_logs (level, message) VALUES ($1, $2)`, [level, message.slice(0, 900)]);
    await query(
      `DELETE FROM bot_logs WHERE id < (SELECT COALESCE(MAX(id), 0) FROM bot_logs) - 500`,
    );
  } catch {
    /* лог не критичен */
  }
}
