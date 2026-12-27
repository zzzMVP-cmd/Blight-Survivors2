'use strict';

// 安卓原生层要用这个入口：MainActivity.onBackPressed 通过 evaluateJavascript 读
// Game.running / Game.paused，决定按返回键是「进暂停页」还是「退出游戏」。
// 注意 game.js 里顶层的 const Game 只存在于全局词法环境，不会自动成为 window 的属性，
// 原生那边写 window.Game 会一直是 undefined —— 那会让返回键一按就直接退出游戏。
window.Game = Game;

// 初始化入口：确定画布尺寸、构建开始页
window.addEventListener('DOMContentLoaded', () => {
  const canvas = document.getElementById('game');
  Game.init(canvas);

  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);
  window.addEventListener('orientationchange', resizeCanvas);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', resizeCanvas);

  Menu.init();
  Upgrade.init();
  Charge.init();

  // 初始化全部完成才关掉开机自检层：中途抛错时错误信息会留在屏幕上。
  // 关之前还要确认开始页真的画出来了，否则关掉自检层就是「一片纯黑、什么都看不到」
  if (bootLooksOk() && window.__BS2_HIDE_BOOT) window.__BS2_HIDE_BOOT();
});

// 开始页是否真的「在屏幕上」：光有尺寸不够，还要确认它没被推到视口之外。
// 旧版 WebView 不支持 inset 简写时，fixed 遮罩会退回文档流位置、跑到 100% 高画布的下方，
// 表现就是「启动提示一消失整屏纯黑、点屏幕也没反应」。这里先量位置，必要时用内联样式兜底铺满，
// 兜底也失败才保留自检层并把关键数据打到屏幕上。
function bootLooksOk() {
  const overlay = Menu.overlay;
  if (!overlay) {
    bootReport(null, '没有生成菜单元素');
    return false;
  }

  // 遮罩的底色只来自 css/style.css：取到 transparent 说明样式表没加载或被整段丢弃，
  // 这时文字会退回默认黑色，压在近黑背景上等于看不见，必须先报告而不是关掉自检层
  const bg = getComputedStyle(overlay).backgroundColor;
  if (bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)') {
    bootReport(null, '样式表未生效（css/style.css 没加载或整段被丢弃）');
    return false;
  }

  if (overlayVisible(overlay)) return true;

  // 兜底：直接写内联样式强制铺满（内联样式不受外部 CSS 解析结果影响）
  overlay.style.position = 'fixed';
  overlay.style.top = '0';
  overlay.style.right = '0';
  overlay.style.bottom = '0';
  overlay.style.left = '0';
  overlay.style.zIndex = '10';

  if (overlayVisible(overlay)) return true;

  bootReport(overlay.getBoundingClientRect(), '开始页不在屏幕上');
  return false;
}

function overlayVisible(overlay) {
  const rect = overlay.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  return rect.width >= vw * 0.5 && rect.height >= vh * 0.5 &&
    rect.top < vh && rect.bottom > 0 && rect.left < vw && rect.right > 0;
}

function bootReport(rect, reason) {
  if (!window.__BS2_BOOT_ERROR) return;
  const canvas = document.getElementById('game');
  const overlay = Menu.overlay;
  const style = overlay ? getComputedStyle(overlay) : null;

  window.__BS2_BOOT_ERROR(reason + '：' + (rect
    ? '尺寸 ' + Math.round(rect.width) + ' x ' + Math.round(rect.height) +
      '，位置 top=' + Math.round(rect.top) + ' left=' + Math.round(rect.left)
    : '无法测量'));
  window.__BS2_BOOT_ERROR('遮罩样式：position=' + (style ? style.position : '-') +
    ' top=' + (style ? style.top : '-') +
    ' z-index=' + (style ? style.zIndex : '-') +
    ' display=' + (style ? style.display : '-') +
    ' background=' + (style ? style.backgroundColor : '-'));
  window.__BS2_BOOT_ERROR('画布：' + canvas.width + ' x ' + canvas.height +
    '   CSS ' + canvas.style.width + ' x ' + canvas.style.height);
  window.__BS2_BOOT_ERROR('窗口：' + window.innerWidth + ' x ' + window.innerHeight +
    '   DPR：' + (window.devicePixelRatio || 1));
}

// 界面自动缩放：以 960×540 为设计基准，取宽 / 高两个方向里更紧的那个，
// 写进 CSS 变量 --ui，菜单、暂停页、选卡页的所有尺寸都乘它，矮屏（手机横屏）也不会超出屏幕
function fitUi() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const ui = Math.max(0.6, Math.min(1, Math.min(w / 960, h / 540)));
  document.documentElement.style.setProperty('--ui', ui.toFixed(3));
}

function resizeCanvas() {
  fitUi();

  const canvas = document.getElementById('game');
  const dpr = Math.min(window.devicePixelRatio || 1, Game.MAX_DPR);
  const w = window.innerWidth;
  const h = window.innerHeight;

  // 物理像素 = CSS 像素 × dpr，手机上文字与图标不再发糊；上限 2 兼顾性能
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';

  Game.viewW = w;
  Game.viewH = h;
  Game.dpr = dpr;

  if (Game.ctx) Game.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // 武器栏尺寸随 --ui 变化，摇杆要靠它的实测位置摆放，窗口一变就重新量
  if (typeof Joystick !== 'undefined') Joystick.measure();
}
