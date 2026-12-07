import { pollOnce } from "./poller.js";
const fakeClient = {
    users: {
        fetch: async (id) => {
            console.log(`[poll-once] DM → ${id} (заглушка, Discord не подключён)`);
            return { send: async () => ({}) };
        },
    },
};
await pollOnce(fakeClient);
console.log("[poll-once] Готово.");
