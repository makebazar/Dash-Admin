import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { cookies } from "next/headers";
import { getPool, query } from "@/db";
import { verifySessionValue } from "@/lib/session";
import { sendPushToUsers } from "@/lib/push-sender";
import type {
  ChatAckUser,
  ChatAttachment,
  ChatMember,
  ChatMessageItem,
  ChatMessageMetadata,
  ChatMessageType,
  ChatReactionGroup,
  ChatRealtimeEvent,
  ChatTopicColor,
  ChatTopicIcon,
  ChatTopicSummary,
} from "./chat-types";

export class ChatAccessError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export interface ChatMemberContext {
  userId: string;
  fullName: string;
  clubId: number;
  clubName: string;
  isOwner: boolean;
  isManager: boolean;
  roleLabel: string;
}

const DEFAULT_TOPICS: Array<{
  slug: string;
  title: string;
  description: string;
  icon: ChatTopicIcon;
  accentColor: ChatTopicColor;
  isPinned: boolean;
}> = [
  {
    slug: "general",
    title: "Общий",
    description: "Объявления, новости и общие вопросы по клубу",
    icon: "hash",
    accentColor: "slate",
    isPinned: true,
  },
  {
    slug: "shifts",
    title: "Передача смен",
    description: "Открытие и закрытие смен, касса, заметки сменщикам",
    icon: "clock",
    accentColor: "blue",
    isPinned: true,
  },
  {
    slug: "issues",
    title: "Поломки и техника",
    description: "Неисправности ПК, периферии и заявки в ремонт",
    icon: "wrench",
    accentColor: "amber",
    isPinned: false,
  },
  {
    slug: "bar",
    title: "Бар и закупки",
    description: "Остатки, приёмка поставок и заявки на закупку",
    icon: "coffee",
    accentColor: "emerald",
    isPinned: false,
  },
];

const CHAT_NOTIFY_CHANNEL = "dashadmin_chat";
const PROCESS_ORIGIN_ID = randomUUID();

declare global {
  var __dashadminChatBus: EventEmitter | undefined;
  var __dashadminChatSchemaReady: Promise<void> | undefined;
  var __dashadminChatPgListenerStarted: boolean | undefined;
}

function getChatBus(): EventEmitter {
  if (!globalThis.__dashadminChatBus) {
    const bus = new EventEmitter();
    bus.setMaxListeners(500);
    globalThis.__dashadminChatBus = bus;
  }
  return globalThis.__dashadminChatBus;
}

export function ensureChatRealtimeListener(): void {
  if (globalThis.__dashadminChatPgListenerStarted) return;
  globalThis.__dashadminChatPgListenerStarted = true;

  const connect = async () => {
    try {
      const client = await getPool().connect();
      await client.query(`LISTEN ${CHAT_NOTIFY_CHANNEL}`);

      client.on("notification", (msg) => {
        if (msg.channel !== CHAT_NOTIFY_CHANNEL || !msg.payload) return;
        try {
          const parsed = JSON.parse(msg.payload) as {
            origin?: string;
            clubId?: number;
            event?: ChatRealtimeEvent;
          };
          if (!parsed.clubId || !parsed.event) return;
          if (parsed.origin === PROCESS_ORIGIN_ID) return;
          getChatBus().emit(`club:${parsed.clubId}`, parsed.event);
        } catch {
          // ignore malformed payload
        }
      });

      const reconnect = () => {
        try {
          client.release(true);
        } catch {
          // ignore release error
        }
        setTimeout(() => {
          void connect();
        }, 3000);
      };

      client.once("error", reconnect);
      client.once("end", reconnect);
    } catch {
      setTimeout(() => {
        void connect();
      }, 5000);
    }
  };

  void connect();
}

export function publishChatEvent(clubId: number, event: ChatRealtimeEvent): void {
  getChatBus().emit(`club:${clubId}`, event);

  try {
    const payload = JSON.stringify({ origin: PROCESS_ORIGIN_ID, clubId, event });
    // Postgres NOTIFY payload limit is 8000 bytes
    if (Buffer.byteLength(payload, "utf8") <= 7500) {
      void query(`SELECT pg_notify($1, $2)`, [CHAT_NOTIFY_CHANNEL, payload]).catch(() => {});
    }
  } catch {
    // ignore serialization error
  }
}

