#!/bin/bash
# 编辑器交互测试：放置、编辑参数、并联、撤销、删除
cd "$(dirname "$0")" || exit 1
P="playwright-cli -s=ne"
URL="http://127.0.0.1:8765/NE_PLC.html"
q() { "$@" >/dev/null 2>&1; }
say() { echo "  → $1"; }
HIT='(function(r,c){var h=document.querySelector(".hit[data-r=\""+r+"\"][data-c=\""+c+"\"]");if(!h)return "no-hit";h.dispatchEvent(new MouseEvent("click",{bubbles:true}));return "ok";})'

q $P close
q $P open --browser=msedge "$URL"
sleep 1
q $P resize 1440 900
q $P eval 'localStorage.removeItem("ne-plc-project");location.reload()'
sleep 2
q $P eval 'document.getElementById("mask").classList.remove("on")'

echo "== 1. 放置常开触点到 (1,1) =="
q $P eval 'document.querySelectorAll("[data-tool]")[1].click()'
q $P eval "(function(){var h=document.querySelector('.hit[data-r=\"1\"][data-c=\"1\"]');h.dispatchEvent(new MouseEvent('click',{bubbles:true}));})()"
sleep 0.5
echo -n "  参数框: "
$P eval 'document.getElementById("mask").classList.contains("on")?"弹出":"未弹出"' 2>&1 | grep -A1 Result | tail -1
q $P eval 'document.getElementById("f_addr").value="I0.2"'
q $P eval 'document.querySelector("#modal [data-act=ok]").click()'
sleep 0.4
echo -n "  写入结果: "
$P eval 'JSON.stringify(NE.S.plcs[0].prog.main[0].cells["1,1"])' 2>&1 | grep -A1 Result | tail -1

echo "== 2. 撤销 / 重做 =="
q $P eval 'NE.Editor.undoAct()'
sleep 0.3
echo -n "  撤销后: "
$P eval 'String(NE.S.plcs[0].prog.main[0].cells["1,1"])' 2>&1 | grep -A1 Result | tail -1
q $P eval 'NE.Editor.redoAct()'
sleep 0.3
echo -n "  重做后: "
$P eval 'JSON.stringify(NE.S.plcs[0].prog.main[0].cells["1,1"])' 2>&1 | grep -A1 Result | tail -1

echo "== 3. 删除元件 (1,1) =="
$P eval '(function(){NE.Editor.cur={r:1,c:1};NE.Editor.delAt(1,1);return String(NE.S.plcs[0].prog.main[0].cells["1,1"]);})()' 2>&1 | grep -A1 Result | tail -1
sleep 0.3
echo -n "  删除后: "
$P eval 'String(NE.S.plcs[0].prog.main[0].cells["1,1"])' 2>&1 | grep -A1 Result | tail -1

# 分支测试用一个干净的串联网络，避免受前面插入/删除后的列位移影响
q $P eval '(function(){var p=NE.curPlc();var r=NE.newRung();NE.setCell(r,0,0,{id:"ba",t:"NO",addr:"I0.0"});NE.setCell(r,0,1,{id:"bb",t:"NO",addr:"I0.1"});NE.setCell(r,0,2,{id:"bc",t:"COIL",addr:"Q0.0"});r.h["0,0"]=true;r.h["0,1"]=true;p.prog.main=[r];NE.Editor.openTarget("main",0,0);NE.Editor.render();return "ok";})()'
sleep 0.3
q $P eval 'document.getElementById("mask")&&document.getElementById("mask").classList.remove("on")'

echo "== 4. 并联分支（选中 c0 的 I0.0）=="
$P eval '(function(){NE.Editor.pending=null;NE.Editor.cur={r:0,c:0};NE.Editor.branch();return document.getElementById("toast").textContent;})()' 2>&1 | grep -A1 Result | tail -1
sleep 0.4
echo -n "  分支结果: "
$P eval 'JSON.stringify({r1c0:!!NE.curPlc().prog.main[0].cells["1,0"],v:Object.keys(NE.curPlc().prog.main[0].v).sort()})' 2>&1 | grep -A1 Result | tail -1
q $P eval 'var m=document.getElementById("mask"); if(m) m.classList.remove("on")'


echo "== 5. 编译 =="
echo -n "  结果: "
$P eval 'JSON.stringify((function(){var r=NE.compileProgram(NE.S.plcs[0]);return {err:r.errors.map(function(e){return e.msg}),warn:r.warnings.length};})())' 2>&1 | grep -A1 Result | tail -1

q $P screenshot --filename=ui-07-edited.png
say "截图 ui-07-edited.png"

echo "== 6. 控制台 =="
$P console 2>&1 | grep -E "Total messages" | head -2

q $P close
echo "== 完成 =="
