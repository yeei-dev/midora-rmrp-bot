import { Events, REST, Routes, SlashCommandBuilder } from "discord.js";
import { config } from "./config.js";
import { query } from "./db.js";
import { SERVERS } from "./forums.js";
import { handleButton, handleModal, handleSetup, setupCommand } from "./setup.js";
const commands = [
    new SlashCommandBuilder()
        .setName("link")
        .setDescription("Привязать аккаунт RMRP Tracker — получить ссылку для входа на сайт"),
    new SlashCommandBuilder().setName("track").setDescription("Твои отслеживаемые Static ID"),
    new SlashCommandBuilder().setName("status").setDescription("Статус мониторинга форума"),
    setupCommand,
];
export async function registerCommands(client, clientId) {
    const rest = new REST().setToken(config.token);
    await rest.put(Routes.applicationCommands(clientId), { body: commands.map((c) => c.toJSON()) });
    console.log(`[commands] Зарегистрировано команд: ${commands.length}`);
    client.on(Events.InteractionCreate, async (interaction) => {
        try {
            if (interaction.isButton()) {
                await handleButton(interaction);
                return;
            }
            if (interaction.isModalSubmit()) {
                await handleModal(interaction);
                return;
            }
            if (!interaction.isChatInputCommand())
                return;
            if (interaction.commandName === "setup") {
                await handleSetup(interaction);
                return;
            }
            if (interaction.commandName === "link") {
                await interaction.reply({
                    content: `Войди на сайте по ссылке — твой Discord привяжется автоматически:\n${config.siteUrl}/login`,
                    ephemeral: true,
                });
                return;
            }
            if (interaction.commandName === "track") {
                const rows = await query(`SELECT server_id, static_id, label FROM tracked_ids WHERE user_id = $1 ORDER BY created_at`, [interaction.user.id]);
                if (rows.length === 0) {
                    await interaction.reply({
                        content: `Ты пока не отслеживаешь ни одного Static ID. Добавь на сайте: ${config.siteUrl}/dashboard/settings`,
                        ephemeral: true,
                    });
                    return;
                }
                const list = rows
                    .map((r) => {
                    const server = SERVERS.find((s) => s.id === r.server_id);
                    return `• ${server?.name ?? r.server_id} — **${r.static_id}**${r.label ? ` (${r.label})` : ""}`;
                })
                    .join("\n");
                await interaction.reply({ content: `Твои Static ID:\n${list}`, ephemeral: true });
                return;
            }
            if (interaction.commandName === "status") {
                const counts = await query(`SELECT
             (SELECT COUNT(*) FROM complaints) AS complaints,
             (SELECT COUNT(*) FROM complaints WHERE status != 'resolved') AS open,
             (SELECT COUNT(*) FROM users) AS users,
             (SELECT COUNT(*) FROM tracked_ids) AS tracked`);
                const c = counts[0];
                await interaction.reply({
                    content: `Мониторинг форума RMRP активен.\n` +
                        `Серверов: ${SERVERS.length} · Разделов жалоб: ${SERVERS.length * 6}\n` +
                        `Жалоб в базе: ${c.complaints} (открытых: ${c.open})\n` +
                        `Пользователей: ${c.users} · Отслеживается ID: ${c.tracked}`,
                    ephemeral: true,
                });
            }
        }
        catch (err) {
            console.error("[commands] Ошибка обработки команды:", err);
            if (interaction.isRepliable()) {
                await interaction.reply({ content: "Ошибка выполнения команды.", ephemeral: true }).catch(() => { });
            }
        }
    });
}
