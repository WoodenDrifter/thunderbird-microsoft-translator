const form = document.getElementById("settings");
for (const [value, label] of Object.entries(MailTranslator.languages)) {
  const option = document.createElement("option"); option.value = value; option.textContent = label; document.getElementById("target").append(option);
}
const fields = ["provider", "target", "key", "region", "theme", "endpoint", "model", "prompt"];
const profiles = {};
let activeProvider = "edge";
function remember() {
  profiles[activeProvider] = Object.fromEntries(["key", "region", "endpoint", "model", "prompt"].map(k => [k, form.elements[k].value]));
}
function update() {
  const provider = form.elements.provider.value;
  if (provider !== activeProvider) {
    remember(); activeProvider = provider;
    for (const key of ["key", "region", "endpoint", "model", "prompt"]) form.elements[key].value = profiles[provider]?.[key] || "";
  }
  document.getElementById("category").value = provider === "llm" ? "llm" : "translation";
  for (const [id, visible] of Object.entries({ azure:provider === "azure", llm:provider === "llm", "provider-row":provider !== "llm", "edge-note":provider === "edge", "niutrans-note":provider === "niutrans", "key-row":provider !== "edge", "endpoint-row":["llm", "niutrans"].includes(provider) })) document.getElementById(id).hidden = !visible;
  form.elements.endpoint.placeholder = provider === "niutrans" ? "https://api.niutrans.com/NiuTransServer/translation" : "https://api.openai.com/v1/chat/completions";
  document.documentElement.dataset.theme = form.elements.theme.value;
}
document.getElementById("provider").onchange = update;
document.getElementById("theme").onchange = update;
document.getElementById("category").onchange = () => { form.elements.provider.value = form.elements.category.value === "llm" ? "llm" : "edge"; update(); };
(async () => {
  try {
    const stored = await messenger.storage.local.get(["settings", "profiles"]);
    Object.assign(profiles, stored.profiles || {});
    const cfg = MailTranslator.settings(stored.settings);
    activeProvider = cfg.provider;
    for (const key of fields) form.elements[key].value = cfg[key];
    update();
  } catch (_) { document.getElementById("status").textContent = "读取设置失败，请重新打开此页面。"; }
})();
form.onsubmit = async event => {
  event.preventDefault();
  const cfg = MailTranslator.settings(Object.fromEntries(fields.map(k => [k, form.elements[k].value])));
  if (["azure", "niutrans"].includes(cfg.provider) && !cfg.key) { document.getElementById("status").textContent = "请填写翻译服务的 API 密钥。"; return; }
  if (cfg.provider === "llm" && !cfg.model) { document.getElementById("status").textContent = "请填写模型名称。"; return; }
  try {
    if (["llm", "niutrans"].includes(cfg.provider)) {
      const url = MailTranslator.endpoint(cfg);
      const granted = await messenger.permissions.request({ origins: [`${url.protocol}//${url.hostname}/*`] });
      if (!granted) { document.getElementById("status").textContent = "未获得端点访问权限，设置未保存。"; return; }
    }
    remember();
    await messenger.storage.local.set({ settings: cfg, profiles });
    document.getElementById("status").textContent = "已保存。恢复原文后重新翻译即可使用新设置。";
  } catch (error) { document.getElementById("status").textContent = error.message?.startsWith("API 端点") ? error.message : "保存失败，请检查端点格式和权限后重试。"; }
};
