'use strict';

// 武器系统：剑的状态机（idle → aiming → swinging → cooldown）+ 剑气扇形效果
const Weapon = {
  state: 'idle',
  angle: 0,
  moveAngle: 0,
  target: null,
  targetAngle: 0,
  targetX: 0,
  targetY: 0,

  aimTimer: 0,
  swingTimer: 0,
  swingStartAngle: 0,
  cooldownTimer: 0,

  // 连续攻击：挥砍方向左右交替，连续攻击数决定一个循环内挥砍几次
  SWING_COUNT: 4,
  swingDir: -1,

  // 蓄力松手后补的那一刀携带的攻击次数（0 = 挥空，不造成伤害）
  chargedAttack: false,
  chargeCount: 0,

  arcs: [],

  SWORD_LENGTH: 40,
  // 剑柄长度（世界坐标像素）：图片总长按「剑身 + 剑柄」算，与旧矢量剑 0→50 的总长一致
  HANDLE_LENGTH: 10,
  ATTACK_RANGE: 120,
  ATTACK_INTERVAL: 2,
  // 瞄准 + 挥砍合计 0.20s = Upgrade.INTERVAL_CAP，保证攻速堆满后真实循环可达 0.2s。
  // 二者之和必须 ≤ INTERVAL_CAP，否则冷却会被 Math.max(0, …) 截成 0，名义间隔永远达不到。
  AIM_DURATION: 0.08,
  SWING_DURATION: 0.12,
  ARC_DURATION: 0.25,
  DAMAGE: 25,
  SWING_ANGLE: Math.PI / 2,
  TURN_SPEED: 2.5,

  // 局内武器（手上那把剑）的图片：默认朝右、左端为剑柄，按剑长等比缩放。
  // 图片还没加载完或文件缺失时，drawSword 会退回下面的矢量画法，不影响开局。
  swordImg: null,
  swordImgSrc: '',
  swordTint: null,

  init(heroData) {
    this.state = 'idle';
    this.angle = 0;
    this.moveAngle = 0;
    this.target = null;
    this.targetX = 0;
    this.targetY = 0;
    this.arcs = [];
    this.swingDir = -1;
    this.chargedAttack = false;
    this.chargeCount = 0;
    this.SWORD_LENGTH = heroData.swordLength || 40;
    this.swordImgSrc = heroData.swordImage || '';
    this.swordImg = null;
    this.swordTint = null;
    this.ATTACK_RANGE = heroData.attackRange || 120;
    this.ATTACK_INTERVAL = heroData.attackInterval || 0.8;
    this.DAMAGE = heroData.weaponDamage || 25;
    this.SWING_ANGLE = heroData.swingAngle || Math.PI / 2;
  },

  // 距离下一次攻击完成还需要的时间（用于蓄力条第 1 个长方形的到达时间）
  remainingInterval() {
    switch (this.state) {
      case 'aiming': return Math.max(0, this.aimTimer) + this.SWING_DURATION;
      case 'swinging': return Math.max(0, this.swingTimer);
      case 'cooldown': return Math.max(0, this.cooldownTimer) + this.AIM_DURATION + this.SWING_DURATION;
      default: return 0;
    }
  },

  // 蓄力松开：跳过瞄准与挥砍动画，立即按 angle 方向挥出，把 count 次攻击合并成一次结算。
  // 不再要求攻击范围内有目标——打空也算挥出（方向完全由玩家决定）。
  startChargedAttack(player, angle, count) {
    this.angle = angle;
    this.target = null;
    this.swingDir = -this.swingDir;

    this.pushArc(player, angle, count);

    this.chargedAttack = false;
    this.chargeCount = 0;
    this.state = 'cooldown';
    this.cooldownTimer = Math.max(0, this.ATTACK_INTERVAL - this.AIM_DURATION - this.SWING_DURATION);
  },

  update(dt, player, monsters) {
    for (let i = this.arcs.length - 1; i >= 0; i--) {
      this.arcs[i].timer -= dt;
      if (this.arcs[i].timer <= 0) this.arcs.splice(i, 1);
    }

    // 蓄力期间冻结攻击状态机：不挥砍、不推进攻击间隔
    if (Charge.holding) return;

    switch (this.state) {
      case 'idle': this.updateIdle(dt, player, monsters); break;
      case 'aiming': this.updateAiming(dt, player, monsters); break;
      case 'swinging': this.updateSwinging(dt, player, monsters); break;
      case 'cooldown': this.updateCooldown(dt, player, monsters); break;
    }
  },

  updateIdle(dt, player, monsters) {
    const target = this.findTarget(player, monsters);
    if (target) {
      this.target = target;
      this.targetAngle = Math.atan2(target.y - player.y, target.x - player.x);
      this.state = 'aiming';
      this.aimTimer = this.AIM_DURATION;
      return;
    }

    // 不在攻击间隔内时不做缓慢转向，直接对准移动方向
    this.angle = this.moveAngle;
  },

  turnToward(targetAngle, dt) {
    const diff = this.angleDiff(this.angle, targetAngle);
    const maxStep = this.TURN_SPEED * dt;
    if (Math.abs(diff) <= maxStep) this.angle = targetAngle;
    else this.angle += Math.sign(diff) * maxStep;
  },

  updateAiming(dt, player, monsters) {
    this.aimTimer -= dt;
    const progress = 1 - Math.max(0, this.aimTimer) / this.AIM_DURATION;

    if (this.target && this.target.hp > 0) {
      this.targetAngle = Math.atan2(this.target.y - player.y, this.target.x - player.x);
    }

    const diff = this.angleDiff(this.angle, this.targetAngle);
    this.angle += diff * Math.min(1, progress * 3);

    if (this.aimTimer <= 0) {
      this.angle = this.targetAngle;
      this.state = 'swinging';
      this.swingTimer = this.SWING_DURATION;
      this.swingStartAngle = this.angle - this.swingDir * (this.SWING_ANGLE / 2);
    }
  },

  updateSwinging(dt, player, monsters) {
    this.swingTimer -= dt;
    const progress = 1 - Math.max(0, this.swingTimer) / this.SWING_DURATION;
    this.angle = this.swingStartAngle + this.swingDir * progress * this.SWING_ANGLE;

    if (this.target && this.target.hp > 0) {
      this.targetX = this.target.x;
      this.targetY = this.target.y;
    }

    if (this.swingTimer <= 0) {
      const tx = this.targetX || player.x + Math.cos(this.targetAngle) * 60;
      const ty = this.targetY || player.y + Math.sin(this.targetAngle) * 60;
      const facingAngle = Math.atan2(ty - player.y, tx - player.x);

      this.pushArc(player, facingAngle, this.chargedAttack ? this.chargeCount : 0);

      // 连续攻击：下一刀反向挥出，形成 右→左 / 左→右 的交替循环
      this.swingDir = -this.swingDir;
      this.chargedAttack = false;
      this.chargeCount = 0;

      this.state = 'cooldown';
      this.cooldownTimer = Math.max(0, this.ATTACK_INTERVAL - this.AIM_DURATION - this.SWING_DURATION);
    }
  },

  // 生成一次剑气扇形判定。chargedCount > 0 表示这是蓄力合并攻击
  pushArc(player, facingAngle, chargedCount) {
    this.arcs.push({
      playerX: player.x,
      playerY: player.y,
      facingAngle: facingAngle,
      swingAngle: this.SWING_ANGLE,
      radius: this.ATTACK_RANGE,
      timer: this.ARC_DURATION,
      maxTimer: this.ARC_DURATION,
      hitSet: new Set(),
      charged: chargedCount > 0,
      chargeCount: chargedCount
    });
  },

  updateCooldown(dt, player, monsters) {
    this.cooldownTimer -= dt;

    this.turnToward(this.moveAngle, dt);

    if (this.cooldownTimer <= 0) {
      const target = this.findTarget(player, monsters);
      if (target) {
        this.target = target;
        this.targetAngle = Math.atan2(target.y - player.y, target.x - player.x);
        this.state = 'aiming';
        this.aimTimer = this.AIM_DURATION;
      } else {
        this.state = 'idle';
      }
    }
  },

  // 找最近的存活怪物。withRadius 为 true 时把怪物半径计入攻击距离，
  // 与 Attack.processWarrior 的扇形判定（reach = 攻击范围 + 怪物半径）保持一致
  findTarget(player, monsters, withRadius) {
    let nearest = null;
    let nearestDist2 = Infinity;
    const px = player.x;
    const py = player.y;
    for (const m of monsters) {
      if (m.hp <= 0) continue;
      const reach = this.ATTACK_RANGE + (withRadius ? m.radius : 0);
      const dx = m.x - px;
      const dy = m.y - py;
      const d2 = dx * dx + dy * dy;
      if (d2 < reach * reach && d2 < nearestDist2) {
        nearestDist2 = d2;
        nearest = m;
      }
    }
    return nearest;
  },

  setMoveAngle(dx, dy) {
    if (dx !== 0 || dy !== 0) {
      this.moveAngle = Math.atan2(dy, dx);
    }
  },

  normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  },

  angleDiff(from, to) {
    return this.normalizeAngle(to - from);
  },

  draw(ctx, player) {
    this.drawSword(ctx, player);
    this.drawArcs(ctx);
  },

  drawSword(ctx, player) {
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(this.angle);
    ctx.translate(0, player.r);

    const img = this.swordImage();
    if (img) {
      this.drawSwordImage(ctx, img);
    } else {
      this.drawSwordVector(ctx);
    }

    ctx.restore();
  },

  // 取武器图片：懒加载一次，没加载完（或文件缺失）时返回 null，由调用方退回矢量画法
  swordImage() {
    if (!this.swordImgSrc) return null;
    if (!this.swordImg) {
      const img = new Image();
      img.src = this.swordImgSrc;
      this.swordImg = img;
    }
    return this.swordImg.complete && this.swordImg.naturalWidth > 0 ? this.swordImg : null;
  },

  // 图片版剑：图片默认朝右、左端是剑柄，直接以 x=0 为左边界绘制，不需要额外旋转
  drawSwordImage(ctx, img) {
    const len = this.SWORD_LENGTH + this.HANDLE_LENGTH;
    const h = len * img.naturalHeight / img.naturalWidth;

    // 蓄力满：整把剑泛金光（沿用矢量版的外发光参数）
    const full = Charge.isFull();
    if (full) {
      ctx.shadowColor = '#ffd76e';
      ctx.shadowBlur = 16;
    }
    ctx.drawImage(img, 0, -h / 2, len, h);

    // 再把图片叠成金色剪影，保留原来「蓄力满时剑身变金」的观感
    if (full) {
      ctx.shadowBlur = 0;
      const tint = this.swordTintCanvas(img);
      if (tint) ctx.drawImage(tint, 0, -h / 2, len, h);
    }
  },

  // 金色剪影缓存：把图片整体染成蓄力色，逐帧只做一次 drawImage
  swordTintCanvas(img) {
    if (this.swordTint && this.swordTint.width === img.naturalWidth &&
        this.swordTint.height === img.naturalHeight) {
      return this.swordTint;
    }
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const g = canvas.getContext('2d');
    g.drawImage(img, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = '#ffe9a8';
    g.fillRect(0, 0, canvas.width, canvas.height);
    this.swordTint = canvas;
    return canvas;
  },

  // 矢量版剑：图片缺失时的兜底，保证任何时候都看得见武器
  drawSwordVector(ctx) {
    // 蓄力满：武器整体泛金光
    if (Charge.isFull()) {
      ctx.shadowColor = '#ffd76e';
      ctx.shadowBlur = 16;
    }

    ctx.fillStyle = '#6b3a1f';
    ctx.fillRect(0, -2.5, this.HANDLE_LENGTH, 5);

    ctx.fillStyle = '#888';
    ctx.fillRect(8.5, -6, 3, 12);

    const bladeLen = this.SWORD_LENGTH * 0.75;
    const tipLen = this.SWORD_LENGTH * 0.25;
    const bladeW = 3.5;

    ctx.fillStyle = Charge.isFull() ? '#ffe9a8' : '#d8d8d8';
    ctx.fillRect(this.HANDLE_LENGTH, -bladeW, bladeLen, bladeW * 2);

    ctx.beginPath();
    ctx.moveTo(this.HANDLE_LENGTH + bladeLen, -bladeW);
    ctx.lineTo(this.HANDLE_LENGTH + bladeLen + tipLen, 0);
    ctx.lineTo(this.HANDLE_LENGTH + bladeLen, bladeW);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1;
    ctx.strokeRect(this.HANDLE_LENGTH, -bladeW, bladeLen, bladeW * 2);

    ctx.beginPath();
    ctx.moveTo(this.HANDLE_LENGTH + bladeLen, -bladeW);
    ctx.lineTo(this.HANDLE_LENGTH + bladeLen + tipLen, 0);
    ctx.lineTo(this.HANDLE_LENGTH + bladeLen, bladeW);
    ctx.closePath();
    ctx.stroke();
  },

  drawArcs(ctx) {
    for (const arc of this.arcs) {
      const alpha = (arc.timer / arc.maxTimer) * 0.7;
      const halfSwing = arc.swingAngle / 2;

      ctx.save();

      ctx.fillStyle = 'rgba(100,220,255,' + alpha * 0.25 + ')';
      ctx.beginPath();
      ctx.moveTo(arc.playerX, arc.playerY);
      ctx.arc(arc.playerX, arc.playerY, arc.radius, arc.facingAngle - halfSwing, arc.facingAngle + halfSwing);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(100,220,255,' + alpha + ')';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(arc.playerX, arc.playerY, arc.radius, arc.facingAngle - halfSwing, arc.facingAngle + halfSwing);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(200,245,255,' + alpha * 0.6 + ')';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(arc.playerX, arc.playerY, arc.radius * 0.7, arc.facingAngle - halfSwing * 0.85, arc.facingAngle + halfSwing * 0.85);
      ctx.stroke();

      ctx.restore();
    }
  }
};