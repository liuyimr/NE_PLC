#!/usr/bin/env node
/**
 * scripts/check.js  提交前 / CI 的统一校验
 *
 * 五道关卡：
 *   1. 所有模块语法通过
 *   2. src/ 下的模块与 build.js 的 ORDER 一一对应（防止加了文件忘了打包）
 *   3. 内核自检 57+ 条全部通过
 *   4. NE_PLC.html 与 src/ 一致（防止改了源码没重新构建）
 *   5. 产物没有任何外部链接（离线保证）
 *
 * 用法：node scripts/check.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const OUT = path.join(ROOT, 'NE_PLC.html');
const MAX_KB = 1500;

let failed = 0;
function pass(name, extra) {
  console.log(`  PASS  ${name}${extra ? '  ' + extra : ''}`);
}
function fail(name, detail) {
  failed++;
  console.log(`  FAIL  ${name}`);
  if (detail) console.log(`        ${detail}`);
}

console.log('');
console.log('  NE_PLC 提交校验');
console.log('  ────────────────────────────────────────────');

/* ---------- 1. 语法 ---------- */
const jsFiles = fs.readdirSync(SRC).filter(function (f) { return f.endsWith('.js'); }).sort();
for (const f of jsFiles) {
  const code = fs.readFileSync(path.join(SRC, f), 'utf8');
  try {
    new vm.Script(code, { filename: f });
    pass('语法 ' + f);
  } catch (e) {
    fail('语法 ' + f, e.message);
  }
}

/* ---------- 2. 模块清单 ---------- */
const { ORDER } = require(path.join(ROOT, 'build.js'));
const missing = jsFiles.filter(function (f) { return ORDER.indexOf(f) < 0; });
const ghost = ORDER.filter(function (f) { return jsFiles.indexOf(f) < 0; });
if (!missing.length && !ghost.length) {
  pass('模块清单一致', jsFiles.length + ' 个模块');
} else {
  fail('模块清单与 build.js ORDER 不一致',
    (missing.length ? '未登记：' + missing.join(', ') + '；' : '') +
    (ghost.length ? '文件不存在：' + ghost.join(', ') : ''));
}

/* ---------- 3. 内核自检 ---------- */
const before = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : null;
try {
  const out = execFileSync(process.execPath, [path.join(ROOT, 'test-node.js')], {
    cwd: ROOT, encoding: 'utf8'
  });
  const m = out.match(/(\d+)\s*\/\s*(\d+)\s*通过/);
  if (m && m[1] === m[2]) {
    pass('内核自检', m[1] + ' / ' + m[2] + ' 通过');
  } else {
    fail('内核自检', (m ? m[0] : '输出无法解析') + '\n' + out.split('\n').filter(function (l) { return l.indexOf('FAIL') >= 0; }).join('\n'));
  }
} catch (e) {
  const out = (e.stdout || '') + (e.stderr || '');
  fail('内核自检', out.split('\n').filter(function (l) { return /FAIL|Error/.test(l); }).join('\n') || e.message);
}

/* ---------- 4. 产物与源码一致 ---------- */
try {
  const { build } = require(path.join(ROOT, 'build.js'));
  const log = console.log;
  console.log = function () { };                 /* 静默 build 的表格 */
  const res = build();
  console.log = log;

  if (before === null) {
    fail('产物存在性', 'NE_PLC.html 不存在，请先提交构建产物');
  } else if (before !== res.html) {
    fail('产物与源码一致', 'NE_PLC.html 不是最新构建，请运行 node build.js 后一起提交');
  } else {
    pass('产物与源码一致', res.kb + ' KB');
  }

  /* ---------- 5. 离线保证 ----------
     只查会“加载”外部资源的标签。<a href> 是普通链接，不影响离线。 */
  const ext = res.html.match(/<(?:script|link|img|iframe|source)\b[^>]*(?:src|href)\s*=\s*["']https?:\/\/[^"']+/gi) || [];
  if (ext.length) {
    fail('无外部资源依赖', ext.slice(0, 3).join(' ; '));
  } else {
    pass('无外部资源依赖', '单文件可离线运行');
  }

  const kb = parseFloat(res.kb);
  if (kb > MAX_KB) {
    fail('体积上限', kb + ' KB 超过 ' + MAX_KB + ' KB');
  } else {
    pass('体积上限', kb + ' KB / ' + MAX_KB + ' KB');
  }
} catch (e) {
  fail('构建校验', e.stack || e.message);
}

console.log('  ────────────────────────────────────────────');
if (failed) {
  console.log(`  ${failed} 项失败，不能提交` + '\n');
  process.exit(1);
}
console.log('  全部通过' + '\n');
