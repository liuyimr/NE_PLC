/* ============================================================
   95-selftest.js  内置自检（不依赖 DOM，可被 Node 直接调用）
   ============================================================ */
(function (NE) {
  'use strict';

  function starterRung() {
    const r = NE.newRung('电机启保停');
    NE.setCell(r, 0, 0, { id: 't1', t: 'NO', addr: 'I0.0' });
    NE.setCell(r, 0, 1, { id: 't2', t: 'NO', addr: 'I0.1' });
    NE.setCell(r, 0, 2, { id: 't3', t: 'COIL', addr: 'Q0.0' });
    NE.setCell(r, 1, 0, { id: 't4', t: 'NO', addr: 'Q0.0' });
    r.h['0,0'] = true; r.h['0,1'] = true; r.h['1,0'] = true;
    r.v['0,0'] = true; r.v['0,1'] = true;
    return r;
  }

  NE.runTests = function () {
    const out = [];

    function ok(id, name, fn) {
      let msg = '';
      try { fn(); } catch (e) { msg = e.message || String(e); }
      out.push({ id: id, name: name, ok: !msg, msg: msg });
    }
    function fail(m) { throw new Error(m); }
    function eq(a, b, m) { if (a !== b) fail((m ? m + '｜' : '') + '期望 ' + b + '，实际 ' + a); }

    /* 构造：一行元件，按实际宽度依次排开（功能框占 3 格） */
    function mk(els, extra) {
      const r = NE.newRung();
      let c = 0;
      els.forEach(function (el) {
        el.id = NE.uid('e');
        NE.setCell(r, 0, c, el);
        const w = NE.elW(el);
        if (c > 0) r.h['0,' + (c - 1)] = true;
        for (let i = 1; i < w; i++) r.h['0,' + (c + i - 1)] = true;
        c += w;
      });
      if (extra) extra(r);
      return r;
    }
    function boot(prog) {
      const p = NE.createPlc();
      p.prog.main = prog;
      p.compiled = NE.compileProgram(p);
      p.state = 'RUN';
      p._edge = {};
      return p;
    }
    function scan(p, n) {
      for (let i = 0; i < (n || 1); i++) NE.scanOnce(p, p.sys.scanMs);
    }
    function bit(p, a) { return NE.getBit(p.mem, NE.parseAddr(a)); }
    function set(p, a, v) { NE.setBit(p.mem, NE.parseAddr(a), v); }

    /* ---------- 位逻辑 ---------- */
    ok('A01', '常开触点赋值', function () {
      const p = boot([mk([{ t: 'NO', addr: 'I0.0' }, { t: 'COIL', addr: 'Q0.0' }])]);
      set(p, 'I0.0', 1); scan(p); eq(bit(p, 'Q0.0'), 1);
      set(p, 'I0.0', 0); scan(p); eq(bit(p, 'Q0.0'), 0);
    });

    ok('A02', '常闭触点反相', function () {
      const p = boot([mk([{ t: 'NC', addr: 'I0.0' }, { t: 'COIL', addr: 'Q0.0' }])]);
      set(p, 'I0.0', 0); scan(p); eq(bit(p, 'Q0.0'), 1);
      set(p, 'I0.0', 1); scan(p); eq(bit(p, 'Q0.0'), 0);
    });

    ok('A03', '触点串联（与逻辑）', function () {
      const p = boot([mk([{ t: 'NO', addr: 'I0.0' }, { t: 'NO', addr: 'I0.1' }, { t: 'COIL', addr: 'Q0.0' }])]);
      set(p, 'I0.0', 1); set(p, 'I0.1', 0); scan(p); eq(bit(p, 'Q0.0'), 0);
      set(p, 'I0.1', 1); scan(p); eq(bit(p, 'Q0.0'), 1);
    });

    ok('A04', '并联分支（或逻辑）', function () {
      const p = boot([mk([{ t: 'NO', addr: 'I0.0' }, { t: 'NO', addr: 'I0.1' }, { t: 'COIL', addr: 'Q0.0' }], function (r) {
        NE.setCell(r, 1, 1, { id: 'b1', t: 'NO', addr: 'M0.0' });
        r.v['0,1'] = true; r.v['0,2'] = true; r.h['1,1'] = true;
      })]);
      set(p, 'I0.0', 1); set(p, 'I0.1', 0); set(p, 'M0.0', 0); scan(p); eq(bit(p, 'Q0.0'), 0);
      set(p, 'M0.0', 1); scan(p); eq(bit(p, 'Q0.0'), 1);
    });

    ok('A05', '置位保持', function () {
      const p = boot([mk([{ t: 'NO', addr: 'I0.0' }, { t: 'SET', addr: 'Q0.0', n: 1 }])]);
      set(p, 'I0.0', 1); scan(p); eq(bit(p, 'Q0.0'), 1);
      set(p, 'I0.0', 0); scan(p); eq(bit(p, 'Q0.0'), 1, '断开后应保持');
    });

    ok('A06', '复位清零', function () {
      const p = boot([mk([{ t: 'NO', addr: 'I0.0' }, { t: 'RST', addr: 'Q0.0', n: 1 }])]);
      set(p, 'Q0.0', 1); set(p, 'I0.0', 1); scan(p); eq(bit(p, 'Q0.0'), 0);
    });

    ok('A07', '正跳变只导通一个扫描', function () {
      const p = boot([mk([{ t: 'P', addr: 'I0.0' }, { t: 'COIL', addr: 'Q0.0' }])]);
      set(p, 'I0.0', 1); scan(p); eq(bit(p, 'Q0.0'), 1, '上升沿');
      scan(p); eq(bit(p, 'Q0.0'), 0, '第二个扫描应断开');
    });

    ok('A08', '负跳变', function () {
      const p = boot([mk([{ t: 'N', addr: 'I0.0' }, { t: 'COIL', addr: 'Q0.0' }])]);
      set(p, 'I0.0', 1); scan(p); eq(bit(p, 'Q0.0'), 0);
      set(p, 'I0.0', 0); scan(p); eq(bit(p, 'Q0.0'), 1, '下降沿');
    });

    /* ---------- 定时器 ---------- */
    ok('A09', 'TON 定时精度', function () {
      const p = boot([mk([{ t: 'NO', addr: 'I0.0' }, { t: 'TON', timer: 'T37', preset: '10' }])]);
      set(p, 'I0.0', 1);
      scan(p, 400); eq(bit(p, 'T37'), 0, '8 秒时不应动作');
      scan(p, 120); eq(bit(p, 'T37'), 1, '10 秒后应动作');
    });

    ok('A10', 'TON 断开复位', function () {
      const p = boot([mk([{ t: 'NO', addr: 'I0.0' }, { t: 'TON', timer: 'T37', preset: '5' }])]);
      set(p, 'I0.0', 1); scan(p, 300); eq(bit(p, 'T37'), 1);
      set(p, 'I0.0', 0); scan(p); eq(bit(p, 'T37'), 0);
      eq(p.mem.__t[37].cur, 0, '当前值应归零');
    });

    ok('A11', 'TOF 断开延时', function () {
      const p = boot([mk([{ t: 'NO', addr: 'I0.0' }, { t: 'TOF', timer: 'T38', preset: '5' }])]);
      set(p, 'I0.0', 1); scan(p); eq(bit(p, 'T38'), 1);
      set(p, 'I0.0', 0); scan(p, 200); eq(bit(p, 'T38'), 1, '延时未到应保持');
      scan(p, 60); eq(bit(p, 'T38'), 0, '延时到应断开');
    });

    ok('A12', 'TONR 累计与复位', function () {
      const p = boot([mk([{ t: 'NO', addr: 'I0.0' }, { t: 'TONR', timer: 'T5', preset: '10' }]),
        mk([{ t: 'NO', addr: 'I0.1' }, { t: 'RST', addr: 'T5', n: 1 }])]);
      set(p, 'I0.0', 1); scan(p, 200);
      set(p, 'I0.0', 0); scan(p, 50);
      eq(p.mem.__t[5].cur, 4, '断开时应保持累计值（400ms / 100ms = 4）');
      set(p, 'I0.1', 1); scan(p);
      eq(p.mem.__t[5].cur, 0, '复位后应清零');
    });

    /* ---------- 计数器 ---------- */
    ok('A13', 'CTU 加计数到预设', function () {
      const p = boot([mk([{ t: 'NO', addr: 'I0.0' }, { t: 'CTU', ctr: 'C0', preset: '3' }])]);
      for (let i = 0; i < 5; i++) { set(p, 'I0.0', 1); scan(p); set(p, 'I0.0', 0); scan(p); }
      eq(p.mem.__c[0].cur, 5, '计数值');
      eq(bit(p, 'C0'), 1, '达到预设应置位');
    });

    ok('A14', 'CTD 减计数', function () {
      const p = boot([mk([{ t: 'NO', addr: 'I0.0' }, { t: 'CTD', ctr: 'C1', preset: '2' }])]);
      p.mem.__c[1].cur = 3;
      set(p, 'I0.0', 1); scan(p); set(p, 'I0.0', 0); scan(p);
      eq(p.mem.__c[1].cur, 2);
    });

    /* ---------- 传送 / 比较 / 运算 ---------- */
    ok('A15', 'MOV_W 传送', function () {
      const p = boot([mk([{ t: 'NO', addr: 'SM0.0' }, { t: 'MOVW', in: 'VW0', out: 'VW2' }])]);
      NE.setWord(p.mem, NE.parseAddr('VW0'), 1234);
      scan(p);
      eq(NE.getWord(p.mem, NE.parseAddr('VW2')), 1234);
    });

    ok('A16', 'MOV_R 实数传送', function () {
      const p = boot([mk([{ t: 'NO', addr: 'SM0.0' }, { t: 'MOVR', in: 'VD0', out: 'VD4' }])]);
      NE.setReal(p.mem, NE.parseAddr('VD0'), 3.14159);
      scan(p);
      eq(Math.round(NE.getReal(p.mem, NE.parseAddr('VD4')) * 10000), 31416);
    });

    ok('A17', '整数除法取整', function () {
      const p = boot([mk([{ t: 'NO', addr: 'SM0.0' }, { t: 'DIV_I', a: '7', b: '2', out: 'VW2' }])]);
      scan(p);
      eq(NE.getWord(p.mem, NE.parseAddr('VW2')), 3);
    });

    ok('A18', '实数除法保留小数', function () {
      const p = boot([mk([{ t: 'NO', addr: 'SM0.0' }, { t: 'DIV_R', a: '7.0', b: '2.0', out: 'VD4' }])]);
      scan(p);
      eq(NE.getReal(p.mem, NE.parseAddr('VD4')), 3.5);
    });

    ok('A19', '整数溢出置 SM1.1', function () {
      const p = boot([mk([{ t: 'NO', addr: 'SM0.0' }, { t: 'ADD_I', a: '32767', b: '1', out: 'VW2' }])]);
      scan(p);
      eq(bit(p, 'SM1.1'), 1, '溢出标志');
    });

    ok('A20', '除零置 SM1.3 不崩溃', function () {
      const p = boot([mk([{ t: 'NO', addr: 'SM0.0' }, { t: 'DIV_I', a: '10', b: '0', out: 'VW2' }])]);
      scan(p);
      eq(bit(p, 'SM1.3'), 1, '除零标志');
    });

    ok('A21', '比较指令边界值', function () {
      const p = boot([mk([{ t: 'NO', addr: 'SM0.0' }, { t: 'CMP', op: '>=', kind: 'I', a: 'VW0', b: '100' }, { t: 'COIL', addr: 'Q0.0' }])]);
      NE.setWord(p.mem, NE.parseAddr('VW0'), 100);
      scan(p); eq(bit(p, 'Q0.0'), 1, '等于时应成立');
      NE.setWord(p.mem, NE.parseAddr('VW0'), 99);
      scan(p); eq(bit(p, 'Q0.0'), 0);
    });

    ok('A22', 'SHL_B 左移', function () {
      const p = boot([mk([{ t: 'NO', addr: 'SM0.0' }, { t: 'SHL_B', a: 'VB0', n: '1', out: 'VB1' }])]);
      NE.setByte(p.mem, NE.parseAddr('VB0'), 0x05);
      scan(p);
      eq(NE.getByte(p.mem, NE.parseAddr('VB1')), 0x0A);
    });

    ok('A23', 'BTI 字节转整数', function () {
      const p = boot([mk([{ t: 'NO', addr: 'SM0.0' }, { t: 'BTI', a: 'VB0', out: 'VW2' }])]);
      NE.setByte(p.mem, NE.parseAddr('VB0'), 200);
      scan(p);
      eq(NE.getWord(p.mem, NE.parseAddr('VW2')), 200);
    });

    ok('A24', '块传送 BLKMOV', function () {
      const p = boot([mk([{ t: 'NO', addr: 'SM0.0' }, { t: 'BLKMOV', kind: 'B', in: 'VB0', out: 'VB100', n: '4' }])]);
      NE.setByte(p.mem, NE.parseAddr('VB0'), 11);
      NE.setByte(p.mem, NE.parseAddr('VB1'), 22);
      scan(p);
      eq(NE.getByte(p.mem, NE.parseAddr('VB100')), 11);
      eq(NE.getByte(p.mem, NE.parseAddr('VB101')), 22);
    });

    ok('A25', '字节交换 SWAP', function () {
      const p = boot([mk([{ t: 'NO', addr: 'SM0.0' }, { t: 'SWAP', in: 'VW0' }])]);
      NE.setWord(p.mem, NE.parseAddr('VW0'), 0x1234);
      scan(p);
      eq(NE.getWord(p.mem, NE.parseAddr('VW0')), 0x3412);
    });

    ok('A26', '异或运算', function () {
      const p = boot([mk([{ t: 'NO', addr: 'SM0.0' }, { t: 'XOR_B', a: '16#0F', b: '16#FF', out: 'VB0' }])]);
      scan(p);
      eq(NE.getByte(p.mem, NE.parseAddr('VB0')), 0xF0);
    });

    ok('A27', 'INC_W 自增', function () {
      const p = boot([mk([{ t: 'NO', addr: 'SM0.0' }, { t: 'INC_W', out: 'VW0' }])]);
      scan(p, 3);
      eq(NE.getWord(p.mem, NE.parseAddr('VW0')), 3);
    });

    ok('A28', 'DTR 双整数转实数', function () {
      const p = boot([mk([{ t: 'NO', addr: 'SM0.0' }, { t: 'DTR', a: 'VD0', out: 'VD4' }])]);
      NE.setDWord(p.mem, NE.parseAddr('VD0'), 1000);
      scan(p);
      eq(NE.getReal(p.mem, NE.parseAddr('VD4')), 1000);
    });

    ok('A29', 'ROUND 四舍五入', function () {
      const p = boot([mk([{ t: 'NO', addr: 'SM0.0' }, { t: 'ROUND', a: 'VD0', out: 'VD4' }])]);
      NE.setReal(p.mem, NE.parseAddr('VD0'), 2.6);
      scan(p);
      eq(NE.getDWord(p.mem, NE.parseAddr('VD4')), 3);
    });

    ok('A30', '实数比较', function () {
      const p = boot([mk([{ t: 'NO', addr: 'SM0.0' }, { t: 'CMP', op: '<', kind: 'R', a: 'VD0', b: '3.5' }, { t: 'COIL', addr: 'Q0.0' }])]);
      NE.setReal(p.mem, NE.parseAddr('VD0'), 3.4);
      scan(p); eq(bit(p, 'Q0.0'), 1);
      NE.setReal(p.mem, NE.parseAddr('VD0'), 3.5);
      scan(p); eq(bit(p, 'Q0.0'), 0);
    });

    /* ---------- 程序控制 ---------- */
    ok('A31', 'CALL 子程序执行', function () {
      const p = NE.createPlc();
      const sub = mk([{ t: 'NO', addr: 'SM0.0' }, { t: 'MOVW', in: 'VW0', out: 'VW4' }]);
      p.prog.main = [mk([{ t: 'NO', addr: 'SM0.0' }, { t: 'CALL', sub: 'SBR0' }])];
      p.prog.subs = [{ name: 'SBR0', rungs: [sub] }];
      p.compiled = NE.compileProgram(p);
      p.state = 'RUN'; p._edge = {};
      NE.setWord(p.mem, NE.parseAddr('VW0'), 888);
      scan(p);
      eq(NE.getWord(p.mem, NE.parseAddr('VW4')), 888);
    });

    ok('A32', 'END 之后不再执行', function () {
      const p = NE.createPlc();
      p.prog.main = [
        mk([{ t: 'NO', addr: 'SM0.0' }, { t: 'END' }]),
        mk([{ t: 'NO', addr: 'SM0.0' }, { t: 'COIL', addr: 'Q0.1' }])
      ];
      p.compiled = NE.compileProgram(p);
      p.state = 'RUN'; p._edge = {};
      scan(p);
      eq(bit(p, 'Q0.1'), 0, 'END 后的网络不应执行');
    });

    ok('A33', 'JMP 跳转到 LBL', function () {
      const p = NE.createPlc();
      p.prog.main = [
        mk([{ t: 'NO', addr: 'I0.0' }, { t: 'JMP', lbl: 'L1' }]),
        mk([{ t: 'NO', addr: 'SM0.0' }, { t: 'COIL', addr: 'Q0.1' }]),
        mk([{ t: 'NO', addr: 'SM0.0' }, { t: 'LBL', lbl: 'L1' }, { t: 'COIL', addr: 'Q0.2' }])
      ];
      p.compiled = NE.compileProgram(p);
      p.state = 'RUN'; p._edge = {};
      set(p, 'I0.0', 1);
      scan(p);
      eq(bit(p, 'Q0.1'), 0, '跳过的网络不应执行');
      eq(bit(p, 'Q0.2'), 1, '跳转目标应执行');
    });

    /* ---------- 典型电路 ---------- */
    ok('A34', '自锁电路：启动/保持/停止', function () {
      const p = NE.createPlc();
      p.prog.main = [starterRung()];
      p.compiled = NE.compileProgram(p);
      p.state = 'RUN'; p._edge = {};
      set(p, 'I0.1', 1);
      set(p, 'I0.0', 1); scan(p); eq(bit(p, 'Q0.0'), 1, '启动');
      set(p, 'I0.0', 0); scan(p, 3); eq(bit(p, 'Q0.0'), 1, '松开后自锁');
      set(p, 'I0.1', 0); scan(p); eq(bit(p, 'Q0.0'), 0, '停止');
      set(p, 'I0.1', 1); scan(p); eq(bit(p, 'Q0.0'), 0, '停止后不应自动恢复');
    });

    /* ---------- SM ---------- */
    ok('A35', 'SM0.0 常 ON', function () {
      const p = boot([mk([{ t: 'NO', addr: 'SM0.0' }, { t: 'COIL', addr: 'Q0.0' }])]);
      scan(p); eq(bit(p, 'Q0.0'), 1);
      scan(p, 5); eq(bit(p, 'Q0.0'), 1);
    });

    ok('A36', 'SM0.5 秒脉冲有通有断', function () {
      const p = boot([mk([{ t: 'NO', addr: 'SM0.5' }, { t: 'COIL', addr: 'Q0.0' }])]);
      let seenOn = false, seenOff = false;
      for (let i = 0; i < 3000; i++) {
        scan(p);
        if (bit(p, 'Q0.0')) seenOn = true; else seenOff = true;
        if (seenOn && seenOff) break;
      }
      if (!seenOn || !seenOff) fail('1 秒周期内应出现通断');
    });

    /* ---------- 编译检查 ---------- */
    ok('A37', '地址越界编译报错', function () {
      const p = NE.createPlc();
      p.prog.main = [mk([{ t: 'NO', addr: 'I0.0' }, { t: 'MOVW', in: 'VW8190', out: 'VW8192' }])];
      const r = NE.compileProgram(p);
      if (r.errors.length === 0) fail('应报地址越界');
    });

    ok('A38', 'TON 误用 TONR 编号应报错', function () {
      const p = NE.createPlc();
      p.prog.main = [mk([{ t: 'NO', addr: 'I0.0' }, { t: 'TON', timer: 'T5', preset: '10' }])];
      const r = NE.compileProgram(p);
      if (r.errors.length === 0) fail('应报编号不匹配');
    });

    ok('A39', '双线圈给出警告', function () {
      const p = NE.createPlc();
      p.prog.main = [
        mk([{ t: 'NO', addr: 'I0.0' }, { t: 'COIL', addr: 'Q0.0' }]),
        mk([{ t: 'NO', addr: 'I0.1' }, { t: 'COIL', addr: 'Q0.0' }])
      ];
      const r = NE.compileProgram(p);
      if (r.warnings.length === 0) fail('应给出重复线圈警告');
    });

    ok('A40', '空网络给出警告', function () {
      const p = NE.createPlc();
      p.prog.main = [NE.newRung()];
      const r = NE.compileProgram(p);
      if (r.warnings.length === 0) fail('应给出空网络警告');
    });

    /* ---------- 地址与存储 ---------- */
    ok('A41', '地址解析 VW / VD / V 位', function () {
      const a = NE.parseAddr('VW100'), b = NE.parseAddr('VD100'), c = NE.parseAddr('V100.3');
      eq(a.size, 'W'); eq(a.byte, 100);
      eq(b.size, 'D'); eq(b.byte, 100);
      eq(c.size, 'BIT'); eq(c.bit, 3);
    });

    ok('A42', '大端字节序', function () {
      const p = NE.createPlc();
      NE.setWord(p.mem, NE.parseAddr('VW10'), 0xABCD);
      eq(p.mem.V[10], 0xAB, '高字节在前');
      eq(p.mem.V[11], 0xCD);
    });

    ok('A43', '地址大小写不敏感', function () {
      eq(NE.parseAddr('vw100').byte, 100);
      eq(NE.parseAddr('i0.1').bit, 1);
      eq(NE.parseAddr('AiW4').byte, 4);
    });

    ok('A44', '定时器时基规则', function () {
      eq(NE.timerBase(37), 100);
      eq(NE.timerBase(32), 1);
      eq(NE.timerBase(34), 10);
      eq(NE.timerBase(5), 100);
      eq(NE.timerBase(70), 10);
    });

    ok('A45', 'CRC16 计算', function () {
      const c = NE.crc16([0x01, 0x03, 0x00, 0x00, 0x00, 0x02]);
      eq(c[0], 0xC4, 'CRC 低字节');
      eq(c[1], 0x0B, 'CRC 高字节');
    });

    /* ---------- 网络 ---------- */
    ok('A46', '同网段判定', function () {
      eq(NE.Net.sameNet('192.168.2.10', '192.168.2.20', '255.255.255.0'), true);
      eq(NE.Net.sameNet('192.168.2.10', '192.168.3.20', '255.255.255.0'), false);
    });

    ok('A47', 'MOV 无使能不执行', function () {
      const p = boot([mk([{ t: 'NO', addr: 'I0.0' }, { t: 'MOVW', in: 'VW0', out: 'VW2' }])]);
      NE.setWord(p.mem, NE.parseAddr('VW0'), 55);
      NE.setWord(p.mem, NE.parseAddr('VW2'), 0);
      set(p, 'I0.0', 0); scan(p);
      eq(NE.getWord(p.mem, NE.parseAddr('VW2')), 0, '无使能应保持');
    });

    ok('A48', 'RST 复位定时器当前值', function () {
      const p = boot([mk([{ t: 'NO', addr: 'I0.0' }, { t: 'TON', timer: 'T40', preset: '50' }]),
        mk([{ t: 'NO', addr: 'I0.1' }, { t: 'RST', addr: 'T40', n: 1 }])]);
      set(p, 'I0.0', 1); scan(p, 100);
      if (p.mem.__t[40].cur === 0) fail('应先累计到非零');
      set(p, 'I0.1', 1); scan(p);
      eq(p.mem.__t[40].cur, 0);
    });

    /* ---------- 编辑器能流判定（拖动/点击修复后的回归保护） ---------- */
    ok('A49', '能流判定：串联电路逐段点亮', function () {
      const p = boot([mk([{ t: 'NO', addr: 'I0.0' }, { t: 'NO', addr: 'I0.1' }, { t: 'COIL', addr: 'Q0.0' }])]);
      set(p, 'I0.0', 1); set(p, 'I0.1', 1); scan(p);
      const net = p.compiled.main[0];
      if (!NE.cellOn(net, 0, 0)) fail('第 1 列应导通');
      if (!NE.cellOn(net, 0, 1)) fail('第 2 列应导通');
      if (!NE.cellOn(net, 0, 2)) fail('线圈列应导通');
      set(p, 'I0.1', 0); scan(p);
      if (NE.cellOn(net, 0, 1)) fail('断开后第 2 列不应导通');
      if (NE.cellOn(net, 0, 2)) fail('断开后线圈不应得电');
    });

    ok('A50', '能流判定：并联分支单独导通', function () {
      const p = boot([starterRung()]);
      set(p, 'I0.1', 1); set(p, 'I0.0', 1); scan(p);
      set(p, 'I0.0', 0); scan(p, 2);
      const net = p.compiled.main[0];
      if (!NE.cellOn(net, 1, 0)) fail('并联分支的 Q0.0 触点应导通');
      if (NE.cellOn(net, 0, 0)) fail('I0.0 已断开，主行第一列不应导通');
      if (!NE.cellOn(net, 0, 1)) fail('合并后第二列应导通');
      if (!NE.vlineOn(net, 0, 0)) fail('第一列垂直线应导通');
    });

    /* ---------- 梯形图结构规则（Micro/WIN 一致性） ---------- */
    ok('A51', '线圈右侧放元件会被编译拦截', function () {
      const p = boot([mk([{ t: 'COIL', addr: 'Q0.0' }, { t: 'NO', addr: 'I0.0' }])]);
      const hit = p.compiled.errors.some(function (e) { return /右侧/.test(e.msg) || /最后/.test(e.msg); });
      if (!hit) fail('线圈右侧有触点却没有报错');
    });

    ok('A52', '编辑器拒绝在线圈右侧落元件', function () {
      const r = NE.newRung();
      NE.setCell(r, 0, 0, { id: 'x1', t: 'COIL', addr: 'Q0.0' });
      if (NE.Editor.canPlace(r, 0, 1, 'NO') === null) fail('线圈右侧应当拒绝放置');
      if (NE.Editor.canPlace(r, 0, 2, 'COIL') === null) fail('同一行第二个线圈应当拒绝');
      if (NE.Editor.canPlace(r, 0, 0, 'COIL') !== null) fail('原地替换线圈应当允许');
    });

    ok('A53', '一行两个线圈会被编译拦截', function () {
      const p = boot([mk([{ t: 'COIL', addr: 'Q0.0' }, { t: 'COIL', addr: 'Q0.1' }])]);
      if (!p.compiled.errors.length) fail('两个线圈串联却没有报错');
    });

    ok('A54', '触点类型切换保留原有地址', function () {
      const el = { id: 'e1', t: 'NO', addr: 'I0.3' };
      NE.Editor.applyType(el, 'NC');
      eq(el.t, 'NC', '切换后类型');
      eq(el.addr, 'I0.3', '切换后地址');
      NE.Editor.applyType(el, 'P');
      eq(el.t, 'P', '再切到上升沿');
      eq(el.addr, 'I0.3', '地址仍保留');
    });

    ok('A55', '放置元件不再凭空生成垂直线', function () {
      const r = NE.newRung();
      NE.setCell(r, 1, 2, { id: 'x', t: 'NO', addr: 'I0.1' });
      NE.autoWire(r, 1, 2);
      if (r.v['0,2']) fail('第 2 行放元件时不应自动连到第 1 行');
      if (!r.h['1,1']) fail('应当连到左侧');
    });

    ok('A56', '功能框与右侧元件重叠会报错', function () {
      const r = NE.newRung();
      NE.setCell(r, 0, 0, { id: 'b1', t: 'TON', timer: 'T37', preset: '10' });
      NE.setCell(r, 0, 2, { id: 'c1', t: 'COIL', addr: 'Q0.0' });
      const p = boot([r]);
      const hit = p.compiled.errors.some(function (e) { return /占用|重叠/.test(e.msg); });
      if (!hit) fail('功能框压住右侧元件却没有报错');
    });

    ok('A57', '线圈放置后右侧连线被切断', function () {
      const r = NE.newRung();
      r.h['0,0'] = true; r.h['0,1'] = true; r.h['0,2'] = true;
      NE.cutRight(r, 0, 1);
      if (r.h['0,1'] || r.h['0,2']) fail('线圈右侧的连线应当全部删除');
    });

    /* ---------- 网络行数 ---------- */
    ok('A58', '网络行数按实际内容推算（兼容旧工程）', function () {
      const r = NE.newRung();
      delete r.rows;                       /* 旧工程没有 rows 字段 */
      NE.setCell(r, 1, 0, { id: 'x', t: 'NO', addr: 'I0.1' });
      eq(NE.rungRows(r), 2, '第 2 行有元件就应当算 2 行');
    });

    ok('A59', '网络行数不超过上限', function () {
      const r = NE.newRung();
      r.rows = 99;
      eq(NE.rungRows(r), NE.MAX_ROWS, '超限应被截到 MAX_ROWS');
    });

    ok('A60', 'normalizeRungs 为主程序与子程序补齐行数', function () {
      const prog = { main: [NE.newRung()], subs: [{ name: 'SBR0', rungs: [NE.newRung()] }] };
      NE.setCell(prog.main[0], 2, 0, { id: 'y', t: 'NO', addr: 'I0.2' });
      NE.normalizeRungs(prog);
      eq(prog.main[0].rows, 3, '主程序应按内容补到 3 行');
      eq(prog.subs[0].rungs[0].rows, 1, '空子程序应为 1 行');
    });

    /* ---------- 系统块 ---------- */
    ok('A61', '掉电保持区在清空时保留', function () {
      const p = NE.createPlc({ sys: { retainV0: 100, retainV1: 200 } });
      NE.setWord(p.mem, NE.parseAddr('VW100'), 1234);
      NE.setWord(p.mem, NE.parseAddr('VW300'), 5678);
      NE.clearMem(p, true);
      eq(NE.getWord(p.mem, NE.parseAddr('VW100')), 1234, '保持区应保留');
      eq(NE.getWord(p.mem, NE.parseAddr('VW300')), 0, '非保持区应清零');
    });

    /* ---------- 取反 ---------- */
    ok('A62', '取反指令 NOT 翻转能流', function () {
      const p = boot([mk([{ t: 'NO', addr: 'I0.0' }, { t: 'NOT' }, { t: 'COIL', addr: 'Q0.0' }])]);
      set(p, 'I0.0', 0); scan(p); eq(bit(p, 'Q0.0'), 1, '输入 0 时取反应输出 1');
      set(p, 'I0.0', 1); scan(p); eq(bit(p, 'Q0.0'), 0, '输入 1 时取反应输出 0');
    });

    /* ---------- 插入并右移 ---------- */
    ok('A63', '插入列时元件、分支线与导线一起右移', function () {
      const r = NE.newRung();
      NE.setCell(r, 0, 0, { id: 'a', t: 'NO', addr: 'I0.0' });
      NE.setCell(r, 0, 1, { id: 'b', t: 'NC', addr: 'I0.1' });
      NE.setCell(r, 0, 2, { id: 'c', t: 'COIL', addr: 'Q0.0' });
      r.h['0,0'] = true; r.h['0,1'] = true;
      NE.setCell(r, 1, 0, { id: 'd', t: 'NO', addr: 'Q0.0' });
      r.h['1,0'] = true;
      r.v['0,0'] = true; r.v['0,1'] = true;
      r.rows = 2;

      const err = NE.insertCols(r, 1, 1);
      if (err) fail(err);
      if (!r.cells['0,0']) fail('插入点左边的元件应保持原位');
      if (!r.cells['0,2'] || r.cells['0,2'].addr !== 'I0.1') fail('插入点及右侧元件应右移一格');
      if (!r.cells['0,3'] || r.cells['0,3'].addr !== 'Q0.0') fail('线圈应右移到第 4 列');
      if (r.cells['0,1']) fail('插入位置应空出来给新元件');
      if (!r.v['0,2']) fail('分支终点的垂直线应一起右移');
      if (!r.h['0,1'] || !r.h['0,2']) fail('主行应补齐跨越插入点的导线');
      if (!r.h['1,1']) fail('分支行靠垂直线收口时也应补线，否则支路会断');
    });

    ok('A64', '插入列时右侧空间不足会拒绝', function () {
      const r = NE.newRung();
      NE.setCell(r, 0, 11, { id: 'x', t: 'COIL', addr: 'Q0.0' });
      const err = NE.canInsertCols(r, 1, 1);
      if (!err) fail('最右列已有元件时插入应当报空间不足');
    });

    /* ---------- 编译结构检查 ---------- */
    function compileOnly(main) {
      const p = NE.createPlc();
      p.prog.main = main;
      p.compiled = NE.compileProgram(p);
      return p.compiled;
    }

    ok('A65', '只有触点、没有输出的网络应报错', function () {
      const r = mk([{ t: 'NO', addr: 'I0.0' }, { t: 'NO', addr: 'I0.1' }]);
      const c = compileOnly([r]);
      if (!c.errors.some(function (e) { return /没有输出/.test(e.msg); })) {
        fail('只有触点的网络没有报"没有输出"');
      }
    });

    ok('A66', '悬空元件应报未连接', function () {
      const r = NE.newRung();
      NE.setCell(r, 0, 0, { id: 'a', t: 'NO', addr: 'I0.0' });
      NE.setCell(r, 0, 5, { id: 'b', t: 'COIL', addr: 'Q0.0' });
      const c = compileOnly([r]);
      if (!c.errors.some(function (e) { return /没有连接到左侧母线/.test(e.msg); })) {
        fail('悬空线圈没有被判为未连接');
      }
    });

    ok('A67', '比较触点不能当作输出', function () {
      const r = mk([{ t: 'NO', addr: 'SM0.0' }, { t: 'CMP', op: '>', kind: 'I', a: 'VW0', b: '10' }]);
      const c = compileOnly([r]);
      if (!c.errors.some(function (e) { return /没有输出/.test(e.msg); })) {
        fail('只有比较、没有线圈时应当报没有输出');
      }
    });

    ok('A68', '定时器位不能作为线圈输出', function () {
      const r = mk([{ t: 'NO', addr: 'SM0.0' }, { t: 'COIL', addr: 'T37' }]);
      const c = compileOnly([r]);
      if (!c.errors.some(function (e) { return /只读|当作输出/.test(e.msg); })) {
        fail('T37 作为线圈应当报错');
      }
    });

    ok('A69', '跳转到不存在的标号应报错', function () {
      const r = mk([{ t: 'JMP', lbl: 'LBL9' }]);
      const c = compileOnly([r]);
      if (!c.errors.some(function (e) { return /跳转标号 LBL9 不存在/.test(e.msg); })) {
        fail('JMP 到不存在的标号没有被检查出来');
      }
    });

    ok('A70', '比较/定时器缺操作数应报错', function () {
      const c1 = compileOnly([mk([{ t: 'NO', addr: 'SM0.0' }, { t: 'CMP', op: '>', kind: 'I', a: 'VW0', b: '' }])]);
      if (!c1.errors.some(function (e) { return /缺少操作数 2/.test(e.msg); })) fail('CMP 缺操作数没有报错');
      const c2 = compileOnly([mk([{ t: 'NO', addr: 'SM0.0' }, { t: 'TON', timer: 'T37', preset: '' }])]);
      if (!c2.errors.some(function (e) { return /预设值不能为空/.test(e.msg); })) fail('TON 缺预设值没有报错');
    });

    ok('A71', '输入映像 I 不能作为线圈输出', function () {
      const c = compileOnly([mk([{ t: 'NO', addr: 'SM0.0' }, { t: 'COIL', addr: 'I0.0' }])]);
      if (!c.errors.some(function (e) { return /只读/.test(e.msg); })) {
        fail('= I0.0 应当报输入只读');
      }
    });

    ok('A72', '某一行走到一半断掉应报错', function () {
      const r = NE.newRung();
      NE.setCell(r, 0, 0, { id: 'a', t: 'NO', addr: 'I0.0' });
      NE.setCell(r, 0, 1, { id: 'b', t: 'COIL', addr: 'Q0.0' });
      r.h['0,0'] = true;
      NE.setCell(r, 1, 0, { id: 'c', t: 'NO', addr: 'I0.1' });
      r.rows = 2;
      const c = compileOnly([r]);
      if (!c.errors.some(function (e) { return /第 2 行以 常开触点 结束/.test(e.msg); })) {
        fail('第二行只有触点、没有输出也没有汇合，应当报错');
      }
    });

    ok('A73', '合法的并联分支不应被误报', function () {
      const c = compileOnly([starterRung()]);
      if (c.errors.length) fail('启保停的并联分支被误报：' + c.errors[0].msg);
    });

    /* ---------- 扩展模块地址分配（S7-200 SMART 固定映射） ---------- */
    function compileWithEms(main, ems) {
      const p = NE.createPlc();
      p.sys.ems = ems;
      p.prog.main = main;
      p.compiled = NE.compileProgram(p);
      return p.compiled;
    }

    ok('A74', '扩展模块位置基数：EM0 I8.0/AIW16，EM5 I28.0/AIW96', function () {
      const b0 = NE.emBase(0), b5 = NE.emBase(5);
      eq(b0.diByte, 8, 'EM0 数字量起始字节');
      eq(b0.aiByte, 16, 'EM0 模拟量起始字节');
      eq(b5.diByte, 28, 'EM5 数字量起始字节');
      eq(b5.aiByte, 96, 'EM5 模拟量起始字节');
    });

    ok('A75', '模块通道表：AE04 四路、DE08 八点、AQ04 四路', function () {
      eq(NE.emChannels(0, 'AE04').join(','), 'AIW16,AIW18,AIW20,AIW22');
      const di = NE.emChannels(1, 'DE08');
      eq(di.length, 8);
      eq(di[0], 'I12.0', 'EM1 的第一个输入点');
      eq(di[7], 'I12.7');
      eq(NE.emChannels(2, 'AQ04').join(','), 'AQW48,AQW50,AQW52,AQW54');
    });

    ok('A76', '未组态扩展模块时用 I8.0 只告警不报错', function () {
      const c = compileOnly([mk([{ t: 'NO', addr: 'I8.0' }, { t: 'COIL', addr: 'Q0.0' }])]);
      eq(c.errors.length, 0, '不应产生错误');
      if (!c.warnings.some(function (w) { return /EM0 位置没有组态模块/.test(w.msg); })) {
        fail('未组态 EM0 使用 I8.0 时应当告警');
      }
    });

    ok('A77', '组态 DE08 后 I8.0 正常，I9.0 是保留地址', function () {
      const ok1 = compileWithEms([mk([{ t: 'NO', addr: 'I8.0' }, { t: 'COIL', addr: 'Q0.0' }])], ['DE08']);
      if (ok1.warnings.some(function (w) { return /EM0/.test(w.msg); })) {
        fail('DE08 组态后 I8.0 不应告警：' + ok1.warnings[0].msg);
      }
      const bad = compileWithEms([mk([{ t: 'NO', addr: 'I9.0' }, { t: 'COIL', addr: 'Q0.0' }])], ['DE08']);
      if (!bad.warnings.some(function (w) { return /保留地址/.test(w.msg) && /I12\.0/.test(w.msg); })) {
        fail('I9.0 应提示保留地址，并说明下一个位置从 I12.0 开始');
      }
      const typ = compileWithEms([mk([{ t: 'NO', addr: 'I8.0' }, { t: 'COIL', addr: 'Q0.0' }])], ['AE04']);
      if (!typ.warnings.some(function (w) { return /没有开关量输入点/.test(w.msg); })) {
        fail('EM0 装 AE04 时用 I8.0 应提示该模块没有开关量输入');
      }
    });

    ok('A78', '模拟量地址按组态校验：AIW16 可用、AIW24 保留', function () {
      const r = function (addr) {
        return mk([{ t: 'NO', addr: 'SM0.0' },
          { t: 'CMP', op: '>', kind: 'I', a: addr, b: '1000' },
          { t: 'COIL', addr: 'Q0.0' }]);
      };
      const c1 = compileOnly([r('AIW16')]);
      if (!c1.warnings.some(function (w) { return /EM0 位置没有组态模块/.test(w.msg); })) {
        fail('未组态时用 AIW16 应当告警');
      }
      const c2 = compileWithEms([r('AIW16')], ['AE04']);
      if (c2.warnings.some(function (w) { return /EM0/.test(w.msg); })) {
        fail('组态 AE04 后 AIW16 不应告警：' + c2.warnings[0].msg);
      }
      const c3 = compileWithEms([r('AIW24')], ['AE04']);
      if (!c3.warnings.some(function (w) { return /只有 4 路/.test(w.msg) && /AIW32/.test(w.msg); })) {
        fail('AIW24 应提示超出 4 路，并说明下一个位置从 AIW32 开始');
      }
    });

    ok('A79', '模拟量地址上限 AIW110 / AQW110', function () {
      eq(NE.checkAddr(NE.parseAddr('AIW110')), null, 'AIW110 应当合法');
      eq(NE.checkAddr(NE.parseAddr('AQW110')), null, 'AQW110 应当合法');
      if (!NE.checkAddr(NE.parseAddr('AIW112'))) fail('AIW112 应当越界');
      if (!NE.checkAddr(NE.parseAddr('AIW17'))) fail('奇数地址 AIW17 应当报错');
    });

    ok('A80', '功能框右侧接元件不应判为未连接', function () {
      const r = NE.newRung();
      NE.setCell(r, 0, 0, { id: 'a', t: 'NO', addr: 'Q0.0' });
      NE.setCell(r, 0, 1, { id: 'b', t: 'TON', timer: 'T37', preset: '5' });
      NE.setCell(r, 0, 4, { id: 'c', t: 'NO', addr: 'T37' });
      NE.setCell(r, 0, 5, { id: 'd', t: 'RST', addr: 'Q0.0' });
      r.h['0,0'] = true; r.h['0,4'] = true;
      const c = compileOnly([r]);
      if (c.errors.some(function (e) { return /没有连接到左侧母线/.test(e.msg); })) {
        fail('功能框后面的元件被误判为未连接：' + c.errors[0].msg);
      }
    });

    ok('A81', '插入元件后要与右移的元件补上导线', function () {
      const r = NE.newRung();
      NE.setCell(r, 0, 0, { id: 'a', t: 'NO', addr: 'I0.0' });
      NE.setCell(r, 0, 1, { id: 'b', t: 'NC', addr: 'I0.1' });
      NE.setCell(r, 0, 2, { id: 'c', t: 'COIL', addr: 'Q0.0' });
      r.h['0,0'] = true; r.h['0,1'] = true;
      const err = NE.insertCols(r, 2, 1);
      if (err) fail(err);
      NE.setCell(r, 0, 2, { id: 'd', t: 'NO', addr: 'I0.2' });
      NE.autoWire(r, 0, 2);
      if (!r.h['0,2']) fail('新元件与右移后的线圈之间缺少导线');
      const c = compileOnly([r]);
      if (c.errors.length) fail(c.errors[0].msg);
    });

    ok('A82', '分支行插入只加宽本分支，不移动主行元件', function () {
      const r = NE.newRung();
      NE.setCell(r, 0, 0, { id: 'a', t: 'NO', addr: 'I0.0' });
      NE.setCell(r, 0, 1, { id: 'b', t: 'NC', addr: 'I0.1' });
      NE.setCell(r, 0, 2, { id: 'c', t: 'COIL', addr: 'Q0.0' });
      NE.setCell(r, 1, 0, { id: 'd', t: 'NO', addr: 'Q0.0' });
      r.h['0,0'] = true; r.h['0,1'] = true; r.h['1,0'] = true;
      r.v['0,0'] = true; r.v['0,1'] = true; r.rows = 2;
      const first = r.cells['0,0'];
      const err = NE.insertColsInBranch(r, 1, 0, 1);
      if (err) fail(err);
      if (r.cells['0,0'] !== first) fail('主行第一个元件不应移动');
      if (!r.cells['0,2'] || r.cells['0,2'].addr !== 'I0.1') fail('主行 I0.1 应随汇合点右移');
      if (!r.h['0,1']) fail('主行让位处应补导线');
      NE.setCell(r, 1, 0, { id: 'e', t: 'NO', addr: 'I0.2' });
      NE.autoWire(r, 1, 0);
      const c = compileOnly([r]);
      if (c.errors.length) fail(c.errors[0].msg);
    });

    ok('A83', '删除分支元件后不留悬空垂直线', function () {
      const r = NE.newRung();
      NE.setCell(r, 0, 0, { id: 'a', t: 'NO', addr: 'I0.0' });
      NE.setCell(r, 0, 1, { id: 'b', t: 'NC', addr: 'I0.1' });
      NE.setCell(r, 0, 2, { id: 'c', t: 'COIL', addr: 'Q0.0' });
      NE.setCell(r, 1, 0, { id: 'd', t: 'NO', addr: 'Q0.0' });
      r.h['0,0'] = true; r.h['0,1'] = true; r.h['1,0'] = true;
      r.v['0,0'] = true; r.v['0,1'] = true; r.rows = 2;
      NE.setCell(r, 1, 0, null);
      NE.cleanWires(r);
      if (r.v['0,0'] || r.v['0,1']) fail('分支元件删掉后垂直线应一并清除');
    });

    return out;
  };

})(window.NE = window.NE || {});
