const test = require('node:test');
const assert = require('node:assert');
const { useCachedUsage } = require('../../lib/usage-cache');

const now = 1_000_000;
const at = (msAgo) => ({ at: now - msAgo, result: {} });

test('평소엔 Claude 를 60초 동안 캐시로 답한다', () => {
  assert.strictEqual(useCachedUsage('claude', at(59999), false, now), true);
  assert.strictEqual(useCachedUsage('claude', at(60000), false, now), false);
});

test('force 면 10초 안만 캐시로 답한다', () => {
  assert.strictEqual(useCachedUsage('claude', at(9999), true, now), true);
  assert.strictEqual(useCachedUsage('claude', at(10000), true, now), false);
  assert.strictEqual(useCachedUsage('claude', at(30000), true, now), false);
});

test('캐시가 없거나 Claude 가 아니면 새로 본다', () => {
  assert.strictEqual(useCachedUsage('claude', undefined, false, now), false);
  assert.strictEqual(useCachedUsage('codex', at(0), false, now), false);
});
