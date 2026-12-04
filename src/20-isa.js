/* ============================================================
   20-isa.js  指令集与元件定义
   ============================================================ */
(function (NE) {
  'use strict';

  const I16 = function (v) { return (v << 16) >> 16; };
  const U16 = function (v) { return v & 0xffff; };
  /* "T37" → 37，"C0" → 0。直接 +el.timer 会得到 NaN，所有定时器都会失效 */
  const tIdx = function (s) {
    const n = Number(String(s == null ? '' : s).replace(/[^0-9]/g, ''));
    return isFinite(n) ? n : 0;
  };
  NE.tIdx = tIdx;

  /* ---------- 操作数读写 ---------- */
  NE.readOperand = function (plc, s, kind) {
    if (s == null || s === '') return 0;
    const str = String(s).trim();
    if (!str) return 0;
    if (/^16#[0-9A-Fa-f]+$/.test(str)) return parseInt(str.slice(3), 16) | 0;
    if (/^2#[01]+$/.test(str)) return parseInt(str.slice(2), 2) | 0;
    if (/^-?\d+$/.test(str)) return parseInt(str, 10) | 0;
    if (/^-?(\d+\.\d*|\.\d+)$/.test(str)) return parseFloat(str);
    const a = NE.parseAddr(str);
    if (!a) return 0;
    return NE.readAs(plc.mem, a, kind || 'W');
  };

  NE.writeOperand = function (plc, s, kind, v) {
    const a = NE.parseAddr(s);
    if (!a) return false;
    NE.writeAs(plc.mem, a, kind, v);
    return true;
  };

  NE.isConst = function (s) {
    const str = String(s == null ? '' : s).trim();
    return /^(16#[0-9A-Fa-f]+|2#[01]+|-?\d+|-?(\d+\.\d*|\.\d+))$/.test(str);
  };

  /* ---------- 比较 ---------- */
  NE.cmpOp = function (a, b, op) {
    switch (op) {
      case '==': return a === b;
      case '<>': return a !== b;
      case '>': return a > b;
      case '<': return a < b;
      case '>=': return a >= b;
      case '<=': return a <= b;
    }
    return false;
  };

  /* ---------- 触点 ---------- */
  /* 返回 0/1（是否导通） */
  NE.contactOn = function (plc, el) {
    const a = NE.parseAddr(el.addr);
    if (!a) return 0;
    const bit = NE.getBit(plc.mem, a) ? 1 : 0;
    switch (el.t) {
      case 'NO': return bit;
      case 'NC': return bit ? 0 : 1;
      case 'P': {
        const key = 'p:' + el.id;
        const prev = plc._edge[key] ? 1 : 0;
        plc._edge[key] = bit;
        return (bit && !prev) ? 1 : 0;
      }
      case 'N': {
        const key = 'n:' + el.id;
        const prev = plc._edge[key] ? 1 : 0;
        plc._edge[key] = bit;
        return (!bit && prev) ? 1 : 0;
      }
    }
    return 0;
  };

  /* ---------- 功能框 ---------- */
  const BOX = {};

  /* --- 定时器 --- */
  BOX.TON = function (plc, el, inFlow) {
    const t = plc.mem.__t[tIdx(el.timer)];
    if (!t) return false;
    const preset = Math.max(0, NE.readOperand(plc, el.preset, 'W'));
    const base = NE.timerBase(tIdx(el.timer)) || 100;
    const dt = plc.sys.scanMs;
    if (!inFlow) {
      t.cur = 0; t.acc = 0; t.bit = false;
      return false;
    }
    if (t.cur < preset) {
      t.acc += dt;
      while (t.acc >= base && t.cur < preset) { t.acc -= base; t.cur++; }
    }
    if (t.cur >= preset) { t.cur = preset; t.bit = true; }
    return t.bit;
  };

  BOX.TOF = function (plc, el, inFlow) {
    const t = plc.mem.__t[tIdx(el.timer)];
    if (!t) return false;
    const preset = Math.max(0, NE.readOperand(plc, el.preset, 'W'));
    const base = NE.timerBase(tIdx(el.timer)) || 100;
    const dt = plc.sys.scanMs;
    if (inFlow) {
      t.bit = true; t.cur = 0; t.acc = 0;
      return true;
    }
    if (t.bit) {
      t.acc += dt;
      while (t.acc >= base && t.cur < preset) { t.acc -= base; t.cur++; }
      if (t.cur >= preset) { t.cur = preset; t.bit = false; }
    }
    return t.bit;
  };

  BOX.TONR = function (plc, el, inFlow) {
    const t = plc.mem.__t[tIdx(el.timer)];
    if (!t) return false;
    const preset = Math.max(0, NE.readOperand(plc, el.preset, 'W'));
    const base = NE.timerBase(tIdx(el.timer)) || 100;
    const dt = plc.sys.scanMs;
    if (inFlow && t.cur < preset) {
      t.acc += dt;
      while (t.acc >= base && t.cur < preset) { t.acc -= base; t.cur++; }
    }
    if (t.cur >= preset) { t.cur = preset; t.bit = true; }
    return t.bit;
  };

  /* --- 逻辑取反 --- */
  /* S7-200 SMART 的 NOT：对能流取反，本身不带操作数 */
  BOX.NOT = function (plc, el, inFlow) { return !inFlow; };

  /* --- 计数器 --- */
  BOX.CTU = function (plc, el, inFlow) {
    const c = plc.mem.__c[tIdx(el.ctr)];
    if (!c) return false;
    const preset = NE.readOperand(plc, el.preset, 'W');
    const up = !!inFlow;
    if (up && !c.edge) {
      if (c.cur < 32767) c.cur++;
    }
    c.edge = up;
    c.bit = c.cur >= preset;
    return c.bit;
  };

  BOX.CTD = function (plc, el, inFlow) {
    const c = plc.mem.__c[tIdx(el.ctr)];
    if (!c) return false;
    const preset = NE.readOperand(plc, el.preset, 'W');
    const on = !!inFlow;
    if (on && !c.edge) {
      if (c.cur > -32768) c.cur--;
    }
    c.edge = on;
    c.bit = c.cur <= 0;
    return c.bit;
  };

  /* --- 传送 --- */
  function movBox(kind) {
    return function (plc, el, inFlow) {
      if (!inFlow) return false;
      const v = NE.readOperand(plc, el.in, kind);
      NE.writeOperand(plc, el.out, kind, v);
      return true;
    };
  }
  BOX.MOVB = movBox('B');
  BOX.MOVW = movBox('W');
  BOX.MOVD = movBox('D');
  BOX.MOVR = movBox('R');

  BOX.BLKMOV = function (plc, el, inFlow) {
    if (!inFlow) return false;
    const kind = el.kind || 'B';
    const step = kind === 'B' ? 1 : kind === 'W' ? 2 : 4;
    const n = Math.max(0, NE.readOperand(plc, el.n, 'W'));
    const src = NE.parseAddr(el.in), dst = NE.parseAddr(el.out);
    if (!src || !dst) return false;
    for (let i = 0; i < n; i++) {
      const sa = { area: src.area, size: src.size, byte: src.byte + i * step };
      const da = { area: dst.area, size: dst.size, byte: dst.byte + i * step };
      NE.writeAs(plc.mem, da, kind, NE.readAs(plc.mem, sa, kind));
    }
    return true;
  };

  BOX.SWAP = function (plc, el, inFlow) {
    if (!inFlow) return false;
    const a = NE.parseAddr(el.in);
    if (!a) return false;
    const v = NE.getWord(plc.mem, a);
    NE.setWord(plc.mem, a, ((v & 0xff) << 8) | ((v >> 8) & 0xff));
    return true;
  };

  /* --- 比较 ---
     比较触点只读不写，当作条件求值；老工程里 kind 可能存 'W'，与 'I' 等价。 */
  BOX.CMP = function (plc, el, inFlow) {
    if (!inFlow) return false;
    const kind = el.kind === 'W' ? 'I' : (el.kind || 'I');
    const a = NE.readOperand(plc, el.a, kind);
    const b = NE.readOperand(plc, el.b, kind);
    return NE.cmpOp(a, b, el.op);
  };

  /* --- 算术 --- */
  function mathInt(op) {
    return function (plc, el, inFlow) {
      if (!inFlow) return false;
      const a = NE.readOperand(plc, el.a, 'W');
      const b = NE.readOperand(plc, el.b, 'W');
      let r = 0, ovf = false;
      switch (op) {
        case 'ADD': r = a + b; if (r > 32767 || r < -32768) { ovf = true; r = I16(r); } break;
        case 'SUB': r = a - b; if (r > 32767 || r < -32768) { ovf = true; r = I16(r); } break;
        case 'MUL': r = a * b; if (r > 32767 || r < -32768) { ovf = true; r = I16(r); } break;
        case 'DIV':
          if (b === 0) { NE.setSM(plc, 1, 3, 1); NE.setSM(plc, 1, 1, 1); return false; }
          r = Math.trunc(a / b);
          break;
      }
      NE.setSM(plc, 1, 1, ovf ? 1 : 0);
      NE.setSM(plc, 1, 0, r === 0 ? 1 : 0);
      NE.setSM(plc, 1, 2, r < 0 ? 1 : 0);
      NE.writeOperand(plc, el.out, 'W', I16(r));
      return !ovf;
    };
  }
  BOX.ADD_I = mathInt('ADD');
  BOX.SUB_I = mathInt('SUB');
  BOX.MUL_I = mathInt('MUL');
  BOX.DIV_I = mathInt('DIV');

  function mathDInt(op) {
    return function (plc, el, inFlow) {
      if (!inFlow) return false;
      const a = NE.readOperand(plc, el.a, 'D');
      const b = NE.readOperand(plc, el.b, 'D');
      let r = 0;
      switch (op) {
        case 'ADD': r = (a + b) | 0; break;
        case 'SUB': r = (a - b) | 0; break;
        case 'MUL': r = Math.imul(a, b); break;
        case 'DIV':
          if (b === 0) { NE.setSM(plc, 1, 3, 1); NE.setSM(plc, 1, 1, 1); return false; }
          r = Math.trunc(a / b) | 0;
          break;
      }
      NE.setSM(plc, 1, 0, r === 0 ? 1 : 0);
      NE.setSM(plc, 1, 2, r < 0 ? 1 : 0);
      NE.writeOperand(plc, el.out, 'D', r);
      return true;
    };
  }
  BOX.ADD_DI = mathDInt('ADD');
  BOX.SUB_DI = mathDInt('SUB');
  BOX.MUL_DI = mathDInt('MUL');
  BOX.DIV_DI = mathDInt('DIV');

  function mathReal(op) {
    return function (plc, el, inFlow) {
      if (!inFlow) return false;
      const a = NE.readOperand(plc, el.a, 'R');
      const b = NE.readOperand(plc, el.b, 'R');
      let r = 0;
      switch (op) {
        case 'ADD': r = a + b; break;
        case 'SUB': r = a - b; break;
        case 'MUL': r = a * b; break;
        case 'DIV':
          if (b === 0) { NE.setSM(plc, 1, 3, 1); NE.setSM(plc, 1, 1, 1); return false; }
          r = a / b;
          break;
      }
      if (!isFinite(r)) { NE.setSM(plc, 1, 1, 1); return false; }
      NE.setSM(plc, 1, 1, 0);
      NE.setSM(plc, 1, 0, r === 0 ? 1 : 0);
      NE.setSM(plc, 1, 2, r < 0 ? 1 : 0);
      NE.writeOperand(plc, el.out, 'R', r);
      return true;
    };
  }
  BOX.ADD_R = mathReal('ADD');
  BOX.SUB_R = mathReal('SUB');
  BOX.MUL_R = mathReal('MUL');
  BOX.DIV_R = mathReal('DIV');

  BOX.SQRT = function (plc, el, inFlow) {
    if (!inFlow) return false;
    const v = NE.readOperand(plc, el.a, 'R');
    if (v < 0) { NE.setSM(plc, 1, 1, 1); return false; }
    NE.writeOperand(plc, el.out, 'R', Math.sqrt(v));
    return true;
  };

  BOX.INC_W = function (plc, el, inFlow) {
    if (!inFlow) return false;
    const a = NE.parseAddr(el.out);
    if (!a) return false;
    const v = NE.getWord(plc.mem, a);
    const r = v + 1;
    NE.setSM(plc, 1, 1, (r > 32767) ? 1 : 0);
    NE.setWord(plc.mem, a, I16(r));
    return true;
  };
  BOX.DEC_W = function (plc, el, inFlow) {
    if (!inFlow) return false;
    const a = NE.parseAddr(el.out);
    if (!a) return false;
    const v = NE.getWord(plc.mem, a);
    const r = v - 1;
    NE.setSM(plc, 1, 1, (r < -32768) ? 1 : 0);
    NE.setWord(plc.mem, a, I16(r));
    return true;
  };

  /* --- 逻辑运算（按位） --- */
  function logic(kind, op) {
    return function (plc, el, inFlow) {
      if (!inFlow) return false;
      const a = NE.readOperand(plc, el.a, kind);
      const b = NE.readOperand(plc, el.b, kind);
      let r;
      if (op === 'AND') r = a & b;
      else if (op === 'OR') r = a | b;
      else r = a ^ b;
      NE.writeOperand(plc, el.out, kind, r);
      return true;
    };
  }
  BOX.AND_B = logic('B', 'AND');
  BOX.OR_B = logic('B', 'OR');
  BOX.XOR_B = logic('B', 'XOR');
  BOX.AND_W = logic('W', 'AND');
  BOX.OR_W = logic('W', 'OR');
  BOX.XOR_W = logic('W', 'XOR');
  BOX.AND_D = logic('D', 'AND');
  BOX.OR_D = logic('D', 'OR');
  BOX.XOR_D = logic('D', 'XOR');

  BOX.INV_B = function (plc, el, inFlow) {
    if (!inFlow) return false;
    const v = NE.readOperand(plc, el.a, 'B');
    NE.writeOperand(plc, el.out, 'B', (~v) & 0xff);
    return true;
  };

  /* --- 移位 --- */
  function shift(kind, bits, op) {
    return function (plc, el, inFlow) {
      if (!inFlow) return false;
      const v = NE.readOperand(plc, el.a, kind);
      const n = Math.max(0, NE.readOperand(plc, el.n, 'W')) % bits;
      let r = v;
      if (op === 'SHL') r = v << n;
      else if (op === 'SHR') r = (kind === 'B') ? (v & 0xff) >>> n : (v >>> n);
      else if (op === 'ROL') {
        const mask = bits === 8 ? 0xff : bits === 16 ? 0xffff : 0xffffffff;
        const u = v & mask;
        r = ((u << n) | (u >>> (bits - n))) & mask;
      } else {
        const mask = bits === 8 ? 0xff : bits === 16 ? 0xffff : 0xffffffff;
        const u = v & mask;
        r = ((u >>> n) | (u << (bits - n))) & mask;
      }
      if (kind === 'B') r = r & 0xff;
      else if (kind === 'W') r = I16(r);
      else r = r | 0;
      NE.writeOperand(plc, el.out, kind, r);
      return true;
    };
  }
  BOX.SHL_B = shift('B', 8, 'SHL');
  BOX.SHR_B = shift('B', 8, 'SHR');
  BOX.ROL_B = shift('B', 8, 'ROL');
  BOX.ROR_B = shift('B', 8, 'ROR');
  BOX.SHL_W = shift('W', 16, 'SHL');
  BOX.SHR_W = shift('W', 16, 'SHR');
  BOX.ROL_W = shift('W', 16, 'ROL');
  BOX.ROR_W = shift('W', 16, 'ROR');
  BOX.SHL_D = shift('D', 32, 'SHL');
  BOX.SHR_D = shift('D', 32, 'SHR');

  /* --- 转换 --- */
  BOX.BTI = function (plc, el, inFlow) {
    if (!inFlow) return false;
    const v = NE.readOperand(plc, el.a, 'B');
    NE.writeOperand(plc, el.out, 'W', v & 0xff);
    return true;
  };
  BOX.ITB = function (plc, el, inFlow) {
    if (!inFlow) return false;
    const v = NE.readOperand(plc, el.a, 'W');
    NE.writeOperand(plc, el.out, 'B', v & 0xff);
    return true;
  };
  BOX.ITD = function (plc, el, inFlow) {
    if (!inFlow) return false;
    const v = NE.readOperand(plc, el.a, 'W');
    NE.writeOperand(plc, el.out, 'D', v | 0);
    return true;
  };
  BOX.DTI = function (plc, el, inFlow) {
    if (!inFlow) return false;
    const v = NE.readOperand(plc, el.a, 'D');
    if (v > 32767 || v < -32768) NE.setSM(plc, 1, 1, 1);
    NE.writeOperand(plc, el.out, 'W', I16(v));
    return true;
  };
  BOX.ROUND = function (plc, el, inFlow) {
    if (!inFlow) return false;
    const v = NE.readOperand(plc, el.a, 'R');
    NE.writeOperand(plc, el.out, 'D', Math.round(v) | 0);
    return true;
  };
  BOX.TRUNC = function (plc, el, inFlow) {
    if (!inFlow) return false;
    const v = NE.readOperand(plc, el.a, 'R');
    NE.writeOperand(plc, el.out, 'D', Math.trunc(v) | 0);
    return true;
  };
  BOX.DTR = function (plc, el, inFlow) {
    if (!inFlow) return false;
    const v = NE.readOperand(plc, el.a, 'D');
    NE.writeOperand(plc, el.out, 'R', v);
    return true;
  };

  /* --- 程序控制 --- */
  BOX.CALL = function (plc, el, inFlow) {
    if (!inFlow) return false;
    const sub = plc.compiled && plc.compiled.subMap[el.sub];
    if (!sub) return false;
    if (plc.callStack.length > 8) return false;
    plc.callStack.push(el.sub);
    NE.execNets(plc, sub);
    plc.callStack.pop();
    plc._ret = false;   /* 子程序返回标志只作用于子程序本身 */
    return true;
  };

  BOX.RET = function (plc) {
    plc._ret = true;
    return true;
  };

  BOX.END = function (plc) {
    plc._end = true;
    return false;
  };

  BOX.JMP = function (plc, el, inFlow) {
    if (!inFlow) return false;
    plc._jump = el.lbl;
    return true;
  };

  BOX.LBL = function () { return true; };

  /* --- 通讯（实现在 50-net.js） --- */
  BOX.GET = function (plc, el, inFlow) {
    if (!inFlow) return false;
    return NE.Net ? NE.Net.get(plc, el) : false;
  };
  BOX.PUT = function (plc, el, inFlow) {
    if (!inFlow) return false;
    return NE.Net ? NE.Net.put(plc, el) : false;
  };
  BOX.MBUS_MSG = function (plc, el, inFlow) {
    if (!inFlow) return false;
    return NE.Net ? NE.Net.mbusMsg(plc, el) : false;
  };
  BOX.MBUS_INIT = function (plc, el, inFlow) {
    if (!inFlow) return false;
    return NE.Net ? NE.Net.mbusInit(plc, el) : false;
  };
  BOX.MBUS_SLAVE = function (plc, el, inFlow) {
    if (!inFlow) return false;
    return NE.Net ? NE.Net.mbusSlave(plc, el) : false;
  };

  NE.BOX = BOX;

  /* ============================================================
     元件定义（编辑器与编译共用）
     kind: contact | coil | box
     ============================================================ */
  NE.ELDEF = {
    NO:   { label: '常开触点',   sym: 'NO',   kind: 'contact', cat: 'bit', a: 'BIT' },
    NC:   { label: '常闭触点',   sym: 'NC',   kind: 'contact', cat: 'bit', a: 'BIT' },
    P:    { label: '正跳变触点', sym: 'P',    kind: 'contact', cat: 'bit', a: 'BIT' },
    N:    { label: '负跳变触点', sym: 'N',    kind: 'contact', cat: 'bit', a: 'BIT' },
    /* 比较是"比较触点"：占 1 格，画成两竖中间一个运算符，操作数一上一下，
       和 Micro/WIN SMART 的比较触点一致。可以串在能流里，也能并联分支。 */
    CMP:  { label: '比较触点',   sym: 'CMP',  kind: 'contact', cat: 'cmp' },
    NOT:  { label: '取反',       sym: 'NOT',  kind: 'box', w: 1, cat: 'bit', box: true },
    COIL: { label: '线圈',       sym: 'COIL', kind: 'coil',    cat: 'bit', a: 'BIT' },
    SET:  { label: '置位线圈',   sym: 'S',    kind: 'coil',    cat: 'bit', a: 'BIT', n: true },
    RST:  { label: '复位线圈',   sym: 'R',    kind: 'coil',    cat: 'bit', a: 'BIT', n: true },

    TON:  { label: 'TON 接通延时', sym: 'TON',  kind: 'box', w: 3, cat: 'tim', box: true },
    TOF:  { label: 'TOF 断开延时', sym: 'TOF',  kind: 'box', w: 3, cat: 'tim', box: true },
    TONR: { label: 'TONR 保持型',  sym: 'TONR', kind: 'box', w: 3, cat: 'tim', box: true },
    CTU:  { label: 'CTU 加计数',   sym: 'CTU',  kind: 'box', w: 3, cat: 'cnt', box: true },
    CTD:  { label: 'CTD 减计数',   sym: 'CTD',  kind: 'box', w: 3, cat: 'cnt', box: true },

    MOVB: { label: '传送字节',   sym: 'MOV_B',  kind: 'box', w: 3, cat: 'mov', box: true },
    MOVW: { label: '传送字',     sym: 'MOV_W',  kind: 'box', w: 3, cat: 'mov', box: true },
    MOVD: { label: '传送双字',   sym: 'MOV_DW', kind: 'box', w: 3, cat: 'mov', box: true },
    MOVR: { label: '传送实数',   sym: 'MOV_R',  kind: 'box', w: 3, cat: 'mov', box: true },
    BLKMOV:{label: '块传送',     sym: 'BLKMOV', kind: 'box', w: 3, cat: 'mov', box: true },
    SWAP: { label: '字节交换',   sym: 'SWAP',   kind: 'box', w: 3, cat: 'mov', box: true },

    CMP:  { label: '比较触点',   sym: 'CMP',    kind: 'contact', cat: 'cmp' },

    ADD_I:{ label: '整数加', sym: 'ADD_I', kind: 'box', w: 3, cat: 'math', box: true },
    SUB_I:{ label: '整数减', sym: 'SUB_I', kind: 'box', w: 3, cat: 'math', box: true },
    MUL_I:{ label: '整数乘', sym: 'MUL_I', kind: 'box', w: 3, cat: 'math', box: true },
    DIV_I:{ label: '整数除', sym: 'DIV_I', kind: 'box', w: 3, cat: 'math', box: true },
    ADD_DI:{label: '双整数加', sym: 'ADD_DI', kind: 'box', w: 3, cat: 'math', box: true },
    SUB_DI:{label: '双整数减', sym: 'SUB_DI', kind: 'box', w: 3, cat: 'math', box: true },
    MUL_DI:{label: '双整数乘', sym: 'MUL_DI', kind: 'box', w: 3, cat: 'math', box: true },
    DIV_DI:{label: '双整数除', sym: 'DIV_DI', kind: 'box', w: 3, cat: 'math', box: true },
    ADD_R:{ label: '实数加', sym: 'ADD_R', kind: 'box', w: 3, cat: 'math', box: true },
    SUB_R:{ label: '实数减', sym: 'SUB_R', kind: 'box', w: 3, cat: 'math', box: true },
    MUL_R:{ label: '实数乘', sym: 'MUL_R', kind: 'box', w: 3, cat: 'math', box: true },
    DIV_R:{ label: '实数除', sym: 'DIV_R', kind: 'box', w: 3, cat: 'math', box: true },
    SQRT: { label: '平方根', sym: 'SQRT',  kind: 'box', w: 3, cat: 'math', box: true },
    INC_W:{ label: '自增',   sym: 'INC_W', kind: 'box', w: 3, cat: 'math', box: true },
    DEC_W:{ label: '自减',   sym: 'DEC_W', kind: 'box', w: 3, cat: 'math', box: true },

    AND_B:{ label: '字节与', sym: 'AND_B', kind: 'box', w: 3, cat: 'logic', box: true },
    OR_B: { label: '字节或', sym: 'OR_B',  kind: 'box', w: 3, cat: 'logic', box: true },
    XOR_B:{ label: '字节异或', sym: 'XOR_B', kind: 'box', w: 3, cat: 'logic', box: true },
    INV_B:{ label: '字节取反', sym: 'INV_B', kind: 'box', w: 3, cat: 'logic', box: true },
    AND_W:{ label: '字与', sym: 'AND_W', kind: 'box', w: 3, cat: 'logic', box: true },
    OR_W: { label: '字或', sym: 'OR_W',  kind: 'box', w: 3, cat: 'logic', box: true },
    XOR_W:{ label: '字异或', sym: 'XOR_W', kind: 'box', w: 3, cat: 'logic', box: true },
    AND_D:{ label: '双字与', sym: 'AND_D', kind: 'box', w: 3, cat: 'logic', box: true },
    OR_D: { label: '双字或', sym: 'OR_D',  kind: 'box', w: 3, cat: 'logic', box: true },
    XOR_D:{ label: '双字异或', sym: 'XOR_D', kind: 'box', w: 3, cat: 'logic', box: true },

    SHL_B:{ label: '字节左移', sym: 'SHL_B', kind: 'box', w: 3, cat: 'shift', box: true },
    SHR_B:{ label: '字节右移', sym: 'SHR_B', kind: 'box', w: 3, cat: 'shift', box: true },
    ROL_B:{ label: '字节循环左移', sym: 'ROL_B', kind: 'box', w: 3, cat: 'shift', box: true },
    ROR_B:{ label: '字节循环右移', sym: 'ROR_B', kind: 'box', w: 3, cat: 'shift', box: true },
    SHL_W:{ label: '字左移', sym: 'SHL_W', kind: 'box', w: 3, cat: 'shift', box: true },
    SHR_W:{ label: '字右移', sym: 'SHR_W', kind: 'box', w: 3, cat: 'shift', box: true },
    ROL_W:{ label: '字循环左移', sym: 'ROL_W', kind: 'box', w: 3, cat: 'shift', box: true },
    ROR_W:{ label: '字循环右移', sym: 'ROR_W', kind: 'box', w: 3, cat: 'shift', box: true },
    SHL_D:{ label: '双字左移', sym: 'SHL_D', kind: 'box', w: 3, cat: 'shift', box: true },
    SHR_D:{ label: '双字右移', sym: 'SHR_D', kind: 'box', w: 3, cat: 'shift', box: true },

    BTI:  { label: '字节转整数', sym: 'BTI',   kind: 'box', w: 3, cat: 'conv', box: true },
    ITB:  { label: '整数转字节', sym: 'ITB',   kind: 'box', w: 3, cat: 'conv', box: true },
    ITD:  { label: '整数转双字', sym: 'ITD',   kind: 'box', w: 3, cat: 'conv', box: true },
    DTI:  { label: '双字转整数', sym: 'DTI',   kind: 'box', w: 3, cat: 'conv', box: true },
    ROUND:{ label: '四舍五入',   sym: 'ROUND', kind: 'box', w: 3, cat: 'conv', box: true },
    TRUNC:{ label: '取整',       sym: 'TRUNC', kind: 'box', w: 3, cat: 'conv', box: true },
    DTR:  { label: '双字转实数', sym: 'DTR',   kind: 'box', w: 3, cat: 'conv', box: true },

    CALL: { label: '调用子程序', sym: 'CALL', kind: 'box', w: 3, cat: 'prog', box: true },
    RET:  { label: '子程序返回', sym: 'RET',  kind: 'box', w: 3, cat: 'prog', box: true },
    END:  { label: '结束',       sym: 'END',  kind: 'box', w: 3, cat: 'prog', box: true },
    JMP:  { label: '跳转',       sym: 'JMP',  kind: 'box', w: 3, cat: 'prog', box: true },
    LBL:  { label: '标号',       sym: 'LBL',  kind: 'box', w: 3, cat: 'prog', box: true },

    GET:  { label: 'GET 网络读', sym: 'GET', kind: 'box', w: 3, cat: 'comm', box: true },
    PUT:  { label: 'PUT 网络写', sym: 'PUT', kind: 'box', w: 3, cat: 'comm', box: true },
    MBUS_MSG: { label: 'Modbus 主站消息', sym: 'MBUS_MSG', kind: 'box', w: 3, cat: 'comm', box: true },
    MBUS_INIT:{ label: 'Modbus 主站初始化', sym: 'MBUS_INIT', kind: 'box', w: 3, cat: 'comm', box: true },
    MBUS_SLAVE:{label: 'Modbus 从站', sym: 'MBUS_SLAVE', kind: 'box', w: 3, cat: 'comm', box: true }
  };

  /* 元件默认参数 */
  NE.defaultEl = function (t) {
    const d = NE.ELDEF[t];
    if (!d) return null;
    const el = { id: NE.uid('e'), t: t };
    /* 比较触点虽然按触点求值，但参数是运算符 + 两个操作数，不是位地址 */
    if (d.kind === 'contact' && t !== 'CMP') {
      el.addr = 'I0.0';
      if (d.n) el.n = 1;
    } else if (d.kind === 'coil') {
      el.addr = 'Q0.0';
      if (d.n) el.n = 1;
    } else {
      switch (t) {
        case 'TON': case 'TOF': case 'TONR':
          el.timer = t === 'TONR' ? 'T0' : 'T37'; el.preset = '100'; break;
        case 'CTU': case 'CTD':
          el.ctr = 'C0'; el.preset = '10'; break;
        case 'MOVB': el.in = 'VB0'; el.out = 'VB1'; break;
        case 'MOVW': el.in = 'VW0'; el.out = 'VW2'; break;
        case 'MOVD': el.in = 'VD0'; el.out = 'VD4'; break;
        case 'MOVR': el.in = 'VD0'; el.out = 'VD4'; break;
        case 'BLKMOV': el.in = 'VB0'; el.out = 'VB100'; el.n = '10'; el.kind = 'B'; break;
        case 'SWAP': el.in = 'VW0'; break;
        case 'CMP': el.op = '>'; el.kind = 'I'; el.a = 'VW0'; el.b = '100'; break;
        case 'ADD_I': case 'SUB_I': case 'MUL_I': case 'DIV_I':
          el.a = 'VW0'; el.b = '10'; el.out = 'VW2'; break;
        case 'ADD_DI': case 'SUB_DI': case 'MUL_DI': case 'DIV_DI':
          el.a = 'VD0'; el.b = '10'; el.out = 'VD4'; break;
        case 'ADD_R': case 'SUB_R': case 'MUL_R': case 'DIV_R':
          el.a = 'VD0'; el.b = '1.0'; el.out = 'VD4'; break;
        case 'SQRT': el.a = 'VD0'; el.out = 'VD4'; break;
        case 'INC_W': case 'DEC_W': el.out = 'VW0'; break;
        case 'AND_B': case 'OR_B': case 'XOR_B':
          el.a = 'VB0'; el.b = 'VB1'; el.out = 'VB2'; break;
        case 'AND_W': case 'OR_W': case 'XOR_W':
          el.a = 'VW0'; el.b = 'VW2'; el.out = 'VW4'; break;
        case 'AND_D': case 'OR_D': case 'XOR_D':
          el.a = 'VD0'; el.b = 'VD4'; el.out = 'VD8'; break;
        case 'INV_B': el.a = 'VB0'; el.out = 'VB1'; break;
        case 'SHL_B': case 'SHR_B': case 'ROL_B': case 'ROR_B':
          el.a = 'VB0'; el.n = '1'; el.out = 'VB1'; break;
        case 'SHL_W': case 'SHR_W': case 'ROL_W': case 'ROR_W':
          el.a = 'VW0'; el.n = '1'; el.out = 'VW2'; break;
        case 'SHL_D': case 'SHR_D': el.a = 'VD0'; el.n = '1'; el.out = 'VD4'; break;
        case 'BTI': el.a = 'VB0'; el.out = 'VW2'; break;
        case 'ITB': el.a = 'VW0'; el.out = 'VB2'; break;
        case 'ITD': el.a = 'VW0'; el.out = 'VD4'; break;
        case 'DTI': el.a = 'VD0'; el.out = 'VW4'; break;
        case 'ROUND': case 'TRUNC': el.a = 'VD0'; el.out = 'VD4'; break;
        case 'DTR': el.a = 'VD0'; el.out = 'VD4'; break;
        case 'CALL': el.sub = 'SBR0'; break;
        case 'JMP': el.lbl = 'LBL0'; break;
        case 'LBL': el.lbl = 'LBL0'; break;
        case 'GET': el.remote = ''; el.local = 'VB0'; el.remoteAddr = 'VB100'; el.len = '10'; break;
        case 'PUT': el.remote = ''; el.local = 'VB0'; el.remoteAddr = 'VB100'; el.len = '10'; break;
        case 'MBUS_MSG': el.slave = '1'; el.rw = '0'; el.addr = '40001'; el.count = '2'; el.data = 'VW100'; break;
        case 'MBUS_INIT': el.mode = '1'; el.baud = '9600'; el.parity = '0'; el.slave = '1'; break;
        case 'MBUS_SLAVE': el.maxHold = '1000'; break;
      }
    }
    return el;
  };

  /* 元件的一行摘要（指令树、列表、STL 视图用） */
  NE.elSummary = function (el) {
    if (!el) return '';
    switch (el.t) {
      case 'NO': return el.addr || '';
      case 'NC': return '/' + (el.addr || '');
      case 'P': return 'P ' + (el.addr || '');
      case 'N': return 'N ' + (el.addr || '');
      case 'COIL': return '(' + (el.addr || '') + ')';
      case 'SET': return 'S ' + (el.addr || '') + (el.n > 1 ? ',' + el.n : '');
      case 'RST': return 'R ' + (el.addr || '') + (el.n > 1 ? ',' + el.n : '');
      case 'TON': case 'TOF': case 'TONR':
        return el.t + ' ' + el.timer + ', ' + el.preset;
      case 'CTU': case 'CTD':
        return el.t + ' ' + el.ctr + ', ' + el.preset;
      case 'CMP': return el.op + (el.kind === 'W' ? 'I' : (el.kind || 'I')) + ' ' + el.a + ', ' + el.b;
      case 'MOVB': case 'MOVW': case 'MOVD': case 'MOVR':
        return (el.in || '') + ' → ' + (el.out || '');
      default:
        return NE.ELDEF[el.t] ? NE.ELDEF[el.t].sym : el.t;
    }
  };

})(window.NE = window.NE || {});
