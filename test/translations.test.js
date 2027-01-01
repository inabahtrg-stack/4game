const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (dir) => fs.readdirSync(path.join(__dirname, dir))
  .filter((f) => /\.jsx?$/.test(f)).map((f) => fs.readFileSync(path.join(__dirname, dir, f), 'utf8')).join('\n');

test('every text in the website and from the server is translated', () => {
  const ms = require('../admin/src/ms.json');
  const web = [...read('../admin/src').matchAll(/tr\('((?:[^'\\]|\\.)*)'/g)].map((m) => m[1]);
  const server = [...read('../src').matchAll(/(?:fail\(\d+, |error: |return |\}, )'([A-Z][^']*[.])'/g)].map((m) => m[1]);
  assert.ok(web.length > 200 && server.length > 40);
  assert.deepEqual([...web, ...server].filter((t) => !ms[t]), []);
});
