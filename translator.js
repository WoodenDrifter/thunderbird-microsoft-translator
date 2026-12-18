/* Independent implementation using Microsoft's translation protocols. */
(function (root) {
  const defaults = { provider: "edge", target: "zh-Hans", key: "", region: "" };
  const languages = { "zh-Hans": "简体中文", "zh-Hant": "繁體中文", en: "英语", ja: "日语", ko: "韩语", fr: "法语", de: "德语", es: "西班牙语", ru: "俄语", pt: "葡萄牙语" };
  function settings(value = {}) {
    return {
      provider: value.provider === "azure" ? "azure" : "edge",
      target: Object.hasOwn(languages, value.target) ? value.target : defaults.target,
      key: typeof value.key === "string" ? value.key.trim() : "",
      region: typeof value.region === "string" ? value.region.trim() : ""
    };
  }
  function chunks(text, limit = 3500) {
    const result = [];
    let part = "";
    for (const char of text) {
      if (part.length + char.length > limit) { result.push(part); part = ""; }
      part += char;
    }
    if (part) result.push(part);
    return result;
  }
  async function translate(texts, config, fetcher = root.fetch.bind(root)) {
    const cfg = settings(config);
    if (!Array.isArray(texts) || !texts.length || texts.length > 2000 || texts.some(t => typeof t !== "string") || texts.reduce((n, t) => n + t.length, 0) > 250000) {
      throw new Error("邮件过长或内容无效，请选中一部分文字后翻译（单次最多 25 万字符）。");
    }
    if (cfg.provider === "azure" && !cfg.key) throw new Error("请先在设置中填写 Azure 翻译密钥。");
    const parts = texts.flatMap((text, index) => chunks(text).map(text => ({ text, index })));
    const result = texts.map(() => "");
    for (let start = 0; start < parts.length;) {
      const batch = [];
      let size = 0;
      while (start < parts.length && batch.length < 40 && size + parts[start].text.length <= 12000) {
        const part = parts[start++]; batch.push(part); size += part.text.length;
      }
      const azure = cfg.provider === "azure";
      const url = new URL(azure ? "https://api.cognitive.microsofttranslator.com/translate" : "https://edge.microsoft.com/translate/translatetext");
      url.searchParams.set("to", cfg.target);
      if (azure) url.searchParams.set("api-version", "3.0");
      else { url.searchParams.set("from", ""); url.searchParams.set("isEnterpriseClient", "false"); }
      const headers = { "Content-Type": "application/json" };
      if (azure) {
        headers["Ocp-Apim-Subscription-Key"] = cfg.key;
        if (cfg.region) headers["Ocp-Apim-Subscription-Region"] = cfg.region;
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30000);
      try {
        const response = await fetcher(url.href, {
          method: "POST", headers, credentials: "omit", redirect: "error", signal: controller.signal,
          body: JSON.stringify(batch.map(p => azure ? { Text: p.text } : p.text))
        });
        if (!response.ok) throw new Error(response.status === 429 ? "微软暂时限制请求频率，请稍后重试。" : `微软翻译请求失败（HTTP ${response.status}），请检查网络或 Azure 配置。`);
        const data = await response.json();
        if (!Array.isArray(data) || data.length !== batch.length || data.some(p => typeof p?.translations?.[0]?.text !== "string")) throw new Error("微软返回了无法识别的翻译结果，请稍后重试。");
        data.forEach((item, i) => { result[batch[i].index] += item.translations[0].text; });
      } catch (error) {
        if (error.name === "AbortError") throw new Error("翻译请求超过 30 秒，请检查网络后重试。");
        throw error;
      } finally { clearTimeout(timer); }
    }
    return result;
  }
  root.MailTranslator = { defaults, languages, settings, chunks, translate };
  if (typeof module !== "undefined") module.exports = root.MailTranslator;
})(globalThis);
