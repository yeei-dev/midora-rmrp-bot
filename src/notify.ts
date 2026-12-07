import { Client, EmbedBuilder } from "discord.js";
import { serverById, KIND_LABELS, type ComplaintKind } from "./forums.js";

const COLOR_NEW = 0x0a5fe0;
const COLOR_VERDICT = 0x3ecf8e;

function baseComplaintEmbed(complaint: {
  title: string;
  url: string;
  serverId: string;
  kind: string;
  author: string | null;
  staticIds: string[];
}): EmbedBuilder {
  const server = serverById(complaint.serverId);
  const embed = new EmbedBuilder()
    .setTitle(complaint.title.slice(0, 256))
    .setURL(complaint.url)
    .addFields(
      { name: "Сервер", value: server?.name ?? complaint.serverId, inline: true },
      { name: "Раздел", value: KIND_LABELS[complaint.kind as ComplaintKind] ?? complaint.kind, inline: true },
    )
    .setTimestamp();
  if (complaint.author) embed.addFields({ name: "Автор жалобы", value: complaint.author, inline: true });
  if (complaint.staticIds.length > 0) {
    embed.addFields({ name: "Твой Static ID", value: complaint.staticIds.join(", "), inline: true });
  }
  return embed;
}

export async function dmNewComplaint(
  client: Client,
  userId: string,
  complaint: { title: string; url: string; serverId: string; kind: string; author: string | null; staticIds: string[] },
): Promise<boolean> {
  const embed = baseComplaintEmbed(complaint)
    .setColor(COLOR_NEW)
    .setDescription("На тебя подали жалобу на форуме RMRP. Нажми на заголовок, чтобы открыть тему.")
    .setFooter({ text: "RMRP Tracker" });
  try {
    const user = await client.users.fetch(userId);
    await user.send({ embeds: [embed] });
    return true;
  } catch (err) {
    console.warn(`[notify] Не удалось отправить DM пользователю ${userId}:`, (err as Error).message);
    return false;
  }
}

export async function dmVerdict(
  client: Client,
  userId: string,
  complaint: { title: string; url: string; serverId: string; kind: string; author: string | null; staticIds: string[]; verdict: string },
): Promise<boolean> {
  const embed = baseComplaintEmbed(complaint)
    .setColor(COLOR_VERDICT)
    .setDescription("По жалобе вынесен вердикт администрации.")
    .addFields({ name: "Вердикт", value: complaint.verdict.slice(0, 1024) })
    .setFooter({ text: "RMRP Tracker" });
  try {
    const user = await client.users.fetch(userId);
    await user.send({ embeds: [embed] });
    return true;
  } catch (err) {
    console.warn(`[notify] Не удалось отправить DM пользователю ${userId}:`, (err as Error).message);
    return false;
  }
}
