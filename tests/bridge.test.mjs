import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { serve } from "../bridge/server.mjs";
test("Bridge restricts origin, destination, length and styles", async (t) => {
  const calls = [];
  const origin = "http://localhost:8000";
  const server = serve(
    {
      origin,
      chat: "-1001",
      topics: [{ name: "Private", id: "8" }],
      tg: async (...args) => calls.push(args),
    },
    0,
  );
  await once(server, "listening");
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port;
  const post = (body, from = origin) =>
    fetch(url + "/send", {
      method: "POST",
      headers: { origin: from, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then((r) => r.status);
  const { scope } = await (
    await fetch(url + "/topics", { headers: { origin } })
  ).json();
  assert.ok(scope);
  const message = {
    scope,
    topic: "8",
    text: "🪻",
    entities: [{ type: "bold", offset: 0, length: 2 }],
  };
  assert.equal((await fetch(url + "/topics")).status, 403);
  assert.equal(await post({ ...message, scope: "wrong" }), 400);
  assert.equal(await post(message, "https://example.org"), 403);
  assert.equal(await post({ ...message, topic: "12" }), 400);
  assert.equal(await post({ ...message, text: "x".repeat(4097) }), 400);
  assert.equal(
    await post({
      ...message,
      entities: [{ type: "text_link", offset: 0, length: 2 }],
    }),
    400,
  );
  assert.equal(await post({ ...message, chat_id: "-9999" }), 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][1].chat_id, "-1001");
  assert.equal(calls[0][1].message_thread_id, 8);
  assert.deepEqual(calls[0][1].entities, message.entities);
});
