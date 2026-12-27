'use strict';

// 英雄定义。后续新增英雄时，往 HEROES 里追加并在 HERO_ORDER 登记即可。
const HEROES = {
  warrior: {
    key: 'warrior',
    name: '战士',
    image: 'assets/images/warrior.png',
    desc: '均衡近战英雄，生命值高，移速较慢',
    weapon: '破阵斩',
    weaponIcon: 'assets/images/warrior.png',
    swordImage: 'assets/images/sword_warrior.png',
    weaponCanCharge: true,
    weaponAugNames: { speed: '疾风', power: '裂石' },
    damageType: 'sharp',
    color: '#ffb84d',
    projColor: '#ffd76e',
    hp: 2400.0,
    speed: 190,
    weaponDamage: 25,
    attackRange: 120,
    attackInterval: 2,
    swordLength: 40,
    swingAngle: Math.PI / 2,
    recoveryLv: 0,
    critRate: 0,
    critComp: 0,
    weaponSpeedAug: 1,
    weaponPowerAug: 1,
    globalSpeedAug: 1,
    globalPowerAug: 1,
    displaySpeedAug: 1,
    displayPowerAug: 1,
    overflowDmgMult: 1,
    effectiveInterval: 2
  }
};

// 英雄展示顺序
const HERO_ORDER = ['warrior'];