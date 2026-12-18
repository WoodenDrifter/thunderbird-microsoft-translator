(() => {
  if (globalThis.__msMailTranslator) return;
  globalThis.__msMailTranslator = true;
  let generation = 0;
  let busy = false;
  const translations = new Map();
  const host = document.createElement("div");
  host.setAttribute("data-ms-mail-ui", "true");
  const shadow = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = `:host{all:initial!important;display:block!important;position:sticky!important;top:0!important;z-index:2147483647!important}section{font:13px/1.5 system-ui,sans-serif;background:#f0f6ff;color:#17365d;border:1px solid #b9d1f2;border-radius:8px;padding:10px 12px;margin:8px;box-shadow:0 2px 8px #0001}button{font:inherit;border:1px solid #a6bfdf;border-radius:5px;background:white;color:#17365d;padding:5px 10px;margin:3px;cursor:pointer}button:disabled{opacity:.55;cursor:wait}strong{margin-right:10px}p{margin:7px 3px 0;white-space:pre-wrap;overflow-wrap:anywhere;max-height:260px;overflow:auto}small{display:block;color:#52657c;margin:5px 3px}`;
  const bar = document.createElement("section");
  const title = document.createElement("strong"); title.textContent = "微软双语翻译";
  bar.append(title);
  function button(label, handler) {
    const el = document.createElement("button"); el.textContent = label; el.addEventListener("click", handler); bar.append(el); return el;
  }
  const full = button("翻译全文", () => run(false));
  const selected = button("翻译选中", () => run(true));
  button("恢复原文", restore);
  button("设置", () => messenger.runtime.sendMessage({ type: "open-options" }).catch(() => {}));
  button("收起", () => { host.hidden = true; host.style.setProperty("display", "none", "important"); });
  const hint = document.createElement("small"); hint.textContent = "点击翻译才会将正文或选中文字发送给微软。邮件原件不变。";
  const status = document.createElement("p"); status.setAttribute("role", "status");
  bar.append(hint, status); shadow.append(style, bar);
  (document.body || document.documentElement).prepend(host);
  // Buttons must not collapse the selection before it can be read.
  bar.addEventListener("mousedown", event => { if (event.target.tagName === "BUTTON") event.preventDefault(); });
  function restore() {
    generation++;
    for (const el of translations.values()) el.remove();
    translations.clear(); status.textContent = "已恢复原文。";
  }
  function segments() {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent || !node.textContent.trim() || !/\p{L}/u.test(node.textContent) || parent.closest("[data-ms-mail-ui], [data-ms-mail-translation],script,style,noscript,svg,textarea,input,select,code,[hidden]")) return NodeFilter.FILTER_REJECT;
        const computed = getComputedStyle(parent);
        return computed.display === "none" || computed.visibility === "hidden" || !parent.getClientRects().length ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      }
    });
    const groups = new Map();
    let node;
    while ((node = walker.nextNode())) {
      let block = node.parentElement;
      while (block.parentElement && block !== document.body && !["block", "list-item", "table-cell", "flex", "grid"].includes(getComputedStyle(block).display)) block = block.parentElement;
      if (!groups.has(block)) groups.set(block, []);
      groups.get(block).push(node.textContent);
    }
    return [...groups].map(([anchor, texts]) => ({ anchor, text: texts.join("").trim() })).filter(p => p.text && !translations.has(p.anchor));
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
      items.forEach((item, i) => {
        if (!item.anchor.isConnected) return;
        const el = document.createElement("span");
        el.setAttribute("data-ms-mail-translation", "true");
        el.lang = result.target;
        const inner = el.attachShadow({ mode: "closed" });
        const css = document.createElement("style");
        css.textContent = ":host{display:block!important;margin:6px 0 10px!important}div{font:15px/1.7 system-ui,sans-serif;white-space:pre-wrap;overflow-wrap:anywhere;color:#195a9c;background:#edf5ff;border-left:3px solid #528dd2;padding:7px 11px;text-align:start}";
        const text = document.createElement("div"); text.textContent = result.texts[i];
        inner.append(css, text); item.anchor.append(el); translations.set(item.anchor, el);
      });
      status.textContent = `已翻译 ${items.length} 段 · 原文保留在译文上方`;
    } catch (error) { if (token === generation) status.textContent = error.message || "翻译失败，请稍后重试。"; }
    finally { busy = false; full.disabled = selected.disabled = false; }
  }
  messenger.runtime.onMessage.addListener(message => {
    if (message?.type === "mail-command") {
      host.hidden = false; host.style.setProperty("display", "block", "important");
      if (message.command === "restore") restore();
      else if (message.command === "full") void run(false);
      else if (message.command === "selection") void run(true);
      return Promise.resolve({ ok: true });
    }
  });
})();
