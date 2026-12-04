<h1 align="center">NewE PLC Sandbox · NE_PLC</h1>

<p align="center">
  <b>A single-file, fully offline S7-200 SMART ladder &amp; HMI teaching simulator</b><br/>
  Write a ladder program, download it, run it, press the HMI buttons — the whole PLC cause-and-effect chain on one laptop.
</p>

<p align="center">
  <a href="https://ne-plc-sandbox.app.workbuddy.host/?sharecode=54KXMA2YGD"><img src="https://img.shields.io/badge/try%20online-open%20in%20browser-brightgreen?style=flat-square" alt="Online"></a>
  <img src="https://img.shields.io/badge/version-v1.0-blue?style=flat-square" alt="Version">
  <img src="https://img.shields.io/badge/single--file-offline-orange?style=flat-square" alt="Single File">
  <img src="https://img.shields.io/badge/instructions-72-blue" alt="Instructions">
  <img src="https://img.shields.io/badge/labs-12-green" alt="Labs">
  <img src="https://img.shields.io/badge/PLCs-up%20to%204-blueviolet" alt="Multi PLC">
  <img src="https://img.shields.io/badge/license-MIT-yellow" alt="License">
</p>

<p align="center">
  <a href="README.md">简体中文</a> · <b>English</b>
</p>

