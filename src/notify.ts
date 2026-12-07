import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  Client,
  EmbedBuilder,
} from "discord.js";
import QRCode from "qrcode";
import { config } from "./config.js";
import { serverById } from "./forums.js";

const COLOR_ACTIVE = 0xf0a64b; // активная жалоба — жёлтый
const COLOR_ACCEPTED = 0x2fdf8e; // жалоба принята — зелёный
const COLOR_REJECTED = 0xff5f6b; // жалоба отклонена — красный

const BANNER_URL =
  "https://cdn.discordapp.com/banners/1579468989728301187/fb5690250ea631db1a02e6140fe75b4d.png?size=1024";
const TG_URL = "https://t.me/midorkaw";

/** QR-код на Telegram-канал: генерируется один раз при старте, прикладывается к каждому эмбэду. */
let qrBuffer: Buffer | null = null;

/** Счётчик успешно отправленных DM (сбрасывается поллером после heartbeat). */
let dmCounter = 0;

export function drainDmCounter(): number {
  const n = dmCounter;
  dmCounter = 0;
  return n;
}

export async function initNotify(): Promise<void> {
  qrBuffer = await QRCode.toBuffer(TG_URL, { width: 256, margin: 1 });
}

function qrAttachment(): AttachmentBuilder | null {
  if (!qrBuffer) return null;
  return new AttachmentBuilder(qrBuffer, { name: "tg-qr.png" });
}

function fmtDate(d: Date | string | null | undefined): string {
  const date = d ? new Date(d) : new Date();
  if (Number.isNaN(date.getTime())) return new Date().toLocaleString("ru-RU");
  return date.toLocaleString("ru-RU", { timeZone: "Europe/Moscow" });
}

export type ComplaintView = {
  title: string;
  url: string;
  serverId: string;
  staticIds: string[];
  createdAt?: Date | string | null;
};

/** Определяем исход жалобы по тексту вердикта. */
function classifyVerdict(verdict: string | null): "accepted" | "rejected" {
  if (verdict && /отказано|отклонено|отклонён|отклонена/i.test(verdict)) return "rejected";
  return "accepted";
}

function linksRow(url: string): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setLabel("Посмотреть подробнее").setStyle(ButtonStyle.Link).setURL(url),
    new ButtonBuilder().setLabel("Наш сайт").setStyle(ButtonStyle.Link).setURL(config.siteUrl),
    new ButtonBuilder().setLabel("Telegram-канал").setStyle(ButtonStyle.Link).setURL(TG_URL),
  );
}

function baseEmbed(complaint: ComplaintView): EmbedBuilder {
  const server = serverById(complaint.serverId);
  const embed = new EmbedBuilder()
    .addFields(
      {
        name: "Персонаж",
        value: complaint.staticIds.length > 0 ? complaint.staticIds.join(", ") : "—",
        inline: true,
      },
      { name: "Сервер", value: server?.name ?? complaint.serverId, inline: true },
    )
    .setDescription(
      `Жалоба на форуме RMRP — [открыть тему](${complaint.url})\n\n` +
        `🔗 [Сайт проекта](${config.siteUrl})  •  📢 [Telegram-канал](${TG_URL})`,
    )
    .setImage(BANNER_URL);
  if (qrBuffer) embed.setThumbnail("attachment://tg-qr.png");
  return embed;
}

async function sendDm(
  client: Client,
  userId: string,
  embed: EmbedBuilder,
  url: string,
): Promise<boolean> {
  try {
    const user = await client.users.fetch(userId);
    const file = qrAttachment();
    await user.send({
      embeds: [embed],
      components: [linksRow(url)],
      ...(file ? { files: [file] } : {}),
    });
    dmCounter++;
    return true;
  } catch (err) {
    console.warn(`[notify] Не удалось отправить DM пользователю ${userId}:`, (err as Error).message);
    return false;
  }
}

/** Новая активная жалоба на игрока. */
export async function dmNewComplaint(
  client: Client,
  userId: string,
  complaint: ComplaintView & { admin?: string | null },
): Promise<boolean> {
  const embed = baseEmbed(complaint)
    .setColor(COLOR_ACTIVE)
    .setTitle("⚠️ На тебя подали жалобу — АКТИВНАЯ")
    .setFooter({ text: `Время подачи жалобы | ${fmtDate(complaint.createdAt)}` });
  if (complaint.admin) {
    embed.addFields({ name: "Администратор", value: complaint.admin, inline: true });
  }
  return sendDm(client, userId, embed, complaint.url);
}

/** Вердикт по жалобе: принята (наказание) или отклонена. */
export async function dmVerdict(
  client: Client,
  userId: string,
  complaint: ComplaintView & { verdict: string; admin?: string | null; resolvedAt?: Date | string | null },
): Promise<boolean> {
  const kind = classifyVerdict(complaint.verdict);
  const embed = baseEmbed(complaint)
    .setColor(kind === "rejected" ? COLOR_REJECTED : COLOR_ACCEPTED)
    .setTitle(kind === "rejected" ? "❌ Жалоба ОТКЛОНЕНА" : "✅ Жалоба ПРИНЯТА")
    .setFooter({ text: `Время рассмотрения жалобы | ${fmtDate(complaint.resolvedAt)}` });
  if (complaint.admin) {
    embed.addFields({ name: "Администратор", value: complaint.admin, inline: true });
  }
  embed.addFields({ name: "Вердикт", value: complaint.verdict.slice(0, 1024) });
  return sendDm(client, userId, embed, complaint.url);
}

export function siteLink(path = ""): string {
  return `${config.siteUrl}${path}`;
}
