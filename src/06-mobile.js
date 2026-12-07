/* ============================================================
   06-mobile.js  手机 / 窄屏适配
   ------------------------------------------------------------
   ≤768px 时各工作区的左侧栏变成抽屉：
     · 编程  #ws-pg  .tree      （项目树 + 指令树）
     · 网络  #ws-net .net-side  （设备与网络）
     · 触摸屏 #ws-hmi .hmi-side （画面 / 元件库）
     · 报文  #ws-tr  .tr-list   （报文列表）
   行为：
     · 默认收起（CSS transform 移出屏幕）
     · 顶栏 ☰ 按钮呼出当前工作区的侧栏，点遮罩 / × / Esc 收起
     · "用完再收起"：点了侧栏里的条目（指令、项目树、画面、设备、
       报文行、模式/新建/添加按钮）或切换页签后自动收起
   桌面端（>768px）布局完全不受影响，#btnTree 隐藏，open() 有窄屏守卫。
   ============================================================ */
(function (NE) {
  'use strict';

  var MQ = window.matchMedia
    ? window.matchMedia('(max-width: 768px)')
    : null;

  /* 工作区 id → 侧栏选择器 */
  var DRAWERS = {
    pg: '#ws-pg .tree',
    net: '#ws-net .net-side',
    hmi: '#ws-hmi .hmi-side',
    tr: '#ws-tr .tr-list'
  };

  function narrow() {
    if (MQ) return !!MQ.matches;
    return window.innerWidth <= 768;
  }

  function maskEl() { return document.getElementById('treeMask'); }
  function btnEl() { return document.getElementById('btnTree'); }

  /* 当前显示的工作区（.ws.on），取不到时按编程处理 */
  function activeWs() {
    var el = document.querySelector('.ws.on');
    if (!el || !el.id) return 'pg';
    return el.id.replace(/^ws-/, '');
  }

  function drawerEl() {
    var sel = DRAWERS[activeWs()];
    return sel ? document.querySelector(sel) : null;
  }

  function eachDrawer(fn) {
    for (var k in DRAWERS) {
      if (!Object.prototype.hasOwnProperty.call(DRAWERS, k)) continue;
      var el = document.querySelector(DRAWERS[k]);
      if (el) fn(el);
    }
  }

  function anyOpen() {
    var open = false;
    eachDrawer(function (el) { if (el.classList.contains('open')) open = true; });
    return open;
  }

  function isOpen() {
    var t = drawerEl();
    return !!(t && t.classList.contains('open'));
  }

  function syncBtn() {
    var b = btnEl();
    if (b) b.setAttribute('aria-expanded', anyOpen() ? 'true' : 'false');
  }

  function openDrawer() {
    if (!narrow()) return; /* 桌面布局侧栏常驻，抽屉无意义 */
    var t = drawerEl(), m = maskEl();
    if (!t) return;
    eachDrawer(function (el) { el.classList.remove('open'); }); /* 一次只开一个 */
    t.classList.add('open');
    if (m) m.classList.add('on');
    syncBtn();
  }

  function closeDrawer() {
    eachDrawer(function (el) { el.classList.remove('open'); });
    var m = maskEl();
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

    /* 各侧栏标题里的 × 关闭钮 */
    ['btnTreeClose', 'btnNetClose', 'btnHmiClose', 'btnTrClose'].forEach(function (id) {
      var x = document.getElementById(id);
      if (x) x.addEventListener('click', closeDrawer);
    });

    /* Esc 收起（老浏览器没有 e.key，退回 keyCode） */
    document.addEventListener('keydown', function (e) {
      var k = e.key !== undefined ? e.key : e.keyCode;
      if (k === 'Escape' || k === 'Esc' || k === 27) closeDrawer();
    });

    /* 用完即收：委托到 document，不依赖各模块的内部实现 */
    document.addEventListener('click', function (ev) {
      if (!anyOpen()) return;
      var t = ev.target;
      if (!t || !t.closest) return;
      /* 编程：指令树单项 → 进入放置模式，抽屉收起，下一步点格子放置 */
      if (t.closest('.ins-i')) { closeDrawer(); return; }
      /* 编程项目树条目 / 触摸屏画面条目；右侧 × 删除按钮除外 */
      if (t.closest('.ti') && !t.closest('.ti-x')) { closeDrawer(); return; }
      /* 网络：设备卡上的「属性」「再加一台」 */
      if (t.closest('.dev-card [data-cfg]') || t.closest('.dev-card [data-addplc]')) { closeDrawer(); return; }
      /* 触摸屏：编辑/运行模式切换、新建画面、添加元件 */
      if (t.closest('#hmiPages [data-mode]') || t.closest('#hmiPages [data-add]') || t.closest('#addScr')) { closeDrawer(); return; }
      /* 报文：点某一帧 → 收起抽屉看右侧详情 */
      if (t.closest('.tr-row')) { closeDrawer(); return; }
      /* 切换工作区（状态表 / 网络 / 触摸屏 / 报文） */
      if (t.closest('#tabs button')) closeDrawer();
    }, true);

    /* 拉宽窗口回到桌面布局时收起，避免残留遮罩 */
    window.addEventListener('resize', function () {
      if (!narrow() && anyOpen()) closeDrawer();
    });

    NE.Mobile = {
      open: openDrawer,
      close: closeDrawer,
      toggle: toggleDrawer,
      isOpen: isOpen,
      anyOpen: anyOpen,
      narrow: narrow,
      activeWs: activeWs,
      drawerEl: drawerEl
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bind);
  } else {
    bind();
  }

})(window.NE = window.NE || {});
