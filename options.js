const form = document.getElementById("settings");
for (const [value, label] of Object.entries(MailTranslator.languages)) {
  const option = document.createElement("option"); option.value = value; option.textContent = label; document.getElementById("target").append(option);
}
function update() { document.getElementById("azure").hidden = form.elements.provider.value !== "azure"; }
document.getElementById("provider").onchange = update;
(async () => {
  try {
    const cfg = MailTranslator.settings((await messenger.storage.local.get("settings")).settings);
    for (const [key, value] of Object.entries(cfg)) form.elements[key].value = value;
    update();
  } catch (_) { document.getElementById("status").textContent = "读取设置失败，请重新打开此页面。"; }
})();
form.onsubmit = async event => {
  event.preventDefault();
  const cfg = MailTranslator.settings(Object.fromEntries(["provider", "target", "key", "region"].map(k => [k, form.elements[k].value])));
  if (cfg.provider === "azure" && !cfg.key) { document.getElementById("status").textContent = "请填写 Azure 翻译密钥。"; return; }
  try { await messenger.storage.local.set({ settings: cfg }); document.getElementById("status").textContent = "已保存。恢复原文后重新翻译即可使用新设置。"; }
  catch (_) { document.getElementById("status").textContent = "保存失败，请重试。"; }
};
