import { Client, Events, GatewayIntentBits } from "discord.js";
import { config } from "./config.js";
import { registerCommands } from "./commands.js";
import { startPoller } from "./poller.js";

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.DirectMessages],
  partials: [],
});

client.once(Events.ClientReady, async (c) => {
  console.log(`[bot] В сети как ${c.user.tag} (${c.user.id})`);
  await registerCommands(c, c.user.id).catch((err) => {
    console.error("[commands] Не удалось зарегистрировать команды:", err);
  });
  startPoller(client);
});

client.on(Events.Error, (err) => console.error("[bot] Ошибка клиента:", err));

await client.login(config.token);
