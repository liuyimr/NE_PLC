/* ============================================================
   60-hmi.js  触摸屏工作站
   ============================================================ */
(function (NE) {
  'use strict';

  const H = {};
  NE.Hmi = H;

  let selId = null;
  let drag = null;

  /* ---------- 样式（模块自带，避免污染主样式表） ---------- */
  const css = `
  .hmi-el{position:absolute;box-sizing:border-box}
  .hmi-el.sel{outline:1.5px dashed #1f5fa8;outline-offset:1px}
  .hbtn{display:flex;align-items:center;justify-content:center;border-radius:4px;font-size:14px;
    background:#3d6fa5;color:#fff;border:1px solid #2b5079;cursor:pointer;user-select:none;font-weight:500}
  .hbtn:active{background:#2b5079}
  .hbtn.off{background:#8a8f96;border-color:#6a6f76}
  .hlamp{border-radius:50%;border:2px solid #8a8f96;background:#4a4f55}
  .hnum{display:flex;align-items:center;justify-content:flex-end;padding:0 8px;background:#fff;
    border:1px solid #8a8f96;font-family:Consolas,monospace;font-size:16px;color:#1a1a1a;border-radius:3px}
  .hin{display:flex;align-items:center;justify-content:flex-end;padding:0 8px;background:#fffbe8;
    border:1px solid #8a8f96;font-family:Consolas,monospace;font-size:16px;color:#1a1a1a;border-radius:3px;cursor:pointer}
  .htxt{display:flex;align-items:center;font-size:14px;color:#1a1a1a;white-space:nowrap;overflow:hidden}
  .hbar{position:relative;background:#d8dde2;border:1px solid #8a8f96;border-radius:3px;overflow:hidden}
  .hbar i{position:absolute;left:0;bottom:0;width:100%;background:#3d6fa5;display:block}
  .hsw{display:flex;align-items:center;border-radius:14px;background:#8a8f96;position:relative;cursor:pointer;transition:background .12s}
  .hsw.on{background:#3d9a63}
  .hsw b{position:absolute;top:3px;left:3px;width:calc(50% - 4px);height:calc(100% - 8px);background:#fff;border-radius:10px;transition:left .12s}
  .hsw.on b{left:calc(50% + 1px)}
  .hmi-run .hmi-el{cursor:default}
  .hmi-run .hbtn{cursor:pointer}
  `;
  const st = document.createElement('style');
  st.textContent = css;
  document.head.appendChild(st);

  /* ---------- 构造 ---------- */
  H.create = function (opt) {
    opt = opt || {};
    const screen = {
      id: NE.uid('scr'), name: '主画面', w: 800, h: 480, bg: '#e9eef2', els: []
    };
    return {
      id: opt.id || NE.uid('hmi'),
      name: opt.name || 'HMI-1',
      ip: opt.ip || '192.168.2.20',
      mask: opt.mask || '255.255.255.0',
      plcId: opt.plcId || '',
      refreshMs: opt.refreshMs || 200,
      active: 0,
      mode: 'edit',
      screens: opt.screens || [screen],
      _last: 0,
      _vals: {}
    };
  };

  function cur() { return NE.S.hmis[NE.S.activeHmi] || null; }
  function screen(h) { return h.screens[h.active] || h.screens[0]; }
  function plcOf(h) {
    if (!h || !h.plcId) return null;
    return NE.S.plcs.find(function (p) { return p.id === h.plcId; }) || null;
  }
  H.curPlc = plcOf;

  /* ---------- 元件默认值 ---------- */
  const DEF = {
    BTN:   { w: 104, h: 42, text: '按钮', mode: 'momentary', addr: 'Q0.0' },
    LAMP:  { w: 44,  h: 44, addr: 'Q0.0', on: '#3ddc84' },
    NUM:   { w: 128, h: 38, addr: 'VW100', fmt: 'W', dec: 0, unit: '' },
    INPUT: { w: 128, h: 38, addr: 'VW100', fmt: 'W', dec: 0, min: -32768, max: 32767 },
    TEXT:  { w: 160, h: 26, text: '文本', size: 14, color: '#1a1a1a' },
    BAR:   { w: 44,  h: 150, addr: 'VW100', min: 0, max: 100, color: '#3d6fa5' },
    SWITCH:{ w: 76,  h: 34, addr: 'Q0.0', text: '' },
    RECT:  { w: 120, h: 80, fill: '#ffffff', stroke: '#c8ced4' }
  };

  H.addEl = function (type) {
    const h = cur();
    if (!h || h.mode !== 'edit') { NE.toast('请先切到编辑模式', 'err'); return; }
    const d = DEF[type];
    if (!d) return;
    const sc = screen(h);
    const el = Object.assign({ id: NE.uid('el'), t: type }, NE.clone(d));
    el.x = 40;
    el.y = 40 + (sc.els.length % 8) * 44;
    sc.els.push(el);
    selId = el.id;
    H.render();
    H.renderProps();
    NE.toast('已添加' + labelOf(type) + '，拖动到合适位置');
  };

  function labelOf(t) {
    return { BTN: '按钮', LAMP: '指示灯', NUM: '数值显示', INPUT: '数值输入', TEXT: '文本', BAR: '棒图', SWITCH: '开关', RECT: '矩形' }[t] || t;
  }

  /* ---------- 渲染 ---------- */
  function addrType(el) {
    if (el.fmt === 'R') return 'R';
    if (el.fmt === 'BIT') return 'BIT';
    return 'W';
  }

  function elHTML(el, h, running) {
    const s = `left:${el.x}px;top:${el.y}px;width:${el.w}px;height:${el.h}px;`;
    const sel = (running ? '' : (selId === el.id ? ' sel' : ''));
    switch (el.t) {
      case 'BTN': {
        const on = h._vals[el.id] ? true : false;
        const cls = el.mode === 'toggle' && on ? ' hbtn off' : ' hbtn';
        return `<div class="hmi-el${sel}" data-id="${el.id}" style="${s}"><div class="${cls}" style="width:100%;height:100%">${NE.esc(el.text)}</div></div>`;
      }
      case 'LAMP': {
        const on = h._vals[el.id] ? 1 : 0;
        return `<div class="hmi-el${sel}" data-id="${el.id}" style="${s}"><div class="hlamp" style="width:100%;height:100%;background:${on ? el.on : '#4a4f55'};box-shadow:0 0 0 ${on ? 3 : 0}px ${on ? el.on + '55' : 'transparent'}"></div></div>`;
      }
      case 'NUM': {
        const v = h._vals[el.id];
        return `<div class="hmi-el${sel}" data-id="${el.id}" style="${s}"><div class="hnum" style="width:100%;height:100%">${v == null ? '----' : fmtNum(v, el)}${el.unit ? ' ' + NE.esc(el.unit) : ''}</div></div>`;
      }
      case 'INPUT': {
        const v = h._vals[el.id];
        return `<div class="hmi-el${sel}" data-id="${el.id}" style="${s}"><div class="hin" style="width:100%;height:100%">${v == null ? '----' : fmtNum(v, el)}</div></div>`;
      }
      case 'TEXT':
        return `<div class="hmi-el${sel}" data-id="${el.id}" style="${s}"><div class="htxt" style="width:100%;height:100%;font-size:${el.size}px;color:${el.color}">${NE.esc(el.text)}</div></div>`;
      case 'BAR': {
        const v = h._vals[el.id] || 0;
        const pct = NE.clamp((v - el.min) / ((el.max - el.min) || 1), 0, 1) * 100;
        return `<div class="hmi-el${sel}" data-id="${el.id}" style="${s}"><div class="hbar" style="width:100%;height:100%"><i style="height:${pct}%;background:${el.color}"></i></div></div>`;
      }
      case 'SWITCH': {
        const on = h._vals[el.id] ? ' on' : '';
        return `<div class="hmi-el${sel}" data-id="${el.id}" style="${s}"><div class="hsw${on}" style="width:100%;height:100%"><b></b></div></div>`;
      }
      case 'RECT':
        return `<div class="hmi-el${sel}" data-id="${el.id}" style="${s};background:${el.fill};border:1px solid ${el.stroke};border-radius:3px"></div>`;
    }
    return '';
  }

  function fmtNum(v, el) {
    if (el.fmt === 'BIT') return v ? '1' : '0';
    if (el.fmt === 'R') return Number(v).toFixed(el.dec || 0);
    return String(Math.round(v));
  }

  H.render = function () {
    const mid = document.getElementById('hmiMid');
    if (!mid) return;
    const h = cur();
    if (!h) { mid.innerHTML = '<div class="hint">没有触摸屏设备。到「网络」页添加。</div>'; return; }
    const sc = screen(h);
    const running = h.mode === 'run';
    let html = `<div class="hmi-fit"><div class="hmi-frame"><div class="hmi-screen${running ? ' hmi-run' : ' editing'}" id="hmiScreen" style="width:${sc.w}px;height:${sc.h}px;background:${sc.bg}">`;
    sc.els.forEach(function (el) { html += elHTML(el, h, running); });
    html += `</div><div style="position:absolute;left:0;right:0;bottom:4px;text-align:center;color:#8a8a8a;font-size:10px">${NE.esc(h.name)} · ${sc.w}×${sc.h} · ${running ? '运行' : '编辑'}</div></div></div>`;
    mid.innerHTML = html;
    bindCanvas(h, sc, running);
  };

  /* ---------- 画布事件 ---------- */
  function bindCanvas(h, sc, running) {
    const scr = document.getElementById('hmiScreen');
    if (!scr) return;

    if (running) {
      scr.querySelectorAll('[data-id]').forEach(function (node) {
        const el = sc.els.find(function (x) { return x.id === node.getAttribute('data-id'); });
        if (!el) return;
        if (el.t === 'BTN') {
          if (el.mode === 'momentary') {
            node.onmousedown = function () { writeBit(h, el, 1); };
            node.onmouseup = function () { writeBit(h, el, 0); };
            node.onmouseleave = function () { writeBit(h, el, 0); };
          } else if (el.mode === 'momentaryNC') {
            node.onmousedown = function () { writeBit(h, el, 0); };
            node.onmouseup = function () { writeBit(h, el, 1); };
            node.onmouseleave = function () { writeBit(h, el, 1); };
          } else if (el.mode === 'toggle') {
            node.onclick = function () { writeBit(h, el, h._vals[el.id] ? 0 : 1); };
          } else if (el.mode === 'set') {
            node.onclick = function () { writeBit(h, el, 1); };
          } else {
            node.onclick = function () { writeBit(h, el, 0); };
          }
        } else if (el.t === 'SWITCH') {
          node.onclick = function () { writeBit(h, el, h._vals[el.id] ? 0 : 1); };
        } else if (el.t === 'INPUT') {
          node.onclick = function () { openInput(h, el); };
        }
      });
      return;
    }

    /* 编辑态 */
    scr.onmousedown = function (ev) {
      if (ev.target === scr) { selId = null; H.render(); H.renderProps(); }
    };

    scr.querySelectorAll('[data-id]').forEach(function (node) {
      const id = node.getAttribute('data-id');
      node.onmousedown = function (ev) {
        ev.preventDefault();
        const el = sc.els.find(function (x) { return x.id === id; });
        if (!el) return;
        selId = id;
        const rect = scr.getBoundingClientRect();
        const scale = rect.width / sc.w;
        drag = {
          el: el,
          sx: ev.clientX, sy: ev.clientY,
          ox: el.x, oy: el.y,
          scale: scale || 1
        };
        H.render();
        H.renderProps();
      };
    });

    if (!document._hmiMove) {
      document._hmiMove = true;
      document.addEventListener('mousemove', function (ev) {
        if (!drag) return;
        const h2 = cur();
        if (!h2 || h2.mode !== 'edit') return;
        const dx = (ev.clientX - drag.sx) / (drag.scale || 1);
        const dy = (ev.clientY - drag.sy) / (drag.scale || 1);
        drag.el.x = Math.round((drag.ox + dx) / 5) * 5;
        drag.el.y = Math.round((drag.oy + dy) / 5) * 5;
        drag.el.x = NE.clamp(drag.el.x, 0, 800 - drag.el.w);
        drag.el.y = NE.clamp(drag.el.y, 0, 480 - drag.el.h);
        const node = document.querySelector('.hmi-el[data-id="' + drag.el.id + '"]');
        if (node) { node.style.left = drag.el.x + 'px'; node.style.top = drag.el.y + 'px'; }
        H.renderProps();
      });
      document.addEventListener('mouseup', function () { drag = null; });
    }
  }

  function writeBit(h, el, v) {
    const p = plcOf(h);
    const a = NE.parseAddr(el.addr);
    if (!p || !a) { NE.toast('未绑定 PLC 或地址无效', 'err'); return; }
    NE.Net.hmiWrite(h, p, a, v, 'BIT');
    h._vals[el.id] = v;
    /* 只更新这一个元件的外观。整屏重建会让连续点击丢失（和编辑器同一个坑） */
    const node = document.querySelector('.hmi-el[data-id="' + el.id + '"]');
    if (node) {
      const inner = node.firstChild;
      if (el.t === 'SWITCH') inner.className = 'hsw' + (v ? ' on' : '');
      else if (el.t === 'BTN' && el.mode === 'toggle') inner.className = v ? 'hbtn off' : 'hbtn';
    }
  }

  function openInput(h, el) {
    const p = plcOf(h);
    const a = NE.parseAddr(el.addr);
    if (!p || !a) { NE.toast('未绑定 PLC 或地址无效', 'err'); return; }
    const v = h._vals[el.id] == null ? 0 : h._vals[el.id];
    const html = `<div class="modal-h">输入数值<button class="x" data-act="cancel">✕</button></div>
      <div class="modal-b"><div class="fld col"><label>${NE.esc(el.addr)}　范围 ${el.min} ~ ${el.max}</label>
      <input id="in_val" value="${v}" autofocus></div></div>
      <div class="modal-f"><button class="btn" data-act="cancel">取消</button><button class="btn primary" data-act="ok">写入</button></div>`;
    NE.dialog(html, function (root, act) {
      if (act !== 'ok') return true;
      let nv = Number(root.querySelector('#in_val').value);
      if (!isFinite(nv)) { NE.toast('请输入数字', 'err'); return false; }
      if (nv < el.min || nv > el.max) { NE.toast('超出范围 ' + el.min + ' ~ ' + el.max, 'err'); return false; }
      NE.Net.hmiWrite(h, p, a, nv, addrType(el));
      h._vals[el.id] = nv;
      H.render();
      return true;
    });
  }

  /* ---------- 属性面板 ---------- */
  H.renderProps = function () {
    const box = document.getElementById('hmiProp');
    if (!box) return;
    const h = cur();
    if (!h) { box.innerHTML = ''; return; }
    const sc = screen(h);
    const el = sc.els.find(function (x) { return x.id === selId; });

    let html = '<div class="sec"><div class="sec-t">画面</div>';
    html += `<div class="fld"><label>名称</label><input id="p_scrname" value="${NE.esc(sc.name)}"></div>`;
    html += `<div class="fld"><label>背景</label><input id="p_scrbg" type="color" value="${sc.bg}"></div>`;
    html += `<div class="fld"><label>尺寸</label><span class="hint">${sc.w} × ${sc.h}</span></div>`;
    html += `</div>`;

    if (!el) {
      html += '<div class="sec"><div class="hint">从左侧添加元件，或点击画布上的元件编辑属性。拖动可移动，方向键微调。</div></div>';
      box.innerHTML = html;
      bindScreenProps(h, sc);
      return;
    }

    html += `<div class="sec"><div class="sec-t">${NE.esc(labelOf(el.t))}</div>`;
    html += row('X', `<input id="p_x" type="number" value="${el.x}" step="5">`);
    html += row('Y', `<input id="p_y" type="number" value="${el.y}" step="5">`);
    html += row('宽', `<input id="p_w" type="number" value="${el.w}" step="5" min="10">`);
    html += row('高', `<input id="p_h" type="number" value="${el.h}" step="5" min="10">`);

    if (['BTN', 'NUM', 'INPUT', 'LAMP', 'BAR', 'SWITCH'].indexOf(el.t) >= 0) {
      html += `<div class="fld"><label>地址</label><input id="p_addr" value="${NE.esc(el.addr)}" placeholder="VW100"></div>`;
    }
    if (el.t === 'BTN') {
      html += `<div class="fld"><label>文本</label><input id="p_text" value="${NE.esc(el.text)}"></div>`;
      html += `<div class="fld"><label>方式</label><select id="p_mode">
        <option value="momentary"${el.mode === 'momentary' ? ' selected' : ''}>点动（按住为 1）</option>
        <option value="momentaryNC"${el.mode === 'momentaryNC' ? ' selected' : ''}>点动常闭（按住为 0）</option>
        <option value="toggle"${el.mode === 'toggle' ? ' selected' : ''}>切换（按一次翻转）</option>
        <option value="set"${el.mode === 'set' ? ' selected' : ''}>置位（写 1）</option>
        <option value="reset"${el.mode === 'reset' ? ' selected' : ''}>复位（写 0）</option>
      </select></div>`;
    }
    if (el.t === 'LAMP') {
      html += `<div class="fld"><label>点亮色</label><input id="p_on" type="color" value="${el.on}"></div>`;
    }
    if (el.t === 'NUM' || el.t === 'INPUT') {
      html += `<div class="fld"><label>格式</label><select id="p_fmt">
        <option value="W"${el.fmt === 'W' ? ' selected' : ''}>整数（INT）</option>
        <option value="R"${el.fmt === 'R' ? ' selected' : ''}>实数（REAL）</option>
        <option value="BIT"${el.fmt === 'BIT' ? ' selected' : ''}>位（BOOL）</option>
      </select></div>`;
      html += `<div class="fld"><label>小数位</label><input id="p_dec" type="number" value="${el.dec}" min="0" max="4"></div>`;
    }
    if (el.t === 'NUM') {
      html += `<div class="fld"><label>单位</label><input id="p_unit" value="${NE.esc(el.unit)}" placeholder="℃"></div>`;
    }
    if (el.t === 'INPUT') {
      html += `<div class="fld"><label>最小</label><input id="p_min" type="number" value="${el.min}"></div>`;
      html += `<div class="fld"><label>最大</label><input id="p_max" type="number" value="${el.max}"></div>`;
    }
    if (el.t === 'TEXT') {
      html += `<div class="fld"><label>内容</label><input id="p_text" value="${NE.esc(el.text)}"></div>`;
      html += `<div class="fld"><label>字号</label><input id="p_size" type="number" value="${el.size}" min="10" max="48"></div>`;
      html += `<div class="fld"><label>颜色</label><input id="p_color" type="color" value="${el.color}"></div>`;
    }
    if (el.t === 'BAR') {
      html += `<div class="fld"><label>最小</label><input id="p_min" type="number" value="${el.min}"></div>`;
      html += `<div class="fld"><label>最大</label><input id="p_max" type="number" value="${el.max}"></div>`;
      html += `<div class="fld"><label>颜色</label><input id="p_color" type="color" value="${el.color}"></div>`;
    }
    if (el.t === 'RECT') {
      html += `<div class="fld"><label>填充</label><input id="p_fill" type="color" value="${el.fill}"></div>`;
      html += `<div class="fld"><label>边框</label><input id="p_stroke" type="color" value="${el.stroke}"></div>`;
    }
    html += `<div style="margin-top:10px;display:flex;gap:6px"><button class="btn sm" id="p_up">上移一层</button><button class="btn sm" id="p_dn">下移一层</button><button class="btn sm danger" id="p_del">删除</button></div>`;
    html += `</div>`;
    box.innerHTML = html;

    bindScreenProps(h, sc);
    bindElProps(h, sc, el);
  };

  function row(k, input) {
    return `<div class="fld"><label>${k}</label>${input}</div>`;
  }

  function bindScreenProps(h, sc) {
    const n = document.getElementById('p_scrname');
    if (n) n.onchange = function () { sc.name = n.value; H.renderSide(); };
    const b = document.getElementById('p_scrbg');
    if (b) b.oninput = function () { sc.bg = b.value; H.render(); };
  }

  function bindElProps(h, sc, el) {
    function num(id, key, min, max) {
      const n = document.getElementById(id);
      if (!n) return;
      n.onchange = function () {
        let v = Number(n.value);
        if (!isFinite(v)) return;
        if (min != null) v = Math.max(min, v);
        if (max != null) v = Math.min(max, v);
        el[key] = v;
        H.render();
      };
    }
    function str(id, key) {
      const n = document.getElementById(id);
      if (!n) return;
      n.onchange = function () { el[key] = n.value; H.render(); };
    }
    num('p_x', 'x', 0, 800); num('p_y', 'y', 0, 480);
    num('p_w', 'w', 10, 800); num('p_h', 'h', 10, 480);

    const a = document.getElementById('p_addr');
    if (a) a.onchange = function () {
      const v = a.value.trim();
      if (!NE.parseAddr(v)) { NE.toast('地址格式不正确', 'err'); return; }
      el.addr = v;
    };
    str('p_text', 'text'); num('p_size', 'size', 10, 48); str('p_color', 'color');
    str('p_unit', 'unit'); num('p_dec', 'dec', 0, 4);
    num('p_min', 'min'); num('p_max', 'max');
    str('p_fill', 'fill'); str('p_stroke', 'stroke'); str('p_on', 'on');

    const md = document.getElementById('p_mode');
    if (md) md.onchange = function () { el.mode = md.value; };
    const fm = document.getElementById('p_fmt');
    if (fm) fm.onchange = function () { el.fmt = fm.value; H.render(); };

    const up = document.getElementById('p_up');
    if (up) up.onclick = function () {
      const i = sc.els.indexOf(el);
      if (i < sc.els.length - 1) { sc.els.splice(i, 1); sc.els.splice(i + 1, 0, el); H.render(); }
    };
    const dn = document.getElementById('p_dn');
    if (dn) dn.onclick = function () {
      const i = sc.els.indexOf(el);
      if (i > 0) { sc.els.splice(i, 1); sc.els.splice(i - 1, 0, el); H.render(); }
    };
    const de = document.getElementById('p_del');
    if (de) de.onclick = function () {
      sc.els = sc.els.filter(function (x) { return x !== el; });
      selId = null;
      H.render();
      H.renderProps();
    };
  }

  /* ---------- 侧栏 ---------- */
  H.renderSide = function () {
    const box = document.getElementById('hmiPages');
    if (!box) return;
    const h = cur();
    if (!h) { box.innerHTML = ''; return; }

    let html = `<div style="padding:6px 8px;display:flex;gap:4px">
      <button class="btn sm${h.mode === 'edit' ? ' on' : ''}" data-mode="edit">编辑</button>
      <button class="btn sm${h.mode === 'run' ? ' on' : ''}" data-mode="run">运行</button>
    </div>`;

    html += '<div class="ti-grp">画面</div>';
    h.screens.forEach(function (s, i) {
      html += `<div class="ti${h.active === i ? ' on' : ''}" data-scr="${i}">${NE.esc(s.name)}<span class="cnt">${s.els.length}</span></div>`;
    });
    html += `<div style="padding:6px 8px"><button class="btn sm" id="addScr">＋ 新建画面</button></div>`;

    html += '<div class="ti-grp">元件库</div><div style="padding:4px 6px;display:flex;flex-wrap:wrap;gap:5px">';
    ['BTN', 'LAMP', 'NUM', 'INPUT', 'TEXT', 'BAR', 'SWITCH', 'RECT'].forEach(function (t) {
      html += `<button class="btn sm" data-add="${t}" style="font-size:11.5px">${labelOf(t)}</button>`;
    });
    html += '</div>';

    if (h.mode === 'run') {
      html += `<div class="hint" style="padding:10px 10px">运行态：按钮可直接点击，数值框点击后输入。数据按 ${h.refreshMs}ms 周期从 PLC 读取。</div>`;
    } else {
      html += `<div class="hint" style="padding:10px 10px">拖动元件定位，右侧改属性。</div>`;
    }
    box.innerHTML = html;

    box.querySelectorAll('[data-mode]').forEach(function (b) {
      b.onclick = function () {
        h.mode = b.getAttribute('data-mode');
        selId = null;
        H.render();
        H.renderSide();
        H.renderProps();
      };
    });
    box.querySelectorAll('[data-scr]').forEach(function (b) {
      b.onclick = function () { h.active = +b.getAttribute('data-scr'); selId = null; H.render(); H.renderSide(); H.renderProps(); };
    });
    box.querySelectorAll('[data-add]').forEach(function (b) {
      b.onclick = function () { H.addEl(b.getAttribute('data-add')); };
    });
    const add = document.getElementById('addScr');
    if (add) add.onclick = function () {
      if (h.screens.length >= 8) { NE.toast('最多 8 个画面', 'err'); return; }
      h.screens.push({ id: NE.uid('scr'), name: '画面' + (h.screens.length + 1), w: 800, h: 480, bg: '#e9eef2', els: [] });
      h.active = h.screens.length - 1;
      H.render(); H.renderSide(); H.renderProps();
    };
  };

  /* ---------- 运行态刷新 ----------
     HMI 一旦切到运行，通讯在后台持续进行（不管当前看的是哪个页面），
     这样学生在报文页才能看到持续的轮询流量。 */
  H.tick = function (nowMs) {
    const h = cur();
    if (!h || h.mode !== 'run') return;
    if (nowMs - h._last < h.refreshMs) return;
    h._last = nowMs;

    const p = plcOf(h);
    const sc = screen(h);
    if (!p) { NE.Net.link[h.id] = { ok: false, msg: '未绑定 PLC' }; return; }

    const addrs = [];
    sc.els.forEach(function (el) {
      if (!el.addr) return;
      const a = NE.parseAddr(el.addr);
      if (!a) return;
      addrs.push({ key: el.id, byte: a.byte, area: a.area, size: a.size, bit: a.bit });
    });

    if (!addrs.length) return;

    const ok = NE.Net.sameNet(h.ip, p.ip, h.mask || p.mask);
    if (!ok) {
      NE.Net.link[h.id] = { ok: false, msg: 'IP 不同网段' };
      markOffline(sc);
      return;
    }

    addrs.forEach(function (x) {
      const el = sc.els.find(function (e) { return e.id === x.key; });
      if (!el) return;
      const a = NE.parseAddr(el.addr);
      h._vals[el.id] = NE.readAs(p.mem, a, addrType(el));
    });
    NE.Net.link[h.id] = { ok: true, msg: '正常' };

    /* 报文记录：每 5 个刷新周期记一对，避免刷屏 */
    h._n = (h._n || 0) + 1;
    if (h._n % 5 === 1) NE.Net.hmiPoll(h, p, addrs.length);

    /* 只更新变化的文本，避免整块重排。
       不在触摸屏页时不碰 DOM —— 通讯照旧（报文继续记录），但没必要
       在隐藏页面上做几十次 querySelector。 */
    if (NE.S.ws !== 'hmi') return;
    sc.els.forEach(function (el) {
      if (!el.addr) return;
      const node = document.querySelector('.hmi-el[data-id="' + el.id + '"]');
      if (!node) return;
      if (el.t === 'LAMP') {
        const l = node.firstChild;
        const on = h._vals[el.id] ? 1 : 0;
        l.style.background = on ? el.on : '#4a4f55';
        l.style.boxShadow = on ? '0 0 0 3px ' + el.on + '55' : 'none';
      } else if (el.t === 'NUM' || el.t === 'INPUT') {
        node.firstChild.textContent = (h._vals[el.id] == null ? '----' : fmtNum(h._vals[el.id], el)) + (el.unit ? ' ' + el.unit : '');
      } else if (el.t === 'BAR') {
        const v = h._vals[el.id] || 0;
        const pct = NE.clamp((v - el.min) / ((el.max - el.min) || 1), 0, 1) * 100;
        node.firstChild.firstChild.style.height = pct + '%';
      } else if (el.t === 'SWITCH' || el.t === 'BTN') {
        if (el.t === 'SWITCH') node.firstChild.className = 'hsw' + (h._vals[el.id] ? ' on' : '');
      }
    });
  };

  function markOffline(sc) {
    sc.els.forEach(function (el) {
      const node = document.querySelector('.hmi-el[data-id="' + el.id + '"]');
      if (!node) return;
      if (el.t === 'NUM' || el.t === 'INPUT') node.firstChild.textContent = '####';
    });
  }

})(window.NE = window.NE || {});