> **You only need one file**: download [`NE_PLC.html`](NE_PLC.html), double-click it. No install, no network.
> The source, docs and build scripts in this repo are for maintainers and teachers; students only need that single HTML.
>
> **No download?** [**Try it online**](https://ne-plc-sandbox.app.workbuddy.host/?sharecode=54KXMA2YGD) — works in any modern browser.

---

## Why

In a typical PLC class, 30–40 students share one training bench. A program fails and nobody can tell whether it is the logic or the wiring. HMI configuration needs another queue.

**NE_PLC puts that workflow in a browser tab.** Draw a rung on the left, hit Download, hit Run, and the power flow turns green. Switch to the HMI screen, press a button, and the PLC output follows. Switch to the frame monitor and you can read the actual Modbus TCP bytes exchanged between the HMI and the PLC.

No TIA Portal, no physical PLC, no HMI purchase. One HTML file, double-click, teach.

> Target audience: vocational colleges teaching electrical automation and mechatronics.
> This is a teaching simulator. It **does not connect to real PLCs, HMIs, or serial ports**.

---

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="shots/programming.png" alt="Programming workstation"><br/><b>Ladder editor with live power-flow monitoring</b></td>
    <td width="50%"><img src="shots/hmi.png" alt="HMI"><br/><b>HMI runtime</b></td>
  </tr>
  <tr>
    <td><img src="shots/trace.png" alt="Frame monitor"><br/><b>Byte-level frame decoding (request / response)</b></td>
    <td><img src="shots/labs.png" alt="Lab library"><br/><b>12 built-in labs</b></td>
  </tr>
  <tr>
    <td colspan="2"><img src="shots/about.png" alt="About"><br/><b>About · version, author, license and teaching material</b></td>
  </tr>
</table>

---

## Highlights

| Feature | Notes |
|---|---|
| **Single file** | ~315 KB HTML with all CSS/JS/icons inlined; copy to a USB stick and go |
| **Micro/WIN-style editing** | Project tree + instruction tree on the left; double-click a cell to insert, switch contact types in the dialog without losing the address |
| **Insertion keeps wiring** | Inserting before an existing element shifts the rest right and reconnects the wire; inserting inside a parallel branch widens only that branch |
| **Expansion modules** | Configure EM0–EM5 in the System Block: 4-ch analog in (AE04), 4-ch analog out (AQ04), 8-ch digital in (DE08), 8-ch digital out (DR08). Addresses follow the fixed S7-200 SMART slot map (EM0 starts at I8.0 / AIW16, 4 digital bytes + 16 analog bytes per slot), and the compiler flags points outside the configured module |
| **Live power flow** | Wires, contacts and instruction boxes turn green at runtime; instruction boxes light on **EN**, not on output |
| **Light & dark theme** | One-click sun / moon toggle in the top bar; the choice is remembered by the browser |
| **Project export / import** | The **Project** menu in the top bar writes or reads one `.json` with programs, symbols, HMI screens and network settings |
| **72 instructions** | Bit logic, timers, counters, move, compare, integer/float math, logic, shift, conversion, program control, communication |
| **Multi-device** | Up to 4 PLCs, S7 GET/PUT, Modbus RTU master/slave, Modbus TCP |
| **Frame monitor** | Byte-level decoding of RTU / TCP / S7 frames, with request and response labelled separately |
| **HMI workstation** | 800×480 canvas, 9 widget types, variable binding, polling at a configurable refresh period |
| **12 ready-made labs** | Start/stop latch, forward/reverse, star-delta, traffic light, quiz buzzer, GET/PUT, Modbus, and more |
| **Reproducible faults** | Wrong subnet, wrong station number, mismatched baud rate — communication really fails, just like the real thing |
| **Built-in self-test** | 83 assertions, one click; also runs headless with `node test-node.js` |

---

## Quick start

1. Open `NE_PLC.html` in Edge or Chrome.
2. The default project already contains a motor start/stop latch. Click **Download**, then **Run**.
3. Switch to the **HMI** tab, click **Run**, then press and hold “Start”.
4. Go back to **Programming** and watch the power flow turn green. Switch to **Frames** to see Modbus TCP traffic.
5. To try another lab: **Lab library** → pick one → Load → Download → Run.

The complete manual (Chinese) is in [`使用说明.md`](使用说明.md).

---

## Instruction set

| Group | Instructions |
|---|---|
| Bit logic | NO, NC, rising/falling edge, NOT, coil, set, reset |
| Timers | TON, TOF, TONR (T32–T63 / T0–T31 / T64–T255 by time base) |
| Counters | CTU, CTD |
| Move | MOV_B/W/DW/R, BLKMOV, SWAP |
| Compare | 6 operators × 4 data types |
| Integer math | ADD/SUB/MUL/DIV (INT/DINT), SQRT, INC, DEC |
| Float math | ADD/SUB/MUL/DIV (REAL) |
| Logic | AND / OR / XOR / INV (B/W/D) |
| Shift | SHL / SHR / ROL / ROR (B/W/D) |
| Conversion | BTI, ITB, ITD, DTI, ROUND, TRUNC, DTR |
| Program control | CALL, RET, END, JMP, LBL |
| Communication | GET, PUT, MBUS_INIT, MBUS_MSG, MBUS_SLAVE |

Memory areas: `I` `Q` `M` `V` (8192 bytes) `SM` `S` `L` `T` `C` `AIW` `AQW` `AC`.
Bit / byte / word / dword / real addressing, all big-endian, consistent with S7.

---

## 12 built-in labs

| # | Lab | Key concept |
|---|---|---|
| 1 | Motor start/stop latch | Self-holding, NO/NC, stop button drawn as an NC contact |
| 2 | Sequential start of two motors | Contact series, output as enable |
| 3 | Forward / reverse | Double interlock |
| 4 | Star-delta reduced-voltage start | Timer, dead time, output interlock |
| 5 | Traffic light cycle | Timer self-reset, compare instructions |
| 6 | Liquid mixing tank | Compare, timer sequence, analog thinking |
| 7 | Conveyor counting & sorting | CTU, counter reset |
| 8 | Three-player quiz buzzer | Set priority, interlock, multi-bit reset |
| 9 | Delayed start of three motors | Timer cascade |
| 10 | GET between two PLCs | S7 Ethernet, IP and subnet |
| 11 | Modbus RTU master/slave | Station number, baud rate, CRC |
| 12 | HMI screen configuration | Variable binding, refresh period |

Teaching material for all 12 labs is in [`docs/学生实验指导书.md`](docs/学生实验指导书.md) (Chinese), with a Word workbook at [`docs/NE_PLC_实验手册_实验四至六.docx`](docs/NE_PLC_实验手册_实验四至六.docx).

---

## What this is not

- **No real device connection.** A browser cannot open raw TCP ports or serial ports. Communication is protocol-semantic simulation: frame layout, addressing, timeouts and error codes are real; the physical layer is virtual.
- **No wiring.** There are no terminals or cables. I/O is driven from HMI buttons and the status chart, matching the “hardware configuration may be simplified” goal.
- **Some instructions are simplified.** CTUD, high-speed counters, interrupts and PID are not implemented. Timer resolution follows the scan period; 1 ms interrupt behaviour is not simulated.
- **Basic HMI only.** No animation, scripting, recipes or alarms. Layout features are intentionally minimal.
- **One output per rung.** A coil must be the last element of its row — this is the Micro/WIN SMART rule, not an artificial limitation.

---

## Build from source

Requires Node.js 16+. There are **no npm dependencies**.

```bash
node build.js           # bundle src/ into NE_PLC.html
node test-node.js       # kernel self-test (no browser)
node scripts/check.js   # full pre-commit check, same as CI
node serve.js           # preview at http://127.0.0.1:8765/NE_PLC.html
```

Repository layout:

```
NE_PLC/
├── NE_PLC.html          # built single-file simulator (the thing you ship)
├── newe_logo.png         # brand source image (its data URI is embedded in the HTML)
├── src/                 # modular source
│   ├── 00-shell.html    # page skeleton + all CSS
│   ├── 10-core.js       # memory, addressing, scan scheduler
│   ├── 20-isa.js        # instruction set
│   ├── 30-lad-model.js  # ladder model, compile checks, power-flow evaluation
│   ├── 40-lad-editor.js # editor and interaction
│   ├── 50-net.js        # multi-PLC, GET/PUT, Modbus, frames
│   ├── 60-hmi.js        # HMI editor and runtime
│   ├── 70-labs.js       # 12 lab definitions
│   ├── 95-selftest.js   # kernel assertions
│   └── 90-app.js        # assembly, dialogs, main loop
├── scripts/check.js     # syntax + manifest + tests + dist freshness + offline check
├── docs/                # teaching material and design notes
├── shots/               # screenshots used by the READMEs
├── build.js
├── test-node.js
└── serve.js
```

`NE_PLC.html` is generated. Do not edit it by hand — edit `src/` and rebuild.

---

## Contributing

Read [`CONTRIBUTING.md`](CONTRIBUTING.md) (Chinese) before opening a PR. Short version:

- Edit `src/` only, then run `node build.js`.
- Run `node scripts/check.js`; CI runs the same script.
- Kernel changes (memory, instructions, ladder evaluation) must come with assertions in `src/95-selftest.js`.
- No third-party dependencies, CDNs or external fonts. The offline guarantee is enforced by CI.
- One PR, one topic.

CI verifies syntax, module manifest, all 83 kernel assertions, that `NE_PLC.html` matches `src/`, and that the bundle loads no external resources. Enable branch protection with the `verify` check required to make this mandatory.

---

## License

MIT License · NewE Technology Studio (新易科技工作室) · Liuyi <yimr@sohu.com>

See [LICENSE](LICENSE).

Keywords: `plc` `s7-200-smart` `ladder-diagram` `hmi` `modbus` `simulator` `education` `offline-first` `single-file`
