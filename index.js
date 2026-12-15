(() => {
  const ctx = () => window.SillyTavern.getContext();
  const defaults = {
    character: true,
    persona: false,
    format: true,
    date: false,
    number: false,
    remember: false,
  };
  const labels = {
    character: "Добавлять имя персонажа",
    persona: "Добавлять имя персоны",
    format: "Сохранять форматирование",
    date: "Добавлять дату и время",
    number: "Добавлять номер сообщения",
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
  function options(local, refresh) {
    const group = el("div", "tm-options");
    group.append(el("b", "", "Оформление"));
    for (const [k, name] of Object.entries(labels)) {
      if (local && k === "remember") continue;
      group.append(
        check(name, (local || prefs())[k] ?? defaults[k], (v) => {
          if (local) {
            local[k] = v;
            refresh();
          } else
            save({ [k]: v, ...(k === "remember" && !v ? { last: null } : {}) });
        }),
      );
    }
    return group;
  }
  const base = "http://127.0.0.1:8765";
  let session = null;
  const direct = () => prefs().direct === true;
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
  function connection() {
    if (!direct())
      return {
        async topics() {
          const data = await api(base + "/topics");
          if (!data.scope || !Array.isArray(data.topics)) throw Error();
          this.scope = data.scope;
          this.key = "bridge@" + data.scope;
          return data.topics;
        },
        send(topic, msg) {
          return api(base + "/send", { topic, scope: this.scope, ...msg });
        },
      };
    const s = session;
    if (!s) throw Error();
    const key = s.bot.id + "@" + s.chat;
    return {
      key,
      topics: async () => prefs().groups?.[key] || [],
      send: (id, msg) => {
        if (session !== s || !direct()) throw Error();
        return telegram(s, "sendMessage", {
          chat_id: s.chat,
          message_thread_id: Number(id),
          ...msg,
          link_preview_options: { is_disabled: true },
        });
      },
    };
  }
  function fill(select, list, key) {
    select.replaceChildren(
      new Option(
        list.length ? "Выберите тему" : "Нет зарегистрированных тем",
        "",
      ),
    );
    for (const t of list) select.add(new Option(t.name + " · #" + t.id, t.id));
    const p = prefs();
    if (
      p.remember &&
      p.last?.key === key &&
      list.some((t) => t.id === p.last.id)
    )
      select.value = p.last.id;
    select.disabled = !list.length;
  }
  function settings() {
    const host =
      document.querySelector("#extensions_settings2") ||
      document.querySelector("#extensions_settings");
    if (!host || document.getElementById("tm-settings")) return;
    const root = el("div", "inline-drawer tm-settings");
    root.id = "tm-settings";
    const toggle = el("div", "inline-drawer-toggle inline-drawer-header");
    toggle.append(
      el("b", "", "🪻 Tavern Memories · 0.2.0 α"),
      el("div", "inline-drawer-icon fa-solid fa-circle-chevron-down down"),
    );
    const body = el("div", "inline-drawer-content");
    const mode = el("select", "text_pole");
    mode.add(new Option("Локальный Bridge · рекомендуется", "bridge"));
    mode.add(new Option("Напрямую · до перезагрузки", "direct"));
    mode.value = direct() ? "direct" : "bridge";
    const panel = el("div");
    body.append(field("Telegram", mode), panel, options());
    root.append(toggle, body);
    host.append(root);
    mode.onchange = () => {
      session = null;
      save({ direct: mode.value === "direct", last: null });
      draw();
    };
    function draw() {
      panel.replaceChildren();
      if (direct() && !window.isSecureContext) {
        panel.append(
          el(
            "p",
            "tm-status",
            "Для токена откройте Таверну через HTTPS или localhost.",
          ),
        );
        return;
      }
      const status = el("div", "tm-status"),
        list = el("select", "text_pole");
      list.disabled = true;
      const key = input(),
        chat = input(prefs().chat || "");
      key.type = "password";
      key.autocomplete = "new-password";
      chat.placeholder = "-100…";
      if (direct())
        panel.append(
          el(
            "p",
            "tm-muted",
            "Ключ доступен скриптам страницы. Расширение не сохраняет его на диск. Используйте отдельного бота.",
          ),
          field("ID группы", chat),
          field("Токен бота", key),
        );
      else
        panel.append(
          el(
            "p",
            "tm-muted",
            "Запустите Bridge 0.2.0 на этом устройстве. Для новых тем используйте node bridge/server.mjs --register.",
          ),
        );
      const run = (fn) => async () => {
        mode.disabled = true;
        panel
          .querySelectorAll("button,input,select")
          .forEach((n) => (n.disabled = true));
        status.textContent = "Подождите…";
        try {
          await fn();
        } catch {
          status.textContent =
            "Не удалось выполнить запрос. Проверьте подключение, ID группы и доступ бота.";
        } finally {
          mode.disabled = false;
          panel
            .querySelectorAll("button,input")
            .forEach((n) => (n.disabled = false));
          list.disabled = list.options.length < 2;
        }
      };
      async function load() {
        const c = connection();
        const topics = await c.topics();
        list.dataset.scope = c.scope || "";
        fill(list, topics, c.key);
        status.textContent =
          (direct() ? "@" + session.bot.username : "Bridge") +
          " · тем: " +
          topics.length;
      }
      const connect = action(
        "Подключить / проверить",
        run(async () => {
          list.replaceChildren();
          if (direct()) {
            const token = key.value.trim() || session?.token;
            key.value = "";
            session = null;
            if (
              !/^\d+:[\w-]+$/.test(token || "") ||
              !/^-[1-9]\d+$/.test(chat.value.trim())
            )
              throw Error();
            const s = { token, chat: chat.value.trim() };
            s.bot = await telegram(s, "getMe");
            const group = await telegram(s, "getChat", { chat_id: s.chat });
            if (!group.is_forum || String(group.id) !== s.chat) throw Error();
            session = s;
            save({ chat: s.chat });
          }
          await load();
        }),
      );
      panel.append(connect);
      if (direct()) {
        chat.oninput = key.oninput = () => {
          session = null;
          list.replaceChildren();
          list.disabled = true;
          status.textContent = "Подключите бота снова";
        };
        panel.append(
          action("Отключить", () => {
            session = null;
            draw();
          }),
          action(
            "Получить темы",
            run(async () => {
              const s = session,
                c = connection();
              const updates = await telegram(s, "getUpdates", { timeout: 0 });
              const topics = [...(await c.topics())];
              for (const { message: m } of updates) {
                if (String(m?.chat?.id) !== s.chat || !m.message_thread_id)
                  continue;
                const match = /^\/register(?:@(\w+))?\s+(.+)$/i.exec(
                  m.text || "",
                );
                if (
                  !match ||
                  match[1]?.toLowerCase() !== s.bot.username.toLowerCase() ||
                  !match[2].trim()
                )
                  continue;
                const id = String(m.message_thread_id);
                if (!topics.some((t) => t.id === id))
                  topics.push({ id, name: match[2].trim().slice(0, 100) });
              }
              save({ groups: { ...prefs().groups, [c.key]: topics } });
              await load();
            }),
          ),
          el(
            "p",
            "tm-muted",
            "В каждой теме отправьте /register@имя_бота Название и нажмите «Получить темы». Сверьте номер перед отправкой.",
          ),
        );
      }
      panel.append(
        status,
        field("Проверка темы", list),
        action(
          "Отправить тест в Telegram",
          run(async () => {
            if (!list.value) {
              status.textContent = "Сначала выберите тему";
              return;
            }
            const target = connection();
            target.scope = list.dataset.scope;
            await target.send(list.value, {
              text: "🪻 Tavern Memories · проверка связи",
              entities: [],
            });
            status.textContent = "Тест отправлен";
          }),
        ),
      );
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
  function build(parts, opts, author, persona, date, id, note) {
    const names = [opts.character && author, opts.persona && persona].filter(
      Boolean,
    );
    const meta = [
      opts.date && date,
      opts.number && id !== "" && "Сообщение #" + id,
    ]
      .filter(Boolean)
      .join("\n");
    let text =
      "✦ " +
      (names.join(" · ") || "Tavern Memories") +
      "\n\n" +
      (meta ? meta + "\n\n" : "");
    const entities = [];
    for (const p of parts) {
      if (opts.format)
        for (const type of ["bold", "italic"])
          if (p[type])
            entities.push({
              type,
              offset: text.length,
              length: p.value.length,
            });
      text += p.value;
    }
    if (note) text += "\n\nКомментарий: " + note;
    return { text, entities };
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
    const date = stamp?.isValid() ? stamp.format("DD.MM.YYYY, HH:mm") : "";
    const name = m.querySelector(".name_text")?.textContent.trim();
    const author = input(
      msg?.is_user
        ? context.name2 || ""
        : name || msg?.name || context.name2 || "",
    );
    const persona = input((msg?.is_user ? name : "") || context.name1 || "");
    const opts = { ...defaults, ...prefs() };
    const excerpt = render(extract(a, r)),
      whole = render(extract(a));
    const area = el("div", "tm-field");
    area.append(el("span", "tm-label", "Отрывок"), excerpt);
    let editor = excerpt,
      ready = false,
      busy = false,
      sent = false,
      c;
    const close = action("Отмена", () => dialog.close()),
      x = action("×", () => dialog.close());
    x.setAttribute("aria-label", "Закрыть");
    const header = el("header", "tm-header");
    header.append(el("b", "tm-heading", "🪻 Tavern Memories"), x);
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
    const send = action("Отправить в Telegram", async () => {
      if (send.disabled || busy || sent) return;
      const payload = refresh(),
        dest = topic.value;
      busy = true;
      refresh();
      status.textContent = "Отправляем…";
      try {
        await c.send(dest, payload);
        sent = true;
        status.textContent = "✓ Момент сохранён в Telegram";
        close.textContent = "Готово";
        if (prefs().remember) save({ last: { key: c.key, id: dest } });
      } catch {
        status.textContent =
          "Нет подтверждения. Проверьте тему в Telegram перед повтором.";
      } finally {
        busy = false;
        refresh();
      }
    });
    send.classList.add("tm-primary");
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
      count.textContent = payload.text.length + " / 4096";
      count.classList.toggle("tm-over", payload.text.length > 4096);
      send.disabled =
        !ready ||
        busy ||
        sent ||
        !topic.value ||
        !editor.textContent.trim() ||
        payload.text.length > 4096;
      close.disabled = x.disabled = busy;
      return payload;
    }
    dialog.oncancel = (e) => {
      if (busy) e.preventDefault();
    };
    dialog.oninput = refresh;
    dialog.replaceChildren(
      header,
      charField,
      personaField,
      area,
      count,
      check("Сохранить пост целиком", false, (on) => {
        const next = on ? whole : excerpt;
        editor.replaceWith(next);
        editor = next;
        refresh();
      }),
      options(opts, refresh),
      warning,
      field("Тема Telegram", topic),
      field("Комментарий · необязательно", note),
      status,
      footer,
    );
    button.hidden = true;
    dialog.showModal();
    refresh();
    (async () => {
      try {
        c = connection();
        const topics = await c.topics();
        fill(topic, topics, c.key);
        ready = topics.length > 0;
        if (!ready)
          status.textContent =
            "Зарегистрируйте темы в настройках Tavern Memories.";
      } catch {
        topic.replaceChildren(new Option("Темы недоступны", ""));
        status.textContent =
          "Проверьте подключение в настройках Tavern Memories.";
      }
      refresh();
    })();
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
