/**
 * /setup — публикует основной серверный эмбэд RMRP Tracker с кнопками:
 * активные жалобы, история, поиск по Static ID и поддержка (модалка на сайт-админку).
 */
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type ModalSubmitInteraction,
} from "discord.js";
import { config } from "./config.js";
import { query } from "./db.js";
import { SERVERS } from "./forums.js";

const BOT_ID = "1579468989728301187";
export const BANNER_URL = `https://cdn.discordapp.com/banners/${BOT_ID}/fb5690250ea631db1a02e6140fe75b4d.png?size=1024`;
export const SITE_URL = config.siteUrl;
export const TG_URL = "https://t.me/midorkaw";
export const ACCENT = 0x2ee6a8;

export const setupCommand = new SlashCommandBuilder()
  .setName("setup")
  .setDescription("Опубликовать основной эмбэд RMRP Tracker в этом канале")
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);

export function buildMainEmbed(): EmbedBuilder {
  return new EmbedBuilder()
    .setColor(ACCENT)
    .setTitle("RMRP Tracker")
    .setDescription(
      "RMRP Tracker — ваш универсальный аналитический помощник для работы с форумом RMRP!\n\n" +
        "**Преимущества:**\n" +
        "• Аналитика и мониторинг для RMRP\n" +
        "• Мгновенные уведомления о новых жалобах и наказаниях\n" +
        "• Контактные данные игроков, лидеров и администраторов\n" +
        "• Гибкий инструмент для поиска информации\n\n" +
        "Выбери действие кнопками ниже. Регистрация и привязка Static ID — на сайте.",
    )
    .setImage(BANNER_URL)
    .setFooter({ text: "RMRP Tracker · by Midora" });
}

export function buildMainButtons(): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("rt_active").setLabel("Активные жалобы").setEmoji("📋").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("rt_history").setLabel("История жалоб").setEmoji("🕘").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("rt_search").setLabel("Поиск").setEmoji("🔍").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("rt_support").setLabel("Поддержка").setEmoji("🎧").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setLabel("Сайт").setURL(SITE_URL).setStyle(ButtonStyle.Link),
  );
}

export async function handleSetup(interaction: ChatInputCommandInteraction): Promise<void> {
  await interaction.reply({ embeds: [buildMainEmbed()], components: [buildMainButtons()] });
}

type ComplaintListRow = {
  id: number;
  title: string;
  url: string;
  status: string;
  verdict: string | null;
  static_ids: string[];
  server_id: string;
  created_at: string;
};

function serverName(id: string): string {
  return SERVERS.find((s) => s.id === id)?.name ?? id;
}

function fmtList(rows: ComplaintListRow[], empty: string): string {
  if (rows.length === 0) return empty;
  return rows
    .map((r) => {
      const st =
        r.status === "resolved" ? "✅ закрыта" : r.status === "in_review" ? "🟡 на рассмотрении" : "🟢 активна";
      return `• [${r.title}](${r.url})\n  ${serverName(r.server_id)} · ${st} · ID: ${r.static_ids.join(", ")}`;
    })
    .join("\n");
}

async function userTracked(userId: string): Promise<{ server_id: string; static_id: string }[]> {
  return query(`SELECT server_id, static_id FROM tracked_ids WHERE user_id = $1`, [userId]);
}

const REGISTER_HINT = `Ты ещё не зарегистрирован или не добавил Static ID.\nЗайди на сайт: ${SITE_URL}/login → выбери сервер → укажи Static ID.`;

export async function handleButton(interaction: ButtonInteraction): Promise<void> {
  const userId = interaction.user.id;

  if (interaction.customId === "rt_support") {
    const modal = new ModalBuilder()
      .setCustomId("rt_support_modal")
      .setTitle("Обращение в поддержку")
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId("subject")
            .setLabel("Тема")
            .setPlaceholder("Например: не приходят уведомления")
            .setStyle(TextInputStyle.Short)
            .setMaxLength(120)
            .setRequired(true),
        ),
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId("message")
            .setLabel("Опиши проблему или вопрос")
            .setStyle(TextInputStyle.Paragraph)
            .setMaxLength(1500)
            .setRequired(true),
        ),
      );
    await interaction.showModal(modal);
    return;
  }

  if (interaction.customId === "rt_search") {
    const modal = new ModalBuilder()
      .setCustomId("rt_search_modal")
      .setTitle("Поиск жалоб по Static ID")
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId("static_id")
            .setLabel("Static ID игрока")
            .setPlaceholder("например, 20-2112")
            .setStyle(TextInputStyle.Short)
            .setMaxLength(32)
            .setRequired(true),
        ),
      );
    await interaction.showModal(modal);
    return;
  }

  if (interaction.customId === "rt_active" || interaction.customId === "rt_history") {
    const tracked = await userTracked(userId);
    if (tracked.length === 0) {
      await interaction.reply({ content: REGISTER_HINT, ephemeral: true });
      return;
    }
    const staticIds = [...new Set(tracked.map((t) => t.static_id))];
    const statusCond = interaction.customId === "rt_active" ? `status != 'resolved'` : `status = 'resolved'`;
    const rows = await query<ComplaintListRow>(
      `SELECT id, title, url, status, verdict, static_ids, server_id, created_at
       FROM complaints
       WHERE ${statusCond} AND static_ids && $1::text[]
       ORDER BY created_at DESC LIMIT 10`,
      [staticIds],
    );
    const title = interaction.customId === "rt_active" ? "📋 Активные жалобы на тебя" : "🕘 История жалоб на тебя";
    await interaction.reply({
      content: `**${title}**\n${fmtList(rows, "Ничего не найдено — жалоб нет. ✌️")}`,
      ephemeral: true,
    });
  }
}

export async function handleModal(interaction: ModalSubmitInteraction): Promise<void> {
  if (interaction.customId === "rt_support_modal") {
    const subject = interaction.fields.getTextInputValue("subject").slice(0, 120);
    const message = interaction.fields.getTextInputValue("message").slice(0, 1500);
    await query(
      `INSERT INTO support_requests (user_id, username, subject, message) VALUES ($1, $2, $3, $4)`,
      [interaction.user.id, interaction.user.username, subject, message],
    );
    await interaction.reply({
      content:
        "🎧 Обращение отправлено! Команда проекта увидит его в панели на сайте и ответит тебе в Discord.\n" +
        `Если вопрос срочный — загляни в наш Telegram: ${TG_URL}`,
      ephemeral: true,
    });
    return;
  }

  if (interaction.customId === "rt_search_modal") {
    const staticId = interaction.fields.getTextInputValue("static_id").trim().slice(0, 32);
    if (!staticId) {
      await interaction.reply({ content: "Пустой Static ID — попробуй ещё раз.", ephemeral: true });
      return;
    }
    const rows = await query<ComplaintListRow>(
      `SELECT id, title, url, status, verdict, static_ids, server_id, created_at
       FROM complaints
       WHERE static_ids @> ARRAY[$1]::text[]
       ORDER BY created_at DESC LIMIT 10`,
      [staticId],
    );
    await interaction.reply({
      content:
        `**🔍 Жалобы по Static ID ${staticId}**\n` +
        fmtList(rows, "Жалоб не найдено.") +
        `\n\nХочешь получать уведомления об этом ID? Привяжи его на сайте: ${SITE_URL}/login`,
      ephemeral: true,
    });
  }
}
