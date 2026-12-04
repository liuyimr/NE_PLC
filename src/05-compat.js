/* ============================================================
   05-compat.js  兼容层（独立 script，先于主程序加载）
   ------------------------------------------------------------
   面向"旧电脑的旧浏览器"：
     1. 语法能力探测 —— 主程序用了 ES6 语法（模板字符串、let/const），
        Chromium 45 以下 / IE11 连解析都过不了。探测失败时给出
        明确的"浏览器过旧"提示，而不是一片空白。
     2. 常用 API polyfill —— Object.assign / padStart / includes /
        NodeList.forEach 等，老 Chromium（49~70）缺这几个。
     3. flex gap 自动降级 —— Chromium 84 才支持 flex 容器的 gap，
        老浏览器里间距会全部塌掉。这里用布局探测判断，不支持时
        自动给子元素补 margin（MutationObserver 跟随重渲染）。
   本文件必须保持 ES5 语法：无箭头函数、无 let/const、无模板字符串。
   ============================================================ */
(function () {
  'use strict';
  var C = window.NECompat = { syntax: false, flexGap: null };

  /* ---------- 1. 语法探测 ---------- */
  /* 模板字符串 + let/const 是主程序的最低语法门槛。 */
  try {
    new Function('let a=1;const b=2;var s=`v${a+b}`;return s;')();
    C.syntax = true;
  } catch (e) {
    C.syntax = false;
  }

  if (!C.syntax) {
    /* ES5 手写 DOM，不要依赖任何 CSS 变量 */
    function banner() {
      var d = document.createElement('div');
      d.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:99999;'
        + 'background:#b3352c;color:#fff;padding:12px 16px;font:14px/1.7 "Microsoft YaHei",sans-serif;';
      d.innerHTML = '当前浏览器版本过低，无法运行 新易PLC沙盘。'
        + '请使用较新的 Chrome、Edge、Firefox 或国产浏览器（极速模式）。'
        + '本工具是单文件离线程序，无需联网，复制到新浏览器打开即可。';
      document.body.appendChild(d);
    }
    if (document.body) banner(); else window.onload = banner;
    return; /* 过老的浏览器连 polyfill 都没意义 */
  }

  /* ---------- 2. polyfill ---------- */
  if (!Object.assign) {
    Object.assign = function (target) {
      if (target == null) throw new TypeError('Object.assign 目标不能为空');
      var to = Object(target);
      for (var i = 1; i < arguments.length; i++) {
        var src = arguments[i];
        if (src == null) continue;
        for (var k in src) {
          if (Object.prototype.hasOwnProperty.call(src, k)) to[k] = src[k];
        }
      }
      return to;
    };
  }

  if (!String.prototype.padStart) {
    String.prototype.padStart = function (len, pad) {
      var s = String(this);
      if (s.length >= len) return s;
      pad = pad === undefined ? ' ' : String(pad);
      while (s.length < len) s = pad + s;
      return s.slice(-len);
    };
  }

  if (!Array.prototype.includes) {
    Array.prototype.includes = function (x) { return this.indexOf(x) !== -1; };
  }
  if (!Array.prototype.find) {
    Array.prototype.find = function (fn, thisArg) {
      for (var i = 0; i < this.length; i++) {
        if (fn.call(thisArg, this[i], i, this)) return this[i];
      }
      return undefined;
    };
  }
  if (!Array.prototype.findIndex) {
    Array.prototype.findIndex = function (fn, thisArg) {
      for (var i = 0; i < this.length; i++) {
        if (fn.call(thisArg, this[i], i, this)) return i;
      }
      return -1;
    };
  }
  /* 老页面上大量 querySelectorAll(...).forEach —— Chromium 51 之前没有 */
  if (!window.NodeList || !NodeList.prototype.forEach) {
    if (window.NodeList) NodeList.prototype.forEach = Array.prototype.forEach;
  }
  if (!Math.trunc) {
    Math.trunc = function (x) { return x < 0 ? Math.ceil(x) : Math.floor(x); };
  }
  if (!Number.isInteger) {
    Number.isInteger = function (x) {
      return typeof x === 'number' && isFinite(x) && Math.floor(x) === x;
    };
  }
  if (!Element.prototype.closest) {
    Element.prototype.closest = function (sel) {
      var el = this;
      while (el && el.nodeType === 1) {
        if (el.matches(sel) || (el.msMatchesSelector && el.msMatchesSelector(sel))) return el;
        el = el.parentElement || el.parentNode;
      }
      return null;
    };
  }

  /* ---------- 3. flex gap 降级 ---------- */
  /* 布局探测：CSS.supports 会把"grid 支持 gap"误判为"flex 也支持"，
     必须真摆两个元素量距离。 */
  function probeFlexGap() {
    var d = document.createElement('div');
    d.style.cssText = 'position:absolute;visibility:hidden;display:flex;gap:7px;';
    var a = document.createElement('div'); a.style.width = '10px';
    var b = document.createElement('div'); b.style.width = '10px';
    d.appendChild(a); d.appendChild(b);
    document.body.appendChild(d);
    var ok = (b.offsetLeft - a.offsetLeft) >= 17; /* 10 宽 + 7 缝 */
    document.body.removeChild(d);
    return ok;
  }
  try { C.flexGap = probeFlexGap(); } catch (e) { C.flexGap = true; }

  if (C.flexGap === false) {
    /* 把 flex 容器的 gap 换算成子元素 margin。
       列缝 → 除首个子元素外加 margin-left；
       行缝 → 仅在 flex-wrap 且真的有多行时按行补 margin-top。 */
    function applyGapFix(root) {
      var els = (root || document).querySelectorAll('*');
      for (var i = 0; i < els.length; i++) {
        var el = els[i];
        if (el.nodeType !== 1) continue;
        var cs;
        try { cs = getComputedStyle(el); } catch (e) { continue; }
        var disp = cs.display;
        if (disp !== 'flex' && disp !== 'inline-flex' && disp !== '-webkit-flex'
            && disp !== '-webkit-inline-flex') continue;
        var cg = parseFloat(cs.columnGap) || 0;
        var rg = parseFloat(cs.rowGap) || 0;
        var kids = el.children;
        var minTop = null;
        var wrap = cs.flexWrap === 'wrap' || cs.flexWrap === 'wrap-reverse';
        if (wrap && rg > 0) {
          for (var w = 0; w < kids.length; w++) {
            var t = kids[w].offsetTop;
            if (minTop === null || t < minTop) minTop = t;
          }
        }
        for (var j = 0; j < kids.length; j++) {
          var k = kids[j];
          if (cg > 0) k.style.marginLeft = (j === 0 ? '0px' : cg + 'px');
          if (wrap && rg > 0 && minTop !== null) {
            k.style.marginTop = (kids[j].offsetTop === minTop ? '0px' : rg + 'px');
          }
        }
      }
    }

    var pending = false;
    function schedule() {
      if (pending) return;
      pending = true;
      setTimeout(function () {
        pending = false;
        try { applyGapFix(document); } catch (e) { }
      }, 250);
    }
    if (window.MutationObserver) {
      new MutationObserver(schedule).observe(document.documentElement,
        { childList: true, subtree: true });
    }
    schedule();

    /* 供测试直接调用 */
    C.applyGapFix = applyGapFix;
    C.probeFlexGap = probeFlexGap;
  }
})();
