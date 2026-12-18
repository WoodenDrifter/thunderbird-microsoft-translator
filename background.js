const registration = messenger.messageDisplayScripts.register({ js: [{ file: "translator.js" }, { file: "content.js" }] });
registration.catch(console.error);
// Serialize requests so separate mail tabs cannot flood the service.
let queue = Promise.resolve();
messenger.runtime.onMessage.addListener((message, sender) => {
  if (sender.id === messenger.runtime.id && message?.type === "open-options") return messenger.runtime.openOptionsPage();
  if (sender.id !== messenger.runtime.id || message?.type !== "translate") return;
  const job = queue.then(async () => {
    try {
      const cfg = MailTranslator.settings((await messenger.storage.local.get("settings")).settings);
      return { texts: await MailTranslator.translate(message.texts, cfg), target: cfg.target };
    } catch (error) { return { error: error.message || "翻译失败，请检查网络。" }; }
  });
  queue = job.catch(() => {});
  return job;
});
