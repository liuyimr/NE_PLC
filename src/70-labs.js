/* ============================================================
   70-labs.js  内置实验库
   ============================================================ */
(function (NE) {
  'use strict';

  /* ---------- 构造助手 ---------- */
  function rg(title, comment, items, h, v) {
    const r = NE.newRung(title);
    r.comment = comment || '';
    items.forEach(function (it, i) {
      const row = it[0], col = it[1], t = it[2], arg = it[3], extra = it[4];
      const e = NE.defaultEl(t) || { t: t };
      if (typeof arg === 'string') {
        if (e.addr !== undefined) e.addr = arg;
        else if (e.in !== undefined) e.in = arg;
        else if (e.out !== undefined) e.out = arg;
      } else if (arg) {
        Object.assign(e, arg);
      }
      if (extra) Object.assign(e, extra);   /* 第 5 位：补充参数，如复位个数 n */
      e.id = 'l' + i + '_' + Math.random().toString(36).slice(2, 6);
      NE.setCell(r, row, col, e);
    });
    (h || []).forEach(function (k) { r.h[k] = true; });
    (v || []).forEach(function (k) { r.v[k] = true; });
    return r;
  }

  function sym(addr, name) { return { addr: addr, name: name, comment: '' }; }

  /* ---------- 实验定义 ---------- */
  const LABS = [];

  /* L01 启保停 */
  LABS.push({
    id: 'L01',
    name: '1. 电动机启保停',
    desc: '最经典的电路。按下启动按钮，接触器吸合并自锁；按下停止按钮，回路断开。',
    points: ['常开触点与线圈', '自锁（并联分支）', '停止按钮在程序里用常闭触点'],
    note: '停止按钮接常开：正常时 I0.1 = 0，程序里的常闭触点导通；按下时 I0.1 变 1，常闭断开，回路失电。',
    rungs: [rg('电机启保停', 'I0.0 启动｜I0.1 停止（常闭触点）｜Q0.0 输出自锁', [
      [0, 0, 'NO', 'I0.0'],
      [0, 1, 'NC', 'I0.1'],
      [0, 2, 'COIL', 'Q0.0'],
      [1, 0, 'NO', 'Q0.0']
    ], ['0,0', '0,1', '1,0'], ['0,0', '0,1'])],
    symbols: [sym('I0.0', '启动按钮 SB1'), sym('I0.1', '停止按钮 SB2'), sym('Q0.0', '接触器 KM1')],
    init: {},
    hmi: [
      { t: 'TEXT', x: 40, y: 28, w: 320, h: 28, text: '电动机启保停', size: 20, color: '#1a1a1a' },
      { t: 'BTN', x: 56, y: 110, w: 112, h: 46, text: '启动 SB1', mode: 'momentary', addr: 'I0.0' },
      { t: 'BTN', x: 56, y: 186, w: 112, h: 46, text: '停止 SB2', mode: 'momentary', addr: 'I0.1' },
      { t: 'LAMP', x: 250, y: 130, w: 64, h: 64, addr: 'Q0.0', on: '#3ddc84' },
      { t: 'TEXT', x: 244, y: 206, w: 90, h: 22, text: 'KM1 运行', size: 13, color: '#444' }
    ]
  });

  /* L02 两台电机顺序启动 */
  LABS.push({
    id: 'L02',
    name: '2. 两台电机顺序启动',
    desc: 'M1 启动后 M2 才能启动；M2 可以单独停止，M1 停止时 M2 跟着停。',
    points: ['触点串联实现顺序', '输出触点作为使能条件'],
    rungs: [
      rg('M1 启保停', 'I0.0 启动 M1，I0.1 停止', [
        [0, 0, 'NO', 'I0.0'], [0, 1, 'NC', 'I0.1'], [0, 2, 'COIL', 'Q0.0'], [1, 0, 'NO', 'Q0.0']
      ], ['0,0', '0,1', '1,0'], ['0,0', '0,1']),
      rg('M2 顺序启动', 'Q0.0 已运行 + I0.2 才允许启动 M2，I0.3 停止', [
        [0, 0, 'NO', 'Q0.0'], [0, 1, 'NO', 'I0.2'], [0, 2, 'NC', 'I0.3'], [0, 3, 'COIL', 'Q0.1'], [1, 1, 'NO', 'Q0.1']
      ], ['0,0', '0,1', '0,2', '1,1', '1,2'], ['0,1', '0,2'])
    ],
    symbols: [sym('I0.0', 'M1 启动'), sym('I0.1', 'M1 停止'), sym('I0.2', 'M2 启动'), sym('I0.3', 'M2 停止'),
      sym('Q0.0', 'M1 接触器'), sym('Q0.1', 'M2 接触器')],
    init: {},
    hmi: [
      { t: 'TEXT', x: 30, y: 24, w: 340, h: 26, text: '两台电机顺序启动', size: 18, color: '#1a1a1a' },
      { t: 'BTN', x: 40, y: 86, w: 96, h: 40, text: 'M1 启动', mode: 'momentary', addr: 'I0.0' },
      { t: 'BTN', x: 40, y: 138, w: 96, h: 40, text: 'M1 停止', mode: 'momentary', addr: 'I0.1' },
      { t: 'LAMP', x: 160, y: 100, w: 48, h: 48, addr: 'Q0.0', on: '#3ddc84' },
      { t: 'BTN', x: 260, y: 86, w: 96, h: 40, text: 'M2 启动', mode: 'momentary', addr: 'I0.2' },
      { t: 'BTN', x: 260, y: 138, w: 96, h: 40, text: 'M2 停止', mode: 'momentary', addr: 'I0.3' },
      { t: 'LAMP', x: 380, y: 100, w: 48, h: 48, addr: 'Q0.1', on: '#3ddc84' }
    ]
  });

  /* L03 正反转 */
  LABS.push({
    id: 'L03',
    name: '3. 电动机正反转（双重互锁）',
    desc: '正转和反转不能同时吸合。既用按钮常闭触点互锁，也用接触器辅助触点互锁。',
    points: ['互锁', '两个自锁回路', '先停后换向'],
    rungs: [
      rg('正转', 'I0.0 正转启动，I0.1 停止，Q0.1 互锁', [
        [0, 0, 'NO', 'I0.0'], [0, 1, 'NC', 'I0.1'], [0, 2, 'NC', 'Q0.1'], [0, 3, 'COIL', 'Q0.0'], [1, 0, 'NO', 'Q0.0']
      ], ['0,0', '0,1', '0,2', '1,0', '1,1'], ['0,0', '0,1']),
      rg('反转', 'I0.2 反转启动，I0.1 停止，Q0.0 互锁', [
        [0, 0, 'NO', 'I0.2'], [0, 1, 'NC', 'I0.1'], [0, 2, 'NC', 'Q0.0'], [0, 3, 'COIL', 'Q0.1'], [1, 0, 'NO', 'Q0.1']
      ], ['0,0', '0,1', '0,2', '1,0', '1,1'], ['0,0', '0,1'])
    ],
    symbols: [sym('I0.0', '正转按钮'), sym('I0.1', '停止按钮'), sym('I0.2', '反转按钮'),
      sym('Q0.0', '正转接触器'), sym('Q0.1', '反转接触器')],
    init: {},
    hmi: [
      { t: 'TEXT', x: 30, y: 24, w: 340, h: 26, text: '正反转控制', size: 18, color: '#1a1a1a' },
      { t: 'BTN', x: 44, y: 96, w: 104, h: 44, text: '正转', mode: 'momentary', addr: 'I0.0' },
      { t: 'BTN', x: 44, y: 156, w: 104, h: 44, text: '停止', mode: 'momentary', addr: 'I0.1' },
      { t: 'BTN', x: 44, y: 216, w: 104, h: 44, text: '反转', mode: 'momentary', addr: 'I0.2' },
      { t: 'LAMP', x: 220, y: 100, w: 52, h: 52, addr: 'Q0.0', on: '#3ddc84' },
      { t: 'TEXT', x: 214, y: 160, w: 70, h: 22, text: '正转', size: 13, color: '#444' },
      { t: 'LAMP', x: 220, y: 200, w: 52, h: 52, addr: 'Q0.1', on: '#f0a020' },
      { t: 'TEXT', x: 214, y: 260, w: 70, h: 22, text: '反转', size: 13, color: '#444' }
    ]
  });

  /* L04 星三角 */
  LABS.push({
    id: 'L04',
    name: '4. 星三角降压启动',
    desc: '启动时星形接法，延时后切三角形。切换瞬间必须先断星形再投三角形，否则会短路。',
    points: ['TON 定时器', '定时器位作触点', '输出互锁'],
    note: '实际接线还要加星三角互锁和切换死区时间，这里用 Q0.1 的常闭触点做软件互锁。',
    rungs: [
      rg('主接触器', 'I0.0 启动，I0.1 停止，Q0.0 自锁', [
        [0, 0, 'NO', 'I0.0'], [0, 1, 'NC', 'I0.1'], [0, 2, 'COIL', 'Q0.0'], [1, 0, 'NO', 'Q0.0']
      ], ['0,0', '0,1', '1,0'], ['0,0', '0,1']),
      rg('启动延时', '主接触器吸合后开始计时，T37 时基 100ms，50 = 5 秒', [
        [0, 0, 'NO', 'Q0.0'], [0, 1, 'TON', { timer: 'T37', preset: '50' }]
      ], ['0,0'], []),
      rg('星形运行', '主接触器吸合且延时未到，Q0.1 输出', [
        [0, 0, 'NO', 'Q0.0'], [0, 1, 'NC', 'T37'], [0, 2, 'COIL', 'Q0.1']
      ], ['0,0', '0,1'], []),
      rg('三角形运行', '延时到且星形已断开，Q0.2 输出', [
        [0, 0, 'NO', 'Q0.0'], [0, 1, 'NO', 'T37'], [0, 2, 'NC', 'Q0.1'], [0, 3, 'COIL', 'Q0.2']
      ], ['0,0', '0,1', '0,2'], [])
    ],
    symbols: [sym('I0.0', '启动'), sym('I0.1', '停止'), sym('Q0.0', '主接触器 KM1'),
      sym('Q0.1', '星形 KM2'), sym('Q0.2', '三角形 KM3'), sym('T37', '切换延时')],
    init: {},
    hmi: [
      { t: 'TEXT', x: 30, y: 24, w: 340, h: 26, text: '星三角降压启动', size: 18, color: '#1a1a1a' },
      { t: 'BTN', x: 40, y: 80, w: 104, h: 42, text: '启动', mode: 'momentary', addr: 'I0.0' },
      { t: 'BTN', x: 40, y: 134, w: 104, h: 42, text: '停止', mode: 'momentary', addr: 'I0.1' },
      { t: 'LAMP', x: 200, y: 76, w: 44, h: 44, addr: 'Q0.0', on: '#3ddc84' },
      { t: 'TEXT', x: 190, y: 126, w: 70, h: 20, text: '主接触器', size: 12, color: '#444' },
      { t: 'LAMP', x: 276, y: 76, w: 44, h: 44, addr: 'Q0.1', on: '#3d9ae0' },
      { t: 'TEXT', x: 272, y: 126, w: 60, h: 20, text: '星形', size: 12, color: '#444' },
      { t: 'LAMP', x: 352, y: 76, w: 44, h: 44, addr: 'Q0.2', on: '#f0a020' },
      { t: 'TEXT', x: 344, y: 126, w: 70, h: 20, text: '三角形', size: 12, color: '#444' },
      { t: 'NUM', x: 200, y: 170, w: 120, h: 36, addr: 'T37', fmt: 'W', dec: 0, unit: '' },
      { t: 'TEXT', x: 200, y: 212, w: 140, h: 20, text: 'T37 当前值', size: 12, color: '#666' }
    ]
  });

  /* L05 交通灯 */
  LABS.push({
    id: 'L05',
    name: '5. 交通灯循环控制',
    desc: '用一个 20 秒循环定时器，通过比较当前值切换红黄绿三盏灯。',
    points: ['TON 循环计时', '比较指令', '定时器自复位'],
    note: 'T37 的常闭触点串在使能上，计到 200（20 秒）时自己断开，下一扫描重新开始，形成循环。',
    rungs: [
      rg('循环计时', 'T37 计到 20 秒自动复位，形成 0–20 秒循环', [
        [0, 0, 'NC', 'T37'], [0, 1, 'TON', { timer: 'T37', preset: '200' }]
      ], ['0,0'], []),
      rg('绿灯 0–8s', '比较触点占 1 格，和普通触点一样排', [
        [0, 0, 'NO', 'SM0.0'], [0, 1, 'CMP', { op: '<', kind: 'I', a: 'T37', b: '80' }], [0, 2, 'COIL', 'Q0.0']
      ], ['0,0', '0,1'], []),
      rg('黄灯 8–10s', '', [
        [0, 0, 'NO', 'SM0.0'], [0, 1, 'CMP', { op: '>=', kind: 'I', a: 'T37', b: '80' }],
        [0, 2, 'CMP', { op: '<', kind: 'I', a: 'T37', b: '100' }], [0, 3, 'COIL', 'Q0.1']
      ], ['0,0', '0,1', '0,2'], []),
      rg('红灯 10–20s', '', [
        [0, 0, 'NO', 'SM0.0'], [0, 1, 'CMP', { op: '>=', kind: 'I', a: 'T37', b: '100' }], [0, 2, 'COIL', 'Q0.2']
      ], ['0,0', '0,1'], [])
    ],
    symbols: [sym('Q0.0', '绿灯'), sym('Q0.1', '黄灯'), sym('Q0.2', '红灯'), sym('T37', '循环定时器')],
    init: {},
    hmi: [
      { t: 'TEXT', x: 30, y: 22, w: 300, h: 26, text: '交通灯（20 秒循环）', size: 17, color: '#1a1a1a' },
      { t: 'RECT', x: 96, y: 66, w: 76, h: 200, fill: '#3a3a3a', stroke: '#222' },
      { t: 'LAMP', x: 112, y: 80, w: 44, h: 44, addr: 'Q0.2', on: '#e04b4a' },
      { t: 'LAMP', x: 112, y: 142, w: 44, h: 44, addr: 'Q0.1', on: '#f0c020' },
      { t: 'LAMP', x: 112, y: 204, w: 44, h: 44, addr: 'Q0.0', on: '#3ddc84' },
      { t: 'NUM', x: 230, y: 96, w: 116, h: 36, addr: 'T37', fmt: 'W', dec: 0, unit: '' },
      { t: 'TEXT', x: 230, y: 138, w: 130, h: 20, text: 'T37（0.1 秒单位）', size: 12, color: '#666' }
    ]
  });

  /* L06 液体混合罐 */
  LABS.push({
    id: 'L06',
    name: '6. 液体混合罐控制',
    desc: '进料至设定液位后自动停止，搅拌 8 秒后排放。液位用数值框模拟。',
    points: ['比较指令', '定时器顺序', '模拟量思维'],
    note: '真实系统用液位变送器（4–20mA 对应 0–1000）；这里用 HMI 数值框直接改 VW0 模拟液位。',
    rungs: [
      rg('进料阀', '按一下启动就自锁进料，液位到 800 或开始排放时关闭', [
        [0, 0, 'NO', 'I0.0'], [0, 1, 'NC', 'Q0.2'], [0, 2, 'CMP', { op: '<', kind: 'I', a: 'VW0', b: '800' }], [0, 3, 'COIL', 'Q0.0'],
        [1, 0, 'NO', 'Q0.0']
      ], ['0,0', '0,1', '0,2', '1,0', '1,1'], ['0,0', '0,1']),
      rg('搅拌延时', '液位到 800 开始搅拌计时 8 秒', [
        [0, 0, 'NO', 'SM0.0'], [0, 1, 'CMP', { op: '>=', kind: 'I', a: 'VW0', b: '800' }],
        [0, 2, 'TON', { timer: 'T38', preset: '80' }]
      ], ['0,0', '0,1'], []),
      rg('搅拌电机', '液位到且未到 8 秒，搅拌运行；排放时不许搅拌', [
        [0, 0, 'NO', 'SM0.0'], [0, 1, 'CMP', { op: '>=', kind: 'I', a: 'VW0', b: '800' }],
        [0, 2, 'NC', 'T38'], [0, 3, 'NC', 'Q0.2'], [0, 4, 'COIL', 'Q0.1']
      ], ['0,0', '0,1', '0,2', '0,3'], []),
      rg('排放阀', '搅拌 8 秒后排放并自锁，液位低于 50 才关闭', [
        [0, 0, 'NO', 'T38'], [0, 1, 'CMP', { op: '>', kind: 'I', a: 'VW0', b: '50' }], [0, 2, 'COIL', 'Q0.2'],
        [1, 0, 'NO', 'Q0.2']
      ], ['0,0', '0,1', '1,0', '1,1'], ['0,0', '0,1'])
    ],
    symbols: [sym('I0.0', '启动'), sym('VW0', '液位'), sym('Q0.0', '进料阀'), sym('Q0.1', '搅拌电机'), sym('Q0.2', '排放阀'), sym('T38', '搅拌延时')],
    init: {},
    hmi: [
      { t: 'TEXT', x: 30, y: 22, w: 340, h: 26, text: '液体混合罐', size: 18, color: '#1a1a1a' },
      { t: 'BTN', x: 36, y: 76, w: 96, h: 40, text: '启动', mode: 'momentary', addr: 'I0.0' },
      { t: 'NUM', x: 36, y: 136, w: 116, h: 36, addr: 'VW0', fmt: 'W', dec: 0, unit: '' },
      { t: 'TEXT', x: 36, y: 178, w: 130, h: 20, text: '液位（0–1000）', size: 12, color: '#666' },
      { t: 'INPUT', x: 176, y: 136, w: 116, h: 36, addr: 'VW0', fmt: 'W', dec: 0, min: 0, max: 1000 },
      { t: 'TEXT', x: 176, y: 178, w: 130, h: 20, text: '↑ 点这里改液位', size: 12, color: '#666' },
      { t: 'LAMP', x: 340, y: 76, w: 44, h: 44, addr: 'Q0.0', on: '#3d9ae0' },
      { t: 'TEXT', x: 330, y: 126, w: 70, h: 20, text: '进料', size: 12, color: '#444' },
      { t: 'LAMP', x: 340, y: 154, w: 44, h: 44, addr: 'Q0.1', on: '#3ddc84' },
      { t: 'TEXT', x: 330, y: 204, w: 70, h: 20, text: '搅拌', size: 12, color: '#444' },
      { t: 'LAMP', x: 340, y: 232, w: 44, h: 44, addr: 'Q0.2', on: '#f0a020' },
      { t: 'TEXT', x: 330, y: 282, w: 70, h: 20, text: '排放', size: 12, color: '#444' }
    ]
  });

  /* L07 传送带计数 */
  LABS.push({
    id: 'L07',
    name: '7. 传送带计数分拣',
    desc: '光电传感器每检测到一个工件计数加一，满 5 个推料一次并清零。',
    points: ['CTU 计数器', '计数器位作触点', '定时器做脉冲宽度', '复位线圈'],
    rungs: [
      rg('计数', 'I0.0 每来一个上升沿计数加一，预设 5', [
        [0, 0, 'NO', 'I0.0'], [0, 1, 'CTU', { ctr: 'C0', preset: '5' }]
      ], ['0,0'], []),
      rg('推料', '计满 5 个置位推料，同时复位计数器', [
        [0, 0, 'NO', 'C0'], [0, 1, 'SET', 'Q0.0', { n: 1 }], [1, 0, 'NO', 'C0'], [1, 1, 'RST', 'C0', { n: 1 }]
      ], ['0,0', '1,0'], ['0,0']),
      rg('推料脉冲', '推料保持 0.5 秒（T37 = 5 × 100 ms）再自动复位', [
        [0, 0, 'NO', 'Q0.0'], [0, 1, 'TON', { timer: 'T37', preset: '5' }],
        [0, 4, 'NO', 'T37'], [0, 5, 'RST', 'Q0.0', { n: 1 }]
      ], ['0,0', '0,3', '0,4'], [])
    ],
    symbols: [sym('I0.0', '光电传感器'), sym('C0', '工件计数'), sym('Q0.0', '推料气缸')],
    init: {},
    hmi: [
      { t: 'TEXT', x: 30, y: 22, w: 340, h: 26, text: '传送带计数分拣', size: 18, color: '#1a1a1a' },
      { t: 'BTN', x: 40, y: 80, w: 124, h: 44, text: '模拟来料', mode: 'momentary', addr: 'I0.0' },
      { t: 'NUM', x: 40, y: 146, w: 124, h: 40, addr: 'C0', fmt: 'W', dec: 0, unit: '件' },
      { t: 'TEXT', x: 40, y: 192, w: 130, h: 20, text: '当前计数', size: 12, color: '#666' },
      { t: 'LAMP', x: 220, y: 96, w: 56, h: 56, addr: 'Q0.0', on: '#f0a020' },
      { t: 'TEXT', x: 212, y: 162, w: 74, h: 20, text: '推料', size: 12, color: '#444' }
    ]
  });

  /* L08 抢答器 */
  LABS.push({
    id: 'L08',
    name: '8. 三人抢答器',
    desc: '先按下者锁定，其余两人再按无效。主持人复位后重新开始。',
    points: ['置位优先', '互锁', '多位复位'],
    rungs: [
      rg('1 号抢答', 'I0.0 按下且其他两灯未亮，置位 Q0.0', [
        [0, 0, 'NO', 'I0.0'], [0, 1, 'NC', 'Q0.1'], [0, 2, 'NC', 'Q0.2'], [0, 3, 'SET', 'Q0.0', { n: 1 }]
      ], ['0,0', '0,1', '0,2'], []),
      rg('2 号抢答', '', [
        [0, 0, 'NO', 'I0.1'], [0, 1, 'NC', 'Q0.0'], [0, 2, 'NC', 'Q0.2'], [0, 3, 'SET', 'Q0.1', { n: 1 }]
      ], ['0,0', '0,1', '0,2'], []),
      rg('3 号抢答', '', [
        [0, 0, 'NO', 'I0.2'], [0, 1, 'NC', 'Q0.0'], [0, 2, 'NC', 'Q0.1'], [0, 3, 'SET', 'Q0.2', { n: 1 }]
      ], ['0,0', '0,1', '0,2'], []),
      rg('复位', 'I0.3 主持人复位', [
        [0, 0, 'NO', 'I0.3'], [0, 1, 'RST', 'Q0.0', { n: 3 }]
      ], ['0,0'], [])
    ],
    symbols: [sym('I0.0', '1 号按钮'), sym('I0.1', '2 号按钮'), sym('I0.2', '3 号按钮'), sym('I0.3', '复位'),
      sym('Q0.0', '1 号灯'), sym('Q0.1', '2 号灯'), sym('Q0.2', '3 号灯')],
    init: {},
    hmi: [
      { t: 'TEXT', x: 30, y: 22, w: 340, h: 26, text: '三人抢答器', size: 18, color: '#1a1a1a' },
      { t: 'BTN', x: 44, y: 76, w: 92, h: 40, text: '1 号', mode: 'momentary', addr: 'I0.0' },
      { t: 'LAMP', x: 52, y: 126, w: 44, h: 44, addr: 'Q0.0', on: '#e04b4a' },
      { t: 'BTN', x: 156, y: 76, w: 92, h: 40, text: '2 号', mode: 'momentary', addr: 'I0.1' },
      { t: 'LAMP', x: 164, y: 126, w: 44, h: 44, addr: 'Q0.1', on: '#e04b4a' },
      { t: 'BTN', x: 268, y: 76, w: 92, h: 40, text: '3 号', mode: 'momentary', addr: 'I0.2' },
      { t: 'LAMP', x: 276, y: 126, w: 44, h: 44, addr: 'Q0.2', on: '#e04b4a' },
      { t: 'BTN', x: 44, y: 196, w: 104, h: 40, text: '主持人复位', mode: 'momentary', addr: 'I0.3' }
    ]
  });

  /* L09 三台电机顺序启动 */
  LABS.push({
    id: 'L09',
    name: '9. 三台电机延时顺序启动',
    desc: '启动后 M1 立即运行，每隔 3 秒依次启动 M2、M3。',
    points: ['定时器串联', '定时器输出作下一级使能'],
    rungs: [
      rg('M1', 'I0.0 启动，I0.1 停止', [
        [0, 0, 'NO', 'I0.0'], [0, 1, 'NC', 'I0.1'], [0, 2, 'COIL', 'Q0.0'], [1, 0, 'NO', 'Q0.0']
      ], ['0,0', '0,1', '1,0'], ['0,0', '0,1']),
      rg('M2 延时', 'M1 运行后开始计 3 秒', [
        [0, 0, 'NO', 'Q0.0'], [0, 1, 'TON', { timer: 'T37', preset: '30' }]
      ], ['0,0'], []),
      rg('M2 输出', 'T37 到，M2 运行', [
        [0, 0, 'NO', 'T37'], [0, 1, 'COIL', 'Q0.1']
      ], ['0,0'], []),
      rg('M3 延时', 'M2 运行后再计 3 秒', [
        [0, 0, 'NO', 'Q0.1'], [0, 1, 'TON', { timer: 'T38', preset: '30' }]
      ], ['0,0'], []),
      rg('M3 输出', '', [
        [0, 0, 'NO', 'T38'], [0, 1, 'COIL', 'Q0.2']
      ], ['0,0'], [])
    ],
    symbols: [sym('I0.0', '启动'), sym('I0.1', '停止'), sym('Q0.0', 'M1'), sym('Q0.1', 'M2'), sym('Q0.2', 'M3')],
    init: {},
    hmi: [
      { t: 'TEXT', x: 30, y: 22, w: 340, h: 26, text: '三台电机顺序启动', size: 18, color: '#1a1a1a' },
      { t: 'BTN', x: 36, y: 72, w: 100, h: 40, text: '启动', mode: 'momentary', addr: 'I0.0' },
      { t: 'BTN', x: 36, y: 124, w: 100, h: 40, text: '停止', mode: 'momentary', addr: 'I0.1' },
      { t: 'LAMP', x: 190, y: 72, w: 44, h: 44, addr: 'Q0.0', on: '#3ddc84' },
      { t: 'TEXT', x: 184, y: 122, w: 60, h: 20, text: 'M1', size: 12, color: '#444' },
      { t: 'LAMP', x: 264, y: 72, w: 44, h: 44, addr: 'Q0.1', on: '#3ddc84' },
      { t: 'TEXT', x: 258, y: 122, w: 60, h: 20, text: 'M2', size: 12, color: '#444' },
      { t: 'LAMP', x: 338, y: 72, w: 44, h: 44, addr: 'Q0.2', on: '#3ddc84' },
      { t: 'TEXT', x: 332, y: 122, w: 60, h: 20, text: 'M3', size: 12, color: '#444' },
      { t: 'NUM', x: 190, y: 160, w: 110, h: 34, addr: 'T37', fmt: 'W', dec: 0, unit: '' },
      { t: 'NUM', x: 316, y: 160, w: 110, h: 34, addr: 'T38', fmt: 'W', dec: 0, unit: '' }
    ]
  });

  /* L10 GET/PUT */
  LABS.push({
    id: 'L10',
    name: '10. 两台 PLC 的 GET 数据交换',
    desc: 'PLC-1 用 GET 指令读 PLC-2 的 VW100。两台设备必须在同一网段。',
    points: ['S7 以太网通讯', 'GET 指令', 'IP 与网段'],
    note: '把 PLC-2 的 IP 改成 192.168.3.20，GET 会立即失败——这就是现场最常见的通讯故障。',
    multi: true,
    plcs: [
      {
        name: 'PLC-1', ip: '192.168.2.10', model: 'SR20',
        rungs: [rg('读取对方数据', '每秒把 PLC-2 的 VW100 读回本机 VW0', [
          [0, 0, 'NO', 'SM0.0'], [0, 1, 'GET', { remote: 'PLC-2', local: 'VB0', remoteAddr: 'VB100', len: '2' }]
        ], ['0,0'], [])],
        symbols: [sym('VW0', '从站数据')],
        init: {}
      },
      {
        name: 'PLC-2', ip: '192.168.2.20', model: 'SR20',
        rungs: [rg('产生数据', '把 1234 写进 VW100 供对方读取', [
          [0, 0, 'NO', 'SM0.0'], [0, 1, 'MOVW', { in: '1234', out: 'VW100' }]
        ], ['0,0'], [])],
        symbols: [sym('VW100', '对外数据')],
        init: {}
      }
    ],
    hmi: [
      { t: 'TEXT', x: 30, y: 22, w: 380, h: 26, text: '两台 PLC 数据交换', size: 18, color: '#1a1a1a' },
      { t: 'NUM', x: 40, y: 86, w: 140, h: 40, addr: 'VW0', fmt: 'W', dec: 0, unit: '' },
      { t: 'TEXT', x: 40, y: 132, w: 160, h: 20, text: 'PLC-1 读到的值', size: 12, color: '#666' },
      { t: 'TEXT', x: 40, y: 180, w: 380, h: 60, text: '到「报文」页看 S7 帧，到「网络」页改 IP 试通讯故障', size: 12, color: '#888' }
    ]
  });

  /* L11 Modbus RTU */
  LABS.push({
    id: 'L11',
    name: '11. Modbus RTU 主从通讯',
    desc: 'PLC-1 作主站读 PLC-2 的保持寄存器 40001，PLC-2 作从站响应。',
    points: ['Modbus RTU', '站号与波特率', 'CRC 校验'],
    note: '把从站站号改成 3，或把波特率改成 19200，主站就会超时——报文监视器里能看到完整帧。',
    multi: true,
    plcs: [
      {
        name: 'PLC-1', ip: '192.168.2.10', model: 'SR20', station: 1, baud: 9600,
        rungs: [
          rg('主站初始化', '站号 1，9600，偶校验', [
            [0, 0, 'NO', 'SM0.0'], [0, 1, 'MBUS_INIT', { mode: '1', slave: '1', baud: '9600', parity: '2' }]
          ], ['0,0'], []),
          rg('读从站', '读 2 号从站的 40001 起 2 个字，存到 VW100', [
            [0, 0, 'NO', 'SM0.0'], [0, 1, 'MBUS_MSG', { slave: '2', rw: '0', addr: '40001', count: '2', data: 'VW100' }]
          ], ['0,0'], [])
        ],
        symbols: [sym('VW100', '读回的数据')],
        init: {}
      },
      {
        name: 'PLC-2', ip: '192.168.2.20', model: 'SR20', station: 2, baud: 9600,
        rungs: [
          rg('从站初始化', '站号 2，9600，偶校验', [
            [0, 0, 'NO', 'SM0.0'], [0, 1, 'MBUS_INIT', { mode: '0', slave: '2', baud: '9600', parity: '2' }]
          ], ['0,0'], []),
          rg('从站使能', '', [
            [0, 0, 'NO', 'SM0.0'], [0, 1, 'MBUS_SLAVE', { maxHold: '1000' }]
          ], ['0,0'], []),
          rg('准备数据', 'VW0 就是 40001', [
            [0, 0, 'NO', 'SM0.0'], [0, 1, 'MOVW', { in: '555', out: 'VW0' }]
          ], ['0,0'], [])
        ],
        symbols: [sym('VW0', '40001')],
        init: {}
      }
    ],
    hmi: [
      { t: 'TEXT', x: 30, y: 22, w: 380, h: 26, text: 'Modbus RTU 主从', size: 18, color: '#1a1a1a' },
      { t: 'NUM', x: 40, y: 86, w: 140, h: 40, addr: 'VW100', fmt: 'W', dec: 0, unit: '' },
      { t: 'TEXT', x: 40, y: 132, w: 180, h: 20, text: '主站读到的 40001', size: 12, color: '#666' },
      { t: 'TEXT', x: 40, y: 180, w: 380, h: 60, text: '运行后到「报文」页看 RTU 帧：01 03 00 00 00 02 CRC', size: 12, color: '#888' }
    ]
  });

  /* L12 HMI 组态 */
  LABS.push({
    id: 'L12',
    name: '12. 触摸屏画面组态',
    desc: '把按钮、指示灯、数值框绑定到 PLC 地址，验证触摸屏与 PLC 的通讯。',
    points: ['变量绑定', '按钮工作方式', '刷新周期'],
    rungs: [
      rg('启保停', 'Q0.0 由 I0.0 启动、I0.1 停止', [
        [0, 0, 'NO', 'I0.0'], [0, 1, 'NC', 'I0.1'], [0, 2, 'COIL', 'Q0.0'], [1, 0, 'NO', 'Q0.0']
      ], ['0,0', '0,1', '1,0'], ['0,0', '0,1']),
      rg('计数', '每按一次 I0.2 计数加一', [
        [0, 0, 'NO', 'I0.2'], [0, 1, 'CTU', { ctr: 'C0', preset: '999' }]
      ], ['0,0'], []),
      rg('送显示', '每个扫描周期把 C0 送到 VW10，触摸屏读这个值', [
        [0, 0, 'NO', 'SM0.0'], [0, 1, 'MOVW', { in: 'C0', out: 'VW10' }]
      ], ['0,0'], [])
    ],
    symbols: [sym('I0.0', '启动'), sym('I0.1', '停止'), sym('I0.2', '计数'), sym('Q0.0', '电机'), sym('VW10', '计数值')],
    init: {},
    hmi: [
      { t: 'TEXT', x: 30, y: 22, w: 380, h: 26, text: '触摸屏组态练习', size: 18, color: '#1a1a1a' },
      { t: 'BTN', x: 40, y: 76, w: 104, h: 42, text: '启动', mode: 'momentary', addr: 'I0.0' },
      { t: 'BTN', x: 40, y: 130, w: 104, h: 42, text: '停止', mode: 'momentary', addr: 'I0.1' },
      { t: 'LAMP', x: 200, y: 82, w: 52, h: 52, addr: 'Q0.0', on: '#3ddc84' },
      { t: 'TEXT', x: 194, y: 142, w: 70, h: 20, text: '电机', size: 12, color: '#444' },
      { t: 'BTN', x: 40, y: 200, w: 104, h: 42, text: '计一次', mode: 'momentary', addr: 'I0.2' },
      { t: 'NUM', x: 200, y: 200, w: 120, h: 38, addr: 'VW10', fmt: 'W', dec: 0, unit: '次' }
    ]
  });

  NE.LABS = LABS;

  /* ---------- 加载 ---------- */
  NE.loadLab = function (lab) {
    const plcs = [];
    const defs = lab.plcs || [{
      name: 'PLC-1', ip: '192.168.2.10', model: 'SR20',
      rungs: lab.rungs, symbols: lab.symbols, init: lab.init
    }];

    defs.forEach(function (d, i) {
      const p = NE.createPlc({
        name: d.name || ('PLC-' + (i + 1)),
        ip: d.ip || ('192.168.2.' + (10 + i * 10)),
        model: d.model || 'SR20',
        station: d.station == null ? (i + 2) : d.station,
        baud: d.baud || 9600
      });
      p.prog.main = d.rungs || [NE.newRung()];
      p.symbols = d.symbols || [];
      NE.normalizeRungs(p.prog);
      p.compiled = NE.compileProgram(p);
      p.compileOk = p.compiled.errors.length === 0;
      if (d.init) {
        for (const k in d.init) {
          const a = NE.parseAddr(k);
          if (a) NE.writeAs(p.mem, a, a.size === 'BIT' ? 'BIT' : 'W', d.init[k]);
        }
      }
      plcs.push(p);
    });

    NE.S.plcs = plcs;
    NE.S.activePlc = 0;

    if (lab.hmi) {
      const h = NE.Hmi.create({ name: 'HMI-1', ip: '192.168.2.30', plcId: plcs[0].id });
      h.screens[0].els = lab.hmi.map(function (e, i) {
        return Object.assign({ id: 'h' + i + '_' + Math.random().toString(36).slice(2, 5) }, e);
      });
      NE.S.hmis = [h];
      NE.S.activeHmi = 0;
    } else {
      NE.S.hmis = [];
    }

    NE.S.status = [];
    NE.Editor.rung = 0;
    NE.Editor.undo.length = 0;
    NE.Editor.redo.length = 0;
    NE.Editor.pending = null;
    NE.Net.frames.length = 0;
    NE.Net.selected = -1;
    NE.App.refreshAll();
    NE.App.showOutput(plcs[0].compiled.errors, plcs[0].compiled.warnings);
    NE.App.switchWs('pg');
    NE.saveProject();
  };

  /* ---------- 实验库 UI ---------- */
  NE.openLabs = function () {
    let h = `<div class="modal-h">实验库<button class="x" data-act="cancel">✕</button></div><div class="modal-b" style="max-height:64vh;overflow:auto">`;
    h += `<div class="hint" style="margin-bottom:10px">加载实验会替换当前工程（先导出备份）。每个实验都带完整程序和触摸屏画面。</div>`;
    NE.LABS.forEach(function (lab) {
      h += `<div style="border:1px solid var(--line2);border-radius:7px;padding:9px 11px;margin-bottom:8px">
        <div style="display:flex;align-items:center;gap:8px">
          <b style="font-size:12.5px">${NE.esc(lab.name)}</b>
          ${lab.multi ? '<span style="font-size:10px;background:var(--am-l);color:var(--am);padding:1px 6px;border-radius:3px">多设备</span>' : ''}
          <span class="sp"></span>
          <button class="btn sm primary" data-lab="${lab.id}">加载</button>
        </div>
        <div class="hint" style="margin-top:5px">${NE.esc(lab.desc)}</div>
        <div class="hint" style="margin-top:3px;color:var(--tx3)">知识点：${NE.esc((lab.points || []).join(' · '))}</div>
      </div>`;
    });
    h += `</div><div class="modal-f"><button class="btn" data-act="cancel">关闭</button></div>`;

    NE.dialog(h, function () {
      return true;    /* 加载按钮自己关对话框，其余按钮都应当正常关闭 */
    }, function (root) {
      root.querySelectorAll('[data-lab]').forEach(function (btn) {
        btn.onclick = function () {
          const lab = NE.LABS.find(function (x) { return x.id === btn.getAttribute('data-lab'); });
          if (!lab) return;
          document.getElementById('mask').classList.remove('on');
          NE.loadLab(lab);
          NE.toast('已加载：' + lab.name + '。下载并运行后即可操作', 'ok', 3000);
        };
      });
    });
  };

})(window.NE = window.NE || {});
