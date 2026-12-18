(() => {
  if (globalThis.__msMailTranslator) return;
  globalThis.__msMailTranslator = true;
  let generation = 0;
  let busy = false;
  const translations = new Set();
  let translatedNodes = new WeakSet();
  let theme = "auto";
  let collapsed = false;
  const host = document.createElement("div");
  host.setAttribute("data-ms-mail-ui", "true");
  const shadow = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = `:host{all:initial!important;display:block!important;position:sticky!important;top:0!important;z-index:2147483647!important}section{font:13px/1.5 system-ui,sans-serif;background:#f0f6ff;color:#17365d;border:1px solid #b9d1f2;border-radius:8px;padding:10px 12px;margin:8px;box-shadow:0 2px 8px #0001}button{font:inherit;border:1px solid #a6bfdf;border-radius:5px;background:white;color:#17365d;padding:5px 10px;margin:3px;cursor:pointer}button:disabled{opacity:.55;cursor:wait}strong{margin-right:10px}p{margin:7px 3px 0;white-space:pre-wrap;overflow-wrap:anywhere;max-height:260px;overflow:auto}small{display:block;color:#52657c;margin:5px 3px}`;
  const bar = document.createElement("section");
  const title = document.createElement("strong"); title.textContent = "双语邮件翻译";
  bar.append(title);
  function button(label, handler) {
    const el = document.createElement("button"); el.textContent = label; el.addEventListener("click", handler); bar.append(el); return el;
  }
  const full = button("翻译全文", () => run(false));
  const selected = button("翻译选中", () => run(true));
  button("恢复原文", restore);
  button("设置", () => messenger.runtime.sendMessage({ type: "open-options" }).catch(() => {}));
  const toggle = button("收起", () => setCollapsed(!collapsed));
  function setCollapsed(value) {
    collapsed = value;
    for (const child of bar.children) child.hidden = collapsed && child !== toggle;
    toggle.textContent = collapsed ? "翻译 ▾" : "收起";
  }
  const hint = document.createElement("small"); hint.textContent = "点击翻译才会将文字发送给所选服务。邮件原件不变。";
  const status = document.createElement("p"); status.setAttribute("role", "status");
  bar.append(hint, status); shadow.append(style, bar);
  const themeStyle = document.createElement("style");
  const darkCSS = selector => `${selector} section{background:#202b3b;color:#e0eafa;border-color:#465d7a}${selector} button{background:#293a50;color:#e0eafa;border-color:#526b8c}${selector} small{color:#b5c5da}`;
  themeStyle.textContent = `[hidden]{display:none!important}${darkCSS(':host([data-theme=dark])')}@media(prefers-color-scheme:dark){${darkCSS(':host([data-theme=auto])')}}`;
  shadow.append(themeStyle);
  async function applyTheme() {
    const cfg = MailTranslator.settings((await messenger.storage.local.get("settings")).settings);
    theme = cfg.theme; host.dataset.theme = theme;
    for (const el of translations) el.dataset.theme = theme;
  }
  void applyTheme();
  messenger.storage.onChanged.addListener((changes, area) => { if (area === "local" && changes.settings) void applyTheme(); });
  (document.body || document.documentElement).prepend(host);
  // Buttons must not collapse the selection before it can be read.
  bar.addEventListener("mousedown", event => { if (event.target.tagName === "BUTTON") event.preventDefault(); });
  function restore() {
    generation++;
    for (const el of translations) el.remove();
    translatedNodes = new WeakSet();
    translations.clear(); status.textContent = "已恢复原文。";
  }
  function segments() {
    const items = [];
    let nodes = [];
    function flush() {
      const text = nodes.map(node => node.textContent).join("");
      for (const part of MailTranslator.splitParagraph(text)) {
        if (!/\p{L}/u.test(text.slice(part.start, part.end))) continue;
        let offset = 0;
        for (const node of nodes) {
          if (offset + node.length >= part.end) {
            items.push({ node, end: part.end - offset, text: text.slice(part.start, part.end), sourceNodes: [...nodes] }); break;
          }
          offset += node.length;
        }
      }
      nodes = [];
    }
    function visit(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        if (translatedNodes.has(node)) flush(); else nodes.push(node);
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      if (node.matches("[data-ms-mail-ui],[data-ms-mail-translation],script,style,noscript,svg,textarea,input,select,code,[hidden]")) { flush(); return; }
      const css = getComputedStyle(node);
      if (css.display === "none" || css.visibility === "hidden" || !node.getClientRects().length) { flush(); return; }
      const boundary = node.tagName === "BR" || ["block", "list-item", "table-cell", "flex", "grid", "table-row"].includes(css.display);
      if (boundary) flush();
      for (const child of node.childNodes) visit(child);
      if (boundary) flush();
    }
    visit(document.body); flush();
    return items;
  }
  async function run(selectionOnly) {
    if (busy) return;
    const selection = window.getSelection()?.toString().trim();
    if (selectionOnly && !selection) { status.textContent = "请先在邮件中选中文字。"; return; }
    const items = selectionOnly ? [{ text: selection }] : segments();
    if (!items.length) { status.textContent = "没有需要翻译的新正文。已翻译的内容可先恢复原文。"; return; }
    const token = ++generation;
    busy = true; full.disabled = selected.disabled = true;
    status.textContent = `正在翻译${selectionOnly ? "选中文字" : ` ${items.length} 段正文`}…`;
    try {
      const result = await messenger.runtime.sendMessage({ type: "translate", texts: items.map(p => p.text) });
      if (token !== generation) return;
      if (!result || result.error) throw new Error(result?.error || "翻译服务未响应。");
      if (selectionOnly) { status.textContent = result.texts[0]; return; }
      // Insert from the end so offsets into the original text nodes remain valid.
      for (let i = items.length - 1; i >= 0; i--) {
        const item = items[i];
        if (!item.node.isConnected) continue;
        const el = document.createElement("span");
        el.setAttribute("data-ms-mail-translation", "true");
        el.lang = result.target;
        el.dataset.theme = theme;
        const inner = el.attachShadow({ mode: "closed" });
        const css = document.createElement("style");
        css.textContent = ":host{display:block!important;margin:6px 0 10px!important}div{font:15px/1.7 system-ui,sans-serif;white-space:pre-wrap;overflow-wrap:anywhere;color:#195a9c;background:#edf5ff;border-left:3px solid #528dd2;padding:7px 11px;text-align:start}:host([data-theme=dark]) div{color:#c3dcff;background:#25354a;border-color:#77a6e7}@media(prefers-color-scheme:dark){:host([data-theme=auto]) div{color:#c3dcff;background:#25354a;border-color:#77a6e7}}";
        const text = document.createElement("div"); text.textContent = result.texts[i];
        inner.append(css, text);
        const range = document.createRange(); range.setStart(item.node, item.end); range.collapse(true); range.insertNode(el);
        for (const node of item.sourceNodes) translatedNodes.add(node);
        if (el.nextSibling?.nodeType === Node.TEXT_NODE) translatedNodes.add(el.nextSibling);
        translations.add(el);
      }
      status.textContent = `已翻译 ${items.length} 段 · 原文保留在译文上方`;
    } catch (error) { if (token === generation) status.textContent = error.message || "翻译失败，请稍后重试。"; }
    finally { busy = false; full.disabled = selected.disabled = false; }
  }
  messenger.runtime.onMessage.addListener(message => {
    if (message?.type === "mail-command") {
      setCollapsed(false);
      if (message.command === "restore") restore();
      else if (message.command === "full") void run(false);
      else if (message.command === "selection") void run(true);
      return Promise.resolve({ ok: true });
    }
  });
})();
