/**
 * Парсинг форума: RSS-ленты разделов, страницы тем, извлечение Static ID и вердиктов.
 */
import { config } from "./config.js";

export type RssItem = {
  threadId: number;
  title: string;
  link: string;
  pubDate: Date;
  author: string | null;
  /** Первый пост из content:encoded (если форум отдал). */
  body: string | null;
};

export async function fetchForum(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { "User-Agent": config.userAgent, Accept: "application/rss+xml,text/html;q=0.9,*/*;q=0.8" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} для ${url}`);
  return res.text();
}

function decodeXml(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&amp;/g, "&");
}

function stripHtml(html: string): string {
  return decodeXml(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|tr|h\d)>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  ).replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}

export function parseRss(xml: string): RssItem[] {
  const items: RssItem[] = [];
  const blocks = xml.match(/<item>([\s\S]*?)<\/item>/g) ?? [];
  for (const block of blocks) {
    const get = (tag: string) => {
      const m = block.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
      return m ? decodeXml(m[1].trim()) : null;
    };
    const link = get("link");
    if (!link) continue;
    const tm = link.match(/threads\/[^/]*\.(\d+)\//);
    if (!tm) continue;
    const bodyBlock = block.match(/<content:encoded><!\[CDATA\[([\s\S]*?)\]\]><\/content:encoded>/);
    items.push({
      threadId: Number(tm[1]),
      title: get("title") ?? "Без названия",
      link: link.trim(),
      pubDate: new Date(get("pubDate") ?? Date.now()),
      author: get("dc:creator") ?? null,
      body: bodyBlock ? stripHtml(bodyBlock[1]) : null,
    });
  }
  return items;
}

/** Нормализация Static ID: «40553» → «40-553», «40-553» без изменений. */
export function normalizeStaticId(raw: string): string | null {
  const cleaned = raw.trim().replace(/\s+/g, "");
  if (/^\d{1,3}-\d{1,4}$/.test(cleaned)) return cleaned;
  if (/^\d{4,7}$/.test(cleaned)) return `${cleaned.slice(0, -3)}-${cleaned.slice(-3)}`;
  return null;
}

/**
 * Извлечение Static ID из текста.
 * Формат «40-553» уникален для игры — берём все совпадения.
 * Плоские «40553» — только рядом с ключевыми словами (статик/id), иначе ловим суммы и даты.
 */
export function extractStaticIds(text: string): string[] {
  const ids = new Set<string>();

  const dashRe = /\b\d{1,3}-\d{1,4}\b/g;
  let m: RegExpExecArray | null;
  while ((m = dashRe.exec(text))) {
    const id = normalizeStaticId(m[0]);
    if (id) ids.add(id);
  }

  const ctxRe = /(?:статик|static|статическ\w+|id)[^\d\n]{0,25}(\d{4,7})/gi;
  while ((m = ctxRe.exec(text))) {
    const id = normalizeStaticId(m[1]);
    if (id) ids.add(id);
  }

  return [...ids];
}

export type ThreadPost = { author: string | null; text: string; isStaff: boolean };

/** Загрузка страницы темы и извлечение постов (автор — во внешнем контейнере сообщения). */
export async function fetchThreadPosts(threadUrl: string): Promise<ThreadPost[]> {
  const html = await fetchForum(threadUrl);
  const posts: ThreadPost[] = [];
  const re =
    /<article class="message message--post[^"]*"[^>]*data-author="([^"]+)"[\s\S]*?<article class="message-body js-selectToQuote">([\s\S]*?)<\/article>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const containerHead = m[0].slice(0, Math.max(m[0].indexOf("<article"), 2000));
    const text = stripHtml(m[2]);
    if (text) {
      posts.push({
        author: decodeXml(m[1]),
        text,
        isStaff: /Администратор|Модератор|Curator|Специалист/i.test(containerHead),
      });
    }
  }
  // Запасной вариант, если разметка контейнера изменится — просто тела постов.
  if (posts.length === 0) {
    const articles = html.match(/<article class="message-body js-selectToQuote">([\s\S]*?)<\/article>/g) ?? [];
    for (const article of articles) {
      const text = stripHtml(article);
      if (text) posts.push({ author: null, text, isStaff: false });
    }
  }
  return posts;
}

/** Поиск вердикта в постах темы. */
export function extractVerdict(posts: ThreadPost[]): string | null {
  return extractVerdictInfo(posts)?.text ?? null;
}

/** Вердикт + администратор, который его вынес (автор поста со словом «Вердикт»). */
export function extractVerdictInfo(posts: ThreadPost[]): { text: string; author: string | null } | null {
  for (const post of posts) {
    const vm = post.text.match(/вердикт[:\s]*([\s\S]{10,600})/i);
    if (vm) return { text: vm[1].trim().slice(0, 500), author: post.author };
  }
  return null;
}
