/* ============================================================
   90-app.js  装配 · 主循环 · 编译下载 · 状态表 · 自检
   ============================================================ */
(function (NE) {
  'use strict';

  NE.S = {
    plcs: [],
    hmis: [],
    activePlc: 0,
    activeHmi: 0,
    ws: 'pg',
    watch: true,
    clock: 0,
    speed: 1,
    running: true,
    status: [],
    statusHex: false,
    saveT: 0
  };

  /* 版本号与仓库地址：发版只改这里，关于对话框、状态栏、README 一起对齐 */
  NE.APP_VERSION = 'v1.0';
  NE.REPO_URL = 'https://github.com/liuyimr/NE_PLC';

  const App = {};
  NE.App = App;

  function curPlc() { return NE.S.plcs[NE.S.activePlc]; }
  NE.curPlc = curPlc;

  /* ============================================================
     初始化
     ============================================================ */
  App.init = function () {
    loadProject();
    if (!NE.S.plcs.length) seedProject();

    App.bindTop();
    App.bindTabs();
    App.bindStatus();
    NE.Editor.bind();
    NE.Editor.renderTools();
    NE.Editor.renderIns();
    NE.Editor.startWatch();
    NE.Net.startTick();
    App.refreshAll();
    App.loop();
    App.hint();

    setInterval(function () { App.tickUI(); }, 250);
  };

  function seedProject() {
    const p = NE.createPlc({ name: 'PLC-1', ip: '192.168.2.10', model: 'SR20', station: 2 });
    p.prog.main = [starterRung()];
    p.symbols = [
      { addr: 'I0.0', name: '启动按钮', comment: '常开' },
      { addr: 'I0.1', name: '停止按钮', comment: '常开按钮' },
      { addr: 'Q0.0', name: '电机接触器', comment: '' }
    ];
    NE.S.plcs = [p];

    const h = NE.Hmi.create({ name: 'HMI-1', ip: '192.168.2.20', plcId: p.id });
    h.screens[0].els = [
      { id: 'x1', t: 'TEXT', x: 40, y: 30, w: 320, h: 30, text: '电机启保停控制', size: 20, color: '#1a1a1a' },
      { id: 'x2', t: 'BTN', x: 60, y: 120, w: 110, h: 46, text: '启动', mode: 'momentary', addr: 'I0.0' },
      { id: 'x3', t: 'BTN', x: 60, y: 200, w: 110, h: 46, text: '停止', mode: 'momentary', addr: 'I0.1' },
      { id: 'x4', t: 'LAMP', x: 250, y: 150, w: 60, h: 60, addr: 'Q0.0', on: '#3ddc84' },
      { id: 'x5', t: 'TEXT', x: 236, y: 224, w: 100, h: 24, text: '运行指示', size: 13, color: '#444' }
    ];
    NE.S.hmis = [h];
    NE.S.activePlc = 0;
    NE.S.activeHmi = 0;
  }

  function starterRung() {
    const r = NE.newRung('电机启保停');
    r.comment = 'I0.0 启动（常开按钮）｜I0.1 停止（用常闭触点，按下变 1 断开）｜Q0.0 自锁';
    NE.setCell(r, 0, 0, { id: 's1', t: 'NO', addr: 'I0.0' });
    NE.setCell(r, 0, 1, { id: 's2', t: 'NC', addr: 'I0.1' });
    NE.setCell(r, 0, 2, { id: 's3', t: 'COIL', addr: 'Q0.0' });
    NE.setCell(r, 1, 0, { id: 's4', t: 'NO', addr: 'Q0.0' });
    r.h['0,0'] = true; r.h['0,1'] = true; r.h['1,0'] = true;
    r.v['0,0'] = true; r.v['0,1'] = true;
    r.rows = 2;
    return r;
  }

  App.hint = function () {
    let seen = null;
    try { seen = localStorage.getItem('ne-plc-seen'); } catch (e) { }
    if (seen) return;
    try { localStorage.setItem('ne-plc-seen', '1'); } catch (e) { }
    NE.dialog(
      `<div class="modal-h">欢迎使用 新易PLC沙盘 NE_PLC<button class="x" data-act="cancel">✕</button></div>
       <div class="modal-b">
         <p style="line-height:1.9;font-size:12.5px">这是一个 S7-200 SMART 教学仿真器。默认已经装好一套「电机启保停」：</p>
         <p style="line-height:2;font-size:12.5px;padding-left:8px">
           1. 点顶栏 <b>下载</b>，再点 <b>运行</b><br>
           2. 到 <b>触摸屏</b> 页，切到「运行」，按「启动」<br>
           3. 回 <b>编程</b> 页，看能流变绿<br>
           4. 到 <b>报文</b> 页，看 HMI 与 PLC 之间的 Modbus TCP 帧
         </p>
         <p class="hint" style="margin-top:10px">教学仿真工具，不连接真实 PLC、触摸屏和串口。所有地址与指令按 S7-200 SMART 的习惯实现，个别高级功能做了简化。</p>
       </div>
       <div class="modal-f"><button class="btn primary" data-act="ok">开始</button></div>`,
      function () { return true; }
    );
  };

  /* ============================================================
     主循环
     ============================================================ */
  App.loop = function () {
    let last = performance.now();
    function frame(now) {
      requestAnimationFrame(frame);
      let dt = now - last;
      last = now;
      if (!NE.S.running) return;
      if (dt <= 0) return;
      const vdt = Math.min(dt * NE.S.speed, 40);

      let rem = vdt;
      while (rem > 0.01) {
        const step = Math.min(rem, 4);
        NE.stepRuntime(NE.S.plcs, step);
        NE.S.clock += step;
        rem -= step;
      }
      NE.Hmi.tick(now);
    }
    requestAnimationFrame(frame);
  };

  /* ============================================================
     视图切换
     ============================================================ */
  App.bindTabs = function () {
    document.querySelectorAll('#tabs button').forEach(function (b) {
      b.onclick = function () { App.switchWs(b.getAttribute('data-ws')); };
    });
  };

  App.switchWs = function (ws) {
    if (NE.Editor && NE.Editor.closeInsertPop) NE.Editor.closeInsertPop();
    NE.S.ws = ws;
    document.querySelectorAll('#tabs button').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-ws') === ws);
    });
    document.querySelectorAll('.ws').forEach(function (m) {
      m.classList.toggle('on', m.id === 'ws-' + ws);
    });
    if (ws === 'pg') { NE.Editor.updateCursor(); NE.Editor.updateFlow(); }
    if (ws === 'st') App.renderStatus();
    if (ws === 'net') { NE.Net.renderSide(); NE.Net.renderTopo(); }
    if (ws === 'hmi') { NE.Hmi.render(); NE.Hmi.renderSide(); NE.Hmi.renderProps(); }
    if (ws === 'tr') NE.Net.renderTrace();
  };

  /* ============================================================
     顶栏
     ============================================================ */
  App.bindTop = function () {
    const sel = document.getElementById('plcSel');
    sel.onchange = function () {
      NE.S.activePlc = +sel.value;
      NE.Editor.openTarget('main');
      App.refreshAll();
    };
    document.getElementById('btnCompile').onclick = function () { App.compile(); };
    document.getElementById('btnDownload').onclick = function () { App.download(); };
    document.getElementById('btnRun').onclick = function () { App.run(); };
    document.getElementById('btnStop').onclick = function () { App.stop(); };
    const ba = document.getElementById('btnAbout');
    if (ba) ba.onclick = function () { App.openAbout(); };
    const sv = document.getElementById('sbVer');
    if (sv) sv.onclick = function () { App.openAbout(); };
    const bp = document.getElementById('btnProj');
    if (bp) bp.onclick = function () { App.openProjMenu(bp); };
    const bt = document.getElementById('btnTheme');
    if (bt) bt.onclick = function () { App.toggleTheme(); };
    document.getElementById('outToggle').onclick = function () {
      const o = document.getElementById('output');
      o.classList.toggle('min');
      this.textContent = o.classList.contains('min') ? '展开' : '收起';
    };

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'F1') { ev.preventDefault(); App.hintHelp(); }
      if (ev.key === 'F9') { ev.preventDefault(); App.run(); }
      if (ev.key === 'F8') { ev.preventDefault(); App.stop(); }
    });
  };

  App.refreshAll = function () {
    const sel = document.getElementById('plcSel');
    sel.innerHTML = NE.S.plcs.map(function (p, i) {
      return `<option value="${i}">${NE.esc(p.name)}（${NE.esc(p.model)}）</option>`;
    }).join('');
    sel.value = String(NE.S.activePlc);

    App.renderTree();
    NE.Editor.render();
    NE.Editor.renderTools();
    NE.Hmi.renderSide();
    NE.Net.renderSide();
    App.tickUI();
  };

  /* ============================================================
     项目树
     ============================================================ */
  /* 子程序名不能和现有名称或任何 CALL 目标重名。
     否则删掉 SBR2 再新建一个 SBR2，旧 CALL 会悄悄指到新子程序上。 */
  function nextSubName(p) {
    const used = {};
    (p.prog.subs || []).forEach(function (s) { used[s.name] = 1; });
    function scan(list) {
      (list || []).forEach(function (rg) {
        for (const k in rg.cells) {
          const el = rg.cells[k];
          if (el && el.t === 'CALL' && el.sub) used[el.sub] = 1;
        }
      });
    }
    scan(p.prog.main);
    (p.prog.subs || []).forEach(function (s) { scan(s.rungs); });
    let n = 0;
    while (used['SBR' + n]) n++;
    return 'SBR' + n;
  }

  function subCallRefs(p, name) {
    const out = [];
    function scan(list, label) {
      (list || []).forEach(function (rg, ri) {
        for (const k in rg.cells) {
          const el = rg.cells[k];
          if (el && el.t === 'CALL' && el.sub === name) {
            out.push(label + ' Network ' + (ri + 1));
          }
        }
      });
    }
    scan(p.prog.main, '主程序');
    (p.prog.subs || []).forEach(function (s) {
      if (s.name !== name) scan(s.rungs, s.name);
    });
    return out;
  }

  function removeSub(i) {
    const p = curPlc();
    const sub = p && p.prog.subs[i];
    if (!sub) return;
    const refs = subCallRefs(p, sub.name);
    const more = refs.length > 4 ? ' 等 ' + refs.length + ' 处' : '';
    const refHtml = refs.length
      ? `<p class="hint" style="margin-top:8px;color:var(--am)">这些地方还在调用它：${NE.esc(refs.slice(0, 4).join('、'))}${more}。<br>删除后这些 CALL 会编译报错，需要改成别的子程序或删掉。</p>`
      : `<p class="hint" style="margin-top:8px">子程序里的网络会一起删除。</p>`;
    NE.dialog(`<div class="modal-h">删除子程序 ${NE.esc(sub.name)}<button class="x" data-act="cancel">✕</button></div>
      <div class="modal-b">
        <p style="line-height:1.9;font-size:12.5px">确定删除 <b>${NE.esc(sub.name)}</b>？</p>
        ${refHtml}
      </div>
      <div class="modal-f"><button class="btn danger" data-act="ok">删除</button><span class="sp"></span><button class="btn" data-act="cancel">取消</button></div>`,
      function (root, act) {
        if (act !== 'ok') return true;
        const wasActive = NE.Editor.target.kind === 'sub' && NE.Editor.target.index === i;
        p.prog.subs.splice(i, 1);
        if (wasActive) {
          NE.Editor.target = { kind: 'main', index: 0 };
          NE.Editor.rung = 0;
          NE.Editor.sel = null;
          NE.Editor.cur = { r: 0, c: 0 };
        } else if (NE.Editor.target.kind === 'sub' && NE.Editor.target.index > i) {
          NE.Editor.target.index--;
        }
        p.compiled = NE.compileProgram(p);
        p.compileOk = p.compiled.errors.length === 0;
        App.renderTree();
        NE.Editor.render();
        App.showOutput(p.compiled.errors, p.compiled.warnings);
        if (p.compiled.errors.length) App.expandOutput();
        App.autoSave();
        NE.toast('已删除子程序 ' + sub.name);
        return true;
      });
  }

  App.renderTree = function () {
    const box = document.getElementById('treeBody');
    const p = curPlc();
    if (!p) return;
    const ED = NE.Editor;
    const onMain = ED.target.kind === 'main';
    let h = '';
    h += `<div class="ti-grp">程序块</div>`;
    h += `<div class="ti${onMain ? ' on' : ''}" data-nav="pg"><span>▣</span>主程序 MAIN<span class="cnt">${p.prog.main.length}</span></div>`;
    p.prog.subs.forEach(function (s, i) {
      const on = ED.target.kind === 'sub' && ED.target.index === i;
      h += `<div class="ti lv2${on ? ' on' : ''}" data-sub="${i}"><span>▢</span>${NE.esc(s.name)}<span class="cnt">${s.rungs.length}</span><button type="button" class="ti-x" data-delsub="${i}" title="删除 ${NE.esc(s.name)}" aria-label="删除 ${NE.esc(s.name)}">×</button></div>`;
    });
    h += `<div class="ti lv2" data-addsub="1"><span>＋</span>新建子程序</div>`;
    h += `<div class="ti-grp">教学</div>`;
    h += `<div class="ti" data-nav="labs"><span>▤</span>实验库<span class="cnt">${NE.LABS.length}</span></div>`;
    h += `<div class="ti-grp">数据</div>`;
    h += `<div class="ti" data-nav="sym"><span>◇</span>符号表<span class="cnt">${p.symbols.length}</span></div>`;
    h += `<div class="ti" data-nav="st"><span>◇</span>状态表<span class="cnt">${NE.S.status.length}</span></div>`;
    const nEm = (p.sys && p.sys.ems ? p.sys.ems.filter(Boolean).length : 0);
    h += `<div class="ti" data-nav="sys"><span>◇</span>系统块${nEm ? '<span class="cnt">' + nEm + ' 模块</span>' : ''}</div>`;
    h += `<div class="ti" data-nav="xref"><span>⇄</span>交叉引用</div>`;
    h += `<div class="ti-grp">工具</div>`;
    h += `<div class="ti" data-nav="self"><span>✓</span>自检</div>`;
    h += `<div class="ti" data-nav="help"><span>?</span>使用说明</div>`;
    h += `<div class="ti" data-nav="about"><span>ⓘ</span>关于</div>`;
    h += `<div class="ti" data-act="export"><span>↓</span>导出工程</div>`;
    h += `<div class="ti" data-act="import"><span>↑</span>导入工程</div>`;
    h += `<div class="ti" data-act="theme"><span>◐</span>切换主题</div>`;
    box.innerHTML = h;

    box.querySelectorAll('[data-act]').forEach(function (el) {
      el.onclick = function () {
        const a = el.getAttribute('data-act');
        if (a === 'export') App.exportProject();
        else if (a === 'import') App.importProject();
        else if (a === 'theme') App.toggleTheme();
      };
    });

    box.querySelectorAll('[data-nav]').forEach(function (el) {
      el.onclick = function () {
        const nav = el.getAttribute('data-nav');
        if (nav === 'pg') { NE.Editor.openTarget('main'); App.switchWs('pg'); }
        else if (nav === 'st') App.switchWs('st');
        else if (nav === 'sym') App.openSymbols();
        else if (nav === 'sys') App.openSystem();
        else if (nav === 'labs') NE.openLabs();
        else if (nav === 'self') App.selfTest();
        else if (nav === 'help') App.hintHelp();
        else if (nav === 'xref') App.openXref();
        else if (nav === 'about') App.openAbout();
      };
    });
    box.querySelectorAll('[data-sub]').forEach(function (el) {
      el.onclick = function () {
        const i = +el.getAttribute('data-sub');
        NE.Editor.openTarget('sub', i);
        App.switchWs('pg');
      };
    });
    box.querySelectorAll('[data-delsub]').forEach(function (el) {
      el.onclick = function (ev) {
        ev.stopPropagation();
        removeSub(+el.getAttribute('data-delsub'));
      };
    });
    box.querySelectorAll('[data-addsub]').forEach(function (el) {
      el.onclick = function () {
        const name = nextSubName(p);
        p.prog.subs.push({ name: name, rungs: [NE.newRung()] });
        NE.compileProgram(p);
        App.renderTree();
        NE.Editor.openTarget('sub', p.prog.subs.length - 1);
        App.switchWs('pg');
        NE.toast('已添加 ' + name + '，可以直接编辑');
      };
    });
  };

  /* ---------- 符号表 ---------- */
  App.openSymbols = function () {
    const p = curPlc();
    let rows = '';
    p.symbols.forEach(function (s, i) {
      rows += `<tr><td><input data-si="${i}" data-k="name" value="${NE.esc(s.name)}"></td>
        <td><input data-si="${i}" data-k="addr" value="${NE.esc(s.addr)}" style="font-family:var(--mono)"></td>
        <td><input data-si="${i}" data-k="comment" value="${NE.esc(s.comment || '')}"></td></tr>`;
    });
    const html = `<div class="modal-h">符号表 · ${NE.esc(p.name)}<button class="x" data-act="cancel">✕</button></div>
      <div class="modal-b">
        <table class="grid" style="min-width:0"><thead><tr><th style="width:130px">符号名</th><th style="width:110px">地址</th><th>注释</th></tr></thead>
        <tbody id="symBody">${rows}</tbody></table>
        <div style="margin-top:8px"><button class="btn sm" id="symAdd">＋ 添加一行</button></div>
        <div class="hint" style="margin-top:8px">符号只影响显示，不改变程序。地址必须合法（如 I0.0 / VW100）。</div>
      </div>
      <div class="modal-f"><button class="btn" data-act="cancel">取消</button><button class="btn primary" data-act="ok">保存</button></div>`;
    NE.dialog(html, function (root, act) {
      if (act !== 'ok') return true;   /* 取消要放行，返回 false 会让对话框关不掉 */
      const list = [];
      root.querySelectorAll('[data-si]').forEach(function (inp) {
        const i = +inp.getAttribute('data-si');
        list[i] = list[i] || { addr: '', name: '', comment: '' };
        list[i][inp.getAttribute('data-k')] = inp.value.trim();
      });
      p.symbols = list.filter(function (s) { return s && s.addr; });
      App.renderTree();
      NE.Editor.render();
      NE.toast('符号表已保存');
      return true;
    }, function (root) {
      const add = root.querySelector('#symAdd');
      add.onclick = function () {
        const tb = root.querySelector('#symBody');
        const i = tb.children.length;
        const tr = document.createElement('tr');
        tr.innerHTML = `<td><input data-si="${i}" data-k="name" value=""></td>
          <td><input data-si="${i}" data-k="addr" value="" style="font-family:var(--mono)"></td>
          <td><input data-si="${i}" data-k="comment" value=""></td>`;
        tb.appendChild(tr);
      };
    });
  };

  /* ---------- 系统块 ---------- */
  /* 某个位置、某种模块实际用到的通道（用于组态表里的"实际通道"列） */
  function emChText(slot, type) {
    const d = NE.EM_TYPES[type];
    if (!d) return '—';
    const b = NE.emBase(slot);
    if (d.di) return 'I' + b.diByte + '.0–I' + b.diByte + '.7';
    if (d.do) return 'Q' + b.doByte + '.0–Q' + b.doByte + '.7';
    if (d.ai) return [0, 1, 2, 3].map(function (i) { return 'AIW' + (b.aiByte + i * 2); }).join(' ');
    if (d.ao) return [0, 1, 2, 3].map(function (i) { return 'AQW' + (b.aqByte + i * 2); }).join(' ');
    return '—';
  }

  App.openSystem = function () {
    const p = curPlc();
    const sys = p.sys || {};
    const filt = String(sys.filterMs == null ? 6.4 : sys.filterMs);
    const ems = sys.ems || [];
    const emOpts = [['', '（空）']].concat(Object.keys(NE.EM_TYPES).map(function (k) {
      return [k, k + ' · ' + NE.EM_TYPES[k].label];
    }));
    let emRows = '';
    for (let i = 0; i < NE.EM_MAX; i++) {
      const b = NE.emBase(i);
      const cur = NE.EM_TYPES[ems[i]] ? ems[i] : '';
      emRows += `<tr>
        <td style="font-family:inherit;color:var(--tx2);white-space:nowrap">EM${i}</td>
        <td><select id="s_em${i}" style="width:100%;border:none;background:transparent;font-size:11.5px">
          ${emOpts.map(function (o) { return `<option value="${o[0]}"${cur === o[0] ? ' selected' : ''}>${NE.esc(o[1])}</option>`; }).join('')}
        </select></td>
        <td class="mono" style="font-size:10.5px;color:var(--tx2);line-height:1.6">I${b.diByte}.0 · Q${b.doByte}.0<br>AIW${b.aiByte} · AQW${b.aqByte}</td>
        <td class="mono em-ch" data-em="${i}" style="font-size:10.5px;line-height:1.6">${NE.esc(emChText(i, cur))}</td>
      </tr>`;
    }
    const html = `<div class="modal-h">系统块 · ${NE.esc(p.name)}<button class="x" data-act="cancel">✕</button></div>
      <div class="modal-b">
        <div class="sec-t">扩展模块（EM0–EM5）</div>
        <table class="grid" style="min-width:0">
          <thead><tr>
            <th style="width:42px">位置</th><th style="width:198px">模块</th>
            <th style="width:128px">位置起始地址</th><th>本模块实际通道</th>
          </tr></thead>
          <tbody>${emRows}</tbody>
        </table>
        <div class="hint" style="margin-top:6px">
          地址按<b>位置</b>固定分配，和装什么模块无关：每个位置固定占 4 字节数字量（32 点）和 16 字节模拟量（8 路），
          所以 EM0 从 I8.0 / AIW16 开始，EM1 从 I12.0 / AIW32 开始。模块只用其中一部分，剩下的地址是保留地址。
          未组态的地址照样能写进程序，但编译会给出警告。
        </div>

        <div class="sec-t" style="margin-top:16px">扫描</div>
        <div class="fld"><label>扫描周期</label><select id="s_scan">
          ${[1, 2, 5, 10].map(function (v) { return `<option value="${v}"${sys.scanMs === v ? ' selected' : ''}>${v} ms</option>`; }).join('')}
        </select></div>

        <div class="sec-t" style="margin-top:16px">掉电保持</div>
        <div class="fld"><label>V 区起始</label><input id="s_rv0" type="number" min="0" max="8191" value="${sys.retainV0 || 0}"></div>
        <div class="fld"><label>V 区结束</label><input id="s_rv1" type="number" min="0" max="8191" value="${sys.retainV1 || 0}"></div>
        <div class="hint">下载和停止时保留这一段 V 区（字节）。起止都填 0 表示不保持，和真机默认一致。</div>

        <div class="sec-t" style="margin-top:16px">数字量输入</div>
        <div class="fld"><label>输入滤波</label><select id="s_filter">
          ${['0', '0.2', '0.4', '0.8', '1.6', '3.2', '6.4', '12.8'].map(function (v) {
            return `<option value="${v}"${filt === v ? ' selected' : ''}>${v} ms</option>`;
          }).join('')}
        </select></div>
        <div class="fld"><label>脉冲捕捉</label><label class="chk" style="font-size:12px;color:var(--tx2);width:auto;flex:1;display:flex;align-items:center;gap:6px">
          <input type="checkbox" id="s_pulse" style="flex:0 0 auto;width:13px;height:13px"${sys.pulse ? ' checked' : ''}> <span style="white-space:nowrap">I0.0 – I0.3</span>
        </label></div>
        <div class="hint">这两项仿真器只记录配置，不模拟滤波延时和窄脉冲。真机上它们由输入电路和中断处理。</div>

        <div class="sec-t" style="margin-top:16px">停止时输出</div>
        <div class="fld"><label>输出状态</label><select id="s_stop">
          <option value="clear"${(sys.stopOut || 'clear') === 'clear' ? ' selected' : ''}>清零</option>
          <option value="hold"${sys.stopOut === 'hold' ? ' selected' : ''}>保持</option>
        </select></div>
        <div class="hint">CPU 从 RUN 转 STOP 时，Q 区是全部清零还是保持最后状态。</div>

        <div class="sec-t" style="margin-top:16px">通信</div>
        <div class="fld"><label>Modbus 偏移</label><input id="s_off" type="number" value="${sys.modbusBase || 0}"></div>
        <div class="hint">Modbus 保持寄存器 40001 默认对应 VW0。改偏移可模拟不同厂家的地址映射。</div>

        <div class="sec-t" style="margin-top:16px">存储区</div>
        <div class="hint">V 区 8192 字节 · M 32 字节 · T 256 个 · C 256 个 · SM 300 字节 · 模拟量 AIW16–AIW110 / AQW16–AQW110</div>
      </div>
      <div class="modal-f"><button class="btn" data-act="cancel">取消</button><button class="btn primary" data-act="ok">保存</button></div>`;
    NE.dialog(html, function (root, act) {
      if (act !== 'ok') return true;
      sys.scanMs = +root.querySelector('#s_scan').value;
      let v0 = +root.querySelector('#s_rv0').value || 0;
      let v1 = +root.querySelector('#s_rv1').value || 0;
      v0 = NE.clamp(v0, 0, 8191);
      v1 = NE.clamp(v1, 0, 8191);
      if (v1 < v0) v1 = v0;
      sys.retainV0 = v0;
      sys.retainV1 = v1;
      sys.filterMs = +root.querySelector('#s_filter').value;
      sys.pulse = root.querySelector('#s_pulse').checked;
      sys.stopOut = root.querySelector('#s_stop').value;
      sys.modbusBase = +root.querySelector('#s_off').value || 0;
      const ems2 = [];
      for (let i = 0; i < NE.EM_MAX; i++) {
        const sel = root.querySelector('#s_em' + i);
        ems2.push(sel ? sel.value : '');
      }
      sys.ems = ems2;
      const nEm = ems2.filter(Boolean).length;
      App.renderTree();
      App.compile(true);
      App.tickUI();
      NE.toast('系统块已保存' + (nEm ? '，已组态 ' + nEm + ' 个扩展模块' : '') + (p.state === 'RUN' ? '（停止后重新运行才生效）' : ''));
      return true;
    }, function (root) {
      /* 宽一点的对话框才放得下模块表 */
      root.style.width = '760px';
      for (let i = 0; i < NE.EM_MAX; i++) {
        const sel = root.querySelector('#s_em' + i);
        if (!sel) continue;
        sel.onchange = function () {
          const cell = root.querySelector('.em-ch[data-em="' + i + '"]');
          if (cell) cell.textContent = emChText(i, sel.value);
        };
      }
    });
  };

  /* ============================================================
     编译 / 下载 / 运行
     ============================================================ */
  App.compile = function (silent) {
    const p = curPlc();
    const r = NE.compileProgram(p);
    p.compiled = r;
    p.compileOk = r.errors.length === 0;
    App.showOutput(r.errors, r.warnings);
    if (r.errors.length) App.expandOutput();
    if (!silent) {
      if (r.errors.length) NE.toast('编译失败：' + r.errors.length + ' 个错误', 'err');
      else if (r.warnings.length) NE.toast('编译通过，' + r.warnings.length + ' 个警告');
      else NE.toast('编译通过，0 错误', 'ok');
    }
    NE.Editor.render();
    return r;
  };

  /* 输出窗口被收起时，运行/下载失败要自动展开，
     否则学生只看到"灯不亮"，看不到真正的结构错误 */
  App.expandOutput = function () {
    const o = document.getElementById('output');
    if (!o) return;
    o.classList.remove('min');
    const b = document.getElementById('outToggle');
    if (b) b.textContent = '收起';
  };

  App.showOutput = function (errors, warnings) {
    const body = document.getElementById('outBody');
    const sum = document.getElementById('outSum');
    let h = '';
    errors.forEach(function (e) {
      h += `<div class="e out-link" data-rid="${NE.esc(e.rung || '')}" title="点击定位到出错的网络">✕ ${NE.esc(e.msg)}</div>`;
    });
    warnings.forEach(function (e) {
      h += `<div class="w out-link" data-rid="${NE.esc(e.rung || '')}" title="点击定位">! ${NE.esc(e.msg)}</div>`;
    });
    if (!h) h = '<div class="ok">✓ 编译通过，没有任何错误或警告。</div>';
    h += `<div class="i" style="margin-top:6px">程序 ${curPlc().prog.main.length} 个网络，${countEls(curPlc())} 个元件。</div>`;
    body.innerHTML = h;
    body.onclick = function (ev) {
      const d = ev.target.closest('[data-rid]');
      if (!d) return;
      const id = d.getAttribute('data-rid');
      if (!id) return;
      const p = curPlc();
      let done = false;
      const i = p.prog.main.findIndex(function (r) { return r.id === id; });
      if (i >= 0) { NE.Editor.openTarget('main', 0, i); done = true; }
      if (!done) {
        p.prog.subs.forEach(function (sub, si) {
          if (done) return;
          const j = sub.rungs.findIndex(function (r) { return r.id === id; });
          if (j >= 0) { NE.Editor.openTarget('sub', si, j); done = true; }
        });
      }
      if (!done) return;
      App.switchWs('pg');
      const node = document.querySelector('.rung[data-idx="' + NE.Editor.rung + '"]');
      if (node) node.scrollIntoView({ block: 'center', behavior: 'smooth' });
    };
    sum.textContent = errors.length ? errors.length + ' 错误' : (warnings.length ? warnings.length + ' 警告' : '通过');
    sum.style.color = errors.length ? 'var(--rd)' : (warnings.length ? 'var(--am)' : 'var(--gn)');
  };

  function countEls(p) {
    let n = 0;
    p.prog.main.forEach(function (r) { n += Object.keys(r.cells).length; });
    return n;
  }

  App.download = function () {
    const p = curPlc();
    const r = App.compile(true);
    if (r.errors.length) {
      NE.toast('有 ' + r.errors.length + ' 个错误，无法下载', 'err');
      App.showOutput(r.errors, r.warnings);
      App.expandOutput();
      return;
    }
    const doIt = function () {
      p.state = 'STOP';
      NE.clearMem(p);
      p._edge = {};
      App.tickUI();
      NE.toast('下载完成，CPU 已停止。点「运行」开始扫描', 'ok', 2600);
    };
    if (p.state === 'RUN') {
      NE.dialog(
        `<div class="modal-h">确认下载</div><div class="modal-b">
        <p style="line-height:1.9;font-size:12.5px">CPU 正在运行，下载会先停止 CPU 并清零存储区。<br>确认继续？</p></div>
        <div class="modal-f"><button class="btn" data-act="cancel">取消</button><button class="btn primary" data-act="ok">停止并下载</button></div>`,
        function (root, act) { if (act === 'ok') doIt(); return true; }
      );
      return;
    }
    doIt();
  };

  App.run = function () {
    let started = 0, bad = 0, firstBad = null;
    NE.S.plcs.forEach(function (p) {
      /* 每次运行都重新编译。以前只在 compileOk 为 false 时编译，
         改完程序直接点"运行"会拿旧的目标码跑，现象和程序对不上。 */
      const r = NE.compileProgram(p);
      p.compiled = r;
      p.compileOk = r.errors.length === 0;
      if (!p.compileOk) { bad++; if (!firstBad) firstBad = p; return; }
      p.state = 'RUN';
      p.firstScan = true;
      p.acc = 0;
      p._edge = p._edge || {};
      started++;
    });
    if (!started) {
      /* 把错误摊开给学生看：编辑后结构断了，点运行只会"灯不亮" */
      if (firstBad && firstBad.compiled) {
        App.showOutput(firstBad.compiled.errors, firstBad.compiled.warnings);
        App.expandOutput();
      }
      NE.toast('编译未通过' + (firstBad ? '（' + firstBad.compiled.errors.length + ' 个错误）' : '') + '，无法运行', 'err');
      return;
    }
    NE.toast('CPU 进入 RUN' + (started > 1 ? '（' + started + ' 台）' : ''), 'ok');
    App.tickUI();
  };

  App.stop = function () {
    NE.S.plcs.forEach(function (p) {
      p.state = 'STOP';
      /* 真机默认 STOP 时输出清零，系统块里可以改成保持 */
      if (!p.sys || p.sys.stopOut !== 'hold') p.mem.Q.fill(0);
    });
    NE.toast('全部 CPU 已停止');
    App.tickUI();
  };

  App.addPlc = function () {
    if (NE.S.plcs.length >= 4) { NE.toast('最多 4 台 PLC', 'err'); return; }
    const n = NE.S.plcs.length;
    const p = NE.createPlc({
      name: 'PLC-' + (n + 1),
      ip: '192.168.2.' + (10 + n * 10),
      model: 'SR20',
      station: n + 2
    });
    p.prog.main = [NE.newRung()];
    NE.S.plcs.push(p);
    App.refreshAll();
    NE.toast('已添加 ' + p.name + '，到「网络」页配置 IP');
  };

  /* ============================================================
     状态栏 / 顶栏状态
     ============================================================ */
  App.tickUI = function () {
    const p = curPlc();
    if (!p) return;
    const dot = document.getElementById('sbDot');
    const st = document.getElementById('sbState');
    dot.className = 'dot ' + (p.state === 'RUN' ? 'run' : 'stop');
    st.textContent = p.state;
    document.getElementById('sbScan').textContent = '扫描 ' + (p.lastScanMs < 0.1 ? '0.1' : p.lastScanMs.toFixed(1)) + ' ms';
    document.getElementById('sbCycles').textContent = '周期 ' + p.scanCount;
    document.getElementById('sbPlc').textContent = p.name + ' · ' + p.ip;

    const btnRun = document.getElementById('btnRun');
    const btnStop = document.getElementById('btnStop');
    btnRun.disabled = p.state === 'RUN';
    btnStop.disabled = p.state === 'STOP';

    /* 帧计数 */
    const cnt = NE.Net.frames.length;
    document.getElementById('sbCrc').textContent = '报文 ' + cnt;

    /* HMI 通讯状态提示 */
    if (NE.S.ws === 'hmi') {
      const h = NE.S.hmis[NE.S.activeHmi];
      if (h && h.mode === 'run') {
        const lk = NE.Net.link[h.id];
        if (lk && !lk.ok) document.getElementById('sbState').textContent = p.state + ' · 触摸屏断开：' + lk.msg;
      }
    }
    if (NE.S.ws === 'pg' && NE.S.watch) {
      /* 由 Editor 自己的节流刷新负责 */
    }
  };

  App.tickUI = App.tickUI;

  /* ============================================================
     状态表
     ============================================================ */
  App.bindStatus = function () {
    document.getElementById('stAdd').onclick = function () {
      NE.S.status.push({ addr: 'VW0', fmt: 'W' });
      App.renderStatus();
    };
    document.getElementById('stAddAll').onclick = function () {
      const p = curPlc();
      const base = [
        { addr: 'SM0.0', fmt: 'BIT' }, { addr: 'SM0.1', fmt: 'BIT' },
        { addr: 'I0.0', fmt: 'BIT' }, { addr: 'I0.1', fmt: 'BIT' },
        { addr: 'Q0.0', fmt: 'BIT' }, { addr: 'Q0.1', fmt: 'BIT' },
        { addr: 'M0.0', fmt: 'BIT' }, { addr: 'VW0', fmt: 'W' }, { addr: 'VW2', fmt: 'W' }
      ];
      /* 已组态的扩展模块带上代表点：模拟量实验要看 AIW/AQW，开关量看 I8.0/Q8.0 */
      const ems = (p && p.sys && p.sys.ems) || [];
      ems.forEach(function (t, i) {
        if (!NE.EM_TYPES[t]) return;
        NE.emChannels(i, t).slice(0, 2).forEach(function (addr) {
          base.push({ addr: addr, fmt: /W\d+$/.test(addr) ? 'W' : 'BIT' });
        });
      });
      NE.S.status = base;
      App.renderStatus();
    };
    document.getElementById('stClear').onclick = function () {
      NE.S.status = [];
      App.renderStatus();
    };
    document.getElementById('stHex').onchange = function () {
      NE.S.statusHex = this.checked;
      App.renderStatus();
    };
  };

  App.renderStatus = function () {
    const tb = document.getElementById('stTable');
    const p = curPlc();
    if (!tb || !p) return;
    if (!NE.S.status.length) {
      tb.innerHTML = '<tbody><tr><td style="border:none;padding:20px" class="hint">还没有变量。点「添加常用」快速加入一组。</td></tr></tbody>';
      return;
    }
    let h = '<thead><tr><th style="width:120px">地址</th><th style="width:130px">符号</th><th style="width:80px">格式</th><th style="width:110px">当前值</th><th style="width:130px">修改值</th><th style="width:40px"></th></tr></thead><tbody>';
    NE.S.status.forEach(function (s, i) {
      const a = NE.parseAddr(s.addr);
      let v = '';
      if (a) v = NE.readAs(p.mem, a, s.fmt === 'BIT' ? 'BIT' : s.fmt);
      if (NE.S.statusHex && s.fmt === 'W' && typeof v === 'number') v = '0x' + (v & 0xffff).toString(16).toUpperCase();
      const sym = NE.symOf(p, s.addr);
      h += `<tr>
        <td><input data-st="${i}" data-k="addr" value="${NE.esc(s.addr)}" spellcheck="false"></td>
        <td style="color:var(--tx2);font-family:inherit">${NE.esc(sym ? sym.name : '')}</td>
        <td><select data-st="${i}" data-k="fmt" style="border:none;background:transparent;font-size:12px">
          <option value="BIT"${s.fmt === 'BIT' ? ' selected' : ''}>BOOL</option>
          <option value="W"${s.fmt === 'W' ? ' selected' : ''}>INT</option>
          <option value="D"${s.fmt === 'D' ? ' selected' : ''}>DINT</option>
          <option value="R"${s.fmt === 'R' ? ' selected' : ''}>REAL</option>
        </select></td>
        <td class="v${v === 1 || v === '1' ? ' bit1' : ''}">${NE.esc(String(v))}</td>
        <td><input data-wr="${i}" value="" placeholder="写入…" spellcheck="false"></td>
        <td><button class="btn sm ghost" data-rm="${i}" title="删除">✕</button></td>
      </tr>`;
    });
    h += '</tbody>';
    tb.innerHTML = h;

    tb.querySelectorAll('[data-st]').forEach(function (inp) {
      inp.onchange = function () {
        const i = +inp.getAttribute('data-st');
        const k = inp.getAttribute('data-k');
        NE.S.status[i][k] = inp.value.trim();
        /* 手动填 AIW/AQW 时把格式自动切成 INT，省得显示成位的 0/1 */
        if (k === 'addr') {
          const a = NE.parseAddr(inp.value.trim());
          if (a && (a.area === 'AI' || a.area === 'AQ') && NE.S.status[i].fmt === 'BIT') {
            NE.S.status[i].fmt = 'W';
          }
        }
        App.renderStatus();
      };
    });
    tb.querySelectorAll('[data-wr]').forEach(function (inp) {
      inp.onkeydown = function (ev) {
        if (ev.key !== 'Enter') return;
        const i = +inp.getAttribute('data-wr');
        const s = NE.S.status[i];
        const a = NE.parseAddr(s.addr);
        if (!a) { NE.toast('地址不合法', 'err'); return; }
        let raw = inp.value.trim();
        if (!raw) return;
        let v;
        if (/^16#/i.test(raw)) v = parseInt(raw.slice(3), 16);
        else if (/^-?\d*\.\d+$/.test(raw)) v = parseFloat(raw);
        else v = parseInt(raw, 10);
        if (!isFinite(v)) { NE.toast('请输入数字', 'err'); return; }
        NE.writeAs(p.mem, a, s.fmt === 'BIT' ? 'BIT' : s.fmt, v);
        inp.value = '';
        App.renderStatus();
      };
    });
    tb.querySelectorAll('[data-rm]').forEach(function (b) {
      b.onclick = function () {
        NE.S.status.splice(+b.getAttribute('data-rm'), 1);
        App.renderStatus();
      };
    });
  };

  /* 状态表定时刷新（只在当前视图） */
  setInterval(function () {
    if (NE.S.ws !== 'st') return;
    const tb = document.getElementById('stTable');
    if (!tb) return;
    const p = curPlc();
    if (!p) return;
    const cells = tb.querySelectorAll('tbody tr');
    NE.S.status.forEach(function (s, i) {
      const tr = cells[i];
      if (!tr) return;
      const td = tr.querySelector('td.v');
      if (!td) return;
      const a = NE.parseAddr(s.addr);
      if (!a) { td.textContent = '?'; return; }
      let v = NE.readAs(p.mem, a, s.fmt === 'BIT' ? 'BIT' : s.fmt);
      if (NE.S.statusHex && s.fmt === 'W' && typeof v === 'number') v = '0x' + (v & 0xffff).toString(16).toUpperCase();
      const txt = String(v);
      if (td.textContent !== txt) td.textContent = txt;
      td.classList.toggle('bit1', txt === '1');
    });
  }, 220);

  /* ============================================================
     对话框
     ============================================================ */
  let _dlgClose = null;
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && _dlgClose) _dlgClose();
  });

  NE.dialog = function (html, onAct, onOpen, onClose) {
    const mask = document.getElementById('mask');
    const modal = document.getElementById('modal');
    modal.style.width = '';          /* 上一个对话框可能设过自定义宽度 */
    modal.innerHTML = html;
    mask.classList.add('on');
    let closedBy = '';

    function close() {
      mask.classList.remove('on');
      modal.innerHTML = '';
      mask.onclick = null;
      _dlgClose = null;
      /* onClose 用于"取消后清理"，确认关闭时不触发 */
      if (onClose) { try { onClose(closedBy); } catch (e) { } }
    }
    _dlgClose = close;
    modal.querySelectorAll('[data-act]').forEach(function (b) {
      b.onclick = function (ev) {
        ev.stopPropagation();
        const act = b.getAttribute('data-act');
        let r = true;
        if (onAct) r = onAct(modal, act);
        if (r !== false) { closedBy = act; close(); }
      };
    });
    mask.onclick = function (ev) { if (ev.target === mask) { closedBy = 'mask'; close(); } };
    if (onOpen) onOpen(modal);
    const first = modal.querySelector('input,select');
    if (first) setTimeout(function () { first.focus(); }, 60);
    return close;
  };

  /* ============================================================
     存档
     ============================================================ */
  function projectJSON() {
    return {
      v: 1,
      name: 'NE_PLC 工程',
      activePlc: NE.S.activePlc,
      activeHmi: NE.S.activeHmi,
      status: NE.S.status,
      plcs: NE.S.plcs.map(function (p) {
        return {
          id: p.id, name: p.name, model: p.model, ip: p.ip, mask: p.mask,
          station: p.station, baud: p.baud, parity: p.parity,
          prog: p.prog, symbols: p.symbols, sys: p.sys, state: p.state
        };
      }),
      hmis: NE.S.hmis
    };
  }
  NE.projectJSON = projectJSON;

  function saveProject() {
    try {
      localStorage.setItem('ne-plc-project', JSON.stringify(projectJSON()));
    } catch (e) { /* 容量满时静默 */ }
  }
  NE.saveProject = saveProject;

  App.autoSave = function () {
    clearTimeout(NE.S.saveT);
    /* 2.5 秒去抖。以前是 1.2 秒且挂在 document 的捕获阶段 click 上，
       每点一下页面都会重置定时器，停下来就把整个工程序列化写进
       localStorage —— 工程大时这一下会明显卡顿。现在只由编辑器
       在结构真正变化时调用。 */
    NE.S.saveT = setTimeout(saveProject, 2500);
  };

  function loadProject() {
    let raw = null;
    try { raw = localStorage.getItem('ne-plc-project'); } catch (e) { }
    if (!raw) return;
    let d;
    try { d = JSON.parse(raw); } catch (e) { return; }
    if (!d || !d.plcs || !d.plcs.length) return;
    NE.S.plcs = d.plcs.map(function (p) {
      const np = NE.createPlc(p);
      np.prog = p.prog;
      np.symbols = p.symbols || [];
      np.sys = p.sys || { scanMs: 2, modbusBase: 0 };
      np.state = 'STOP';
      return np;
    });
    NE.S.hmis = (d.hmis || []).map(function (h) { return h; });
    NE.S.hmis.forEach(function (h) { h._vals = {}; h._last = 0; h.mode = 'edit'; });
    NE.S.activePlc = Math.min(d.activePlc || 0, NE.S.plcs.length - 1);
    NE.S.activeHmi = Math.min(d.activeHmi || 0, Math.max(0, NE.S.hmis.length - 1));
    NE.S.status = d.status || [];
    NE.S.plcs.forEach(function (p) {
      NE.normalizeRungs(p.prog);
      p.compiled = NE.compileProgram(p);
      p.compileOk = p.compiled.errors.length === 0;
    });
  }

  App.toggleTheme = function () {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    if (isDark) document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', 'dark');
    try { localStorage.setItem('ne-plc-theme', isDark ? 'light' : 'dark'); } catch (e) { }
    NE.toast(isDark ? '已切换到浅色' : '已切换到深色');
  };

  /* 顶栏「工程」下拉：导出 / 导入（对齐按钮右边缘，复用右键菜单样式） */
  App.openProjMenu = function (anchor) {
    const r = anchor.getBoundingClientRect();
    NE.Editor.openCtx(r.right - 196, r.bottom + 5, [
      { label: '导出工程（.json）', run: App.exportProject },
      { label: '导入工程（.json）', run: App.importProject }
    ], anchor);
  };

  App.exportProject = function () {
    const data = JSON.stringify(projectJSON(), null, 1);
    const blob = new Blob([data], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'NE_PLC_工程_' + new Date().toISOString().slice(0, 10) + '.json';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
    NE.toast('工程已导出', 'ok');
  };

  App.importProject = function () {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.json,application/json';
    inp.onchange = function () {
      const f = inp.files[0];
      if (!f) return;
      const fr = new FileReader();
      fr.onload = function () {
        try {
          const d = JSON.parse(fr.result);
          if (!d.plcs) throw new Error('格式不对');
          localStorage.setItem('ne-plc-project', JSON.stringify(d));
          location.reload();
        } catch (e) {
          NE.toast('导入失败：文件格式不正确', 'err');
        }
      };
      fr.readAsText(f);
    };
    inp.click();
  };

  /* ============================================================
     帮助
     ============================================================ */
  App.hintHelp = function () {
    NE.dialog(
      `<div class="modal-h">使用说明<button class="x" data-act="cancel">✕</button></div>
      <div class="modal-b" style="font-size:12.5px;line-height:1.95">
        <b>基本流程</b><br>
        编程 → 编译 → 下载 → 运行 → 监控。<br><br>
        <b>编辑梯形图</b><br>
        单击格子只移动光标；<b>双击空白格</b>弹出插入面板（常开、常闭、跳变、取反、比较、定时器…）；
        <b>双击已有元件</b>改地址或类型；点工具栏「常开」「线圈」再点格子也能直接放。
        放在已有元件上时，新元件插入，原来的元件和右侧内容自动右移；要原地替换走右键。<br><br>
        <b>并联分支</b><br>
        单击选中一个触点，按 <span class="kbd">Ctrl+↓</span> 或点工具栏「向下分支」。下方没有行会自动加一行，
        插完<b>不会弹窗</b>，新触点已经选中，双击它改地址即可。<br><br>
        <b>多台 PLC</b><br>
        到「网络」页点「再加一台」。两台 IP 要在同一网段才能真正通讯；改到不同网段可以看到连接失败。<br><br>
        <b>触摸屏</b><br>
        「触摸屏」页切到运行，按钮直接点。数值框点了会弹输入框。数据按设定周期从 PLC 读，不是瞬时同步。<br><br>
        <b>快捷键</b><br>
        <span class="kbd">Ctrl+B</span> 编译　<span class="kbd">Ctrl+D</span> 下载　<span class="kbd">F9</span> 运行　<span class="kbd">F8</span> 停止　<span class="kbd">F1</span> 帮助<br><br>
        <b>注意</b><br>
        这是教学仿真工具，不连接真实 PLC、触摸屏和串口。指令行为按 S7-200 SMART 手册实现，个别高级功能做了简化，考试以真机为准。
      </div>
      <div class="modal-f"><button class="btn primary" data-act="ok">知道了</button></div>`,
      function () { return true; }
    );
  };

  /* ============================================================
     交叉引用
     把所有程序块里出现过的操作数按地址归并，点一行跳到对应网络。
     ============================================================ */
  function collectXref(p) {
    const map = {};
    function add(addrText, meta) {
      const a = NE.parseAddr(addrText);
      if (!a) return;
      const key = String(addrText).toUpperCase();
      (map[key] = map[key] || []).push(meta);
    }
    function scan(rungsArr, scope, subIndex) {
      rungsArr.forEach(function (rg, i) {
        Object.keys(rg.cells).forEach(function (k) {
          const el = rg.cells[k];
          const d = NE.ELDEF[el.t];
          if (!d) return;
          const base = {
            scope: scope, sub: subIndex, rung: i,
            title: rg.title || '', t: el.t, label: d.label
          };
          ['addr', 'in', 'out', 'a', 'b', 'timer', 'ctr', 'local', 'remoteAddr', 'data'].forEach(function (f) {
            const v = el[f];
            if (!v || !NE.parseAddr(v)) return;
            let rw = '读';
            if (f === 'out') rw = '写';
            if (f === 'addr' && d.kind === 'coil') rw = '写';
            if (f === 'timer' || f === 'ctr') rw = '读/写';
            add(v, Object.assign({}, base, { rw: rw }));
          });
        });
      });
    }
    scan(p.prog.main, '主程序', -1);
    p.prog.subs.forEach(function (sub, i) { scan(sub.rungs, sub.name, i); });
    return map;
  }

  App.openXref = function () {
    const p = curPlc();
    const map = collectXref(p);
    const keys = Object.keys(map).sort(function (a, b) {
      return a.localeCompare(b, 'en', { numeric: true });
    });
    if (!keys.length) {
      NE.toast('程序里还没有可引用的地址');
      return;
    }
    let rows = '', total = 0;
    keys.forEach(function (k) {
      const sym = NE.symOf(p, k);
      map[k].forEach(function (u, i) {
        total++;
        rows += `<tr class="xr" data-scope="${u.scope === '主程序' ? 'main' : 'sub'}" data-sub="${u.sub}" data-rung="${u.rung}">
          <td class="mono">${i === 0 ? NE.esc(k) : ''}</td>
          <td style="font-family:inherit;color:var(--tx2)">${i === 0 ? NE.esc(sym ? sym.name : '') : ''}</td>
          <td style="font-family:inherit">${NE.esc(u.scope)} Network ${u.rung + 1}</td>
          <td style="font-family:inherit">${NE.esc(u.label)}</td>
          <td>${u.rw}</td>
        </tr>`;
      });
    });

    const html = `<div class="modal-h">交叉引用 · ${NE.esc(p.name)}<button class="x" data-act="cancel">✕</button></div>
      <div class="modal-b">
        <div class="hint" style="margin-bottom:8px">共 ${keys.length} 个地址、${total} 处引用。点一行跳到对应网络。</div>
        <div style="max-height:52vh;overflow:auto">
          <table class="grid" style="min-width:0;table-layout:fixed">
            <thead><tr><th style="width:96px">地址</th><th style="width:132px">符号</th><th style="width:190px">位置</th><th style="width:112px">指令</th><th style="width:56px">读/写</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
      <div class="modal-f"><button class="btn primary" data-act="ok">关闭</button></div>`;

    let closer = null;
    closer = NE.dialog(html, function () { return true; }, function (root) {
      document.getElementById('modal').style.width = '720px';
      root.querySelectorAll('.xr').forEach(function (tr) {
        tr.onclick = function () {
          const scope = tr.getAttribute('data-scope');
          const sub = +tr.getAttribute('data-sub');
          const r = +tr.getAttribute('data-rung');
          if (scope === 'main') NE.Editor.openTarget('main', 0, r);
          else NE.Editor.openTarget('sub', sub, r);
          App.switchWs('pg');
          if (closer) closer();
          const node = document.querySelector('.rung[data-idx="' + r + '"]');
          if (node) node.scrollIntoView({ block: 'center', behavior: 'smooth' });
        };
      });
    });
  };

  /* ============================================================
     关于
     ============================================================ */
  App.openAbout = function () {
    const chips = ['单文件离线', '72 条指令', '12 个实验', '4 台 PLC 联网'];
    const chipHtml = chips.map(function (t) {
      return `<span class="ab-chip">${NE.esc(t)}</span>`;
    }).join('');

    const html = `<div class="modal-h">关于<button class="x" data-act="cancel">✕</button></div>
      <div class="modal-b ab">
        <div class="ab-top">
          <div class="ab-name">
            <span class="ab-logo" role="img" aria-label="NewE"></span>
            <div class="ab-cn">新易PLC沙盘</div>
            <div class="ab-en">NE_PLC · NewE PLC Sandbox</div>
            <div class="ab-sub">西门子 S7-200 SMART 梯形图与触摸屏教学仿真器</div>
          </div>
        </div>

        <div class="ab-chips">${chipHtml}</div>

        <p class="ab-p">
          写梯形图、编译、下载、运行，用内置触摸屏当 HMI，用报文监视器看 S7 与 Modbus 的通讯帧。
          一个 HTML 文件装下整套实验环境，不装软件、不连硬件、不联网也能上课。
        </p>
        <p class="ab-p mut">
          新易＝NewE；PLC 沙盘＝把编程、下载、运行、接线和通讯都放进一个可以随便试错的沙盘。
        </p>

        <div class="ab-rows">
          <div class="fldrow"><span class="k">版本</span><span class="v">${NE.APP_VERSION}</span></div>
          <div class="fldrow"><span class="k">作者</span><span class="v">Liuyi</span></div>
          <div class="fldrow"><span class="k">工作室</span><span class="v">新易科技工作室（NewE）</span></div>
          <div class="fldrow"><span class="k">邮箱</span><span class="v"><a href="mailto:yimr@sohu.com">yimr@sohu.com</a></span></div>
          <div class="fldrow"><span class="k">项目主页</span><span class="v"><a href="${NE.REPO_URL}" target="_blank" rel="noopener">${NE.REPO_URL.replace('https://', '')}</a></span></div>
          <div class="fldrow"><span class="k">许可</span><span class="v">MIT License</span></div>
        </div>

        <div class="ab-note">
          <b>教学资料</b>：学生实验指导书（12 个实验）与实验手册随仓库发布，见 <code>docs/</code> 目录。
        </div>

        <p class="ab-p mut ab-warn">
          教学仿真工具，不连接真实 PLC、触摸屏和串口。指令行为按 S7-200 SMART 手册实现，
          个别高级功能做了简化；考试与工程实践以真机为准。
        </p>
      </div>
      <div class="modal-f">
        <button class="btn" data-act="cancel">关闭</button>
        <a class="btn primary" href="mailto:yimr@sohu.com?subject=NE_PLC%20%E5%8F%8D%E9%A6%88">写信反馈</a>
      </div>`;
    NE.dialog(html, function () { return true; });
  };

  /* ============================================================
     自检
     ============================================================ */
  App.selfTest = function () {
    const results = runTests();
    const pass = results.filter(function (r) { return r.ok; }).length;
    let h = `<div class="modal-h">内置自检<button class="x" data-act="cancel">✕</button></div>`;
    h += `<div class="modal-b" style="max-height:60vh;overflow:auto">`;
    h += `<div style="margin-bottom:10px;font-size:13px">${pass === results.length ? '✓' : '✕'} ${pass} 项通过 / ${results.length - pass} 项失败</div>`;
    h += `<table class="grid" style="min-width:0;font-size:11.5px"><thead><tr><th style="width:56px">编号</th><th>检查项</th><th style="width:60px">结果</th></tr></thead><tbody>`;
    results.forEach(function (r) {
      h += `<tr><td class="mono">${r.id}</td><td style="font-family:inherit">${NE.esc(r.name)}${r.msg ? '<div style="color:var(--rd);font-size:10.5px">' + NE.esc(r.msg) + '</div>' : ''}</td>
        <td style="color:${r.ok ? 'var(--gn)' : 'var(--rd)'};font-weight:600">${r.ok ? 'PASS' : 'FAIL'}</td></tr>`;
    });
    h += `</tbody></table>`;
    h += `<div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--line2)">
      <button class="btn sm" id="respCheck">检查编辑器响应性</button>
      <span id="respOut" class="hint" style="margin-left:8px">点一下，看编辑区是否还在被后台重建</span>
    </div>`;
    h += `</div><div class="modal-f"><button class="btn primary" data-act="ok">关闭</button></div>`;
    NE.dialog(h, function () { return true; }, function (root) {
      const btn = root.querySelector('#respCheck');
      if (!btn) return;
      btn.onclick = function () {
        const out = root.querySelector('#respOut');
        const a = document.querySelector('.rung svg');
        if (!a) { out.textContent = '当前没有打开的程序网络'; return; }
        out.textContent = '检测中…（等 0.8 秒）';
        out.style.color = 'var(--tx3)';
        setTimeout(function () {
          const b = document.querySelector('.rung svg');
          const ok = a === b;
          out.textContent = ok ? '✓ 没有被重建，点击应当连续可靠' : '✕ 仍在被重建，点击会丢';
          out.style.color = ok ? 'var(--gn)' : 'var(--rd)';
        }, 800);
      };
    });
  };

  /* 自检实现见 95-selftest.js（不依赖 DOM，可单独用 Node 跑） */
  App.runTests = function () { return NE.runTests(); };

  /* ============================================================
     启动
     ============================================================ */
  window.addEventListener('DOMContentLoaded', function () {
    App.init();
    try { App.compile(true); } catch (e) { }
    App.showOutput([], []);
  });

  /* 自动保存挂在关键操作上 */
  const _origDownload = App.download;
  App.download = function () { _origDownload(); App.autoSave(); };
  const _origAddPlc = App.addPlc;
  App.addPlc = function () { _origAddPlc(); App.autoSave(); };

  /* 自动保存由编辑器在结构变化时触发（见 40-lad-editor 的 render/renderRung），
     不再监听全文档的 click —— 那是之前每次点一下都会做一次全工程序列化的元凶。 */

  window.addEventListener('beforeunload', function () {
    try { saveProject(); } catch (e) { }
  });

})(window.NE = window.NE || {});
