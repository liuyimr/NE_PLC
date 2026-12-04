/* ============================================================
   40-lad-editor.js  梯形图编辑器（STEP 7-Micro/WIN SMART 风格）
   ------------------------------------------------------------
   设计要点：
   1. 增量渲染 —— 编辑一个网络只重绘这一个网络，不重建整页。
   2. 运行监控 —— 缓存 SVG 节点，只在状态翻转时切 class。
   3. 属性对话框 —— 触点/线圈/定时器/计数器可在同类间直接切换。
   4. 子程序 —— target 指向 main 或某个 SBR，编辑器整体复用。
   ============================================================ */
(function (NE) {
  'use strict';

  const CW = 56, CH = 50, BUS = 22;
  const SVG_W = BUS + NE.COLS * CW + 12;
  function svgH(rows) { return rows * CH + 12; }

  const ED = {
    pending: null,        /* 待放置的元件类型 */
    cur: { r: 0, c: 0 },
    rung: 0,              /* 当前网络下标 */
    target: { kind: 'main', index: 0 },
    sel: null,            /* 选中的元件 { rung, r, c } */
    repeat: false,        /* 连续放置 */
    undo: [],
    redo: [],
    watchT: 0,
    insClosed: {},
    _cache: []
  };
  NE.Editor = ED;

  function plc() { return NE.S.plcs[NE.S.activePlc]; }

  /* ---------- 目标（主程序 / 子程序） ---------- */
  function rungs() {
    const p = plc();
    if (!p) return [];
    if (ED.target.kind === 'sub') {
      const s = p.prog.subs[ED.target.index];
      return s ? s.rungs : [];
    }
    return p.prog.main;
  }
  function nets() {
    const p = plc();
    if (!p || !p.compiled) return null;
    if (ED.target.kind === 'sub') {
      const s = p.compiled.subs[ED.target.index];
      return s ? s.nets : null;
    }
    return p.compiled.main;
  }
  ED.rungs = rungs;
  ED.nets = nets;
  ED.title = function () {
    if (ED.target.kind === 'sub') {
      const p = plc();
      const s = p && p.prog.subs[ED.target.index];
      return s ? s.name : '子程序';
    }
    return '主程序';
  };
  ED.openTarget = function (kind, index, rung) {
    ED.target = { kind: kind, index: index || 0 };
    ED.rung = rung || 0;
    ED.sel = null;
    ED.cur = { r: 0, c: 0 };
    clampRung();
    ED.render();
    if (NE.App && NE.App.renderTree) NE.App.renderTree();
  };

  /* ---------- 快照 ---------- */
  function snap() {
    const p = plc();
    if (!p) return;
    ED.undo.push(JSON.stringify(p.prog));
    if (ED.undo.length > 40) ED.undo.shift();
    ED.redo.length = 0;
  }
  function doUndo() {
    const p = plc();
    if (!ED.undo.length) return NE.toast('没有可撤销的操作');
    ED.redo.push(JSON.stringify(p.prog));
    p.prog = JSON.parse(ED.undo.pop());
    clampRung();
    ED.render();
    NE.toast('已撤销');
  }
  function doRedo() {
    const p = plc();
    if (!ED.redo.length) return NE.toast('没有可重做的操作');
    ED.undo.push(JSON.stringify(p.prog));
    p.prog = JSON.parse(ED.redo.pop());
    clampRung();
    ED.render();
    NE.toast('已重做');
  }
  function clampRung() {
    const list = rungs();
    if (!list.length) return;
    if (ED.rung >= list.length) ED.rung = Math.max(0, list.length - 1);
  }
  ED.undoAct = doUndo;
  ED.redoAct = doRedo;

  /* ---------- 连线 ---------- */
  function hasH(rung, r, c) { return !!rung.h[r + ',' + c]; }
  function hasV(rung, r, c) { return !!rung.v[r + ',' + c]; }

  /* 能流判定抽成纯函数：DOM 那层只负责 setAttribute，逻辑可单独测 */
  NE.cellOn = function (net, r, c) {
    return !!(net && net._out && net._out[c] && net._out[c][r]);
  };
  NE.vlineOn = function (net, r, c) {
    return !!(net && net._in && net._in[c] && (net._in[c][r] || net._in[c][r + 1]));
  };
  /* 指令盒的高亮看 EN（输入能流），不看输出。
     TON 在计时过程中输出是 0，但指令确实在执行 —— 用输出判断会让
     正在计时的定时器看起来"没通电"。Micro/WIN 也是按 EN 点亮的。 */
  NE.boxOn = function (net, r, c) {
    return !!(net && net._in && net._in[c] && net._in[c][r]);
  };

  /* ---------- 元件绘制 ---------- */
  function cx(c) { return BUS + c * CW + CW / 2; }
  function cy(r) { return 8 + r * CH + CH / 2; }

  /* 比较触点显示的数据类型字母：与 Micro/WIN SMART 一致（B 字节 / I 整数 / D 双整数 / R 实数），
     内部的 W 是旧版写法，按 I 显示 */
  const CMP_TYPE_CHAR = { B: 'B', W: 'I', I: 'I', D: 'D', R: 'R' };

  function contactSVG(el, x, y, lOn, rOn) {
    const l = x - CW / 2, rr = x + CW / 2;
    const a = x - 7, b = x + 7;
    let s = '';
    /* 引线按实际连线画：断线时留出缺口，学生一眼能看出哪里没接上 */
    if (lOn) s += `<line class="flow" x1="${l}" y1="${y}" x2="${a}" y2="${y}"/>`;
    if (rOn) s += `<line class="flow" x1="${b}" y1="${y}" x2="${rr}" y2="${y}"/>`;
    s += `<line class="sym" x1="${a}" y1="${y - 9}" x2="${a}" y2="${y + 9}"/>`;
    s += `<line class="sym" x1="${b}" y1="${y - 9}" x2="${b}" y2="${y + 9}"/>`;
    if (el.t === 'NC') {
      s += `<line class="sym" x1="${a - 2}" y1="${y + 10}" x2="${b + 2}" y2="${y - 10}"/>`;
    } else if (el.t === 'P' || el.t === 'N') {
      /* Micro/WIN 的正/负跳变触点：两条竖线中间写 P / N，地址在下方 */
      s += `<text class="tx-pn" x="${x}" y="${y + 4}">${el.t}</text>`;
    }
    return s;
  }

  /* 比较触点：两竖中间写运算符和数据类型（如 >=I），操作数一上一下，
     和 Micro/WIN SMART 画在一起，占 1 格，可以串并联。 */
  function cmpContactSVG(el, x, y, lOn, rOn) {
    const l = x - CW / 2, rr = x + CW / 2;
    const a = x - 12, b = x + 12;
    let s = '';
    if (lOn) s += `<line class="flow" x1="${l}" y1="${y}" x2="${a}" y2="${y}"/>`;
    if (rOn) s += `<line class="flow" x1="${b}" y1="${y}" x2="${rr}" y2="${y}"/>`;
    s += `<line class="sym" x1="${a}" y1="${y - 10}" x2="${a}" y2="${y + 10}"/>`;
    s += `<line class="sym" x1="${b}" y1="${y - 10}" x2="${b}" y2="${y + 10}"/>`;
    const op = (el.op || '>') + CMP_TYPE_CHAR[el.kind === 'W' ? 'I' : (el.kind || 'I')];
    s += `<text class="tx-cmp" x="${x}" y="${y + 3.5}">${NE.esc(op)}</text>`;
    s += `<text class="tx-cmp-op" x="${x}" y="${y - 12}">${NE.esc(fit(el.a || '?', 7))}</text>`;
    s += `<text class="tx-cmp-op" x="${x}" y="${y + 18}">${NE.esc(fit(el.b || '?', 7))}</text>`;
    return s;
  }

  /* 线圈：完整的 ( ) 两个弧，不是半个括号。
     左弧逆时针向左凸，右弧顺时针向右凸，导线接在两个弧的外侧。 */
  function coilSVG(el, x, y, lOn, rOn) {
    const l = x - CW / 2, rr = x + CW / 2;
    let s = '';
    if (lOn) s += `<line class="flow" x1="${l}" y1="${y}" x2="${x - 7}" y2="${y}"/>`;
    s += `<path class="sym" d="M${x - 7},${y - 8} A9,9 0 0 0 ${x - 7},${y + 8}" fill="none"/>`;
    s += `<path class="sym" d="M${x + 7},${y - 8} A9,9 0 0 1 ${x + 7},${y + 8}" fill="none"/>`;
    if (rOn) s += `<line class="flow" x1="${x + 7}" y1="${y}" x2="${rr}" y2="${y}"/>`;
    if (el.t === 'SET') {
      s += `<text class="tx-mark" x="${x}" y="${y + 4}">S</text>`;
    } else if (el.t === 'RST') {
      s += `<text class="tx-mark" x="${x}" y="${y + 4}">R</text>`;
    }
    return s;
  }

  function boxLines(el) {
    const d = NE.ELDEF[el.t] || { sym: el.t };
    switch (el.t) {
      case 'TON': case 'TOF': case 'TONR':
        return [d.sym, (el.timer || '?') + '  ' + (el.preset == null ? '' : el.preset)];
      case 'CTU': case 'CTD':
        return [d.sym, (el.ctr || '?') + '  ' + (el.preset == null ? '' : el.preset)];
      case 'MOVB': case 'MOVW': case 'MOVD': case 'MOVR':
        return [d.sym, (el.in || '') + ' → ' + (el.out || '')];
      case 'BLKMOV':
        return ['BLKMOV', (el.in || '') + ' → ' + (el.out || '')];
      case 'SWAP':
        return ['SWAP', el.in || ''];
      case 'CALL':
        return ['CALL', el.sub || ''];
      case 'JMP': case 'LBL':
        return [el.t, el.lbl || ''];
      case 'RET': case 'END':
        return [el.t, ''];
      case 'GET': case 'PUT':
        return [el.t, (el.local || '') + ' ←→ ' + (el.remoteAddr || '')];
      case 'MBUS_MSG':
        return ['MBUS_MSG', '从站' + (el.slave || '?') + '  ' + (el.addr || '')];
      case 'MBUS_INIT':
        return ['MBUS_INIT', '站' + (el.slave || '?') + '  ' + (el.baud || '')];
      case 'MBUS_SLAVE':
        return ['MBUS_SLAVE', ''];
      case 'INC_W': case 'DEC_W':
        return [d.sym, el.out || ''];
      case 'SQRT':
        return ['SQRT', (el.a || '') + ' → ' + (el.out || '')];
    }
    if (el.a !== undefined && el.b !== undefined && el.out !== undefined) {
      return [d.sym, (el.a || '') + ' , ' + (el.b || '') + ' → ' + (el.out || '')];
    }
    if (el.a !== undefined && el.out !== undefined) {
      return [d.sym, (el.a || '') + ' → ' + (el.out || '')];
    }
    return [d.sym, ''];
  }

  function fit(s, n) {
    s = String(s || '');
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }

  /* 指令盒：EN / 指令名 / ENO + 参数行，贴近 Micro/WIN 的外观 */
  function boxSVG(el, x, y, w) {
    const px = x - (w * CW) / 2;
    const pw = w * CW;
    let s = '';
    s += `<rect class="sym" x="${px + 3}" y="${y - 16}" width="${pw - 6}" height="32" rx="2" fill="var(--panel)"/>`;
    const lines = boxLines(el);
    if (w <= 1) {
      /* 单格指令盒（NOT）：没有 EN/ENO 的位置，直接居中 */
      s += `<text class="tx-box" x="${x}" y="${y + 4}" font-size="10.5" font-weight="600">${NE.esc(lines[0])}</text>`;
      return s;
    }
    s += `<text class="tx-en" x="${px + 7}" y="${y - 6}">EN</text>`;
    s += `<text class="tx-en" x="${px + pw - 7}" y="${y - 6}" text-anchor="end">ENO</text>`;
    s += `<text class="tx-box" x="${x}" y="${y + 2}" font-size="10.5" font-weight="600">${NE.esc(fit(lines[0], 20))}</text>`;
    s += `<text class="tx-box" x="${x}" y="${y + 13}" font-size="9.5">${NE.esc(fit(lines[1], 26))}</text>`;
    return s;
  }

  /* ---------- 单个网络 SVG ----------
     结构约定：每个格子的绘制包在 <g class="cell" data-c="r,c"> 里，
     垂直连线包在 <g class="vline" data-v="r,c"> 里。
     运行时只切换 cg-on 类改颜色，不重建 DOM。 */
  /* 元件左右那半格引线是符号的一部分，孤立元件也要画，
     否则隔一格插入时触点的右引线会凭空消失一截。
     只有"这一侧确实接了元件、但导线 h 缺失"时才留缺口 ——
     那种情况是真断线，必须看得见。 */
  function leadState(rung, r, c, el) {
    const w = NE.elW(el);
    const leftEl = c > 0 ? NE.getCell(rung, r, c - 1) : null;
    const rightEl = NE.getCell(rung, r, c + w);
    return {
      lOn: c === 0 || hasH(rung, r, c - 1) || hasV(rung, r, c) || hasV(rung, r - 1, c) || !leftEl,
      rOn: hasH(rung, r, c) || !rightEl
    };
  }

  function rungSVG(rung, idx) {
    const rows = NE.rungRows(rung);
    const H = svgH(rows);
    let s = `<svg width="${SVG_W}" height="${H}" viewBox="0 0 ${SVG_W} ${H}" data-rung="${idx}">`;

    /* 母线 */
    s += `<line class="busbar" x1="${BUS}" y1="4" x2="${BUS}" y2="${H - 6}"/>`;

    /* 垂直线 */
    for (const k in rung.v) {
      const p = k.split(','), r = +p[0], c = +p[1];
      if (!hasV(rung, r, c)) continue;
      const x = BUS + c * CW;
      s += `<g class="vline" data-v="${r},${c}"><line class="flow" x1="${x}" y1="${cy(r)}" x2="${x}" y2="${cy(r + 1)}" stroke-width="1.4"/></g>`;
    }

    /* 元件与空格 */
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < NE.COLS; c++) {
        const el = NE.getCell(rung, r, c);
        const x = cx(c), y = cy(r);

        if (!el) {
          /* 被左侧功能框覆盖的格子：不画线，命中区指向框的起始列 */
          const owner = NE.coveredBy(rung, r, c);
          if (owner >= 0) {
            s += `<rect class="hit" x="${x - CW / 2}" y="${y - CH / 2}" width="${CW}" height="${CH}" fill="transparent" data-r="${r}" data-c="${owner}" data-rung="${idx}" style="cursor:pointer"/>`;
            continue;
          }
          const l = x - CW / 2, rr = x + CW / 2;
          let inner = '';
          if (hasH(rung, r, c - 1) || c === 0) {
            inner += `<line class="flow" x1="${l}" y1="${y}" x2="${x}" y2="${y}"/>`;
          }
          if (hasH(rung, r, c)) {
            inner += `<line class="flow" x1="${x}" y1="${y}" x2="${rr}" y2="${y}"/>`;
          }
          if (inner) s += `<g class="cell" data-c="${r},${c}">${inner}</g>`;
        } else {
          const d = NE.ELDEF[el.t];
          let inner = '';
          if (d) {
            if (d.kind === 'contact') {
              const lead = leadState(rung, r, c, el);
              if (el.t === 'CMP') {
                inner += cmpContactSVG(el, x, y, lead.lOn, lead.rOn);
              } else {
                inner += contactSVG(el, x, y, lead.lOn, lead.rOn);
                inner += `<text class="tx-op" x="${x}" y="${y + 20}">${NE.esc(el.addr || '')}</text>`;
              }
            } else if (d.kind === 'coil') {
              const lead = leadState(rung, r, c, el);
              inner += coilSVG(el, x, y, lead.lOn, lead.rOn);
              inner += `<text class="tx-op" x="${x}" y="${y + 20}">${NE.esc(el.addr || '')}</text>`;
            } else {
              const w = d.w || 1;
              inner += boxSVG(el, x + (w - 1) * CW / 2, y, w);
            }
          }
          const isBox = d && d.kind === 'box';
          s += `<g class="cell" data-c="${r},${c}"${isBox ? ' data-k="box"' : ''}>${inner}</g>`;
        }

        /* 命中区：每个格子都要有，否则空格子点不了、放不下新元件。
           分支行汇合点右侧已经不属于这条支路（视觉上那是主行继续往前），
           命中区指回主行的同一列，避免在那里放出一个悬空的元件。 */
        const w2 = el ? NE.elW(el) : 1;
        let hitR = r;
        if (!el && r > 0 && c > 0 && !hasH(rung, r, c - 1) && !NE.getCell(rung, r, c - 1)) hitR = 0;
        s += `<rect class="hit" x="${x - CW / 2}" y="${y - CH / 2}" width="${CW * w2}" height="${CH}" fill="transparent" data-r="${hitR}" data-c="${c}" data-rung="${idx}" style="cursor:pointer"/>`;
      }
    }

    s += '</svg>';
    return s;
  }

  /* ---------- 单个网络的 HTML ---------- */
  function rungHTML(rg, i) {
    let h = `<div class="rung${ED.rung === i ? ' focus' : ''}" data-idx="${i}">`;
    h += `<div class="rung-h" data-idx="${i}" title="双击编辑网络标题与注释">`;
    h += `<b>Network ${i + 1}</b>`;
    h += `<span class="rt">${NE.esc(rg.title && rg.title !== 'Network' ? rg.title : '')}</span>`;
    h += `<span class="sp"></span>`;
    h += `<span class="rm" data-del="${i}" title="删除网络">✕</span>`;
    h += `</div>`;
    if (rg.comment) {
      h += `<div class="rung-c" data-idx="${i}" title="双击编辑网络注释">${NE.esc(rg.comment)}</div>`;
    }
    h += `<div class="rung-b">${rungSVG(rg, i)}</div>`;
    h += `</div>`;
    return h;
  }

  /* ---------- 节点缓存（运行监控用，避免每帧 querySelectorAll） ---------- */
  ED.cacheRung = function (idx) {
    const box = document.getElementById('pgScroll');
    if (!box) return;
    const rgEl = box.querySelector('.rung[data-idx="' + idx + '"]');
    if (!rgEl) return;
    const cells = [], vls = [];
    rgEl.querySelectorAll('g.cell').forEach(function (g) {
      const q = g.getAttribute('data-c').split(',');
      cells.push({ g: g, r: +q[0], c: +q[1], box: g.getAttribute('data-k') === 'box', on: null });
    });
    rgEl.querySelectorAll('g.vline').forEach(function (g) {
      const q = g.getAttribute('data-v').split(',');
      vls.push({ g: g, r: +q[0], c: +q[1], on: null });
    });
    ED._cache[idx] = { cells: cells, vlines: vls };
  };

  ED.buildCache = function () {
    ED._cache = [];
    const box = document.getElementById('pgScroll');
    if (!box) return;
    box.querySelectorAll('.rung').forEach(function (rgEl) {
      ED.cacheRung(+rgEl.getAttribute('data-idx'));
    });
  };

  /* ---------- 增量渲染：只重建一个网络 ---------- */
  ED.renderRung = function (idx) {
    closeInsertPop();
    const box = document.getElementById('pgScroll');
    const list = rungs();
    const rg = list[idx];
    if (!box || !rg) { ED.render(); return; }
    const old = box.querySelector('.rung[data-idx="' + idx + '"]');
    if (!old) { ED.render(); return; }
    const tpl = document.createElement('div');
    tpl.innerHTML = rungHTML(rg, idx);
    const node = tpl.firstElementChild;
    old.replaceWith(node);
    ED.cacheRung(idx);
    ED.updateCursor();
    ED.updateFlow(true);
    if (NE.App && NE.App.autoSave) NE.App.autoSave();
  };

  /* ---------- 整体渲染 ----------
     只在结构变化（切目标 / 增删网络 / 撤销）时调用。 */
  ED.render = function () {
    closeInsertPop();
    const box = document.getElementById('pgScroll');
    if (!box) return;
    const p = plc();
    if (!p) { box.innerHTML = ''; return; }
    clampRung();

    const list = rungs();
    let html = '';
    list.forEach(function (rg, i) { html += rungHTML(rg, i); });
    html += `<div style="padding:4px 0 0;display:flex;gap:6px">`;
    html += `<button class="btn sm" id="btnAddRung">＋ 插入网络</button>`;
    if (ED.target.kind === 'sub') {
      html += `<button class="btn sm ghost" id="btnBackMain">← 返回主程序</button>`;
    }
    html += `</div>`;

    /* 重建时保住纵向和横向滚动位置，否则编辑到一半会被弹回开头 */
    const keepTop = box.scrollTop;
    const keepLeft = [];
    box.querySelectorAll('.rung-b').forEach(function (e) { keepLeft.push(e.scrollLeft); });

    box.innerHTML = html;

    box.scrollTop = keepTop;
    box.querySelectorAll('.rung-b').forEach(function (e, i) {
      if (keepLeft[i]) e.scrollLeft = keepLeft[i];
    });

    ED.buildCache();
    ED.updateCursor();
    ED.updateFlow(true);
    updateHint();
    if (NE.App && NE.App.autoSave) NE.App.autoSave();
  };

  /* ---------- 只改颜色，不动结构 ---------- */
  ED.updateFlow = function (force) {
    const box = document.getElementById('pgScroll');
    if (!box) return;
    const p = plc();
    const running = !!(p && p.compiled && p.state === 'RUN');
    const list = nets();

    if (!running || !list) {
      if (ED._wasRun || force) {
        ED._cache.forEach(function (c) {
          if (!c) return;
          c.cells.forEach(function (it) {
            if (it.on !== false) { it.g.classList.remove('cg-on'); it.on = false; }
          });
          c.vlines.forEach(function (it) {
            if (it.on !== false) { it.g.classList.remove('cg-on'); it.on = false; }
          });
        });
        ED._wasRun = false;
      }
      return;
    }
    ED._wasRun = true;

    for (let i = 0; i < ED._cache.length; i++) {
      const c = ED._cache[i];
      const net = list[i];
      if (!c || !net || !net._out) continue;
      c.cells.forEach(function (it) {
        const on = it.box ? NE.boxOn(net, it.r, it.c) : NE.cellOn(net, it.r, it.c);
        if (on !== it.on) {
          it.g.classList.toggle('cg-on', on);
          it.on = on;
        }
      });
      c.vlines.forEach(function (it) {
        const on = NE.vlineOn(net, it.r, it.c);
        if (on !== it.on) {
          it.g.classList.toggle('cg-on', on);
          it.on = on;
        }
      });
    }
  };

  /* ---------- 光标 / 选中框：独立元素，移动时不重绘 ---------- */
  ED.updateCursor = function () {
    const box = document.getElementById('pgScroll');
    if (!box) return;
    let cur = box.querySelector('.curbox');
    let sel = box.querySelector('.selbox');
    if (NE.S.ws !== 'pg') {
      if (cur) cur.remove();
      if (sel) sel.remove();
      return;
    }

    const list = rungs();
    const rg = list[ED.rung];
    if (!rg) {
      if (cur) cur.remove();
      if (sel) sel.remove();
      return;
    }

    const svg = box.querySelector('svg[data-rung="' + ED.rung + '"]');
    if (!svg) return;

    const rows = NE.rungRows(rg);
    const r = NE.clamp(ED.cur.r, 0, rows - 1);
    const c = NE.clamp(ED.cur.c, 0, NE.COLS - 1);
    const el = NE.getCell(rg, r, c);
    const w = el ? NE.elW(el) : 1;

    if (!cur) {
      cur = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      cur.setAttribute('fill', 'none');
      cur.setAttribute('stroke', 'var(--ac)');
      cur.setAttribute('stroke-width', '1.2');
      cur.setAttribute('stroke-dasharray', '3 2');
      cur.setAttribute('pointer-events', 'none');
      cur.setAttribute('class', 'curbox');
    }
    if (cur.parentNode !== svg) svg.appendChild(cur);
    cur.setAttribute('x', BUS + c * CW + 1);
    cur.setAttribute('y', 8 + r * CH + 3);
    cur.setAttribute('width', CW * w - 2);
    cur.setAttribute('height', CH - 6);
    cur.style.display = (ED.sel && ED.sel.rung === ED.rung && ED.sel.r === r && ED.sel.c === c) ? 'none' : '';

    /* 选中的元件：实线框，和插入光标区分 */
    const s = ED.sel;
    if (s && s.rung === ED.rung) {
      if (!sel) {
        sel = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        sel.setAttribute('fill', 'none');
        sel.setAttribute('stroke', 'var(--ac)');
        sel.setAttribute('stroke-width', '1.6');
        sel.setAttribute('pointer-events', 'none');
        sel.setAttribute('class', 'selbox');
      }
      if (sel.parentNode !== svg) svg.appendChild(sel);
      const selEl = NE.getCell(rg, s.r, s.c);
      const sw = selEl ? NE.elW(selEl) : 1;
      sel.setAttribute('x', BUS + s.c * CW + 2);
      sel.setAttribute('y', 8 + s.r * CH + 3);
      sel.setAttribute('width', CW * sw - 4);
      sel.setAttribute('height', CH - 6);
    } else if (sel) {
      sel.remove();
    }
  };

  /* ---------- 提示文字 ---------- */
  function updateHint() {
    const tip = document.getElementById('pgHint');
    if (!tip) return;
    if (ED.pending) {
      const d = NE.ELDEF[ED.pending];
      tip.textContent = '放置：' + (d ? d.label : ED.pending) + '（点格子放下，Esc 取消）';
    } else if (ED.sel) {
      const rg = rungs()[ED.sel.rung];
      const el = rg && NE.getCell(rg, ED.sel.r, ED.sel.c);
      const d = el && NE.ELDEF[el.t];
      tip.textContent = '已选中 ' + (d ? d.label : '元件') + '　双击或回车编辑　Del 删除';
    } else {
      tip.textContent = '单击选位置，双击插元件｜F4 触点　F6 线圈　F7 指令框';
    }
  }
  ED.updateHint = updateHint;

  /* ---------- 放置 ---------- */
  /* 检查能否把 t 放到 (r,c)，返回 null 或错误文字 */
  function canPlace(rg, r, c, t, opts) {
    const d = NE.ELDEF[t];
    if (!d) return '未知元件';
    const w = d.w || 1;
    const insert = !!(opts && opts.insert);
    if (c + w > NE.COLS) return '这里放不下，右边空间不够';
    /* 插入模式允许目标格已有元件（会整体右移），只要求右边容量够 */
    if (!insert) {
      for (let i = 1; i < w; i++) {
        if (NE.getCell(rg, r, c + i)) return '右侧 ' + (w - 1) + ' 格要留空，功能框占 ' + w + ' 格';
      }
    }
    if (NE.coveredBy(rg, r, c) >= 0) return '这个格子被左侧功能框占用了';

    const coilC = NE.coilCol(rg, r);
    if (d.kind === 'coil') {
      if (coilC >= 0 && coilC !== c) return '这一行已经有线圈了。Micro/WIN 里一行只能有一个线圈';
      for (let cc = c + 1; cc < NE.COLS; cc++) {
        if (NE.getCell(rg, r, cc)) return '线圈必须放在本行最后，右边不能再有元件';
      }
    } else if (coilC >= 0 && c > coilC) {
      return '线圈是本行最后一个元件（和 Micro/WIN 一致），右边不能再接元件。要增加输出请新建一个网络；要在同一支路里加逻辑，点线圈左边的位置插入';
    }
    if (insert) {
      const err = NE.canInsertCols(rg, c, w);
      if (err) return err;
    }
    return null;
  }
  ED.canPlace = canPlace;

  /* RUN 模式下程序只读 —— 和 Micro/WIN 一致。
     运行中改程序会让画面上的能流和实际执行的程序对不上，
     学生很容易误以为"改了没用"。 */
  function locked() {
    const p = plc();
    if (p && p.state === 'RUN') {
      NE.toast('CPU 正在运行，请先点「停止」再修改程序', 'err');
      return true;
    }
    return false;
  }
  ED.locked = locked;

  /* 把点击位置换算成插入列：点在元件右半边，就排到该元件后面。
     工具栏待放置、双击空格、右键「插入」都走这里，
     这样"点线圈右侧"不会再把新元件塞到线圈前面。 */
  function spotAt(hit, ev, rg, r, c) {
    if (!rg || !hit || !ev) return c;
    const rect = hit.getBoundingClientRect();
    if (!rect || !rect.width) return c;
    return NE.insertSpot(rg, r, c, (ev.clientX - rect.left) / rect.width);
  }

  function place(r, c, forceType, opts) {
    closeInsertPop();
    const p = plc();
    if (!p) return false;
    const t = forceType || ED.pending;
    if (!t) {
      ED.cur = { r: r, c: c };
      const rg = rungs()[ED.rung];
      const el = rg && NE.getCell(rg, r, c);
      ED.sel = el ? { rung: ED.rung, r: r, c: c } : null;
      ED.updateCursor();
      updateHint();
      return false;
    }

    if (locked()) return false;
    const rg = rungs()[ED.rung];
    if (!rg) return false;

    const d = NE.ELDEF[t];
    const occupied = !!NE.getCell(rg, r, c);
    const replace = !!(opts && opts.replace);
    /* 分支行右侧汇合点通常是个空格子，只有一条垂直线。
       在这个位置放元件等于往分支里加元件，必须把汇合点一起右移，
       否则元件会卡在汇合点上：能流进得去、出不来。 */
    const pair = r > 0 ? NE.branchPairAt(rg, r, c) : null;
    const atJunction = !!(pair && c === pair.cR);
    /* 默认行为是"插入并右移"：插入处已有元件时，该元件和它右边的东西
       整体后移，而不是被覆盖 —— 与 Micro/WIN 的插入一致。
       线圈必须放在行尾，不参与后移。 */
    const insert = (occupied || atJunction) && !replace && d.kind !== 'coil';

    const err = canPlace(rg, r, c, t, { insert: insert });
    if (err) { NE.toast(err, 'err'); return false; }

    const oldEl = occupied ? NE.getCell(rg, r, c) : null;
    const el = NE.defaultEl(t);
    if (!el) return false;

    /* 替换时尽量保留原地址，避免换成常闭后还要重新填一遍 */
    if (oldEl && replace) {
      if (el.addr !== undefined && oldEl.addr) el.addr = oldEl.addr;
      if (el.timer !== undefined && oldEl.timer) {
        el.timer = oldEl.timer;
        if (oldEl.preset !== undefined) el.preset = oldEl.preset;
      }
      if (el.ctr !== undefined && oldEl.ctr) {
        el.ctr = oldEl.ctr;
        if (oldEl.preset !== undefined) el.preset = oldEl.preset;
      }
      if (el.in !== undefined && oldEl.in) el.in = oldEl.in;
      if (el.out !== undefined && oldEl.out) el.out = oldEl.out;
    }

    /* 插入/替换前留一份原样，取消时按这份还原。
       不能只删新元件 —— 右移过的元件和连线会留在错位状态。 */
    const before = (insert || (occupied && replace)) ? {
      cells: JSON.parse(JSON.stringify(rg.cells)),
      h: Object.assign({}, rg.h),
      v: Object.assign({}, rg.v),
      rows: rg.rows || 1
    } : null;

    snap();
    if (insert) {
      const e2 = r > 0
        ? NE.insertColsInBranch(rg, r, c, d.w || 1)
        : NE.insertCols(rg, c, d.w || 1);
      if (e2) { NE.toast(e2, 'err'); return false; }
    } else if (occupied) {
      NE.setCell(rg, r, c, null);
      NE.cleanWires(rg);
    }
    NE.setCell(rg, r, c, el);
    NE.autoWire(rg, r, c);
    if (d.kind === 'coil') NE.cutRight(rg, r, c);

    ED.cur = { r: r, c: c };
    ED.sel = { rung: ED.rung, r: r, c: c };
    if (!ED.repeat) { ED.pending = null; renderTools(); }
    ED.renderRung(ED.rung);
    openEditor(el, ED.rung, r, c, true, before ? function () {
      rg.cells = before.cells;
      rg.h = before.h;
      rg.v = before.v;
      rg.rows = before.rows;
      if (ED.undo.length) ED.undo.pop();   /* 丢弃这次操作的快照 */
      ED.sel = null;
      ED.render();
    } : null);
    return true;
  }
  ED.place = place;

  /* ---------- 删除 ---------- */
  function delAt(r, c) {
    if (locked()) return;
    const p = plc();
    const rg = p && rungs()[ED.rung];
    if (!rg) return;
    let el = NE.getCell(rg, r, c);
    if (!el) {
      const owner = NE.coveredBy(rg, r, c);
      if (owner >= 0) { r = r; c = owner; el = NE.getCell(rg, r, c); }
    }
    if (!el) return;
    snap();
    NE.setCell(rg, r, c, null);
    NE.cleanWires(rg);
    if (ED.sel && ED.sel.rung === ED.rung && ED.sel.r === r && ED.sel.c === c) ED.sel = null;
    ED.renderRung(ED.rung);
  }
  ED.delAt = delAt;

  /* ---------- 并联分支 ---------- */
  /* 在选中元件下方插入一条并联支路。终点取本行右侧最近的元件或线圈。 */
  function branch() {
    if (locked()) return;
    const rg = rungs()[ED.rung];
    if (!rg) return;
    const r = ED.cur.r, c = ED.cur.c;
    const src = NE.getCell(rg, r, c);
    if (!src) { NE.toast('先选中一个元件，再插入并联分支', 'err'); return; }

    const d = NE.ELDEF[src.t];
    if (!d || d.kind === 'box') { NE.toast('功能框不能并联，请选择触点', 'err'); return; }

    /* 下方没有行时自动加一行 —— 用户不该为了插分支先去手动加行 */
    const rows = NE.rungRows(rg);
    if (r + 1 >= rows) {
      if (rows >= NE.MAX_ROWS) {
        NE.toast('这个网络已经到 ' + NE.MAX_ROWS + ' 行上限', 'err');
        return;
      }
      rg.rows = rows + 1;
    }

    /* 汇合点：优先继承同一列上已有的分支终点，这样可以在分支行继续往下插，
       形成三层以上的分支；没有就取右侧第一个元件所在列。 */
    let endC = -1;
    for (let rr = r; rr >= 0 && endC < 0; rr--) {
      if (!rg.v[rr + ',' + c]) continue;
      for (let cc = c + 1; cc < NE.COLS; cc++) {
        if (rg.v[rr + ',' + cc]) { endC = cc; break; }
      }
    }
    if (endC < 0) {
      for (let cc = c + 1; cc < NE.COLS; cc++) {
        if (NE.getCell(rg, r, cc)) { endC = cc; break; }
      }
    }
    if (endC < 0) { NE.toast('右侧没有元件，无法确定并联终点', 'err'); return; }

    /* 分支行对应位置必须是空的 */
    for (let cc = c; cc <= endC; cc++) {
      if (NE.getCell(rg, r + 1, cc)) {
        NE.toast('下方分支行对应位置已被占用，无法插入', 'err');
        return;
      }
    }

    snap();
    const el = NE.clone(src);
    el.id = NE.uid('e');
    NE.setCell(rg, r + 1, c, el);
    rg.v[r + ',' + c] = true;
    rg.v[r + ',' + endC] = true;
    for (let cc = c; cc < endC; cc++) rg.h[(r + 1) + ',' + cc] = true;

    ED.sel = { rung: ED.rung, r: r + 1, c: c };
    ED.renderRung(ED.rung);
    /* 分支插完不弹任何对话框：新触点已经选中，需要改地址或换类型时
       双击它、按 Enter，或点工具栏的触点。插入动作本身应当是一次点击就结束。 */
    NE.toast('已插入并联分支，双击新触点可修改');
  }
  ED.branch = branch;

  /* ---------- 垂直线 / 水平线 ----------
     Micro/WIN 的"编辑 → 插入垂直线/水平线"，用来手工补连线。
     再点一次是删除，避免只能加不能减。 */
  function toggleV() {
    if (locked()) return;
    const rg = rungs()[ED.rung];
    if (!rg) return;
    const r = ED.cur.r, c = ED.cur.c;
    if (r >= NE.rungRows(rg) - 1) { NE.toast('最下面一行没有下一行，不能加垂直线', 'err'); return; }
    snap();
    const k = r + ',' + c;
    if (rg.v[k]) {
      delete rg.v[k];
      NE.toast('已删除垂直线');
    } else {
      rg.v[k] = true;
      NE.toast('已插入垂直线：连接第 ' + (r + 1) + ' 行与第 ' + (r + 2) + ' 行');
    }
    ED.renderRung(ED.rung);
  }
  ED.toggleV = toggleV;

  function toggleH() {
    if (locked()) return;
    const rg = rungs()[ED.rung];
    if (!rg) return;
    const r = ED.cur.r, c = ED.cur.c;
    if (c >= NE.COLS - 1) { NE.toast('最后一列右边没有格子', 'err'); return; }
    if (NE.getCell(rg, r, c)) { NE.toast('这一格有元件，水平线由元件自动连接', 'err'); return; }
    snap();
    const k1 = r + ',' + (c - 1), k2 = r + ',' + c;
    const hasLeft = c === 0 || !!rg.h[k1];
    const has = hasLeft && !!rg.h[k2];
    if (has) {
      if (c > 0) delete rg.h[k1];
      delete rg.h[k2];
      NE.toast('已删除水平线');
    } else {
      if (c > 0) rg.h[k1] = true;
      rg.h[k2] = true;
      NE.toast('已插入水平线');
    }
    ED.renderRung(ED.rung);
  }
  ED.toggleH = toggleH;

  /* ---------- 插入行 / 删除行 ----------
     行数按需增减，不再固定 3 行。插入行时把下面的行整体下移。 */
  function shiftRows(rg, from, delta) {
    const nc = {}, nh = {}, nv = {};
    for (const k in rg.cells) {
      const p = k.split(','), r = +p[0], c = +p[1];
      nc[(r >= from ? r + delta : r) + ',' + c] = rg.cells[k];
    }
    for (const k in rg.h) {
      const p = k.split(','), r = +p[0], c = +p[1];
      nh[(r >= from ? r + delta : r) + ',' + c] = rg.h[k];
    }
    for (const k in rg.v) {
      const p = k.split(','), r = +p[0], c = +p[1];
      nv[(r >= from ? r + delta : r) + ',' + c] = rg.v[k];
    }
    rg.cells = nc; rg.h = nh; rg.v = nv;
  }

  function insertRow() {
    if (locked()) return;
    const rg = rungs()[ED.rung];
    if (!rg) return;
    const rows = NE.rungRows(rg);
    if (rows >= NE.MAX_ROWS) { NE.toast('一个网络最多 ' + NE.MAX_ROWS + ' 行', 'err'); return; }
    const at = ED.cur.r + 1;
    /* 原来跨过插入点的垂直线要延长一行，否则分支会被新空行截断 */
    const bridge = [];
    for (const k in rg.v) {
      const p = k.split(',');
      if (+p[0] === at - 1) bridge.push(+p[1]);
    }
    snap();
    shiftRows(rg, at, 1);
    bridge.forEach(function (c) { rg.v[at + ',' + c] = true; });
    rg.rows = rows + 1;
    ED.cur.r = at;
    ED.sel = null;
    ED.renderRung(ED.rung);
    NE.toast('已在第 ' + (at + 1) + ' 行插入一行');
  }
  ED.insertRow = insertRow;

  function deleteRow() {
    if (locked()) return;
    const rg = rungs()[ED.rung];
    if (!rg) return;
    const rows = NE.rungRows(rg);
    const at = ED.cur.r;
    if (at === 0) { NE.toast('主行不能删除', 'err'); return; }
    if (rows <= 1) { NE.toast('至少保留一行', 'err'); return; }
    for (let c = 0; c < NE.COLS; c++) {
      if (NE.getCell(rg, at, c)) { NE.toast('这一行还有元件，先删掉元件', 'err'); return; }
    }
    snap();
    /* 被删行自己的垂直线要去掉，上一行的保留（它现在连到下一行） */
    for (const k in rg.v) {
      if (+k.split(',')[0] === at) delete rg.v[k];
    }
    shiftRows(rg, at + 1, -1);
    rg.rows = rows - 1;
    ED.cur.r = Math.max(0, at - 1);
    ED.sel = null;
    ED.renderRung(ED.rung);
    NE.toast('已删除第 ' + (at + 1) + ' 行');
  }
  ED.deleteRow = deleteRow;

  /* ---------- 操作数编辑 ---------- */
  function fieldDefs(el) {
    const t = el.t;
    const d = NE.ELDEF[t];
    if (!d) return [];
    /* 比较触点没有位地址，参数走下面自己的分支 */
    if (d.kind === 'contact' && t !== 'CMP') {
      const f = [{ k: 'addr', label: '地址', ph: 'I0.0', hint: '位地址：I0.0 / Q0.1 / M0.0 / T37 / C0' }];
      if (d.n) f.push({ k: 'n', label: '数量', ph: '1', hint: '从该位开始连续操作的位数' });
      return f;
    }
    switch (t) {
      case 'TON': case 'TOF': case 'TONR':
        return [
          { k: 'timer', label: '定时器编号', ph: 'T37', hint: t === 'TONR' ? 'T0–T31 或 T64–T255' : 'T32–T63' },
          { k: 'preset', label: '预设值', ph: '100', hint: '按 100 ms 时基：100 表示 10 秒' }
        ];
      case 'CTU': case 'CTD':
        return [
          { k: 'ctr', label: '计数器编号', ph: 'C0' },
          { k: 'preset', label: '预设值', ph: '10' }
        ];
      case 'MOVB': case 'MOVW': case 'MOVD': case 'MOVR':
        return [{ k: 'in', label: '源', ph: 'VW0' }, { k: 'out', label: '目标', ph: 'VW2' }];
      case 'BLKMOV':
        return [
          { k: 'in', label: '源', ph: 'VB0' }, { k: 'out', label: '目标', ph: 'VB100' },
          { k: 'n', label: '数量', ph: '10' },
          { k: 'kind', label: '类型', type: 'select', opts: [['B', '字节'], ['W', '字'], ['D', '双字']] }
        ];
      case 'SWAP': return [{ k: 'in', label: '地址', ph: 'VW0' }];
      case 'CMP':
        return [
          { k: 'op', label: '运算符', type: 'select', opts: [['>', '大于 >'], ['<', '小于 <'], ['>=', '大于等于 >='], ['<=', '小于等于 <='], ['==', '等于 =='], ['<>', '不等于 <>']] },
          { k: 'kind', label: '数据类型', type: 'select', opts: [['B', 'B 字节'], ['I', 'I 整数'], ['D', 'D 双整数'], ['R', 'R 实数']] },
          { k: 'a', label: '操作数 1（上方）', ph: 'VW0' },
          { k: 'b', label: '操作数 2（下方）', ph: '100' }
        ];
      case 'CALL': return [{ k: 'sub', label: '子程序', ph: 'SBR0' }];
      case 'JMP': case 'LBL': return [{ k: 'lbl', label: '标号', ph: 'LBL0' }];
      case 'GET': case 'PUT':
        return [
          { k: 'remote', label: '目标 PLC', type: 'select', opts: plcOptions() },
          { k: 'local', label: '本地地址', ph: 'VB0' },
          { k: 'remoteAddr', label: '对方地址', ph: 'VB100' },
          { k: 'len', label: '字节数', ph: '10' }
        ];
      case 'MBUS_MSG':
        return [
          { k: 'slave', label: '从站号', ph: '1' },
          { k: 'rw', label: '读写', type: 'select', opts: [['0', '读'], ['1', '写']] },
          { k: 'addr', label: '寄存器', ph: '40001' },
          { k: 'count', label: '数量', ph: '2' },
          { k: 'data', label: '本地地址', ph: 'VW100' }
        ];
      case 'MBUS_INIT':
        return [
          { k: 'mode', label: '模式', type: 'select', opts: [['1', '主站'], ['0', '从站']] },
          { k: 'slave', label: '站号', ph: '1' },
          { k: 'baud', label: '波特率', type: 'select', opts: [['9600', '9600'], ['19200', '19200'], ['38400', '38400']] },
          { k: 'parity', label: '校验', type: 'select', opts: [['0', '无'], ['1', '奇'], ['2', '偶']] }
        ];
      case 'MBUS_SLAVE': return [{ k: 'maxHold', label: '保持寄存器数', ph: '1000' }];
      case 'RET': case 'END': case 'NOT': return [];
      case 'INC_W': case 'DEC_W': return [{ k: 'out', label: '地址', ph: 'VW0' }];
      case 'SQRT': return [{ k: 'a', label: '源', ph: 'VD0' }, { k: 'out', label: '目标', ph: 'VD4' }];
    }
    if (el.a !== undefined && el.b !== undefined) {
      return [{ k: 'a', label: '操作数 1', ph: 'VW0' }, { k: 'b', label: '操作数 2', ph: '10' }, { k: 'out', label: '结果', ph: 'VW2' }];
    }
    if (el.a !== undefined && el.out !== undefined) {
      return [{ k: 'a', label: '源', ph: 'VW0' }, { k: 'out', label: '目标', ph: 'VW2' }];
    }
    return [];
  }

  function plcOptions() {
    return NE.S.plcs.map(function (p) { return [p.id, p.name]; });
  }

  /* ---------- 类型切换（同类指令互换） ----------
     条件类（触点 / 比较触点）可以互换：双击一个常开触点可以直接改成比较，
     这是 Micro/WIN 里"改指令类型"的习惯。 */
  const FAMILY = {
    NO: 'cond', NC: 'cond', P: 'cond', N: 'cond', CMP: 'cond',
    COIL: 'coil', SET: 'coil', RST: 'coil',
    TON: 'timer', TOF: 'timer', TONR: 'timer',
    CTU: 'counter', CTD: 'counter',
    MOVB: 'move', MOVW: 'move', MOVD: 'move', MOVR: 'move'
  };
  const FAMILY_LABEL = {
    NO: '常开', NC: '常闭', P: '上升沿', N: '下降沿', CMP: '比较',
    COIL: '线圈', SET: '置位', RST: '复位',
    TON: 'TON', TOF: 'TOF', TONR: 'TONR',
    CTU: 'CTU', CTD: 'CTD',
    MOVB: '字节', MOVW: '字', MOVD: '双字', MOVR: '实数'
  };
  const FAMILY_ICON = {
    NO: 'no', NC: 'nc', P: 'p', N: 'n', CMP: 'cmp',
    COIL: 'coil', SET: 'set', RST: 'rst',
    TON: 'ton', TOF: 'ton', TONR: 'ton',
    CTU: 'cnt', CTD: 'cnt',
    MOVB: 'mov', MOVW: 'mov', MOVD: 'mov', MOVR: 'mov'
  };

  function familyOf(t) { return FAMILY[t] || null; }

  /* 把 el 改成另一种指令，保留同名参数 */
  function applyType(el, newT) {
    const nd = NE.defaultEl(newT);
    if (!nd) return;
    const keep = {};
    Object.keys(nd).forEach(function (k) {
      if (k === 'id' || k === 't') return;
      keep[k] = (el[k] !== undefined && el[k] !== '') ? el[k] : nd[k];
    });
    Object.keys(el).forEach(function (k) {
      if (k !== 'id') delete el[k];
    });
    el.t = newT;
    Object.keys(keep).forEach(function (k) { el[k] = keep[k]; });
  }
  ED.applyType = applyType;

  function familySwitch(el) {
    const fam = familyOf(el.t);
    if (!fam) return '';
    const types = Object.keys(FAMILY).filter(function (t) { return FAMILY[t] === fam; });
    if (types.length < 2) return '';
    let h = `<div class="tsw">`;
    types.forEach(function (t) {
      const on = t === el.t ? ' on' : '';
      h += `<button type="button" class="tsw-b${on}" data-ty="${t}" title="${NE.esc(FAMILY_LABEL[t])}">`;
      h += `<span class="tsw-i">${icon(FAMILY_ICON[t])}</span><span>${NE.esc(FAMILY_LABEL[t])}</span></button>`;
    });
    h += `</div>`;
    return h;
  }

  /* 符号表 + 程序中已有地址，做成 datalist 供地址框补全 */
  function addrList(plcObj) {
    const set = {};
    (plcObj.symbols || []).forEach(function (s) { if (s.addr) set[String(s.addr).toUpperCase()] = s.name || ''; });
    /* 从程序里收集常见地址 */
    const scan = function (rungsArr) {
      (rungsArr || []).forEach(function (rg) {
        Object.keys(rg.cells).forEach(function (k) {
          const e = rg.cells[k];
          if (!e) return;
          ['addr', 'in', 'out', 'a', 'b', 'timer', 'ctr', 'local', 'remoteAddr', 'data'].forEach(function (f) {
            const v = e[f];
            if (v && NE.parseAddr(v)) set[String(v).toUpperCase()] = set[String(v).toUpperCase()] || '';
          });
        });
      });
    };
    scan(plcObj.prog.main);
    (plcObj.prog.subs || []).forEach(function (s) { scan(s.rungs); });
    const keys = Object.keys(set).sort();
    if (!keys.length) return '';
    let h = '<datalist id="addrList">';
    keys.slice(0, 120).forEach(function (k) {
      const nm = set[k];
      h += `<option value="${NE.esc(k)}">${NE.esc(nm || k)}</option>`;
    });
    h += '</datalist>';
    return h;
  }

  function openEditor(el, ri, r, c, isNew, onCancel) {
    if (locked()) return;
    const defs = fieldDefs(el);
    const d = NE.ELDEF[el.t] || { label: el.t };
    if (!defs.length) return;

    const p = plc();
    let h = `<div class="modal-h"><span>${NE.esc(d.label)}</span><span class="mut" style="margin-left:8px;font-size:11px">Network ${ED.rung + 1} · 第 ${c + 1} 格</span><button class="x" data-act="cancel">✕</button></div><div class="modal-b">`;

    const sw = familySwitch(el);
    if (sw) {
      h += `<div class="fld col"><label>类型</label>${sw}</div>`;
    }

    defs.forEach(function (f) {
      const v = el[f.k] == null ? '' : el[f.k];
      h += `<div class="fld col"><label>${NE.esc(f.label)}</label>`;
      if (f.type === 'select') {
        h += `<select id="f_${f.k}">`;
        f.opts.forEach(function (o) {
          h += `<option value="${NE.esc(o[0])}"${String(v) === String(o[0]) ? ' selected' : ''}>${NE.esc(o[1])}</option>`;
        });
        h += `</select>`;
      } else {
        const list = /addr|in|out|^a$|^b$|local|remoteAddr|data/.test(f.k) ? ' list="addrList"' : '';
        h += `<input id="f_${f.k}" value="${NE.esc(v)}" placeholder="${NE.esc(f.ph || '')}" spellcheck="false"${list}>`;
      }
      if (f.hint) h += `<div class="hint">${NE.esc(f.hint)}</div>`;
      h += `</div>`;
    });

    h += addrList(p);
    h += `</div><div class="modal-f"><button class="btn" data-act="cancel">取消</button><button class="btn primary" data-act="ok">确定</button></div>`;

    let saved = false;
    NE.dialog(h, function (root, act) {
      if (act !== 'ok') return true;
      if (!isNew) snap();
      defs.forEach(function (f) {
        const input = root.querySelector('#f_' + f.k);
        if (!input) return;
        let val = input.value.trim();
        if (f.k === 'n' || f.k === 'len' || f.k === 'preset' || f.k === 'count' || f.k === 'slave' || f.k === 'maxHold') {
          val = val === '' ? 0 : Number(val);
        }
        el[f.k] = val;
      });
      /* 地址统一大写，避免 i0.0 / I0.0 混用 */
      if (el.addr) el.addr = String(el.addr).toUpperCase();
      saved = true;
      ED.renderRung(ri);
      if (NE.App && NE.App.autoSave) NE.App.autoSave();
      return true;
    }, function (root) {
      /* 类型切换：先把已填内容收进 el，再换类型重开 */
      root.querySelectorAll('[data-ty]').forEach(function (b) {
        b.onclick = function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          const nt = b.getAttribute('data-ty');
          if (nt === el.t) return;
          defs.forEach(function (f) {
            const inp = root.querySelector('#f_' + f.k);
            if (inp) el[f.k] = inp.value.trim();
          });
          saved = true;      /* 别让旧对话框的 onClose 把元件删掉 */
          applyType(el, nt);
          openEditor(el, ri, r, c, true, onCancel);
        };
      });
      const first = root.querySelector('input');
      if (first) { first.focus(); first.select(); }
    }, function (closedBy) {
      /* 取消新建：无论点 ✕、取消还是点遮罩，都把刚放下的元件收回，
         否则网络里会留下一个空壳元件 */
      if (!isNew || saved || closedBy === 'ok') return;
      /* 插入或替换时，取消要把"右移"或"被覆盖的旧元件"一起还原，
         只删掉新元件会留下空位和错位的连线。 */
      if (onCancel) { onCancel(); return; }
      const rg = rungs()[ri];
      if (!rg) return;
      NE.setCell(rg, r, c, null);
      NE.cleanWires(rg);
      if (ED.sel && ED.sel.rung === ri && ED.sel.r === r && ED.sel.c === c) ED.sel = null;
      ED.renderRung(ri);
    });
  }
  ED.openEditor = openEditor;

  /* ---------- 网络标题 / 注释 ---------- */
  function openNetProps(idx) {
    if (locked()) return;
    const rg = rungs()[idx];
    if (!rg) return;
    const h = `<div class="modal-h">网络属性 · Network ${idx + 1}<button class="x" data-act="cancel">✕</button></div>
      <div class="modal-b">
        <div class="fld col"><label>标题</label><input id="n_title" value="${NE.esc(rg.title && rg.title !== 'Network' ? rg.title : '')}" placeholder="例如：电机启保停"></div>
        <div class="fld col"><label>注释</label><textarea id="n_cmt" rows="3" style="resize:vertical">${NE.esc(rg.comment || '')}</textarea></div>
        <div class="hint">标题显示在 Network 编号右侧，注释显示在标题栏右端。</div>
      </div>
      <div class="modal-f"><button class="btn" data-act="cancel">取消</button><button class="btn primary" data-act="ok">确定</button></div>`;
    NE.dialog(h, function (root, act) {
      if (act !== 'ok') return true;
      snap();
      rg.title = root.querySelector('#n_title').value.trim() || 'Network';
      rg.comment = root.querySelector('#n_cmt').value.trim();
      ED.renderRung(idx);
      return true;
    });
  }
  ED.openNetProps = openNetProps;

  /* ---------- 就地插入面板 ----------
     按用途分组给出：双击空格 / 右键「插入触点」只列条件类；
     线圈和功能框从右键「插入」或工具栏进 —— 线圈要在行尾、功能框占 3 格，
     混在一个面板里容易误放。 */
  const INSERT_SETS = {
    cond: {
      title: '插入触点',
      groups: [
        ['触点', [
          { t: 'NO', label: '常开', icon: 'no' },
          { t: 'NC', label: '常闭', icon: 'nc' },
          { t: 'P', label: '上升沿', icon: 'p' },
          { t: 'N', label: '下降沿', icon: 'n' }
        ]],
        ['逻辑 / 比较', [
          { t: 'NOT', label: '取反', icon: 'not' },
          { t: 'CMP', label: '比较', icon: 'cmp' }
        ]]
      ]
    },
    coil: {
      title: '插入线圈',
      groups: [
        ['输出', [
          { t: 'COIL', label: '线圈', icon: 'coil' },
          { t: 'SET', label: '置位', icon: 'set' },
          { t: 'RST', label: '复位', icon: 'rst' }
        ]]
      ]
    },
    box: {
      title: '插入功能框',
      groups: [
        ['定时 / 计数', [
          { t: 'TON', label: '定时器', icon: 'ton' },
          { t: 'TOF', label: 'TOF', icon: 'ton' },
          { t: 'TONR', label: 'TONR', icon: 'ton' },
          { t: 'CTU', label: '加计数', icon: 'cnt' },
          { t: 'CTD', label: '减计数', icon: 'cnt' }
        ]],
        ['传送', [
          { t: 'MOVW', label: '传送字', icon: 'mov' },
          { t: 'MOVD', label: '传送双字', icon: 'mov' },
          { t: 'MOVR', label: '传送实数', icon: 'mov' },
          { t: 'BLKMOV', label: '块传送', icon: 'box' }
        ]],
        ['运算', [
          { t: 'ADD_I', label: '加法', icon: 'math' },
          { t: 'SUB_I', label: '减法', icon: 'math' },
          { t: 'MUL_I', label: '乘法', icon: 'math' },
          { t: 'DIV_I', label: '除法', icon: 'math' }
        ]],
        ['程序 / 通信', [
          { t: 'CALL', label: '调用子程序', icon: 'prog' },
          { t: 'END', label: '结束', icon: 'prog' },
          { t: 'JMP', label: '跳转', icon: 'prog' },
          { t: 'GET', label: 'GET 读', icon: 'comm' },
          { t: 'PUT', label: 'PUT 写', icon: 'comm' }
        ]]
      ]
    }
  };

  let ipopEl = null;

  function closeInsertPop() {
    if (ipopEl) { ipopEl.remove(); ipopEl = null; }
  }
  ED.closeInsertPop = closeInsertPop;

  function openInsertPop(r, c, hitEl, mode, kind) {
    mode = mode || 'insert';
    kind = kind || 'cond';
    if (ipopEl && ipopEl._r === r && ipopEl._c === c && ipopEl._mode === mode && ipopEl._kind === kind) return;
    closeInsertPop();
    const d = document.createElement('div');
    d.className = 'ipop';
    d._r = r; d._c = c; d._mode = mode; d._kind = kind;

    const set = INSERT_SETS[kind] || INSERT_SETS.cond;
    const title = mode === 'replace' ? '替换元件' : set.title;
    let h = `<div class="ipop-h"><b>${NE.esc(title)}</b><span class="mut">Network ${ED.rung + 1} · 第 ${r + 1} 行第 ${c + 1} 格</span></div><div class="ipop-b">`;
    set.groups.forEach(function (g) {
      h += `<div class="ipop-g">${NE.esc(g[0])}</div><div class="ipop-r">`;
      g[1].forEach(function (it) {
        h += `<button type="button" class="ipop-i" data-pick="${it.t}"><span class="ipop-ic">${icon(it.icon)}</span><span>${NE.esc(it.label)}</span></button>`;
      });
      h += `</div>`;
    });
    h += `</div><div class="ipop-f"><span>Esc 关闭</span><span class="sp"></span><span>全部指令在左侧指令树</span></div>`;
    d.innerHTML = h;

    document.body.appendChild(d);

    const rect = hitEl.getBoundingClientRect();
    let x = rect.left;
    let y = rect.bottom + 4;
    if (y + d.offsetHeight > window.innerHeight - 8) y = rect.top - d.offsetHeight - 4;
    if (x + d.offsetWidth > window.innerWidth - 8) x = window.innerWidth - d.offsetWidth - 8;
    d.style.left = Math.max(8, x) + 'px';
    d.style.top = Math.max(8, y) + 'px';

    d.querySelectorAll('[data-pick]').forEach(function (b) {
      b.onclick = function (ev) {
        ev.stopPropagation();
        const ty = b.getAttribute('data-pick');
        const rep = d._mode === 'replace';
        closeInsertPop();
        place(r, c, ty, { replace: rep });
      };
    });
    ipopEl = d;
  }
  ED.openInsertPop = openInsertPop;

  /* ---------- 右键菜单 ---------- */
  let ctxEl = null, subEl = null;
  function closeSub() {
    if (subEl) { subEl.remove(); subEl = null; }
  }
  function closeCtx() {
    if (ctxEl) { ctxEl.remove(); ctxEl = null; }
    closeSub();
  }
  /* 渲染一层菜单，主菜单和子菜单共用。
     isSub=true 时条目悬停不关子菜单 —— 否则鼠标一移进子菜单
     就触发 closeSub，菜单当场消失。 */
  function buildMenuEl(items, isSub) {
    const d = document.createElement('div');
    d.className = 'ctx';
    items.forEach(function (it) {
      if (it.sep) { d.appendChild(document.createElement('div')).className = 'ctx-sep'; return; }
      const b = document.createElement('div');
      b.className = 'ctx-i' + (it.danger ? ' danger' : '') + (it.sub ? ' has-sub' : '');
      b.textContent = it.label;
      if (it.key) {
        const k = document.createElement('span');
        k.className = 'ctx-k';
        k.textContent = it.key;
        b.appendChild(k);
      }
      if (it.sub) {
        const ar = document.createElement('span');
        ar.className = 'ctx-arrow';
        ar.textContent = '▸';
        b.appendChild(ar);
        b.onmouseenter = function () { openSub(b, it.sub); };
        b.onclick = function (ev) { ev.stopPropagation(); openSub(b, it.sub); };
      } else {
        b.onmouseenter = function () { if (!isSub) closeSub(); };
        b.onclick = function () { closeCtx(); it.run(); };
      }
      d.appendChild(b);
    });
    return d;
  }
  function openSub(parentBtn, items) {
    if (subEl && subEl._owner === parentBtn) return;
    closeSub();
    const d = buildMenuEl(items, true);
    d.classList.add('sub');
    document.body.appendChild(d);
    const r = parentBtn.getBoundingClientRect();
    let left = r.right - 3;
    if (left + d.offsetWidth > window.innerWidth - 8) left = r.left - d.offsetWidth + 3;
    let top = r.top - 4;
    if (top + d.offsetHeight > window.innerHeight - 8) top = Math.max(8, window.innerHeight - d.offsetHeight - 8);
    d.style.left = left + 'px';
    d.style.top = top + 'px';
    d._owner = parentBtn;
    subEl = d;
  }
  function openCtx(x, y, items, anchor) {
    /* 同一个按钮再点一次 = 收起；anchor 也用来避免 mousedown 先把菜单关掉再重开 */
    const same = ctxEl && anchor && ctxEl._anchor === anchor;
    closeCtx();
    if (same) return;
    const d = buildMenuEl(items);
    document.body.appendChild(d);
    const w = d.offsetWidth, h = d.offsetHeight;
    d.style.left = Math.min(x, window.innerWidth - w - 8) + 'px';
    d.style.top = Math.min(y, window.innerHeight - h - 8) + 'px';
    d._anchor = anchor || null;
    ctxEl = d;
  }
  ED.openCtx = openCtx;
  /* 右键菜单的关闭监听放在 bind() 里绑定，
     这样模块可以在 Node 里被加载做逻辑测试（无 document 环境） */

  /* ---------- 事件绑定 ---------- */
  ED.bind = function () {
    const sc = document.getElementById('pgScroll');
    if (!sc) return;

    /* 右键菜单：点空白处或按 Esc 关闭。只绑一次 */
    if (!ED._ctxBound) {
      ED._ctxBound = true;
      document.addEventListener('mousedown', function (ev) {
        if (ctxEl && !ctxEl.contains(ev.target) &&
          !(subEl && subEl.contains(ev.target)) &&
          !(ctxEl._anchor && ctxEl._anchor.contains(ev.target))) closeCtx();
        if (ipopEl && !ipopEl.contains(ev.target) && !ev.target.closest('.hit')) closeInsertPop();
      }, true);
      document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape') closeCtx();
      });
    }

    /* ---- 单击：选中 / 放置 ---- */
    sc.addEventListener('click', function (ev) {
      const delBtn = ev.target.closest('[data-del]');
      if (delBtn) {
        const i = +delBtn.getAttribute('data-del');
        const list = rungs();
        if (list.length <= 1) { NE.toast('至少保留一个网络', 'err'); return; }
        snap();
        list.splice(i, 1);
        ED.rung = Math.min(ED.rung, list.length - 1);
        ED.sel = null;
        ED.render();
        if (NE.App && NE.App.autoSave) NE.App.autoSave();
        return;
      }

      const add = ev.target.closest('#btnAddRung');
      if (add) {
        snap();
        const list = rungs();
        const at = ED.rung + 1;          /* 插到当前网络后面，不是永远追加到末尾 */
        list.splice(at, 0, NE.newRung());
        ED.rung = at;
        ED.sel = null;
        ED.render();
        if (NE.App && NE.App.autoSave) NE.App.autoSave();
        NE.toast('已在 Network ' + (at + 1) + ' 插入新网络');
        const node = document.querySelector('.rung[data-idx="' + at + '"]');
        if (node) node.scrollIntoView({ block: 'center', behavior: 'smooth' });
        return;
      }
      const back = ev.target.closest('#btnBackMain');
      if (back) { ED.openTarget('main'); return; }

      const hit = ev.target.closest('.hit');
      if (hit) {
        const r = +hit.getAttribute('data-r'), c = +hit.getAttribute('data-c');
        const ri = +hit.getAttribute('data-rung');
        if (ri !== ED.rung) {
          ED.rung = ri;
          ED.sel = null;
          sc.querySelectorAll('.rung').forEach(function (rg, i) {
            rg.classList.toggle('focus', i === ri);
          });
        }
        if (ED.pending) place(r, spotAt(hit, ev, rungs()[ri], r, c));
        else {
          ED.cur = { r: r, c: c };
          const rg = rungs()[ri];
          const el = rg && NE.getCell(rg, r, c);
          ED.sel = el ? { rung: ri, r: r, c: c } : null;
          ED.updateCursor();
          updateHint();
        }
        return;
      }

      const hd = ev.target.closest('.rung-h');
      if (hd) {
        const idx = +hd.getAttribute('data-idx');
        if (idx !== ED.rung) {
          ED.rung = idx;
          ED.sel = null;
          sc.querySelectorAll('.rung').forEach(function (rg, i) {
            rg.classList.toggle('focus', i === idx);
          });
          ED.updateCursor();
          updateHint();
        }
      }
    });

    /* ---- 双击：编辑元件 / 空白处插入触点 ---- */
    sc.addEventListener('dblclick', function (ev) {
      if (ev.target.closest('[data-del]')) return;
      const hd = ev.target.closest('.rung-h');
      if (hd) { openNetProps(+hd.getAttribute('data-idx')); return; }
      const cm = ev.target.closest('.rung-c');
      if (cm) { openNetProps(+cm.getAttribute('data-idx')); return; }

      const hit = ev.target.closest('.hit');
      if (!hit) return;
      const r = +hit.getAttribute('data-r'), c = +hit.getAttribute('data-c');
      const ri = +hit.getAttribute('data-rung');
      ED.rung = ri;
      const rg = rungs()[ri];
      if (!rg) return;
      const el = NE.getCell(rg, r, c);
      if (el) {
        ED.cur = { r: r, c: c };
        ED.sel = { rung: ri, r: r, c: c };
        ED.updateCursor();
        openEditor(el, ri, r, c);
      } else {
        /* 空白格 / 行尾双击：弹插入面板选元件。
           已有元件双击是编辑，两条路径分开。
           点在元件右半边时插入面板对应的位置在该元件之后。 */
        const spot = spotAt(hit, ev, rg, r, c);
        ED.cur = { r: r, c: spot };
        ED.sel = null;
        ED.updateCursor();
        openInsertPop(r, spot, hit);
      }
    });

    /* ---- 右键菜单 ---- */
    sc.addEventListener('contextmenu', function (ev) {
      closeInsertPop();
      const hit = ev.target.closest('.hit');
      if (!hit) return;
      ev.preventDefault();
      const r = +hit.getAttribute('data-r'), c = +hit.getAttribute('data-c');
      const ri = +hit.getAttribute('data-rung');
      ED.rung = ri;
      ED.cur = { r: r, c: c };
      const rg = rungs()[ri];
      const el = rg && NE.getCell(rg, r, c);
      if (el) ED.sel = { rung: ri, r: r, c: c };
      ED.updateCursor();

      /* 插入位置也跟着点击的左右半边走：点在元件右侧就排到它后面 */
      const spot = spotAt(hit, ev, rg, r, c);
      const items = [];
      /* 插入：选中与不选中一个样，菜单文字统一。
         插入处已有元件时默认整体后移，不做原地覆盖。 */
      items.push({
        label: '插入', sub: [
          { label: '触点…', run: function () { openInsertPop(r, spot, hit, 'insert', 'cond'); } },
          { label: '线圈…', run: function () { openInsertPop(r, spot, hit, 'insert', 'coil'); } },
          { label: '功能框…', run: function () { openInsertPop(r, spot, hit, 'insert', 'box'); } }
        ]
      });
      if (el) {
        items.push({ label: '编辑 ' + (NE.ELDEF[el.t] ? NE.ELDEF[el.t].label : ''), key: 'Enter', run: function () { openEditor(el, ri, r, c); } });
        items.push({ label: '插入并联分支', key: 'Ctrl+↓', run: branch });
        items.push({ label: '删除元件', key: 'Del', danger: true, run: function () { delAt(r, c); } });
        items.push({ sep: true });
      }
      items.push({ label: '在下方插入一行', run: function () { ED.cur = { r: r, c: c }; insertRow(); } });
      if (r > 0) items.push({ label: '删除这一行', danger: true, run: function () { ED.cur = { r: r, c: c }; deleteRow(); } });
      items.push({ sep: true });
      items.push({ label: '网络属性…', run: function () { openNetProps(ri); } });
      items.push({ label: '在下方插入网络', run: function () { snap(); rungs().splice(ri + 1, 0, NE.newRung()); ED.rung = ri + 1; ED.render(); } });
      items.push({ label: '删除本网络', danger: true, run: function () { if (rungs().length > 1) { snap(); rungs().splice(ri, 1); ED.rung = Math.max(0, ri - 1); ED.sel = null; ED.render(); } } });
      openCtx(ev.clientX, ev.clientY, items);
    });

    /* ---- 指令树拖拽到编辑区 ---- */
    sc.addEventListener('dragover', function (ev) {
      if (!ED.dragType) return;
      ev.preventDefault();
      const hitEl = ev.target.closest('.hit');
      if (!hitEl) return;
      ED.cur = { r: +hitEl.getAttribute('data-r'), c: +hitEl.getAttribute('data-c') };
      ED.updateCursor();
    });
    sc.addEventListener('drop', function (ev) {
      if (!ED.dragType) return;
      ev.preventDefault();
      const hitEl = ev.target.closest('.hit');
      if (hitEl) {
        ED.rung = +hitEl.getAttribute('data-rung');
        place(+hitEl.getAttribute('data-r'), +hitEl.getAttribute('data-c'), ED.dragType);
      }
      ED.dragType = null;
    });

    /* ---- 键盘 ---- */
    document.addEventListener('keydown', function (ev) {
      if (NE.S.ws !== 'pg') return;
      const tag = (ev.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
      if (document.getElementById('mask').classList.contains('on')) return;

      const p = plc();
      if (!p) return;
      const list = rungs();
      const rg = list[ED.rung];

      if (ev.key === 'Escape') {
        if (ipopEl) { closeInsertPop(); return; }
        if (ED.pending) { ED.pending = null; renderTools(); updateHint(); return; }
        if (ED.sel) { ED.sel = null; ED.updateCursor(); updateHint(); return; }
        closeCtx();
        return;
      }

      if (ev.key === 'Enter' && ED.sel && ED.sel.rung === ED.rung) {
        ev.preventDefault();
        const el = rg && NE.getCell(rg, ED.sel.r, ED.sel.c);
        if (el) openEditor(el, ED.rung, ED.sel.r, ED.sel.c);
        return;
      }

      if (ev.key === 'Delete' || ev.key === 'Backspace') {
        ev.preventDefault();
        delAt(ED.cur.r, ED.cur.c);
        return;
      }
      if (ev.ctrlKey && ev.key.toLowerCase() === 'z') { ev.preventDefault(); doUndo(); return; }
      if (ev.ctrlKey && ev.key.toLowerCase() === 'y') { ev.preventDefault(); doRedo(); return; }
      if (ev.ctrlKey && ev.key.toLowerCase() === 'b') { ev.preventDefault(); NE.App.compile(); return; }
      if (ev.ctrlKey && ev.key.toLowerCase() === 'd') { ev.preventDefault(); NE.App.download(); return; }
      if (ev.ctrlKey && ev.key === 'ArrowDown') { ev.preventDefault(); branch(); return; }

      if (ev.key === 'F4') { ev.preventDefault(); closeInsertPop(); setPending('NO'); return; }
      if (ev.key === 'F5') { ev.preventDefault(); closeInsertPop(); setPending('NC'); return; }
      if (ev.key === 'F6') { ev.preventDefault(); closeInsertPop(); setPending('COIL'); return; }
      if (ev.key === 'F7') { ev.preventDefault(); closeInsertPop(); openInsPicker(); return; }

      let moved = false;
      if (ev.key === 'ArrowUp' && ED.cur.r > 0) { ED.cur.r--; moved = true; }
      const rowsNow = NE.rungRows(rg);
      if (ev.key === 'ArrowDown' && ED.cur.r < rowsNow - 1) { ED.cur.r++; moved = true; }
      if (ev.key === 'ArrowLeft' && ED.cur.c > 0) { ED.cur.c--; moved = true; }
      if (ev.key === 'ArrowRight' && ED.cur.c < NE.COLS - 1) { ED.cur.c++; moved = true; }
      if (moved) {
        ev.preventDefault();
        closeInsertPop();
        if (ED.sel) {
          const se = rg && NE.getCell(rg, ED.sel.r, ED.sel.c);
          if (se) {
            /* 有选中元件时方向键在元件之间跳 */
            const dir = ev.key === 'ArrowLeft' ? -1 : ev.key === 'ArrowRight' ? 1 : 0;
            if (dir) {
              let cc = ED.sel.c + dir;
              while (cc >= 0 && cc < NE.COLS && !NE.getCell(rg, ED.sel.r, cc)) cc += dir;
              if (cc >= 0 && cc < NE.COLS) { ED.sel.c = cc; ED.cur.c = cc; ED.cur.r = ED.sel.r; }
            }
          }
        }
        ED.updateCursor();
        updateHint();
      }
      if (ev.key === 'PageUp') { ev.preventDefault(); ED.rung = Math.max(0, ED.rung - 1); ED.sel = null; ED.render(); }
      if (ev.key === 'PageDown') { ev.preventDefault(); ED.rung = Math.min(list.length - 1, ED.rung + 1); ED.sel = null; ED.render(); }
    });
  };

  function setPending(t) {
    ED.pending = ED.pending === t ? null : t;
    renderTools();
    updateHint();
    if (ED.pending) NE.toast('放置：' + (NE.ELDEF[ED.pending] ? NE.ELDEF[ED.pending].label : ED.pending) + '（点格子放下）');
  }
  ED.setPending = setPending;

  /* ---------- 工具栏 ---------- */
  const TOOLS = [
    { t: null, label: '选择', icon: 'sel' },
    { t: 'NO', label: '常开触点 F4', icon: 'no' },
    { t: 'COIL', label: '线圈 F6', icon: 'coil' },
    { act: 'ins', label: '指令框 F7', icon: 'box' },
    { act: 'branch', label: '插入向下分支 Ctrl+↓', icon: 'br' },
    { sep: true },
    { act: 'vline', label: '插入 / 删除垂直线', icon: 'vline' },
    { act: 'hline', label: '插入 / 删除水平线', icon: 'hline' },
    { act: 'rowIns', label: '在当前行下方插入一行', icon: 'rowIns' },
    { act: 'rowDel', label: '删除当前行', icon: 'rowDel' },
    { sep: true },
    { act: 'del', label: '删除元件 Del', icon: 'del' },
    { sep: true },
    { act: 'up', label: '网络上移', icon: 'up' },
    { act: 'down', label: '网络下移', icon: 'down' },
    { act: 'props', label: '网络属性', icon: 'prop' }
  ];

  function icon(k) {
    const s = '<svg width="18" height="18" viewBox="0 0 20 20">';
    switch (k) {
      case 'sel': return s + '<path d="M5 3 L15 10 L10.5 11 L12.5 16 L10.5 17 L8.5 12 L5 15 Z" fill="currentColor"/></svg>';
      case 'no': return s + '<line x1="1" y1="10" x2="7" y2="10" stroke="currentColor" stroke-width="1.5"/><line x1="13" y1="10" x2="19" y2="10" stroke="currentColor" stroke-width="1.5"/><line x1="7" y1="3" x2="7" y2="17" stroke="currentColor" stroke-width="1.5"/><line x1="13" y1="3" x2="13" y2="17" stroke="currentColor" stroke-width="1.5"/></svg>';
      case 'nc': return s + '<line x1="1" y1="10" x2="7" y2="10" stroke="currentColor" stroke-width="1.5"/><line x1="13" y1="10" x2="19" y2="10" stroke="currentColor" stroke-width="1.5"/><line x1="7" y1="3" x2="7" y2="17" stroke="currentColor" stroke-width="1.5"/><line x1="13" y1="3" x2="13" y2="17" stroke="currentColor" stroke-width="1.5"/><line x1="5" y1="18" x2="15" y2="2" stroke="currentColor" stroke-width="1.3"/></svg>';
      case 'p': return s + '<line x1="1" y1="10" x2="7" y2="10" stroke="currentColor" stroke-width="1.5"/><line x1="13" y1="10" x2="19" y2="10" stroke="currentColor" stroke-width="1.5"/><line x1="7" y1="3" x2="7" y2="17" stroke="currentColor" stroke-width="1.5"/><line x1="13" y1="3" x2="13" y2="17" stroke="currentColor" stroke-width="1.5"/><path d="M3 14 V7 M1 10 L3 6 L5 10" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>';
      case 'n': return s + '<line x1="1" y1="10" x2="7" y2="10" stroke="currentColor" stroke-width="1.5"/><line x1="13" y1="10" x2="19" y2="10" stroke="currentColor" stroke-width="1.5"/><line x1="7" y1="3" x2="7" y2="17" stroke="currentColor" stroke-width="1.5"/><line x1="13" y1="3" x2="13" y2="17" stroke="currentColor" stroke-width="1.5"/><path d="M3 6 V13 M1 10 L3 14 L5 10" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>';
      case 'coil': return s + '<line x1="1" y1="10" x2="7" y2="10" stroke="currentColor" stroke-width="1.4"/><path d="M7 5 A5,5 0 0 0 7 15" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M13 5 A5,5 0 0 1 13 15" fill="none" stroke="currentColor" stroke-width="1.4"/><line x1="13" y1="10" x2="19" y2="10" stroke="currentColor" stroke-width="1.4"/></svg>';
      case 'set': return s + '<line x1="1" y1="10" x2="7" y2="10" stroke="currentColor" stroke-width="1.4"/><path d="M7 5 A5,5 0 0 0 7 15" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M13 5 A5,5 0 0 1 13 15" fill="none" stroke="currentColor" stroke-width="1.4"/><text x="10" y="12.5" font-size="7.5" fill="currentColor" text-anchor="middle">S</text></svg>';
      case 'rst': return s + '<line x1="1" y1="10" x2="7" y2="10" stroke="currentColor" stroke-width="1.4"/><path d="M7 5 A5,5 0 0 0 7 15" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M13 5 A5,5 0 0 1 13 15" fill="none" stroke="currentColor" stroke-width="1.4"/><text x="10" y="12.5" font-size="7.5" fill="currentColor" text-anchor="middle">R</text></svg>';
      case 'ton': return s + '<rect x="3" y="5" width="14" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.2"/><text x="10" y="12.5" font-size="7" fill="currentColor" text-anchor="middle">T</text></svg>';
      case 'cnt': return s + '<rect x="3" y="5" width="14" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.2"/><text x="10" y="12.5" font-size="7" fill="currentColor" text-anchor="middle">C</text></svg>';
      case 'cmp': return s + '<line x1="1" y1="10" x2="6" y2="10" stroke="currentColor" stroke-width="1.4"/><line x1="14" y1="10" x2="19" y2="10" stroke="currentColor" stroke-width="1.4"/><line x1="6" y1="4" x2="6" y2="16" stroke="currentColor" stroke-width="1.4"/><line x1="14" y1="4" x2="14" y2="16" stroke="currentColor" stroke-width="1.4"/><text x="10" y="12.5" font-size="7.5" fill="currentColor" text-anchor="middle">&gt;</text></svg>';
      case 'mov': return s + '<rect x="3" y="5" width="14" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.2"/><text x="10" y="12.5" font-size="7" fill="currentColor" text-anchor="middle">M</text></svg>';
      case 'br': return s + '<line x1="2" y1="6" x2="11" y2="6" stroke="currentColor" stroke-width="1.3"/><line x1="11" y1="6" x2="11" y2="15" stroke="currentColor" stroke-width="1.3"/><line x1="11" y1="15" x2="18" y2="15" stroke="currentColor" stroke-width="1.3"/><line x1="11" y1="6" x2="18" y2="6" stroke="currentColor" stroke-width="1.3"/></svg>';
      case 'brUp': return s + '<line x1="2" y1="14" x2="11" y2="14" stroke="currentColor" stroke-width="1.3"/><line x1="11" y1="5" x2="11" y2="14" stroke="currentColor" stroke-width="1.3"/><line x1="11" y1="5" x2="18" y2="5" stroke="currentColor" stroke-width="1.3"/><line x1="11" y1="14" x2="18" y2="14" stroke="currentColor" stroke-width="1.3"/></svg>';
      case 'box': return s + '<rect x="2" y="6" width="16" height="9" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.2"/><text x="10" y="13" font-size="7" fill="currentColor" text-anchor="middle" font-family="monospace">F</text></svg>';
      case 'not': return s + '<rect x="3" y="5" width="14" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.2"/><text x="10" y="12.5" font-size="7" fill="currentColor" text-anchor="middle" font-family="monospace">NOT</text></svg>';
      case 'vline': return s + '<line x1="10" y1="2" x2="10" y2="18" stroke="currentColor" stroke-width="1.6"/><line x1="3" y1="6" x2="10" y2="6" stroke="currentColor" stroke-width="1.2"/><line x1="10" y1="14" x2="17" y2="14" stroke="currentColor" stroke-width="1.2"/></svg>';
      case 'hline': return s + '<line x1="2" y1="10" x2="18" y2="10" stroke="currentColor" stroke-width="1.6"/></svg>';
      case 'math': return s + '<text x="5" y="9" font-size="10" fill="currentColor" text-anchor="middle" font-family="monospace">+</text><text x="13" y="16" font-size="10" fill="currentColor" text-anchor="middle" font-family="monospace">−</text></svg>';
      case 'logic': return s + '<path d="M3 5 H9 A7 7 0 0 1 9 15 H3 Z" fill="none" stroke="currentColor" stroke-width="1.3"/><line x1="1" y1="8" x2="3" y2="8" stroke="currentColor" stroke-width="1.1"/><line x1="1" y1="12" x2="3" y2="12" stroke="currentColor" stroke-width="1.1"/><line x1="16" y1="10" x2="19" y2="10" stroke="currentColor" stroke-width="1.1"/></svg>';
      case 'shift': return s + '<path d="M3 7 H13 M10 4 L13 7 L10 10" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M17 13 H7 M10 10 L7 13 L10 16" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>';
      case 'conv': return s + '<text x="2" y="13" font-size="8" fill="currentColor" font-family="monospace">A</text><path d="M7 10 H12 M10 7 L13 10 L10 13" fill="none" stroke="currentColor" stroke-width="1.2"/><text x="14" y="13" font-size="8" fill="currentColor" font-family="monospace">B</text></svg>';
      case 'prog': return s + '<rect x="2" y="3" width="7" height="5" rx="1" fill="none" stroke="currentColor" stroke-width="1.2"/><rect x="2" y="12" width="7" height="5" rx="1" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M9 5.5 H15 V14.5 H9" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M13 12.5 L15 14.5 L13 16.5" fill="none" stroke="currentColor" stroke-width="1.1"/></svg>';
      case 'comm': return s + '<circle cx="4" cy="14" r="2.2" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="16" cy="6" r="2.2" fill="none" stroke="currentColor" stroke-width="1.2"/><line x1="5.6" y1="12.6" x2="14.4" y2="7.4" stroke="currentColor" stroke-width="1.2"/></svg>';
      case 'rowIns': return s + '<line x1="2" y1="8" x2="18" y2="8" stroke="currentColor" stroke-width="1.4"/><line x1="2" y1="15" x2="18" y2="15" stroke="currentColor" stroke-width="1.4"/><line x1="10" y1="10" x2="10" y2="13" stroke="currentColor" stroke-width="1.4"/></svg>';
      case 'rowDel': return s + '<line x1="2" y1="8" x2="18" y2="8" stroke="currentColor" stroke-width="1.4"/><line x1="2" y1="15" x2="18" y2="15" stroke="currentColor" stroke-width="1.4"/><line x1="6" y1="11.5" x2="14" y2="11.5" stroke="currentColor" stroke-width="1.4"/></svg>';
      case 'del': return s + '<path d="M4 6 H16 M8 6 V4 H12 V6 M6 6 L7 17 H13 L14 6" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>';
      case 'up': return s + '<path d="M10 16 V5 M5 10 L10 4 L15 10" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';
      case 'down': return s + '<path d="M10 4 V15 M5 10 L10 16 L15 10" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';
      case 'prop': return s + '<rect x="3" y="3" width="14" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.3"/><line x1="6" y1="7" x2="14" y2="7" stroke="currentColor" stroke-width="1.2"/><line x1="6" y1="10" x2="14" y2="10" stroke="currentColor" stroke-width="1.2"/><line x1="6" y1="13" x2="11" y2="13" stroke="currentColor" stroke-width="1.2"/></svg>';
    }
    return s + '</svg>';
  }

  function renderTools() {
    const box = document.getElementById('pgTool');
    if (!box) return;
    let h = '';
    TOOLS.forEach(function (t, i) {
      if (t.sep) { h += '<div class="tb-sep"></div>'; return; }
      const on = t.t !== undefined && ED.pending === t.t && t.t !== null ? ' on' : '';
      h += `<button class="tool${on}" data-tool="${i}" title="${NE.esc(t.label)}">${icon(t.icon)}</button>`;
    });
    h += '<div class="tb-sep"></div>';
    /* 连续放置开关：默认关闭，符合 Micro/WIN 一次一个的习惯 */
    h += `<button class="tool${ED.repeat ? ' on' : ''}" id="toolRepeat" title="连续放置（放完不退出插入状态）">`;
    h += `<svg width="18" height="18" viewBox="0 0 20 20"><path d="M6 3 v8 a3 3 0 0 0 3 3 h5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M11 11 l3 3 l-3 3" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>`;
    h += `</button>`;
    h += `<span class="hint" id="pgHint" style="padding-left:8px;flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"></span>`;
    box.innerHTML = h;

    box.querySelectorAll('[data-tool]').forEach(function (b) {
      b.onclick = function () {
        closeInsertPop();
        const t = TOOLS[+b.getAttribute('data-tool')];
        if (t.t === null && t.act === undefined) { ED.pending = null; ED.sel = null; renderTools(); ED.updateCursor(); updateHint(); return; }
        if (t.act === 'branch') { branch(); return; }
        if (t.act === 'vline') { toggleV(); return; }
        if (t.act === 'hline') { toggleH(); return; }
        if (t.act === 'rowIns') { insertRow(); return; }
        if (t.act === 'rowDel') { deleteRow(); return; }
        if (t.act === 'ins') { openInsPicker(); return; }
        if (t.act === 'del') { delAt(ED.cur.r, ED.cur.c); return; }
        if (t.act === 'props') { openNetProps(ED.rung); return; }
        if (t.act === 'up') { moveRung(-1); return; }
        if (t.act === 'down') { moveRung(1); return; }
        ED.pending = t.t;
        renderTools();
        updateHint();
      };
    });
    const rep = document.getElementById('toolRepeat');
    if (rep) rep.onclick = function () { ED.repeat = !ED.repeat; renderTools(); };
    updateHint();
  }
  ED.renderTools = renderTools;

  /* 指令框选择面板：比在左侧树里翻找快，F7 打开。
     比较触点不算指令框，走插入触点面板或指令树。 */
  const QUICK_INS = [
    ['定时器', ['TON', 'TOF', 'TONR']],
    ['计数器', ['CTU', 'CTD']],
    ['移动', ['MOVW', 'MOVD', 'MOVR', 'BLKMOV']],
    ['整数运算', ['ADD_I', 'SUB_I', 'MUL_I', 'DIV_I']],
    ['通信', ['GET', 'PUT', 'MBUS_INIT', 'MBUS_MSG', 'MBUS_SLAVE']]
  ];
  function openInsPicker() {
    let h = `<div class="modal-h">插入指令框<button class="x" data-act="cancel">✕</button></div><div class="modal-b">`;
    QUICK_INS.forEach(function (g) {
      h += `<div class="sec-t" style="margin-top:6px">${NE.esc(g[0])}</div><div class="chips">`;
      g[1].forEach(function (t) {
        const d = NE.ELDEF[t];
        h += `<button type="button" class="chip" data-pick="${t}">${NE.esc(d ? d.label : t)}</button>`;
      });
      h += `</div>`;
    });
    h += `<div class="hint" style="margin-top:12px">选中后到编辑区点格子放下；也可以直接用左侧指令树拖拽。</div>`;
    h += `</div><div class="modal-f"><button class="btn" data-act="cancel">取消</button></div>`;
    let closer = null;
    closer = NE.dialog(h, function () { return true; }, function (root) {
      root.querySelectorAll('[data-pick]').forEach(function (b) {
        b.onclick = function () {
          ED.pending = b.getAttribute('data-pick');
          if (closer) closer();
          renderTools();
          updateHint();
          NE.toast('放置：' + (NE.ELDEF[ED.pending] ? NE.ELDEF[ED.pending].label : ED.pending) + '（点格子放下）');
        };
      });
    });
  }
  ED.openInsPicker = openInsPicker;
  function moveRung(dir) {
    const list = rungs();
    const i = ED.rung, j = i + dir;
    if (j < 0 || j >= list.length) return;
    snap();
    const t = list[i]; list[i] = list[j]; list[j] = t;
    ED.rung = j;
    ED.sel = null;
    ED.render();
    if (NE.App && NE.App.autoSave) NE.App.autoSave();
  }

  /* ---------- 指令树 ---------- */
  const TREE = [
    ['bit', '位逻辑', ['NO', 'NC', 'P', 'N', 'NOT', 'COIL', 'SET', 'RST']],
    ['tim', '定时器', ['TON', 'TOF', 'TONR']],
    ['cnt', '计数器', ['CTU', 'CTD']],
    ['cmp', '比较', ['CMP']],
    ['mov', '移动', ['MOVB', 'MOVW', 'MOVD', 'MOVR', 'BLKMOV', 'SWAP']],
    ['math', '整数 / 浮点运算', ['ADD_I', 'SUB_I', 'MUL_I', 'DIV_I', 'ADD_DI', 'SUB_DI', 'MUL_DI', 'DIV_DI', 'ADD_R', 'SUB_R', 'MUL_R', 'DIV_R', 'SQRT', 'INC_W', 'DEC_W']],
    ['logic', '逻辑运算', ['AND_B', 'OR_B', 'XOR_B', 'INV_B', 'AND_W', 'OR_W', 'XOR_W', 'AND_D', 'OR_D', 'XOR_D']],
    ['shift', '移位 / 循环', ['SHL_B', 'SHR_B', 'ROL_B', 'ROR_B', 'SHL_W', 'SHR_W', 'ROL_W', 'ROR_W', 'SHL_D', 'SHR_D']],
    ['conv', '转换', ['BTI', 'ITB', 'ITD', 'DTI', 'ROUND', 'TRUNC', 'DTR']],
    ['prog', '程序控制', ['CALL', 'RET', 'END', 'JMP', 'LBL']],
    ['comm', '通信', ['GET', 'PUT', 'MBUS_INIT', 'MBUS_MSG', 'MBUS_SLAVE']]
  ];

  ED.renderIns = function () {
    const box = document.getElementById('insBody');
    if (!box) return;
    box.innerHTML = `<input class="ins-q" id="insQ" placeholder="搜索指令…" spellcheck="false"><div id="insList"></div>`;
    const q = box.querySelector('#insQ');
    q.value = ED.insQ || '';
    q.oninput = function () {
      ED.insQ = q.value.trim();
      renderInsList();
    };
    renderInsList();
  };

  /* 指令树左侧小图标：同类指令复用同一个图形 */
  function insIcon(t) {
    const d = NE.ELDEF[t];
    if (!d) return 'box';
    if (d.kind === 'contact') return { NO: 'no', NC: 'nc', P: 'p', N: 'n' }[t] || 'no';
    if (d.kind === 'coil') return { COIL: 'coil', SET: 'set', RST: 'rst' }[t] || 'coil';
    switch (d.cat) {
      case 'tim': return 'ton';
      case 'cnt': return 'cnt';
      case 'cmp': return 'cmp';
      case 'mov': return 'mov';
      case 'math': return 'math';
      case 'logic': return 'logic';
      case 'shift': return 'shift';
      case 'conv': return 'conv';
      case 'prog': return 'prog';
      case 'comm': return 'comm';
    }
    return 'box';
  }

  function renderInsList() {
    const list = document.getElementById('insList');
    if (!list) return;
    const q = (ED.insQ || '').toLowerCase();
    let h = '';
    TREE.forEach(function (g) {
      const groupHit = q && g[1].toLowerCase().indexOf(q) >= 0;
      const items = g[2].filter(function (t) {
        if (!q || groupHit) return true;
        const d = NE.ELDEF[t];
        const nm = (d ? d.label : t).toLowerCase();
        return nm.indexOf(q) >= 0 || t.toLowerCase().indexOf(q) >= 0;
      });
      if (!items.length) return;
      const closed = ED.insClosed[g[0]] && !q ? ' closed' : '';
      h += `<div class="ins-grp"><div class="ins-h${closed}" data-grp="${g[0]}"><span class="ar">▾</span>${NE.esc(g[1])}</div><div class="ins-items">`;
      items.forEach(function (t) {
        const d = NE.ELDEF[t];
        h += `<div class="ins-i" draggable="true" data-ins="${t}" title="${NE.esc(d ? d.label : t)}"><span class="ins-ic">${icon(insIcon(t))}</span><span>${NE.esc(d ? d.label : t)}</span></div>`;
      });
      h += `</div></div>`;
    });
    if (!h) h = '<div class="hint" style="padding:8px 10px">没有匹配的指令</div>';
    list.innerHTML = h;

    list.querySelectorAll('.ins-h').forEach(function (el) {
      el.onclick = function () {
        const k = el.getAttribute('data-grp');
        ED.insClosed[k] = !ED.insClosed[k];
        el.classList.toggle('closed');
      };
    });
    list.querySelectorAll('[data-ins]').forEach(function (el) {
      const t = el.getAttribute('data-ins');
      el.onclick = function () {
        ED.pending = t;
        renderTools();
        updateHint();
        NE.toast('放置：' + (NE.ELDEF[t] ? NE.ELDEF[t].label : t) + '（点格子放下）');
      };
      el.ondblclick = function () {
        ED.pending = t;
        insertFromTree(t);
      };
      el.addEventListener('dragstart', function (ev) {
        ED.dragType = t;
        try { ev.dataTransfer.setData('text/plain', t); } catch (e) { }
        ev.dataTransfer.effectAllowed = 'copy';
      });
      el.addEventListener('dragend', function () { ED.dragType = null; });
    });
  }

  /* 双击指令树：从光标位置向右找第一个能放下的格子。
     直接放在光标处经常撞上已有元件，学生会以为"点了没反应"。 */
  function insertFromTree(t) {
    const rg = rungs()[ED.rung];
    if (!rg) return;
    const r = ED.cur.r;
    for (let cc = ED.cur.c; cc < NE.COLS; cc++) {
      if (!canPlace(rg, r, cc, t)) { place(r, cc, t); return; }
    }
    for (let cc = 0; cc < ED.cur.c; cc++) {
      if (!canPlace(rg, r, cc, t)) { place(r, cc, t); return; }
    }
    NE.toast('这一行放不下了，先新建一个网络', 'err');
  }

  /* 供 Node 侧回归测试使用：不依赖 DOM 的纯函数 */
  ED._rungSVG = rungSVG;
  ED._canPlace = canPlace;
  ED._spotAt = function (rg, r, c, frac) { return NE.insertSpot(rg, r, c, frac); };

  /* ---------- 监控节流刷新 ---------- */
  ED.startWatch = function () {
    if (ED.watchT) return;
    ED.watchT = setInterval(function () {
      if (NE.S.ws !== 'pg') return;
      ED.updateFlow();
    }, 120);
  };

})(window.NE = window.NE || {});
