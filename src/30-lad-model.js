/* ============================================================
   30-lad-model.js  梯形图数据模型 · 编译 · 能流求值
   ============================================================ */
(function (NE) {
  'use strict';

  /* 每个网络的行数不再是固定的 3 行。
     新建网络默认 1 行，插入分支/插入行时按需增加，上限 10 行
     （Micro/WIN 一个网络可以更多，教学场景 10 行足够画清任何逻辑）。 */
  NE.MAX_ROWS = 10;
  NE.ROWS = NE.MAX_ROWS;   // 兼容旧引用
  NE.COLS = 12;   // 每网络 12 个元件位

  /* 读一个网络实际有多少行。旧工程没有 rows 字段时按元件/垂直线推算。 */
  /* 取 rows 字段和实际内容两者的较大值。
     新建的网络 rows 默认 1，之后往第 2 行放元件时 rows 字段不会自动变，
     所以必须以实际元件/垂直线的位置为准。 */
  NE.rungRows = function (rung) {
    if (!rung) return 1;
    let n = Math.max(1, rung.rows || 1);
    for (const k in rung.cells) {
      const r = +k.split(',')[0];
      if (r + 1 > n) n = r + 1;
    }
    for (const k in rung.v) {
      const r = +k.split(',')[0];
      if (r + 1 > n) n = r + 1;
    }
    return Math.min(n, NE.MAX_ROWS);
  };

  /* 导入工程 / 加载实验后统一补齐 rows，避免旧数据只画出一行 */
  NE.normalizeRungs = function (prog) {
    if (!prog) return;
    /* 比较触点旧版用 'W' 表示整数，统一迁到 'I'，避免对话框选不到当前值 */
    function fixCmp(rungsArr) {
      (rungsArr || []).forEach(function (r) {
        Object.keys(r.cells || {}).forEach(function (k) {
          const e = r.cells[k];
          if (e && e.t === 'CMP' && e.kind === 'W') e.kind = 'I';
        });
      });
    }
    fixCmp(prog.main);
    (prog.subs || []).forEach(function (s) { fixCmp(s.rungs); });
    (prog.main || []).forEach(function (r) { r.rows = NE.rungRows(r); });
    (prog.subs || []).forEach(function (s) {
      (s.rungs || []).forEach(function (r) { r.rows = NE.rungRows(r); });
    });
  };

  /* ---------- 构造 ---------- */
  NE.newRung = function (title) {
    return {
      id: NE.uid('r'),
      title: title || 'Network',
      comment: '',
      rows: 1,
      cells: {},
      h: {},
      v: {}
    };
  };

  NE.cloneRung = function (rung) {
    const n = NE.clone(rung);
    n.id = NE.uid('r');
    for (const k in n.cells) {
      if (n.cells[k]) n.cells[k].id = NE.uid('e');
    }
    return n;
  };

  NE.cellKey = function (r, c) { return r + ',' + c; };

  NE.getCell = function (rung, r, c) {
    return rung.cells[r + ',' + c] || null;
  };

  NE.setCell = function (rung, r, c, el) {
    const k = r + ',' + c;
    if (el) rung.cells[k] = el;
    else delete rung.cells[k];
  };

  /* 某格是否被功能框覆盖（返回覆盖它的起始列） */
  NE.coveredBy = function (rung, r, c) {
    for (let cc = c - 1; cc >= 0; cc--) {
      const el = NE.getCell(rung, r, cc);
      if (!el) continue;
      const d = NE.ELDEF[el.t];
      if (d && d.w && cc + d.w > c) return cc;
      break;
    }
    return -1;
  };

  /* 元件占用宽度 */
  NE.elW = function (el) {
    const d = el && NE.ELDEF[el.t];
    return (d && d.w) || 1;
  };

  /* ---------- 行内线圈位置 ---------- */
  /* Micro/WIN SMART 规则：线圈是本行的终点，右侧不允许再放任何元件。
     返回该行线圈所在列，没有则返回 -1。 */
  NE.coilCol = function (rung, r) {
    for (let c = 0; c < NE.COLS; c++) {
      const el = NE.getCell(rung, r, c);
      if (!el) continue;
      const d = NE.ELDEF[el.t];
      if (d && d.kind === 'coil') return c;
    }
    return -1;
  };

  /* ---------- 自动连线 ---------- */
  /* 在 (r,c) 放下元件后，补齐与左侧元件的水平连接。
     注意：不再自动创建垂直线。以前只要 r>0 就往上一行连一条竖线，
     会凭空造出并联支路（在第 2 行单独放个触点却和第 1 行短接）。
     并联必须走「插入分支」显式建立。 */
  /* 点击落在元件格的哪一半，决定"插在它前面还是后面"。
     frac = 点击位置在命中区里的相对比例（0 = 左边界，1 = 右边界）。
     真实 Micro/WIN 里光标在元件右侧，插入就排在该元件之后；
     以前整格一刀切，点线圈右侧也当成"插在线圈前面"，
     结果新元件跑到线圈左边、把线圈挤走了。
     功能框占多格，内部点击仍按框首处理（框是一个整体）。 */
  NE.insertSpot = function (rung, r, c, frac) {
    if (frac == null) return c;
    const el = NE.getCell(rung, r, c);
    if (!el) return c;                    /* 空格：点哪就放哪 */
    if (NE.elW(el) > 1) return c;         /* 功能框不拆左右 */
    return frac >= 0.5 ? c + 1 : c;
  };

  NE.autoWire = function (rung, r, c) {
    const w = NE.elW(NE.getCell(rung, r, c));
    if (c > 0) rung.h[r + ',' + (c - 1)] = true;
    for (let i = 1; i < w; i++) rung.h[r + ',' + (c + i - 1)] = true;
    /* 右邻紧接着元件时，把两者之间那段导线补上。
       插入操作会把右侧元件（连同它左边的导线）整体右移，
       新元件与右邻之间就空出一段；不补的话能流到此为止，
       编译会报"没有连接到左侧母线"。 */
    if (NE.getCell(rung, r, c + w)) rung.h[r + ',' + (c + w - 1)] = true;
  };

  /* 插入列：把 at 及其右边的元件、导线、垂直线整体右移 n 格。
     用于"在已有元件处插入，后续自动后移"。返回 null 或错误文字。 */
  NE.canInsertCols = function (rung, at, n) {
    let maxCell = -1, maxV = -1, maxH = -1;
    for (const k in rung.cells) {
      const c = +k.split(',')[1];
      const end = c + NE.elW(rung.cells[k]) - 1;
      if (end > maxCell) maxCell = end;
    }
    for (const k in rung.v) {
      const c = +k.split(',')[1];
      if (c > maxV) maxV = c;
    }
    for (const k in rung.h) {
      const c = +k.split(',')[1];
      if (c > maxH) maxH = c;
    }
    if (maxCell + n > NE.COLS - 1) return '右侧空间不够：插入后元件会超出第 ' + NE.COLS + ' 列';
    if (maxV + n > NE.COLS - 1) return '右侧空间不够：插入后分支线会超出边界';
    if (maxH + n > NE.COLS - 2) return '右侧空间不够：插入后导线会超出边界';
    return null;
  };

  /* 找出第 r 行（r>0）上包含列 c 的并联分支。
     同一行上边界的垂直线按列排序后两两配对，[cL, cR) 就是这一支的内容范围；
     c === cR 表示落在分支右侧的汇合点上（那里通常没有元件，只有一条垂直线）。 */
  NE.branchPairAt = function (rung, r, c) {
    if (r <= 0) return null;
    const cols = [];
    for (const k in rung.v) {
      const p = k.split(','), vr = +p[0], vc = +p[1];
      if (vr === r - 1) cols.push(vc);
    }
    cols.sort(function (a, b) { return a - b; });
    for (let i = 0; i + 1 < cols.length; i += 2) {
      const cL = cols[i], cR = cols[i + 1];
      if (c >= cL && c <= cR) return { cL: cL, cR: cR };
    }
    return null;
  };

  /* 在并联分支行里插入元件。
     分支行不能像主行那样把整个网络一起右移 —— 那样主行的元件会跟着跑，
     逻辑全乱。正确的做法是：
       1. 本分支从插入点往右的内容加宽 n 格；
       2. 分支右侧汇合点及其右边所有内容整体右移 n 格（主行也跟着让位）；
       3. 保持左端汇合点不动，补上插入点与汇合点之间的导线。 */
  NE.insertColsInBranch = function (rung, r, at, n) {
    const pair = NE.branchPairAt(rung, r, at);
    if (!pair) return '这一行不是并联分支，无法判断插入范围';
    if (at < pair.cL || at > pair.cR) return '插入位置不在并联分支内';
    const err = NE.canInsertCols(rung, at, n);
    if (err) return err;

    const cR = pair.cR;
    const rows = NE.rungRows(rung);

    /* 记下插入前哪些行在汇合点处是连通的，移位后要把中间空出的这段补上 */
    const bridgeRows = [];
    for (let rr = 0; rr < rows; rr++) {
      if (rung.h[rr + ',' + (cR - 1)]) bridgeRows.push(rr);
    }

    const nc = {}, nh = {}, nv = {};
    for (const k in rung.cells) {
      const p = k.split(','), rr = +p[0], cc = +p[1];
      let to = cc;
      if (cc >= cR) to = cc + n;                        /* 汇合点右边整体让位 */
      else if (rr === r && cc >= at) to = cc + n;       /* 本分支内容加宽 */
      nc[rr + ',' + to] = rung.cells[k];
    }
    for (const k in rung.h) {
      const p = k.split(','), rr = +p[0], cc = +p[1];
      let to = cc;
      if (cc >= cR) to = cc + n;
      else if (rr === r && cc >= at) to = cc + n;
      nh[rr + ',' + to] = rung.h[k];
    }
    for (const k in rung.v) {
      const p = k.split(','), vr = +p[0], vc = +p[1];
      let to = vc;
      if (vc >= cR) to = vc + n;
      else if (vr === r - 1) {
        if (vc > at) to = vc + n;                       /* 分支内部的汇合点 */
      } else if (vr >= r && vc >= at) {
        to = vc + n;                                    /* 挂在分支下面的嵌套分支 */
      }
      nv[vr + ',' + to] = rung.v[k];
    }
    rung.cells = nc; rung.h = nh; rung.v = nv;

    /* 分支行从插入点一直补到新汇合点，保证支路是通的 */
    for (let cc = at; cc <= cR + n - 1; cc++) rung.h[r + ',' + cc] = true;
    /* 主行/其它行原来跨过汇合点的，补上让位后空出的那几格 */
    bridgeRows.forEach(function (rr) {
      for (let cc = cR - 1; cc <= cR + n - 1; cc++) rung.h[rr + ',' + cc] = true;
    });
    return null;
  };

  NE.insertCols = function (rung, at, n) {
    const err = NE.canInsertCols(rung, at, n);
    if (err) return err;
    const rows = NE.rungRows(rung);

    /* 横线跨过插入点时，右移后中间会空出一段，必须补上，
       否则并联分支的导线会被拉断。 */
    const bridge = [];
    for (let r = 0; r < rows; r++) {
      if (!rung.h[r + ',' + (at - 1)]) continue;
      /* 右侧可能接着横线，也可能是分支的终点（垂直线）；
         两种情况右移后都要把中间空出的这段补上。 */
      const cont = rung.h[r + ',' + at]
        || rung.v[(r - 1) + ',' + at]
        || rung.v[r + ',' + at];
      if (cont) bridge.push(r);
    }

    const nc = {}, nh = {}, nv = {};
    for (const k in rung.cells) {
      const p = k.split(','), r = +p[0], c = +p[1];
      nc[r + ',' + (c >= at ? c + n : c)] = rung.cells[k];
    }
    for (const k in rung.h) {
      const p = k.split(','), r = +p[0], c = +p[1];
      nh[r + ',' + (c >= at ? c + n : c)] = rung.h[k];
    }
    for (const k in rung.v) {
      const p = k.split(','), r = +p[0], c = +p[1];
      nv[r + ',' + (c >= at ? c + n : c)] = rung.v[k];
    }
    rung.cells = nc; rung.h = nh; rung.v = nv;

    bridge.forEach(function (r) {
      for (let cc = at; cc < at + n; cc++) rung.h[r + ',' + cc] = true;
    });
    return null;
  };

  /* 线圈放到 (r,c) 时，右侧连线、分支线全部断开 */
  NE.cutRight = function (rung, r, c) {
    for (let cc = c; cc < NE.COLS; cc++) delete rung.h[r + ',' + cc];
    const rows = NE.rungRows(rung);
    for (let rr = 0; rr < rows - 1; rr++) delete rung.v[rr + ',' + (c + 1)];
    for (const k in rung.v) {
      const p = k.split(','), vr = +p[0], vc = +p[1];
      if (vr === r && vc > c) delete rung.v[k];
    }
  };

  /* 删除元件时清理悬空连线 */
  NE.cleanWires = function (rung) {
    for (const k in rung.h) {
      const p = k.split(','), r = +p[0], c = +p[1];
      if (!NE.getCell(rung, r, c) && !NE.getCell(rung, r, c + 1)) delete rung.h[k];
    }
    /* 垂直线两端都必须还有"路"（元件或导线），否则就是删元件后留下的残线。
       只看同列有没有元件是不够的：分支端点常常落在空格子上，靠横线接入。 */
    const hasPath = function (r, c) {
      return !!NE.getCell(rung, r, c)
        || !!rung.h[r + ',' + (c - 1)]
        || !!rung.h[r + ',' + c];
    };
    const dead = [];
    for (const k in rung.v) {
      const p = k.split(','), r = +p[0], c = +p[1];
      if (!hasPath(r, c) || !hasPath(r + 1, c)) dead.push(k);
    }
    dead.forEach(function (k) { delete rung.v[k]; });
  };

  /* ---------- 编译 ---------- */
  NE.compileProgram = function (plc) {
    const errors = [], warnings = [];
    const subNames = {};
    plc.prog.subs.forEach(function (s) {
      if (subNames[s.name]) errors.push({ net: -1, msg: '子程序 ' + s.name + ' 重名' });
      subNames[s.name] = true;
    });

    const subMap = {};
    const subs = plc.prog.subs.map(function (s) {
      const nets = s.rungs.map(function (rg, i) {
        return NE.compileRung(rg, plc, s.name + ' #' + (i + 1), errors, warnings);
      });
      subMap[s.name] = nets;
      return { name: s.name, nets: nets };
    });

    const main = plc.prog.main.map(function (rg, i) {
      return NE.compileRung(rg, plc, 'Network ' + (i + 1), errors, warnings);
    });

    /* 检查 CALL 目标 */
    function scanNets(nets) {
      nets.forEach(function (net) {
        for (let r = 0; r < net.rows; r++) {
          for (let c = 0; c < net.cols; c++) {
            const el = net.cell[r][c];
            if (el && el.t === 'CALL' && !subNames[el.sub]) {
              errors.push({ net: 0, msg: '调用了不存在的子程序 ' + (el.sub || '(空)'), rung: net.id });
            }
          }
        }
      });
    }
    scanNets(main);
    subs.forEach(function (s) { scanNets(s.nets); });

    /* 跳转标号：同一程序块内必须存在，且不能重名 */
    function scanLabels(nets, scope) {
      const labels = {};
      nets.forEach(function (net) {
        for (let r = 0; r < net.rows; r++) {
          for (let c = 0; c < net.cols; c++) {
            const el = net.cell[r][c];
            if (!el || el.t !== 'LBL') continue;
            const l = String(el.lbl || '').trim();
            if (!l) {
              errors.push({ net: 0, msg: scope + '：标号不能为空', rung: net.id });
            } else if (labels[l]) {
              errors.push({ net: 0, msg: scope + '：标号 ' + l + ' 重复定义', rung: net.id });
            } else {
              labels[l] = true;
            }
          }
        }
      });
      nets.forEach(function (net) {
        for (let r = 0; r < net.rows; r++) {
          for (let c = 0; c < net.cols; c++) {
            const el = net.cell[r][c];
            if (!el || el.t !== 'JMP') continue;
            const l = String(el.lbl || '').trim();
            if (!l) {
              errors.push({ net: 0, msg: scope + '：跳转指令的标号不能为空', rung: net.id });
            } else if (!labels[l]) {
              errors.push({ net: 0, msg: scope + '：跳转标号 ' + l + ' 不存在', rung: net.id });
            }
          }
        }
      });
    }
    scanLabels(main, '主程序');
    subs.forEach(function (s) { scanLabels(s.nets, s.name); });

    /* 跨网络双线圈：同一地址被多个 = 线圈驱动，后者会覆盖前者 */
    const coilSeen = {};
    function scanCoils(nets, scope) {
      nets.forEach(function (net) {
        for (let r = 0; r < net.rows; r++) {
          for (let c = 0; c < net.cols; c++) {
            const el = net.cell[r][c];
            if (!el || el.t !== 'COIL' || !el.addr) continue;
            const a = String(el.addr).toUpperCase();
            if (coilSeen[a]) {
              warnings.push({ net: 2, msg: '线圈 ' + a + ' 在多个地方重复输出（' + scope + '，最后一次生效）', rung: net.id });
            }
            coilSeen[a] = true;
          }
        }
      });
    }
    scanCoils(main, '主程序');
    subs.forEach(function (s) { scanCoils(s.nets, s.name); });

    /* ---------- 扩展模块地址检查 ----------
       和真机一样只出"警告"：没组态模块的地址照样能写，只是没有信号。
       重点是告诉学生这个点属于哪个位置、那个位置装的是什么模块。 */
    const expSeen = {};
    function expProblem(a, info) {
      const slot = info.slot;
      if (slot >= NE.EM_MAX) {
        return a.text + ' 超出 6 个扩展位置的范围（EM0–EM5）';
      }
      const b = NE.emBase(slot);
      const type = NE.emType(plc, slot);
      const d = NE.EM_TYPES[type];
      const pos = 'EM' + slot;

      if (info.kind === 'DI' || info.kind === 'DO') {
        const isDi = info.kind === 'DI';
        const pre = isDi ? 'I' : 'Q';
        const baseByte = isDi ? b.diByte : b.doByte;
        if (!d) return pos + ' 位置没有组态模块，' + a.text + ' 不会有信号（系统块 → 扩展模块）';
        if (!(isDi ? d.di : d.do)) {
          return pos + ' 是 ' + d.name + '（' + d.label + '），没有开关量' + (isDi ? '输入' : '输出') + '点，' + a.text + ' 无效';
        }
        if (a.byte !== baseByte) {
          return pos + ' 的 ' + d.name + ' 只占 ' + pre + baseByte + '.0–' + pre + baseByte + '.7，' +
            a.text + ' 是保留地址；下一个位置仍从 ' + pre + (baseByte + 4) + '.0 开始';
        }
        return null;
      }

      const isAi = info.kind === 'AI';
      const preA = isAi ? 'AIW' : 'AQW';
      const baseByte = isAi ? b.aiByte : b.aqByte;
      if (!d) return pos + ' 位置没有组态模块，' + a.text + ' 读不到值（系统块 → 扩展模块）';
      if (!(isAi ? d.ai : d.ao)) {
        return pos + ' 是 ' + d.name + '（' + d.label + '），没有模拟量' + (isAi ? '输入' : '输出') + '，' + a.text + ' 无效';
      }
      const n = isAi ? d.ai : d.ao;
      if (a.byte < baseByte || a.byte > baseByte + (n - 1) * 2) {
        const last = preA + (baseByte + (n - 1) * 2);
        return pos + ' 的 ' + d.name + ' 只有 ' + n + ' 路（' + preA + baseByte + '–' + last + '），' +
          a.text + ' 是保留地址；下一个位置从 ' + preA + (baseByte + 16) + ' 开始';
      }
      return null;
    }
    function scanExpansion(nets) {
      nets.forEach(function (net) {
        let msg = '';
        for (let r = 0; r < net.rows && !msg; r++) {
          for (let c = 0; c < net.cols && !msg; c++) {
            const el = net.cell[r][c];
            if (!el) continue;
            for (const f in el) {
              if (typeof el[f] !== 'string') continue;
              const a = NE.parseAddr(el[f]);
              if (!a) continue;
              const info = NE.emSlotOfAddr(a);
              if (!info) continue;
              const p = expProblem(a, info);
              if (p) { msg = p; break; }
            }
          }
        }
        if (msg && !expSeen[msg]) {
          expSeen[msg] = true;
          warnings.push({ net: 5, msg: net.title + '：' + msg, rung: net.id });
        }
      });
    }
    scanExpansion(main);
    subs.forEach(function (s) { scanExpansion(s.nets); });

    return { main: main, subs: subs, subMap: subMap, errors: errors, warnings: warnings };
  };

  /* 这个元件会不会真正"产生结果"。
     触点和比较触点是条件，取反 NOT 也只是条件；只有线圈、置位/复位、
     以及会写存储器/定时器/计数器的功能框才算输出。 */
  NE.elIsOutput = function (el) {
    const d = NE.ELDEF[el.t];
    if (!d) return false;
    if (d.kind === 'coil') return true;
    if (d.kind === 'box') return el.t !== 'NOT';
    return false;
  };

  /* 静态能流：判断每个元件是否能从左侧母线到达。
     和 execNet 的列推进一致，但不执行指令，只看连线通不通。 */
  NE.analyzeFlow = function (cell, h, v) {
    const R = cell.length, C = NE.COLS;
    const reach = [];
    for (let r = 0; r < R; r++) reach.push(new Array(C).fill(false));

    let flow = new Array(R).fill(false);
    let outputReached = false;

    for (let c = 0; c < C; c++) {
      const inF = new Array(R).fill(false);
      if (c === 0) {
        inF[0] = true;                 /* 左侧母线只接主行 */
      } else {
        for (let r = 0; r < R; r++) {
          if (h[r][c - 1] && flow[r]) inF[r] = true;
        }
      }

      /* 列内垂直合并（并联节点），最多 R 轮收敛 */
      for (let pass = 0; pass < R; pass++) {
        let changed = false;
        for (let r = 0; r < R - 1; r++) {
          if (!v[r][c]) continue;
          if (inF[r] && !inF[r + 1]) { inF[r + 1] = true; changed = true; }
          if (inF[r + 1] && !inF[r]) { inF[r] = true; changed = true; }
        }
        if (!changed) break;
      }

      for (let r = 0; r < R; r++) {
        const el = cell[r][c];
        if (!el) { flow[r] = inF[r]; continue; }
        if (inF[r]) {
          reach[r][c] = true;
          if (NE.elIsOutput(el)) outputReached = true;
        }
        flow[r] = inF[r];
      }
    }

    return { reach: reach, outputReached: outputReached };
  };

  NE.compileRung = function (rung, plc, title, errors, warnings) {
    const R = NE.rungRows(rung), C = NE.COLS;
    const cell = [], h = [], v = [];
    for (let r = 0; r < R; r++) {
      cell.push(new Array(C).fill(null));
      h.push(new Array(C).fill(false));
      v.push(new Array(C).fill(false));
    }

    const labels = {};
    let count = 0;

    for (const k in rung.cells) {
      const el = rung.cells[k];
      if (!el) continue;
      const p = k.split(','), r = +p[0], c = +p[1];
      if (!(r >= 0 && r < R && c >= 0 && c < C)) {
        errors.push({ net: 1, msg: title + '：元件位置超出范围', rung: rung.id });
        continue;
      }
      const d = NE.ELDEF[el.t];
      if (!d) {
        errors.push({ net: 1, msg: title + '：未知元件类型 ' + el.t, rung: rung.id });
        continue;
      }
      cell[r][c] = el;
      count++;

      /* 参数检查 */
      const e = checkEl(el, d, plc, title);
      if (e) errors.push({ net: 1, msg: e, rung: rung.id });

      if (el.t === 'LBL') labels[el.lbl || ''] = true;
    }

    /* 宽度冲突检查必须等所有元件都读进来再做，
       否则先处理到的框会把还没遍历到的右侧元件当成空位 */
    for (let r = 0; r < R; r++) {
      for (let c = 0; c < C; c++) {
        const el = cell[r][c];
        if (!el) continue;
        const d = NE.ELDEF[el.t];
        const w = (d && d.w) || 1;
        if (w === 1) continue;
        for (let i = 1; i < w; i++) {
          if (c + i >= C) {
            errors.push({ net: 1, msg: title + '：' + d.label + ' 在第 ' + (c + 1) + ' 列超出右边界', rung: rung.id });
            break;
          }
          if (cell[r][c + i]) {
            errors.push({ net: 1, msg: title + '：' + d.label + ' 右侧第 ' + (i + 1) + ' 格被占用（功能框占 3 格）', rung: rung.id });
            cell[r][c + i] = null;
          }
        }
      }
    }

    /* 线圈终点检查：同一行线圈右侧不得再有元件，且一行只能有一个线圈。
       这是 Micro/WIN SMART 的硬规则，编辑层已拦截，这里兜住旧工程与导入文件。 */
    for (let r = 0; r < R; r++) {
      let coilC = -1, coilAddr = '';
      for (let c = 0; c < C; c++) {
        const el = cell[r][c];
        if (!el) continue;
        const d = NE.ELDEF[el.t];
        if (!d) continue;
        if (d.kind === 'coil') {
          if (coilC >= 0) {
            errors.push({ net: 3, msg: title + '：第 ' + (r + 1) + ' 行出现第二个线圈 ' + (el.addr || '') + '，线圈右侧不能再接元件', rung: rung.id });
          } else {
            coilC = c; coilAddr = el.addr || '';
          }
        } else if (coilC >= 0) {
          errors.push({ net: 3, msg: title + '：线圈 ' + coilAddr + ' 右侧第 ' + (c + 1) + ' 列还有 ' + d.label + '，线圈必须是本行最后一个元件', rung: rung.id });
        }
      }
    }

    for (const k in rung.h) {
      const p = k.split(','), r = +p[0], c = +p[1];
      if (r >= 0 && r < R && c >= 0 && c < C - 1) h[r][c] = !!rung.h[k];
    }
    for (const k in rung.v) {
      const p = k.split(','), r = +p[0], c = +p[1];
      if (r >= 0 && r < R - 1 && c >= 0 && c < C) v[r][c] = !!rung.v[k];
    }

    /* 功能框右侧补连线
       框占 w 格：框内部 c..c+w-2 要通，框的右边缘到下一格 c+w-1 也要通，
       否则后面接的元件会被静态能流判成"没接到母线"。 */
    for (let r = 0; r < R; r++) {
      for (let c = 0; c < C; c++) {
        const el = cell[r][c];
        if (!el) continue;
        const w = NE.elW(el);
        for (let i = 0; i < w - 1 && c + i < C - 1; i++) h[r][c + i] = true;
        /* 框右边紧跟着元件时，补上框与它之间的那段 */
        if (w > 1 && c + w < C && cell[r][c + w]) h[r][c + w - 1] = true;
      }
    }

    /* 重复线圈在 compileProgram 里跨网络统一检查 */

    /* ---------- 能流连通性与输出检查 ---------- */
    if (count > 0) {
      const flowInfo = NE.analyzeFlow(cell, h, v);

      /* 悬空元件：从母线根本走不到，写多少逻辑都不会执行 */
      for (let r = 0; r < R; r++) {
        for (let c = 0; c < C; c++) {
          const el = cell[r][c];
          if (!el || flowInfo.reach[r][c]) continue;
          const d = NE.ELDEF[el.t];
          errors.push({
            net: 4,
            msg: title + '：第 ' + (r + 1) + ' 行第 ' + (c + 1) + ' 列的 ' + (d ? d.label : el.t) + ' 没有连接到左侧母线',
            rung: rung.id
          });
        }
      }

      if (!flowInfo.outputReached) {
        errors.push({
          net: 4,
          msg: title + '：没有输出。线圈、置位/复位，或会写入结果的功能框至少要有一个',
          rung: rung.id
        });
      } else {
        /* 有输出，但某一行可能走到一半就断了（最后是触点/比较/取反） */
        function rowMerges(r, lastC) {
          for (let cc = lastC + 1; cc < C; cc++) {
            let linked = true;
            for (let k = lastC; k < cc; k++) {
              if (!h[r][k]) { linked = false; break; }
            }
            if (!linked) continue;
            if ((r > 0 && v[r - 1][cc]) || (r < R - 1 && v[r][cc])) return true;
          }
          return false;
        }

        for (let r = 0; r < R; r++) {
          let lastC = -1;
          for (let c = 0; c < C; c++) if (cell[r][c]) lastC = c;
          if (lastC < 0) continue;
          const lastEl = cell[r][lastC];
          if (NE.elIsOutput(lastEl)) continue;
          if (rowMerges(r, lastC)) continue;
          const d = NE.ELDEF[lastEl.t];
          errors.push({
            net: 4,
            msg: title + '：第 ' + (r + 1) + ' 行以 ' + (d ? d.label : lastEl.t) + ' 结束，后面没有线圈或输出',
            rung: rung.id
          });
        }
      }
    } else {
      warnings.push({ net: 2, msg: title + '：空网络', rung: rung.id });
    }

    return {
      id: rung.id, title: title, rows: R, cols: C,
      cell: cell, h: h, v: v, labels: labels,
      src: rung
    };
  };

  /* 校验一个操作数：常数跳过，地址必须格式正确且不越界 */
  function chkAddr(s, plc, title, nm) {
    if (s == null || s === '') return null;
    if (NE.isConst(s)) return null;
    const a = NE.parseAddr(s);
    if (!a) return title + '：' + nm + ' 的地址「' + s + '」格式不正确';
    const e = NE.checkAddr(a);
    if (e) return title + '：' + nm + ' ' + e;
    return null;
  }

  /* 写入目标不能是模拟量输入：AIW 是输入映像，真机上也只能读 */
  function chkOut(s, title, nm) {
    const a = NE.parseAddr(s);
    if (a && a.area === 'AI') {
      return title + '：' + nm + ' 的结果不能写到 ' + a.text + '（模拟量输入只能读，要输出请用 AQW）';
    }
    return null;
  }

  function checkEl(el, d, plc, title) {
    const nm = d.label;
    /* 比较触点虽然 kind 是 contact，但它没有位地址，走下面自己的检查分支 */
    if (d.kind === 'coil' || (d.kind === 'contact' && el.t !== 'CMP')) {
      const a = NE.parseAddr(el.addr);
      if (!a) return title + '：' + nm + ' 的操作数「' + (el.addr || '') + '」格式不正确';
      if (a.size !== 'BIT' && a.area !== 'T' && a.area !== 'C') {
        return title + '：' + nm + ' 需要位地址（如 I0.0 / M0.1 / Q0.0）';
      }
      if (a.area === 'T' || a.area === 'C') {
        if (el.t === 'P' || el.t === 'N') return title + '：跳变触点不能直接使用 ' + a.text;
        /* 定时器/计数器的位是只读状态，普通线圈和置位不能写；
           复位线圈是例外：RST C0 / RST T37 是标准的复位写法。 */
        if (d.kind === 'coil' && el.t !== 'RST') {
          return title + '：' + nm + ' 不能把 ' + a.text + ' 当作输出（定时器/计数器位只读，复位请用 RST）';
        }
      }
      if (d.n && !(Number(el.n) >= 1)) return title + '：' + nm + ' 的数量至少为 1';
      if (d.kind === 'coil' && a.area === 'I') {
        return title + '：输入映像 ' + a.text + ' 是只读的，不能作为线圈输出';
      }
      return null;
    }
    switch (el.t) {
      case 'TON': case 'TOF': case 'TONR': {
        const n = Number(String(el.timer || '').replace(/[^0-9]/g, ''));
        if (!/^T\d+$/i.test(String(el.timer || '').trim())) return title + '：定时器编号写成 T37 这样的格式';
        if (n > 255) return title + '：定时器编号超出 T255';
        const kind = NE.timerKind(n);
        if (!kind) return title + '：T' + n + ' 不是合法定时器编号';
        if (el.t !== 'TONR' && kind === 'TONR') return title + '：T' + n + ' 只能用于 TONR（T32–T63 才可用于 TON/TOF）';
        if (el.t === 'TONR' && kind !== 'TONR') return title + '：T' + n + ' 是 TON/TOF 专用编号，TONR 请用 T0–T31 或 T64–T255';
        if (el.preset == null || String(el.preset).trim() === '') return title + '：' + nm + ' 的预设值不能为空';
        const pe = chkAddr(el.preset, plc, title, nm);
        if (pe) return pe;
        if (NE.isConst(el.preset)) {
          const p = NE.readOperand(plc, el.preset, 'W');
          if (p < 0) return title + '：预设值不能为负';
          if (p > 32767) return title + '：预设值超出 32767（16 位有符号整数）';
        }
        return null;
      }
      case 'CTU': case 'CTD': {
        if (!/^C\d+$/i.test(String(el.ctr || '').trim())) return title + '：计数器编号写成 C0 这样的格式';
        if (el.preset == null || String(el.preset).trim() === '') return title + '：' + nm + ' 的预设值不能为空';
        {
          const e = chkAddr(el.preset, plc, title, nm);
          if (e) return e;
          if (NE.isConst(el.preset)) {
            const v = NE.readOperand(plc, el.preset, 'W');
            if (v < 0 || v > 32767) return title + '：预设值必须在 0–32767 之间';
          }
        }
        return null;
      }
      case 'CMP': {
        if (['==', '<>', '>', '<', '>=', '<='].indexOf(el.op) < 0) return title + '：比较运算符不合法';
        /* W 是旧版数据类型的写法，等价于 I（整数），兼容旧工程 */
        if (['B', 'I', 'D', 'R', 'W'].indexOf(el.kind) < 0) return title + '：比较类型必须是 B/I/D/R';
        if (el.a == null || String(el.a).trim() === '') return title + '：比较触点缺少操作数 1';
        if (el.b == null || String(el.b).trim() === '') return title + '：比较触点缺少操作数 2';
        return chkAddr(el.a, plc, title, nm) || chkAddr(el.b, plc, title, nm);
      }
      case 'MOVB': case 'MOVW': case 'MOVD': case 'MOVR':
      case 'ADD_I': case 'SUB_I': case 'MUL_I': case 'DIV_I':
      case 'ADD_DI': case 'SUB_DI': case 'MUL_DI': case 'DIV_DI':
      case 'ADD_R': case 'SUB_R': case 'MUL_R': case 'DIV_R':
      case 'BTI': case 'ITB': case 'ITD': case 'DTI':
      case 'ROUND': case 'TRUNC': case 'DTR': case 'SQRT':
      case 'INV_B': case 'INC_W': case 'DEC_W': {
        const req = [];
        if (el.out !== undefined) req.push(['out', '结果']);
        if (el.in !== undefined) req.push(['in', '源']);
        if (el.a !== undefined) req.push(['a', '操作数 1']);
        if (el.b !== undefined) req.push(['b', '操作数 2']);
        for (const f of req) {
          if (el[f[0]] == null || String(el[f[0]]).trim() === '') {
            return title + '：' + nm + ' 的' + f[1] + '不能为空';
          }
          const e = chkAddr(el[f[0]], plc, title, nm);
          if (e) return e;
          if (f[0] === 'out') {
            const oe = chkOut(el[f[0]], title, nm);
            if (oe) return oe;
          }
        }
        return null;
      }
      case 'AND_B': case 'OR_B': case 'XOR_B':
      case 'AND_W': case 'OR_W': case 'XOR_W':
      case 'AND_D': case 'OR_D': case 'XOR_D':
      case 'SHL_B': case 'SHR_B': case 'ROL_B': case 'ROR_B':
      case 'SHL_W': case 'SHR_W': case 'ROL_W': case 'ROR_W':
      case 'SHL_D': case 'SHR_D': {
        const req2 = [];
        if (el.a !== undefined) req2.push(['a', '源']);
        if (el.b !== undefined) req2.push(['b', '位数']);
        if (el.n !== undefined) req2.push(['n', '位数']);
        if (el.out !== undefined) req2.push(['out', '结果']);
        for (const f of req2) {
          if (el[f[0]] == null || String(el[f[0]]).trim() === '') {
            return title + '：' + nm + ' 的' + f[1] + '不能为空';
          }
          const e = chkAddr(el[f[0]], plc, title, nm);
          if (e) return e;
        }
        return null;
      }
      case 'BLKMOV':
        return (el.in == null || String(el.in).trim() === '' ? title + '：' + nm + ' 的源不能为空' : chkAddr(el.in, plc, title, nm))
          || (el.out == null || String(el.out).trim() === '' ? title + '：' + nm + ' 的目标不能为空' : chkAddr(el.out, plc, title, nm))
          || chkOut(el.out, title, nm);
      case 'SWAP':
        return el.in == null || String(el.in).trim() === '' ? title + '：' + nm + ' 的地址不能为空' : chkAddr(el.in, plc, title, nm);
      case 'GET': case 'PUT': {
        if (!el.remote) return title + '：' + nm + ' 未选择目标 PLC';
        if (el.local == null || String(el.local).trim() === '') return title + '：' + nm + ' 的本地地址不能为空';
        if (el.remoteAddr == null || String(el.remoteAddr).trim() === '') return title + '：' + nm + ' 的对方地址不能为空';
        if (el.len == null || String(el.len).trim() === '') return title + '：' + nm + ' 的字节数不能为空';
        {
          const e = chkAddr(el.local, plc, title, nm) || chkAddr(el.remoteAddr, plc, title, nm);
          if (e) return e;
          if (NE.isConst(el.len)) {
            const n = NE.readOperand(plc, el.len, 'W');
            if (!(n > 0)) return title + '：' + nm + ' 的字节数必须大于 0';
          }
        }
        return null;
      }
      case 'MBUS_MSG':
        if (el.addr == null || String(el.addr).trim() === '') return title + '：' + nm + ' 的寄存器不能为空';
        if (el.count == null || String(el.count).trim() === '') return title + '：' + nm + ' 的数量不能为空';
        if (el.data == null || String(el.data).trim() === '') return title + '：' + nm + ' 的本地地址不能为空';
        return chkAddr(el.data, plc, title, nm);
      case 'JMP': case 'LBL':
        if (el.lbl == null || String(el.lbl).trim() === '') return title + '：' + nm + ' 的标号不能为空';
        return null;
      case 'CALL':
        if (!el.sub) return title + '：CALL 未指定子程序';
        return null;
    }
    return null;
  }

  /* ---------- 能流求值 ---------- */
  NE.execNet = function (plc, net) {
    const R = net.rows, C = net.cols;
    let prev = new Array(R).fill(false);
    const rec = plc.watch !== false;
    if (rec) ensureFlow(net, R, C);

    for (let c = 0; c < C; c++) {
      const inF = new Array(R).fill(false);

      if (c === 0) {
        inF[0] = true;                       // 左侧母线只接主行
      } else {
        for (let r = 0; r < R; r++) {
          if (net.h[r][c - 1]) inF[r] = prev[r];
        }
      }

      /* 列内垂直合并（并联节点），最多 R 轮收敛 */
      for (let pass = 0; pass < R; pass++) {
        let ch = false;
        for (let r = 0; r < R - 1; r++) {
          if (!net.v[r][c]) continue;
          if (inF[r] && !inF[r + 1]) { inF[r + 1] = true; ch = true; }
          if (inF[r + 1] && !inF[r]) { inF[r] = true; ch = true; }
        }
        if (!ch) break;
      }

      const out = new Array(R).fill(false);
      for (let r = 0; r < R; r++) {
        const el = net.cell[r][c];
        if (!el) { out[r] = inF[r]; continue; }
        out[r] = NE.execEl(plc, el, inF[r], net);
        if (plc._end || plc._jump) {
          /* END / JMP 提前退出：后面没执行到的列必须把上次的能流清掉，
             否则监控画面会残留上一次扫描的绿色，看起来像"幽灵能流" */
          if (rec) {
            for (let r2 = 0; r2 < R; r2++) net._in[c][r2] = inF[r2];
            for (let r2 = r; r2 < R; r2++) net._out[c][r2] = false;
            for (let c2 = c + 1; c2 < C; c2++) {
              for (let r2 = 0; r2 < R; r2++) { net._in[c2][r2] = false; net._out[c2][r2] = false; }
            }
          }
          return;
        }
      }

      if (rec) {
        for (let r = 0; r < R; r++) { net._in[c][r] = inF[r]; net._out[c][r] = out[r]; }
      }
      prev = out;
    }
  };

  function ensureFlow(net, R, C) {
    if (net._in) return;
    net._in = []; net._out = [];
    for (let c = 0; c < C; c++) {
      net._in.push(new Array(R).fill(false));
      net._out.push(new Array(R).fill(false));
    }
  }

  NE.execEl = function (plc, el, inFlow, net) {
    const d = NE.ELDEF[el.t];
    if (!d) return inFlow;

    /* 比较触点：串在能流里的条件。kind 是 contact，但它不走位地址判定，
       用 BOX.CMP 的比较逻辑求值（只读存储区，放在能流这一遍执行没有次序问题）。 */
    if (el.t === 'CMP') {
      const fn = NE.BOX.CMP;
      return fn ? !!fn(plc, el, inFlow) : inFlow;
    }

    if (d.kind === 'contact') {
      if (!inFlow) {
        /* 跳变触点即使无输入也要更新边沿记忆，否则下一次沿会误判 */
        if (el.t === 'P' || el.t === 'N') NE.contactOn(plc, el);
        return false;
      }
      return NE.contactOn(plc, el) ? true : false;
    }

    if (d.kind === 'coil') return execCoil(plc, el, inFlow);

    if (d.kind === 'box') {
      const fn = NE.BOX[el.t];
      if (!fn) return inFlow;
      return fn(plc, el, inFlow);
    }
    return inFlow;
  };

  function execCoil(plc, el, inFlow) {
    const a = NE.parseAddr(el.addr);
    if (!a) return inFlow;
    if (el.t === 'COIL') {
      NE.setBit(plc.mem, a, inFlow);
      return inFlow;
    }
    if (el.t === 'SET') {
      if (inFlow) setRange(plc, a, el.n || 1, true);
      return inFlow;
    }
    if (el.t === 'RST') {
      if (inFlow) setRange(plc, a, el.n || 1, false);
      return inFlow;
    }
    return inFlow;
  }

  function setRange(plc, a, n, v) {
    if (a.area === 'T') {
      for (let i = 0; i < n; i++) {
        const t = plc.mem.__t[a.index + i];
        if (t) { t.cur = 0; t.acc = 0; t.bit = !!v; }
      }
      return;
    }
    if (a.area === 'C') {
      for (let i = 0; i < n; i++) {
        const c = plc.mem.__c[a.index + i];
        if (c) { c.cur = 0; c.bit = !!v; c.edge = false; }
      }
      return;
    }
    let byte = a.byte, bit = a.bit | 0;
    for (let i = 0; i < n; i++) {
      NE.setBit(plc.mem, { area: a.area, size: 'BIT', byte: byte, bit: bit }, v);
      bit++;
      if (bit > 7) { bit = 0; byte++; }
      if (byte >= NE.AREA[a.area].size) break;
    }
  }
  NE.setRange = setRange;

  /* 顺序执行网络列表，处理 END / RET / JMP
     返回 'end' | 'ret' | '' */
  NE.execNets = function (plc, nets) {
    for (let i = 0; i < nets.length; i++) {
      if (plc.state !== 'RUN') return 'stop';
      NE.execNet(plc, nets[i]);
      if (plc._end) return 'end';
      if (plc._ret) return 'ret';
      if (plc._jump) {
        const lbl = plc._jump;
        plc._jump = null;
        let idx = -1;
        for (let j = 0; j < nets.length; j++) {
          if (nets[j].labels[lbl]) { idx = j; break; }
        }
        if (idx >= 0) { i = idx - 1; }
      }
    }
    return '';
  };

  /* 运行整个程序（供扫描内核调用） */
  NE.runProgram = function (plc) {
    plc._ret = false; plc._end = false; plc._jump = null;
    NE.execNets(plc, plc.compiled.main);
    plc._ret = false; plc._end = false; plc._jump = null;
  };

  /* 单步：只跑一个网络（教学演示用） */
  NE.execRange = function (plc, net) {
    NE.execNet(plc, net);
  };

  /* ---------- 网络摘要（列表 / STL 对照） ---------- */
  NE.netSummary = function (net) {
    const parts = [];
    for (let c = 0; c < net.cols; c++) {
      for (let r = 0; r < net.rows; r++) {
        const el = net.cell[r][c];
        if (!el) continue;
        const d = NE.ELDEF[el.t];
        if (!d) continue;
        if (d.kind === 'contact') {
          parts.push((el.t === 'NC' ? '/' : '') + (el.addr || '?'));
        }
      }
    }
    return parts.join(' · ');
  };

})(window.NE = window.NE || {});
