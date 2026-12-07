/**
 * Одноразовый прогон мониторинга без Discord (для проверки парсера и записи в БД).
 * Запуск: npm run build && node dist/poll-once.js
 */
import { Client } from "discord.js";
import { pollOnce } from "./poller.js";

const fakeClient = {
  users: {
    fetch: async (id: string) => {
      console.log(`[poll-once] DM → ${id} (заглушка, Discord не подключён)`);
      return { send: async () => ({}) };
    },
  },
} as unknown as Client;

await pollOnce(fakeClient);
console.log("[poll-once] Готово.");
