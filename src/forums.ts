/**
 * Игровые серверы RMRP и разделы жалоб на форуме (XenForo node id).
 * Дублирует lib/servers.ts сайта — при изменениях править в обоих местах.
 */
export type ComplaintKind = "players" | "leaders" | "admins";

export type ServerInfo = {
  id: string;
  number: number;
  short: string;
  name: string;
  forums: Record<ComplaintKind, number>;
  reviewedForums: number[];
};

export const SERVERS: ServerInfo[] = [
  { id: "rublevo", number: 1, short: "Рублёвка", name: "Сервер №1 | Рублёвка", forums: { players: 38, leaders: 39, admins: 40 }, reviewedForums: [91, 92, 102] },
  { id: "arbat", number: 2, short: "Арбат", name: "Сервер №2 | Арбат", forums: { players: 145, leaders: 147, admins: 149 }, reviewedForums: [146, 148, 150] },
  { id: "patriki", number: 3, short: "Патрики", name: "Сервер №3 | Патрики", forums: { players: 228, leaders: 230, admins: 232 }, reviewedForums: [229, 231, 233] },
  { id: "tverskoj", number: 4, short: "Тверской", name: "Сервер №4 | Тверской", forums: { players: 383, leaders: 385, admins: 387 }, reviewedForums: [384, 386, 388] },
  { id: "kutuzovskij", number: 5, short: "Кутузовский", name: "Сервер №5 | Кутузовский", forums: { players: 550, leaders: 553, admins: 556 }, reviewedForums: [552, 554, 558] },
  { id: "lubjanka", number: 6, short: "Лубянка", name: "Сервер №6 | Лубянка", forums: { players: 731, leaders: 732, admins: 733 }, reviewedForums: [764, 765, 766] },
  { id: "taganskij", number: 7, short: "Таганский", name: "Сервер №7 | Таганский", forums: { players: 818, leaders: 819, admins: 820 }, reviewedForums: [825, 826, 827] },
];

export const KIND_LABELS: Record<ComplaintKind, string> = {
  players: "Жалобы на игроков",
  leaders: "Жалобы на лидеров",
  admins: "Жалобы на администрацию",
};

export type ForumRef = { serverId: string; kind: ComplaintKind | "reviewed"; nodeId: number };

export const ALL_FORUM_REFS: ForumRef[] = SERVERS.flatMap((s) => [
  ...(Object.entries(s.forums) as [ComplaintKind, number][]).map(([kind, nodeId]) => ({
    serverId: s.id,
    kind: kind as ComplaintKind,
    nodeId,
  })),
  ...s.reviewedForums.map((nodeId) => ({ serverId: s.id, kind: "reviewed" as const, nodeId })),
]);

export const serverById = (id: string) => SERVERS.find((s) => s.id === id);

export function forumRssUrl(nodeId: number): string {
  // XenForo игнорирует часть slug — «f» подходит для любого раздела.
  return `https://forum.rmrp.ru/forums/f.${nodeId}/index.rss`;
}
