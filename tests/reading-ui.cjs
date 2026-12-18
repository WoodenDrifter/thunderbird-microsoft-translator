// Synthetic mail only; isolated headless browser, mocked API, no user profile.
// Run with PLAYWRIGHT_MODULE pointing to an installed playwright package.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
(async () => {
  const browser = await chromium.launch({channel:'chrome', headless:true});
  try {
    const page = await browser.newPage();
    await page.setContent('<body><p>Hello <b>bold world</b> with a <a href="https://example.com">link</a>.</p><div>First line<br>Second line</div><pre id="long"></pre><code>skip code</code></body>');
    await page.evaluate(() => {
      document.getElementById('long').textContent = 'Long synthetic sentence. '.repeat(90) + '\nAnother line.';
      globalThis.calls = [];
      globalThis.commandListener = null;
      globalThis.changeListener = null;
      globalThis.cfg = { theme:'dark' };
      globalThis.messenger = {
        storage:{local:{get:async()=>({settings:globalThis.cfg})},onChanged:{addListener:fn=>globalThis.changeListener=fn}},
        runtime:{onMessage:{addListener:fn=>globalThis.commandListener=fn},sendMessage:async message=>{
          calls.push(message);
          return {texts:message.texts.map(text=>'译文 '+text),target:'zh-Hans'};
        }}
      };
      globalThis.testShadows = [];
      const original = Element.prototype.attachShadow;
      Element.prototype.attachShadow = function(options) { const shadow=original.call(this, options); testShadows.push(shadow); return shadow; };
    });
    await page.addScriptTag({content:fs.readFileSync(path.join(root,'translator.js'),'utf8')});
    await page.addScriptTag({content:fs.readFileSync(path.join(root,'content.js'),'utf8')});
    await page.evaluate(() => globalThis.commandListener({type:'mail-command',command:'full'}));
    await page.waitForFunction(() => testShadows[0].querySelector('[role=status]').textContent.startsWith('已翻译'));
    const result = await page.evaluate(() => ({
      texts:calls[0].texts, count:document.querySelectorAll('[data-ms-mail-translation]').length,
      bold:document.querySelector('b').textContent, link:document.querySelector('a').href,
      bg:getComputedStyle(testShadows[0].querySelector('section')).backgroundColor,
      translationBG:getComputedStyle(testShadows[1].querySelector('div')).backgroundColor
    }));
    assert.ok(result.texts.includes('Hello bold world with a link.'));
    assert.ok(result.texts.includes('First line') && result.texts.includes('Second line'));
    assert.ok(result.texts.length > 7);
    assert.ok(result.texts.every(text=>text.length <= 450 && !text.includes('skip code')));
    assert.equal(result.count,result.texts.length);
    assert.equal(result.bold,'bold world');
    assert.equal(result.link,'https://example.com/');
    assert.equal(result.bg,'rgb(32, 43, 59)');
    assert.equal(result.translationBG,'rgb(37, 53, 74)');
    await page.evaluate(() => [...testShadows[0].querySelectorAll('button')].find(b=>b.textContent==='收起').click());
    assert.equal(await page.evaluate(()=>[...testShadows[0].querySelectorAll('button')].filter(b=>getComputedStyle(b).display!=='none').map(b=>b.textContent).join()),'翻译 ▾');
    await page.evaluate(() => [...testShadows[0].querySelectorAll('button')].find(b=>b.textContent==='翻译 ▾').click());
    assert.ok(await page.evaluate(()=>[...testShadows[0].querySelectorAll('button')].filter(b=>getComputedStyle(b).display!=='none').length > 1));
    await page.evaluate(() => commandListener({type:'mail-command',command:'full'}));
    assert.equal(await page.evaluate(()=>calls.length),1);
    await page.evaluate(() => commandListener({type:'mail-command',command:'restore'}));
    assert.equal(await page.locator('[data-ms-mail-translation]').count(),0);
    assert.equal(await page.locator('b').textContent(),'bold world');
    await page.evaluate(() => commandListener({type:'mail-command',command:'full'}));
    await page.waitForFunction(() => testShadows[0].querySelector('[role=status]').textContent.startsWith('已翻译'));
    assert.equal(await page.evaluate(()=>calls.length),2);
    console.log('READING_UI_OK: inline markup, BR/newline splitting, bounded paragraphs, collapse/expand, dark colors, restore/retranslate');
    const options = await browser.newPage();
    await options.setContent(fs.readFileSync(path.join(root,'options.html'),'utf8').replace(/<script[^>]*><\/script>/g,''));
    await options.addStyleTag({content:fs.readFileSync(path.join(root,'ui.css'),'utf8')});
    await options.evaluate(() => {
      globalThis.saved = {settings:{provider:'azure',key:'dummy-azure-key',theme:'dark'}};
      globalThis.requested = [];
      globalThis.messenger = {
        storage:{local:{get:async()=>saved,set:async value=>{saved=value;}}},
        permissions:{request:async permission=>{requested.push(permission);return true;}}
      };
    });
    await options.addScriptTag({content:fs.readFileSync(path.join(root,'translator.js'),'utf8')});
    await options.addScriptTag({content:fs.readFileSync(path.join(root,'options.js'),'utf8')});
    await options.waitForFunction(()=>document.getElementById('key').value==='dummy-azure-key');
    await options.selectOption('#category','llm');
    assert.equal(await options.locator('#key').inputValue(),'');
    await options.fill('#endpoint','http://localhost:1234/v1/chat/completions');
    await options.fill('#model','dummy-model');
    await options.fill('#key','dummy-llm-key');
    await options.locator('button[type=submit]').click();
    await options.waitForFunction(()=>document.getElementById('status').textContent.startsWith('已保存'));
    assert.equal(await options.evaluate(()=>saved.settings.provider),'llm');
    assert.equal(await options.evaluate(()=>saved.profiles.azure.key),'dummy-azure-key');
    assert.equal(await options.evaluate(()=>requested[0].origins[0]),'http://localhost/*');
    assert.equal(await options.evaluate(()=>getComputedStyle(document.documentElement).backgroundColor),'rgb(21, 29, 41)');
    await options.selectOption('#category','translation');
    await options.selectOption('#provider','azure');
    assert.equal(await options.locator('#key').inputValue(),'dummy-azure-key');
    await options.selectOption('#theme','light');
    assert.equal(await options.evaluate(()=>getComputedStyle(document.documentElement).backgroundColor),'rgb(244, 247, 251)');
    console.log('SETTINGS_UI_OK: service categories, isolated credentials, host permission, saved LLM config, light/dark theme');
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
