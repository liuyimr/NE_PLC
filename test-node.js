/**
 * test-node.js  内核自检（不开浏览器）
 * 用法：node test-node.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const noop = function () {};
const fakeEl = function () {
  return {
    style: {}, textContent: '', innerHTML: '', className: '',
    appendChild: noop, querySelectorAll: function () { return []; },
    querySelector: function () { return null; },
    addEventListener: noop, setAttribute: noop, getAttribute: function () { return null; }
  };
};

const sandbox = {
  console: console,
  setTimeout: setTimeout,
  clearTimeout: clearTimeout,
  setInterval: setInterval,
  clearInterval: clearInterval,
  performance: { now: function () { return Number(process.hrtime.bigint() / 1000n) / 1000; } },
  requestAnimationFrame: noop,
  localStorage: { getItem: function () { return null; }, setItem: noop },
  document: {
    createElement: fakeEl,
    getElementById: function () { return null; },
    querySelectorAll: function () { return []; },
    querySelector: function () { return null; },
    addEventListener: noop,
    head: { appendChild: noop },
    body: { appendChild: noop }
  },
  Blob: class { constructor() { } },
  URL: { createObjectURL: function () { return ''; }, revokeObjectURL: noop },
  FileReader: class { },
  location: { reload: noop }
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
sandbox.window.NE = {};
sandbox.NE = sandbox.window.NE;
sandbox.window.addEventListener = noop;

vm.createContext(sandbox);

const files = ['10-core.js', '20-isa.js', '30-lad-model.js', '40-lad-editor.js', '50-net.js', '95-selftest.js'];
for (const f of files) {
  const code = fs.readFileSync(path.join(__dirname, 'src', f), 'utf8');
  try {
    vm.runInContext(code, sandbox, { filename: f });
  } catch (e) {
    console.error(`[加载失败] ${f}: ${e.message}`);
    process.exit(1);
  }
}

const NE = sandbox.NE;
const results = NE.runTests();

let pass = 0;
const t0 = Date.now();
for (const r of results) {
  if (r.ok) {
    pass++;
    console.log(`  PASS  ${r.id}  ${r.name}`);
  } else {
    console.log(`  FAIL  ${r.id}  ${r.name}`);
    console.log(`        ${r.msg}`);
  }
}

const ms = Date.now() - t0;
console.log('');
console.log(`  ${pass} / ${results.length} 通过，用时 ${ms} ms`);
console.log('');

process.exit(pass === results.length ? 0 : 1);
