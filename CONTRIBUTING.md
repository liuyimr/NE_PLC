# 参与开发

新易PLC沙盘（NE_PLC）是给职业院校 PLC 与触摸屏课程用的教学仿真器。最需要的贡献不是"功能更多"，而是**更贴近真实 Micro/WIN SMART 的操作**、**更准确的指令行为**、**更适合课堂的实验**。

## 三条硬规矩

1. **不要直接改 `NE_PLC.html`**。它是构建产物，下一次构建会被覆盖。所有改动都在 `src/` 里，然后 `node build.js`。
2. **不要引入第三方依赖、CDN、外链字体**。单文件离线是这个项目的前提。CI 会扫描产物里的外链。
3. **改内核必须带测试**。`src/95-selftest.js` 里的断言是防止别人改坏的唯一防线，新增或修改指令语义时，必须同时加断言。

## 本地跑起来

只需要 Node.js 16+，没有任何 npm 依赖。

```bash
node build.js        # 把 src/ 打包成 NE_PLC.html
node test-node.js    # 内核自检，不开浏览器
node scripts/check.js  # 提交前跑这个，等价于 CI
node serve.js        # 本地预览 http://127.0.0.1:8765/NE_PLC.html
```

也可以：

```bash
npm test        # = node test-node.js
npm run check   # = node scripts/check.js
npm run build
npm run serve
```

## 源码结构

| 文件 | 职责 | 改动风险 |
|---|---|---|
| `src/00-shell.html` | 页面骨架与全部 CSS | 低 |
| `src/10-core.js` | 存储区、地址解析、扫描调度、SM 标志 | **高** |
| `src/20-isa.js` | 指令实现与元件定义表 `ELDEF` | **高** |
| `src/30-lad-model.js` | 梯形图数据模型、编译检查、能流求值 | **高** |
| `src/40-lad-editor.js` | 编辑器、渲染、交互、快捷键 | 中 |
| `src/50-net.js` | 多 PLC、GET/PUT、Modbus、报文 | 中 |
| `src/60-hmi.js` | 触摸屏编辑与运行 | 中 |
| `src/70-labs.js` | 12 个内置实验的数据 | 低 |
| `src/95-selftest.js` | 内核断言 | 只增不减 |
| `src/90-app.js` | 装配、主循环、对话框、自检入口 | 中 |

打包顺序写在 `build.js` 的 `ORDER` 里。**新增模块必须同时登记到 `ORDER`**，否则 `scripts/check.js` 会报"模块清单不一致"。

## 内核红线

这几条不是风格偏好，是行为正确性。改之前先读懂，改之后跑测试。

### 1. 能流求值必须两遍

每个网络先按列推进算能流，再按列执行**所有**功能框。TON 在能流为 0 时也要执行（那是复位动作）。只跑一遍会出现"定时器断电不归零、计数器不复位"。

对应断言：A09、A10、A34。

### 2. 每个网络的行数不固定

`NE.rungRows(rung)` 取 `max(rows 字段, 实际元件最大行 + 1)`，上限 `NE.MAX_ROWS = 10`。
**不能只读 `rows` 字段**——新建网络默认 1 行，之后往第 2 行放元件时字段不会自动变。

### 3. 线圈是本行终点

`canPlace()` 在放置时拦截，`compileRung()` 在编译期兜底。两层都要保留：前者管交互，后者管旧工程与导入文件。

### 4. 指令盒按 EN 点亮，不按输出

TON 计时过程中输出为 0，但指令在执行。用输出判断会让正在计时的定时器看起来"没通电"。

### 5. 编译必须拦住"逻辑不完整"

没有输出的网络、悬空元件、以触点结束却没有汇合的行、跳转到不存在的标号，
都必须是**错误**而不是警告。判断"有输出"时要区分条件（触点、CMP、NOT）和
真正写结果的元件（线圈、置位/复位、写入型功能框）。

对应实现：`NE.elIsOutput()`、`NE.analyzeFlow()`、`compileRung()` 末尾的结构检查。

### 6. 运行中程序只读

`locked()` 拦在 `place / delAt / branch / openEditor / openNetProps` 这些入口。RUN 时改程序会让画面能流和实际执行的程序对不上。

### 7. 能流高亮只切 class，不重建 DOM

监控刷新走 `ED.updateFlow()`，编辑操作走 `ED.renderRung(idx)`（只重绘当前网络）。任何"为了省事重新 render 整个编辑区"的改动都会让点击重新变得时灵时不灵——这是最初版本的真实故障。

## 加一条指令

1. 在 `src/20-isa.js` 的 `BOX`（功能框）或触点/线圈分支里实现执行函数。
2. 在 `ELDEF` 里登记：`label`、`kind`、`w`（占几格）、`cat`（指令树分组）、参数。
3. 如果需要在属性框里编辑参数，在 `src/40-lad-editor.js` 的 `fieldDefs()` 里加字段。
4. 在 `src/95-selftest.js` 加至少一条断言，覆盖正常值和边界（越界、溢出、除零、类型转换）。
5. `node scripts/check.js` 全绿后提交。

## 加一个实验

在 `src/70-labs.js` 的 `NE.LABS` 数组里按现有结构追加：

- `id` 用 `L13`、`L14` 顺序编号
- `rungs` 用 `rg()` 构造，`[行, 列, 类型, 参数]`
- 有并联分支时显式写 `v` 连线，不要指望自动生成
- 加载后必须 `0 错误 0 警告`

实验的文字说明放在 `docs/学生实验指导书.md`，按"目的—设备—知识准备—控制要求—I/O 分配—步骤—记录—思考"的体例写。

## 提交与 PR

- 一个 PR 做一件事。修 bug 和加功能分开提。
- 提交信息用中文或英文都行，说清"改了什么、为什么"。
- PR 描述里勾选 `.github/pull_request_template.md` 的清单。
- CI 会跑 `node scripts/check.js`，包括：
  - 所有模块语法
  - 模块清单与 `build.js ORDER` 一致
  - 内核自检全部通过
  - `NE_PLC.html` 与 `src/` 一致（改了源码没重新构建会失败）
  - 产物无外部资源依赖
- **建议仓库开启分支保护**：Settings → Branches → Require status checks to pass before merging，勾选 `verify`。

## 教学资料

- `docs/学生实验指导书.md`：12 个实验的完整教材体例
- `docs/NE_PLC_实验手册_实验四至六.docx`：Word 版手册
- `docs/tools/make_manual.py`：把 pandoc 产出的 docx 按中文教材版式重排（需要 `python-docx`）

改完指导书如果要重新生成 Word：

```bash
cd docs
pandoc 学生实验指导书.md -o _base.docx --toc --toc-depth=2 -f markdown-smart
python tools/make_manual.py _base.docx "NE_PLC_实验手册_实验四至六.docx"
```

## 行为准则

课堂上用的东西，错了会教错学生。所以：

- 不确定的指令行为，先在 Issue 里问，不要凭印象实现
- 宁可标注"未实现"，不要写一个看起来能跑但语义不对的假实现
- 涉及安全的实验（互锁、星三角、急停），示例程序必须按真实规范写
