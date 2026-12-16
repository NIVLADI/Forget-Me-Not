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
    remember: "Запоминать последнюю выбранную тему",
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
    ["standard", "Стандартная"],
    ["lilac", "Сиреневый сад"],
    ["forest", "Зачарованный лес"],
    ["diary", "Ботанический дневник"],
    ["moon", "Лунная глициния"],
  ]);
  const themeName = () =>
    themes.has(prefs().theme) ? prefs().theme : "standard";
  const animated = () =>
    prefs().animation ??
    !matchMedia("(prefers-reduced-motion: reduce)").matches;
  function appearance() {
    const section = el("div", "tm-appearance");
    const picker = el("select", "text_pole tm-theme");
    for (const [key, name] of themes) picker.add(new Option(name, key));
    picker.value = themeName();
    picker.onchange = () => save({ theme: picker.value });
    section.append(
      el("b", "", "Внешний вид"),
      field("Тема оформления", picker),
      check("Анимация", animated(), (v) => save({ animation: v })),
      check("Звук успешной отправки", prefs().sound !== false, (v) =>
        save({ sound: v }),
      ),
    );
    return section;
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
        samples[i] = a * Math.min(1, (2 - t) * 10);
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
    const behavior = el("div", "tm-options tm-behavior");
    behavior.append(el("b", "", "Настройки расширения"));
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
    if (local) return group;
    const blocks = document.createDocumentFragment();
    blocks.append(group, behavior);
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
    if (!r.ok || data.ok === false) throw Error();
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
          title === id || title === "Группа " + id ? title : title + " · " + id,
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
    for (const t of list) select.add(new Option(t.name + " · #" + t.id, t.id));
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
  async function sendTo(chat, topic, payload) {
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
        "Управление темами" +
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
        b.setAttribute("aria-label", caption + " · " + t.name + " #" + t.id);
        return b;
      }
      function rowFor(t, host) {
        const row = el("div", "tm-topic-row");
        const info = el("div", "tm-info");
        info.append(el("span", "", t.name), el("small", "", "#" + t.id));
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
                "» из Tavern Memories? В Telegram всё останется. Корзина очистится при перезагрузке страницы.",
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
      settingsHome.append(sharedSettings);
  }
  function settings() {
    const host =
      document.querySelector("#extensions_settings2") ||
      document.querySelector("#extensions_settings");
    if (!host || document.getElementById("tm-settings")) return;
    migrate();
    const root = el("div", "inline-drawer tm-settings");
    root.id = "tm-settings";
    const toggle = el("div", "inline-drawer-toggle inline-drawer-header");
    toggle.append(
      el("b", "", "🪻 Tavern Memories · 0.9.2 α"),
      el("div", "inline-drawer-icon fa-solid fa-circle-chevron-down down"),
    );
    const body = el("div", "inline-drawer-content");
    root.append(toggle, body);
    host.append(root);
    const panel = el("div", "tm-options tm-connection");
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
    sharedSettings.append(appearance(), panel, options());
    body.append(sharedSettings);
    function draw(selected = prefs().chat, editing = false, notice = "") {
      panel.replaceChildren(el("b", "", "Telegram"));
      if (!window.isSecureContext) {
        const warning = el(
          "div",
          "tm-http-warning",
          "⚠ Небезопасное соединение. По HTTP токен и настройки можно перехватить даже на своём VPS. Рекомендуем HTTPS. После перезагрузки нажми «Подключить / проверить».",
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
      let reconnect =
        window.isSecureContext && (!stored() || !!prefs().autoConnect);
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
          const address = chat.value.trim();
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
        panel.append(
          field("Название профиля", title),
          field(chat.readOnly ? "ID чата" : "ID чата или @имя канала", chat),
          ...(!chat.readOnly
            ? [
                el(
                  "p",
                  "tm-muted",
                  "Группа или канал — ID с минусом. Для личного диалога укажите свой ID без минуса. Бота можно подключить позже.",
                ),
              ]
            : []),
          commit,
          ...(Object.keys(savedProfiles()).length
            ? [action("Отмена", () => draw())]
            : []),
          status,
        );
        return;
      }
      const run = (fn) => async () => {
        const nodes = [...panel.querySelectorAll("button,input,select")].filter(
          (n) => !n.disabled,
        );
        nodes.forEach((n) => (n.disabled = true));
        status.textContent = "Подождите…";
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
        if (stored()) token.placeholder = "Сохранён · введите новый для замены";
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
          ...(window.isSecureContext
            ? [
                check("Подключаться автоматически", reconnect, (v) => {
                  reconnect = v;
                  save({ autoConnect: v });
                }),
              ]
            : []),
          action("Удалить токен", forget),
        );
      } else {
        const auto = check("Подключаться автоматически", true, (v) => {
          reconnect = v;
        });
        auto.hidden = true;
        const remember = check("Запомнить токен в SillyTavern", false, (v) => {
          rememberToken = v;
          auto.hidden = !v || !window.isSecureContext;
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
        panel.append(
          field("Профиль Telegram", picker),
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
      const connect = action(
        "Подключить / проверить",
        run(async () => {
          const address = chat.value.trim();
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
          s.bot = await telegram(s, "getMe");
          let group;
          try {
            group = await telegram(s, "getChat", { chat_id: address });
          } catch {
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
            const member = await telegram(s, "getChatMember", {
              chat_id: id,
              user_id: s.bot.id,
            });
            if (
              member.status !== "creator" &&
              !(member.status === "administrator" && member.can_post_messages)
            ) {
              status.textContent =
                "Дайте боту права администратора канала с разрешением на публикацию сообщений.";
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
            profiles: { ...profiles, [id]: name },
            chatTypes: { ...chatTypes, [id]: kind },
          });
          draw(id, false, "✓ Подключено · " + destination);
        }),
      );
      panel.append(connect, status);
      if (session)
        ownerControls(
          panel,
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
        panel.append(
          el(
            "p",
            "tm-muted",
            "В нужной теме отправьте команду со своим названием",
          ),
          el(
            "code",
            "tm-command",
            "/register@" + session.bot.username + " Название",
          ),
          action(
            "Получить темы",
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
          field("Проверка темы", list),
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
            await sendTo(selected, list.value, {
              text: "🪻 Tavern Memories · проверка связи",
              entities: [],
            });
            status.textContent = "Тест отправлен";
          }),
        ),
      );
    }
    syncSettings = () => draw();
    if (
      window.isSecureContext &&
      prefs().autoConnect &&
      /^\d+:[\w-]+$/.test(stored())
    ) {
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
  // Telegram offsets and JS string lengths both use UTF-16 code units.
  function build(parts, opts, author, persona, date, id, note) {
    let text = "";
    const entities = [];
    function append(value, type) {
      if (type && value)
        entities.push({ type, offset: text.length, length: value.length });
      text += value;
    }
    const names = [opts.character && author, opts.persona && persona].filter(
      Boolean,
    );
    append("✦ " + (names.join(" & ") || "Tavern Memories"), "bold");
    const meta = [opts.date && date, opts.number && id !== "" && "#" + id]
      .filter(Boolean)
      .join(" • ");
    if (meta) {
      append("\n");
      append(meta, "italic");
    }
    append("\n\n");
    const quote = { type: "blockquote", offset: text.length, length: 0 };
    entities.push(quote);
    for (const p of parts) {
      if (opts.format && p.value)
        for (const type of ["bold", "italic"])
          if (p[type])
            entities.push({
              type,
              offset: text.length,
              length: p.value.length,
            });
      append(p.value);
    }
    quote.length = text.length - quote.offset;
    if (note) {
      append("\n\n💌 ");
      append("Заметка", "bold");
      append("\n");
      append(note, "italic");
    }
    return { text, entities };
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
          if (a < b)
            clipped.push({ type: e.type, offset: a - left, length: b - a });
        }
        pieces.push({ text: text.slice(left, right), entities: clipped });
      }
      start = end;
    }
    return pieces;
  }
  function previewMessage({ text, entities }) {
    const bubble = el("div", "tm-bubble");
    const events = new Map([
      [0, []],
      [text.length, []],
    ]);
    for (const { type, offset, length } of entities) {
      for (const [pos, delta] of [
        [offset, 1],
        [offset + length, -1],
      ]) {
        if (!events.has(pos)) events.set(pos, []);
        events.get(pos).push([type, delta]);
      }
    }
    const marks = { bold: 0, italic: 0, blockquote: 0 };
    const block = el("span", "tm-quoted");
    let last = 0;
    for (const pos of [...events.keys()].sort((a, b) => a - b)) {
      if (pos > last) {
        const run = el("span", "", text.slice(last, pos));
        if (marks.bold) run.style.fontWeight = "bold";
        if (marks.italic) run.style.fontStyle = "italic";
        if (marks.blockquote && !block.parentNode) bubble.append(block);
        (marks.blockquote ? block : bubble).append(run);
      }
      for (const [type, delta] of events.get(pos)) marks[type] += delta;
      last = pos;
    }
    return bubble;
  }
  const dialog = el("dialog", "tm-dialog");
  let saved = null;
  const button = action("🪻", () => {
    if (saved && !dialog.open) openMoment(saved);
  });
  button.className = "tm-save";
  button.title = "Сохранить момент";
  button.setAttribute("aria-label", button.title);
  button.hidden = true;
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
  function capture() {
    if (dialog.open) return;
    saved = null;
    button.hidden = true;
    const s = window.getSelection();
    if (!s?.rangeCount || s.isCollapsed || !s.toString().trim()) return;
    const r = s.getRangeAt(0);
    const owner = (n) =>
      (n.nodeType === 1 ? n : n.parentElement)?.closest("#chat .mes_text");
    const a = owner(r.startContainer);
    if (!a || owner(r.endContainer) !== a) return;
    const m = a.closest(".mes");
    if (!m) return;
    saved = { a, m, r: r.cloneRange() };
    positionButton();
  }
  function positionButton() {
    const chat = document.querySelector("#chat");
    const rect = chat?.getBoundingClientRect();
    const composer = document
      .querySelector("#send_form")
      ?.getBoundingClientRect();
    const bottom = Math.min(
      window.innerHeight - 12,
      composer?.top ?? window.innerHeight - 12,
    );
    // Use the right gutter only when it is wide enough; otherwise reserve a row above the composer.
    if (rect && window.innerWidth - rect.right >= 52) {
      button.style.right =
        Math.max(8, window.innerWidth - rect.right - 48) + "px";
      button.style.bottom =
        Math.max(12, window.innerHeight - bottom + 8) + "px";
      button.classList.remove("tm-inline");
      if (button.parentElement !== document.body) document.body.append(button);
    } else {
      const form = document.querySelector("#send_form");
      if (!form?.parentElement) {
        button.hidden = true;
        return;
      }
      button.classList.add("tm-inline");
      if (button.nextElementSibling !== form) form.before(button);
    }
    button.hidden = false;
  }
  document.addEventListener("selectionchange", capture);
  window.addEventListener("resize", capture);
  function openMoment({ a, m, r }) {
    if (!a.isConnected) return;
    const context = ctx();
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
    const opts = {
      ...defaults,
      ...Object.fromEntries(flags.map((k) => [k, prefs()[k] ?? defaults[k]])),
      ...(prefs().recall !== false ? prefs().recent : {}),
    };
    const profile = profiles(quoteProfile());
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
    gear.title = "Настройки Tavern Memories";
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
      dialog.classList.toggle("tm-decor", theme !== "standard");
      dialog.classList.toggle("tm-animated", animated());
      header.replaceChildren();
      header.classList.toggle("tm-config-header", inSettings);
      if (inSettings) {
        header.append(back, el("b", "", "Настройки"), x);
        x.setAttribute("aria-label", "Вернуться к цитате");
        return;
      }
      x.setAttribute("aria-label", "Закрыть");
      controls.append(x);
      if (theme !== "standard") {
        const emblem = el("span", "tm-emblem", theme === "moon" ? "☾" : "✦");
        emblem.setAttribute("aria-hidden", "true");
        header.append(emblem);
      }
      header.append(
        el(
          "b",
          "tm-heading",
          theme === "standard" ? "🪻 Tavern Memories" : "Tavern Memories",
        ),
        controls,
      );
    }
    paintHeader();
    x.onclick = () => (inSettings ? returnToQuote() : dialog.close());
    settingsPage.onchange = (e) => {
      const key = e.target.closest("[data-option]")?.dataset.option;
      if (flags.includes(key)) updatedFlags.add(key);
      if (
        themeName() !== dialog.dataset.theme ||
        animated() !== dialog.classList.contains("tm-animated")
      )
        paintHeader();
    };
    function openSettings() {
      if (inSettings || busy || delivered || !sharedSettings) return;
      scrollPosition = scroll.scrollTop;
      originalChat = prefs().chat;
      originalBot = session?.bot.id;
      updatedFlags.clear();
      inSettings = true;
      scroll.hidden = true;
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
      paintHeader();
      for (const key of updatedFlags) {
        opts[key] = prefs()[key];
        scroll.querySelector('[data-option="' + key + '"] input').checked =
          opts[key];
      }
      const oldProfile = profile.value,
        oldTopic = topic.value;
      const next =
        prefs().chat !== originalChat || originalBot !== session?.bot.id
          ? quoteProfile()
          : oldProfile;
      const fresh = profiles(next);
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
    note.rows = 2;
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
      pieces.forEach((piece, i) => {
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
      const batch = refresh(),
        dest = topic.value,
        chat = profile.value,
        key = sessionKey(chat),
        recent = Object.fromEntries(flags.map((k) => [k, opts[k]]));
      if (
        batch.length > 1 &&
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
      busy = true;
      refresh();
      delete status.dataset.hint;
      status.textContent = "Отправляем…";
      const sound = prepareChime();
      try {
        while (delivered < batch.length) {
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
        close.textContent = "Готово";
        save({
          ...selectDestination(chat),
          ...(prefs().remember !== false && isForum(chat)
            ? { lastTopics: { ...prefs().lastTopics, [key]: dest } }
            : {}),
          ...(prefs().recall !== false ? { recent } : {}),
        });
        syncSettings();
      } catch {
        status.textContent = delivered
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
    const footer = el("footer", "tm-footer");
    footer.append(close, send);
    const charField = field("Персонаж", author),
      personaField = field("Персона", persona);
    function refresh() {
      charField.hidden = !opts.character;
      personaField.hidden = !opts.persona;
      const parts = extract(editor);
      const payload = build(
        parts,
        opts,
        author.value.trim(),
        persona.value.trim(),
        date,
        id,
        note.value.trim(),
      );
      warning.textContent = [
        opts.date && (date || "Дата недоступна, пропускаем"),
        opts.number && (id !== "" ? "#" + id : "Номер недоступен, пропускаем"),
      ]
        .filter(Boolean)
        .join(" · ");
      const total = size(payload.text);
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
      const locked = busy || delivered > 0;
      for (const control of scroll.querySelectorAll("input,textarea"))
        control.disabled = locked;
      if (editor.contentEditable !== String(!locked))
        editor.contentEditable = String(!locked);
      if (delivered && !sent) close.textContent = "Закрыть";
      send.disabled =
        !ready ||
        busy ||
        sent ||
        (isForum(profile.value) && !topic.value) ||
        !editor.textContent.trim() ||
        !pieces.length;
      if (!busy && !sent && ready && !delivered) {
        const hint = !editor.textContent.trim()
          ? "Добавь текст цитаты."
          : isForum(profile.value) && !topic.value
            ? "Выбери тему Telegram для отправки."
            : "";
        if (hint || status.dataset.hint === "true") {
          status.textContent = hint;
          status.dataset.hint = String(!!hint);
        }
      }
      gear.disabled = busy || delivered > 0;
      close.disabled = x.disabled = busy;
      profile.disabled = locked || sent || !session;
      topic.disabled = locked || sent || !ready || !isForum(profile.value);
      return pieces;
    }
    dialog.oncancel = (e) => {
      if (busy || inSettings) e.preventDefault();
      if (inSettings) returnToQuote();
    };
    dialog.oninput = () => {
      if (!inSettings) refresh();
    };
    const topicField = field("Тема Telegram", topic);
    const destinationType = el("div", "tm-destination");
    const scroll = el("div", "tm-scroll");
    dialog.replaceChildren(header, scroll);
    scroll.append(
      charField,
      personaField,
      area,
      count,
      meter,
      check("Сохранить пост целиком", false, (on) => {
        const next = on ? whole : excerpt;
        editor.replaceWith(next);
        editor = next;
        refresh();
      }),
      options(opts, refresh),
      warning,
      field("Профиль Telegram", profile),
      destinationType,
      topicField,
      field("Комментарий · необязательно", note),
      preview,
      status,
      footer,
    );
    button.hidden = true;
    dialog.showModal();
    refresh();
    function choose() {
      const id = profile.value;
      delete status.dataset.hint;
      destinationType.textContent = id ? kinds[kindOf(id)] : "";
      topicField.hidden = !id || !isForum(id);
      topic.replaceChildren();
      ready =
        !!session &&
        !!id &&
        allowed(id) &&
        !pending(id) &&
        (!isForum(id) || topicsFor(topic, id) > 0);
      status.textContent = !session
        ? "Подключите бота в настройках Tavern Memories."
        : !owner()
          ? "В настройках Tavern Memories нажми «Привязать Telegram»."
          : !allowed(id)
            ? "Личные сообщения разрешены только владельцу."
            : pending(id)
              ? "В настройках профиля нажмите «Подключить / проверить»."
              : !ready
                ? "Зарегистрируйте темы этого профиля в настройках."
                : "";
      refresh();
    }
    profile.onchange = choose;
    choose();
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
