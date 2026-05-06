import assert from 'node:assert/strict';
import { deterministicExtract, rankUrls } from '../enrichPipeline';

(() => {
  const urls = rankUrls('https://example.com', [
    'https://example.com/about',
    'https://example.com/classes',
    'https://example.com/pricing',
  ]);
  assert.equal(urls[0], 'https://example.com/classes');
})();

(() => {
  const text = 'Email hello@gym.com Phone 0207 123 1234 We run beginner fundamentals and no-gi classes';
  const rows = deterministicExtract(text, 'https://example.com/classes', 'abc');
  assert.ok(rows.some((r) => r.fieldName === 'contact_email'));
  assert.ok(rows.some((r) => r.fieldName === 'beginner'));
})();

console.log('enrichPipeline tests passed');
