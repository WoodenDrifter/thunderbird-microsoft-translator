document.getElementById("options").onclick = () => messenger.runtime.openOptionsPage();
messenger.storage.local.get("settings").then(value => { document.documentElement.dataset.theme = value.settings?.theme || "auto"; });
for (const button of document.querySelectorAll("[data-command]")) {
  button.onclick = async () => {
    try {
      const [tab] = await messenger.tabs.query({ active: true, currentWindow: true });
      if (!tab) throw new Error("请先打开一封邮件。");
      // Also handles mail already open when the add-on was installed.
      await messenger.tabs.executeScript(tab.id, { file: "translator.js" });
      await messenger.tabs.executeScript(tab.id, { file: "content.js" });
      await messenger.tabs.sendMessage(tab.id, { type: "mail-command", command: button.dataset.command });
      window.close();
    } catch (_) { document.getElementById("status").textContent = "请先打开一封邮件；如果刚安装插件，请重新点开邮件后再试。"; }
  };
}
