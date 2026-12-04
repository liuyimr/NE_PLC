/**
 * NE_PLC 构建脚本
 * 把 src/ 下的模块按顺序拼进 00-shell.html，输出单文件 NE_PLC.html
 * 用法：node build.js
 * 无第三方依赖。
 */
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const SRC = path.join(ROOT, 'src');
const OUT = path.join(ROOT, 'NE_PLC.html');

/**
 * 打包顺序。顺序有依赖：核心 → 指令集 → 梯形图模型 → 编辑器 → 网络 → HMI → 实验 → 自检 → 装配。
 * scripts/check.js 会核对这个数组和 src/ 下的实际文件是否一一对应，
 * 加了新模块却忘了登记，CI 会直接失败。
 */
const ORDER = [
  '06-mobile.js',
  '10-core.js',
  '20-isa.js',
  '30-lad-model.js',
  '40-lad-editor.js',
  '50-net.js',
  '60-hmi.js',
  '70-labs.js',
  '95-selftest.js',
  '90-app.js',
];

/* 兼容层单独打包：注入在主程序之前的独立 <script> 里。
   主程序含 ES6 语法，在 Chromium 45 以下会整包解析失败；
   兼容层是纯 ES5，即使主程序挂了也能弹出"浏览器过旧"提示。 */
const COMPAT_FILE = '05-compat.js';

function read(p) {
  if (!fs.existsSync(p)) {
    console.error(`[build] 缺少文件: ${path.relative(ROOT, p)}`);
    process.exit(1);
  }
  return fs.readFileSync(p, 'utf8');
}

function build() {
  let shell = read(path.join(SRC, '00-shell.html'));

  let bundle = '';
  let totalLines = 0;
  const table = [];

  for (const f of ORDER) {
    const code = read(path.join(SRC, f));
    const lines = code.split('\n').length;
    totalLines += lines;
    table.push({ file: f, kb: (Buffer.byteLength(code, 'utf8') / 1024).toFixed(1), lines });
    bundle += `\n/* ===== ${f} ===== */\n` + code + '\n';
  }

  const script = '<script>\n' + bundle + '</script>';
  const compatScript = '<script>\n/* ===== 05-compat.js（独立加载） ===== */\n'
    + read(path.join(SRC, COMPAT_FILE)) + '\n</script>';
  if (!shell.includes('<!--INJECT_JS-->') || !shell.includes('<!--INJECT_COMPAT-->')) {
    console.error('[build] 00-shell.html 中找不到 <!--INJECT_JS--> / <!--INJECT_COMPAT--> 占位符');
    process.exit(1);
  }
  const html = shell
    .replace('<!--INJECT_COMPAT-->', compatScript)
    .replace('<!--INJECT_JS-->', script);
  fs.writeFileSync(OUT, html, 'utf8');

  const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
  console.log('');
  console.log('  NE_PLC 构建完成');
  console.log('  ─────────────────────────────────');
  for (const t of table) {
    console.log(`  ${t.file.padEnd(18)} ${String(t.kb).padStart(7)} KB  ${String(t.lines).padStart(5)} 行`);
  }
  console.log('  ─────────────────────────────────');
  console.log(`  ${'合计'.padEnd(18)} ${String(kb).padStart(7)} KB  ${String(totalLines).padStart(5)} 行`);
  console.log(`  输出: ${path.relative(ROOT, OUT)}`);
  console.log('');

  return { html, kb, totalLines };
}

module.exports = { ORDER, build };

if (require.main === module) build();
