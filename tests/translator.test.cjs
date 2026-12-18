// All fixtures are synthetic. "secret" is a dummy value, never a real credential.
// These tests use mocked HTTP responses and never read mail or user profiles.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { translate, chunks, settings } = require('../translator.js');
const { splitParagraph, endpoint } = require('../translator.js');

test('paragraph offsets preserve newlines and split long lines without breaking emoji', () => {
  const text = 'First line.\r\nSecond line.\n\n' + 'A sentence with emoji 😀. '.repeat(90);
  const parts = splitParagraph(text);
  assert.equal(parts.map(p => text.slice(p.start, p.end)).join(''), text);
  assert.ok(parts.length > 5);
  assert.ok(parts.every(p => p.end - p.start <= 450 && !/[\uD800-\uDBFF]$/.test(text.slice(p.start,p.end))));
  assert.equal(text.slice(parts[0].start,parts[0].end), 'First line.\r\n');
});

test('custom endpoints reject credentials, query secrets and nonlocal insecure HTTP', () => {
  for (const value of ['http://example.com/api','https://user:pass@example.com/api','https://example.com/api?key=dummy','file:///tmp/api']) assert.throws(() => endpoint({provider:'llm',endpoint:value}));
  assert.equal(endpoint({provider:'llm',endpoint:'http://localhost:1234/v1/chat/completions'}).port,'1234');
});

test('LLM sends OpenAI compatible messages and treats source as user data', async () => {
  const result = await translate(['Synthetic example only'], {provider:'llm',model:'dummy-model',key:'dummy-key',endpoint:'https://example.com/v1/chat/completions'}, async (url, request) => {
    assert.equal(url,'https://example.com/v1/chat/completions');
    assert.equal(request.headers.Authorization,'Bearer dummy-key');
    assert.equal(request.redirect,'error');
    const body = JSON.parse(request.body);
    assert.equal(body.model,'dummy-model');
    assert.equal(body.messages[1].content,'Synthetic example only');
    assert.equal(body.messages[1].role,'user');
    return {ok:true,json:async()=>({choices:[{message:{content:'人工示例'}}]})};
  });
  assert.deepEqual(result,['人工示例']);
});

test('NiuTrans uses POST form with language mapping and validates response', async () => {
  const result = await translate(['Hello'], {provider:'niutrans',key:'dummy-key'}, async (url, request) => {
    assert.equal(new URL(url).hostname,'api.niutrans.com');
    const body = new URLSearchParams(request.body);
    assert.equal(body.get('src_text'),'Hello');
    assert.equal(body.get('apikey'),'dummy-key');
    assert.equal(body.get('to'),'zh');
    return {ok:true,json:async()=>({tgt_text:'你好'})};
  });
  assert.deepEqual(result,['你好']);
  await assert.rejects(translate(['Hello'],{provider:'niutrans',key:'dummy-key'},async()=>({ok:true,json:async()=>({error_msg:'dummy-key'})})),/有效译文/);
});

test('custom API failures never echo provider body or credentials', async () => {
  await assert.rejects(translate(['Hello'],{provider:'llm',model:'dummy',key:'dummy-key'},async()=>{throw new Error('dummy-key');}), error => !error.message.includes('dummy-key'));
});

test('long text chunks preserve surrogate pairs and reconstruct original', () => {
  const text = '😀Hello world\n'.repeat(1000);
  const parts = chunks(text);
  assert.equal(parts.join(''), text);
  assert.ok(parts.every(p => p.length <= 3500 && !/[\uD800-\uDBFF]$/.test(p)));
});

test('batching stays within bounds and preserves input order', async () => {
  const texts = ['A'.repeat(25001), 'B'.repeat(10000), 'C'];
  let requests = 0;
  const results = await translate(texts, {}, async (url, request) => {
    requests++;
    assert.equal(new URL(url).hostname, 'edge.microsoft.com');
    assert.equal(request.credentials, 'omit');
    const body = JSON.parse(request.body);
    assert.ok(body.length <= 40);
    assert.ok(body.reduce((n, t) => n + t.length, 0) <= 12000);
    return { ok: true, json: async () => body.map(text => ({ translations: [{ text }] })) };
  });
  assert.deepEqual(results, texts);
  assert.ok(requests > 1);
});

test('Azure uses official endpoint, object body and credentials only as headers', async () => {
  await translate(['Hello'], { provider:'azure', key:'secret', region:'eastasia', target:'ja' }, async (url, request) => {
    assert.equal(new URL(url).hostname, 'api.cognitive.microsofttranslator.com');
    assert.equal(new URL(url).searchParams.get('api-version'), '3.0');
    assert.ok(!url.includes('secret'));
    assert.equal(request.headers['Ocp-Apim-Subscription-Key'], 'secret');
    assert.equal(request.headers['Ocp-Apim-Subscription-Region'], 'eastasia');
    assert.deepEqual(JSON.parse(request.body), [{ Text:'Hello' }]);
    return { ok:true, json:async () => [{ translations:[{text:'こんにちは'}] }] };
  });
});

test('invalid input and missing key fail before any network request', async () => {
  const network = () => { throw new Error('unexpected network request'); };
  await assert.rejects(translate(['A'.repeat(250001)], {}, network), /25 万/);
  await assert.rejects(translate(['Hello'], {provider:'azure'}, network), /密钥/);
  await assert.rejects(translate([null], {}, network), /无效/);
  assert.equal(settings({ target:'invalid' }).target, 'zh-Hans');
});

test('rate limits, invalid responses and timeouts produce usable errors', async () => {
  await assert.rejects(translate(['Hello'], {}, async () => ({ok:false,status:429})), /频率/);
  await assert.rejects(translate(['Hello'], {}, async () => ({ok:true,json:async()=>[]})), /无法识别/);
  await assert.rejects(translate(['Hello'], {}, async () => { const e = new Error(); e.name='AbortError'; throw e; }), /30 秒/);
});
