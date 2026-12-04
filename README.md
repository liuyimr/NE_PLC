<h1 align="center">新易PLC沙盘 · NE_PLC</h1>

<p align="center">
  <b>西门子 S7-200 SMART 梯形图与触摸屏教学仿真器</b><br/>
  <span>NewE PLC Sandbox · 写梯形图、下载、运行、按触摸屏 —— 一台电脑把 PLC 的因果链走完。</span><br/>
  单文件、零安装、完全离线，面向职业院校 PLC 与触摸屏教学。
</p>

<p align="center">
  <b>简体中文</b> · <a href="README.en.md">English</a>
</p>

<p align="center">
  <a href="https://ne-plc-sandbox.app.workbuddy.host/?sharecode=54KXMA2YGD"><img src="https://img.shields.io/badge/在线使用-打开网页-brightgreen?style=flat-square" alt="Online"></a>
  <img src="https://img.shields.io/badge/版本-v1.0-blue?style=flat-square" alt="Version">
  <img src="https://img.shields.io/badge/单文件-离线可用-orange?style=flat-square" alt="Single File">
  <img src="https://img.shields.io/badge/指令-72%20种-blue" alt="Instructions">
  <img src="https://img.shields.io/badge/实验-12%20个-green" alt="Labs">
  <img src="https://img.shields.io/badge/多设备-4%20台%20PLC-blueviolet" alt="Multi PLC">
  <img src="https://img.shields.io/badge/license-MIT-yellow" alt="License">
</p>

