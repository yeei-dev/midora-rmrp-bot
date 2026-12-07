import { config } from "./config.js";
import { ALL_FORUM_REFS, forumRssUrl } from "./forums.js";
import { extractStaticIds, extractVerdict, extractVerdictInfo, fetchForum, fetchThreadPosts, parseRss, } from "./parser.js";
import { findMatchingUsers, getComplaintByThread, heartbeat, insertNotification, listOpenComplaints, logBot, setStatus, upsertComplaint, } from "./db.js";
import { dmNewComplaint, dmVerdict, drainDmCounter } from "./notify.js";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let running = false;
export async function pollOnce(client) {
    if (running)
        return;
    running = true;
    const startedAt = Date.now();
    let newThreads = 0;
    let resolved = 0;
    let firstLatency = null;
    let cycleOk = true;
    try {
        for (const ref of ALL_FORUM_REFS) {
            try {
                const t0 = Date.now();
                const xml = await fetchForum(forumRssUrl(ref.nodeId));
                if (firstLatency === null)
                    firstLatency = Date.now() - t0;
                await sleep(config.fetchDelayMs);
                const items = parseRss(xml).slice(0, 25);
                for (const item of items) {
                    const outcome = await processItem(client, ref.serverId, ref.kind, item);
                    if (outcome === "new")
                        newThreads++;
                    if (outcome === "resolved")
                        resolved++;
                    await sleep(150);
                }
            }
            catch (err) {
                cycleOk = false;
                const msg = `Ошибка раздела ${ref.nodeId}: ${err.message}`;
                console.error(`[poller] ${msg}`);
                await logBot("error", msg);
            }
        }
        // Перепроверка открытых жалоб: страница могла получить вердикт без смены раздела.
        resolved += await recheckOpenComplaints(client);
        const summary = `Цикл за ${((Date.now() - startedAt) / 1000).toFixed(0)}с: новых тем ${newThreads}, вердиктов ${resolved}`;
        console.log(`[poller] ${summary}`);
        await logBot(cycleOk ? "ok" : "warn", summary);
    }
    finally {
        running = false;
        await heartbeat({ ok: cycleOk, latencyMs: firstLatency, dmSent: drainDmCounter() });
    }
}
async function processItem(client, serverId, kind, item) {
    const known = await getComplaintByThread(item.threadId);
    // Тема в архиве «Рассмотренные» → вердикт.
    if (kind === "reviewed") {
        if (known && known.status !== "resolved") {
            await resolveWithVerdict(client, known.id, known.thread_id, item.link);
            return "resolved";
        }
        return known ? "known" : "skip"; // старая тема, которой не было в БД — пропускаем
    }
    if (known) {
        // Префикс «РАССМОТРЕНО» в заголовке — вердикт вынесен, тема ещё в активном разделе.
        if (known.status !== "resolved" && /^\s*(рассмотрено|решено|закрыто)/i.test(item.title)) {
            await resolveWithVerdict(client, known.id, known.thread_id, item.link);
            return "resolved";
        }
        return "known";
    }
    // Новая тема: скачиваем первый пост и ищем Static ID.
    let staticIds = extractStaticIds(item.title);
    let firstPost = item.body;
    try {
        if (firstPost === null || staticIds.length === 0) {
            const posts = await fetchThreadPosts(item.link);
            await sleep(config.fetchDelayMs);
            const first = posts[0];
            if (first) {
                firstPost = first.text;
                staticIds = [...new Set([...staticIds, ...extractStaticIds(first.text)])];
            }
        }
    }
    catch (err) {
        console.warn(`[poller] Не удалось открыть тему ${item.link}:`, err.message);
    }
    const { id: complaintId, inserted } = await upsertComplaint({
        threadId: item.threadId,
        serverId,
        kind,
        title: item.title,
        url: item.link,
        author: item.author,
        staticIds,
        firstPost: firstPost?.slice(0, 4000) ?? null,
        createdAt: item.pubDate,
    });
    if (!inserted)
        return "known";
    const matches = await findMatchingUsers(serverId, staticIds);
    for (const match of matches) {
        await insertNotification({
            userId: match.user_id,
            type: "new_complaint",
            complaintId,
            title: `Новая жалоба: ${item.title}`.slice(0, 250),
            body: null,
            link: item.link,
        });
        if (match.notify_new_complaint) {
            await dmNewComplaint(client, match.user_id, {
                title: item.title,
                url: item.link,
                serverId,
                staticIds,
                createdAt: item.pubDate,
            });
        }
    }
    return "new";
}
async function resolveWithVerdict(client, complaintId, threadId, link) {
    let verdict = null;
    let admin = null;
    try {
        const posts = await fetchThreadPosts(link);
        await sleep(config.fetchDelayMs);
        const info = extractVerdictInfo(posts);
        verdict = info?.text ?? null;
        admin = info?.author ?? null;
    }
    catch (err) {
        console.warn(`[poller] Не удалось прочитать вердикт из ${link}:`, err.message);
    }
    await setStatus(complaintId, "resolved", verdict);
    const complaint = await getComplaintByThread(threadId);
    if (!complaint)
        return;
    const matches = await findMatchingUsers(complaint.server_id, complaint.static_ids);
    for (const match of matches) {
        await insertNotification({
            userId: match.user_id,
            type: "verdict",
            complaintId,
            title: `Вердикт по жалобе: ${complaint.title}`.slice(0, 250),
            body: verdict,
            link,
        });
        if (match.notify_verdict) {
            await dmVerdict(client, match.user_id, {
                title: complaint.title,
                url: link,
                serverId: complaint.server_id,
                staticIds: complaint.static_ids,
                createdAt: complaint.created_at,
                resolvedAt: complaint.resolved_at,
                verdict: verdict ?? "Жалоба рассмотрена администрацией.",
                admin,
            });
        }
    }
}
/** Перепроверка открытых жалоб: страница темы могла получить вердикт без перемещения в архив. */
async function recheckOpenComplaints(client) {
    const open = await listOpenComplaints(200);
    let resolved = 0;
    for (const c of open) {
        // Только те, что давно не обновлялись проверкой, чтобы не гонять страницы подряд.
        if (Date.now() - new Date(c.updated_at ?? 0).getTime() < 30 * 60 * 1000)
            continue;
        try {
            const posts = await fetchThreadPosts(c.url);
            await sleep(config.fetchDelayMs);
            const staffReplies = posts.filter((p) => p.isStaff && p.text.length > 20);
            if (staffReplies.length > 0) {
                await setStatus(c.id, "in_review");
            }
            const verdict = extractVerdict(posts);
            if (verdict) {
                await resolveWithVerdict(client, c.id, c.thread_id, c.url);
                resolved++;
            }
        }
        catch {
            /* тема могла быть удалена — пропускаем */
        }
    }
    return resolved;
}
export function startPoller(client) {
    const intervalMs = Math.max(2, config.pollMinutes) * 60 * 1000;
    console.log(`[poller] Старт: интервал ${config.pollMinutes} мин`);
    void pollOnce(client);
    setInterval(() => void pollOnce(client), intervalMs);
}
