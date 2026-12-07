/**
 * Ленивый конфиг: значения читаются из env при первом обращении,
 * поэтому модули-парсеры можно использовать без токенов Discord.
 */
function requireEnv(name) {
    const value = process.env[name];
    if (!value) {
        console.error(`[config] Переменная окружения ${name} не задана. См. .env.example`);
        process.exit(1);
    }
    return value;
}
function num(name, fallback) {
    const raw = process.env[name];
    const value = raw ? Number(raw) : NaN;
    return Number.isFinite(value) && value > 0 ? value : fallback;
}
export const config = {
    get token() {
        return requireEnv("DISCORD_TOKEN");
    },
    get databaseUrl() {
        return (process.env.DATABASE_URL ??
            process.env.POSTGRES_URL ??
            process.env.POSTGRES_URL_NON_POOLING ??
            requireEnv("DATABASE_URL"));
    },
    get pollMinutes() {
        return num("POLL_MINUTES", 5);
    },
    get siteUrl() {
        return (process.env.SITE_URL ?? "https://midora-site.vercel.app").replace(/\/$/, "");
    },
    forumBase: "https://forum.rmrp.ru",
    get fetchDelayMs() {
        return num("FETCH_DELAY_MS", 700);
    },
    userAgent: "RMRP-Tracker-Bot/1.0 (+public complaint monitoring; contact via project site)",
};
