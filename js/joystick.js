'use strict';

// 屏幕左下角的虚拟摇杆（仅摇杆模式显示）：
// 外圈是白色半透明大圆，内圈是黄色小圆。手指按在外圈内任意位置后，
// 内圈中心跟随手指（限制在外圈内），英雄朝「外圈圆心 → 内圈圆心」的方向以固定速度移动。
const Joystick = {
  active: false,
  touchId: null,
  centerX: 0,
  centerY: 0,
  knobX: 0,
  knobY: 0,
  // 单位方向向量（长度恒为 1），moving 为 false 时英雄不移动
  dx: 0,
  dy: 0,
  moving: false,

  OUTER_R: 80,
  KNOB_R: 34,
  // 圆心距屏幕左边 110px（外圈半径 80 + 30px 留白）
  MARGIN_X: 110,
  // 外圈下沿与武器栏顶边之间的间隙
  GAP: 12,
  // 量不到武器栏时的兜底值：圆心离底 210px（相当于 100px 高的武器栏 + 12px 间隙）
  FALLBACK_MARGIN_BOTTOM: 210,
  // 武器栏顶边离屏幕底部的距离，由 measure() 实测。
  // 武器栏尺寸随 --ui 缩放，固定值在矮屏上会算偏，所以每次都按实测值摆放
  barTopFromBottom: 0,
  // 死区：内圈离圆心不足外圈半径的 15% 时视为不动，避免手指抖动走位
  DEAD_ZONE: 0.15,
  // 手指稍微偏出外圈也能按住，命中判定多给 12px 容差
  HIT_PAD: 12,

  OUTER_FILL: 'rgba(255,255,255,.10)',
  OUTER_EDGE: 'rgba(255,255,255,.45)',
  KNOB_FILL: 'rgba(255,215,110,.85)',
  KNOB_EDGE: 'rgba(255,215,110,.95)',

  // 量武器栏顶边离屏幕底部的距离：武器栏按 --ui 缩放，固定值算不出它在矮屏上的位置。
  // 只读一次布局，在窗口尺寸变化与武器栏重建时调用，避免每帧读 DOM
  measure() {
    const bar = HUD.weaponBar;
    const rect = bar ? bar.getBoundingClientRect() : null;
    if (!rect || rect.height <= 0 || !Game.viewH) {
      this.barTopFromBottom = 0;
      return;
    }
    const fromBottom = Game.viewH - rect.top;
    this.barTopFromBottom = Math.max(0, fromBottom);
  },

  // 圆心随窗口高度变化；未按住时内圈停在圆心。
  // 竖坐标由武器栏实测位置反推：外圈下沿 = 武器栏顶边 - 间隙，所以摇杆始终贴在武器栏上方，
  // 屏幕再矮也不会浮在中间
  layout() {
    this.centerX = this.MARGIN_X;
    this.centerY = Game.viewH - (this.barTopFromBottom > 0
      ? this.barTopFromBottom + this.GAP + this.OUTER_R
      : this.FALLBACK_MARGIN_BOTTOM);
    if (!this.active) {
      this.knobX = this.centerX;
      this.knobY = this.centerY;
    }
  },

  hitTest(x, y) {
    this.layout();
    const dx = x - this.centerX;
    const dy = y - this.centerY;
    const r = this.OUTER_R + this.HIT_PAD;
    return dx * dx + dy * dy <= r * r;
  },

  start(id, x, y) {
    this.layout();
    this.active = true;
    this.touchId = id;
    this.knobX = x;
    this.knobY = y;
    this.updateVector();
  },

  // 返回 true 表示这次移动属于摇杆，调用方不应再当作其他手势处理
  move(id, x, y) {
    if (!this.active || this.touchId !== id) return false;
    this.knobX = x;
    this.knobY = y;
    this.updateVector();
    return true;
  },

  // 内圈中心被限制在外圈内，方向与死区都按「限制后」的位置计算
  updateVector() {
    let dx = this.knobX - this.centerX;
    let dy = this.knobY - this.centerY;
    const len = Math.hypot(dx, dy);

    if (len > this.OUTER_R) {
      dx = (dx / len) * this.OUTER_R;
      dy = (dy / len) * this.OUTER_R;
      this.knobX = this.centerX + dx;
      this.knobY = this.centerY + dy;
    }

    const dist = Math.min(len, this.OUTER_R);
    if (dist < this.OUTER_R * this.DEAD_ZONE) {
      this.dx = 0;
      this.dy = 0;
      this.moving = false;
      return;
    }

    this.dx = dx / dist;
    this.dy = dy / dist;
    this.moving = true;
  },

  // 返回 true 表示这根手指之前由摇杆接管
  end(id) {
    if (!this.active || this.touchId !== id) return false;
    this.reset();
    return true;
  },

  reset() {
    this.active = false;
    this.touchId = null;
    this.moving = false;
    this.dx = 0;
    this.dy = 0;
    this.knobX = this.centerX;
    this.knobY = this.centerY;
  },

  draw(ctx) {
    this.layout();

    ctx.save();

    ctx.beginPath();
    ctx.arc(this.centerX, this.centerY, this.OUTER_R, 0, Math.PI * 2);
    ctx.fillStyle = this.OUTER_FILL;
    ctx.fill();
    ctx.strokeStyle = this.OUTER_EDGE;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(this.knobX, this.knobY, this.KNOB_R, 0, Math.PI * 2);
    ctx.fillStyle = this.KNOB_FILL;
    ctx.fill();
    ctx.strokeStyle = this.KNOB_EDGE;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.restore();
  }
};