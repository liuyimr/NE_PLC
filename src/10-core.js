/* ============================================================
   10-core.js  存储区 · 地址解析 · 扫描调度
   ============================================================ */
(function (NE) {
  'use strict';

  /* ---------- 通用工具 ---------- */
  NE.uid = (function () {
    let n = 0;
    return function (p) { return (p || 'id') + (++n); };
  })();

  NE.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  NE.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  NE.pad2 = function (n) { return String(n).padStart(2, '0'); };
  NE.hex2 = function (n) { return NE.pad2(Math.max(0, Math.min(255, n | 0)).toString(16).toUpperCase()); };
  NE.clone = function (o) { return JSON.parse(JSON.stringify(o)); };

  NE.toast = function (msg, kind, ms) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'toast on' + (kind ? ' ' + kind : '');
    clearTimeout(NE._toastT);
    NE._toastT = setTimeout(function () { el.className = 'toast'; }, ms || 2200);
  };

  /* ---------- 区域规格 ---------- */
  const AREA = {
    I:  { size: 32,   label: '数字量输入' },
    Q:  { size: 32,   label: '数字量输出' },
    M:  { size: 32,   label: '位存储器' },
    V:  { size: 8192, label: '变量存储区' },
    S:  { size: 32,   label: '顺序控制继电器' },
    SM: { size: 300,  label: '特殊存储器' },
    L:  { size: 64,   label: '局部变量' },
    /* S7-200 SMART：EM0 的模拟量从 AIW16/AQW16 开始，每个位置占 16 字节（8 路），
       6 个位置最高到 AIW110/AQW110 */
    AI: { size: 112,  label: '模拟量输入' },
    AQ: { size: 112,  label: '模拟量输出' }
  };
  NE.AREA = AREA;

  /* ============================================================
     扩展模块（EM0–EM5）
     ------------------------------------------------------------
     S7-200 SMART 的地址是按"位置"固定分配的，和插的是什么模块无关：
       每个位置：数字量 4 字节（32 点）+ 模拟量 16 字节（8 路）
       EM0 → I8.0 / Q8.0 / AIW16 / AQW16
       EM1 → I12.0 / Q12.0 / AIW32 / AQW32 … 依此类推
     所以 EM0 插一个 8 点输入模块，I8.0–I8.7 有效，I9–I11 是保留地址，
     下一个模块仍然从 I12.0 开始 —— 这正是要让学生记住的点。
     ============================================================ */
  NE.EM_MAX = 6;
  NE.EM_TYPES = {
    AE04: { name: 'EM AE04', label: '4 路模拟量输入', di: 0, do: 0, ai: 4, ao: 0 },
    AQ04: { name: 'EM AQ04', label: '4 路模拟量输出', di: 0, do: 0, ai: 0, ao: 4 },
    DE08: { name: 'EM DE08', label: '8 路开关量输入', di: 8, do: 0, ai: 0, ao: 0 },
    DR08: { name: 'EM DR08', label: '8 路继电器输出', di: 0, do: 8, ai: 0, ao: 0 }
  };
  NE.emBase = function (slot) {
    return {
      diByte: 8 + slot * 4,
      doByte: 8 + slot * 4,
      aiByte: 16 + slot * 16,
      aqByte: 16 + slot * 16
    };
  };
  /* 该 PLC 某个位置的模块类型（'' 表示空位） */
  NE.emType = function (plc, slot) {
    const ems = (plc && plc.sys && plc.sys.ems) || [];
    const t = ems[slot];
    return NE.EM_TYPES[t] ? t : '';
  };
  /* 地址落在哪个扩展位置：返回 { slot, kind: 'DI'|'DO'|'AI'|'AO' }，
     CPU 本体的地址返回 null */
  NE.emSlotOfAddr = function (a) {
    if (!a) return null;
    if (a.area === 'I' || a.area === 'Q') {
      if (a.byte < 8) return null;
      return { slot: Math.floor((a.byte - 8) / 4), kind: a.area === 'I' ? 'DI' : 'DO' };
    }
    if (a.area === 'AI' || a.area === 'AQ') {
      if (a.byte < 16) return null;
      return { slot: Math.floor((a.byte - 16) / 16), kind: a.area === 'AI' ? 'AI' : 'AO' };
    }
    return null;
  };
  /* 某个位置实际可用的通道地址（按模块类型） */
  NE.emChannels = function (slot, type) {
    const d = NE.EM_TYPES[type];
    if (!d) return [];
    const b = NE.emBase(slot);
    const out = [];
    for (let i = 0; i < (d.di || 0); i++) out.push('I' + b.diByte + '.' + i);
    for (let i = 0; i < (d.do || 0); i++) out.push('Q' + b.doByte + '.' + i);
    for (let i = 0; i < (d.ai || 0); i++) out.push('AIW' + (b.aiByte + i * 2));
    for (let i = 0; i < (d.ao || 0); i++) out.push('AQW' + (b.aqByte + i * 2));
    return out;
  };

  NE.TIMER_MAX = 255;
  NE.COUNTER_MAX = 255;

  /* 定时器时基（S7-200 SMART 规则）
     TON/TOF : T32,T33=1ms  T34-T36=10ms  T37-T63=100ms
     TONR    : T0,T1=1ms    T2-T4=10ms    T5-T31=100ms  T64-T95=10ms  T96-T255=100ms */
  NE.timerBase = function (n) {
    n = Number(n);
    if (n === 32 || n === 33) return 1;
    if (n >= 34 && n <= 36) return 10;
    if (n >= 37 && n <= 63) return 100;
    if (n === 0 || n === 1) return 1;
    if (n >= 2 && n <= 4) return 10;
    if (n >= 5 && n <= 31) return 100;
    if (n >= 64 && n <= 95) return 10;
    if (n >= 96 && n <= 255) return 100;
    return 0;
  };
  /* 该编号允许的定时器类型 */
  NE.timerKind = function (n) {
    n = Number(n);
    if (n >= 32 && n <= 63) return 'TON';   // TON 与 TOF 共用
    if ((n >= 0 && n <= 31) || (n >= 64 && n <= 255)) return 'TONR';
    return '';
  };

  /* ---------- 地址解析 ---------- */
  /* 返回 { area, size, byte, bit, index, text }
     size: BIT | B | W | D | T | C | AC | HC */
  NE.parseAddr = function (str) {
    if (str == null) return null;
    let s = String(str).trim().toUpperCase().replace(/\s+/g, '');
    if (!s) return null;

    let m = /^AIW(\d+)$/.exec(s);
    if (m) return mk('AI', 'W', Number(m[1]), null, null, s);
    m = /^AQW(\d+)$/.exec(s);
    if (m) return mk('AQ', 'W', Number(m[1]), null, null, s);
    m = /^HC(\d+)$/.exec(s);
    if (m) return mk('HC', 'HC', 0, null, Number(m[1]), s);
    m = /^AC(\d+)$/.exec(s);
    if (m) return mk('AC', 'AC', 0, null, Number(m[1]), s);

    m = /^(SM|I|Q|M|V|S|L)(\d+)\.([0-7])$/.exec(s);
    if (m) return mk(m[1], 'BIT', Number(m[2]), Number(m[3]), null, s);

    m = /^(V|M|L|S)([BWD])(\d+)$/.exec(s);
    if (m) return mk(m[1], m[2], Number(m[3]), null, null, s);

    m = /^(T|C)(\d+)$/.exec(s);
    if (m) return mk(m[1], m[1], 0, null, Number(m[2]), s);

    return null;
  };

  function mk(area, size, byte, bit, index, text) {
    return { area: area, size: size, byte: byte, bit: bit, index: index, text: text, ok: true };
  }
  NE.mkAddr = mk;

  /* 校验地址是否合法，返回 null 或错误字符串 */
  NE.checkAddr = function (a, needType) {
    if (!a) return '地址格式不正确';
    if (a.area === 'T') {
      if (a.index < 0 || a.index > 255) return '定时器编号超出 T0–T255';
      return null;
    }
    if (a.area === 'C') {
      if (a.index < 0 || a.index > 255) return '计数器编号超出 C0–C255';
      return null;
    }
    if (a.area === 'AC') {
      if (a.index < 0 || a.index > 3) return '累加器只能是 AC0–AC3';
      if (needType && needType !== 'AC' && needType !== 'W' && needType !== 'D') return '累加器只能按 32 位访问';
      return null;
    }
    if (a.area === 'HC') return '高速计数器暂不支持';
    if (a.area === 'AI' || a.area === 'AQ') {
      if (a.byte % 2 !== 0) return 'AIW/AQW 地址必须是偶数（AIW0、AIW2…）';
      const spec = AREA[a.area];
      if (a.byte + 2 > spec.size) {
        return a.area + 'W 超出范围（最大 ' + (a.area === 'AI' ? 'AIW110' : 'AQW110') + '；扩展模块从 ' + (a.area === 'AI' ? 'AIW16' : 'AQW16') + ' 起）';
      }
      return null;
    }

    const spec = AREA[a.area];
    if (!spec) return '未知存储区 ' + a.area;
    const w = a.size === 'BIT' ? 1 : a.size === 'B' ? 1 : a.size === 'W' ? 2 : 4;
    if (a.byte + w > spec.size) {
      return a.area + ' 区超出范围（最大 ' + (a.area === 'V' ? 'V8191.7' : a.area + (spec.size - 1) + '.7') + '）';
    }
    if (a.size === 'BIT' && spec.size <= 64 && a.byte >= spec.size) {
      return a.area + ' 区超出范围';
    }
    return null;
  };

  /* ---------- 存储区 ---------- */
  function Mem() {
    this.I = new Uint8Array(AREA.I.size);
    this.Q = new Uint8Array(AREA.Q.size);
    this.M = new Uint8Array(AREA.M.size);
    this.V = new Uint8Array(AREA.V.size);
    this.S = new Uint8Array(AREA.S.size);
    this.SM = new Uint8Array(AREA.SM.size);
    this.L = new Uint8Array(AREA.L.size);
    this.AIW = new Int16Array(AREA.AI.size / 2);
    this.AQW = new Int16Array(AREA.AQ.size / 2);
    this.AC = new Int32Array(4);
  }
  NE.Mem = Mem;

  function areaArr(mem, area) {
    switch (area) {
      case 'I': return mem.I;
      case 'Q': return mem.Q;
      case 'M': return mem.M;
      case 'V': return mem.V;
      case 'S': return mem.S;
      case 'SM': return mem.SM;
      case 'L': return mem.L;
    }
    return null;
  }

  /* 位读写 */
  NE.getBit = function (mem, a) {
    if (!a) return 0;
    if (a.area === 'T') { const t = mem.__t && mem.__t[a.index]; return t && t.bit ? 1 : 0; }
    if (a.area === 'C') { const c = mem.__c && mem.__c[a.index]; return c && c.bit ? 1 : 0; }
    const arr = areaArr(mem, a.area);
    if (!arr) return 0;
    const b = arr[a.byte];
    return b === undefined ? 0 : (b >> a.bit) & 1;
  };

  NE.setBit = function (mem, a, v) {
    if (!a) return;
    if (a.area === 'T') { if (mem.__t && mem.__t[a.index]) mem.__t[a.index].bit = !!v; return; }
    if (a.area === 'C') { if (mem.__c && mem.__c[a.index]) mem.__c[a.index].bit = !!v; return; }
    const arr = areaArr(mem, a.area);
    if (!arr || arr[a.byte] === undefined) return;
    if (v) arr[a.byte] |= (1 << a.bit);
    else arr[a.byte] &= ~(1 << a.bit);
  };

  /* 字节 / 字 / 双字 / 实数 读写（全部大端，与 S7 一致） */
  NE.getByte = function (mem, a) {
    const arr = areaArr(mem, a.area);
    if (!arr) return 0;
    return arr[a.byte] | 0;
  };
  NE.setByte = function (mem, a, v) {
    const arr = areaArr(mem, a.area);
    if (arr) arr[a.byte] = v & 0xff;
  };
  NE.getWord = function (mem, a) {
    if (a.area === 'T') { const t = mem.__t[a.index]; return t ? t.cur | 0 : 0; }
    if (a.area === 'C') { const c = mem.__c[a.index]; return c ? c.cur | 0 : 0; }
    if (a.area === 'AC') return mem.AC[a.index] & 0xffff;
    if (a.area === 'AI') return mem.AIW[a.byte / 2] | 0;
    if (a.area === 'AQ') return mem.AQW[a.byte / 2] | 0;
    const arr = areaArr(mem, a.area);
    if (!arr) return 0;
    return (arr[a.byte] << 24 >> 16) | arr[a.byte + 1];
  };
  NE.setWord = function (mem, a, v) {
    if (a.area === 'T') { const t = mem.__t[a.index]; if (t) t.cur = v | 0; return; }
    if (a.area === 'C') { const c = mem.__c[a.index]; if (c) c.cur = v | 0; return; }
    if (a.area === 'AC') { mem.AC[a.index] = v | 0; return; }
    /* AIW 是模拟量输入映像：外部信号（触摸屏 / 状态表）直接写这里，
       程序里不能把它当输出（编译会拦） */
    if (a.area === 'AI') { mem.AIW[a.byte / 2] = v | 0; return; }
    if (a.area === 'AQ') { mem.AQW[a.byte / 2] = v | 0; return; }
    const arr = areaArr(mem, a.area);
    if (!arr) return;
    arr[a.byte] = (v >> 8) & 0xff;
    arr[a.byte + 1] = v & 0xff;
  };
  NE.getDWord = function (mem, a) {
    if (a.area === 'AC') return mem.AC[a.index] | 0;
    if (a.area === 'T') { const t = mem.__t[a.index]; return t ? t.cur | 0 : 0; }
    if (a.area === 'C') { const c = mem.__c[a.index]; return c ? c.cur | 0 : 0; }
    const arr = areaArr(mem, a.area);
    if (!arr) return 0;
    return ((arr[a.byte] << 24) | (arr[a.byte + 1] << 16) | (arr[a.byte + 2] << 8) | arr[a.byte + 3]) | 0;
  };
  NE.setDWord = function (mem, a, v) {
    if (a.area === 'AC') { mem.AC[a.index] = v | 0; return; }
    if (a.area === 'T') { const t = mem.__t[a.index]; if (t) t.cur = v | 0; return; }
    if (a.area === 'C') { const c = mem.__c[a.index]; if (c) c.cur = v | 0; return; }
    const arr = areaArr(mem, a.area);
    if (!arr) return;
    arr[a.byte] = (v >>> 24) & 0xff;
    arr[a.byte + 1] = (v >>> 16) & 0xff;
    arr[a.byte + 2] = (v >>> 8) & 0xff;
    arr[a.byte + 3] = v & 0xff;
  };
  const f32 = new DataView(new ArrayBuffer(4));
  NE.getReal = function (mem, a) {
    const arr = areaArr(mem, a.area);
    if (!arr) return 0;
    f32.setUint8(0, arr[a.byte]); f32.setUint8(1, arr[a.byte + 1]);
    f32.setUint8(2, arr[a.byte + 2]); f32.setUint8(3, arr[a.byte + 3]);
    return f32.getFloat32(0, false);
  };
  NE.setReal = function (mem, a, v) {
    const arr = areaArr(mem, a.area);
    if (!arr) return;
    f32.setFloat32(0, v, false);
    arr[a.byte] = f32.getUint8(0); arr[a.byte + 1] = f32.getUint8(1);
    arr[a.byte + 2] = f32.getUint8(2); arr[a.byte + 3] = f32.getUint8(3);
  };

  /* 按类型统一读：type = BIT|B|W|D|R */
  NE.readAs = function (mem, a, type) {
    switch (type) {
      case 'BIT': return NE.getBit(mem, a);
      case 'B': case 'BYTE': return NE.getByte(mem, a);
      case 'W': case 'I': case 'INT': return NE.getWord(mem, a);
      case 'D': case 'DI': case 'DINT': return NE.getDWord(mem, a);
      case 'R': case 'REAL': return NE.getReal(mem, a);
    }
    return 0;
  };
  NE.writeAs = function (mem, a, type, v) {
    switch (type) {
      case 'BIT': NE.setBit(mem, a, v); break;
      case 'B': case 'BYTE': NE.setByte(mem, a, v); break;
      case 'W': case 'I': case 'INT': NE.setWord(mem, a, v); break;
      case 'D': case 'DI': case 'DINT': NE.setDWord(mem, a, v); break;
      case 'R': case 'REAL': NE.setReal(mem, a, v); break;
    }
  };

  /* ---------- PLC 实例 ---------- */
  NE.CPU_MODELS = {
    'SR20': { di: 12, do: 8,  relay: true,  ai: 0, ao: 0 },
    'SR30': { di: 18, do: 12, relay: true,  ai: 0, ao: 0 },
    'SR40': { di: 24, do: 16, relay: true,  ai: 0, ao: 0 },
    'SR60': { di: 36, do: 24, relay: true,  ai: 0, ao: 0 },
    'ST20': { di: 12, do: 8,  relay: false, ai: 0, ao: 0 },
    'ST40': { di: 24, do: 16, relay: false, ai: 0, ao: 0 }
  };

  NE.createPlc = function (opt) {
    opt = opt || {};
    const plc = {
      id: opt.id || NE.uid('plc'),
      name: opt.name || 'PLC-1',
      model: opt.model || 'SR20',
      ip: opt.ip || '192.168.2.10',
      mask: opt.mask || '255.255.255.0',
      station: opt.station == null ? 2 : opt.station,
      baud: opt.baud || 9600,
      parity: opt.parity || 'E',
      port: opt.port || 0,
      prog: opt.prog || { main: [NE.newRung()], subs: [] },
      symbols: opt.symbols || [],
      sys: Object.assign({
        scanMs: 2,
        modbusBase: 0,
        retainV0: 0, retainV1: 0,   /* V 区掉电保持范围，起止都为 0 表示不保持 */
        filterMs: 6.4,              /* 输入滤波，仿真器只记录不模拟延时 */
        pulse: false,               /* I0.0–I0.3 脉冲捕捉，同上 */
        stopOut: 'clear'            /* STOP 时输出：clear 清零 / hold 保持 */
      }, opt.sys || {}),
      mem: new Mem(),
      state: 'STOP',
      scanCount: 0,
      lastScanMs: 0,
      clockMs: 0,
      acc: 0,
      firstScan: true,
      compiled: null,
      err: null,
      callStack: [],
      watch: true,
      force: {}
    };
    plc.mem.__t = [];
    plc.mem.__c = [];
    for (let i = 0; i <= 255; i++) {
      plc.mem.__t.push({ cur: 0, bit: false, run: false, acc: 0 });
      plc.mem.__c.push({ cur: 0, bit: false, edge: false });
    }
    return plc;
  };

  /* 内存清零（下载 / 停止时用）
     I 区保留：输入映像来自外部接线（常闭按钮接着就是 1），下载不清它更接近真机 */
  NE.clearMem = function (plc, keepRetentive) {
    const m = plc.mem;
    const sys = plc.sys || {};
    const v0 = Math.max(0, Math.min(8191, sys.retainV0 | 0));
    const v1 = Math.max(0, Math.min(8191, sys.retainV1 | 0));
    let keep = null;
    if (v1 >= v0 && (v0 > 0 || v1 > 0)) keep = m.V.slice(v0, v1 + 1);
    ['Q', 'M', 'V', 'S', 'SM', 'L'].forEach(function (k) { m[k].fill(0); });
    if (keep) m.V.set(keep, v0);
    /* AIW 是输入映像，和 I 区一样保留（外部信号还在，下载不该把它抹掉）；
       AQW 是输出，跟着 Q 一起清零 */
    m.AQW.fill(0); m.AC.fill(0);
    for (let i = 0; i <= 255; i++) {
      m.__t[i].cur = 0; m.__t[i].bit = false; m.__t[i].acc = 0; m.__t[i].run = false;
      m.__c[i].cur = 0; m.__c[i].bit = false; m.__c[i].edge = false;
    }
    plc.scanCount = 0;
    plc.clockMs = 0;
    plc.firstScan = true;
  };

  /* ---------- SM 标志 ---------- */
  function setSM(plc, byte, bit, v) {
    const m = plc.mem.SM;
    if (byte >= m.length) return;
    if (v) m[byte] |= (1 << bit); else m[byte] &= ~(1 << bit);
  }
  NE.setSM = setSM;

  NE.updateSM = function (plc, dt) {
    setSM(plc, 0, 0, 1);                        // SM0.0 常 ON
    setSM(plc, 0, 1, plc.firstScan ? 1 : 0);    // SM0.1 首次扫描
    setSM(plc, 0, 2, plc.firstScan ? 1 : 0);    // SM0.2 保持数据丢失
    setSM(plc, 0, 3, plc.firstScan ? 1 : 0);    // SM0.3 上电
    setSM(plc, 0, 4, (Math.floor(plc.clockMs / 1000) % 60) < 30 ? 1 : 0);   // SM0.4 分时钟
    setSM(plc, 0, 5, (Math.floor(plc.clockMs / 1000) % 2) === 0 ? 1 : 0);   // SM0.5 秒时钟
    setSM(plc, 0, 6, (plc.scanCount % 2) === 0 ? 1 : 0);                    // SM0.6 扫描时钟
  };

  /* ---------- 扫描 ---------- */
  /* 由 90-app 的循环驱动；dt 为虚拟毫秒 */
  NE.stepRuntime = function (plcs, dt) {
    for (let i = 0; i < plcs.length; i++) {
      const plc = plcs[i];
      if (plc.state !== 'RUN') { plc.acc = 0; continue; }
      plc.acc += dt;
      const cyc = Math.max(1, plc.sys.scanMs | 0);
      let guard = 0;
      while (plc.acc >= cyc && guard++ < 80) {
        NE.scanOnce(plc, cyc);
        plc.acc -= cyc;
      }
      if (guard >= 80) plc.acc = 0;
    }
  };

  NE.scanOnce = function (plc, dt) {
    const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    plc.clockMs += dt;

    /* 1. 输入映像：外部已在 I 区写入，此处只处理强制表 */
    applyForce(plc);

    /* 2. SM 必须在程序执行之前刷新 —— 否则 SM0.0 在第一个扫描里是 0，
         所有以 SM0.0 为使能的指令都会漏掉一拍 */
    NE.updateSM(plc, dt);

    /* 3. 执行程序 */
    plc.callStack.length = 0;
    if (plc.compiled) NE.runProgram(plc);

    /* 4. 通讯后台 */
    if (NE.Net && NE.Net.poll) NE.Net.poll(plc, dt);

    plc.firstScan = false;

    plc.scanCount++;
    plc.lastScanMs = plc.lastScanMs * 0.8 + ((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0) * 0.2;
  };

  function applyForce(plc) {
    const f = plc.force;
    for (const k in f) {
      const a = NE.parseAddr(k);
      if (!a) continue;
      NE.writeAs(plc.mem, a, a.size === 'BIT' ? 'BIT' : 'W', f[k]);
    }
  }

  /* 程序执行入口在 30-lad-model.js（NE.runProgram） */

  /* ---------- 运行时数值格式化 ---------- */
  NE.fmtVal = function (v, type) {
    if (type === 'R') {
      if (!isFinite(v)) return 'NaN';
      return (Math.abs(v) < 1e-4 && v !== 0) ? v.toExponential(2) : String(Math.round(v * 1e5) / 1e5);
    }
    if (type === 'BIT') return v ? '1' : '0';
    return String(v);
  };

  /* ---------- 符号表 ---------- */
  NE.symOf = function (plc, addrText) {
    const t = String(addrText || '').toUpperCase();
    for (let i = 0; i < plc.symbols.length; i++) {
      if (String(plc.symbols[i].addr).toUpperCase() === t) return plc.symbols[i];
    }
    return null;
  };

  NE.labelOf = function (plc, addrText) {
    const s = NE.symOf(plc, addrText);
    return s && s.name ? s.name : addrText;
  };

})(window.NE = window.NE || {});
