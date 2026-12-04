/* ============================================================
   50-net.js  虚拟网络 · 通讯 · 报文总线
   ============================================================ */
(function (NE) {
  'use strict';

  const Net = {
    frames: [],
    limit: 600,
    filter: 'all',
    selected: -1,
    link: {},          /* hmiId -> {ok, msg, t} */
    seq: 0
  };
  NE.Net = Net;

  /* ---------- 时间戳 ---------- */
  function stamp() {
    const ms = NE.S.clock || 0;
    const s = Math.floor(ms / 1000);
    return NE.pad2(Math.floor(s / 60)) + ':' + NE.pad2(s % 60) + '.' + String(Math.floor(ms % 1000)).padStart(3, '0');
  }

  /* ---------- 报文记录 ---------- */
  Net.log = function (o) {
    const f = {
      id: ++Net.seq,
      t: NE.S.clock || 0,
      ts: stamp(),
      dev: o.dev || '',
      dir: o.dir || 'tx',
      proto: o.proto || 'RTU',
      bytes: o.bytes || [],
      note: o.note || '',
      ok: o.ok !== false,
      err: o.err || '',
      to: o.to || '',
      kind: o.kind || 'req'
    };
    Net.frames.push(f);
    if (Net.frames.length > Net.limit) Net.frames.shift();
    if (NE.S.ws === 'tr') renderTrace();
    return f;
  };

  /* ---------- CRC16 (Modbus) ---------- */
  function crc16(bytes) {
    let crc = 0xFFFF;
    for (let i = 0; i < bytes.length; i++) {
      crc ^= bytes[i];
      for (let b = 0; b < 8; b++) {
        crc = (crc & 1) ? ((crc >> 1) ^ 0xA001) : (crc >> 1);
      }
    }
    return [crc & 0xff, (crc >> 8) & 0xff];
  }
  NE.crc16 = crc16;

  function hexStr(bytes) {
    return bytes.map(function (b) { return NE.hex2(b); }).join(' ');
  }
  Net.hexStr = hexStr;

  /* ---------- IP 工具 ---------- */
  function ipInt(ip) {
    const p = String(ip || '0.0.0.0').split('.');
    return (((+p[0] || 0) << 24) | ((+p[1] || 0) << 16) | ((+p[2] || 0) << 8) | (+p[3] || 0)) >>> 0;
  }
  function sameNet(a, b, mask) {
    const m = ipInt(mask || '255.255.255.0');
    return ((ipInt(a) & m) >>> 0) === ((ipInt(b) & m) >>> 0);
  }
  Net.sameNet = sameNet;
  Net.ipInt = ipInt;

  function byId(id) {
    /* 允许用设备 id 或设备名查找：实验数据里写 "PLC-2" 更直观 */
    let p = NE.S.plcs.find(function (x) { return x.id === id; })
      || NE.S.plcs.find(function (x) { return x.name === id; });
    if (p) return p;
    return NE.S.hmis.find(function (x) { return x.id === id; })
      || NE.S.hmis.find(function (x) { return x.name === id; }) || null;
  }

  /* ---------- 帧构造 ---------- */
  function mkRTU(slave, pdu) {
    const body = [slave].concat(pdu);
    return body.concat(crc16(body));
  }
  function mkTCP(tid, unit, pdu) {
    const len = pdu.length + 1;
    return [tid >> 8 & 0xff, tid & 0xff, 0, 0, len >> 8 & 0xff, len & 0xff, unit].concat(pdu);
  }
  function pduRead(start, qty) {
    return [0x03, start >> 8 & 0xff, start & 0xff, qty >> 8 & 0xff, qty & 0xff];
  }
  function pduWrite(start, val) {
    return [0x06, start >> 8 & 0xff, start & 0xff, val >> 8 & 0xff, val & 0xff];
  }

  /* S7 简化帧：TPKT + COTP + S7 Header + Parameter */
  function mkS7(pduRef, area, startByte, len, write) {
    const param = write
      ? [0x05, 0x01, 0x12, 0x0A, 0x10, 0x02, len >> 8 & 0xff, len & 0xff, 0x00, 0x84,
        0x00, 0x00, (startByte * 8) >> 16 & 0xff, (startByte * 8) >> 8 & 0xff, (startByte * 8) & 0xff]
      : [0x04, 0x01, 0x12, 0x0A, 0x10, 0x02, len >> 8 & 0xff, len & 0xff, 0x00, 0x84,
        0x00, 0x00, (startByte * 8) >> 16 & 0xff, (startByte * 8) >> 8 & 0xff, (startByte * 8) & 0xff];
    const s7 = [0x32, 0x01, pduRef >> 8 & 0xff, pduRef & 0xff,
      param.length >> 8 & 0xff, param.length & 0xff, 0x00, 0x00, 0x00, 0x00];
    const body = [0x02, 0xF0, 0x80].concat(s7, param);
    const total = body.length + 4;
    return [0x03, 0x00, total >> 8 & 0xff, total & 0xff].concat(body);
  }

  /* ---------- GET / PUT ---------- */
  Net.get = function (plc, el) {
    const target = byId(el.remote);
    const ref = ++Net.seq;
    if (!target || target === plc) {
      Net.log({ dev: plc.name, dir: 'tx', proto: 'S7', bytes: mkS7(ref, 0x84, 0, 2, false), note: 'GET 请求 ' + (el.remoteAddr || ''), ok: false, err: '目标不存在' });
      return false;
    }
    if (!sameNet(plc.ip, target.ip, plc.mask)) {
      Net.log({ dev: plc.name, dir: 'tx', proto: 'S7', bytes: mkS7(ref, 0x84, 0, 2, false), note: 'GET ' + target.name + ' ' + el.remoteAddr, ok: false, err: 'IP 不同网段' });
      return false;
    }
    const a = NE.parseAddr(el.local), b = NE.parseAddr(el.remoteAddr);
    const n = Math.max(1, Number(el.len) || 1);
    if (!a || !b) return false;
    for (let i = 0; i < n; i++) {
      NE.setByte(plc.mem, { area: a.area, byte: a.byte + i }, NE.getByte(target.mem, { area: b.area, byte: b.byte + i }));
    }
    Net.log({ dev: plc.name, dir: 'tx', proto: 'S7', bytes: mkS7(ref, 0x84, b.byte, n, false), note: 'GET ← ' + target.name + ' ' + b.text + ' ×' + n, kind: 'req' });
    Net.log({ dev: target.name, dir: 'rx', proto: 'S7', bytes: mkS7(ref, 0x84, b.byte, n, false), note: '返回 ' + n + ' 字节 → ' + plc.name, to: plc.name, kind: 'resp' });
    return true;
  };

  Net.put = function (plc, el) {
    const target = byId(el.remote);
    const ref = ++Net.seq;
    if (!target || target === plc) return false;
    if (!sameNet(plc.ip, target.ip, plc.mask)) {
      Net.log({ dev: plc.name, dir: 'tx', proto: 'S7', bytes: mkS7(ref, 0x84, 0, 2, true), note: 'PUT ' + target.name, ok: false, err: 'IP 不同网段' });
      return false;
    }
    const a = NE.parseAddr(el.local), b = NE.parseAddr(el.remoteAddr);
    const n = Math.max(1, Number(el.len) || 1);
    if (!a || !b) return false;
    for (let i = 0; i < n; i++) {
      NE.setByte(target.mem, { area: b.area, byte: b.byte + i }, NE.getByte(plc.mem, { area: a.area, byte: a.byte + i }));
    }
    Net.log({ dev: plc.name, dir: 'tx', proto: 'S7', bytes: mkS7(ref, 0x84, b.byte, n, true), note: 'PUT → ' + target.name + ' ' + b.text + ' ×' + n, kind: 'req' });
    Net.log({ dev: target.name, dir: 'rx', proto: 'S7', bytes: mkS7(ref, 0x84, b.byte, n, true), note: '写入确认 → ' + plc.name, to: plc.name, kind: 'resp' });
    return true;
  };

  /* ---------- Modbus 从站表（V 区映射到 4xxxx） ---------- */
  function regBase(plc) { return 40001 - (plc.sys.modbusBase || 0) / 2; }

  function slaveEnabled(plc) { return plc.mbus && plc.mbus.slave; }

  Net.mbusInit = function (plc, el) {
    plc.mbus = plc.mbus || {};
    plc.mbus.mode = String(el.mode) === '1' ? 'master' : 'slave';
    plc.mbus.slave = Number(el.slave) || 1;
    plc.mbus.baud = Number(el.baud) || 9600;
    plc.mbus.parity = String(el.parity);
    if (plc.mbus.mode === 'slave') {
      plc.mbus.enabled = true;
      plc.station = plc.mbus.slave;
      plc.baud = plc.mbus.baud;
    }
    Net.log({ dev: plc.name, dir: 'tx', proto: 'RTU', bytes: [], note: 'MBUS_INIT 模式=' + plc.mbus.mode + ' 站号=' + plc.mbus.slave + ' ' + plc.mbus.baud + 'bps', kind: 'cfg' });
    return true;
  };

  Net.mbusSlave = function (plc, el) {
    plc.mbus = plc.mbus || {};
    plc.mbus.slaveOn = true;          /* 只表示"从站功能已使能"，不要覆盖站号 */
    plc.mbus.maxHold = Number(el.maxHold) || 1000;
    return true;
  };

  Net.mbusMsg = function (plc, el) {
    plc.mbus = plc.mbus || { mode: 'master', baud: plc.baud, parity: plc.parity };
    const slaveAddr = Number(el.slave) || 1;
    const rw = String(el.rw) === '1';
    const reg = Number(el.addr) || 40001;
    const count = Math.max(1, Number(el.count) || 1);
    const dataA = NE.parseAddr(el.data);

    /* 在总线上找从站 */
    const target = NE.S.plcs.find(function (p) {
      return p !== plc && p.mbus && p.mbus.mode === 'slave'
        && (p.mbus.enabled || p.mbus.slaveOn) && p.mbus.slave === slaveAddr;
    });

    const start = reg - 40001;
    const reqPdu = rw ? pduWrite(start, 0) : pduRead(start, count);
    const req = mkRTU(slaveAddr, reqPdu);

    if (!target) {
      Net.log({ dev: plc.name, dir: 'tx', proto: 'RTU', bytes: req, note: '读从站 ' + slaveAddr + ' 寄存器 ' + reg + '×' + count, ok: false, err: '无响应（从站不存在或未使能）' });
      return false;
    }
    if (target.baud !== plc.baud) {
      Net.log({ dev: plc.name, dir: 'tx', proto: 'RTU', bytes: req, note: '波特率不一致 ' + plc.baud + '/' + target.baud, ok: false, err: '帧错误' });
      return false;
    }

    Net.log({ dev: plc.name, dir: 'tx', proto: 'RTU', bytes: req, note: (rw ? '写' : '读') + ' 从站' + slaveAddr + ' ' + reg + '×' + count, kind: 'req' });

    if (rw) {
      const val = dataA ? NE.getWord(plc.mem, dataA) : 0;
      const resp = mkRTU(slaveAddr, pduWrite(start, val));
      NE.setWord(target.mem, { area: 'V', byte: start * 2 }, val);
      Net.log({ dev: target.name, dir: 'rx', proto: 'RTU', bytes: resp, note: '写入 ' + val + ' → ' + plc.name, to: plc.name, kind: 'resp' });
      return true;
    }

    const vals = [];
    for (let i = 0; i < count; i++) {
      vals.push(NE.getWord(target.mem, { area: 'V', byte: (start + i) * 2 }));
    }
    const pdu = [0x03, count * 2];
    vals.forEach(function (v) { pdu.push((v >> 8) & 0xff, v & 0xff); });
    const resp = mkRTU(slaveAddr, pdu);
    Net.log({ dev: target.name, dir: 'rx', proto: 'RTU', bytes: resp, note: '返回 ' + count + ' 字 → ' + plc.name, to: plc.name, kind: 'resp' });

    if (dataA) {
      for (let i = 0; i < count; i++) {
        NE.setWord(plc.mem, { area: dataA.area, byte: dataA.byte + i * 2 }, vals[i]);
      }
    }
    return true;
  };

  /* ---------- 对外：HMI 读一批变量（Modbus TCP） ---------- */
  Net.hmiRead = function (hmi, plc, addrs) {
    if (!plc) return null;
    if (!sameNet(hmi.ip, plc.ip, plc.mask)) {
      Net.link[hmi.id] = { ok: false, msg: 'IP 不同网段' };
      return null;
    }
    if (plc.state === 'STOP' && hmi.strict) {
      Net.link[hmi.id] = { ok: false, msg: 'PLC 处于 STOP' };
      return null;
    }
    const tid = ++Net.seq & 0xffff;
    const out = {};
    /* 按连续块合并，最多 4 块 */
    let first = true;
    let totalRegs = 0;
    addrs.forEach(function (a) {
      const reg = 40001 + (a.byte >> 1);
      const pdu = pduRead(reg - 40001, 1);
      const frame = mkTCP(tid, plc.station || 1, pdu);
      if (first) {
        Net.log({ dev: hmi.name, dir: 'tx', proto: 'TCP', bytes: frame, note: '读 ' + reg + '（批量首帧）' });
        first = false;
      }
      totalRegs++;
      out[a.key] = NE.getWord(plc.mem, a);
    });
    Net.link[hmi.id] = { ok: true, msg: '正常', regs: totalRegs };
    return out;
  };

  Net.hmiWrite = function (hmi, plc, a, val, type) {
    if (!plc) return false;
    if (!sameNet(hmi.ip, plc.ip, plc.mask)) { Net.link[hmi.id] = { ok: false, msg: 'IP 不同网段' }; return false; }
    const tid = ++Net.seq & 0xffff;
    const reg = 40001 + (a.byte >> 1);
    const pdu = pduWrite(reg - 40001, val | 0);
    Net.log({ dev: hmi.name, dir: 'tx', proto: 'TCP', bytes: mkTCP(tid, plc.station || 1, pdu), note: '写 ' + reg + ' = ' + val, kind: 'req' });
    NE.writeAs(plc.mem, a, type || 'W', val);
    Net.link[hmi.id] = { ok: true, msg: '正常' };
    return true;
  };

  /* HMI 周期轮询：一次请求 + 一次应答，让报文监视器能看到完整的收发对 */
  Net.hmiPoll = function (hmi, plc, count) {
    if (!plc) return;
    const tid = (++Net.seq) & 0xffff;
    const n = Math.max(1, Math.min(count, 8));
    Net.log({
      dev: hmi.name, dir: 'tx', proto: 'TCP',
      bytes: mkTCP(tid, plc.station || 1, pduRead(0, n)),
      note: '轮询 ' + count + ' 个变量（批量）', kind: 'req'
    });
    const pdu = [0x03, n * 2];
    for (let i = 0; i < n; i++) {
      const v = NE.getWord(plc.mem, { area: 'V', byte: i * 2 }) | 0;
      pdu.push((v >> 8) & 0xff, v & 0xff);
    }
    Net.log({
      dev: plc.name, dir: 'rx', proto: 'TCP',
      bytes: mkTCP(tid, plc.station || 1, pdu),
      note: '返回 ' + count + ' 个变量 → ' + hmi.name, to: hmi.name, kind: 'resp'
    });
  };

  /* ---------- 每扫描回调 ---------- */
  Net.poll = function (plc, dt) {
    /* 保留：预留给异步超时、重试计数 */
  };

  /* ---------- 帧解析 ---------- */
  Net.parse = function (f) {
    const b = f.bytes || [];
    const out = [];
    if (f.proto === 'RTU') {
      if (!b.length) return out;
      out.push({ i: 0, n: 1, k: '从站地址', v: String(b[0]) });
      out.push({ i: 1, n: 1, k: '功能码', v: '0x' + NE.hex2(b[1]) + (b[1] === 3 ? ' 读保持寄存器' : b[1] === 6 ? ' 写单寄存器' : '') });
      if (b[1] === 3 || b[1] === 6) {
        if (f.kind !== 'resp') {
          out.push({ i: 2, n: 2, k: '起始地址', v: String((b[2] << 8) | b[3]) });
          out.push({ i: 4, n: 2, k: b[1] === 3 ? '寄存器数量' : '写入值', v: String((b[4] << 8) | b[5]) });
        } else if (b[1] === 3) {
          out.push({ i: 2, n: 1, k: '字节数', v: String(b[2]) });
          out.push({ i: 3, n: b[2], k: '数据', v: b.slice(3, 3 + b[2]).map(function (x) { return NE.hex2(x); }).join(' ') });
        }
      }
      if (b.length >= 4) out.push({ i: b.length - 2, n: 2, k: 'CRC16', v: NE.hex2(b[b.length - 2]) + ' ' + NE.hex2(b[b.length - 1]) });
    } else if (f.proto === 'TCP') {
      if (b.length < 8) return out;
      out.push({ i: 0, n: 2, k: '事务 ID', v: String((b[0] << 8) | b[1]) });
      out.push({ i: 2, n: 2, k: '协议 ID', v: String((b[2] << 8) | b[3]) + '（0=Modbus）' });
      out.push({ i: 4, n: 2, k: '长度', v: String((b[4] << 8) | b[5]) });
      out.push({ i: 6, n: 1, k: '单元 ID', v: String(b[6]) });
      out.push({ i: 7, n: 1, k: '功能码', v: '0x' + NE.hex2(b[7]) });
      if (b[7] === 3) {
        if (f.kind === 'resp') {
          const bn = b[8] || 0;
          const vals = [];
          for (let i = 0; i + 1 < bn; i += 2) vals.push(String((b[9 + i] << 8) | b[10 + i]));
          out.push({ i: 8, n: 1, k: '字节数', v: String(bn) });
          out.push({ i: 9, n: bn, k: '寄存器值', v: vals.join(', ') });
        } else {
          out.push({ i: 8, n: 2, k: '起始地址', v: String((b[8] << 8) | b[9]) });
          out.push({ i: 10, n: 2, k: '寄存器数量', v: String((b[10] << 8) | b[11]) });
        }
      } else if (b[7] === 6) {
        out.push({ i: 8, n: 2, k: '寄存器', v: String((b[8] << 8) | b[9]) });
        out.push({ i: 10, n: 2, k: '写入值', v: String((b[10] << 8) | b[11]) });
      }
    } else if (f.proto === 'S7') {
      if (b.length < 7) return out;
      out.push({ i: 0, n: 1, k: 'TPKT 版本', v: String(b[0]) });
      out.push({ i: 1, n: 1, k: '保留', v: String(b[1]) });
      out.push({ i: 2, n: 2, k: 'TPKT 长度', v: String((b[2] << 8) | b[3]) });
      out.push({ i: 4, n: 2, k: 'COTP', v: '0x' + NE.hex2(b[4]) + NE.hex2(b[5]) });
      out.push({ i: 6, n: 1, k: 'PDU 类型', v: '0x' + NE.hex2(b[6]) });
      if (b.length > 12) {
        out.push({ i: 7, n: 2, k: 'PDU 参考', v: String((b[7] << 8) | b[8]) });
        out.push({ i: 9, n: 2, k: '参数长度', v: String((b[9] << 8) | b[10]) });
        out.push({ i: 11, n: 2, k: '数据长度', v: String((b[11] << 8) | b[12]) });
      }
      if (b.length > 15) {
        out.push({ i: 13, n: 1, k: '错误类', v: String(b[13]) });
        out.push({ i: 14, n: 1, k: '错误码', v: String(b[14]) });
      }
      out.push({ i: b.length - 1, n: 1, k: '结束', v: '—' });
    }
    return out;
  };

  /* ---------- 报文 UI ---------- */
  function renderTrace() {
    const list = document.getElementById('trList');
    if (!list) return;
    const arr = Net.frames.slice().reverse();
    let h = '';
    if (!arr.length) {
      h = '<div style="padding:24px 16px" class="hint">还没有通讯记录。<br>运行程序、操作触摸屏，或使用 GET/PUT、Modbus 指令后，这里会显示每一帧。</div>';
    }
    arr.forEach(function (f) {
      const cls = f.ok ? (f.kind === 'resp' ? 'rx' : '') : 'err';
      const tag = f.ok ? (f.kind === 'resp' ? '响应' : (f.kind === 'cfg' ? '配置' : '请求')) : '错误';
      h += `<div class="tr-row${Net.selected === f.id ? ' on' : ''}" data-fid="${f.id}">`;
      h += `<span class="tt">${f.ts}</span><span class="tag ${cls}">${f.proto}</span>`;
      h += `<span style="color:var(--tx2)">${NE.esc(f.dev)}</span>`;
      h += `<span class="tag ${cls}" style="margin-left:5px">${tag}</span>`;
      h += `<div class="tr-hex">${f.bytes.length ? hexStr(f.bytes) : NE.esc(f.note)}</div>`;
      if (f.err) h += `<div style="color:var(--rd);font-size:10.5px;margin-top:2px">${NE.esc(f.err)}</div>`;
      h += `</div>`;
    });
    list.innerHTML = h;

    list.querySelectorAll('[data-fid]').forEach(function (row) {
      row.onclick = function () {
        Net.selected = +row.getAttribute('data-fid');
        renderTrace();
      };
    });

    const det = document.getElementById('trDetail');
    if (!det) return;
    const f = Net.frames.find(function (x) { return x.id === Net.selected; });
    if (!f) {
      det.innerHTML = '<div class="hint">点击左侧任意一帧查看逐字节解析。</div>';
      return;
    }
    const fields = Net.parse(f);
    let h2 = `<h4>${NE.esc(f.proto)} · ${NE.esc(f.dev)} · ${NE.esc(f.note || '')}</h4>`;
    h2 += `<div class="byteline">`;
    f.bytes.forEach(function (b, i) {
      const hl = fields.some(function (fd) { return i >= fd.i && i < fd.i + fd.n; });
      h2 += `<span class="byte${hl ? ' hl' : ''}">${NE.hex2(b)}</span>`;
    });
    h2 += `</div>`;
    if (!fields.length) h2 += '<div class="hint">该帧无字节内容（配置类记录）。</div>';
    fields.forEach(function (fd) {
      h2 += `<div class="fldrow"><span class="k">${NE.esc(fd.k)}</span><span class="v">${NE.esc(fd.v)}</span></div>`;
    });
    if (f.err) h2 += `<div class="fldrow"><span class="k">错误</span><span class="v" style="color:var(--rd)">${NE.esc(f.err)}</span></div>`;
    h2 += `<div class="fldrow"><span class="k">原始字节</span><span class="v">${f.bytes.length ? hexStr(f.bytes) : '—'}</span></div>`;
    h2 += `<div class="fldrow"><span class="k">字符串形式</span><span class="v">${escAscii(f.bytes)}</span></div>`;
    det.innerHTML = h2;
  }
  Net.renderTrace = renderTrace;

  function escAscii(b) {
    return b.map(function (x) {
      return (x >= 32 && x < 127) ? String.fromCharCode(x) : '.';
    }).join('');
  }

  /* ---------- 拓扑图 ---------- */
  Net.renderTopo = function () {
    const svg = document.getElementById('netSvg');
    if (!svg) return;
    const devs = [];
    NE.S.plcs.forEach(function (p) { devs.push({ kind: 'plc', o: p }); });
    NE.S.hmis.forEach(function (h) { devs.push({ kind: 'hmi', o: h }); });

    const CWd = 148, GAP = 26, X0 = 48;
    const width = Math.max(680, X0 * 2 + devs.length * (CWd + GAP));
    const H = 372;
    svg.setAttribute('viewBox', `0 0 ${width} ${H}`);
    svg.removeAttribute('width');
    svg.removeAttribute('height');

    let s = '';
    /* 以太网总线 */
    const ethY = 158;
    s += `<line x1="30" y1="${ethY}" x2="${width - 30}" y2="${ethY}" stroke="var(--ac)" stroke-width="2"/>`;
    s += `<text x="30" y="${ethY - 7}" font-size="11" fill="var(--ac)">以太网　192.168.2.0/24</text>`;

    devs.forEach(function (d, i) {
      const x = X0 + i * (CWd + GAP);
      const p = d.o;
      const isPlc = d.kind === 'plc';
      const ok = isPlc ? true : (Net.link[p.id] ? Net.link[p.id].ok : true);
      s += `<g class="devnode" data-dev="${p.id}" style="cursor:pointer">`;
      s += `<rect x="${x}" y="56" width="${CWd}" height="62" rx="7" fill="var(--panel)" stroke="${ok ? 'var(--line)' : 'var(--rd)'}" stroke-width="1"/>`;
      s += `<rect x="${x}" y="56" width="${CWd}" height="4" rx="2" fill="${isPlc ? 'var(--ac)' : 'var(--pu)'}"/>`;
      s += `<text x="${x + 12}" y="80" font-size="12" font-weight="600" fill="var(--tx)">${NE.esc(p.name)}</text>`;
      s += `<text x="${x + 12}" y="96" font-size="10.5" fill="var(--tx2)">${NE.esc(p.ip)}</text>`;
      s += `<text x="${x + 12}" y="110" font-size="10.5" fill="var(--tx3)">${isPlc ? NE.esc(p.model) + ' · 站号 ' + p.station : '触摸屏'}</text>`;
      s += `<circle cx="${x + CWd - 12}" cy="72" r="3.5" fill="${ok ? 'var(--gn)' : 'var(--rd)'}"/>`;
      s += `</g>`;
      s += `<line x1="${x + CWd / 2}" y1="118" x2="${x + CWd / 2}" y2="${ethY}" stroke="var(--ac)" stroke-width="1.4" stroke-dasharray="4 3" opacity=".55"/>`;
    });

    /* RS485 总线 */
    const rsY = 312;
    const plcs = NE.S.plcs;
    s += `<line x1="30" y1="${rsY}" x2="${width - 30}" y2="${rsY}" stroke="var(--am)" stroke-width="2"/>`;
    s += `<text x="30" y="${rsY - 7}" font-size="11" fill="var(--am)">RS485 总线　（Modbus RTU / PPI）</text>`;

    plcs.forEach(function (p, i) {
      const x = X0 + i * (CWd + GAP) + 10;
      s += `<g class="devnode" data-dev="${p.id}" style="cursor:pointer">`;
      s += `<rect x="${x}" y="222" width="${CWd - 24}" height="50" rx="6" fill="var(--panel)" stroke="var(--line)" stroke-width="1"/>`;
      s += `<text x="${x + 10}" y="242" font-size="11" font-weight="600" fill="var(--tx)">${NE.esc(p.name)}</text>`;
      s += `<text x="${x + 10}" y="258" font-size="10" fill="var(--tx2)">站号 ${p.station} · ${p.baud} ${p.parity}</text>`;
      s += `</g>`;
      s += `<line x1="${x + (CWd - 24) / 2}" y1="272" x2="${x + (CWd - 24) / 2}" y2="${rsY}" stroke="var(--am)" stroke-width="1.4" stroke-dasharray="4 3" opacity=".55"/>`;
    });

    svg.innerHTML = s;

    svg.querySelectorAll('[data-dev]').forEach(function (g) {
      g.onclick = function () { Net.openDevConfig(g.getAttribute('data-dev')); };
    });
  };

  /* ---------- 设备配置 ---------- */
  Net.openDevConfig = function (id) {
    const p = byId(id);
    if (!p) return;
    const isPlc = !!NE.S.plcs.find(function (x) { return x.id === id; });

    let h = `<div class="modal-h">${NE.esc(p.name)} · 属性<button class="x" data-act="cancel">✕</button></div><div class="modal-b">`;
    h += `<div class="fld col"><label>名称</label><input id="d_name" value="${NE.esc(p.name)}"></div>`;
    h += `<div class="fld col"><label>IP 地址</label><input id="d_ip" value="${NE.esc(p.ip)}"></div>`;
    h += `<div class="fld col"><label>子网掩码</label><input id="d_mask" value="${NE.esc(p.mask)}"></div>`;
    if (isPlc) {
      h += `<div class="fld col"><label>CPU 型号</label><select id="d_model">`;
      Object.keys(NE.CPU_MODELS).forEach(function (m) {
        h += `<option value="${m}"${p.model === m ? ' selected' : ''}>${m}（${NE.CPU_MODELS[m].di}DI/${NE.CPU_MODELS[m].do}DO）</option>`;
      });
      h += `</select></div>`;
      h += `<div class="fld col"><label>Modbus 站号</label><input id="d_station" type="number" value="${p.station}"></div>`;
      h += `<div class="fld col"><label>485 波特率</label><select id="d_baud">`;
      [9600, 19200, 38400].forEach(function (b) {
        h += `<option value="${b}"${p.baud === b ? ' selected' : ''}>${b}</option>`;
      });
      h += `</select></div>`;
      h += `<div class="fld col"><label>扫描周期 (ms)</label><select id="d_scan">`;
      [1, 2, 5, 10].forEach(function (b) {
        h += `<option value="${b}"${p.sys.scanMs === b ? ' selected' : ''}>${b} ms</option>`;
      });
      h += `</select></div>`;
    } else {
      h += `<div class="fld col"><label>绑定的 PLC</label><select id="d_plc">`;
      NE.S.plcs.forEach(function (x) {
        h += `<option value="${x.id}"${p.plcId === x.id ? ' selected' : ''}>${NE.esc(x.name)}</option>`;
      });
      h += `</select></div>`;
      h += `<div class="fld col"><label>刷新周期</label><select id="d_ref">`;
      [100, 200, 500, 1000].forEach(function (b) {
        h += `<option value="${b}"${p.refreshMs === b ? ' selected' : ''}>${b} ms</option>`;
      });
      h += `</select></div>`;
    }
    h += `<div class="hint" style="margin-top:6px">同网段的设备才能通讯。把两台设备的 IP 改到不同网段，可以看到连接失败的真实现象。</div>`;
    h += `</div><div class="modal-f"><button class="btn danger" data-act="del">删除设备</button><span class="sp"></span><button class="btn" data-act="cancel">取消</button><button class="btn primary" data-act="ok">确定</button></div>`;

    NE.dialog(h, function (root, act) {
      if (act === 'del') {
        if (isPlc) {
          if (NE.S.plcs.length <= 1) { NE.toast('至少保留一台 PLC', 'err'); return false; }
          NE.S.plcs = NE.S.plcs.filter(function (x) { return x.id !== id; });
          if (NE.S.activePlc >= NE.S.plcs.length) NE.S.activePlc = 0;
        } else {
          NE.S.hmis = NE.S.hmis.filter(function (x) { return x.id !== id; });
        }
        NE.App.refreshAll();
        return true;
      }
      if (act !== 'ok') return true;
      p.name = root.querySelector('#d_name').value.trim() || p.name;
      p.ip = root.querySelector('#d_ip').value.trim() || p.ip;
      p.mask = root.querySelector('#d_mask').value.trim() || p.mask;
      if (isPlc) {
        p.model = root.querySelector('#d_model').value;
        p.station = +root.querySelector('#d_station').value || 1;
        p.baud = +root.querySelector('#d_baud').value;
        p.sys.scanMs = +root.querySelector('#d_scan').value;
      } else {
        p.plcId = root.querySelector('#d_plc').value;
        p.refreshMs = +root.querySelector('#d_ref').value;
      }
      NE.App.refreshAll();
      return true;
    });
  };

  /* ---------- 侧栏 ---------- */
  Net.renderSide = function () {
    const box = document.getElementById('netSide');
    if (!box) return;
    let h = '<div class="ti-grp">PLC</div>';
    NE.S.plcs.forEach(function (p) {
      h += `<div class="dev-card"><div class="dh"><span class="dot ${p.state === 'RUN' ? 'run' : 'stop'}"></span>${NE.esc(p.name)}</div>`;
      h += `<div class="dd">${NE.esc(p.model)} · ${NE.esc(p.ip)}<br>站号 ${p.station} · ${p.baud}bps · 扫描 ${p.sys.scanMs}ms</div>`;
      h += `<span class="ds ${p.state === 'RUN' ? 'ok' : 'idle'}">${p.state === 'RUN' ? '运行中' : '停止'}</span>`;
      h += `<div style="margin-top:7px"><button class="btn sm" data-cfg="${p.id}">属性</button> `;
      h += `<button class="btn sm" data-addplc="1">再加一台</button></div></div>`;
    });
    if (NE.S.hmis.length) {
      h += '<div class="ti-grp">触摸屏</div>';
      NE.S.hmis.forEach(function (m) {
        const lk = Net.link[m.id];
        h += `<div class="dev-card"><div class="dh"><span class="dot ${lk && !lk.ok ? 'stop' : 'run'}"></span>${NE.esc(m.name)}</div>`;
        h += `<div class="dd">${NE.esc(m.ip)}<br>绑定 ${NE.esc((byId(m.plcId) || {}).name || '未绑定')} · ${m.refreshMs}ms</div>`;
        h += `<span class="ds ${lk && !lk.ok ? 'bad' : 'ok'}">${lk ? (lk.ok ? '通讯正常' : lk.msg) : '待机'}</span>`;
        h += `<div style="margin-top:7px"><button class="btn sm" data-cfg="${m.id}">属性</button></div></div>`;
      });
    }
    box.innerHTML = h;

    box.querySelectorAll('[data-cfg]').forEach(function (b) {
      b.onclick = function () { Net.openDevConfig(b.getAttribute('data-cfg')); };
    });
    box.querySelectorAll('[data-addplc]').forEach(function (b) {
      b.onclick = function () { NE.App.addPlc(); };
    });
  };

  /* ---------- 侧栏刷新（状态灯） ---------- */
  Net.startTick = function () {
    setInterval(function () {
      if (NE.S.ws === 'net') { Net.renderSide(); Net.renderTopo(); }
    }, 800);
  };

})(window.NE = window.NE || {});