> **只需要一个文件**：下载 [`NE_PLC.html`](NE_PLC.html)，双击打开，不用安装、不用联网。
> 源码、文档、构建脚本都在仓库里，是给维护者和老师改的；学生拿到那一个 HTML 就够。
>
> **不想下载？** [**▶ 在线直接使用**](https://ne-plc-sandbox.app.workbuddy.host/?sharecode=54KXMA2YGD) —— 打开浏览器就能画，适合临时上课或手机/平板演示。

---

## 为什么做这个

PLC 课的老问题：一台实训台三四十个学生轮着用，一节课摸不到两次；程序写错了，看不出是逻辑错还是接线错；触摸屏组态更是要排队。

**NE_PLC 把这套流程搬进浏览器**：左侧写梯形图，点下载，点运行，能流立刻变绿；切到触摸屏画面按按钮，PLC 的输出跟着动；再切到报文页，能看到触摸屏和 PLC 之间真实的 Modbus TCP 帧。

不用装博途，不用连 PLC，不用买触摸屏。双击一个 HTML 文件就能上课。

> 面向：职业院校电气自动化、机电一体化专业的 PLC 与触摸屏课程。
> 教学仿真工具，**不连接真实 PLC、触摸屏和串口**。

---

## 亮点

| 特性 | 说明 |
|---|---|
| **单文件交付** | 一个 335 KB 的 HTML，自带全部 CSS/JS/图标，拷到 U 盘就能用 |
| **Micro/WIN 式编辑** | 左侧项目树 + 指令树，点空格就地选元件，属性框内直接切换触点类型 |
| **能流可视化** | 运行态导线、触点、指令盒按 EN 能流变绿；监控刷新只改颜色不重建 DOM |
| **70+ 指令元件** | 位逻辑、定时器、计数器、传送、比较、整数/浮点运算、逻辑、移位、转换、程序控制、通讯 |
| **多设备通讯** | 最多 4 台 PLC，支持 GET/PUT、Modbus RTU 主从、Modbus TCP |
| **报文监视器** | RTU / TCP / S7 逐字节解析，标注每个字节是站号、功能码还是 CRC，请求与响应分开标注 |
| **触摸屏工作站** | 800×480 画布，9 类元件，变量绑定，按刷新周期真实轮询 |
| **12 个现成实验** | 启保停、正反转、星三角、交通灯、抢答器、GET/PUT、Modbus…… 一键加载 |
| **故障可复现** | IP 不同网段、站号错、波特率不一致，都会真的通讯失败 |
| **内置自检** | 83 条断言一键跑完，交付后也能验证没被改坏 |

---

## 截图

<table>
  <tr>
    <td width="50%"><img src="shots/programming.png" alt="编程界面"><br/><b>编程工作站 · 梯形图与在线监控</b></td>
    <td width="50%"><img src="shots/hmi.png" alt="触摸屏"><br/><b>触摸屏运行态</b></td>
  </tr>
  <tr>
    <td><img src="shots/trace.png" alt="报文监视"><br/><b>报文逐字节解析（请求 / 响应）</b></td>
    <td><img src="shots/labs.png" alt="实验库"><br/><b>12 个内置实验</b></td>
  </tr>
  <tr>
    <td colspan="2"><img src="shots/about.png" alt="About"><br/><b>关于 · 版本、作者、许可与教学资料位置</b></td>
  </tr>
</table>

---

## 30 秒上手

1. 双击 `NE_PLC.html`（推荐 Edge / Chrome）。
2. 默认工程里已经有一套「电机启保停」。点顶栏 **下载**，再点 **运行**。
3. 切到 **触摸屏** 页，点 **运行**，按住「启动」。
4. 回 **编程** 页，看能流变绿；切 **报文** 页，看 HMI 与 PLC 之间的 Modbus TCP 帧。
5. 想换实验：左栏 **实验库** → 选一个 → 加载 → 下载 → 运行。

完整教程见 **[使用说明.md](使用说明.md)** · English overview: **[README.en.md](README.en.md)**。

---

## 功能一览

### 编程与调试

- 网格式梯形图编辑器：常开 / 常闭 / 跳变触点、线圈、置位 / 复位、功能框
- **四种放置方式**：双击空格弹出插入面板；点工具栏「常开」再点格子；指令树单击后点格子；从指令树拖到格子
- **属性框切换类型**：触点在常开/常闭/上升沿/下降沿之间直接换，线圈在线圈/置位/复位之间换，定时器在 TON/TOF/TONR 之间换，地址不丢
- **比较触点**：和 Micro/WIN SMART 一样画成两竖中间写 `>=I`，操作数一上一下，占 1 格、可串可并；双击普通触点可直接换成比较触点
- **插入不覆盖**：在已有元件上放新元件，原元件及其右侧内容自动右移，新元件与右邻之间的导线自动补齐；要换指令就双击元件改类型（触点族含比较触点）
- **分支内插入**：只加宽这一条并联支路，右侧汇合点和主行自动让位，不会把主行元件带走
- **右键菜单**：插入 ▸ 触点/线圈/功能框、编辑、插入并联分支、插入/删除行、插入/删除网络、网络属性
- **网络标题与注释**：双击标题栏编辑，注释显示在标题下方单独一行，支持多行
- **子程序编辑**：项目树新建 SBR 后直接进入编辑，CALL 调用；每个 SBR 行可删除，删除前会检查 CALL 引用
- **扩展模块**：系统块里组态 EM0–EM5，可选 4 路模拟量输入（AE04）、4 路模拟量输出（AQ04）、8 路开关量输入（DE08）、8 路开关量输出（DR08）；地址按位置固定分配（EM0 从 I8.0 / AIW16 起，每位置 4 字节数字量 + 16 字节模拟量），编译会检查地址是否落在已组态模块的通道上
- 并联分支（Ctrl+↓）、网络上移/下移、撤销重做（40 步）、符号表、地址自动补全
- 编译检查：地址越界、定时器编号不匹配、功能框空间冲突、双线圈、空网络、**线圈右侧放元件**、**没有输出**、**元件未接到母线**、**跳转标号不存在**、**T/C 位做线圈**
- **编译错误点击定位**：点输出窗口的报错，自动跳到出错的网络
- **交叉引用**：按地址列出所有引用位置，点一行跳到对应网络
- **系统块**：扫描周期、V 区掉电保持范围、输入滤波、脉冲捕捉、停止时输出状态
- 下载 / 运行 / 停止，在线监控能流与操作数
- **RUN 模式下程序只读**，与 Micro/WIN 一致，避免"改了没生效"的误解
- **深浅主题**：顶栏月亮 / 太阳按钮一键切换，选择记在浏览器里，下次打开保持
- **工程导入导出**：顶栏「工程 ▾」下拉直接导出 / 导入 `.json`，换电脑或清缓存前先备份

### 指令集（70+ 元件）

| 类别 | 指令 |
|---|---|
| 位逻辑 | 常开、常闭、正 / 负跳变、取反（NOT）、线圈、置位、复位 |
| 定时器 | TON、TOF、TONR（T32–T63 / T0–T31 / T64–T255，按时基区分） |
| 计数器 | CTU、CTD |
| 传送 | MOV_B/W/DW/R、BLKMOV、SWAP |
| 比较 | 6 种运算符 × 4 种数据类型 |
| 整数运算 | 加减乘除（INT / DINT）、SQRT、INC、DEC |
| 浮点运算 | 加减乘除（REAL） |
| 逻辑运算 | AND / OR / XOR / INV（B / W / D） |
| 移位循环 | SHL / SHR / ROL / ROR（B / W / D） |
| 转换 | BTI、ITB、ITD、DTI、ROUND、TRUNC、DTR |
| 程序控制 | CALL、RET、END、JMP、LBL |
| 通讯 | GET、PUT、MBUS_INIT、MBUS_MSG、MBUS_SLAVE |

### 存储区

`I` `Q` `M` `V`（8192 字节）`SM` `S` `L` `T` `C` `AIW` `AQW` `AC`

支持位 / 字节 / 字 / 双字 / 实数寻址，全部大端字节序，与 S7 一致。

### 通信

- 以太网：S7 GET/PUT，跨 PLC 读写 V 区
- RS485：Modbus RTU 主站 / 从站
- Modbus TCP：触摸屏与 PLC 的通讯协议
- 报文监视器：逐字节字段解析 + 原始字节 + ASCII 视图

---

## 12 个内置实验

| # | 实验 | 知识点 |
|---|---|---|
| 1 | 电动机启保停 | 自锁、常开/常闭、停止按钮用常闭触点 |
| 2 | 两台电机顺序启动 | 触点串联、输出作使能 |
| 3 | 电动机正反转 | 双重互锁 |
| 4 | 星三角降压启动 | 定时器、切换死区、输出互锁 |
| 5 | 交通灯循环 | 定时器自复位、比较指令 |
| 6 | 液体混合罐 | 比较、定时器顺序、模拟量思维 |
| 7 | 传送带计数分拣 | CTU、计数器复位 |
| 8 | 三人抢答器 | 置位优先、互锁、多位复位 |
| 9 | 三台电机延时启动 | 定时器串联 |
| 10 | 两台 PLC 的 GET | S7 以太网、IP 与网段 |
| 11 | Modbus RTU 主从 | 站号、波特率、CRC |
| 12 | 触摸屏画面组态 | 变量绑定、刷新周期 |

### 配套教学资料

| 文件 | 内容 |
|---|---|
| [`docs/学生实验指导书.md`](docs/学生实验指导书.md) | 12 个实验的完整教材体例：目的、设备、知识准备、控制要求、I/O 分配、分步步骤、记录表、思考题 |
| [`docs/NE_PLC_实验手册_实验四至六.docx`](docs/NE_PLC_实验手册_实验四至六.docx) | 按中文教材版式排的 Word 手册（实验四至六），A4、宋体、页脚页码 |
| [`docs/设计方案.md`](docs/设计方案.md) | 架构、指令集取舍、能流算法、测试方案与逐版实施记录 |
| [`docs/tools/make_manual.py`](docs/tools/make_manual.py) | 把 pandoc 产出的 docx 按教材版式重排（需要 `python-docx`） |

---

## 边界

- **不连真实设备**：浏览器无法开 TCP 端口和串口。通讯是协议语义仿真——帧结构、寻址、超时、错误码真实，物理层虚拟。
- **不模拟接线**：没有端子排和导线。I/O 通过触摸屏按钮和状态表直接映射（对应"硬件配置可简化"）。
- **指令有简化**：CTUD、高速计数、中断、PID 暂未实现；定时器精度按扫描周期计算，不模拟 1ms 中断。
- **触摸屏是基础版**：没有动画、脚本、配方、报警，排版功能刻意保持简单。
- **一个网络一行输出**：线圈必须是本行最后一个元件，这是 Micro/WIN SMART 的规则，不是限制。

---

## 版本

### v1.0（首个公开版本）

- **单文件交付**：一个 HTML 装下梯形图编辑、编译下载、在线监控、触摸屏 HMI、多 PLC 通讯与报文监视
- **72 条指令、12 个内置实验**：启保停、正反转、星三角、交通灯、液体混合、计数分拣、抢答器、GET/PUT、Modbus
- **工程化**：83 条内核断言、五道 CI 校验、中英双 README、教学资料与 Word 手册
- 开发过程中的逐轮迭代记录见 [docs/设计方案.md](docs/设计方案.md) 第 13 章

---

## 源码与构建

```
NE_PLC/
├── NE_PLC.html          # 成品：单文件离线仿真器（发给学生这个就够）
├── README.md            # 中文说明
├── README.en.md         # English overview
├── CONTRIBUTING.md      # 开发约定与内核红线
├── LICENSE
├── 使用说明.md           # 教师/学生手册
├── newe_logo.png         # 品牌源图（已内嵌进单文件，运行时不加载）
├── docs/                # 教学资料与设计文档
│   ├── 学生实验指导书.md
│   ├── NE_PLC_实验手册_实验四至六.docx
│   ├── 设计方案.md
│   └── tools/make_manual.py
├── src/                 # 分模块源码（改这里，不要改产物）
│   ├── 00-shell.html    # 页面骨架与样式
│   ├── 10-core.js       # 存储区、寻址、扫描调度
│   ├── 20-isa.js        # 指令集
│   ├── 30-lad-model.js  # 梯形图模型与能流求值
│   ├── 40-lad-editor.js # 编辑器
│   ├── 50-net.js        # 网络与通讯
│   ├── 60-hmi.js        # 触摸屏
│   ├── 70-labs.js       # 实验库
│   ├── 95-selftest.js   # 83 条内核断言
│   └── 90-app.js        # 装配
├── scripts/check.js     # 提交校验（语法/清单/自检/产物/离线）
├── shots/               # README 截图
├── tests/               # 浏览器冒烟测试脚本
├── build.js             # 打包成单文件（无第三方依赖）
├── test-node.js         # 内核自检
├── package.json         # npm scripts，无依赖
├── serve.js             # 本地预览服务器
└── .github/             # CI 与 PR 模板
```

```bash
node build.js          # 生成 NE_PLC.html
node test-node.js      # 83 条内核断言
node scripts/check.js  # 提交前校验（等同 CI）
node serve.js          # http://127.0.0.1:8765/NE_PLC.html
```

改了 `src/` 必须重新构建再提交，CI 会核对 `NE_PLC.html` 是否与源码一致。

---

## 参与

这是教学工具，最需要的是**课堂反馈**：哪个操作学生找不到、哪个实验的指导书写得不够细、哪个现象和真机对不上。

- 提 Issue 时请带上：操作步骤、期望现象、实际现象、截图
- 改代码前读 **[CONTRIBUTING.md](CONTRIBUTING.md)**：里面写了内核红线、模块职责和 PR 流程
- 改代码：`src/` 分模块，`node build.js` 打包，`node scripts/check.js` 校验
- 加实验：在 `src/70-labs.js` 里按现有结构追加，`NE.LABS` 会自动出现在实验库
- CI 会跑语法、模块清单、83 条断言、产物一致性和离线检查；建议在仓库设置里开启分支保护，把 `verify` 设为必需检查

## 许可

MIT License · 新易科技工作室（NewE）· Liuyi <yimr@sohu.com>

完整文本见 [LICENSE](LICENSE)。

关键词：`plc` `s7-200-smart` `ladder-diagram` `hmi` `modbus` `simulator` `education` `offline-first` `single-file`
