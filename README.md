# RMRP Tracker — Discord-бот

Бот мониторит разделы жалоб форума https://forum.rmrp.ru, находит Static ID игроков и присылает им личные уведомления в Discord (эмбеды). Работает в паре с сайтом **midora-site** — общая Postgres-база.

## Что умеет

- **Поллинг форума** каждые N минут: 42 раздела (7 серверов × «на игроков / на лидеров / на администрацию» + архивы «Рассмотренные») через публичные RSS-ленты XenForo.
- **Распознавание Static ID** в заголовках и первых постах (форматы `40-553` и `40553`).
- **DM-уведомления**: новая жалоба (ссылка на тему) и вердикт администрации (текст решения).
- **Определение вердиктов**: перемещение темы в архив «Рассмотренные», префикс «РАССМОТРЕНО» в заголовке, пост админа со словом «вердикт».
- **Команды**: `/link` (ссылка для входа на сайт), `/track` (твои Static ID), `/status` (статус мониторинга).
- Записывает жалобы и уведомления в общую БД — они отображаются на сайте.

## Стек

TypeScript · discord.js v14 · @neondatabase/serverless · Node.js 20+

## Настройка

```bash
npm install
npm run build
```

Переменные окружения (см. `.env.example`):

| Переменная | Описание |
|---|---|
| `DISCORD_TOKEN` | Токен бота (developer.discord.com) |
| `DATABASE_URL` | Postgres — та же база, что у сайта |
| `POLL_MINUTES` | Период опроса форума (по умолчанию 5) |
| `SITE_URL` | Публичный адрес сайта |

## Хостинг (Cybrancee)

Панель на базе Pterodactyl. Рекомендуемый запуск:

- **Docker Image**: `ghcr.io/cybrancee/node:20` (или `debian:latest` + установка Node)
- **Startup Command**: `npm install && npm run build && node dist/index.js`
- **Git-интеграция**: привязать этот репозиторий — панель будет пуллить код при старте
- Авто-рестарт после пуша: GitHub Action [Cybrancee/Bot-Restart-Action](https://github.com/Cybrancee/Bot-Restart-Action)

## Проверка парсера без Discord

```bash
DATABASE_URL=postgres://... npm run build
node dist/poll-once.js   # один прогон мониторинга без подключения к Discord
```

## Структура

```
src/
  index.ts     — вход, логин, запуск поллера
  config.ts    — env-конфиг (ленивый)
  forums.ts    — серверы и ID разделов жалоб
  parser.ts    — RSS, страницы тем, Static ID, вердикты
  db.ts        — запросы к общей БД
  poller.ts    — цикл мониторинга
  notify.ts    — DM-эмбеды
  commands.ts  — слэш-команды
```
