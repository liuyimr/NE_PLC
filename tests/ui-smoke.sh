#!/bin/bash
# NE_PLC 界面冒烟测试：一次跑完打开、下载、运行、触摸屏操作、报文、状态表
cd "$(dirname "$0")" || exit 1
P="playwright-cli -s=ne"
URL="http://127.0.0.1:8765/NE_PLC.html"

q() { "$@" >/dev/null 2>&1; }
res() { echo "  → $1"; }

echo "== 1. 打开 =="
q $P close
q $P open --browser=msedge "$URL"
sleep 1
q $P resize 1440 900
q $P eval 'document.getElementById("mask").classList.remove("on")'
q $P screenshot --filename=ui-01-edit.png
res "截图 ui-01-edit.png"

echo "== 2. 编译 / 下载 / 运行 =="
q $P eval 'document.getElementById("btnCompile").click()'
sleep 0.3
q $P eval 'document.getElementById("btnDownload").click()'
sleep 0.5
q $P eval 'document.getElementById("btnRun").click()'
sleep 0.8
echo -n "  状态: "
$P eval 'JSON.stringify({state:NE.S.plcs[0].state,scan:NE.S.plcs[0].scanCount,runs:NE.S.plcs[0].compiled.errors.length})' 2>&1 | grep -A1 "Result" | tail -1
q $P screenshot --filename=ui-02-run.png
res "截图 ui-02-run.png"

echo "== 3. 触摸屏：启动 =="
q $P eval 'document.querySelector("[data-ws=hmi]").click()'
sleep 0.2
q $P eval 'document.querySelector("[data-mode=run]").click()'
sleep 0.5
q $P eval 'document.querySelector(".hmi-el[data-id=x2]").dispatchEvent(new MouseEvent("mousedown",{bubbles:true}))'
sleep 0.35
q $P eval 'document.querySelector(".hmi-el[data-id=x2]").dispatchEvent(new MouseEvent("mouseup",{bubbles:true}))'
sleep 0.35
echo -n "  Q0.0 应为 1: "
$P eval 'JSON.stringify({Q00:(NE.S.plcs[0].mem.Q[0]&1),I00:(NE.S.plcs[0].mem.I[0]&1),V:0})' 2>&1 | grep -A1 "Result" | tail -1
q $P screenshot --filename=ui-03-hmi-run.png
res "截图 ui-03-hmi-run.png"

echo "== 4. 回到编程页看能流 =="
q $P eval 'document.querySelector("[data-ws=pg]").click()'
sleep 0.5
q $P screenshot --filename=ui-03b-flow.png
res "截图 ui-03b-flow.png"
q $P eval 'document.querySelector("[data-ws=hmi]").click()'
sleep 0.2

echo "== 5. 触摸屏：停止 =="
q $P eval 'document.querySelector(".hmi-el[data-id=x3]").dispatchEvent(new MouseEvent("mousedown",{bubbles:true}))'
sleep 0.35
q $P eval 'document.querySelector(".hmi-el[data-id=x3]").dispatchEvent(new MouseEvent("mouseup",{bubbles:true}))'
sleep 0.35
echo -n "  Q0.0 应为 0: "
$P eval 'JSON.stringify({Q00:(NE.S.plcs[0].mem.Q[0]&1),I01:(NE.S.plcs[0].mem.I[0]>>1&1)})' 2>&1 | grep -A1 "Result" | tail -1

echo "== 5. 报文页 =="
q $P eval 'document.querySelector("[data-ws=tr]").click()'
sleep 0.4
echo -n "  帧数: "
$P eval 'JSON.stringify({frames:NE.Net.frames.length,last:NE.Net.frames.length?NE.Net.frames[NE.Net.frames.length-1].proto:"-"})' 2>&1 | grep -A1 "Result" | tail -1
q $P screenshot --filename=ui-04-trace.png
res "截图 ui-04-trace.png"

echo "== 6. 状态表 =="
q $P eval 'document.querySelector("[data-ws=st]").click()'
sleep 0.2
q $P eval 'document.getElementById("stAddAll").click()'
sleep 0.5
q $P screenshot --filename=ui-05-status.png
res "截图 ui-05-status.png"

echo "== 7. 网络页 =="
q $P eval 'document.querySelector("[data-ws=net]").click()'
sleep 0.6
q $P screenshot --filename=ui-06-net.png
res "截图 ui-06-net.png"

echo "== 8. 自检 =="
q $P eval 'document.querySelector("[data-ws=pg]").click()'
$P eval 'JSON.stringify(NE.runTests().filter(r=>!r.ok).map(r=>r.id+":"+r.msg))' 2>&1 | grep -A1 "Result" | tail -1

echo "== 9. 控制台错误 =="
$P console 2>&1 | grep -E "Total messages|Error" | head -5

q $P close
echo "== 完成 =="
