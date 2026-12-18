// All fixtures are synthetic. "secret" is a dummy value, never a real credential.
// These tests use mocked HTTP responses and never read mail or user profiles.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { translate, chunks, settings } = require('../translator.js');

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
