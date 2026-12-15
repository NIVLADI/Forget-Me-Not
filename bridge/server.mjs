import { createHash } from "node:crypto";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline/promises";
import { Writable } from "node:stream";

const dir = path.join(os.homedir(), ".tavern-memories");
const file = path.join(dir, "config.json");
const prefs = path.join(dir, "bridge-v2.json");
const read = (f) =>
  fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {};
async function main() {
  const old = read(file);
  if (old.token)
    console.warn(
      "В старом config.json остался открытый токен. Он не используется. См. README.",
    );
  const cfg = fs.existsSync(prefs) ? read(prefs) : old;
  let mute = false;
  const output = new Writable({
    write(chunk, enc, done) {
      if (!mute) process.stdout.write(chunk);
      done();
    },
  });
  if (!process.stdin.isTTY) throw Error();
  const rl = readline.createInterface({
    input: process.stdin,
    output,
    terminal: true,
    historySize: 0,
  });
  try {
    const ask = async (label, def = "") =>
      (
        await rl.question(label + (def ? " [" + def + "]" : "") + ": ")
      ).trim() || String(def);
    const chat = await ask("ID группы", cfg.chat);
    const origin = await ask(
      "Адрес SillyTavern",
      cfg.origin || "http://localhost:8000",
    );
    if (
      !/^-\d+$/.test(chat) ||
      !/^https?:\/\//.test(origin) ||
      new URL(origin).origin !== origin
    )
      throw Error();
    process.stdout.write("Токен бота (ввод скрыт): ");
    mute = true;
    const token = (await rl.question("")).trim();
    mute = false;
    console.log();
    if (!/^\d+:[\w-]+$/.test(token)) throw Error();
    const tg = async (method, body = {}) => {
      const r = await fetch(
        "https://api.telegram.org/bot" + token + "/" + method,
        {
          method: "POST",
          redirect: "error",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(15000),
        },
      );
      const d = await r.json();
      if (!r.ok || !d.ok) throw Error();
      return d.result;
    };
    const bot = await tg("getMe");
    console.log("@" + bot.username);
    const topics =
      String(cfg.chat) === chat
        ? (cfg.topics || []).map((t) => ({
            id: String(t.id),
            name: String(t.name),
          }))
        : [];
    if (process.argv.includes("--register") || !topics.length) {
      await rl.question(
        "Отправьте /register@" +
          bot.username +
          " Название в каждой теме и нажмите Enter. ",
      );
      const updates = await tg("getUpdates", { timeout: 0 });
      for (const { message: m } of updates) {
        if (
          String(m?.chat?.id) !== chat ||
          !m.message_thread_id ||
          !new RegExp(
            "^/register(?:@" + bot.username + ")?(?:\\s|$)",
            "i",
          ).test(m.text || "")
        )
          continue;
        const id = String(m.message_thread_id);
        if (topics.some((t) => t.id === id)) continue;
        const name = await ask("Тема #" + id + " (пусто — пропустить)");
        if (name) topics.push({ id, name });
      }
    }
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(prefs, JSON.stringify({ chat, origin, topics }), {
      mode: 0o600,
    });
    rl.close();
    serve({ topics, chat, origin, tg });
  } finally {
    rl.close();
  }
}
export function serve({ topics, chat, origin, tg }, port = 8765) {
  const scope = createHash("sha256")
    .update(String(chat))
    .digest("hex")
    .slice(0, 20);
  const server = http.createServer(async (req, res) => {
    const reply = (status, data) => {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(data));
    };
    if (
      req.headers.origin !== origin ||
      req.headers.host !== "127.0.0.1:" + server.address().port
    )
      return reply(403, {});
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    if (req.method === "OPTIONS") return reply(204);
    if (req.method === "GET" && req.url === "/topics")
      return reply(200, { topics, scope });
    if (
      req.method !== "POST" ||
      req.url !== "/send" ||
      req.headers["content-type"] !== "application/json"
    )
      return reply(404, {});
    try {
      let raw = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 100000) return reply(413, {});
      }
      const d = JSON.parse(raw);
      const topic = topics.find((t) => t.id === d.topic);
      if (
        d.scope !== scope ||
        !topic ||
        typeof d.text !== "string" ||
        !d.text.trim() ||
        d.text.length > 4096
      )
        return reply(400, {});
      const entities = d.entities ?? [];
      if (
        !Array.isArray(entities) ||
        entities.some(
          (e) =>
            !["bold", "italic"].includes(e.type) ||
            !Number.isInteger(e.offset) ||
            !Number.isInteger(e.length) ||
            e.offset < 0 ||
            e.length < 1 ||
            e.offset + e.length > d.text.length,
        )
      )
        return reply(400, {});
      await tg("sendMessage", {
        chat_id: chat,
        message_thread_id: Number(topic.id),
        text: d.text,
        entities: entities.map(({ type, offset, length }) => ({
          type,
          offset,
          length,
        })),
        link_preview_options: { is_disabled: true },
      });
      reply(200, { ok: true });
    } catch {
      reply(502, { error: "Проверьте сеть и права бота." });
    }
  });
  server.on("error", () =>
    console.error("Не удалось запустить Bridge. Проверьте порт."),
  );
  return server.listen(port, "127.0.0.1", () =>
    console.log("Bridge готов. Остановка Ctrl+C."),
  );
}
import { pathToFileURL } from "node:url";
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  main().catch(() =>
    console.error("Проверьте параметры, сеть и доступ бота. Ключ не записан."),
  );
