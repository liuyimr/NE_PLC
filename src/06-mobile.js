/* ============================================================
   06-mobile.js  手机 / 窄屏适配
   ------------------------------------------------------------
   ≤768px 时左侧栏（项目树 + 指令树）变成抽屉：
     · 默认收起（CSS transform 移出屏幕）
     · 顶栏 ☰ 按钮呼出，点遮罩 / × / Esc 收起
     · "用完再收起"：点了指令树单项、项目树条目或切换页签后自动收起
   桌面端（>768px）布局完全不受影响，#btnTree 隐藏。
   ============================================================ */
(function (NE) {
  'use strict';

  var MQ = window.matchMedia
    ? window.matchMedia('(max-width: 768px)')
    : null;

  function narrow() {
    if (MQ) return !!MQ.matches;
    return window.innerWidth <= 768;
  }

  function treeEl() { return document.querySelector('#ws-pg .tree'); }
  function maskEl() { return document.getElementById('treeMask'); }
  function btnEl() { return document.getElementById('btnTree'); }

  function isOpen() {
    var t = treeEl();
    return !!(t && t.classList.contains('open'));
  }

  function syncBtn() {
    var b = btnEl();
    if (b) b.setAttribute('aria-expanded', isOpen() ? 'true' : 'false');
  }

  function openDrawer() {
    if (!narrow()) return; /* 桌面布局侧栏常驻，抽屉无意义 */
    var t = treeEl(), m = maskEl();
    if (!t) return;
    t.classList.add('open');
    if (m) m.classList.add('on');
    syncBtn();
  }

  function closeDrawer() {
    var t = treeEl(), m = maskEl();
    if (!t) return;
    t.classList.remove('open');
    if (m) m.classList.remove('on');
    syncBtn();
  }

  function toggleDrawer() {
    if (isOpen()) closeDrawer(); else openDrawer();
  }

  function bind() {
    var b = btnEl();
    if (b) b.addEventListener('click', function (e) {
      e.stopPropagation();
      toggleDrawer();
    });

    var m = maskEl();
    if (m) m.addEventListener('click', closeDrawer);

    var x = document.getElementById('btnTreeClose');
    if (x) x.addEventListener('click', closeDrawer);

    /* Esc 收起（老浏览器没有 e.key，退回 keyCode） */
    document.addEventListener('keydown', function (e) {
      var k = e.key !== undefined ? e.key : e.keyCode;
      if (k === 'Escape' || k === 'Esc' || k === 27) closeDrawer();
    });

    /* 用完即收：委托到 document，不依赖各模块的内部实现 */
    document.addEventListener('click', function (ev) {
      if (!isOpen()) return;
      var t = ev.target;
      if (!t || !t.closest) return;
      /* 指令树单项：点一下进入放置模式，抽屉收起，下一步点格子放置 */
      if (t.closest('.ins-i')) { closeDrawer(); return; }
      /* 项目树条目：打开程序块 / 实验库等动作后收起；右侧 × 删除按钮除外 */
      if (t.closest('.ti') && !t.closest('.ti-x')) { closeDrawer(); return; }
      /* 切换到其它工作区（状态表 / 网络 / 触摸屏 / 报文） */
      if (t.closest('#tabs button')) closeDrawer();
    }, true);

    /* 拉宽窗口回到桌面布局时收起，避免残留遮罩 */
    window.addEventListener('resize', function () {
      if (!narrow() && isOpen()) closeDrawer();
    });

    NE.Mobile = {
      open: openDrawer,
      close: closeDrawer,
      toggle: toggleDrawer,
      isOpen: isOpen,
      narrow: narrow
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bind);
  } else {
    bind();
  }

})(window.NE = window.NE || {});