export function subscribeChatEvents(
  clubId: number,
  listener: (event: ChatRealtimeEvent) => void
): () => void {
  ensureChatRealtimeListener();
  const channel = `club:${clubId}`;
  const bus = getChatBus();
  bus.on(channel, listener);
  return () => {
    bus.off(channel, listener);
  };
}

export async function ensureChatSchema(): Promise<void> {
  if (!globalThis.__dashadminChatSchemaReady) {
    globalThis.__dashadminChatSchemaReady = (async () => {
      await query(`
        CREATE TABLE IF NOT EXISTS chat_topics (
          id BIGSERIAL PRIMARY KEY,
          club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
          kind VARCHAR(16) NOT NULL DEFAULT 'topic' CHECK (kind IN ('topic', 'dm')),
          slug VARCHAR(64),
          title VARCHAR(120) NOT NULL,
          description TEXT,
          icon VARCHAR(32) NOT NULL DEFAULT 'hash',
          accent_color VARCHAR(16) NOT NULL DEFAULT 'slate',
          is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
          is_closed BOOLEAN NOT NULL DEFAULT FALSE,
          allowed_roles TEXT[],
          dm_user_a UUID REFERENCES users(id) ON DELETE CASCADE,
          dm_user_b UUID REFERENCES users(id) ON DELETE CASCADE,
          created_by UUID REFERENCES users(id) ON DELETE SET NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          last_message_at TIMESTAMPTZ
        )
      `);
      await query(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_topics_club_slug
        ON chat_topics (club_id, slug) WHERE slug IS NOT NULL
      `);
      await query(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_topics_dm_pair
        ON chat_topics (club_id, LEAST(dm_user_a, dm_user_b), GREATEST(dm_user_a, dm_user_b))
        WHERE kind = 'dm' AND dm_user_a IS NOT NULL AND dm_user_b IS NOT NULL
      `);
      await query(`
        CREATE INDEX IF NOT EXISTS idx_chat_topics_club_order
        ON chat_topics (club_id, kind, is_pinned DESC, last_message_at DESC NULLS LAST, id ASC)
      `);
      await query(`
        CREATE TABLE IF NOT EXISTS chat_messages (
          id BIGSERIAL PRIMARY KEY,
          topic_id BIGINT NOT NULL REFERENCES chat_topics(id) ON DELETE CASCADE,
          club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
          sender_id UUID REFERENCES users(id) ON DELETE SET NULL,
          message_type VARCHAR(24) NOT NULL DEFAULT 'text'
            CHECK (message_type IN ('text', 'system', 'shift_card', 'issue_card')),
          body TEXT NOT NULL DEFAULT '',
          attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
          metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
          reply_to_id BIGINT REFERENCES chat_messages(id) ON DELETE SET NULL,
          forwarded_from_id BIGINT REFERENCES chat_messages(id) ON DELETE SET NULL,
          is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
          requires_ack BOOLEAN NOT NULL DEFAULT FALSE,
          edited_at TIMESTAMPTZ,
          deleted_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await query(`
        CREATE INDEX IF NOT EXISTS idx_chat_messages_topic_id
        ON chat_messages (topic_id, id DESC)
      `);
      await query(`
        CREATE TABLE IF NOT EXISTS chat_reactions (
          message_id BIGINT NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
          user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          emoji VARCHAR(16) NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (message_id, user_id, emoji)
        )
      `);
      await query(`
        CREATE TABLE IF NOT EXISTS chat_read_states (
          topic_id BIGINT NOT NULL REFERENCES chat_topics(id) ON DELETE CASCADE,
          user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          last_read_message_id BIGINT NOT NULL DEFAULT 0,
          is_muted BOOLEAN NOT NULL DEFAULT FALSE,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (topic_id, user_id)
        )
      `);
      await query(`
        CREATE TABLE IF NOT EXISTS chat_acknowledgements (
          message_id BIGINT NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
          user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          acknowledged_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (message_id, user_id)
        )
      `);
      await query(`
        CREATE TABLE IF NOT EXISTS chat_typing_states (
          topic_id BIGINT NOT NULL REFERENCES chat_topics(id) ON DELETE CASCADE,
          user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          full_name TEXT NOT NULL DEFAULT 'Пользователь',
          expires_at TIMESTAMPTZ NOT NULL,
          PRIMARY KEY (topic_id, user_id)
        )
      `);
    })().catch((err) => {
      globalThis.__dashadminChatSchemaReady = undefined;
      throw err;
    });
  }
  await globalThis.__dashadminChatSchemaReady;
}

export async function ensureDefaultClubTopics(clubId: number): Promise<void> {
  await ensureChatSchema();
  for (const t of DEFAULT_TOPICS) {
    await query(
      `INSERT INTO chat_topics (club_id, kind, slug, title, description, icon, accent_color, is_pinned)
       VALUES ($1, 'topic', $2, $3, $4, $5, $6, $7)
       ON CONFLICT (club_id, slug) WHERE slug IS NOT NULL DO NOTHING`,
      [clubId, t.slug, t.title, t.description, t.icon, t.accentColor, t.isPinned]
    );
  }
}

export function isManagementRole(role: string | null | undefined): boolean {
  if (!role) return false;
  const r = role.trim().toLowerCase();
  return r === "владелец" || r === "управляющий" || r === "manager" || r === "owner";
}

export async function getChatMemberContext(clubIdRaw: string | number): Promise<ChatMemberContext> {
  const clubId = Number(clubIdRaw);
  if (!Number.isInteger(clubId) || clubId <= 0) {
    throw new ChatAccessError("Invalid clubId", 400);
  }

  const signedCookie = (await cookies()).get("session_user_id")?.value;
  const userId = signedCookie ? verifySessionValue(signedCookie) : null;
  if (!userId) {
    throw new ChatAccessError("Unauthorized", 401);
  }

  const res = await query(
    `SELECT
       c.id AS club_id,
       c.name AS club_name,
       c.owner_id,
       u.full_name,
       ce.role AS employee_role,
       ce.is_active AS employee_active,
       ce.dismissed_at
     FROM clubs c
     JOIN users u ON u.id = $2
     LEFT JOIN club_employees ce
       ON ce.club_id = c.id
      AND ce.user_id = $2
      AND ce.is_active = TRUE
      AND ce.dismissed_at IS NULL
     WHERE c.id = $1`,
    [clubId, userId]
  );

  if ((res.rowCount || 0) === 0) {
    throw new ChatAccessError("Club not found", 404);
  }

  const row = res.rows[0];
  const isOwner = row.owner_id === userId || row.employee_role === "Владелец";
  const isActiveEmployee = Boolean(row.employee_active && !row.dismissed_at);

  if (!isOwner && !isActiveEmployee) {
    throw new ChatAccessError("Forbidden", 403);
  }

  const isManager = isOwner || isManagementRole(row.employee_role);
  const roleLabel = isOwner
    ? "Владелец"
    : row.employee_role || "Сотрудник";

  return {
    userId,
    fullName: row.full_name || "Сотрудник",
    clubId,
    clubName: row.club_name || "Клуб",
    isOwner,
    isManager,
    roleLabel,
  };
}

export function canMemberAccessTopic(
  topic: {
    kind: string;
    dm_user_a?: string | null;
    dm_user_b?: string | null;
    allowed_roles?: string[] | null;
  },
  ctx: Pick<ChatMemberContext, "userId" | "isOwner" | "isManager">
): boolean {
  if (topic.kind === "dm") {
    return topic.dm_user_a === ctx.userId || topic.dm_user_b === ctx.userId;
  }

  const allowed = topic.allowed_roles;
  if (!allowed || allowed.length === 0) return true;
  if (ctx.isOwner) return true;
  if (ctx.isManager && (allowed.includes("manager") || allowed.includes("owner"))) {
    return true;
  }
  return allowed.includes("employee");
}

export async function getClubChatMembers(clubId: number): Promise<ChatMember[]> {
  const res = await query(
    `SELECT DISTINCT ON (u.id)
       u.id AS user_id,
       u.full_name,
       CASE
         WHEN c.owner_id = u.id THEN 'Владелец'
         ELSE COALESCE(ce.role, 'Сотрудник')
       END AS role_label,
       (c.owner_id = u.id OR ce.role = 'Владелец') AS is_owner
     FROM clubs c
     JOIN users u ON u.id = c.owner_id
     LEFT JOIN club_employees ce
       ON ce.club_id = c.id AND ce.user_id = u.id AND ce.is_active = TRUE AND ce.dismissed_at IS NULL
     WHERE c.id = $1

     UNION

     SELECT DISTINCT ON (u.id)
       u.id AS user_id,
       u.full_name,
       COALESCE(ce.role, 'Сотрудник') AS role_label,
       (ce.role = 'Владелец') AS is_owner
     FROM club_employees ce
     JOIN users u ON u.id = ce.user_id
     WHERE ce.club_id = $1
       AND ce.is_active = TRUE
       AND ce.dismissed_at IS NULL`,
    [clubId]
  );

  const byId = new Map<string, ChatMember>();
  for (const row of res.rows) {
    const existing = byId.get(row.user_id);
    const isOwner = Boolean(row.is_owner || existing?.isOwner);
    const roleLabel = isOwner ? "Владелец" : row.role_label || "Сотрудник";
    byId.set(row.user_id, {
      userId: row.user_id,
      fullName: row.full_name || "Пользователь",
      roleLabel,
      isOwner,
      isManager: isOwner || isManagementRole(roleLabel),
    });
  }

  return Array.from(byId.values()).sort((a, b) => {
    if (a.isOwner !== b.isOwner) return a.isOwner ? -1 : 1;
    if (a.isManager !== b.isManager) return a.isManager ? -1 : 1;
    return a.fullName.localeCompare(b.fullName, "ru");
  });
}

export async function listTopicsForMember(
  ctx: ChatMemberContext,
  members: ChatMember[]
): Promise<ChatTopicSummary[]> {
  await ensureDefaultClubTopics(ctx.clubId);

  const memberById = new Map(members.map((m) => [m.userId, m]));

  const res = await query(
    `SELECT
       t.*,
       COALESCE(rs.last_read_message_id, 0) AS last_read_message_id,
       COALESCE(rs.is_muted, FALSE) AS is_muted,
       (
         SELECT COUNT(*)::int
         FROM chat_messages m
         WHERE m.topic_id = t.id
           AND m.deleted_at IS NULL
           AND m.id > COALESCE(rs.last_read_message_id, 0)
           AND (m.sender_id IS NULL OR m.sender_id <> $2)
       ) AS unread_count,
       (
         SELECT COUNT(*)::int
         FROM chat_messages m
         WHERE m.topic_id = t.id
           AND m.deleted_at IS NULL
           AND m.id > COALESCE(rs.last_read_message_id, 0)
           AND m.sender_id IS NOT NULL
           AND m.sender_id <> $2
           AND (
             COALESCE(m.metadata->'mentions', '[]'::jsonb) ? $2::text
             OR COALESCE(m.metadata->>'mentionAll', 'false') = 'true'
             OR m.reply_to_id IN (
               SELECT rm.id FROM chat_messages rm WHERE rm.topic_id = t.id AND rm.sender_id = $2
             )
           )
       ) AS unread_mentions_count,
       (
         SELECT COUNT(*)::int
         FROM chat_reactions r
         JOIN chat_messages m ON m.id = r.message_id
         WHERE m.topic_id = t.id
           AND m.deleted_at IS NULL
           AND m.sender_id = $2
           AND r.user_id <> $2
           AND r.created_at > COALESCE(rs.updated_at, '1970-01-01'::timestamptz)
       ) AS unread_reactions_count,
       lm.id AS lm_id,
       lm.body AS lm_body,
       lm.message_type AS lm_type,
       lm.attachments AS lm_attachments,
       lm.created_at AS lm_created_at,
       COALESCE(lmu.full_name, 'DashAdmin') AS lm_sender_name
     FROM chat_topics t
     LEFT JOIN chat_read_states rs
       ON rs.topic_id = t.id AND rs.user_id = $2
     LEFT JOIN LATERAL (
       SELECT id, sender_id, body, message_type, attachments, created_at
       FROM chat_messages
       WHERE topic_id = t.id AND deleted_at IS NULL
       ORDER BY id DESC
       LIMIT 1
     ) lm ON TRUE
     LEFT JOIN users lmu ON lmu.id = lm.sender_id
     WHERE t.club_id = $1
     ORDER BY
       t.is_pinned DESC,
       COALESCE(t.last_message_at, t.created_at) DESC,
       t.id ASC`,
    [ctx.clubId, ctx.userId]
  );

  const topics: ChatTopicSummary[] = [];
  for (const row of res.rows) {
    if (!canMemberAccessTopic(row, ctx)) continue;

    let dmPeer: ChatMember | null = null;
    let title: string = row.title;
    if (row.kind === "dm") {
      const peerId = row.dm_user_a === ctx.userId ? row.dm_user_b : row.dm_user_a;
      const resolvedPeer: ChatMember = (peerId && memberById.get(peerId)) || {
        userId: peerId || "",
        fullName: row.title || "Сотрудник",
        roleLabel: "Сотрудник",
        isOwner: false,
        isManager: false,
      };
      dmPeer = resolvedPeer;
      title = resolvedPeer.fullName;
    }

    const attachments: ChatAttachment[] = Array.isArray(row.lm_attachments)
      ? row.lm_attachments
      : [];

    topics.push({
      id: Number(row.id),
      clubId: Number(row.club_id),
      kind: row.kind,
      slug: row.slug || null,
      title,
      description: row.description || null,
      icon: (row.icon || "hash") as ChatTopicIcon,
      accentColor: (row.accent_color || "slate") as ChatTopicColor,
      isPinned: Boolean(row.is_pinned),
      isClosed: Boolean(row.is_closed),
      allowedRoles: Array.isArray(row.allowed_roles) ? row.allowed_roles : null,
      dmPeer,
      unreadCount: Number(row.unread_count || 0),
      unreadMentionsCount: Number(row.unread_mentions_count || 0),
      unreadReactionsCount: Number(row.unread_reactions_count || 0),
      isMuted: Boolean(row.is_muted),
      lastReadMessageId: Number(row.last_read_message_id || 0),
      lastMessageAt: row.last_message_at ? new Date(row.last_message_at).toISOString() : null,
      lastMessagePreview: row.lm_id
        ? {
            id: Number(row.lm_id),
            senderName: row.lm_sender_name,
            body: row.lm_body || "",
            messageType: row.lm_type as ChatMessageType,
            hasAttachments: attachments.length > 0,
            attachmentType: attachments[0]?.type,
            createdAt: new Date(row.lm_created_at).toISOString(),
          }
        : null,
    });
  }

  return topics;
}

export async function hydrateMessages(
  rows: any[],
  currentUserId: string,
  members: ChatMember[]
): Promise<ChatMessageItem[]> {
  if (rows.length === 0) return [];

  const memberById = new Map(members.map((m) => [m.userId, m]));
  const messageIds = rows.map((r) => Number(r.id));
  const replyIds = Array.from(
    new Set(rows.map((r) => r.reply_to_id).filter(Boolean).map(Number))
  );

  const [reactionsRes, acksRes, repliesRes] = await Promise.all([
    query(
      `SELECT r.message_id, r.user_id, r.emoji, COALESCE(u.full_name, 'Пользователь') AS full_name
       FROM chat_reactions r
       LEFT JOIN users u ON u.id = r.user_id
       WHERE r.message_id = ANY($1::bigint[])
       ORDER BY r.created_at ASC`,
      [messageIds]
    ),
    query(
      `SELECT a.message_id, a.user_id, a.acknowledged_at, COALESCE(u.full_name, 'Пользователь') AS full_name
       FROM chat_acknowledgements a
       LEFT JOIN users u ON u.id = a.user_id
       WHERE a.message_id = ANY($1::bigint[])
       ORDER BY a.acknowledged_at ASC`,
      [messageIds]
    ),
    replyIds.length > 0
      ? query(
          `SELECT m.id, m.body, m.attachments, m.deleted_at, COALESCE(u.full_name, 'DashAdmin') AS sender_name
           FROM chat_messages m
           LEFT JOIN users u ON u.id = m.sender_id
           WHERE m.id = ANY($1::bigint[])`,
          [replyIds]
        )
      : Promise.resolve({ rows: [] }),
  ]);

  const reactionsByMsg = new Map<number, Map<string, { count: number; reactedByMe: boolean; userNames: string[] }>>();
  for (const r of reactionsRes.rows) {
    const mid = Number(r.message_id);
    let emojiMap = reactionsByMsg.get(mid);
    if (!emojiMap) {
      emojiMap = new Map();
      reactionsByMsg.set(mid, emojiMap);
    }
    const existing = emojiMap.get(r.emoji) || { count: 0, reactedByMe: false, userNames: [] };
    existing.count += 1;
    if (r.user_id === currentUserId) existing.reactedByMe = true;
    existing.userNames.push(r.full_name);
    emojiMap.set(r.emoji, existing);
  }

  const acksByMsg = new Map<number, ChatAckUser[]>();
  for (const a of acksRes.rows) {
    const mid = Number(a.message_id);
    const list = acksByMsg.get(mid) || [];
    list.push({
      userId: a.user_id,
      fullName: a.full_name,
      acknowledgedAt: new Date(a.acknowledged_at).toISOString(),
    });
    acksByMsg.set(mid, list);
  }

  const replyMap = new Map<number, any>();
  for (const rep of repliesRes.rows) {
    replyMap.set(Number(rep.id), rep);
  }

  return rows.map((row) => {
    const id = Number(row.id);
    const sender = row.sender_id ? memberById.get(row.sender_id) : null;
    const attachments: ChatAttachment[] = Array.isArray(row.attachments) ? row.attachments : [];
    const metadata: ChatMessageMetadata =
      row.metadata && typeof row.metadata === "object" ? row.metadata : {};

    const emojiMap = reactionsByMsg.get(id);
    const reactions: ChatReactionGroup[] = emojiMap
      ? Array.from(emojiMap.entries()).map(([emoji, info]) => ({ emoji, ...info }))
      : [];

    const ackUsers = acksByMsg.get(id) || [];
    const replyRow = row.reply_to_id ? replyMap.get(Number(row.reply_to_id)) : null;
    const replyAttachments: ChatAttachment[] =
      replyRow && Array.isArray(replyRow.attachments) ? replyRow.attachments : [];

    return {
      id,
      topicId: Number(row.topic_id),
      clubId: Number(row.club_id),
      senderId: row.sender_id || null,
      senderName: row.sender_id
        ? row.sender_name || sender?.fullName || "Сотрудник"
        : "DashAdmin",
      senderRole: row.sender_id
        ? sender?.roleLabel || "Сотрудник"
        : "Система",
      messageType: (row.message_type || "text") as ChatMessageType,
      body: row.deleted_at ? "" : row.body || "",
      attachments: row.deleted_at ? [] : attachments,
      metadata,
      replyToId: row.reply_to_id ? Number(row.reply_to_id) : null,
      replyPreview: replyRow
        ? {
            id: Number(replyRow.id),
            senderName: replyRow.sender_name,
            body: replyRow.deleted_at ? "Сообщение удалено" : replyRow.body || "",
            attachmentType: replyAttachments[0]?.type,
            isDeleted: Boolean(replyRow.deleted_at),
          }
        : null,
      forwardedFromId: row.forwarded_from_id ? Number(row.forwarded_from_id) : null,
      isPinned: Boolean(row.is_pinned),
      requiresAck: Boolean(row.requires_ack),
      editedAt: row.edited_at ? new Date(row.edited_at).toISOString() : null,
      deletedAt: row.deleted_at ? new Date(row.deleted_at).toISOString() : null,
      createdAt: new Date(row.created_at).toISOString(),
      reactions,
      ackUsers,
      acknowledgedByMe: ackUsers.some((u) => u.userId === currentUserId),
    };
  });
}

export async function notifyClubChatPush(params: {
  clubId: number;
  clubName: string;
  topic: {
    id: number;
    kind: string;
    title: string;
    dm_user_a?: string | null;
    dm_user_b?: string | null;
    allowed_roles?: string[] | null;
  };
  senderId: string | null;
  senderName: string;
  body: string;
  attachmentType?: ChatAttachment["type"];
  mentionUserIds?: string[];
  mentionAll?: boolean;
}): Promise<void> {
  try {
    const members = await getClubChatMembers(params.clubId);
    const mutedRes = await query(
      `SELECT user_id FROM chat_read_states WHERE topic_id = $1 AND is_muted = TRUE`,
      [params.topic.id]
    );
    const mutedSet = new Set(mutedRes.rows.map((r: { user_id: string }) => r.user_id));
    const mentionSet = new Set(params.mentionUserIds || []);

    const ownerRecipients: string[] = [];
    const employeeRecipients: string[] = [];

    for (const m of members) {
      if (params.senderId && m.userId === params.senderId) continue;
      if (!canMemberAccessTopic(params.topic, m)) continue;

      const isMentioned = params.mentionAll || mentionSet.has(m.userId);
      if (mutedSet.has(m.userId) && !isMentioned) continue;

      if (m.isManager) {
        ownerRecipients.push(m.userId);
      }
      employeeRecipients.push(m.userId);
    }

    const preview =
      params.body.trim() ||
      (params.attachmentType === "voice"
        ? "Голосовое сообщение"
        : params.attachmentType === "image"
          ? "Фотография"
          : "Файл");

    const title =
      params.topic.kind === "dm"
        ? `${params.senderName} · ${params.clubName}`
        : `${params.topic.title} · ${params.clubName}`;
    const body =
      params.topic.kind === "dm"
        ? preview.slice(0, 140)
        : `${params.senderName}: ${preview}`.slice(0, 140);

    await Promise.all([
      sendPushToUsers(
        ownerRecipients,
        {
          title,
          body,
          url: `/clubs/${params.clubId}/chat?topic=${params.topic.id}`,
          tag: `chat-${params.topic.id}`,
        },
        "owner"
      ),
      sendPushToUsers(
        employeeRecipients,
        {
          title,
          body,
          url: `/employee/clubs/${params.clubId}/chat?topic=${params.topic.id}`,
          tag: `chat-${params.topic.id}`,
        },
        "employee"
      ),
    ]);
  } catch (err) {
    console.error("[chat-server] Push notification error:", err);
  }
}

export async function postSystemChatCard(
  clubId: number,
  topicSlug: "general" | "shifts" | "issues" | "bar",
  payload: {
    messageType: ChatMessageType;
    body: string;
    metadata?: ChatMessageMetadata;
  }
): Promise<void> {
  try {
    await ensureDefaultClubTopics(clubId);
    const topicRes = await query(
      `SELECT * FROM chat_topics WHERE club_id = $1 AND slug = $2 LIMIT 1`,
      [clubId, topicSlug]
    );
    const topic = topicRes.rows[0];
    if (!topic) return;

    const insertRes = await query(
      `INSERT INTO chat_messages (topic_id, club_id, sender_id, message_type, body, metadata)
       VALUES ($1, $2, NULL, $3, $4, $5::jsonb)
       RETURNING *`,
      [topic.id, clubId, payload.messageType, payload.body, JSON.stringify(payload.metadata || {})]
    );

    await query(
      `UPDATE chat_topics SET last_message_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [topic.id]
    );

    const members = await getClubChatMembers(clubId);
    const [hydrated] = await hydrateMessages(insertRes.rows, "", members);
    if (hydrated) {
      publishChatEvent(clubId, {
        type: "message:new",
        topicId: Number(topic.id),
        message: hydrated,
      });
    }
  } catch (err) {
    console.error("[chat-server] Failed to post system card:", err);
  }
}
