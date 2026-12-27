'use strict';

// 生成网页版发布包：先重新生成图标、再跑 build-www 生成 www/，最后把 www/ 压成一个 zip，
// 传到任意静态托管（GitHub Pages / Vercel / 对象存储）后，iPhone 用 Safari 打开即可游玩。
// zip 由本脚本手写（stored 方式，不依赖第三方库，Windows / macOS 都能跑）。

const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');

const root = path.join(__dirname, '..');
const www = path.join(root, 'www');
const release = path.join(root, 'release');

const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;

// 顺序不能反：图标要先写进 assets/icons，build-www 才会把它拷进 www/
childProcess.execSync('node "' + path.join(__dirname, 'gen-icons.js') + '"', { stdio: 'inherit' });
childProcess.execSync('node "' + path.join(__dirname, 'build-www.js') + '"', { stdio: 'inherit' });

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// 收集 www/ 下的所有文件与目录（路径统一用正斜杠，目录以 / 结尾）
function walk(dir, prefix) {
  const list = [];
  for (const name of fs.readdirSync(dir).sort()) {
    const full = path.join(dir, name);
    const rel = prefix ? prefix + '/' + name : name;
    if (fs.statSync(full).isDirectory()) {
      list.push({ name: rel + '/', dir: true });
      list.push(...walk(full, rel));
    } else {
      list.push({ name: rel, dir: false, data: fs.readFileSync(full) });
    }
  }
  return list;
}

const now = new Date();
const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();

const entries = walk(www, '');
const locals = [];
const centrals = [];
let offset = 0;

for (const e of entries) {
  const nameBuf = Buffer.from(e.name, 'utf8');
  const data = e.dir ? Buffer.alloc(0) : e.data;
  const crc = crc32(data);

  const local = Buffer.alloc(30 + nameBuf.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x0800, 6);
  local.writeUInt16LE(0, 8);
  local.writeUInt16LE(dosTime, 10);
  local.writeUInt16LE(dosDate, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameBuf.length, 26);
  local.writeUInt16LE(0, 28);
  nameBuf.copy(local, 30);

  locals.push(local, data);

  const central = Buffer.alloc(46 + nameBuf.length);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0x0800, 8);
  central.writeUInt16LE(0, 10);
  central.writeUInt16LE(dosTime, 12);
  central.writeUInt16LE(dosDate, 14);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(nameBuf.length, 28);
  central.writeUInt16LE(0, 30);
  central.writeUInt16LE(0, 32);
  central.writeUInt16LE(0, 34);
  central.writeUInt16LE(0, 36);
  central.writeUInt32LE(e.dir ? 0x10 : 0, 38);
  central.writeUInt32LE(offset, 42);
  nameBuf.copy(central, 46);

  centrals.push(central);
  offset += local.length + data.length;
}

const centralDir = Buffer.concat(centrals);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(0, 4);
end.writeUInt16LE(0, 6);
end.writeUInt16LE(entries.length, 8);
end.writeUInt16LE(entries.length, 10);
end.writeUInt32LE(centralDir.length, 12);
end.writeUInt32LE(offset, 16);
end.writeUInt16LE(0, 20);

fs.mkdirSync(release, { recursive: true });
const outFile = path.join(release, 'BlightSurvivors2_Web_v' + version + '.zip');
fs.writeFileSync(outFile, Buffer.concat([...locals, centralDir, end]));

const files = entries.filter((e) => !e.dir).length;
console.log('已生成 ' + path.relative(root, outFile) + '：' + files + ' 个文件，' +
  fs.statSync(outFile).size + ' 字节');