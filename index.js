(() => {
  const ctx = () => window.SillyTavern.getContext();
  const defaults = {
    character: true,
    persona: false,
    format: true,
    date: false,
    number: false,
    remember: true,
    recall: true,
  };
  const labels = {
    character: "Добавлять имя персонажа",
    persona: "Добавлять имя персоны",
    format: "Сохранять форматирование",
    date: "Добавлять дату и время",
    number: "Добавлять номер сообщения",
    recall: "Запоминать оформление после отправки",
    remember: "Запоминать последнюю выбранную тему в TG",
  };
  const prefs = () => (ctx().extensionSettings.tavernMemories ??= {});
  function save(p) {
    Object.assign(prefs(), p);
    ctx().saveSettingsDebounced();
  }
  function el(tag, cls = "", text = "") {
    const n = document.createElement(tag);
    n.className = cls;
    n.textContent = text;
    return n;
  }
  function field(name, n) {
    const l = el("label", "tm-field");
    l.append(el("span", "tm-label", name), n);
    return l;
  }
  function input(value = "") {
    const n = el("input", "text_pole");
    n.value = value;
    return n;
  }
  function action(text, fn) {
    const b = el("button", "menu_button tm-action", text);
    b.type = "button";
    b.onclick = fn;
    return b;
  }
  function check(name, on, change) {
    const l = el("label", "tm-check");
    const n = el("input");
    n.type = "checkbox";
    n.checked = on;
    n.onchange = () => change(n.checked);
    l.append(n, document.createTextNode(name));
    return l;
  }
  const themes = new Map([
    ["forgetmenot", "🩵 Не забывай меня"],
    ["lilac", "🪻 Сиреневый сад"],
    ["iris", "♠️ Ирисовый пасьянс"],
    ["poppy", "❤️ Маковая колыбель"],
    ["lycoris", "💔 Багровый вальс"],
    ["sakura", "🌸 Весеннее признание"],
    ["dandelion", "🌻 Солнечный шёпот"],
    ["lily", "🌺 Лунные лилии"],
  ]);
  const themeName = () =>
    ["diary", "standard"].includes(prefs().theme) ? "poppy" :
    prefs().theme === "peony" ? "sakura" :
    prefs().theme === "moon" ? "lilac" :
    prefs().theme === "forest" ? "lily" :
    themes.has(prefs().theme) ? prefs().theme : "forgetmenot";
  function appearance() {
    const section = el("details", "tm-options tm-appearance");
    section.append(el("summary", "", "Тема расширения"));
    const picker = el("select", "text_pole tm-theme");
    for (const [key, name] of themes) picker.add(new Option(name, key));
    picker.value = themeName();
    picker.onchange = () => {
      save({ theme: picker.value });
      document.querySelectorAll(".tm-save,.tm-image-action,.tm-wordmark").forEach(button => button.dataset.theme = picker.value);
    };
    section.append(picker);
    return section;
  }
  function soundControls() {
    const volume = el("div", "tm-volume");
    const slider = el("input");
    slider.type = "range";
    slider.min = "0";
    slider.max = "100";
    slider.value = String(prefs().volume ?? 100);
    slider.setAttribute("aria-label", "Громкость уведомления");
    const value = el("output", "", slider.value + "%");
    slider.oninput = () => {
      value.textContent = slider.value + "%";
      save({ volume: Number(slider.value) });
    };
    volume.hidden = prefs().sound === false;
    volume.append(slider, value, action("Прослушать", async () => {
      const ctx = prepareChime();
      if (ctx?.state === "suspended") await ctx.resume().catch(() => {});
      chime(ctx);
    }));
    const controls = document.createDocumentFragment();
    controls.append(
      check("Звук успешной отправки", prefs().sound !== false, (v) => {
        volume.hidden = !v;
        save({ sound: v });
      }),
      volume,
    );
    return controls;
  }
  // Unlock audio on the click. Only play once Telegram confirms delivery.
  let audio;
  function prepareChime() {
    if (prefs().sound === false) return;
    try {
      audio ??= new AudioContext();
      if (audio.state === "suspended") audio.resume().catch(() => {});
      return audio;
    } catch {
      return;
    }
  }
  function chime(ctx) {
    if (!ctx || ctx.state !== "running") return;
    try {
      const rate = 32000,
        buffer = ctx.createBuffer(1, rate * 2, rate),
        samples = buffer.getChannelData(0);
      const voices = [
        [880, 0.035, 0.16],
        [1320, 0.15, 0.105],
        [1762, 0.04, 0.034],
        [2643, 0.15, 0.017],
      ];
      const level = (prefs().volume ?? 100) / 100;
      if (!level) return;
      let last = 0;
      for (let i = 0; i < samples.length; i++) {
        const t = i / rate,
          noise = Math.random() * 2 - 1;
        let a =
          t < 0.9
            ? (noise - last) * 0.013 * Math.sin((Math.PI * t) / 0.9) ** 2
            : 0;
        last = noise;
        for (const [freq, start, volume] of voices) {
          const u = t - start;
          if (u > 0)
            a +=
              volume *
              Math.sin(2 * Math.PI * freq * u) *
              (1 - Math.exp(-110 * u)) *
              Math.exp(-3.2 * u);
        }
        samples[i] = level * a * Math.min(1, (2 - t) * 10);
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start();
    } catch {
      /* Audio failures must never trigger a retry. */
    }
  }
  function options(local, refresh) {
    const group = el("div", "tm-options");
    group.append(el("b", "", "Оформление цитаты"));
    const behavior = el("details", "tm-options tm-behavior");
    behavior.append(el("summary", "", "Настройки расширения"));
    if (!local) behavior.append(soundControls());
    if (!local) behavior.append(check(
      "Показывать значок на картинках",
      prefs().showImageButton !== false,
      (showImageButton) => {
        save({ showImageButton });
        if (!showImageButton) imageAction.hidden = true;
      },
    ));
    if (!local) behavior.append(check(
      "Давать 3 секунды на отмену быстрой отправки",
      prefs().quickDelay !== false,
      (quickDelay) => save({ quickDelay }),
    ));
    if (!local) behavior.append(check(
      "Разрешить быструю отправку в каналы",
      prefs().quickChannels === true,
      (quickChannels) => save({ quickChannels }),
    ));
    for (const [k, name] of Object.entries(labels)) {
      if (local && !flags.includes(k)) continue;
      const row = check(name, (local || prefs())[k] ?? defaults[k], (v) => {
        if (local) {
          local[k] = v;
          refresh();
        } else
          save({
            [k]: v,
            ...(k === "remember"
              ? !v
                ? { last: null, lastTopics: {} }
                : {}
              : k === "recall"
                ? { recent: null }
                : prefs().recent
                  ? { recent: { ...prefs().recent, [k]: v } }
                  : {}),
          });
      });
      row.dataset.option = k;
      (flags.includes(k) ? group : behavior).append(row);
    }
    const fold = el("details", local ? "tm-format" : "tm-format tm-options");
    group.firstElementChild.remove();
    group.className = "tm-format-fields";
    fold.append(el("summary", "", "Оформление цитаты"), group);
    if (local) return fold;
    const blocks = document.createDocumentFragment();
    blocks.append(behavior, fold);
    return blocks;
  }
  let session = null;
  async function api(url, body) {
    const r = await fetch(url, {
      method: body ? "POST" : "GET",
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(18000),
      ...(body
        ? {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : {}),
    });
    const data = await r.json();
    if (!r.ok || data.ok === false) {
      const error = Error();
      error.telegramCode = Number.isInteger(data.error_code) ? data.error_code : r.status;
      // Only export known descriptions. Server text may contain identifiers.
      const description = String(data.description || "").replace(/^(Bad Request|Forbidden|Unauthorized|Too Many Requests):\s*/i, "");
      if (/^(chat not found|bot was kicked from the (group|supergroup|channel) chat|bot is not a member of the (group|supergroup|channel) chat|user not found|not enough rights|unauthorized|forbidden|too many requests)$/i.test(description))
        error.telegramReason = description;
      throw error;
    }
    return data;
  }
  async function telegram(s, method, data = {}) {
    return (
      await api("https://api.telegram.org/bot" + s.token + "/" + method, data)
    ).result;
  }
  const flags = ["character", "persona", "format", "date", "number"];
  const sessionKey = (id) => session.bot.id + "@" + id;
  const savedProfiles = () => prefs().profiles || {};
  // Profiles created before 0.4 were always forum supergroups.
  const kindOf = (id) => prefs().chatTypes?.[id] ?? "forum";
  const isForum = (id) => kindOf(id) === "forum";
  const pending = (id) => kindOf(id) === "pending";
  const validAddress = (value) =>
    /^@[A-Za-z0-9_]{1,32}$/.test(value) ||
    (/^-?[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value)));
  const kinds = {
    pending: "○ Чат ещё не проверен",
    forum: "🗂 Группа с темами",
    group: "💬 Обычная группа",
    channel: "📢 Канал",
    private: "👤 Личный диалог с ботом",
  };
  function classify(chat) {
    if (chat.type === "supergroup") return chat.is_forum ? "forum" : "group";
    if (["group", "channel", "private"].includes(chat.type)) return chat.type;
    return null;
  }
  function migrate() {
    const p = prefs();
    if (p.profiles) return;
    const profiles = {},
      lastTopics = {};
    function add(id) {
      if (/^-\d+$/.test(id)) profiles[id] = "Группа " + id;
    }
    for (const key of Object.keys(p.groups || {})) add(key.split("@")[1]);
    add(p.chat);
    if (p.last?.key && p.remember !== false) lastTopics[p.last.key] = p.last.id;
    save({
      profiles,
      lastTopics,
      chat: profiles[p.chat] ? String(p.chat) : Object.keys(profiles)[0] || "",
    });
  }
  // Checking a connection may change the settings picker. Keep the quote destination separately.
  function quoteProfile() {
    const saved = session && prefs().quoteProfiles?.[session.bot.id];
    return saved && savedProfiles()[saved] && !pending(saved)
      ? saved
      : prefs().chat;
  }
  function selectDestination(chat) {
    return {
      chat,
      ...(session
        ? {
            quoteProfiles: { ...prefs().quoteProfiles, [session.bot.id]: chat },
          }
        : {}),
    };
  }
  function profiles(current) {
    const select = el("select", "text_pole tm-profile");
    for (const [id, title] of Object.entries(savedProfiles()))
      select.add(
        new Option(
          title === id || title === "Группа " + id ? "Профиль " + (select.length + 1) : title,
          id,
        ),
      );
    if (!select.length)
      select.add(new Option("Добавьте профиль в настройках", ""));
    if (savedProfiles()[current]) {
      select.value = String(current);
      select.selectedOptions[0].defaultSelected = true;
    }
    return select;
  }
  function topicsFor(select, id) {
    const k = session && id ? sessionKey(id) : "";
    const list = prefs().groups?.[k] || [];
    select.replaceChildren(
      new Option(
        !session
          ? "Подключите бота"
          : list.length
            ? "Выберите тему"
            : "Нет зарегистрированных тем",
        "",
      ),
    );
    for (const t of list) select.add(new Option(t.name, t.id));
    const last = prefs().lastTopics?.[k];
    if (
      prefs().remember !== false &&
      last != null &&
      list.some((t) => String(t.id) === String(last))
    ) {
      select.value = String(last);
      select.selectedOptions[0].defaultSelected = true;
    }
    select.disabled = !list.length;
    return list.length;
  }
  // Only accept real Telegram users, never anonymous administrators or forwarded commands.
  function senderId(m) {
    if (
      !m?.from ||
      m.from.is_bot !== false ||
      m.sender_chat ||
      m.forward_origin ||
      m.forward_date ||
      m.via_bot ||
      m.is_automatic_forward ||
      !Number.isSafeInteger(m.from.id) ||
      m.from.id <= 0
    )
      return null;
    return String(m.from.id);
  }
  function owner() {
    const id = session && prefs().telegramOwners?.[session.bot.id];
    return typeof id === "string" && /^[1-9]\d*$/.test(id) ? id : null;
  }
  function allowed(chat) {
    const id = owner();
    return !!id && (String(chat).startsWith("-") || String(chat) === id);
  }
  function configured(id) {
    return !!session && !!savedProfiles()[id] && allowed(id) && !pending(id) &&
      (prefs().profileBots?.[id]?.includes(session.bot.id) ?? true) &&
      (!isForum(id) || topicsOf(sessionKey(id)).length > 0);
  }
  function ownerControls(panel, run, redraw) {
    const current = session,
      botId = current.bot.id;
    const box = el("div", "tm-owner");
    panel.append(box);
    box.append(el("b", "", "Владелец Telegram"));
    if (owner()) {
      box.append(
        el(
          "p",
          "tm-muted",
          "ID " +
            owner() +
            " · Только этот пользователь может регистрировать темы и получать личные сообщения. В группах и каналах цитаты видны другим людям.",
        ),
        action("Снять привязку", () => {
          if (
            !confirm(
              "Снять привязку владельца? Отправка и регистрация тем будут заблокированы до новой привязки.",
            )
          )
            return;
          const telegramOwners = { ...prefs().telegramOwners };
          delete telegramOwners[botId];
          save({ telegramOwners });
          redraw();
        }),
      );
      return;
    }
    const start = action("Привязать Telegram", () => {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      const code =
        "tm_" +
        Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      const expires = Date.now() + 300000;
      const link = el(
        "a",
        "tm-command",
        "Открыть @" + current.bot.username + " в Telegram ↗",
      );
      link.href = "https://t.me/" + current.bot.username + "?start=" + code;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      const hint = el(
        "p",
        "tm-muted",
        "Ссылка действует 5 минут. Не пересылай её. Нажми Start в личном чате с ботом, затем вернись сюда. Если Start не появился, отправь боту эту команду вручную.",
      );
      const info = el("div", "tm-status");
      info.setAttribute("role", "status");
      const verify = action(
        "Проверить привязку",
        run(async () => {
          const expired = () =>
            Date.now() >= expires ||
            current !== session ||
            !box.isConnected ||
            !!owner();
          if (expired()) {
            info.textContent = "Создай новую ссылку.";
            return;
          }
          let updates;
          try {
            updates = await telegram(current, "getUpdates", { timeout: 0 });
          } catch {
            info.textContent =
              "Не удалось получить команды. Проверь сеть и убедись, что этот бот не используется другим сервисом.";
            return;
          }
          if (expired()) {
            info.textContent = "Создай новую ссылку.";
            return;
          }
          const matches = updates
            .map((u) => u.message)
            .filter(
              (m) =>
                m?.chat?.type === "private" &&
                senderId(m) === String(m.chat.id) &&
                m.text === "/start " + code,
            );
          if (!matches.length) {
            info.textContent =
              "Подтверждения пока нет. Отправь команду в личном чате и повтори проверку.";
            return;
          }
          const id = senderId(matches[0]);
          if (matches.some((m) => senderId(m) !== id)) {
            info.textContent = "Несколько отправителей. Создай новую ссылку.";
            return;
          }
          const user = matches[0].from;
          const label = user.username
            ? "@" + user.username
            : user.first_name || "Telegram";
          if (
            !confirm(
              "Привязать аккаунт " +
                label +
                " (ID " +
                id +
                ")? Подтверди, только если это твой аккаунт.",
            ) ||
            expired()
          )
            return;
          save({ telegramOwners: { ...prefs().telegramOwners, [botId]: id } });
          redraw();
        }),
      );
      verify.classList.add("tm-next");
      box.replaceChildren(
        link,
        hint,
        el("code", "tm-command", "/start " + code),
        verify,
        action("Новая ссылка", () => start.click()),
        info,
      );
    });
    box.append(
      el("p", "tm-muted", "До привязки отправка и регистрация тем отключены."),
      start,
    );
  }
  const imageLimit = 10;
  // Telegram parses caption HTML itself. This avoids client differences when
  // rendering blockquote entity offsets at the end of a photo caption.
  function captionHtml({ text, entities = [] }) {
    const escape = (value) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const tags = {
      bold: ["<b>", "</b>"], italic: ["<i>", "</i>"],
      underline: ["<u>", "</u>"], strikethrough: ["<s>", "</s>"],
      spoiler: ["<tg-spoiler>", "</tg-spoiler>"],
      code: ["<code>", "</code>"], pre: ["<pre>", "</pre>"],
      blockquote: ["<blockquote>", "</blockquote>"],
      expandable_blockquote: ["<blockquote expandable>", "</blockquote>"],
    };
    const valid = entities.filter((e) => e.length > 0 && e.offset >= 0 &&
      e.offset + e.length <= text.length && (tags[e.type] ||
      (e.type === "text_link" && safeLink(e.url))));
    const points = [...new Set([0, text.length, ...valid.flatMap((e) =>
      [e.offset, e.offset + e.length])])].sort((a, b) => a - b);
    let html = "", open = [];
    const tag = (e) => e.type === "text_link"
      ? ['<a href="' + escape(safeLink(e.url)) + '">', "</a>"] : tags[e.type];
    for (let i = 0; i < points.length - 1; i++) {
      const start = points[i], end = points[i + 1];
      const active = valid.filter((e) => e.offset <= start &&
        e.offset + e.length >= end).sort((a, b) =>
        a.offset - b.offset || b.length - a.length);
      let same = 0;
      while (same < open.length && open[same] === active[same]) same++;
      for (let j = open.length - 1; j >= same; j--) html += tag(open[j])[1];
      for (let j = same; j < active.length; j++) html += tag(active[j])[0];
      html += escape(text.slice(start, end));
      open = active;
    }
    for (let i = open.length - 1; i >= 0; i--) html += tag(open[i])[1];
    return html;
  }
  async function confirmPublication(chat, subject) {
    const active = session;
    const prompt = el("dialog", "tm-help-dialog tm-publication");
    prompt.setAttribute("aria-label", "Подтверждение публикации");
    const message = el("p", "", "Проверяем название канала…");
    const cancel = action("Отмена", () => prompt.close());
    const publish = action("Опубликовать", () => prompt.close("publish"));
    publish.disabled = true;
    const buttons = el("div", "tm-footer");
    buttons.append(cancel, publish);
    prompt.append(el("b", "", "📢 Подтверждение публикации"), message, buttons);
    document.body.append(prompt);
    const result = new Promise(resolve => {
      prompt.onclose = () => {
        prompt.remove();
        resolve(prompt.returnValue === "publish" && session === active && kindOf(chat) === "channel");
      };
    });
    prompt.showModal();
    telegram(active, "getChat", { chat_id: chat }).then(info => {
      if (!prompt.open) return;
      if (session !== active || String(info.id) !== chat || info.type !== "channel") throw Error();
      const name = info.title || savedProfiles()[chat];
      message.textContent = subject + " в канале «" + name + "» и станет доступна подписчикам.";
      publish.disabled = false;
    }).catch(() => {
      message.textContent = "Не удалось проверить канал. Отмени публикацию и проверь подключение.";
    });
    return result;
  }

  async function sendTo(chat, topic, payload, images = []) {
    const s = session;
    if (
      !s ||
      !allowed(chat) ||
      !savedProfiles()[chat] ||
      pending(chat) ||
      (isForum(chat)
        ? !prefs().groups?.[sessionKey(chat)]?.some((t) => t.id === topic)
        : !!topic)
    )
      throw Error();
    if (images.length > imageLimit) throw Error("image");
    if (images.length) {
      const form = new FormData();
      form.append("chat_id", chat);
      if (isForum(chat)) form.append("message_thread_id", topic);
      images.forEach((blob, i) => form.append("photo" + i, blob, "image" + i + (blob.type === "image/png" ? ".png" : blob.type === "image/webp" ? ".webp" : ".jpg")));
      const caption = payload ? {caption: captionHtml(payload), parse_mode: "HTML"} : {};
      if (images.length === 1) {
        form.append("photo", "attach://photo0");
        if (payload) {
          form.append("caption", caption.caption);
          form.append("parse_mode", "HTML");
        }
      } else form.append("media", JSON.stringify(images.map((_, i) => ({type: "photo", media: "attach://photo" + i, ...(i === 0 ? caption : {})}))));
      const response = await fetch("https://api.telegram.org/bot" + s.token + "/" + (images.length === 1 ? "sendPhoto" : "sendMediaGroup"), {
        method: "POST", body: form, credentials: "omit", referrerPolicy: "no-referrer", redirect: "error", signal: AbortSignal.timeout(60000),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw Error();
      return;
    }
    await telegram(s, "sendMessage", {
      chat_id: chat,
      ...(isForum(chat) ? { message_thread_id: Number(topic) } : {}),
      ...payload,
      link_preview_options: { is_disabled: true },
    });
  }
  // The undo list lives only in this page, never in extension settings.
  const trash = new Map();
  const topicsOf = (key) => prefs().groups?.[key] || [];
  function storeTopics(key, topics, extra = {}) {
    save({ groups: { ...prefs().groups, [key]: topics }, ...extra });
  }
  function importTopics(key, chat, username, updates) {
    // Supergroup message IDs increase within the chat. Each bot/chat reads independently.
    const trusted = owner();
    if (!trusted || key !== sessionKey(chat)) throw Error();
    const cursor = prefs().registrationProgress?.[key] || {};
    let last = cursor.last || 0;
    const incoming = new Map();
    for (const { message: m } of updates) {
      if (
        senderId(m) !== trusted ||
        String(m?.chat?.id) !== chat ||
        !m.message_thread_id ||
        !Number.isSafeInteger(m.message_id)
      )
        continue;
      const match = /^\/register@(\w+)\s+(.+)$/i.exec(m.text || "");
      if (
        !match ||
        match[1].toLowerCase() !== username.toLowerCase() ||
        !match[2].trim()
      )
        continue;
      if (m.message_id <= (cursor.last || 0) || m.date < (cursor.since || 0))
        continue;
      last = Math.max(last, m.message_id);
      const id = String(m.message_thread_id);
      if ((incoming.get(id)?.mid || 0) < m.message_id)
        incoming.set(id, {
          mid: m.message_id,
          name: match[2].trim().slice(0, 100),
        });
    }
    const topics = [...topicsOf(key)];
    for (const [id, { name }] of incoming) {
      if (!topics.some((t) => t.id === id)) topics.push({ id, name });
      trash.get(key)?.delete(id);
    }
    storeTopics(key, topics, {
      registrationProgress: {
        ...prefs().registrationProgress,
        [key]: last ? { last } : cursor,
      },
    });
    return topics.length;
  }
  function topicManager(key, refresh, showBot) {
    const box = el("details", "tm-manager");
    const summary = el("summary");
    const rows = el("div");
    box.append(summary, rows);
    const bin = trash.get(key) || new Map();
    trash.set(key, bin);
    function paint() {
      const topics = [...topicsOf(key)];
      summary.textContent =
        "Управление темами в TG" +
        (showBot ? " · бот " + key.split("@")[0] : "") +
        " (" +
        topics.length +
        ")";
      rows.replaceChildren();
      function commit(extra = {}) {
        storeTopics(key, topics, extra);
        refresh();
        paint();
      }
      function icon(symbol, caption, t, fn) {
        const b = action(symbol, fn);
        b.title = caption;
        b.setAttribute("aria-label", caption + " · " + t.name);
        return b;
      }
      function rowFor(t, host) {
        const row = el("div", "tm-topic-row");
        const info = el("div", "tm-info");
        info.append(el("span", "", t.name));
        row.append(info);
        host.append(row);
        return row;
      }
      if (!topics.length) rows.append(el("p", "tm-muted", "Нет активных тем."));
      topics.forEach((t, i) => {
        const row = rowFor(t, rows);
        const controls = el("div", "tm-tools");
        const move = (step) => {
          [topics[i], topics[i + step]] = [topics[i + step], topics[i]];
          commit();
        };
        const up = icon("↑", "Выше", t, () => move(-1)),
          down = icon("↓", "Ниже", t, () => move(1));
        up.disabled = i === 0;
        down.disabled = i === topics.length - 1;
        const edit = icon("✎", "Переименовать", t, () => {
          const name = input(t.name);
          name.maxLength = 100;
          name.setAttribute("aria-label", "Название темы");
          const ok = action("Сохранить", () => {
            if (!name.value.trim()) {
              name.focus();
              return;
            }
            topics[i] = { ...t, name: name.value.trim() };
            commit();
          });
          name.onkeydown = (e) => {
            if (e.isComposing) return;
            if (e.key === "Enter" || e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              if (e.key === "Enter") ok.click();
              else paint();
            }
          };
          row.classList.add("tm-edit");
          row.replaceChildren(name, ok, action("Отмена", paint));
          name.focus();
          name.select();
        });
        const remove = icon("🗑", "Удалить", t, () => {
          if (
            !window.confirm(
              "Убрать «" +
                t.name +
                "» из 🪻 Forget Me Not 🪻? В Telegram всё останется. Корзина очистится при перезагрузке страницы.",
            )
          )
            return;
          bin.set(t.id, { item: { id: t.id, name: t.name }, index: i });
          topics.splice(i, 1);
          const lastTopics = { ...prefs().lastTopics };
          if (lastTopics[key] === t.id) delete lastTopics[key];
          const extra = { lastTopics };
          if (prefs().last?.key === key && prefs().last.id === t.id)
            extra.last = null;
          // Versions before 0.6 never recorded the ID of registration messages.
          if (!prefs().registrationProgress?.[key]?.last) {
            extra.registrationProgress = {
              ...prefs().registrationProgress,
              [key]: { since: Math.floor(Date.now() / 1000) },
            };
          }
          commit(extra);
        });
        controls.append(up, down, edit, remove);
        row.append(controls);
      });
      if (bin.size) {
        const deleted = el("details", "tm-trash");
        deleted.append(
          el("summary", "", "🗑 Удалённые темы (" + bin.size + ")"),
          el("p", "tm-muted", "Можно восстановить до перезагрузки страницы."),
        );
        for (const { item, index } of bin.values()) {
          const row = rowFor(item, deleted);
          row.append(
            icon("↩ Восстановить", "Восстановить", item, () => {
              bin.delete(item.id);
              if (!topics.some((t) => t.id === item.id))
                topics.splice(index, 0, item);
              commit();
            }),
          );
        }
        rows.append(deleted);
      }
    }
    paint();
    return box;
  }
  let syncSettings = () => {};
  let sharedSettings, settingsHome;
  function restoreSettings() {
    if (sharedSettings && sharedSettings.parentNode !== settingsHome)
      settingsHome.prepend(sharedSettings);
  }
  function helpGuide() {
    const guide = el("dialog", "tm-help-dialog");
    const title = el("h2", "", "Справка · 🪻 Forget Me Not 🪻");
    title.id = "tm-help-title";
    guide.setAttribute("aria-labelledby", title.id);
    const close = action("×", () => guide.close());
    close.setAttribute("aria-label", "Закрыть справку");
    const header = el("div", "tm-help-header");
    header.append(title, close);
    const content = el("div", "tm-help-content");
    function section(name, ...paragraphs) {
      const item = el("details");
      item.append(el("summary", "", name), ...paragraphs.map(p => el("p", "", p)));
      content.append(item);
      return item;
    }
    section("Первоначальная настройка",
      "В списке расширений открой 🪻 Forget Me Not 🪻 и нажми «Начать настройку». Мастер проведёт тебя через пять шагов.",
      "Подключи бота, привяжи аккаунт, выбери профиль и проверь подключение. Нажми «Далее», прочитай инструкцию и нажми «Завершить настройку».",
      "Случайно нажала «Назад»? На шаге 3 галочки отмечают настроенные типы профилей. Если есть хотя бы одна галочка, нажми «Завершить подключение», чтобы перейти сразу к шагу 5.").open = true;
    const bot = section("Создание и подключение бота",
      "Открой @BotFather и нажми Open → Create a New Bot. Если кнопки нет, отправь /newbot. Задай имя и свободное имя пользователя с окончанием bot. Если бот уже есть, используй его токен.",
      "Скопируй токен целиком, вставь в поле «Токен бота» и нажми «Подключить бота». Без сохранения токена после перезагрузки его нужно ввести снова.");
    const link = el("a", "", "Открыть @BotFather ↗");
    link.href = "https://t.me/BotFather";
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    bot.append(link);
    section("Привязка аккаунта Telegram",
      "На шаге 2 открой одноразовую ссылку и нажми Start в личном чате с ботом. Если кнопки нет, скопируй команду /start вместе с кодом и отправь её боту в личном чате.",
      "Вернись в Таверну. Если подтверждение не появилось, нажми «Проверить привязку». Подтверди только свой аккаунт. Ссылка действует 5 минут. Если время вышло, нажми «Новая ссылка».");
    section("Подключение профилей Telegram",
      "Профиль определяет, куда попадут цитаты. На шаге 3 выбери тип чата. Для следующего профиля нажми «Добавить ещё профиль» на шаге 4.",
      "Личный диалог использует привязанный аккаунт. Для группы добавь бота, разреши ему отправку сообщений и вставь ссылку или ID. Можно раскрыть «Подключить группу автоматически», выбрать группу в Telegram и нажать «Найти группу». Команду запуска увидят участники.",
      "Канал подключается вручную по ID, @имени или ссылке на сообщение. Дай боту права администратора с разрешением на публикацию. Проверка прав проходит без сообщений. Тест необязателен, его увидят подписчики.");
    section("Добавление тем в TG",
      "В группе с темами скопируй ссылку на сообщение внутри нужной темы. На шаге 3 вставь её и укажи название. На шаге 4 повторяй «＋ Добавить тему» для каждой следующей темы. В настройках профиля эта кнопка называется «＋ Добавить тему по ссылке».",
      "Если в ссылке нет номера темы, открой «Если в ссылке нет номера темы». Отправь команду в самой теме с привязанного аккаунта. Например, /register@ExampleBot Мои цитаты. Замени ExampleBot именем своего бота, а «Мои цитаты» — названием для списка расширения. Название в Telegram не изменится.",
      "Команду увидят участники группы. Вернись и нажми «Получить темы в TG».");
    const idHelp = section("Как узнать ID группы или канала", "ID — номер чата в Telegram.");
    const copyLink = el("p", "", "Открой группу или канал. Если в группе есть темы, выбери нужную. Скопируй ");
    copyLink.append(el("u", "", "ссылку"), " на сообщение и вставь её целиком в мастер настройки. Расширение само определит ID чата. Ссылка-приглашение не подойдёт.");
    const publicName = el("p", "", "Для публичной группы или канала можно указать ");
    publicName.append(el("strong", "", "@имя"), ".");
    idHelp.append(copyLink,
      el("p", "", "Из ссылки t.me/c/1234567890/42 получится ID -1001234567890. Берём первое число после /c/ (1234567890) и добавляем перед ним -100."),
      publicName);
    section("Сохранение цитат",
      "Выдели текст в сообщении и нажми на цветочек. На вкладке «Цитата» проверь имена, отрывок и комментарий. Чтобы взять весь текст, включи «Сохранить пост целиком».",
      "В «Настройках Telegram» выбери профиль и при необходимости тему. Открой «Предпросмотр» и нажми «Отправить в TG».");
    section("Быстрая отправка",
      "Сначала отправь цитату обычным способом в этом чате. Затем выдели новый отрывок, удерживай цветочек одну секунду и отпусти. Отправится только текст с сохранёнными настройками.",
      "Для каналов быстрая отправка по умолчанию выключена. Если включить её, удержание цветочка пропустит редактор. Публикацию всё равно нужно подтвердить. Чтобы оставить время на отмену, включи «Давать 3 секунды на отмену быстрой отправки» в настройках расширения.");
    section("Отправка картинок",
      "Нажми цветочек на изображении, чтобы отправить картинку отдельно. Для вложений к цитате открой «Картинки» и выбери до 10 изображений в порядке отправки.",
      "Подпись вмещает до 1024 символов. Для длинного текста выбери «Картинки и цитата отдельно».");
    section("Постоянный комментарий",
      "Включи «Постоянный комментарий» и введи подпись или хештеги. Они сохраняются для этого чата и добавляются в конец после пустой строки. Сними галочку, чтобы временно скрыть подпись. Очисти поле, чтобы удалить её.");
    section("Оформление цитат и шаблоны",
      "Раскрой «Оформление цитаты». Вверху выбери «Шаблон сообщения», ниже укажи, какие имена, дату и номер сообщения добавить. Результат виден в предпросмотре.",
      "Для собственного оформления открой «Конструктор шаблонов» в списке расширений. Добавь поля и текст, проверь образец и сохрани шаблон.");
    section("Возможные ошибки и их решение",
      "Бот не подключается? Проверь сеть и токен, включая цифры перед двоеточием. Для привязки используй свежую ссылку и личный чат.",
      "Группа не найдена? Проверь, что бот добавлен в неё. Попробуй ссылку на сообщение. Если не определяется тема, используй /register из раздела «Добавление тем в TG».",
      "Отправка недоступна? Проверь привязку, профиль, тему и наличие текста или выбранной картинки. Если фото не загружается, открой оригинал. Внешний сайт может запрещать загрузку.",
      "Нет цветочка? Выдели текст внутри сообщения. Для изображений проверь настройку «Показывать значок на картинках».");
    const security = section("Безопасность и конфиденциальность", "🪻 Forget Me Not 🪻");
    const tips = el("ul");
    for (const tip of [
      "Рекомендуется создать отдельного Telegram-бота для расширения.",
      "Не предоставляй боту лишние права администратора.",
      "Не передавай никому токен бота и резервные копии настроек с сохранённым токеном.",
      "Расширение не отправляет всю историю переписки автоматически.",
      "Сообщения, отправленные через Telegram-ботов, не защищены сквозным шифрованием.",
      "Если токен попал в чужие руки, отзови его через @BotFather и создай новый.",
    ]) tips.append(el("li", "", tip));
    security.append(tips, el("p", "", "Не пересылай одноразовую ссылку. Используй HTTPS. При запоминании токен сохраняется без шифрования в settings.json. Другие расширения могут его прочитать."));
    guide.append(header, content);
    return guide;
  }
  function telegramAddress(raw) {
    if (validAddress(raw)) return {chat: raw};
    const match = /^(?:https?:\/\/)?t\.me\/(c\/[1-9]\d*|[a-z][\w]{0,31})\/(?:([1-9]\d*)\/)?([1-9]\d*)\/?(?:\?([^#]*))?$/i.exec(raw);
    if (!match) return null;
    const chat = match[1].startsWith("c/") ? "-100"+match[1].slice(2) : "@"+match[1];
    const query = new URLSearchParams(match[4]);
    const thread = query.get("thread");
    const topic = match[2] || thread;
    if (!validAddress(chat) || query.has("comment") || query.getAll("thread").length>1 ||
        (match[2] && thread && thread!==match[2]) ||
        (topic != null && (!/^[1-9]\d*$/.test(topic) || Number(topic)>2147483647))) return null;
    return {chat,topic};
  }
  function verifiedProfiles(id) {
    const bots = prefs().profileBots || {};
    return {...bots, [id]: [...new Set([...(bots[id] || []), session.bot.id])]};
  }
  function connectionTest() {
    const intro = "🪻 Forget Me Not 🪻\nСоединение установлено!\n\n";
    const signature = "Some moments deserve forever";
    return {text: intro + signature, entities: [
      {type: "italic", offset: intro.length, length: signature.length},
    ]};
  }
  function settings() {
    const host =
      document.querySelector("#extensions_settings2") ||
      document.querySelector("#extensions_settings");
    if (!host || document.getElementById("tm-settings")) return;
    migrate();
    if (prefs().sentQuotes?.length > 10)
      save({ sentQuotes: prefs().sentQuotes.slice(-10) });
    const root = el("div", "inline-drawer tm-settings");
    root.id = "tm-settings";
    const toggle = el("div", "inline-drawer-toggle inline-drawer-header");
    const brand = el("b", "tm-wordmark");
    brand.dataset.theme = themeName();
    const bouquet = el("span", "tm-bouquet");
    const stars = el("span", "tm-stars");
    bouquet.setAttribute("aria-hidden", "true");
    stars.setAttribute("aria-hidden", "true");
    brand.append(bouquet, el("span", "tm-brand-name", "Forget Me Not"), stars);
    toggle.append(
      brand,
      el("div", "inline-drawer-icon fa-solid fa-circle-chevron-down down"),
    );
    const body = el("div", "inline-drawer-content");
    root.append(toggle, body);
    host.append(root);
    const help = helpGuide();
    root.append(help);
    const connection = el("details", "tm-options tm-connection");
    const panel = el("div", "tm-connect-body");
    connection.append(el("summary", "", "Настройки подключения"), panel);
    let restoring = false;
    const stored = () => prefs().botToken || "";
    function forget() {
      session = null;
      delete prefs().botToken;
      save({ autoConnect: false });
      draw(prefs().chat, false, "Токен удалён из настроек");
    }
    settingsHome = body;
    sharedSettings = el("div", "tm-shared");
    const account = el("div", "tm-account");
    sharedSettings.append(account, connection, appearance(), options());
    const resetAll = action("Сбросить всё", () => {
      if (!window.confirm("Удалить все настройки Forget Me Not: токен бота, привязку Telegram, профили, темы, шаблоны и историю отправок? Уже отправленные сообщения в Telegram останутся.")) return;
      session = null;
      trash.clear();
      saved = null;
      hideFlower();
      imageAction.hidden = true;
      for (const key of Object.keys(prefs())) delete prefs()[key];
      document.querySelectorAll(".tm-save,.tm-image-action,.tm-wordmark").forEach(button => button.dataset.theme = "forgetmenot");
      ctx().saveSettingsDebounced();
      root.remove();
      settings();
    });
    resetAll.classList.add("tm-reset-all");
    const actions = el("div", "tm-settings-actions");
    const helpButton = action("Справка", () => help.showModal());
    helpButton.classList.add("tm-help-open");
    const feedbackLink = el("a", "menu_button tm-action tm-feedback", "Обратная связь");
    feedbackLink.href = "https://t.me/nivladish";
    feedbackLink.target = "_blank";
    feedbackLink.rel = "noopener noreferrer";
    feedbackLink.title = "Открыть канал автора в Telegram";
    actions.append(helpButton, feedbackLink, resetAll);
    body.append(sharedSettings, templateSettings(), el("small", "tm-muted", "Версия 1.0.0"), actions);
    const wizard = el("dialog", "tm-wizard");
    wizard.setAttribute("aria-label", "Настройка Telegram");
    root.append(wizard);
    wizard.onclose = () => { if (!wizard.open) wizard.replaceChildren(); };
    function setup(existing = "") {
      if (wizard.open || restoring) return;
      wizard.showModal();
      const checkpoint = () => prefs().setupReview?.bot === session?.bot.id && prefs().setupReview?.chat;
      const page = el("div", "tm-steps");
      const message = el("div", "tm-status");
      message.setAttribute("role", "status");
      const close = action("Закрыть", () => wizard.close());
      wizard.replaceChildren(page, message, close);
      const text = s => el("p", "", s);
      const tip = (title, body) => {
        const d = el("details");
        d.append(el("summary", "", title), text(body));
        return d;
      };
      const link = (label, href) => {
        const a = el("a", "tm-command", label);
        Object.assign(a, {href, target:"_blank", rel:"noopener noreferrer"});
        return a;
      };
      function stage(n, title, ...items) {
        message.textContent = "";
        page.replaceChildren(el("small", "", "ШАГ " + n + " ИЗ 5   " + "● ".repeat(n) + "○ ".repeat(5-n)),
          el("h2", "", title), ...items);
        wizard.scrollTop = 0;
      }
      const fail = reason => { throw new SetupError(reason); };
      function run(fn, busyLabel) {
        return async event => {
          const button = event.currentTarget;
          const label = button.textContent;
          const active = session;
          const valid = () => wizard.open && session === active && page.isConnected;
          const buttons = [...page.querySelectorAll("button")];
          buttons.forEach(b => b.disabled = true);
          if (busyLabel) {
            message.textContent = "";
            button.textContent = busyLabel;
            button.setAttribute("aria-busy", "true");
          } else {
            message.classList.add("tm-checking");
            message.textContent = "Проверяем…";
          }
          try {
            await fn(valid);
            if (message.textContent === "Проверяем…") message.textContent = "";
          } catch (e) {
            if (page.isConnected) message.textContent = e instanceof SetupError ? e.message :
              e.telegramCode === 401 ? "Токен не принят. Скопируй его заново из @BotFather." :
              e.telegramCode === 403 || e.telegramReason === "chat not found" ? "У бота нет доступа к чату. Проверь адрес и добавь бота в чат." :
              "Не удалось подключиться. Проверь токен, адрес, доступ бота к чату и соединение.";
          } finally {
            if (busyLabel) {
              button.textContent = label;
              button.removeAttribute("aria-busy");
            }
            message.classList.remove("tm-checking");
            buttons.forEach(b => b.disabled = false);
          }
        };
      }
      class SetupError extends Error {}
      function copyCommand(command) {
        return action("Скопировать команду", async () => {
          try {
            await navigator.clipboard.writeText(command.isConnected ? command.textContent : page.querySelector(".tm-owner code").textContent);
            message.textContent = "Команда скопирована";
          } catch {
            message.textContent = "Выдели команду и скопируй вручную.";
          }
        });
      }
      function primary(label, handler) {
        const button = action(label, handler);
        button.classList.add("tm-next");
        return button;
      }
      function bot() {
        const token = input();
        token.type = "password";
        token.autocomplete = "new-password";
        let remember = !!stored();
        const guide = tip("Как создать бота?", "Открой @BotFather в Telegram. Если видишь кнопку Start, нажми её.");
        guide.open = !session;
        guide.append(link("Открыть @BotFather ↗", "https://t.me/BotFather"),
          text("Нажми Open (Открыть) слева от поля сообщения. В разделе My bots выбери Create a New Bot."),
          text("Bot Name — имя бота, например «Мои воспоминания». Поле About (Optional) можно пропустить."),
          text("После t.me/ введи свободное имя пользователя латиницей с окончанием bot, например MyMemories_27_bot. Нажми Create Bot."),
          tip("Нет кнопки Open? Создать через команду", "Отправь /newbot в чат с @BotFather. По его подсказкам укажи имя бота, затем свободное имя пользователя с окончанием bot."),
          text("Скопируй токен бота целиком и вставь в поле ниже. Никому его не передавай."));
        stage(1, "Подключи своего бота", guide, field("Токен бота", token),
          check("Сохранить токен и подключаться автоматически", remember, v => remember = v),
          text("Токен хранится без шифрования в settings.json. Без сохранения после перезагрузки его нужно ввести снова."),
          primary("Подключить бота", run(async valid => {
            const candidate = {token:token.value.trim()};
            if (!/^\d+:[\w-]+$/.test(candidate.token)) fail("Скопируй токен целиком, включая цифры перед двоеточием.");
            candidate.bot = await telegram(candidate, "getMe");
            if (!valid()) return;
            if (stored() && stored() !== candidate.token && !confirm("Заменить сохранённое подключение?")) return;
            session = candidate;
            save({botToken:remember ? candidate.token : "",autoConnect:remember});
            draw();
            bind();
          })));
        if (session) page.prepend(action("Продолжить с @" + session.bot.username, bind));
      }
      function bind() {
        stage(2, "Привяжи аккаунт", text("✓ Подключён @" + session.bot.username));
        if (owner()) page.append(text("✓ Аккаунт Telegram привязан"), primary("Далее", chooseKind));
        else {
          ownerControls(page, run, () => { draw(); bind(); });
          page.querySelector(".tm-owner button").click();
          page.append(copyCommand(page.querySelector(".tm-owner code")));
          page.addEventListener("click", event => {
            if (!event.target.closest("a")) return;
            window.addEventListener("focus", () => {
              if (wizard.open && page.isConnected && !owner())
                page.querySelector(".tm-owner button")?.click();
            }, {once:true});
          }, {once:true});
        }
        page.append(action("Назад", bot));
      }
      function instructions(back) {
        stage(5, "Как пользоваться Forget Me Not",
          el("b", "", "🪻 Сохранение цитаты"),
          text("Выдели отрывок и нажми на цветочек. Проверь текст, выбери профиль и при необходимости тему в TG. Нажми «Отправить в TG»."),
          el("b", "", "⚡ Быстрая отправка"),
          text("После первой обычной отправки в этом чате выдели новый отрывок, удерживай цветочек одну секунду и отпусти. Отправится только текст с сохранёнными настройками."),
          el("b", "", "🖼 Отправка картинок"),
          text("Нажми на цветочек на картинке, чтобы отправить её отдельно. Чтобы добавить изображения к цитате, открой «Картинки» и выбери их в порядке отправки."),
          primary("Завершить настройку", () => {
            save({setupReview:null});
            wizard.close();
            draw();
          }), action("Назад", back));
      }
      function chooseKind() {
        existing = "";
        const ready = new Set(Object.keys(savedProfiles()).filter(id =>
          !pending(id) && allowed(id) &&
          (!isForum(id) || topicsOf(sessionKey(id)).length) &&
          (prefs().profileBots?.[id]?.includes(session.bot.id) ||
            (!prefs().profileBots?.[id] && (id === checkpoint() || id === prefs().quoteProfiles?.[session.bot.id] ||
              isForum(id) || kindOf(id) === "private" || Object.keys(prefs().telegramOwners || {}).length === 1)))
        ).map(kindOf));
        stage(3, "Куда сохранять воспоминания?", text("Для каждого чата можно создать отдельный профиль."),
          ...["private","group","forum","channel"].map(k => action(kinds[k] + (ready.has(k) ? "  ✓" : ""), () => destination(k))),
          ...(ready.size ? [primary("Завершить подключение", () => instructions(chooseKind))] : []),
          action("Назад", bind));
      }
      function destination(kind) {
        const forum = kind === "forum", personal = kind === "private", channel = kind === "channel";
        const name = input(), address = input(), title = input();
        name.maxLength = title.maxLength = 60;
        address.placeholder = "https://t.me/c/1234567890/42";
        stage(3, kinds[kind], text(personal ? "Открой бота и нажми Start. Аккаунт определится по привязке." :
          channel ? "В настройках канала открой «Администраторы», добавь бота и разреши публикацию сообщений. Подключение проходит без команд в канале." :
          "Добавь @" + session.bot.username + " в группу и разреши отправку сообщений."),
          field("Название профиля для себя · необязательно", name));
        if (existing) stage(3, "Добавить тему · " + savedProfiles()[existing]);
        const help = tip("Что такое ID и где взять ссылку?", forum ? "ID — номер чата в Telegram." : "ID — номер чата в Telegram. Открой сообщение. На компьютере нажми правой кнопкой, на телефоне удерживай сообщение. Выбери «Копировать ссылку» и вставь её целиком. Из t.me/c/1234567890/42 получится ID -1001234567890. Последнее число — номер сообщения. Для публичного чата подходит и @имя.");
        if (forum) {
          const instructions = text("Открой нужную тему в группе. Скопируй ");
          instructions.append(el("u", "", "ссылку"), " на сообщение в этой теме и вставь её целиком. Расширение само определит ID чата.");
          help.append(instructions,
            text("Из ссылки t.me/c/1234567890/42 получится ID -1001234567890. Берём первое число после /c/ (1234567890) и добавляем перед ним -100."),
            text("Для публичного чата можно указать @имя."));
        }
        if (!personal) page.append(field(existing ? "Ссылка на сообщение внутри темы" : "Ссылка на сообщение или ID чата", address), help);
        if (forum) page.append(field("Название темы в TG",title),text("Ссылка вида t.me/c/1234567890/5/42 добавит группу и тему за один раз. Если номера темы нет, используй команду в дополнительных настройках."));
        async function connectTo(raw, valid) {
          const parsed = telegramAddress(raw);
          if (!parsed) fail("Вставь ссылку на сообщение Telegram, ID или @имя чата.");
          const chat = await telegram(session,"getChat",{chat_id:parsed.chat});
          if (!valid()) return;
          const id = String(chat.id);
          if (!Number.isSafeInteger(chat.id) || classify(chat)!==kind || (personal && id!==owner()))
            fail("Тип чата не совпадает. Проверь адрес и выбранный тип профиля.");
          if (existing && id!==existing) fail("Ссылка относится к другой группе.");
          if (channel) {
            const member = await telegram(session,"getChatMember",{chat_id:id,user_id:session.bot.id});
            if (!valid()) return;
            if (member.status!=="creator" && !(member.status==="administrator" && member.can_post_messages))
              fail("Дай боту права администратора канала с разрешением на публикацию.");
          }
          const key = sessionKey(id);
          const topic = forum && parsed.topic;
          if (forum && parsed.topic && !title.value.trim()) fail("Дай теме название.");
          if (forum && !topic && title.value.trim()) fail("В ссылке нет номера темы. Вставь ссылку с номером темы или очисти название для подключения только группы.");
          if (existing && !topic) fail("В ссылке нет номера темы. Используй /register в настройках подключения.");
          if (topic) {

            const list = topicsOf(key);
            if (list.some(t => String(t.id)===topic)) fail("Эта тема уже добавлена.");
            storeTopics(key,[...list,{id:topic,name:title.value.trim()}]);
          }
          const label = savedProfiles()[id] || name.value.trim() || chat.title || chat.first_name || id;
          save({profileBots:verifiedProfiles(id), profiles:{...savedProfiles(),[id]:label}, chatTypes:{...prefs().chatTypes,[id]:kind},
            ...(existing ? {} : selectDestination(id)), setupReview:{bot:session.bot.id, chat:id}});
          draw(id);
          review(id,topic);
        }
        page.append(primary(existing ? "Добавить тему" : "Проверить подключение",run(valid => connectTo(personal ? owner() : address.value.trim(),valid), existing ? null : "Проверяем подключение")));
        if (!channel && !personal && !existing) {
          const code = "fm_" + Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2,"0")).join("");
          const auto = tip("Подключить группу автоматически", "Выбери группу в Telegram и подтверди добавление бота. Затем вернись и нажми кнопку проверки. В группе появится команда запуска.");
          auto.append(link("Выбрать группу ↗","https://t.me/"+session.bot.username+"?startgroup="+code),
            action("Найти группу",run(async valid => {
              const updates = await telegram(session,"getUpdates",{timeout:0});
              if (!valid()) return;
              const m = updates.map(u=>u.message).find(m=>senderId(m)===owner() &&
                ["group","supergroup"].includes(m.chat.type) &&
                ["/start "+code,"/start@"+session.bot.username+" "+code].includes(m.text));
              if (!m) fail("Группа пока не найдена. Повтори проверку или вставь ссылку на сообщение.");
              await connectTo(String(m.chat.id),valid);
            })));
          page.append(auto);
        }
        if (personal) {
          const manual = tip("Ввести ID вручную", "Можно указать только ID привязанного владельца. Твой ID — "+owner());
          manual.append(address,action("Проверить ID",run(valid=>connectTo(address.value.trim(),valid))));
          page.append(manual);
        }
        page.append(action("Назад",()=>{if (existing) review(existing); else chooseKind();}));
      }
      function review(id, topic) {
        const picker = el("select","text_pole");
        stage(4,"Проверь подключение",text("@"+session.bot.username+" · "+savedProfiles()[id]),text(kinds[kindOf(id)]));
        if (isForum(id)) {
          topicsFor(picker,id);
          if (topic) picker.value=topic;
          page.append(field("Тема в TG",picker),text("Можно сразу подключить несколько тем. Для каждой нажми «＋ Добавить тему», вставь ссылку на сообщение из этой темы и укажи название."),action("＋ Добавить тему",()=>{existing=id;destination("forum");}));
          const fallback = tip("Если в ссылке нет номера темы", "Отправь команду в нужной теме от привязанного аккаунта. Замени «Название» своим текстом. Затем нажми «Получить темы в TG». Команду увидят участники группы.");
          const command = el("code","tm-command","/register@"+session.bot.username+" Название");
          fallback.append(command, copyCommand(command), action("Получить темы в TG",run(async valid=>{
            const updates = await telegram(session,"getUpdates",{timeout:0});
            if (!valid()) return;
            importTopics(sessionKey(id),id,session.bot.username,updates);
            draw(id);
            review(id);
            message.textContent = "Тем в профиле · " + topicsOf(sessionKey(id)).length;
          })));
          page.append(fallback);
        }
        if (kindOf(id)==="channel") page.append(text("✓ Права на публикацию проверены. Тест необязателен. Подписчики увидят тестовое сообщение."));
        page.append(action("Отправить тест",run(async valid=>{
          if (isForum(id) && !picker.value) fail("Сначала выбери тему.");
          if (kindOf(id)==="channel" && !(await confirmPublication(id, "Тестовая запись будет опубликована"))) return;
          await sendTo(id,picker.value,connectionTest());
          if(valid()) message.textContent="✓ Тест отправлен";
        })),
        primary("Далее", () => instructions(() => review(id, picker.value))),
        action("Назад", chooseKind),
        action("Добавить ещё профиль",()=>{existing="";chooseKind();}));
      }
      const resume = checkpoint();
      if (!session) bot();
      else if (!owner()) bind();
      else if (existing) destination("forum");
      else if (resume && savedProfiles()[resume] && allowed(resume)) review(resume);
      else chooseKind();
    }
    function draw(selected = prefs().chat, editing = false, notice = "") {
      account.replaceChildren();
      if (!restoring) {
        const count = Object.keys(savedProfiles()).length;
        if (!count) account.append(el("b","","Добро пожаловать в Forget Me Not!"), el("p","","Сохраняй цитаты и картинки в Telegram. Подключим бота за пять шагов."));
        const start = action(prefs().setupReview && savedProfiles()[prefs().setupReview.chat] ? "Продолжить настройку" : count && owner() ? "＋ Добавить профиль" : "Начать настройку", () => setup());
        if (!count) start.classList.add("tm-start-setup");
        account.append(start);
        connection.firstElementChild.textContent = "Профили Telegram · " + count + " · Настройки подключения";
      }
      panel.replaceChildren();
      if (!window.isSecureContext) {
        const warning = el(
          "div",
          "tm-http-warning",
          "⚠ Небезопасное соединение. По HTTP токен и настройки можно перехватить даже на своём VPS. Сохраняй и используй токен на свой страх и риск. Рекомендуем HTTPS.",
        );
        warning.setAttribute("role", "note");
        panel.append(warning);
      }
      if (restoring) {
        panel.append(
          el("div", "tm-status", "Проверяем сохранённый токен…"),
          action("Отмена", () => {
            restoring = false;
            draw();
          }),
        );
        return;
      }
      const picker = profiles(selected),
        list = el("select", "text_pole");
      const status = el("div", "tm-status", notice);
      status.setAttribute("role", "status");
      const token = input();
      token.type = "password";
      token.autocomplete = "new-password";
      let rememberToken = !!stored();
      let reconnect = !stored() || !!prefs().autoConnect;
      const creating = !selected;
      if (creating && stored() && !Object.keys(savedProfiles()).length)
        panel.append(action("Удалить токен", forget));
      const title = input(savedProfiles()[selected] || ""),
        chat = input(selected);
      title.maxLength = 60;
      title.placeholder = "Мои истории";
      chat.placeholder = "-100…, 123456789 или @channel";
      chat.readOnly = !creating && !pending(selected);
      if (editing || creating) {
        const commit = action("Сохранить профиль", () => {
          const address = telegramAddress(chat.value.trim())?.chat || "";
          if (!validAddress(address)) {
            status.textContent =
              "Укажите числовой ID чата или @имя публичного канала.";
            chat.focus();
            return;
          }
          const profiles = { ...savedProfiles() },
            chatTypes = { ...prefs().chatTypes };
          if (
            Object.keys(profiles).some(
              (id) =>
                id !== selected && id.toLowerCase() === address.toLowerCase(),
            )
          ) {
            status.textContent = "Этот чат уже есть в списке.";
            return;
          }
          const name = title.value.trim() || (creating ? address : "");
          if (!name) {
            status.textContent = "Введите название профиля";
            title.focus();
            return;
          }
          if (address !== selected) {
            delete profiles[selected];
            delete chatTypes[selected];
            chatTypes[address] = "pending";
          }
          profiles[address] = name;
          save({ profiles, chatTypes, chat: address });
          draw(address, false, "✓ Профиль сохранён");
        });
        commit.classList.add("tm-primary");
        chat.onkeydown = title.onkeydown = (event) => {
          if (event.key === "Enter" && !event.isComposing) {
            event.preventDefault();
            commit.click();
          }
        };
        const addressHelp = el("div", "tm-muted");
        addressHelp.id = "tm-chat-address-help";
        chat.setAttribute("aria-describedby", addressHelp.id);
        const examples = el("ul");
        for (const [label, guidance] of [
          ["Личный чат", "Укажи свой числовой ID без минуса, например 123456789. Сначала открой диалог со своим ботом и нажми Start."],
          ["Группа", "Укажи полный ID группы с минусом, например -123456789. Добавь своего бота в группу."],
          ["Группа с темами", "Укажи ID всей группы, например -1001234567890. Отдельную тему выберешь после подключения и регистрации темы."],
          ["Канал", "Укажи числовой ID канала с минусом или публичное имя, например @my_channel. Добавь бота администратором с правом публиковать сообщения."],
        ]) {
          const item = el("li");
          item.append(el("strong", "", label), document.createTextNode(" — " + guidance));
          examples.append(item);
        }
        const idGuide = el("details");
        idGuide.append(el("summary","","Что такое ID и где его найти?"), el("p","","ID — номер чата. Нажми правой кнопкой на сообщение или удерживай его на телефоне. Выбери «Копировать ссылку» и вставь её выше. Из https://t.me/c/1234567890/42 получится -1001234567890. Для личного чата смотри ID в блоке «Владелец Telegram»."));
        addressHelp.append(
          idGuide, examples,
          el("p", "", "Вводи ID целиком, со знаком минус, если он есть. Для публичного канала вводи @имя целиком. Можно вставить ссылку на сообщение, но не приглашение. Бота можно подключить после сохранения профиля."),
        );
        panel.append(
          field("Название профиля", title),
          field(chat.readOnly ? "ID чата" : "ID чата или @имя канала", chat),
          ...(!chat.readOnly ? [addressHelp] : []),
          commit,
          ...(Object.keys(savedProfiles()).length
            ? [action("Отмена", () => draw())]
            : []),
          status,
        );
        return;
      }
      const run = (fn) => async () => {
        const nodes = [...panel.querySelectorAll("button,input,select"), ...account.querySelectorAll("button,input,select")].filter(
          (n) => !n.disabled,
        );
        nodes.forEach((n) => (n.disabled = true));
        status.replaceChildren(el("span", "", "Подождите"), el("span", "tm-loading-dots", "..."));
        try {
          await fn();
        } catch {
          status.textContent =
            "Запрос не выполнен. Проверьте сеть, токен, ID чата и доступ бота.";
        } finally {
          nodes.forEach((n) => (n.disabled = false));
        }
      };
      const badge = el(
        "div",
        "tm-badge",
        session
          ? "● @" + session.bot.username + " · подключён"
          : "○ Бот не подключён",
      );
      panel.append(badge);
      if (!session) {
        if (stored()) token.placeholder = "Сохранён · повторный ввод не нужен";
        panel.append(field("Токен бота", token));
      } else if (session) {
        panel.append(
          action("Отключить", () => {
            session = null;
            if (stored()) save({ autoConnect: false });
            draw(
              selected,
              false,
              stored()
                ? "Токен сохранён. Автоподключение выключено."
                : "Бот отключён",
            );
          }),
        );
      }
      if (stored()) {
        panel.append(
          el(
            "div",
            "tm-muted",
            "Токен сохранён без шифрования в настройках SillyTavern.",
          ),
          check("Подключаться автоматически", reconnect, (v) => {
            reconnect = v;
            save({ autoConnect: v });
          }),
          action("Удалить токен", forget),
        );
      } else {
        const auto = check("Подключаться автоматически", true, (v) => {
          reconnect = v;
        });
        auto.hidden = true;
        const remember = check("Запомнить токен в SillyTavern", false, (v) => {
          rememberToken = v;
          auto.hidden = !v;
          if (v && session) {
            save({ botToken: session.token, autoConnect: reconnect });
            draw(selected, false, "Токен сохранён");
          }
        });
        panel.append(
          remember,
          auto,
          el(
            "p",
            "tm-muted",
            "При сохранении токен попадёт в settings.json без шифрования. Другие расширения смогут его прочитать.",
          ),
        );
      }
      panel.append(el("hr", "tm-rule"), el("b", "", "Профиль и отправка"));
      {
        picker.onchange = () => {
          save(selectDestination(picker.value));
          draw();
        };
        const actions = el("div", "tm-profile-actions");
        panel.append(field("Профиль Telegram", picker), actions);
        actions.append(
          action("＋ Создать", () => draw("", true)),
          action("Изменить", () => draw(selected, true)),
          action("Удалить", () => {
            if (
              !window.confirm(
                "Удалить профиль «" +
                  savedProfiles()[selected] +
                  "» и его темы из расширения?",
              )
            )
              return;
            const profiles = { ...savedProfiles() };
            delete profiles[selected];
            if (prefs().profileBots) delete prefs().profileBots[selected];
            for (const k of trash.keys())
              if (k.endsWith("@" + selected)) trash.delete(k);
            const without = (map) =>
              Object.fromEntries(
                Object.entries(map || {}).filter(
                  ([k]) => !k.endsWith("@" + selected),
                ),
              );
            const chatTypes = { ...prefs().chatTypes };
            delete chatTypes[selected];
            save({
              chatTypes,
              profiles,
              quoteProfiles: Object.fromEntries(
                Object.entries(prefs().quoteProfiles || {}).filter(
                  ([, id]) => id !== selected,
                ),
              ),
              groups: without(prefs().groups),
              registrationProgress: without(prefs().registrationProgress),
              lastTopics: without(prefs().lastTopics),
              chat: Object.keys(profiles)[0] || "",
              last: null,
            });
            draw();
          }),
        );
      }
      const diagnostics = el("div", "tm-diagnostics");
      const connect = action(
        "Подключить / проверить",
        run(async () => {
          diagnostics.replaceChildren();
          const address = telegramAddress(chat.value.trim())?.chat || "";
          function report(step, error, reason) {
            const format = address.startsWith("@") ? "@имя" :
              address.startsWith("-") ? "ID с минусом" : "числовой ID без минуса";
            const content = [
              "Forget Me Not 1.0.0",
              "Этап: " + step,
              "Адрес: " + format,
              "Код Telegram: " + (error?.telegramCode ?? "нет"),
              "Причина: " + (reason || error?.telegramReason ||
                (error?.telegramCode ? "Telegram отклонил запрос" : "Нет ответа Telegram или ответ не читается")),
            ].join("\n");
            const reportField = el("textarea", "text_pole");
            reportField.readOnly = true;
            reportField.rows = 6;
            reportField.value = content;
            reportField.setAttribute("aria-label", "Диагностика Telegram");
            const feedback = el("div", "tm-status");
            feedback.setAttribute("role", "status");
            const copy = action("Скопировать", async () => {
              feedback.textContent = "";
              try {
                await navigator.clipboard.writeText(content);
                feedback.textContent = "Диагностика скопирована";
                return;
              } catch {
                reportField.focus({ preventScroll: true });
                reportField.select();
                reportField.setSelectionRange(0, content.length);
                try {
                  if (document.execCommand("copy")) {
                    feedback.textContent = "Диагностика скопирована";
                    return;
                  }
                } catch {
                  // Leave the selected text available for manual copying.
                }
                feedback.textContent = "Браузер заблокировал копирование. Текст выделен, выбери «Копировать» в меню выделения.";
              }
            });
            diagnostics.replaceChildren(reportField, copy, feedback);
          }
          const byName = /^@[A-Za-z0-9_]{1,32}$/.test(address);
          if (!byName && !/^-?[1-9]\d*$/.test(address)) {
            status.textContent =
              "Укажите числовой ID чата или @имя публичного канала.";
            return;
          }
          const s = session || { token: token.value.trim() || stored() };
          token.value = "";
          if (!/^\d+:[\w-]+$/.test(s.token)) {
            status.textContent = "Проверьте формат токена.";
            return;
          }
          try {
            s.bot = await telegram(s, "getMe");
          } catch (error) {
            status.textContent = "Не удалось проверить бота. Проверьте токен и сеть.";
            report("getMe · проверка бота", error);
            return;
          }
          let group;
          try {
            group = await telegram(s, "getChat", { chat_id: address });
          } catch (error) {
            report("getChat · открытие чата", error);
            status.textContent =
              address.startsWith("-") || byName
                ? "Не удалось открыть чат. Проверьте ID и доступ бота. В канале дайте боту право публиковать сообщения."
                : "Откройте диалог с ботом, нажмите Start и проверьте свой числовой ID.";
            return;
          }
          const id = String(group.id),
            kind = classify(group);
          if (
            !kind ||
            !Number.isSafeInteger(group.id) ||
            (!byName && id !== address) ||
            (byName && kind !== "channel")
          ) {
            status.textContent =
              "Не удалось подтвердить тип или ID чата. Для группы используйте числовой ID.";
            return;
          }
          if (id !== selected && savedProfiles()[id]) {
            status.textContent = "Этот чат уже есть в списке.";
            return;
          }
          if (kind === "channel") {
            let member;
            try {
              member = await telegram(s, "getChatMember", {
                chat_id: id,
                user_id: s.bot.id,
              });
            } catch (error) {
              status.textContent = "Не удалось проверить права бота в канале.";
              report("getChatMember · проверка прав", error);
              return;
            }
            if (
              member.status !== "creator" &&
              !(member.status === "administrator" && member.can_post_messages)
            ) {
              status.textContent =
                "Дайте боту права администратора канала с разрешением на публикацию сообщений.";
              report("getChatMember · проверка прав", null, "У бота нет права публиковать сообщения");
              return;
            }
          }
          session = s;
          const destination = group.title || group.first_name || id;
          const name =
            title.value.trim() === address
              ? destination
              : title.value.trim() || destination;
          const profiles = { ...savedProfiles() },
            chatTypes = { ...prefs().chatTypes };
          if (id !== selected) {
            delete profiles[selected];
            delete chatTypes[selected];
          }
          save({
            ...(rememberToken
              ? { botToken: s.token, autoConnect: reconnect }
              : {}),
            ...(pending(selected) || selected !== id
              ? selectDestination(id)
              : { chat: id }),
            profileBots: verifiedProfiles(id),
            profiles: { ...profiles, [id]: name },
            chatTypes: { ...chatTypes, [id]: kind },
          });
          draw(id, false, "✓ Подключено · " + destination);
        }),
      );
      connect.classList.add("tm-connect-button");
      panel.append(connect, status, diagnostics);
      if (session)
        ownerControls(
          account,
          (fn) =>
            run(async () => {
              status.textContent = "";
              await fn();
            }),
          () => draw(selected),
        );
      if (pending(selected)) {
        panel.append(
          el(
            "p",
            "tm-muted",
            "Чат ещё не проверен. Для отправки нажмите «Подключить / проверить».",
          ),
        );
        return;
      }
      const forum = isForum(selected);
      panel.append(el("div", "tm-destination", kinds[kindOf(selected)]));
      if (forum) {
        const keys = session
          ? [sessionKey(selected)]
          : Object.keys(prefs().groups || {}).filter((k) =>
              k.endsWith("@" + selected),
            );
        for (const key of keys)
          panel.append(
            topicManager(
              key,
              () => {
                if (!session) return;
                const previous = list.value;
                topicsFor(list, selected);
                if (topicsOf(key).some((t) => t.id === previous))
                  list.value = previous;
              },
              keys.length > 1,
            ),
          );
      }
      if (!session || !owner()) return;
      if (!allowed(selected)) {
        panel.append(
          el(
            "p",
            "tm-status",
            "Личные сообщения разрешены только владельцу. Выбери профиль с ID " +
              owner() +
              ".",
          ),
        );
        return;
      }
      if (forum) {
        topicsFor(list, selected);
        panel.append(action("＋ Добавить тему по ссылке", () => setup(selected)));
        const command = el("code", "tm-command", "/register@" + session.bot.username + " Название");
        const feedback = el("span", "tm-muted");
        feedback.setAttribute("role", "status");
        const copy = action("Скопировать", async () => {
          feedback.textContent = "";
          try {
            await navigator.clipboard.writeText(command.textContent);
          } catch {
            if (!command.isConnected) return;
            try {
              const selection = window.getSelection();
              selection.selectAllChildren(command);
              if (!document.execCommand("copy")) throw new Error();
              selection.removeAllRanges();
            } catch {
              feedback.textContent = "Не удалось скопировать. Удерживайте команду и выберите «Копировать».";
              return;
            }
          }
          feedback.textContent = "✓ Команда скопирована";
        });
        copy.classList.add("tm-copy-topic");
        panel.append(
          el("p", "tm-muted", "Или в нужной теме в группе в TG отправьте команду"),
          command, copy, feedback,
          el("p", "tm-muted", "Перед отправкой замените «Название» на имя темы для списка расширения. Название в Telegram не изменится."),
          el("p", "tm-muted", "После отправки команды нажмите «Получить темы в TG»."),
          action(
            "Получить темы в TG",
            run(async () => {
              const active = session,
                expected = owner();
              const updates = await telegram(session, "getUpdates", {
                timeout: 0,
              });
              if (!expected || session !== active || owner() !== expected)
                return;
              const total = importTopics(
                sessionKey(selected),
                selected,
                session.bot.username,
                updates,
              );
              draw(selected, false, "Тем в профиле · " + total);
            }),
          ),
          field("Проверка темы в TG", list),
        );
      }
      panel.append(
        action(
          "Отправить тест в Telegram",
          run(async () => {
            if (forum && !list.value) {
              status.textContent = "Сначала выберите тему";
              return;
            }
            if (kindOf(selected) === "channel" && !(await confirmPublication(selected, "Тестовая запись будет опубликована"))) return;
            await sendTo(selected, list.value, connectionTest());
            status.textContent = "Тест отправлен";
          }),
        ),
      );
    }
    syncSettings = () => draw();
    if (prefs().autoConnect && /^\d+:[\w-]+$/.test(stored())) {
      restoring = true;
      const candidate = { token: stored() };
      telegram(candidate, "getMe")
        .then((bot) => {
          if (!restoring || candidate.token !== stored()) return;
          session = { ...candidate, bot };
        })
        .catch(() => {})
        .finally(() => {
          if (!restoring) return;
          restoring = false;
          draw(
            prefs().chat,
            false,
            session
              ? ""
              : "Автоподключение не удалось. Проверьте сеть или замените токен.",
          );
        });
    }
    draw();
  }
  // Take only text and supported emphasis from the visible message. Never reuse chat HTML.
  function extract(root, range) {
    const parts = [];
    let gap = 0;
    function add(value, flags) {
      if (!value) return;
      if (gap && parts.length) parts.push({ value: "\n".repeat(gap) });
      gap = 0;
      parts.push({ value, ...flags });
    }
    function walk(n, flags = {}) {
      if (range && !range.intersectsNode(n)) return;
      if (n.nodeType === 3) {
        const start = range?.startContainer === n ? range.startOffset : 0;
        const end = range?.endContainer === n ? range.endOffset : n.length;
        const v = n.data.slice(start, end);
        if (
          !v.trim() &&
          v.includes("\n") &&
          !n.parentElement.closest("pre,.tm-editor")
        )
          return;
        add(v, flags);
        return;
      }
      if (
        n.nodeType !== 1 ||
        n.matches("script,style,button,[hidden],.mes_buttons")
      )
        return;
      if (n.tagName === "BR") {
        add("\n", {});
        return;
      }
      const block =
        n.matches("p,div,li,blockquote,pre") && n !== root
          ? n.matches("p")
            ? 2
            : 1
          : 0;
      gap = Math.max(gap, block);
      const next = {
        bold: flags.bold || n.matches("b,strong"),
        italic: flags.italic || n.matches("i,em"),
      };
      for (const c of n.childNodes) walk(c, next);
      gap = Math.max(gap, block);
    }
    walk(root);
    // Block elements and contenteditable often contribute empty lines at the
    // edges of a selection. Telegram blockquote entities must start and end
    // on actual quote text, including when the quote is a photo caption.
    const edgeStart = /^[\s\u200b\u2060\ufeff]+/u;
    const edgeEnd = /[\s\u200b\u2060\ufeff]+$/u;
    while (parts.length && !parts[0].value.replace(edgeStart, "")) parts.shift();
    while (parts.length && !parts.at(-1).value.replace(edgeEnd, "")) parts.pop();
    if (parts.length) {
      parts[0].value = parts[0].value.replace(edgeStart, "");
      parts.at(-1).value = parts.at(-1).value.replace(edgeEnd, "");
    }
    return parts;
  }
  function render(parts) {
    const box = el("div", "tm-editor text_pole");
    box.contentEditable = "true";
    box.setAttribute("role", "textbox");
    box.setAttribute("aria-label", "Отрывок");
    box.setAttribute("aria-multiline", "true");
    box.onpaste = (e) => {
      e.preventDefault();
      document.execCommand(
        "insertText",
        false,
        e.clipboardData.getData("text/plain"),
      );
    };
    box.ondrop = (e) => e.preventDefault();
    for (const p of parts) {
      let n = document.createTextNode(p.value);
      for (const tag of [p.bold && "strong", p.italic && "em"])
        if (tag) {
          const wrap = el(tag);
          wrap.append(n);
          n = wrap;
        }
      box.append(n);
    }
    return box;
  }
  // Message length is in Unicode code points. Entity offsets stay in UTF-16.
  const limit = 4096;
  const size = (text) => Array.from(text).length;
  function splitMessage(payload) {
    const { text, entities } = payload;
    if (size(text) <= limit) return [payload];
    const pieces = [];
    const segmenter =
      typeof Intl.Segmenter === "function"
        ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
        : null;
    const noteStart = text.lastIndexOf("\n\n💌 Заметка\n");
    let start = 0;
    while (start < text.length) {
      // A bounded window keeps very long pastes linear.
      const windowText = text.slice(start, start + limit * 2 + 2);
      let chunk = Array.from(windowText).slice(0, limit).join("");
      if (start + chunk.length < text.length) {
        // Keep a short note together when its heading would fall at the end.
        if (
          noteStart > start &&
          noteStart < start + chunk.length &&
          size(text.slice(noteStart)) <= limit
        ) {
          chunk = text.slice(start, noteStart);
        } else {
          const floor = Math.floor(chunk.length * 0.65);
          const breaks = [/\n\n+/g, /\n/g, /[.!?…][»”"]?\s+/gu, /\s+/gu];
          for (const pattern of breaks) {
            let at = 0;
            for (const m of chunk.matchAll(pattern)) at = m.index + m[0].length;
            if (at >= floor) {
              chunk = chunk.slice(0, at);
              break;
            }
          }
        }
        if (segmenter) {
          const boundary = segmenter
            .segment(windowText)
            .containing(chunk.length)?.index;
          if (boundary) chunk = chunk.slice(0, boundary);
        }
      }
      const end = start + chunk.length;
      const left = start + chunk.length - chunk.trimStart().length;
      const right = start + chunk.trimEnd().length;
      if (right > left) {
        const clipped = [];
        for (const e of entities) {
          const a = Math.max(left, e.offset),
            b = Math.min(right, e.offset + e.length);
          if (a < b) clipped.push({ ...e, offset: a - left, length: b - a });
        }
        pieces.push({ text: text.slice(left, right), entities: clipped });
      }
      start = end;
    }
    return pieces;
  }
  // Templates store plain text runs and atomic placeholders, never editor HTML.
  const variables = {
    character: "Бот",
    persona: "Персона",
    date: "Дата",
    time: "Время",
    number: "Номер",
    quote: "Отрывок",
    note: "Заметка",
  };
  const styles = {
    bold: ["Ж", "Жирный"],
    italic: ["К", "Курсив"],
    underline: ["Ч", "Подчёркнутый"],
    strikethrough: ["З", "Зачёркнутый"],
    spoiler: ["◩", "Спойлер"],
    text_link: ["Ссылка", "Ссылка"],
    code: ["<>", "Моноширинный"],
    pre: ["{ }", "Блок кода"],
    blockquote: ["❝", "Цитата"],
    expandable_blockquote: ["❞", "Сворачиваемая цитата"],
  };
  const blockTypes = ["blockquote", "expandable_blockquote"];
  const codeTypes = ["code", "pre"];
  const run = (v, ...m) => ({ v, m });
  const slot = (k, ...m) => ({ k, m });
  const names = (sep, style = "bold") => [
    slot("character", style),
    run(sep, style),
    slot("persona", style),
  ];
  const gap = run("\n\n"), nl = run("\n");
  const quoted = slot("quote", "blockquote"), plain = slot("quote");
  const memo = slot("note", "italic"), num = slot("number", "italic");
  const stamp = (sep) => [
    slot("date", "italic"), run(sep, "italic"), slot("time", "italic"),
    run(sep + "№", "italic"), num,
  ];
  const presets = [
    { id: "classic", name: "🪻 Классический", runs: [
      ...names(" & "), nl, ...stamp(" • "), gap, quoted, gap,
      run("♡ "), slot("note"),
    ] },
    { id: "moon", name: "🌙 Лунный", runs: [
      run("☽  ", "bold"), ...names("  ⟡  "), run("  ☾", "bold"),
      gap, quoted, nl, ...stamp(" ꙳ "), nl,
      run("⊹ ࣪ ˖ ────────── ⊹ ࣪ ˖"), gap, run("✧₊⁺ ", "bold"), memo,
    ] },
    { id: "book", name: "📖 Страница романа", runs: [
      run("Глава ", "bold"), slot("number", "bold"), run(".", "bold"),
      nl, ...names(" и ", "italic"), gap, plain, gap,
      run("└ "), slot("date", "italic"), gap,
      run("✎﹏ На полях книги…", "bold"), nl, slot("note", "blockquote"),
    ] },
    { id: "romance", name: "🌸 Нежность", runs: [
      run("୨୧ ──────── ୨୧"), nl, ...names("  ♡  "), gap, quoted,
      gap, run("୨୧ ──────── ୨୧"), nl,
      slot("date", "italic"), run(" • ", "italic"), slot("time", "italic"),
      gap, run("₊˚⊹ "), memo,
    ] },
  ];
  const customTemplates = () => prefs().templates || [];
  const allTemplates = () => [...presets, ...customTemplates()];
  const findTemplate = (id) =>
    allTemplates().find((t) => t.id === id) || presets[0];
  function templatePicker(id) {
    const select = el("select", "text_pole tm-template");
    for (const t of allTemplates()) select.add(new Option(t.name, t.id));
    select.value = findTemplate(id).id;
    return select;
  }
  function safeLink(url) {
    try {
      const u = new URL(url);
      return ["https:", "http:"].includes(u.protocol) ? u.href : "";
    } catch {
      return "";
    }
  }
  function compileTemplate(t, parts, opts, author, persona, date, id, note) {
    const [day, time] = date.split(" • ");
    const values = {
      character: opts.character && author,
      persona: opts.persona && persona,
      date: opts.date && day,
      time: opts.date && time,
      number: opts.number && id !== "" && String(id),
      note,
      quote: true,
    };
    const lines = [[]];
    for (const r of t.runs) {
      if (r.k) {
        lines.at(-1).push(r);
        continue;
      }
      r.v.split("\n").forEach((v, i) => {
        if (i) lines.push([]);
        if (v) lines.at(-1).push({ ...r, v });
      });
    }
    const chunks = [];
    function append(v, r) {
      if (!v) return;
      const prev = chunks.at(-1);
      if (prev && prev.url === r.url && prev.m.join() === r.m.join())
        prev.v += v;
      else chunks.push({ v, m: r.m, url: r.url });
    }
    let blank = false;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i],
        keys = line.filter((r) => r.k);
      if (!line.length) {
        blank = true;
        continue;
      }
      if (!keys.length && line[0]?.v === "⊹ ࣪ ˖ ────────── ⊹ ࣪ ˖" &&
          !values.note && !values.date && !values.number) continue;
      if (!keys.length && line[0]?.v === "──────────────" &&
          (chunks.length === 0 || (i > lines.findIndex(l => l.some(r => r.k === "quote")) && !note))) continue;
      if (keys.length && !keys.some((r) => values[r.k])) continue;
      if (
        !keys.length &&
        lines[i + 1]?.some((r) => r.k) &&
        !lines[i + 1].some((r) => values[r.k])
      )
        continue;
      if (chunks.length) {
        const previous = chunks.at(-1),
          first = line[0];
        const common = previous.m.filter(
          (mark) =>
            first.m.includes(mark) && ["pre", ...blockTypes].includes(mark),
        );
        append(blank ? "\n\n" : "\n", run("", ...common));
      }
      blank = false;
      let seen = false;
      for (let j = 0; j < line.length; j++) {
        const r = line[j];
        if (!r.k) {
          let value = r.v;
          if (/^\s*[&×•·|,/:–—⟡꙳♡и-]\s*[#№]?\s*$/u.test(value) &&
              !(value.trim() === "♡" && line[j + 1]?.k === "note")) {
            const next = line.slice(j + 1).find((x) => x.k);
            if (next && !values[next.k]) continue;
            if (next && !seen) value = value.match(/[#№]/)?.[0] || "";
          }
          if (
            /^[#№]$/.test(value) &&
            line[j + 1]?.k === "number" &&
            !values.number
          )
            continue;
          append(value, r);
          continue;
        }
        if (!values[r.k]) continue;
        seen = true;
        if (r.k !== "quote") {
          append(values[r.k], r);
          continue;
        }
        for (const p of parts) {
          const m = new Set(r.m);
          if (opts.format && !r.m.some((x) => codeTypes.includes(x))) {
            if (p.bold) m.add("bold");
            if (p.italic) m.add("italic");
          }
          append(p.value, { ...r, m: [...m] });
        }
      }
    }
    let text = "",
      block = null;
    const entities = [];
    for (const r of chunks) {
      const offset = text.length,
        length = r.v.length;
      text += r.v;
      const type = r.m.find((x) => blockTypes.includes(x));
      if (type) {
        if (block?.type === type) block.length += length;
        else {
          block = { type, offset, length };
          entities.push(block);
        }
      } else block = null;
      for (const mark of r.m) {
        if (!Object.hasOwn(styles, mark) || blockTypes.includes(mark)) continue;
        const e = { type: mark, offset, length };
        if (mark === "text_link") {
          e.url = safeLink(r.url);
          if (!e.url) continue;
        }
        entities.push(e);
      }
    }
    return { text, entities };
  }
  function decorate(n, marks) {
    for (const key of marks)
      if (Object.hasOwn(styles, key)) n.classList.add("tm-f-" + key);
    return n;
  }
  function previewMessage({ text, entities }) {
    const bubble = el("div", "tm-bubble");
    const events = new Map([
      [0, []],
      [text.length, []],
    ]);
    for (const e of entities) {
      for (const [pos, on] of [
        [e.offset, true],
        [e.offset + e.length, false],
      ]) {
        if (!events.has(pos)) events.set(pos, []);
        events.get(pos).push([e, on]);
      }
    }
    const active = new Set();
    let last = 0,
      block,
      previous;
    for (const pos of [...events.keys()].sort((a, b) => a - b)) {
      if (pos > last) {
        const list = [...active],
          q = list.find((e) => blockTypes.includes(e.type));
        if (q && previous !== q) {
          block = el("span", "tm-quoted");
          bubble.append(block);
          if (q.type === "expandable_blockquote") {
            block.classList.add("tm-folded");
            const toggle = action("Развернуть цитату", () => {
              toggle.textContent = blockNode.classList.toggle("tm-folded")
                ? "Развернуть цитату"
                : "Свернуть цитату";
            });
            const blockNode = block;
            bubble.append(toggle);
          }
        }
        // The block already ends the line. Keep the payload and entity offsets intact.
        const skipBreak = previous?.type === "blockquote" && !q && text.startsWith("\n\n", last);
        previous = q;
        const marks = list
          .map((e) => e.type)
          .filter((k) => !blockTypes.includes(k));
        const n = decorate(el("span", "", text.slice(skipBreak ? last + 1 : last, pos)), marks);
        if (marks.includes("spoiler")) {
          n.tabIndex = 0;
          n.setAttribute("role", "button");
          n.title = "Показать или скрыть спойлер";
          n.onclick = () => n.classList.toggle("tm-revealed");
          n.onkeydown = (e) => {
            if (["Enter", " "].includes(e.key)) {
              e.preventDefault();
              n.click();
            }
          };
        }
        if (marks.includes("text_link"))
          n.title = list.find((e) => e.type === "text_link").url;
        (q ? block : bubble).append(n);
      }
      for (const [e, on] of events.get(pos))
        on ? active.add(e) : active.delete(e);
      last = pos;
    }
    return bubble;
  }
  function templateSettings() {
    const box = el("details", "tm-templates tm-options"),
      summary = el("summary", "", "Конструктор шаблонов"),
      body = el("div");
    box.append(summary, body);
    function showSample(sample, template) {
      const payload = compileTemplate(
        template,
        [{ value: "Он осторожно переплёл их пальцы." }],
        {
          character: true,
          persona: true,
          date: true,
          number: true,
          format: true,
        },
        "Theo",
        "Liana",
        "15 декабря 2026 г. • 21:54",
        "179",
        "Хочу запомнить эту сцену.",
      );
      sample.replaceChildren(...splitMessage(payload).map(previewMessage));
    }
    function list() {
      const picker = templatePicker(prefs().defaultTemplate);
      picker.onchange = () => save({ defaultTemplate: picker.value });
      body.replaceChildren(
        field("Шаблон по умолчанию", picker),
        action("＋ Создать шаблон", () =>
          edit({ name: "", runs: [slot("quote")] }),
        ),
      );
      for (const [label, items] of [
        ["Предустановленные", presets],
        ["Мои шаблоны", customTemplates()],
      ]) {
        if (!items.length) continue;
        body.append(el("h4", "", label));
        for (const t of items) {
          const row = el("div", "tm-trow");
          const example = el("div", "tm-sample tm-example");
          example.hidden = true;
          const view = action("Предпросмотр", () => {
            const opening = example.hidden;
            for (const item of body.querySelectorAll(".tm-example"))
              item.hidden = true;
            for (const button of body.querySelectorAll(".tm-view")) {
              button.textContent = "Предпросмотр";
              button.setAttribute("aria-expanded", "false");
            }
            if (opening) {
              showSample(example, t);
              example.hidden = false;
              view.textContent = "Скрыть";
              view.setAttribute("aria-expanded", "true");
            }
          });
          view.classList.add("tm-view");
          view.setAttribute("aria-expanded", "false");
          row.append(el("b", "", t.name), view);
          if (!presets.includes(t))
            row.append(
              action("Изменить", () => edit(t)),
              action("Удалить", () => {
                if (!confirm("Удалить шаблон «" + t.name + "»?")) return;
                save({
                  templates: customTemplates().filter((a) => a.id !== t.id),
                  ...(prefs().defaultTemplate === t.id
                    ? { defaultTemplate: "classic" }
                    : {}),
                });
                list();
              }),
            );
          body.append(row, example);
        }
      }
      const reset = action("Сбросить все шаблоны", () => {
        if (
          !confirm(
            "Удалить все свои шаблоны и вернуть «Классический» по умолчанию? Встроенные шаблоны останутся. Отменить удаление нельзя.",
          )
        )
          return;
        save({ templates: [], defaultTemplate: "classic" });
        list();
      });
      reset.classList.add("tm-reset-templates");
      body.append(reset);
    }
    function edit(t) {
      const name = input(t.name),
        editor = el("div", "text_pole tm-design"),
        bar = el("div", "tm-tbar"),
        tokens = el("div", "tm-tbar"),
        notice = el("div", "tm-status"),
        sample = el("div", "tm-sample");
      name.maxLength = 80;
      editor.contentEditable = "true";
      editor.setAttribute("role", "textbox");
      editor.setAttribute("aria-label", "Текст шаблона");
      editor.setAttribute("aria-multiline", "true");
      notice.setAttribute("role", "status");
      let range = null,
        history = [],
        index = -1;
      function read(root = editor, context) {
        const result = [];
        function walk(node, marks = [], url) {
          if (node.nodeType === 3) {
            if (node.data) result.push({ v: node.data, m: marks, url });
            return;
          }
          if (node.tagName === "BR") {
            result.push(run("\n"));
            return;
          }
          if (node.dataset?.slot) {
            result.push({
              k: node.dataset.slot,
              m: node.dataset.m.split(" ").filter(Boolean),
              url: node.dataset.url,
            });
            return;
          }
          if (node.dataset?.m !== undefined) {
            marks = node.dataset.m.split(" ").filter(Boolean);
            url = node.dataset.url;
          }
          if (
            node !== root &&
            ["DIV", "P"].includes(node.tagName) &&
            node.previousSibling
          )
            result.push(run("\n"));
          for (const child of node.childNodes) walk(child, marks, url);
        }
        const owner = context?.nodeType === 3 ? context.parentElement : context;
        const attrs = owner?.closest?.("[data-m]")?.dataset;
        walk(root, attrs?.m.split(" ").filter(Boolean), attrs?.url);
        return result;
      }
      function preview() {
        showSample(sample, { runs: read() });
      }
      function remember() {
        const selection = getSelection();
        if (
          selection.rangeCount &&
          editor.contains(selection.anchorNode) &&
          editor.contains(selection.focusNode)
        )
          range = selection.getRangeAt(0).cloneRange();
      }
      function record() {
        notice.textContent = "";
        history.splice(index + 1);
        history.push(read());
        if (history.length > 80) history.shift();
        index = history.length - 1;
        preview();
      }
      function draw(runs, start = runs.length, end = start, focus = true) {
        const nodes = runs.map((r) => {
          const n = decorate(
            el("span", r.k ? "tm-chip" : "", r.k ? variables[r.k] : r.v),
            r.m,
          );
          n.dataset.m = r.m.join(" ");
          if (r.url) n.dataset.url = r.url;
          if (r.k) {
            n.contentEditable = "false";
            n.dataset.slot = r.k;
            n.onclick = () => {
              const sel = getSelection();
              range = document.createRange();
              range.selectNode(n);
              sel.removeAllRanges();
              sel.addRange(range);
            };
          }
          return n;
        });
        editor.replaceChildren(...nodes);
        range = document.createRange();
        range.setStart(editor, start);
        range.setEnd(editor, end);
        if (focus) {
          editor.focus({ preventScroll: true });
          const sel = getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
        }
        preview();
      }
      function replace(transform, select = false) {
        remember();
        const before = document.createRange(),
          after = document.createRange();
        before.selectNodeContents(editor);
        after.selectNodeContents(editor);
        before.setEnd(range.startContainer, range.startOffset);
        after.setStart(range.endContainer, range.endOffset);
        const left = read(before.cloneContents()),
          right = read(after.cloneContents()),
          mid = transform(
            read(range.cloneContents(), range.commonAncestorContainer),
          );
        if (!mid) return;
        draw(
          [...left, ...mid, ...right],
          left.length + (select ? 0 : mid.length),
          left.length + mid.length,
        );
        record();
      }
      function format(key) {
        replace((selected) => {
          if (!selected.length) {
            notice.textContent = "Выдели текст или нажми на переменную.";
            return;
          }
          const off = selected.every((r) => r.m.includes(key));
          let url;
          if (key === "text_link" && !off) {
            const value = prompt("Адрес ссылки", "https://");
            if (!value) return;
            url = safeLink(value);
            if (!url) {
              notice.textContent = "Укажи ссылку с https:// или http://";
              return;
            }
          }
          return selected.map((r) => {
            let m = r.m.filter((k) => k !== key);
            if (key === "clear") m = [];
            else if (!off) {
              if (codeTypes.includes(key)) m = [];
              else
                m = m.filter(
                  (k) =>
                    !codeTypes.includes(k) &&
                    !(
                      blockTypes.includes(key) &&
                      (blockTypes.includes(k) || k === "text_link")
                    ) &&
                    !(key === "text_link" && blockTypes.includes(k)),
                );
              m.push(key);
            }
            return {
              ...r,
              m,
              url: m.includes("text_link") ? url || r.url : undefined,
            };
          });
        }, true);
      }
      function tool(parent, text, label, fn) {
        const b = action(text, fn);
        b.title = label;
        b.setAttribute("aria-label", label);
        b.onpointerdown = (e) => {
          remember();
          e.preventDefault();
        };
        b.onmousedown = (e) => e.preventDefault();
        parent.append(b);
        return b;
      }
      for (const [key, [glyph, label]] of Object.entries(styles)) {
        const b = tool(bar, glyph, label, () => format(key));
        if (["bold", "italic", "underline", "strikethrough"].includes(key))
          decorate(b, [key]);
      }
      function undo(d) {
        if (history[index + d]) draw(history[(index += d)]);
      }
      tool(bar, "T×", "Очистить форматирование", () => format("clear"));
      tool(bar, "↶", "Отменить действие", () => undo(-1));
      tool(bar, "↷", "Повторить действие", () => undo(1));
      for (const [k, label] of Object.entries(variables))
        tool(tokens, label, "Вставить · " + label, () =>
          replace(() => [slot(k)]),
        );
      editor.oninput = () => {
        remember();
        record();
      };
      editor.onkeyup =
        editor.onmouseup =
        editor.onblur =
        editor.ontouchend =
          remember;
      editor.onbeforeinput = (e) => {
        if (["insertParagraph", "insertLineBreak"].includes(e.inputType)) {
          e.preventDefault();
          replace(() => [run("\n")]);
        }
        if (["historyUndo", "historyRedo"].includes(e.inputType)) {
          e.preventDefault();
          undo(e.inputType === "historyUndo" ? -1 : 1);
        }
      };
      editor.onkeydown = (e) => {
        if (!e.ctrlKey && !e.metaKey) return;
        const key = e.key.toLowerCase(),
          style = { b: "bold", i: "italic", u: "underline" }[key];
        if (style) {
          e.preventDefault();
          format(style);
        }
        if (key === "z" || key === "y") {
          e.preventDefault();
          undo(key === "y" || e.shiftKey ? 1 : -1);
        }
      };
      editor.onpaste = (e) => {
        e.preventDefault();
        replace(() => [run(e.clipboardData.getData("text/plain"))]);
      };
      editor.ondrop = (e) => e.preventDefault();
      const commit = action("Сохранить шаблон", () => {
        const runs = read(),
          title = name.value.trim();
        if (!title) {
          notice.textContent = "Введи название шаблона.";
          return;
        }
        if (allTemplates().some((a) => a.id !== t.id && a.name === title)) {
          notice.textContent = "Такое название уже есть.";
          return;
        }
        if (!runs.some((r) => r.k === "quote")) {
          notice.textContent = "Добавь переменную «Отрывок».";
          return;
        }
        const item = { id: t.id || "custom-" + Date.now(), name: title, runs };
        save({
          templates: t.id
            ? customTemplates().map((a) => (a.id === t.id ? item : a))
            : [...customTemplates(), item],
        });
        list();
      });
      commit.classList.add("tm-primary");
      body.replaceChildren(
        field("Название шаблона", name),
        el(
          "p",
          "tm-muted",
          "Выдели текст или нажми на плашку и выбери оформление. Код заменяет остальные стили.",
        ),
        bar,
        editor,
        tokens,
        notice,
        el("b", "", "Предпросмотр"),
        sample,
        action("Отмена", list),
        commit,
      );
      if (!t.id) {
        const source = templatePicker("classic");
        source.prepend(new Option("С нуля", ""));
        source.value = "";
        source.onchange = () => {
          const next = source.value ? findTemplate(source.value) : null;
          const runs = next ? next.runs : [slot("quote")];
          draw(runs, runs.length, runs.length, false);
          record();
          if (next && !name.value.trim())
            name.value = next.name.slice(0, 70) + " · копия";
        };
        body.prepend(field("Взять за основу", source));
      } else {
        const duplicate = action("Создать копию", () =>
          edit({ name: name.value.slice(0, 70) + " · копия", runs: read() }),
        );
        body.append(duplicate);
      }
      draw(t.runs, t.runs.length, t.runs.length, false);
      record();
      name.focus();
    }
    list();
    return box;
  }
  const dialog = el("dialog", "tm-dialog");
  let saved = null;
  const button = el("div", "tm-selection-tools");
  const flower = action("🪻", (event) => {
    if (event.detail === 0 && !hold) launch(false);
  });
  function launch(fast) {
    if (!saved || dialog.open || button.hidden) return;
    if (saved.story !== storyKey(ctx())) {
      hideFlower();
      saved = null;
      return;
    }
    openMoment(saved, fast);
  }
  flower.className = "tm-save";
  flower.dataset.theme = themeName();
  flower.textContent = "";
  flower.title = "Открыть цитату · Удерживай 1 с для быстрой отправки";
  flower.setAttribute("aria-label", flower.title);
  button.append(flower);
  let hold = null;
  function clearHold() {
    if (!hold) return;
    clearTimeout(hold.timer);
    hold = null;
    flower.classList.remove("tm-holding", "tm-armed");
  }
  flower.oncontextmenu = (e) => e.preventDefault();
  // Opening on pointerup can redirect the synthetic tap to the dialog underneath.
  flower.addEventListener("touchend", (event) => {
    if (event.cancelable) event.preventDefault();
  }, { passive: false });
  flower.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0 || !saved) return;
    e.preventDefault();
    flower.setPointerCapture(e.pointerId);
    flower.classList.add("tm-holding");
    hold = {
      id: e.pointerId, start: performance.now(), selection: saved,
      timer: setTimeout(() => flower.classList.add("tm-armed"), 1000),
    };
  };
  function inside(e) {
    const rect = flower.getBoundingClientRect();
    return e.clientX >= rect.left && e.clientX <= rect.right &&
      e.clientY >= rect.top && e.clientY <= rect.bottom;
  }
  flower.onpointermove = (e) => {
    if (hold?.id === e.pointerId && !inside(e)) clearHold();
  };
  flower.onpointercancel = flower.onlostpointercapture = clearHold;
  window.addEventListener("blur", clearHold);
  flower.onpointerup = (e) => {
    if (hold?.id !== e.pointerId) return;
    const valid = inside(e) && saved === hold.selection;
    const elapsed = performance.now() - hold.start;
    clearHold();
    if (valid && (elapsed < 450 || elapsed >= 1000)) launch(elapsed >= 1000);
  };
  hideFlower();
  document.body.append(button, dialog);
  button.onpointerdown = (e) => e.preventDefault();
  dialog.onclose = () => {
    if (dialog.open) return;
    restoreSettings();
    dialog.oninput = null;
    dialog.oncancel = null;
    saved = null;
    window.getSelection()?.removeAllRanges();
    dialog.replaceChildren();
  };
  // Image toolbar appears where SillyTavern shows image actions.
  const imageAction = action("🪻", () => {
    const img = hoveredImage;
    if (!img || !img.isConnected || dialog.open) return;
    const a = img.closest("#chat .mes_text");
    const m = a?.closest(".mes");
    if (!a || !m) return;
    const r = document.createRange();
    r.selectNode(img);
    imageAction.hidden = true;
    openMoment({a, m, r, initialImage: img.currentSrc || img.src});
  });
  imageAction.className = "tm-image-action";
  imageAction.dataset.theme = themeName();
  imageAction.textContent = "";
  imageAction.title = "Отправить картинку в TG";
  imageAction.setAttribute("aria-label", imageAction.title);
  imageAction.hidden = true;
  document.body.append(imageAction);
  let hoveredImage = null;
  function placeImageAction(img) {
    const rect = img.getBoundingClientRect();
    const chat = document.querySelector("#chat")?.getBoundingClientRect();
    if (!img.isConnected || rect.bottom < 0 || rect.top >= innerHeight ||
        (chat && (rect.top < chat.top || rect.top + 48 > chat.bottom)) ||
        rect.right < 50 || rect.left >= innerWidth) {
      imageAction.hidden = true;
      return;
    }
    const host = img.closest("#chat .mes_text");
    if (!host) return;
    if (imageAction.parentElement !== host) {
      imageAction.parentElement?.classList.remove("tm-image-action-host");
      host.classList.add("tm-image-action-host");
      host.append(imageAction);
    }
    const hostRect = host.getBoundingClientRect();
    imageAction.classList.add("tm-image-anchored");
    imageAction.style.top = rect.top - hostRect.top + host.scrollTop + 8 + "px";
    imageAction.style.left = Math.min(innerWidth - 54, rect.right - 50) -
      hostRect.left + host.scrollLeft + "px";
  }
  document.addEventListener("pointerover", e => {
    if (prefs().showImageButton === false || dialog.open) return;
    const img = e.target.closest?.("#chat .mes_text img");
    if (!img) return;
    hoveredImage = img;
    imageAction.hidden = false;
    placeImageAction(img);
  });
  document.addEventListener("pointermove", e => {
    if (prefs().showImageButton === false || !hoveredImage || dialog.open) return;
    const rect = hoveredImage.getBoundingClientRect();
    const inside = e.clientX >= rect.left && e.clientX <= rect.right &&
      e.clientY >= rect.top && e.clientY <= rect.bottom;
    if (inside || e.target === imageAction) {
      imageAction.hidden = false;
      placeImageAction(hoveredImage);
    } else imageAction.hidden = true;
  });
  document.addEventListener("scroll", () => {
    if (!imageAction.hidden && hoveredImage) placeImageAction(hoveredImage);
  }, true);
  function hideFlower() {
    clearHold();
    button.hidden = true;
    if (button.hidePopover && button.matches(":popover-open")) button.hidePopover();
  }
  function capture() {
    if (dialog.open || hold) return;
    const selection = getSelection();
    const r = selection?.rangeCount && !selection.isCollapsed
      ? selection.getRangeAt(0) : null;
    const owner = (node) =>
      (node.nodeType === 1 ? node : node.parentElement)?.closest("#chat .mes_text");
    const a = r && owner(r.startContainer);
    const m = a?.closest(".mes");
    if (!m || owner(r.endContainer) !== a || !r.toString().trim()) {
      saved = null;
      hideFlower();
      return;
    }
    saved = { story: storyKey(ctx()), a, m, r: r.cloneRange() };
    positionButton();
  }
  function positionButton() {
    if (!saved || dialog.open || hold) return;
    if (!saved.a.isConnected || saved.story !== storyKey(ctx())) {
      saved = null;
      hideFlower();
      return;
    }
    const viewport = window.visualViewport;
    const left = viewport?.offsetLeft || 0;
    const top = viewport?.offsetTop || 0;
    const right = left + (viewport?.width || innerWidth);
    const bottom = top + (viewport?.height || innerHeight);
    const chat = document.querySelector("#chat")?.getBoundingClientRect();
    const composer = document.querySelector("#send_form")?.getBoundingClientRect();
    const edge = chat?.width > 60 ? Math.min(chat.right, right) : right;
    let anchor = bottom - 50;
    for (const rect of [composer, chat]) {
      const y = rect === chat ? rect?.bottom : rect?.top;
      if (rect?.height && y > top + 90 && y <= bottom)
        anchor = Math.min(anchor, y);
    }
    button.style.left = Math.max(left + 8, edge - 56) + "px";
    button.style.top = Math.max(top + 8, anchor - 56) + "px";
    if (!button.isConnected) document.body.append(button);
    button.hidden = false;
    // Manual popovers stay above transformed and clipped mobile chat panels.
    if (button.showPopover && !button.matches(":popover-open")) {
      button.setAttribute("popover", "manual");
      try { button.showPopover(); }
      catch { button.removeAttribute("popover"); }
    }
  }
  function waitForSend(status, destination, story) {
    return new Promise((resolve) => {
      const current = session;
      const label = el("strong", "", "Отправка через 3 с");
      const cancel = action("Отменить", () => finish(false));
      cancel.classList.add("tm-abort");
      status.replaceChildren(label, el("div", "", destination), cancel);
      // Count only time with a visible, tappable cancellation control.
      let remaining = 3000, previous = 0;
      const started = performance.now();
      function reachable(node) {
        const r = node.getBoundingClientRect(), v = window.visualViewport;
        const x = v?.offsetLeft || 0, y = v?.offsetTop || 0;
        if (!r.width || !r.height || r.left < x || r.top < y ||
            r.right > x + (v?.width || innerWidth) || r.bottom > y + (v?.height || innerHeight)) return false;
        if (node.checkVisibility && !node.checkVisibility({opacityProperty:true, visibilityProperty:true})) return false;
        return node.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      }
      const abort = () => finish(false);
      function finish(ok) {
        clearInterval(timer);
        dialog.removeEventListener("cancel", abort);
        dialog.removeEventListener("close", abort);
        document.removeEventListener("visibilitychange", abort);
        resolve(ok);
      }
      const timer = setInterval(() => {
        if (!dialog.open || document.hidden || session !== current ||
            storyKey(ctx()) !== story) return finish(false);
        const now = performance.now();
        if (!reachable(cancel) || !reachable(label) || !reachable(label.nextElementSibling)) {
          if (previous || now - started > 600) return finish("editor");
          return;
        }
        if (previous) remaining -= Math.min(now - previous, 150);
        previous = now;
        const left = Math.ceil(remaining / 1000);
        if (left <= 0) return finish(true);
        label.textContent = "Отправка через " + left + " с";
      }, 100);
      dialog.addEventListener("cancel", abort);
      dialog.addEventListener("close", abort);
      document.addEventListener("visibilitychange", abort);
      cancel.addEventListener("pointerdown", abort, {once:true});
      cancel.focus({ preventScroll: true });
    });
  }
  document.addEventListener("selectionchange", capture, true);
  // Mobile selection handles can settle after the final touch event.
  document.addEventListener("touchend", () => requestAnimationFrame(capture),
    { capture: true, passive: true });
  window.visualViewport?.addEventListener("resize", positionButton);
  window.visualViewport?.addEventListener("scroll", positionButton);
  window.addEventListener("resize", capture);
  // SillyTavern stores chat files in separate directories. Names of participants
  // and the selected persona are deliberately excluded from the identity.
  function storyKey(context) {
    const id = context.chatId || context.getCurrentChatId?.();
    if (id == null || id === "") return "";
    const group = context.groupId;
    const directory =
      group != null && group !== ""
        ? ["group", String(group)]
        : ["chat", context.characters?.[context.characterId]?.avatar || ""];
    return JSON.stringify([...directory, String(id)]);
  }
  function storyPatch(key, changes) {
    const stories = prefs().stories || {};
    return { stories: { ...stories, [key]: { ...stories[key], ...changes } } };
  }
  const motifs = {
    poppy: "M12 9C-2 -4 -3 15 6 16Q12 24 18 16C27 15 26 -4 12 9Z",
    lilac: "M16 2A10 10 0 1 0 22 17A10 10 0 0 1 16 2Z",
    sakura: "M12 22C9 19 1 14 1 8A6 6 0 0 1 12 5A6 6 0 0 1 23 8C23 14 15 19 12 22Z",
    lycoris: "M11 4Q5 0 2 5Q-2 11 11 21L9 14L12 11L8 9ZM14 4Q20 0 22 5Q26 11 13 21L12 15L16 10L11 8Z",
    dandelion: "M12 1L15 8L23 9L17 14L19 22L12 18L5 22L7 14L1 9L9 8Z",
    iris: "M11 11Q1 -3 1 6Q1 12 6 13Q1 17 6 21Q10 22 11 15ZM13 11Q23 -3 23 6Q23 12 18 13Q23 17 18 21Q14 22 13 15ZM11 9H13V18H11Z",
    lily: "M12 12Q2 -2 1 8Q1 14 9 14Q2 22 9 23Q12 24 12 16Q12 24 15 23Q22 22 15 14Q23 14 23 8Q22 -2 12 12Z",
    forgetmenot: "M12 4Q8 0 5 4Q2 7 8 11Q1 11 2 17Q4 21 10 16Q9 23 14 22Q19 21 15 15Q22 19 23 13Q23 9 16 11Q22 6 18 3Q15 1 12 4Z",
  };
  // Compact non-cryptographic fingerprint for the last 10 confirmed quotes.
  function quoteFingerprint(story, destination, topic, editor) {
    const text = extract(editor).map((part) => part.value).join("").trim().replace(/\s+/gu, " ");
    const input = JSON.stringify([story, destination, topic, text]);
    let hash = 14695981039346656037n;
    for (let i = 0; i < input.length; i++)
      hash = BigInt.asUintN(64, (hash ^ BigInt(input.charCodeAt(i))) * 1099511628211n);
    return hash.toString(16);
  }
  // Only actual images inside this message, never chat backgrounds or avatars.
  function messageImages(root) {
    const seen = new Set();
    return [...root.querySelectorAll("img")].flatMap(img => {
      try {
        const url = new URL(img.currentSrc || img.getAttribute("src"), location.href);
        if (!["http:", "https:", "blob:", "data:"].includes(url.protocol) || seen.has(url.href)) return [];
        if (url.protocol === "data:" && !url.href.startsWith("data:image/")) return [];
        seen.add(url.href);
        return [url.href];
      } catch { return []; }
    });
  }
  // Rebuild only the orientation field. Never copy the EXIF directory or thumbnail.
  function orientationOnly(data) {
    const prefix = String.fromCharCode(...data.subarray(0, 6)) === "Exif\0\0" ? 6 : 0;
    if (data.length < prefix + 8) return null;
    const view = new DataView(data.buffer, data.byteOffset + prefix, data.length - prefix);
    const le = view.getUint16(0) === 0x4949;
    if (view.getUint16(2, le) !== 42) return null;
    const start = view.getUint32(4, le);
    if (start + 2 > view.byteLength) return null;
    const count = view.getUint16(start, le);
    for (let i = 0, p = start + 2; i < count && p + 12 <= view.byteLength; i++, p += 12) {
      if (view.getUint16(p, le) !== 274 || view.getUint16(p + 2, le) !== 3) continue;
      const n = view.getUint16(p + 8, le);
      if (n >= 2 && n <= 8)
        return Uint8Array.of(73,73,42,0,8,0,0,0,1,0,18,1,3,0,1,0,0,0,n,0,0,0,0,0,0,0);
    }
    return null;
  }

  function pngOrientation(tiff) {
    const chunk = new Uint8Array(12 + tiff.length);
    const view = new DataView(chunk.buffer);
    view.setUint32(0, tiff.length);
    chunk.set([101,88,73,102], 4); // eXIf
    chunk.set(tiff, 8);
    let crc = -1;
    for (const byte of chunk.subarray(4, -4)) {
      crc ^= byte;
      for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    view.setUint32(chunk.length - 4, ~crc);
    return chunk;
  }

  async function cleanPhoto(blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const view = new DataView(bytes.buffer);
    const tag = p => String.fromCharCode(...bytes.subarray(p, p + 4));
    const parts = [];
    let last = 0;
    function replace(start, end, value) {
      if (start > last) parts.push(blob.slice(last, start));
      if (value) parts.push(value);
      last = end;
    }
    function finish(end) {
      if (!last && end === blob.size) return blob;
      if (last < end) parts.push(blob.slice(last, end));
      return new Blob(parts, {type: blob.type});
    }
    if (blob.type === "image/jpeg" && view.getUint16(0) === 0xffd8) {
      // Scan through all scans of progressive JPEGs, skipping escaped FF bytes.
      for (let p = 2; p < bytes.length;) {
        const start = bytes.indexOf(255, p);
        if (start < 0) break;
        p = start + 1;
        while (bytes[p] === 255) p++;
        const marker = bytes[p++];
        if (marker === 217) return finish(p);
        if (marker === 0 || marker === 1 || (marker >= 208 && marker <= 215)) continue;
        const end = p + view.getUint16(p);
        if (end < p + 2 || end > bytes.length) break;
        // Keep colour transforms and profiles, drop comments, thumbnails, IPTC and XMP.
        const keep = (marker === 226 && tag(p + 2) === "ICC_") ||
          (marker === 238 && tag(p + 2) === "Adob" && end === p + 14) ||
          (marker === 224 && tag(p + 2) === "JFIF" && end === p + 16);
        if (!keep && (marker === 254 || (marker >= 224 && marker <= 239))) {
          const tiff = marker === 225 && tag(p + 2) === "Exif" && orientationOnly(bytes.subarray(p + 2, end));
          replace(start, end, tiff && Uint8Array.of(255,225,0,34,69,120,105,102,0,0,...tiff));
        }
        p = end;
      }
    } else if (blob.type === "image/png" && tag(0) === "\x89PNG") {
      for (let p = 8; p + 12 <= bytes.length;) {
        const end = p + 12 + view.getUint32(p);
        if (end > bytes.length) break;
        const kind = tag(p + 4);
        if (kind === "IEND" && end === p + 12) return finish(end);
        if (kind === "eXIf") {
          const tiff = orientationOnly(bytes.subarray(p + 8, end - 4));
          replace(p, end, tiff && pngOrientation(tiff));
        } else if (["tEXt","iTXt","zTXt","tIME"].includes(kind)) replace(p, end);
        p = end;
      }
    } else if (blob.type === "image/webp" && tag(0) === "RIFF" && tag(8) === "WEBP") {
      const limit = view.getUint32(4, true) + 8;
      if (limit > bytes.length || limit < 20) throw Error("image");
      const header = bytes.slice(0, 12);
      replace(0, 12, header);
      let flags, oriented = false;
      for (let p = 12; p < limit;) {
        const kind = tag(p);
        const size = view.getUint32(p + 4, true);
        const end = p + 8 + size + (size % 2);
        if (end > limit) throw Error("image");
        if (kind === "VP8X" && size === 10) {
          flags = Uint8Array.of(bytes[p + 8] & ~12);
          replace(p + 8, p + 9, flags);
        } else if (kind === "EXIF") {
          const tiff = orientationOnly(bytes.subarray(p + 8, p + 8 + size));
          if (tiff) oriented = true;
          replace(p, end, tiff && Uint8Array.of(69,88,73,70,tiff.length,0,0,0,...tiff));
        } else if (kind === "XMP ") replace(p, end);
        p = end;
      }
      if (oriented && flags) flags[0] |= 8;
      if (last < limit) parts.push(blob.slice(last, limit));
      const size = parts.reduce((sum, part) => sum + (part.size ?? part.length), 0);
      new DataView(header.buffer).setUint32(4, size - 8, true);
      return new Blob(parts, {type: blob.type});
    }
    throw Error("image");
  }

  async function imageBlob(url) {
    const response = await fetch(url, { credentials: new URL(url).origin === location.origin ? "same-origin" : "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw Error("image");
    const blob = await response.blob();
    if (!/^image\/(jpeg|png|webp)$/.test(blob.type)) throw Error("image");
    if (blob.size <= 10 * 1024 * 1024) return {blob: await cleanPhoto(blob), compressed: false};
    let bitmap;
    try {
      bitmap = await createImageBitmap(blob);
      const max = 9 * 1024 * 1024;
      const type = blob.type;
      let scale = Math.min(1, 4096 / Math.max(bitmap.width, bitmap.height),
        10000 / (bitmap.width + bitmap.height));
      for (let attempt = 0; attempt < 5; attempt++, scale *= .75) {
        const width = Math.max(1, Math.round(bitmap.width * scale));
        const height = Math.max(1, Math.round(bitmap.height * scale));
        const canvas = typeof OffscreenCanvas === "function"
          ? new OffscreenCanvas(width, height) : document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d");
        if (!context) throw Error("image");
        if (type === "image/jpeg") {
          context.fillStyle = "#fff";
          context.fillRect(0, 0, width, height);
        }
        context.drawImage(bitmap, 0, 0, width, height);
        for (const quality of type === "image/png" ? [1] : [.86, .72, .58]) {
          const smaller = canvas.convertToBlob
            ? await canvas.convertToBlob({type, quality})
            : await new Promise((resolve) => canvas.toBlob(resolve, type, quality));
          if (smaller?.type === type && smaller.size <= max)
            return {blob: smaller, compressed: true};
        }
      }
    } catch { throw Error("image"); }
    finally { bitmap?.close?.(); }
    throw Error("image");
  }
  function setupMessage() {
    return "Отправка недоступна. Открой список расширений → Forget Me Not и " +
          (!session && Object.keys(savedProfiles()).length ? "подключи бота в настройках профиля." :
            "пройди настройку Telegram.");
  }
  async function openMoment({ a, m, r, initialImage }, fast = false) {
    if (!a.isConnected) return;
    if (!Object.keys(savedProfiles()).some(configured)) {
      hideFlower();
      dialog.dataset.theme = themeName();
      dialog.classList.add("tm-decor");
      const notice = el("div", "tm-setup-only");
      const dismiss = action("×", () => dialog.close());
      dismiss.setAttribute("aria-label", "Закрыть");
      dismiss.classList.add("tm-x");
      notice.append(el("div", "", setupMessage()), dismiss);
      dialog.replaceChildren(notice);
      dialog.showModal();
      return;
    }
    const context = ctx();
    const story = storyKey(context);
    let remembered = story ? prefs().stories?.[story] : null;
    const route = () => session && remembered?.routes?.[session.bot.id];
    const id = m.getAttribute("mesid") ?? "";
    const msg = id !== "" ? context.chat[Number(id)] : null;
    const stamp = msg?.send_date
      ? context.timestampToMoment?.(msg.send_date)
      : null;
    const date = stamp?.isValid()
      ? new Intl.DateTimeFormat("ru-RU", {
          day: "numeric",
          month: "long",
          year: "numeric",
        })
          .format(stamp.toDate())
          .replace(/\s+/g, " ") +
        " • " +
        stamp.format("HH:mm")
      : "";
    const name = m.querySelector(".name_text")?.textContent.trim();
    const author = input(
      msg?.is_user
        ? context.name2 || ""
        : name || msg?.name || context.name2 || "",
    );
    const persona = input((msg?.is_user ? name : "") || context.name1 || "");
    const originalNames = [author.value, persona.value];
    for (const [field, key] of [[author, "characterAlias"], [persona, "personaAlias"]]) {
      const original = field.value;
      if (remembered?.[key]) field.value = remembered[key];
      field.oninput = () => {
        if (story) save(storyPatch(story, { [key]: field.value.trim() || null }));
      };
      field.onblur = () => {
        if (!field.value.trim()) field.value = original;
      };
    }
    const opts = {
      ...defaults,
      ...Object.fromEntries(flags.map((k) => [k, prefs()[k] ?? defaults[k]])),
      ...(prefs().recall !== false
        ? story
          ? remembered?.flags
          : prefs().recent
        : {}),
    };
    const template = templatePicker(
      allTemplates().some((t) => t.id === remembered?.template)
        ? remembered.template
        : prefs().defaultTemplate,
    );
    template.onchange = refresh;
    function storyProfiles(current) {
      const picker = profiles(current);
      if (
        story &&
        !savedProfiles()[current] &&
        Object.keys(savedProfiles()).length &&
        (current || picker.length > 1)
      ) {
        picker.prepend(new Option("Выбери профиль", ""));
        picker.value = "";
      }
      return picker;
    }
    const profile = storyProfiles(story ? route()?.chat : quoteProfile());
    if (kindOf(profile.value) === "channel" && prefs().quickChannels !== true) fast = false;
    const selectedImages = [];
    const sentImageKey = story ? story + ":" + id : null;
    const confirmedImages = new Set(sentImageKey ? prefs().sentImages?.[sentImageKey] || [] : []);
    const imageFingerprint = (url) => {
      let hash = 2166136261;
      for (let i = 0; i < url.length; i++) hash = Math.imul(hash ^ url.charCodeAt(i), 16777619);
      return (hash >>> 0).toString(36);
    };
    const imageMode = el("select", "text_pole tm-image-mode");
    imageMode.add(new Option("Картинки с цитатой", "together"));
    imageMode.add(new Option("Картинки и цитата отдельно", "separate"));
    let picturesOnly = false, previousOpen = false;
    const modes = el("div", "tm-modes");
    modes.setAttribute("role", "group");
    modes.setAttribute("aria-label", "Что отправить");
    const quoteButton = action("Цитата", () => switchMode(false));
    const imageButton = action("Картинка", () => switchMode(true));
    modes.append(quoteButton, imageButton);
    function switchMode(next) {
      if (busy || sent || imagesDelivered || delivered || next === picturesOnly) return;
      if (next) previousOpen = pictures.open;
      picturesOnly = next;
      pictures.open = next || previousOpen;
      attempted = false;
      refresh();
      scroll.scrollTop = 0;
    }
    const modeField = field("Способ отправки", imageMode);
    imageMode.onchange = () => refresh();
    const onlyImages = () => picturesOnly;
    const withCaption = () => !fast && !picturesOnly && selectedImages.length > 0 && imageMode.value === "together";
    const ownCaption = el("textarea", "text_pole tm-own-caption");
    ownCaption.rows = 2;
    ownCaption.maxLength = 1024;
    ownCaption.placeholder = "Подпись к картинкам · необязательно";
    const ownCaptionField = field("Твой комментарий", ownCaption);
    const captionWarning = el("p", "tm-muted");
    let imagesDelivered = false;
    const pictures = el("details", "tm-pictures");
    const picturesTitle = el("summary", "", "Картинки");
    const pictureHint = el("p", "tm-muted", "Выбери до 10 картинок. Номера показывают порядок отправки. Выбери способ отправки ниже. Быстрая отправка — только текст.");
    const pictureGrid = el("div", "tm-picture-grid");
    const candidates = fast ? [] : messageImages(a);
    const cards = [];
    const selectAll = action(candidates.length > imageLimit ? "Выбрать первые 10 картинок" : "Выбрать все картинки", () => {
      selectedImages.splice(0, selectedImages.length, ...candidates.slice(0, imageLimit));
      cards.forEach((c) => {
        const i = selectedImages.indexOf(c.url);
        c.checkbox.checked = i >= 0;
        c.number.textContent = i >= 0 ? String(i + 1) : "";
      });
      refresh();
    });
    const clearSelection = action("Снять выделение", () => {
      selectedImages.length = 0;
      for (const {checkbox, number} of cards) {
        checkbox.checked = false;
        number.textContent = "";
      }
      refresh();
    });
    const pictureActions = el("div", "tm-picture-actions");
    pictureActions.append(selectAll, clearSelection);
    pictures.append(picturesTitle, pictureHint, modeField, pictureActions, captionWarning, pictureGrid);
    for (const url of candidates) {
      const card = el("label", "tm-picture");
      const checkbox = el("input"); checkbox.type = "checkbox";
      const image = el("img"); image.src = url; image.alt = "Картинка из сообщения"; image.loading = "lazy"; image.referrerPolicy = "no-referrer";
      const number = el("span", "tm-picture-number");
      const sentMark = el("span", "tm-picture-sent", "✓ Отправлено");
      sentMark.hidden = !confirmedImages.has(imageFingerprint(url));
      card.append(image, checkbox, number, sentMark);
      cards.push({checkbox, number, url});
      image.onerror = () => {
        const index = candidates.indexOf(url);
        if (index >= 0) candidates.splice(index, 1);
        const selected = selectedImages.indexOf(url);
        if (selected >= 0) selectedImages.splice(selected, 1);
        const cardIndex = cards.findIndex(item => item.url === url);
        if (cardIndex >= 0) cards.splice(cardIndex, 1);
        card.remove();
        for (const item of cards) {
          item.number.textContent = selectedImages.includes(item.url)
            ? String(selectedImages.indexOf(item.url) + 1) : "";
        }
        refresh();
      };
      checkbox.onchange = () => {
        const i = selectedImages.indexOf(url);
        if (checkbox.checked && i < 0) {
          if (selectedImages.length >= imageLimit) { checkbox.checked = false; pictureHint.textContent = "Можно выбрать не больше 10 картинок."; return; }
          selectedImages.push(url);
        } else if (!checkbox.checked && i >= 0) selectedImages.splice(i, 1);
        for (const c of cards) c.number.textContent = selectedImages.includes(c.url) ? String(selectedImages.indexOf(c.url) + 1) : "";
        refresh();
      };
      pictureGrid.append(card);
    }
    if (initialImage && candidates.includes(initialImage)) {
      const index = candidates.indexOf(initialImage);
      cards[index].checkbox.checked = true;
      cards[index].number.textContent = "1";
      selectedImages.push(initialImage);
    }
    if (!candidates.length) pictureHint.textContent = fast ? "Быстрая отправка — только текст." : "В этом сообщении не найдено картинок.";
    const excerpt = render(extract(a, r)),
      whole = render(extract(a));
    const area = el("div", "tm-field");
    area.append(el("span", "tm-label", "Отрывок"), excerpt);
    let editor = excerpt,
      ready = false,
      busy = false,
      sent = false;
    const close = action("Отмена", () => dialog.close()),
      x = action("×", () => dialog.close());
    x.setAttribute("aria-label", "Закрыть");
    x.classList.add("tm-x");
    const header = el("header", "tm-header");
    const gear = action("", openSettings);
    gear.classList.add("tm-gear");
    gear.title = "Настройки 🪻 Forget Me Not 🪻";
    gear.setAttribute("aria-label", gear.title);
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("viewBox", "0 0 24 24");
    icon.setAttribute("fill", "none");
    icon.setAttribute("stroke", "currentColor");
    icon.setAttribute("stroke-width", "1.8");
    icon.setAttribute("stroke-linejoin", "round");
    const outline = document.createElementNS(icon.namespaceURI, "path");
    outline.setAttribute(
      "d",
      "M22.67,10.31 22.67,13.69 19.76,13.94 18.86,16.12 20.74,18.35 18.35,20.74 16.12,18.86 13.94,19.76 13.69,22.67 10.31,22.67 10.06,19.76 7.88,18.86 5.65,20.74 3.26,18.35 5.14,16.12 4.24,13.94 1.33,13.69 1.33,10.31 4.24,10.06 5.14,7.88 3.26,5.65 5.65,3.26 7.88,5.14 10.06,4.24 10.31,1.33 13.69,1.33 13.94,4.24 16.12,5.14 18.35,3.26 20.74,5.65 18.86,7.88 19.76,10.06Z",
    );
    const hub = document.createElementNS(icon.namespaceURI, "circle");
    hub.setAttribute("cx", "12");
    hub.setAttribute("cy", "12");
    hub.setAttribute("r", "3.5");
    icon.append(outline, hub);
    icon.setAttribute("aria-hidden", "true");
    gear.append(icon);
    const controls = el("div", "tm-controls");
    const reset = action("↺", () => {
      if (resetPanel.hidden) {
        resetPanel.hidden = false;
        reset.setAttribute("aria-expanded", "true");
        resetPanel.querySelector("button").focus();
      } else closeReset();
    });
    reset.classList.add("tm-reset");
    reset.title = "Сброс настроек чата";
    reset.setAttribute("aria-label", reset.title);
    reset.setAttribute("aria-expanded", "false");
    if (story) controls.append(reset);
    controls.append(gear, x);
    const settingsPage = el("div", "tm-settings tm-scroll tm-settings-page");
    const back = action("← К цитате", returnToQuote);
    back.classList.add("tm-back");
    let inSettings = false,
      originalChat,
      originalBot,
      scrollPosition;
    const updatedFlags = new Set();
    function paintHeader() {
      const theme = themeName();
      dialog.dataset.theme = theme;
      dialog.classList.add("tm-decor");
      header.replaceChildren();
      header.classList.toggle("tm-config-header", inSettings);
      if (inSettings) {
        header.append(back, el("b", "", "Настройки"), x);
        x.setAttribute("aria-label", "Вернуться к цитате");
        return;
      }
      x.setAttribute("aria-label", "Закрыть");
      controls.append(x);
      const brand = el("div", "tm-brand-stack");
      brand.append(el("b", "tm-heading", "Forget Me Not"));
      header.append(brand, controls);
    }
    paintHeader();
    x.onclick = () => (inSettings ? returnToQuote() : dialog.close());
    settingsPage.onchange = (e) => {
      const key = e.target.closest("[data-option]")?.dataset.option;
      if (flags.includes(key)) updatedFlags.add(key);
      if (
        themeName() !== dialog.dataset.theme
      )
        paintHeader();
    };
    function openSettings() {
      if (inSettings || busy || delivered || !sharedSettings) return;
      resetPanel.hidden = true;
      reset.setAttribute("aria-expanded", "false");
      scrollPosition = scroll.scrollTop;
      originalChat = prefs().chat;
      originalBot = session?.bot.id;
      updatedFlags.clear();
      inSettings = true;
      scroll.hidden = true;
      footer.hidden = brandCredit.hidden = true;
      settingsPage.append(sharedSettings);
      dialog.append(settingsPage);
      settingsPage.scrollTop = 0;
      paintHeader();
      back.focus({ preventScroll: true });
    }
    function returnToQuote() {
      if (!inSettings) return;
      inSettings = false;
      restoreSettings();
      settingsPage.remove();
      scroll.hidden = false;
      footer.hidden = brandCredit.hidden = false;
      paintHeader();
      for (const key of updatedFlags) {
        opts[key] = prefs()[key];
        scroll.querySelector('[data-option="' + key + '"] input').checked =
          opts[key];
      }
      const oldProfile = profile.value,
        oldTopic = topic.value;
      const next =
        story && originalBot !== session?.bot.id
          ? route()?.chat || prefs().chat
          : prefs().chat !== originalChat || originalBot !== session?.bot.id
            ? quoteProfile()
            : oldProfile;
      const fresh = storyProfiles(next);
      const selected = fresh.value;
      profile.replaceChildren(...fresh.children);
      profile.value = selected;
      if (!profile.value && profile.options.length) profile.selectedIndex = 0;
      choose();
      if (
        profile.value === oldProfile &&
        originalBot === session?.bot.id &&
        isForum(oldProfile)
      ) {
        topic.value = oldTopic;
        if (!topic.value) topic.value = "";
        refresh();
      }
      scroll.scrollTop = scrollPosition;
      gear.focus({ preventScroll: true });
    }
    const note = el("textarea", "text_pole");
    const noteHint = el("div", "tm-muted");
    const signature = el("textarea", "text_pole tm-signature");
    signature.rows = 1;
    signature.placeholder = "#сюжет #любимое";
    signature.value = remembered?.signature || "";
    const signatureField = field("Приписка в конце цитаты", signature);
    let includeSignature = !!remembered?.includeSignature;
    signatureField.hidden = !includeSignature;
    function rememberSignature() {
      if (story)
        save(
          storyPatch(story, { signature: signature.value, includeSignature }),
        );
    }
    signature.oninput = rememberSignature;
    const signatureToggle = check(
      "Постоянный комментарий",
      includeSignature,
      (on) => {
        includeSignature = on;
        signatureField.hidden = !on;
        rememberSignature();
        refresh();
        if (on) signature.focus();
      },
    );
    const storyInfo = el(
      "div",
      "tm-muted",
      story
        ? "Только для этого чата. Сними галочку, чтобы временно отключить."
        : "Чат не определён. Приписка сохранится только в этом окне.",
    );
    signatureField.append(storyInfo);
    note.rows = 1;
    for (const field of [note, signature]) {
      field.classList.add("tm-autogrow");
      if (!CSS.supports("field-sizing", "content")) {
        const fit = () => {
          if (!field.clientWidth) return;
          field.style.height = "auto";
          field.style.height = field.scrollHeight + 2 + "px";
        };
        field.addEventListener("input", fit);
        field.addEventListener("focus", fit);
      }
    }
    note.placeholder = "Твоя заметка…";
    const topic = el("select", "text_pole");
    topic.disabled = true;
    topic.add(new Option("Загрузка тем…", ""));
    const count = el("span", "tm-count tm-muted"),
      status = el("div", "tm-status"),
      warning = el("div", "tm-muted");
    status.setAttribute("role", "status");
    const preview = el("details", "tm-preview"),
      summary = el("summary"),
      bubbles = el("div", "tm-bubbles");
    const meter = el("progress", "tm-meter");
    meter.max = limit;
    meter.setAttribute("aria-label", "Заполнение сообщения");
    preview.append(summary, bubbles);
    let delivered = 0,
      pieces = [];
    function paintPreview() {
      if (!preview.open) return;
      const items = [];
      if (!fast && selectedImages.length) {
        const gallery = el("div", "tm-attachment-preview");
        selectedImages.forEach((url, i) => {
          const tile = el("figure");
          const img = el("img"); img.src = url; img.alt = "Картинка №" + (i + 1); img.referrerPolicy = "no-referrer";
          img.onerror = () => img.remove();
          tile.append(img, el("figcaption", "", "Картинка №" + (i + 1)));
          gallery.append(tile);
        });
        items.push(gallery);
        if (!onlyImages()) items.push(el("div", "tm-muted", withCaption() ? "Цитата в подписи к картинкам" : "Цитата отдельным сообщением"));
      }
      (onlyImages() ? [] : pieces).forEach((piece, i) => {
        if (pieces.length > 1)
          items.push(
            el(
              "div",
              "tm-part",
              "Часть " +
                (i + 1) +
                " из " +
                pieces.length +
                " · " +
                size(piece.text) +
                " / " +
                limit,
            ),
          );
        items.push(previewMessage(piece));
      });
      bubbles.replaceChildren(...items);
    }
    preview.ontoggle = paintPreview;
    const send = action("Отправить в TG", async () => {
      if (send.disabled || busy || sent) return;
      if (profile.value && !configured(profile.value)) { choose(); return; }
      if (send.getAttribute("aria-disabled") === "true") {
        attempted = true;
        refresh();
        scroll.querySelector(".tm-required")?.scrollIntoView({ block: "center" });
        return;
      }
      const batch = refresh(),
        dest = topic.value,
        chat = profile.value,
        key = sessionKey(chat),
        recent = Object.fromEntries(flags.map((k) => [k, opts[k]]));
      const fingerprint = story && !onlyImages() && quoteFingerprint(story, key, dest, editor);
      if (fingerprint && !delivered && prefs().sentQuotes?.includes(fingerprint) &&
          !confirm("Этот отрывок из текущего чата уже отправлялся сюда. Отправить ещё раз?"))
        return;
      if (
        !onlyImages() && batch.length > 1 &&
        !confirm(
          delivered
            ? "Telegram не подтвердил часть " +
                (delivered + 1) +
                ". Проверь чат, чтобы не создать дубль. Продолжить с этой части?"
            : "Отправить цитату по частям? Сообщений в Telegram — " +
                batch.length +
                ".",
        )
      )
        return;
      if (kindOf(chat) === "channel") {
        busy = true;
        const confirmed = await confirmPublication(chat, onlyImages()
          ? "Публикация с изображениями появится" : "Цитата будет опубликована");
        busy = false;
        if (!confirmed && dialog.classList.contains("tm-fast")) dialog.close();
        if (!confirmed || !dialog.open || profile.value !== chat || storyKey(ctx()) !== story || !configured(chat)) return;
      }
      busy = true;
      refresh();
      delete status.dataset.hint;
      status.textContent = "Отправляем…";
      const sound = prepareChime();
      const resizedImages = [];
      try {
        if (!fast && selectedImages.length && !imagesDelivered) {
          status.textContent = "Загружаем картинки…";
          const blobs = [];
          for (const [i, url] of selectedImages.entries()) {
            const prepared = await imageBlob(url);
            blobs.push(prepared.blob);
            if (prepared.compressed) resizedImages.push(i + 1);
          }
          status.textContent = "Отправляем картинки…" +
            (resizedImages.length ? " Уменьшены: №" + resizedImages.join(", №") : "");
          const imageCaption = onlyImages() && ownCaption.value.trim()
            ? {text: ownCaption.value.trim(), entities: []}
            : withCaption() ? batch[0] : null;
          await sendTo(chat, dest, imageCaption, blobs);
          imagesDelivered = true;
          if (sentImageKey) {
            for (const url of selectedImages) confirmedImages.add(imageFingerprint(url));
            const previous = {...prefs().sentImages, [sentImageKey]: [...confirmedImages].slice(-100)};
            const entries = Object.entries(previous).slice(-100);
            save({sentImages: Object.fromEntries(entries)});
          }
        }
        while (!onlyImages() && !withCaption() && delivered < batch.length) {
          if (batch.length > 1)
            status.textContent =
              "Отправляем часть " +
              (delivered + 1) +
              " из " +
              batch.length +
              "…";
          await sendTo(chat, dest, batch[delivered]);
          delivered++;
          if (delivered < batch.length)
            await new Promise((resolve) => setTimeout(resolve, 1100));
        }
        chime(sound);
        sent = true;
        status.textContent = "✓ Момент сохранён в Telegram";

        const routePatch = story
          ? {
              sentQuotes: fingerprint ? [...(prefs().sentQuotes || []).filter((v) => v !== fingerprint), fingerprint].slice(-10) : (prefs().sentQuotes || []),
              ...storyPatch(story, {
              routes: {
                ...prefs().stories?.[story]?.routes,
                [session.bot.id]: {
                  chat,
                  topic: prefs().remember !== false ? dest : "",
                },
              },
              template: template.value,
              flags: prefs().recall !== false ? recent : null,
            }),
            }
          : null;
        save(
          routePatch || {
            ...selectDestination(chat),
            ...(prefs().remember !== false && isForum(chat)
              ? { lastTopics: { ...prefs().lastTopics, [key]: dest } }
              : {}),
            ...(prefs().recall !== false ? { recent } : {}),
          },
        );
        syncSettings();
        dialog.close();
        const destination = [profile.selectedOptions[0]?.textContent,
          isForum(chat) && topic.selectedOptions[0]?.textContent].filter(Boolean).join(" · ");
        const notice = el("div", "tm-delivered", "✓ Отправлено · " + destination +
          (resizedImages.length ? " · уменьшены картинки №" + resizedImages.join(", №") : ""));
        notice.dataset.theme = dialog.dataset.theme || themeName();
        notice.setAttribute("role", "status");
        document.body.append(notice);
        setTimeout(() => notice.remove(), 2600);
      } catch (error) {
        status.textContent = error.message === "image"
          ? "Не удалось подготовить картинки. Большие JPG, PNG и WebP уменьшаются до 10 МБ; внешний сайт может запрещать загрузку. Ничего не отправлено."
          : imagesDelivered && !delivered
          ? "Картинки отправлены, текст не подтверждён. Проверь Telegram перед повтором. Картинки не будут отправлены повторно."
          : delivered
          ? "Подтверждено " +
            delivered +
            " из " +
            batch.length +
            ". Проверь чат перед повтором. Уже подтверждённые части не отправятся повторно."
          : "Нет подтверждения. Проверьте тему в Telegram перед повтором.";
      } finally {
        busy = false;
        refresh();
      }
    });
    send.classList.add("tm-primary", "tm-send");
    const setupHint = el("div", "tm-setup-hint");
    setupHint.setAttribute("role", "status");
    const footer = el("footer", "tm-footer");
    footer.append(close, send);
    const brandCredit = el("span", "tm-brand-credit", "Some moments deserve forever · by NVLD");
    const charField = field("Бот", author),
      personaField = field("Персона", persona);
    const names = el("div", "tm-names");
    names.append(charField, personaField);
    let attempted = false;
    function refresh() {
      for (const node of [names, area, count, meter, wholeToggle, templateField, formatBlock, noteField, noteHint, signatureToggle, signatureField]) node.hidden = onlyImages();
      if (!onlyImages()) signatureField.hidden = !includeSignature;
      charField.hidden = !opts.character;
      personaField.hidden = !opts.persona;
      const parts = extract(editor);
      const selectedTemplate = findTemplate(template.value);
      noteHint.textContent =
        note.value.trim() && !selectedTemplate.runs.some((r) => r.k === "note")
          ? "В этом шаблоне нет переменной «Заметка». Комментарий не отправится."
          : "";
      noteHint.hidden = onlyImages() || !noteHint.textContent;
      const payload = compileTemplate(
        selectedTemplate,
        parts,
        opts,
        author.value.trim(),
        persona.value.trim(),
        date,
        id,
        note.value.trim(),
      );
      if (includeSignature && signature.value.trim())
        payload.text = payload.text.trimEnd() + "\n\n" + signature.value.trim();
      warning.textContent = [
        opts.date && (date || "Дата недоступна, пропускаем"),
        opts.number && (id !== "" ? "#" + id : "Номер недоступен, пропускаем"),
      ]
        .filter(Boolean)
        .join(" · ");
      const total = size(payload.text);
      const captionTooLong = withCaption() && total > 1024;
      captionWarning.hidden = !captionTooLong;
      captionWarning.textContent = captionTooLong ? "Подпись Telegram вмещает 1024 символа. Сократи цитату или выбери «Картинки и цитата отдельно»." : "";
      pieces = splitMessage(payload);
      count.textContent =
        total +
        " / " +
        limit +
        (total > limit
          ? " · сверх лимита " + (total - limit) + " · частей " + pieces.length
          : "");
      count.classList.toggle("tm-over", total > limit);
      count.classList.toggle("tm-near", total >= limit * 0.9 && total <= limit);
      meter.value = Math.min(total, limit);
      summary.textContent =
        "Предпросмотр · " +
        total +
        " / " +
        limit +
        (pieces.length > 1 ? " · частей " + pieces.length : "");
      if (onlyImages()) summary.textContent = "Предпросмотр · картинок: " + selectedImages.length;
      paintPreview();
      send.textContent = sent
        ? "Отправлено"
        : busy
          ? "Отправляем…"
          : delivered
            ? "Продолжить с части " + (delivered + 1)
            : pieces.length > 1
              ? "Разделить и отправить"
              : "Отправить в TG";
      if (onlyImages() && !busy && !sent) send.textContent = "Отправить картинки в TG";
      const locked = busy || delivered > 0 || imagesDelivered;
      quoteButton.disabled = imageButton.disabled = locked;
      quoteButton.setAttribute("aria-pressed", String(!picturesOnly));
      imageButton.setAttribute("aria-pressed", String(picturesOnly));
      modeField.hidden = picturesOnly;
      ownCaptionField.hidden = !picturesOnly;
      if (candidates.length && candidates.length <= imageLimit)
        pictureHint.textContent = picturesOnly ? "Выбери картинки в порядке отправки. Они уйдут без подписи." : "Выбери до 10 картинок в порядке отправки.";
      selectAll.disabled = locked;
      clearSelection.disabled = locked || !selectedImages.length;
      pictureActions.hidden = !candidates.length;
      selectAll.hidden = !onlyImages();
      picturesTitle.textContent = "Картинки · " + selectedImages.length + " / " + candidates.length;
      if (candidates.length > imageLimit)
        pictureHint.textContent = "До 10 картинок за раз. Чтобы заменить картинку, сними галочку. Для следующей отправки открой окно снова.";
      for (const control of scroll.querySelectorAll("input,textarea"))
        control.disabled = locked;
      for (const {checkbox} of cards)
        checkbox.disabled = locked || (!checkbox.checked && selectedImages.length >= imageLimit);
      if (editor.contentEditable !== String(!locked))
        editor.contentEditable = String(!locked);
      if (delivered && !sent) close.textContent = "Закрыть";
      const missing = [];
      if (!onlyImages() && (!editor.textContent.trim() || !pieces.length)) missing.push(editor);
      if (onlyImages() && !selectedImages.length) missing.push(pictures);
      if (captionTooLong) missing.push(captionWarning);
      if (!profile.value || pending(profile.value)) missing.push(profile);
      if (!session || !owner() || (profile.value && !allowed(profile.value)) ||
          (profile.value && !pending(profile.value) && !ready)) missing.push(gear, status);
      if (ready && isForum(profile.value) && !topic.value) missing.push(topic);
      const invalid = !ready || missing.length > 0;
      const needsSetup = !Object.keys(savedProfiles()).some(configured);
      setupHint.hidden = !needsSetup;
      if (needsSetup) {
        setupHint.textContent = setupMessage();
        send.textContent = "Требуется настройка";
      }
      send.disabled = busy || sent || needsSetup;
      send.setAttribute("aria-disabled", String(invalid || send.disabled));
      if (invalid && !send.disabled) send.textContent = onlyImages() ? "🚫 Отправить картинки в TG" : "🚫 Отправить в TG";
      for (const node of [editor, profile, topic, gear, status, pictures, captionWarning]) {
        const highlight = attempted && missing.includes(node);
        node.classList.toggle("tm-required", highlight);
        if (highlight) node.setAttribute("aria-invalid", "true");
        else node.removeAttribute("aria-invalid");
      }
      if (!busy && !sent && ready && !delivered) {
        const hint = picturesOnly && !selectedImages.length ? "Выбери хотя бы одну картинку." : !picturesOnly && !editor.textContent.trim()
          ? "Добавь текст цитаты."
          : isForum(profile.value) && !topic.value
            ? "Выбери тему Telegram для отправки."
            : "";
        if (hint || status.dataset.hint === "true") {
          status.textContent = hint;
          status.dataset.hint = String(!!hint);
        }
      }
      reset.disabled = gear.disabled = busy || delivered > 0 || imagesDelivered;
      close.disabled = x.disabled = busy;
      imageMode.disabled = locked;
      template.disabled = locked;
      profile.disabled = locked || sent || !session;
      topic.disabled = locked || sent || !ready || !isForum(profile.value);
      return pieces;
    }
    dialog.oncancel = (e) => {
      if (!resetPanel.hidden) {
        e.preventDefault();
        closeReset();
        return;
      }
      if (busy || inSettings) e.preventDefault();
      if (inSettings) returnToQuote();
    };
    dialog.oninput = () => {
      if (!inSettings) refresh();
    };
    const topicField = field("Тема в TG", topic);
    const destinationType = el("div", "tm-destination");
    const scroll = el("div", "tm-scroll");
    const resetPanel = el("div", "tm-reset-panel");
    resetPanel.hidden = true;
    function closeReset() {
      resetPanel.hidden = true;
      reset.setAttribute("aria-expanded", "false");
      reset.focus();
    }
    function resetChat(all) {
      if (!story || busy || delivered || storyKey(ctx()) !== story) return;
      if (all && !confirm("Сбросить имена, профиль и тему Telegram, шаблон, оформление и постоянный комментарий для этого чата?")) return;
      const stories = { ...prefs().stories };
      if (all) delete stories[story];
      else if (stories[story]) {
        const { characterAlias, personaAlias, ...rest } = stories[story];
        stories[story] = rest;
      }
      save({ stories });
      remembered = stories[story];
      [author.value, persona.value] = originalNames;
      closeReset();
      if (all) {
        template.value = findTemplate(prefs().defaultTemplate).id;
        signature.value = "";
        includeSignature = false;
        signatureToggle.querySelector("input").checked = false;
        signatureField.hidden = true;
        for (const key of flags) {
          opts[key] = prefs()[key] ?? defaults[key];
          scroll.querySelector('[data-option="' + key + '"] input').checked = opts[key];
        }
        const fresh = storyProfiles();
        const value = fresh.value;
        profile.replaceChildren(...fresh.children);
        profile.value = value;
        attempted = false;
        choose();
      } else refresh();
    }
    resetPanel.append(
      action("Вернуть исходные имена", () => resetChat(false)),
      action("Сбросить настройки этого чата", () => resetChat(true)),
    );
    dialog.replaceChildren(header, resetPanel, scroll);
    const wholeToggle = check("Сохранить пост целиком", false, (on) => {
      const next = on ? whole : excerpt;
      editor.replaceWith(next); editor = next; refresh();
    });
    const templateField = field("Шаблон сообщения", template);
    const noteField = field("Комментарий · необязательно", note);
    const telegramBlock = el("details", "tm-options tm-telegram");
    telegramBlock.append(el("summary", "", "Настройки Telegram"));
    telegramBlock.append(field("Профиль Telegram", profile), destinationType, topicField);
    const formatBlock = options(opts, refresh);
    formatBlock.querySelector(".tm-format-fields").prepend(templateField);
    formatBlock.append(warning);
    scroll.append(
      setupHint, ...fast ? [] : [modes], names, area, count, meter, wholeToggle,
      noteField, noteHint, pictures, formatBlock, ownCaptionField,
      telegramBlock,
      signatureToggle,
      signatureField,
      preview,
      status,
    );
    dialog.append(footer, brandCredit);
    hideFlower();

    function choose() {
      const id = profile.value;
      delete status.dataset.hint;
      destinationType.textContent = id ? kinds[kindOf(id)] : "";
      topicField.hidden = !id || !isForum(id);
      topic.replaceChildren();
      if (isForum(id)) topic.add(new Option("Выберите тему", ""));
      ready =
        !!session &&
        !!id &&
        configured(id) &&
        (!isForum(id) || topicsFor(topic, id) > 0);
      if (story && ready && isForum(id)) {
        const target = route();
        const desired =
          prefs().remember !== false && target?.chat === id ? target.topic : "";
        topic.value = desired || "";
        if (!topic.value) topic.value = "";
      }
      status.textContent = !session
        ? "Подключите бота в настройках 🪻 Forget Me Not 🪻."
        : !id
          ? "Выбери профиль Telegram для этого чата."
          : !owner()
            ? "В настройках 🪻 Forget Me Not 🪻 нажми «Привязать Telegram»."
            : !allowed(id)
              ? "Личные сообщения разрешены только владельцу."
              : pending(id)
                ? "В настройках профиля нажмите «Подключить / проверить»."
                : !ready && !isForum(id)
                  ? "Проверь подключение профиля для текущего бота в списке расширений."
                : !ready
                  ? "Зарегистрируйте темы этого профиля в настройках."
                  : "";
      refresh();
    }
    profile.onchange = choose;
    choose();
    if (initialImage) switchMode(true);
    const target = route();
    if (!fast || send.getAttribute("aria-disabled") === "true" || !target || target.chat !== profile.value ||
        target.topic !== topic.value || remembered.template !== template.value) {
      dialog.showModal();
      return;
    }

    // Reuse normal validation, duplicate checks and multipart retry controls.
    const destination = [profile.selectedOptions[0]?.textContent,
      isForum(profile.value) && topic.selectedOptions[0]?.textContent]
      .filter(Boolean).join(" · ");
    dialog.classList.add("tm-fast");
    const anchor = document.querySelector("#form_sheld") || document.querySelector("#send_form");
    const viewport = window.visualViewport;
    function positionNotice() {
      const rect = anchor?.getBoundingClientRect();
      const left = viewport?.offsetLeft || 0, top = viewport?.offsetTop || 0;
      const width = viewport?.width || innerWidth, height = viewport?.height || innerHeight;
      const visible = rect?.width > 280 && rect.top > top + 120 && rect.top <= top + height &&
        rect.left >= left && rect.right <= left + width;
      const bottom = visible ? rect.top - 4 : top + height - 12;
      dialog.style.setProperty("--tm-bottom", (innerHeight - bottom) + "px");
      dialog.style.setProperty("--tm-center", (visible ? rect.left + rect.width / 2 : left + width / 2) + "px");
      dialog.style.setProperty("--tm-width", (visible ? rect.width : width) * 0.96 + "px");
    }
    // A non-modal top layer keeps the conversation scrollable under the notice.
    const layer = el("div", "tm-notice-layer");
    if (layer.showPopover) {
      layer.setAttribute("popover", "manual");
      document.body.append(layer);
      try {
        layer.showPopover();
        layer.append(dialog);
      } catch { layer.remove(); }
    }
    positionNotice();
    const observer = new ResizeObserver(positionNotice);
    if (anchor) observer.observe(anchor);
    viewport?.addEventListener("resize", positionNotice);
    viewport?.addEventListener("scroll", positionNotice);
    window.addEventListener("resize", positionNotice);
    dialog.show();
    const channelQuick = kindOf(profile.value) === "channel";
    try {
      if (prefs().quickDelay !== false) {
        busy = true;
        const proceed = await waitForSend(status, destination, story);
        busy = false;
        if (proceed === "editor") {
          status.textContent = "Панель отмены недоступна. Цитата не отправлена.";
          return;
        }
        if (!proceed) {
          dialog.close();
          return;
        }
        status.replaceChildren();
      }
      if (channelQuick && prefs().quickChannels !== true) return;
      await send.onclick();
    } finally {
      observer.disconnect();
      viewport?.removeEventListener("resize", positionNotice);
      viewport?.removeEventListener("scroll", positionNotice);
      window.removeEventListener("resize", positionNotice);
      if (layer.contains(dialog)) document.body.append(dialog);
      layer.remove();
      dialog.classList.remove("tm-fast");
      const reopen = dialog.open && !sent;
      if (reopen) dialog.close();
      if (reopen) {
        dialog.showModal();
        if (status.textContent) status.scrollIntoView({ block: "nearest" });
      }
    }
  }
  settings();
  if (!document.getElementById("tm-settings")) {
    const observer = new MutationObserver(() => {
      settings();
      if (document.getElementById("tm-settings")) observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }
})();
