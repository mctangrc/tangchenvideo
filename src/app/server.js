'use strict';
require('./lib/compat');
/*
 * 视频聚合下载器 · 本地服务
 * 双击启动 → 打开浏览器界面 → 关掉页面 1 分钟后自动退出
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const net = require('./lib/net');
const sites = require('./lib/sites');
const dl = require('./lib/dl');
const searchers = require('./lib/search');
const { createConverter, VIDEO_EXT, AUDIO_EXT, IMAGE_EXT } = require('./lib/convert');
const { createEditor } = require('./lib/editor');

const APP_DIR = __dirname;
const ROOT = path.dirname(APP_DIR);
const WEB_DIR = path.join(APP_DIR, 'web');
const CONFIG = path.join(net.appDataDir(), 'config.json');
const UPDATE_SITE = (process.env.VIDEOHUB_UPDATE_URL || 'https://tangvidio.netlify.app').replace(/\/+$/, '');
const UPDATE_URL_DEFAULT = 'https://wwawp.lanzouu.com/b01jtmhd7a';
const UPDATE_PASSWORD_DEFAULT = 'i5k0';
const VERSION = '1.16.4';
const NODE_MAJOR = parseInt((process.versions.node || '0').split('.')[0], 10) || 0;
// 抖音搜索的签名库需要 Node 20+（Win7 兼容版用 Node 13，不支持）；
// 小红书搜索走 bws 网页网关，不依赖签名库，Node 13 也能用。
const PLATFORM_SEARCH = NODE_MAJOR >= 20;
const XHS_SEARCH = true;

// ── 配置 ──
function defaultSaveDir() {
  const home = os.homedir();
  for (const name of ['Videos', 'Downloads']) {
    const p = path.join(home, name);
    try { if (fs.statSync(p).isDirectory()) return path.join(p, 'VideoHub'); } catch (_) {}
  }
  return path.join(home, 'VideoHub');
}
let settings = { saveDir: defaultSaveDir(), concurrency: 3, biliCookie: '', douyinCookie: '', xhsCookie: '', proxy: '',
  theme: 'auto', accent: 'blue', autoOpenFolder: false, guideSeen: false,
  bgImage: '', liquidGlass: true };
try {
  const raw = JSON.parse(fs.readFileSync(CONFIG, 'utf8'));
  settings = { ...settings, ...raw };
} catch (_) {}
settings.bgImage = currentBgFile();
settings.liquidGlass = settings.liquidGlass !== false;
try { fs.mkdirSync(settings.saveDir, { recursive: true }); } catch (_) {}

// 当前保存的背景图片文件名（仅接受程序自己生成的 background.png / background.jpg）
function currentBgFile() {
  const f = String(settings.bgImage || '');
  if (!/^background\.(?:png|jpg)$/.test(f)) return '';
  try {
    const st = fs.statSync(path.join(net.appDataDir(), f));
    if (st.isFile()) return f;
  } catch (_) {}
  return '';
}

function saveSettings(patch) {
  settings = { ...settings, ...patch };
  settings.concurrency = Math.max(1, Math.min(8, parseInt(settings.concurrency, 10) || 3));
  if (!['light', 'dark', 'auto'].includes(settings.theme)) settings.theme = 'auto';
  if (!['blue', 'purple', 'green', 'orange', 'pink'].includes(settings.accent)) settings.accent = 'blue';
  settings.autoOpenFolder = !!settings.autoOpenFolder;
  settings.guideSeen = !!settings.guideSeen;
  settings.bgImage = currentBgFile();
  settings.liquidGlass = settings.liquidGlass !== false;
  if (!settings.saveDir) settings.saveDir = defaultSaveDir();
  try { fs.mkdirSync(settings.saveDir, { recursive: true }); } catch (_) {}
  try { fs.writeFileSync(CONFIG, JSON.stringify(settings, null, 2)); } catch (_) {}
}

function findTool(name) {
  const exe = process.platform === 'win32' ? name + '.exe' : name;
  for (const p of [path.join(ROOT, 'bin', exe), path.join(APP_DIR, 'bin', exe), path.join(ROOT, exe), path.join(APP_DIR, exe)]) {
    try { if (fs.statSync(p).isFile()) return p; } catch (_) {}
  }
  // PATH
  const dirs = (process.env.PATH || '').split(path.delimiter);
  for (const d of dirs) {
    const p = path.join(d, exe);
    try { if (fs.statSync(p).isFile()) return p; } catch (_) {}
  }
  return '';
}

let ffmpegPath, ytdlpPath;
function ffmpeg() { if (ffmpegPath === undefined) ffmpegPath = findTool('ffmpeg'); return ffmpegPath; }
function ytdlp() { if (ytdlpPath === undefined) ytdlpPath = findTool('yt-dlp'); return ytdlpPath; }

const cache = { bili: '', douyin: '' };
async function warmCookies() {
  try { cache.bili = await sites.biliCookie(settings); } catch (_) {}
  try { cache.douyin = await sites.douyinCookie(settings); } catch (_) {}
}

function cookiesFile() {
  if (!(settings.douyinCookie || '').trim() && !(settings.xhsCookie || '').trim()) return '';
  const lines = ['# Netscape HTTP Cookie File'];
  const write = (domain, raw) => {
    if (!(raw || '').trim()) return;
    for (const part of raw.split(';')) {
      const p = part.trim();
      const i = p.indexOf('=');
      if (i <= 0) continue;
      lines.push(`${domain}\tTRUE\t/\tFALSE\t4102444800\t${p.slice(0, i)}\t${p.slice(i + 1)}`);
    }
  };
  write('.douyin.com', settings.douyinCookie);
  write('.xiaohongshu.com', settings.xhsCookie);
  const f = path.join(net.appDataDir(), 'cookies.txt');
  try { fs.writeFileSync(f, lines.join('\n') + '\n'); return f; } catch (_) { return ''; }
}

// ── 下载记录（跨重启保留） ──
const HISTORY_FILE = path.join(net.appDataDir(), 'history.json');
const wrapperEvents = [];
let history = [];
try {
  const raw = JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf8'));
  if (Array.isArray(raw)) history = raw.slice(0, 200);
} catch (_) {}

let historyTimer = null;
function saveHistory() {
  clearTimeout(historyTimer);
  historyTimer = setTimeout(() => {
    try { fs.writeFileSync(HISTORY_FILE, JSON.stringify(history.slice(0, 200), null, 2)); } catch (_) {}
  }, 300);
  if (historyTimer.unref) historyTimer.unref();
}

function samePath(a, b) {
  let x = path.resolve(String(a || ''));
  let y = path.resolve(String(b || ''));
  if (process.platform === 'win32') { x = x.toLowerCase(); y = y.toLowerCase(); }
  return x === y;
}
function pathInside(parent, child) {
  let p = path.resolve(String(parent || ''));
  let c = path.resolve(String(child || ''));
  if (process.platform === 'win32') { p = p.toLowerCase(); c = c.toLowerCase(); }
  return c === p || c.indexOf(p.endsWith(path.sep) ? p : p + path.sep) === 0;
}
function canDeleteDownloaded(target) {
  const t = path.resolve(String(target || ''));
  if (!t) return false;
  const home = path.resolve(os.homedir());
  const save = path.resolve(settings.saveDir || '');
  const appRoot = path.resolve(ROOT);
  // 不允许删到主目录、下载目录、程序目录或它们的父目录
  if (pathInside(t, home)) return false;
  if (save && pathInside(t, save)) return false;
  if (pathInside(t, appRoot)) return false;
  if (pathInside(appRoot, t)) return false;
  return true;
}
function removeFileForce(p) {
  try {
    fs.unlinkSync(p);
  } catch (e) {
    if (e.code === 'EPERM' || e.code === 'EACCES') {
      try { fs.chmodSync(p, 0o666); } catch (_) {}
      fs.unlinkSync(p);
    } else {
      throw e;
    }
  }
}
function removePathRecursive(p) {
  let st;
  try { st = fs.lstatSync(p); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
  if (st.isDirectory()) {
    for (const name of fs.readdirSync(p)) removePathRecursive(path.join(p, name));
    fs.rmdirSync(p);
  } else {
    removeFileForce(p);
  }
}

function recordTask(t) {
  if (!t) return;
  const kind = (t.quality && t.quality.kind) || '';
  const rec = {
    id: t.id,
    title: (t.item && t.item.title) || '',
    site: (t.item && t.item.site) || '',
    author: (t.item && t.item.author) || '',
    pageUrl: (t.item && t.item.pageUrl) || '',
    kind,
    quality: (t.quality && t.quality.label) || '',
    state: t.state,
    msg: t.msg || '',
    out: t.out || '',
    size: t.state === 'done' && kind !== 'image' ? (t.total || 0) : 0,
    count: t.state === 'done' && kind === 'image' ? (t.total || 0) : 0,
    time: Date.now(),
  };
  history = [rec, ...history.filter((x) => x.id !== rec.id)].slice(0, 200);
  saveHistory();
  if (rec.state === 'done') {
    wrapperEvents.push({ id: rec.id, title: rec.title || '视频' });
    if (wrapperEvents.length > 20) wrapperEvents.splice(0, wrapperEvents.length - 20);
  }
  if (settings.autoOpenFolder && rec.state === 'done' && rec.out) {
    try { openPath(rec.out); } catch (_) {}
  }
}

const ctx = {
  getSettings: () => settings,
  ffmpeg, ytdlp, cookiesFile,
  biliCookieSync: () => cache.bili,
  douyinCookieSync: () => cache.douyin,
  onTaskEnd: recordTask,
};

const manager = new dl.Manager(ctx);
const converter = createConverter(ffmpeg);
const CONVERT_EXT = new Set([...VIDEO_EXT, ...AUDIO_EXT, ...IMAGE_EXT]);
const editor = createEditor(ffmpeg, () => settings);
let uninstalling = false;

// 预览流表：id -> {url, referer, cookie, kind}
const previews = new Map();
let previewSeq = 0;
function addPreview(entry) {
  const id = 'p' + (++previewSeq) + '-' + Date.now().toString(36);
  previews.set(id, entry);
  if (previews.size > 60) {
    const first = previews.keys().next().value;
    const old = previews.get(first);
    if (old && old.tempFile) { try { fs.unlinkSync(old.tempFile); } catch (_) {} }
    previews.delete(first);
  }
  return id;
}

function isHlsUrl(url) {
  return /\.m3u8(?:$|[?#])/i.test(String(url || ''));
}

function hlsToken(entry, url) {
  const key = String(url);
  let token = entry.hlsRev.get(key);
  if (token) return token;
  token = 't' + (++entry.hlsSeq);
  entry.hlsRev.set(key, token);
  entry.hlsUrls.set(token, key);
  return token;
}

function addHlsPreview(entry) {
  const id = addPreview({ url: entry.url, referer: entry.referer, cookie: entry.cookie, kind: 'hls' });
  const e = previews.get(id);
  e.id = id;
  e.hlsUrls = new Map();
  e.hlsRev = new Map();
  e.hlsSeq = 0;
  const token = hlsToken(e, entry.url);
  return { id, path: '/api/hls/' + id + '/u/' + token };
}

function rewriteHlsPlaylist(text, baseUrl, entry) {
  const toProxy = (raw) => {
    try {
      const abs = new URL(raw, baseUrl).toString();
      if (!/^https?:\/\//i.test(abs)) return raw;
      return '/api/hls/' + entry.id + '/u/' + hlsToken(entry, abs);
    } catch (_) { return raw; }
  };
  const lines = String(text || '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    if (line.trim().startsWith('#')) {
      lines[i] = line
        .replace(/URI="([^"]*)"/g, (m, raw) => 'URI="' + toProxy(raw) + '"')
        .replace(/URI='([^']*)'/g, (m, raw) => "URI='" + toProxy(raw) + "'");
    } else {
      lines[i] = toProxy(line.trim());
    }
  }
  return lines.join('\n');
}

async function proxyHls(req, res, entry, target) {
  const h = { 'User-Agent': net.UA_PC, Accept: '*/*' };
  if (entry.referer) h.Referer = entry.referer;
  if (entry.cookie) h.Cookie = entry.cookie;
  if (req.headers.range) h.Range = req.headers.range;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60000);
  let r;
  try {
    r = await fetch(target, { headers: h, signal: ctrl.signal, redirect: 'follow' });
  } catch (e) {
    clearTimeout(timer);
    return send(res, 502, 'upstream error', 'text/plain');
  }
  clearTimeout(timer);
  if (!r.ok && r.status !== 206) return send(res, r.status, 'upstream ' + r.status, 'text/plain');
  const ct = String(r.headers.get('content-type') || '').toLowerCase();
  if (/mpegurl|m3u8/.test(ct) || isHlsUrl(target)) {
    const text = await r.text().catch(() => '');
    if (!text.trim().startsWith('#EXTM3U')) return send(res, 502, 'bad playlist', 'text/plain');
    const out = rewriteHlsPlaylist(text, target, entry);
    res.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(out);
  }
  const out = {
    'Content-Type': r.headers.get('content-type') || 'video/mp2t',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
  };
  for (const k of ['content-length', 'content-range']) {
    const v = r.headers.get(k);
    if (v) out[k.replace(/^content-/, 'Content-')] = v;
  }
  res.writeHead(r.status, out);
  const reader = net.bodyReader(r);
  if (!reader) { try { res.end(); } catch (_) {} return; }
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!res.write(Buffer.from(value))) await new Promise((ok) => res.once('drain', ok));
    }
  } catch (_) {
  } finally {
    try { res.end(); } catch (_) {}
  }
}

// ── 解析入口 ──
async function resolveText(text) {
  text = String(text || '').trim();
  if (!text) throw new Error('请输入链接或关键词');
  if (/youtube\.com|youtu\.be/i.test(text)) {
    throw new Error('YouTube 支持已移除，请粘贴哔哩哔哩 / 抖音 / 快手 / 小红书的链接');
  }
  if (/yangshipin\.cn/i.test(text)) {
    throw new Error('央视频 App 的分享链接带加密，暂不支持直接下载；请粘贴央视网 cctv.com / cntv.cn 的链接');
  }

  const bv = sites.biliBvidOf(text);
  if (bv) return sites.biliDetail(bv, settings);

  if (sites.kuaishouLooksLike(text)) return sites.kuaishouResolve(text);

  if (sites.xhsLooksLike(text)) {
    try { return await sites.xhsResolve(text, settings); }
    catch (e) {
      if (ytdlp()) {
        const m = /(https?:\/\/[^\s，,]+)/.exec(text);
        if (m) { try { return await dl.ytdlpProbe(ctx, m[1]); } catch (_) {} }
      }
      throw e;
    }
  }

  if (sites.douyinLooksLike(text)) {
    try { return await sites.douyinResolve(text, settings); }
    catch (e) {
      if (ytdlp()) {
        const m = /(https?:\/\/[^\s，,]+)/.exec(text);
        if (m) { try { return await dl.ytdlpProbe(ctx, m[1]); } catch (_) {} }
      }
      throw e;
    }
  }

  const link = /(https?:\/\/[^\s，,。；;、]+)/.exec(text);
  if (!link) throw new Error('没识别出链接，试试直接搜索关键词');
  if (ytdlp()) {
    try { return await dl.ytdlpProbe(ctx, link[1]); } catch (_) {}
  }
  return imageItem(link[1]);
}

// 多行（多个链接）批量解析，返回 { items, errors }
async function runLimit(fns, limit) {
  const out = new Array(fns.length);
  let next = 0;
  const worker = async () => {
    for (;;) {
      const i = next++;
      if (i >= fns.length) return;
      out[i] = await fns[i]();
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, fns.length) }, worker));
  return out;
}

async function resolveTexts(text) {
  const lines = String(text || '').split(/[\r\n]+/).map((x) => x.trim()).filter(Boolean);
  const uniq = [...new Set(lines)].slice(0, 30);
  if (!uniq.length) throw new Error('请输入链接或关键词');
  if (uniq.length === 1)
    return { items: [await resolveText(uniq[0])], errors: [] };

  const jobs = uniq.map((line, i) => async () => {
    try { return { item: await resolveText(line) }; }
    catch (e) { return { error: `第 ${i + 1} 行：${e && e.message ? e.message : e}` }; }
  });
  const results = await runLimit(jobs, 4);
  const items = [];
  const errors = [];
  for (const r of results) {
    if (r.item) items.push(r.item);
    else if (r.error) errors.push(r.error);
  }
  return { items, errors };
}

async function imageItem(link) {
  const imgs = await sites.scanImages(link);
  if (!imgs.length) throw new Error('这个链接既不是视频，也没找到图片');
  let host = link.replace(/^https?:\/\//, '');
  host = host.split('/')[0];
  return {
    site: '网页图片', id: link, title: host + ' 的图片', author: link,
    cover: imgs[0], pageUrl: link, duration: -1, extra: '图片 ×' + imgs.length, desc: '',
  };
}

async function qualitiesFor(item) {
  if (item.site === '网页图片') {
    const imgs = await sites.scanImages(item.pageUrl);
    if (!imgs.length) throw new Error('这个页面里没找到图片');
    return [{ label: `全部图片 ×${imgs.length}`, kind: 'image', urls: imgs, ext: 'jpg' }];
  }
  return dl.resolveQualities(item, ctx);
}

// ── 检查网站更新 ──
function verParts(v) {
  return String(v || '').replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0);
}

function compareVersions(a, b) {
  const A = verParts(a), B = verParts(b);
  for (let i = 0; i < 3; i++) {
    const x = A[i] || 0, y = B[i] || 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

async function fetchTextWithTimeout(url, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) VideoHub-UpdateCheck/1.0',
        'Accept': 'application/json,text/html;q=0.9,*/*;q=0.8',
        'Cache-Control': 'no-cache',
      },
      signal: ctrl.signal,
    });
    const text = await r.text();
    return { ok: r.ok, text };
  } catch (_) {
    return { ok: false, text: '' };
  } finally {
    clearTimeout(timer);
  }
}

async function getSiteUpdate() {
  const base = UPDATE_SITE;
  let latest = '';
  let url = UPDATE_URL_DEFAULT;
  let password = UPDATE_PASSWORD_DEFAULT;

  const j = await fetchTextWithTimeout(base + '/version.json?t=' + Date.now(), 6000);
  if (j.ok && j.text) {
    try {
      const data = JSON.parse(j.text);
      if (data && data.version) {
        latest = String(data.version).trim();
        if (data.url) url = String(data.url).trim();
        if (data.password) password = String(data.password).trim();
      }
    } catch (_) {}
  }

  if (!latest) {
    const h = await fetchTextWithTimeout(base + '/?t=' + Date.now(), 6000);
    if (h.ok && h.text) {
      const meta = /<meta[^>]+name=["']app-version["'][^>]*content=["']([^"']+)["']/i.exec(h.text)
        || /<meta[^>]+content=["']([^"']+)["'][^>]*name=["']app-version["']/i.exec(h.text);
      if (meta) latest = meta[1].trim();
      if (!latest) {
        const vs = (h.text.match(/\bv(\d+\.\d+\.\d+)\b/g) || []).map((x) => x.slice(1));
        if (vs.length) {
          vs.sort(compareVersions);
          latest = vs[vs.length - 1];
        }
      }
    }
  }

  if (!latest) return null;
  latest = latest.replace(/^v/i, '');
  if (!/^https?:\/\//i.test(url)) url = UPDATE_URL_DEFAULT;
  if (!/^\d+(\.\d+){1,2}$/.test(latest)) return null;
  return { latest, url, password };
}

// ── HTTP ──
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };

function send(res, code, body, type) {
  res.writeHead(code, { 'Content-Type': type || 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}
const sendJSON = (res, obj) => send(res, 200, JSON.stringify(obj));

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 4 << 20) req.destroy(); });
    req.on('end', () => {
      try { resolve(data ? JSON.parse(data) : {}); } catch (e) { resolve({}); }
    });
  });
}

// 读取原始图片数据（背景图片，最大 20MB）
function readRawBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0, tooBig = false;
    req.on('data', (c) => {
      if (tooBig) return;
      size += c.length;
      if (size > limit) { tooBig = true; chunks.length = 0; return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (tooBig) reject(new Error('图片太大，请选择 20MB 以内的图片'));
      else resolve(Buffer.concat(chunks));
    });
    req.on('error', reject);
  });
}

function bgImageExt(buf) {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
      buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) return 'png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  return '';
}

let lastSeen = Date.now();
let lastBye = 0;

const server = http.createServer(async (req, res) => {
  lastSeen = Date.now();
  const u = new URL(req.url, 'http://127.0.0.1');
  const p = u.pathname;

  try {
    if (p.startsWith('/api/stream/')) {
      const id = p.slice('/api/stream/'.length);
      const entry = previews.get(id);
      if (!entry) return send(res, 404, 'expired', 'text/plain');
      return proxyStream(req, res, entry);
    }
    if (p.startsWith('/api/hls/')) {
      const m = /^\/api\/hls\/([^/]+)\/u\/([^/]+)$/.exec(p);
      if (!m) return send(res, 404, 'not found', 'text/plain');
      const entry = previews.get(m[1]);
      if (!entry || !entry.hlsUrls) return send(res, 404, 'expired', 'text/plain');
      const target = entry.hlsUrls.get(m[2]);
      if (!target) return send(res, 404, 'expired', 'text/plain');
      return proxyHls(req, res, entry, target);
    }
    if (p.startsWith('/api/edit/media/')) {
      const token = p.slice('/api/edit/media/'.length);
      const item = editor.getMedia(token);
      if (!item) return send(res, 404, 'expired', 'text/plain');
      try { return serveLocal(req, res, item.path); } catch (_) { return send(res, 404, 'not found', 'text/plain'); }
    }
    if (p === '/' || p.startsWith('/web/') === false && !p.startsWith('/api/')) {
      const rel = p === '/' ? 'index.html' : p.replace(/^\//, '');
      const file = path.join(WEB_DIR, rel);
      if (!file.startsWith(WEB_DIR)) return send(res, 403, 'forbidden', 'text/plain');
      try {
        const buf = fs.readFileSync(file);
        return send(res, 200, buf, MIME[path.extname(file)] || 'application/octet-stream');
      } catch (_) {
        return send(res, 404, 'not found', 'text/plain');
      }
    }

    switch (p) {
      case '/api/status':
        return sendJSON(res, {
          ok: true, version: VERSION, saveDir: settings.saveDir,
          concurrency: settings.concurrency, ffmpeg: ffmpeg() || '', ytdlp: ytdlp() || '',
          theme: settings.theme, accent: settings.accent, autoOpenFolder: settings.autoOpenFolder,
          guideSeen: !!settings.guideSeen,
          platformSearch: PLATFORM_SEARCH,
          douyinSearch: PLATFORM_SEARCH,
          xhsSearch: XHS_SEARCH,
          config: CONFIG,
        });

      case '/api/background': {
        if (req.method === 'GET') {
          const f = currentBgFile();
          if (!f) return send(res, 404, 'no background', 'text/plain');
          try {
            const buf = fs.readFileSync(path.join(net.appDataDir(), f));
            return send(res, 200, buf, f.endsWith('.png') ? 'image/png' : 'image/jpeg');
          } catch (_) {
            return send(res, 404, 'no background', 'text/plain');
          }
        }
        if (req.method === 'POST') {
          const buf = await readRawBody(req, 20 << 20);
          if (!buf.length) throw new Error('图片为空');
          const ext = bgImageExt(buf);
          if (!ext) throw new Error('只支持 PNG 或 JPG 图片');
          const dir = net.appDataDir();
          const name = 'background.' + ext;
          const target = path.join(dir, name);
          fs.writeFileSync(target, buf);
          for (const old of ['background.png', 'background.jpg']) {
            if (old !== name) { try { fs.unlinkSync(path.join(dir, old)); } catch (_) {} }
          }
          saveSettings({ bgImage: name });
          return sendJSON(res, { ok: true, file: name });
        }
        if (req.method === 'DELETE') {
          const dir = net.appDataDir();
          for (const f of ['background.png', 'background.jpg']) {
            try { fs.unlinkSync(path.join(dir, f)); } catch (_) {}
          }
          saveSettings({ bgImage: '' });
          return sendJSON(res, { ok: true });
        }
        return sendJSON(res, { ok: false, error: '不支持的请求' });
      }

      case '/api/settings': {
        if (req.method === 'GET') {
          return sendJSON(res, { ok: true, ...settings });
        }
        const body = await readBody(req);
        saveSettings({
          saveDir: String(body.saveDir || settings.saveDir).trim(),
          concurrency: parseInt(body.concurrency, 10) || 3,
          biliCookie: String(body.biliCookie || '').trim(),
          douyinCookie: String(body.douyinCookie || '').trim(),
          xhsCookie: String(body.xhsCookie || '').trim(),
          proxy: String(body.proxy || '').trim(),
          theme: String(body.theme || settings.theme || 'auto'),
          accent: String(body.accent || settings.accent || 'blue'),
          autoOpenFolder: !!body.autoOpenFolder,
          liquidGlass: body.liquidGlass === undefined ? settings.liquidGlass : !!body.liquidGlass,
        });
        warmCookies();
        return sendJSON(res, { ok: true, saveDir: settings.saveDir });
      }

      case '/api/guide': {
        if (req.method === 'POST') {
          const body = await readBody(req);
          saveSettings({ guideSeen: body.seen !== false });
        }
        return sendJSON(res, { ok: true, guideSeen: !!settings.guideSeen });
      }

      case '/api/settings/cookie': {
        const body = await readBody(req);
        const platform = String(body.platform || '');
        const cookie = String(body.cookie || '').replace(/[\r\n]+/g, ' ').trim();
        if (!cookie) return sendJSON(res, { ok: false, error: '没有读到 Cookie' });
        const patch = {};
        if (platform === 'bili') patch.biliCookie = cookie;
        else if (platform === 'douyin') patch.douyinCookie = cookie;
        else if (platform === 'xhs') patch.xhsCookie = cookie;
        else return sendJSON(res, { ok: false, error: '未知平台' });
        saveSettings(patch);
        warmCookies();
        return sendJSON(res, { ok: true });
      }

      case '/api/search': {
        const q = String(u.searchParams.get('q') || '').trim();
        const source = u.searchParams.get('source') || 'bili';
        if (!q) return sendJSON(res, { ok: true, items: [], errors: [] });
        if (source === 'yt') {
          return sendJSON(res, { ok: false, error: 'YouTube 搜索已移除；其它平台请粘贴链接下载' });
        }
        if (!PLATFORM_SEARCH && source === 'douyin') {
          return sendJSON(res, {
            ok: false,
            error: '当前为 Win7 兼容运行环境，抖音关键词搜索不可用；请粘贴抖音链接下载',
          });
        }
        const jobs = [];
        if (source === 'all' || source === 'bili') {
          jobs.push({ label: '哔哩哔哩', run: sites.biliSearch(q, 1, settings) });
        }
        if (PLATFORM_SEARCH && (source === 'douyin' || (source === 'all' && (settings.douyinCookie || '').trim()))) {
          jobs.push({ label: '抖音', run: searchers.douyinSearch(q, settings) });
        }
        if (XHS_SEARCH && (source === 'xhs' || source === 'all')) {
          jobs.push({ label: '小红书', run: searchers.xhsSearch(q, settings) });
        }
        if (!jobs.length) {
          return sendJSON(res, {
            ok: false,
            error: source === 'douyin'
              ? '抖音搜索需要先填登录 Cookie（在「我的」页填写）'
              : '没有可用的搜索源',
          });
        }
        const items = [];
        const errors = [];
        if (source === 'all') {
          if (!PLATFORM_SEARCH) errors.push('【抖音】当前运行环境不支持抖音关键词搜索，请粘贴链接下载');
          else if (!(settings.douyinCookie || '').trim()) errors.push('【抖音】填 Cookie 后才会参与搜索');
        }
        const results = await Promise.allSettled(jobs.map((j) => j.run));
        results.forEach((r, i) => {
          if (r.status === 'fulfilled') items.push(...(r.value || []));
          else {
            const reason = r.reason && r.reason.message ? r.reason.message : '搜索失败';
            errors.push('【' + jobs[i].label + '】' + reason);
          }
        });
        return sendJSON(res, { ok: true, items, errors });
      }

      case '/api/resolve': {
        const body = await readBody(req);
        const { items, errors } = await resolveTexts(body.text);
        if (!items.length) {
          const err = errors[0] || '没有解析出结果';
          return sendJSON(res, { ok: false, error: err, errors });
        }
        return sendJSON(res, { ok: true, item: items[0], items, errors });
      }

      case '/api/downloadBatch': {
        const body = await readBody(req);
        const list = Array.isArray(body.items) ? body.items.slice(0, 50) : [];
        if (!list.length) return sendJSON(res, { ok: false, error: '没有选中任何条目' });
        const ids = [];
        for (const entry of list) {
          const item = entry && entry.item ? entry.item : entry;
          if (!item || !item.title) continue;
          let quality = entry && entry.quality && entry.quality.kind ? entry.quality : {};
          if (!quality.kind && item.site === '网页图片') {
            try { quality = (await qualitiesFor(item))[0] || {}; } catch (_) {}
          }
          const t = manager.submit(item, quality);
          ids.push(t.id);
        }
        if (!ids.length) return sendJSON(res, { ok: false, error: '选中的条目无效' });
        return sendJSON(res, { ok: true, ids });
      }

      case '/api/qualities': {
        const body = await readBody(req);
        const qs = await qualitiesFor(body.item);
        return sendJSON(res, { ok: true, qualities: qs });
      }

      case '/api/download': {
        const body = await readBody(req);
        if (body.item.site === '网页图片' && (!body.quality || !body.quality.kind)) {
          body.quality = (await qualitiesFor(body.item))[0];
        }
        const t = manager.submit(body.item, body.quality || {});
        return sendJSON(res, { ok: true, id: t.id });
      }

      case '/api/tasks':
        return sendJSON(res, { ok: true, tasks: manager.list(), active: uninstalling ? 0 : manager.activeCount(), history: history.slice(0, 100) });

      case '/api/wrapper/poll': {
        const activeTasks = manager.list().filter((t) => !['done', 'fail', 'cancel'].includes(t.state));
        let known = 0;
        let sum = 0;
        for (const t of activeTasks) {
          if (t.total > 0) {
            sum += Math.max(0, Math.min(1, t.done / t.total)) * 100;
            known++;
          }
        }
        const percent = activeTasks.length ? (known ? Math.round(sum / activeTasks.length) : -1) : 0;
        const events = wrapperEvents.splice(0, 20);
        let body = 'active=' + activeTasks.length + '\npercent=' + percent + '\n';
        for (const e of events) body += 'event=' + String(e.title || '视频').replace(/[\r\n]+/g, ' ').slice(0, 200) + '\n';
        return send(res, 200, body, 'text/plain; charset=utf-8');
      }

      case '/api/history':
        return sendJSON(res, { ok: true, items: history.slice(0, 100) });

      case '/api/history/clear': {
        history = [];
        saveHistory();
        return sendJSON(res, { ok: true });
      }

      case '/api/history/remove': {
        const body = await readBody(req);
        history = history.filter((x) => x.id !== body.id);
        saveHistory();
        return sendJSON(res, { ok: true });
      }

      case '/api/history/delete-file': {
        const body = await readBody(req);
        const rec = history.find((x) => x.id === body.id);
        if (!rec) return sendJSON(res, { ok: false, error: '找不到这条下载记录' });
        if (rec.state !== 'done') return sendJSON(res, { ok: false, error: '这个任务还没完成，不能删除文件' });
        if (!rec.out) return sendJSON(res, { ok: false, error: '这条记录没有对应文件' });
        if (rec.fileDeleted) return sendJSON(res, { ok: true, message: '文件已经删除过了' });
        const target = path.resolve(String(rec.out));
        if (!canDeleteDownloaded(target)) return sendJSON(res, { ok: false, error: '这个位置不能删除' });
        let st;
        try {
          st = fs.lstatSync(target);
        } catch (e) {
          if (e.code === 'ENOENT') {
            for (const x of history) if (x.out && samePath(x.out, target)) x.fileDeleted = true;
            saveHistory();
            return sendJSON(res, { ok: true, message: '文件已经不在了，记录已标记为已删除' });
          }
          return sendJSON(res, { ok: false, error: '读取文件失败：' + (e.message || e) });
        }
        try {
          if (st.isDirectory()) removePathRecursive(target);
          else removeFileForce(target);
        } catch (e) {
          if (e.code === 'EBUSY' || e.code === 'EPERM' || e.code === 'EACCES') {
            return sendJSON(res, { ok: false, error: '删除失败：文件正在被占用或没有权限，先关闭正在打开它的程序再试' });
          }
          return sendJSON(res, { ok: false, error: '删除失败：' + (e.message || e) });
        }
        for (const x of history) if (x.out && samePath(x.out, target)) x.fileDeleted = true;
        saveHistory();
        return sendJSON(res, { ok: true, message: st.isDirectory() ? '文件夹已删除，下载记录保留' : '文件已删除，下载记录保留', folder: st.isDirectory() });
      }

      case '/api/cancel': {
        const body = await readBody(req);
        manager.cancel(body.id);
        return sendJSON(res, { ok: true });
      }

      case '/api/clear':
        manager.clearFinished();
        return sendJSON(res, { ok: true });

      case '/api/preview': {
        const body = await readBody(req);
        const item = body.item || {};
        const q = body.quality || {};
        if (body.transcode) {
          const tp = await makeTranscodedPreview(item, q);
          if (tp.error) throw new Error(tp.error);
          const id = addPreview({ localPath: tp.localPath, kind: 'video', tempFile: tp.localPath });
          return sendJSON(res, { ok: true, kind: 'video', url: '/api/stream/' + id, muxed: true, transcoded: true });
        }
        const plan = await buildPreview(item, q);
        if (plan.images) {
          return sendJSON(res, { ok: true, kind: 'image', images: plan.images.map((u) => addPreview({ url: u, referer: plan.referer, cookie: '', kind: 'image' })).map((id) => '/api/stream/' + id) });
        }
        if (!plan.url) throw new Error(plan.error || '这个清晰度没法预览');
        if (!plan.hls && q.kind === 'ytdlp' && /\.mpd(?:$|[?#])/i.test(plan.url)) {
          const tp = await makeTranscodedPreview(item, q);
          if (tp.error) throw new Error(tp.error);
          const id = addPreview({ localPath: tp.localPath, kind: 'video', tempFile: tp.localPath });
          return sendJSON(res, { ok: true, kind: 'video', url: '/api/stream/' + id, muxed: true, transcoded: true });
        }
        if (plan.hls) {
          const h = addHlsPreview({ url: plan.url, referer: plan.referer, cookie: plan.cookie });
          return sendJSON(res, { ok: true, kind: 'video', url: h.path, hls: true, muxed: !!plan.muxed });
        }
        const id = addPreview({ url: plan.url, referer: plan.referer, cookie: plan.cookie, kind: 'video' });
        return sendJSON(res, { ok: true, kind: 'video', url: '/api/stream/' + id, muxed: !!plan.muxed });
      }

      case '/api/file': {
        const target = String(u.searchParams.get('p') || '');
        const root = path.resolve(settings.saveDir || '');
        const abs = path.resolve(target);
        if (!root || !abs.startsWith(root)) return send(res, 403, 'forbidden', 'text/plain');
        try {
          const st = fs.statSync(abs);
          if (!st.isFile()) return send(res, 404, 'not file', 'text/plain');
          return proxyStream(req, res, { url: null, localPath: abs });
        } catch (e) {
          return send(res, 404, 'not found', 'text/plain');
        }
      }

      case '/api/imgscan': {
        const body = await readBody(req);
        const imgs = await sites.scanImages(body.url);
        return sendJSON(res, { ok: true, images: imgs });
      }

      case '/api/open': {
        const body = await readBody(req);
        openPath(String(body.path || settings.saveDir));
        return sendJSON(res, { ok: true });
      }

      case '/api/thumb': {
        const target = u.searchParams.get('u');
        if (!target) return send(res, 404, 'no url', 'text/plain');
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 15000);
        try {
          const r = await fetch(target, {
            headers: { 'User-Agent': net.UA_PC, Referer: refererOf(target) },
            signal: ctrl.signal,
          });
          if (!r.ok) return send(res, 404, 'fail', 'text/plain');
          const buf = Buffer.from(await r.arrayBuffer());
          return send(res, 200, buf, r.headers.get('content-type') || 'image/jpeg');
        } catch (e) {
          return send(res, 404, 'fail', 'text/plain');
        } finally {
          clearTimeout(timer);
        }
      }

      case '/api/convert/sources': {
        const items = [];
        for (const rec of history) {
          if (!rec || rec.state !== 'done' || rec.fileDeleted || !rec.out) continue;
          let st;
          try { st = fs.statSync(rec.out); } catch (_) { continue; }
          if (st.isDirectory()) {
            let names;
            try { names = fs.readdirSync(rec.out); } catch (_) { continue; }
            names.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
            for (const name of names) {
              if (name.startsWith('.')) continue;
              if (!CONVERT_EXT.has(path.extname(name).slice(1).toLowerCase())) continue;
              const fp = path.join(rec.out, name);
              let fst;
              try { fst = fs.statSync(fp); } catch (_) { continue; }
              if (!fst.isFile()) continue;
              items.push({
                path: fp, name, title: rec.title || name, site: rec.site || '',
                kind: rec.kind || '', time: rec.time || 0, size: fst.size, recordId: rec.id || '',
              });
              if (items.length >= 200) break;
            }
          } else if (st.isFile()) {
            items.push({
              path: rec.out, name: path.basename(rec.out), title: rec.title || path.basename(rec.out),
              site: rec.site || '', kind: rec.kind || '', time: rec.time || 0, size: st.size, recordId: rec.id || '',
            });
          }
          if (items.length >= 200) break;
        }
        return sendJSON(res, { ok: true, items: items.slice(0, 200) });
      }

      case '/api/convert/info': {
        const body = await readBody(req);
        const info = await converter.inspect(String(body.path || ''));
        return sendJSON(res, { ok: true, ...info });
      }

      case '/api/convert': {
        const body = await readBody(req);
        const job = await converter.start({
          path: String(body.path || ''),
          format: String(body.format || ''),
          mode: String(body.mode || 'save'),
        });
        return sendJSON(res, { ok: true, id: job.id, name: job.name, out: job.out });
      }

      case '/api/convert/status': {
        const id = u.searchParams.get('id') || '';
        const job = converter.status(id);
        if (!job) return sendJSON(res, { ok: false, error: '转换任务不存在或已过期' });
        return sendJSON(res, { ok: true, ...job });
      }

      case '/api/edit/probe': {
        const body = await readBody(req);
        const paths = Array.isArray(body.paths) ? body.paths : (body.path ? [body.path] : []);
        const result = await editor.probe(paths);
        return sendJSON(res, { ok: true, ...result });
      }

      case '/api/edit/start': {
        const body = await readBody(req);
        const job = await editor.start(body.project, { preview: !!body.preview });
        return sendJSON(res, { ok: true, id: job.id, preview: !!job.preview });
      }

      case '/api/edit/draft': {
        if (req.method === 'GET') {
          const r = await editor.loadDraft();
          return sendJSON(res, { ok: true, draft: r.draft, selected: r.selected || 0, warnings: r.warnings || [] });
        }
        const body = await readBody(req);
        editor.saveDraft(body.project, body.selected);
        return sendJSON(res, { ok: true });
      }

      case '/api/edit/draft/clear': {
        editor.clearDraft();
        return sendJSON(res, { ok: true });
      }

      case '/api/edit/status': {
        const id = u.searchParams.get('id') || '';
        const job = editor.status(id);
        if (!job) return sendJSON(res, { ok: false, error: '剪辑任务不存在或已过期' });
        return sendJSON(res, { ok: true, ...job });
      }

      case '/api/edit/records':
        return sendJSON(res, { ok: true, items: editor.records() });

      case '/api/check-update': {
        const info = await getSiteUpdate();
        if (!info) return sendJSON(res, { ok: false, error: '无法获取更新信息' });
        return sendJSON(res, {
          ok: true,
          current: VERSION,
          latest: info.latest,
          hasUpdate: compareVersions(info.latest, VERSION) > 0,
          url: info.url,
          password: info.password,
          site: UPDATE_SITE,
        });
      }

      case '/api/uninstall': {
        const uninstaller = path.join(ROOT, 'uninstall.exe');
        let installed = false;
        try { installed = fs.statSync(uninstaller).isFile(); } catch (_) {}
        if (!installed) {
          return sendJSON(res, {
            ok: true, installed: false, folder: ROOT,
            message: '便携版没有卸载程序：直接删除程序文件夹即可（下载的视频和设置文件不会被删）',
          });
        }
        uninstalling = true;
        try {
          const child = spawn(uninstaller, [], { detached: true, stdio: 'ignore' });
          child.on('error', () => {});
          child.unref();
        } catch (e) {
          uninstalling = false;
          return sendJSON(res, { ok: false, error: '启动卸载程序失败：' + (e && e.message ? e.message : e) });
        }
        sendJSON(res, { ok: true, installed: true });
        setTimeout(() => process.exit(0), 2500);
        return;
      }

      case '/api/bye':
        lastBye = Date.now();
        return sendJSON(res, { ok: true });

      case '/api/quit':
        sendJSON(res, { ok: true });
        setTimeout(() => process.exit(0), 200);
        return;

      default:
        return send(res, 404, 'not found', 'text/plain');
    }
  } catch (e) {
    return sendJSON(res, { ok: false, error: e && e.message ? e.message : String(e) });
  }
});

async function proxyStream(req, res, entry) {
  if (entry.localPath) return serveLocal(req, res, entry.localPath);
  const h = { 'User-Agent': net.UA_PC, Accept: '*/*' };
  if (entry.referer) h.Referer = entry.referer;
  if (entry.cookie) h.Cookie = entry.cookie;
  if (req.headers.range) h.Range = req.headers.range;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60000);
  let r;
  try {
    r = await fetch(entry.url, { headers: h, signal: ctrl.signal, redirect: 'follow' });
  } catch (e) {
    clearTimeout(timer);
    return send(res, 502, 'upstream error', 'text/plain');
  }
  clearTimeout(timer);
  if (!r.ok && r.status !== 206) return send(res, r.status, 'upstream ' + r.status, 'text/plain');
  const out = {
    'Content-Type': r.headers.get('content-type') || 'video/mp4',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
  };
  for (const k of ['content-length', 'content-range']) {
    const v = r.headers.get(k);
    if (v) out[k.replace(/^content-/, 'Content-')] = v;
  }
  res.writeHead(r.status, out);
  const reader = net.bodyReader(r);
  if (!reader) { try { res.end(); } catch (_) {} return; }
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!res.write(Buffer.from(value))) await new Promise((ok) => res.once('drain', ok));
    }
  } catch (_) {
    // 前端拖动进度时会主动断开
  } finally {
    try { res.end(); } catch (_) {}
  }
}

function serveLocal(req, res, file) {
  const st = fs.statSync(file);
  const total = st.size;
  const ext = path.extname(file).toLowerCase();
  const types = {
    '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm',
    '.mkv': 'video/x-matroska', '.avi': 'video/x-msvideo', '.flv': 'video/x-flv',
    '.wmv': 'video/x-ms-wmv', '.ts': 'video/mp2t', '.mpg': 'video/mpeg', '.mpeg': 'video/mpeg',
    '.3gp': 'video/3gpp', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
    '.flac': 'audio/flac', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.opus': 'audio/ogg',
    '.wma': 'audio/x-ms-wma', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
    '.webp': 'image/webp', '.bmp': 'image/bmp', '.gif': 'image/gif', '.tif': 'image/tiff', '.tiff': 'image/tiff',
  };
  const type = types[ext] || 'application/octet-stream';
  const range = req.headers.range;
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    let start = m && m[1] ? parseInt(m[1], 10) : 0;
    let end = m && m[2] ? parseInt(m[2], 10) : total - 1;
    if (end >= total) end = total - 1;
    res.writeHead(206, {
      'Content-Type': type, 'Accept-Ranges': 'bytes',
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'Content-Length': end - start + 1,
    });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(file, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': total });
  if (req.method === 'HEAD') { res.end(); return; }
  fs.createReadStream(file).pipe(res);
}

async function makeTranscodedPreview(item, q) {
  if (!ytdlp()) return { error: '没有找到 yt-dlp，无法生成兼容预览' };
  if (!q || q.kind !== 'ytdlp') return { error: '这个清晰度不支持生成兼容预览' };
  const dir = path.join(os.tmpdir(), 'VideoHub-preview');
  try { fs.mkdirSync(dir, { recursive: true }); } catch (_) {}
  const out = path.join(dir, 'p' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6) + '.mp4');
  try {
    const file = await dl.ytdlpPreviewFile(ctx, item, q, out);
    return { localPath: file };
  } catch (e) {
    try { fs.unlinkSync(out); } catch (_) {}
    return { error: e && e.message ? e.message : String(e) };
  }
}

async function buildPreview(item, q) {
  const referer = refererFor(item);
  const cookie = cookieFor(item);

  if (q.kind === 'image') {
    return { images: (q.urls || []).slice(0, 24), referer };
  }
  // 哔哩哔哩：优先拿带音轨的单文件 mp4
  if (item.site === '哔哩哔哩') {
    try {
      const muxed = await sites.biliPreviewUrl(item, settings);
      if (muxed) return { url: muxed, referer, cookie, muxed: true };
    } catch (_) {}
  }
  if (q.kind === 'ytdlp') {
    try {
      const direct = await dl.ytdlpDirectUrl(ctx, item, q);
      if (direct) return { url: direct, referer, cookie: '', muxed: true, hls: isHlsUrl(direct) };
    } catch (_) {}
  }
  const url = q.videoUrl || (q.urls && q.urls[0]) || q.audioUrl;
  if (!url) return { error: '这个清晰度没有可直接播放的地址' };
  return { url, referer, cookie, muxed: !q.audioUrl, hls: isHlsUrl(url) };
}

function refererFor(item) {
  switch (item && item.site) {
    case '哔哩哔哩': return 'https://www.bilibili.com/';
    case '抖音': return 'https://www.iesdouyin.com/';
    case '快手': return 'https://www.kuaishou.com/';
    case '小红书': return 'https://www.xiaohongshu.com/';
  }
  return (item && item.pageUrl) || '';
}

function cookieFor(item) {
  switch (item && item.site) {
    case '哔哩哔哩': return cache.bili;
    case '抖音': return cache.douyin;
    case '小红书': return (settings.xhsCookie || '').trim();
  }
  return '';
}

function refererOf(u) {
  const m = /^(https?:\/\/[^/]+)/.exec(u);
  return m ? m[1] + '/' : '';
}

function openPath(p) {
  const raw = String(p || '').trim();
  if (!raw) return;
  const target = path.normalize(raw);
  if (process.platform === 'win32') {
    let exists = false, isDir = false;
    try { isDir = fs.statSync(target).isDirectory(); exists = true; } catch (_) {}
    if (!exists) {
      // 文件不在了：退而打开它所在的文件夹
      const parent = path.dirname(target);
      if (!parent || parent === target) return;
      try { isDir = fs.statSync(parent).isDirectory(); } catch (_) { return; }
      if (!isDir) return;
    }
    const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'explorer.exe');
    const args = isDir ? [exists ? target : path.dirname(target)] : ['/select,', target];
    // 注意：explorer 绝不能带 windowsHide。Node 会给它传 SW_HIDE，
    // Windows 11 会因此建出看不见的资源管理器窗口，表现为「打开按钮无效」。
    try {
      const child = spawn(exe, args, { detached: true, stdio: 'ignore' });
      child.on('error', () => {});
      child.unref();
    } catch (_) {}
    return;
  }
  let isDir = false;
  try { isDir = fs.statSync(target).isDirectory(); } catch (_) {}
  const cmd = process.platform === 'darwin'
    ? ['open', isDir ? [target] : ['-R', target]]
    : ['xdg-open', [isDir ? target : path.dirname(target)]];
  try {
    const child = spawn(cmd[0], cmd[1], { detached: true, stdio: 'ignore' });
    child.on('error', () => {});
    child.unref();
  } catch (_) {}
}

function findBrowserApp() {
  if (process.platform !== 'win32') return '';
  const pf = process.env.ProgramFiles || 'C:\\Program Files';
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const pf64 = process.env.ProgramW6432 || 'C:\\Program Files';
  const local = process.env.LOCALAPPDATA || process.env.LocalAppData || '';
  const dirs = [...new Set([pf, pf86, pf64, 'C:\\Program Files', 'C:\\Program Files (x86)'])].filter(Boolean);
  const list = [];
  for (const d of dirs) {
    list.push(path.join(d, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
    list.push(path.join(d, 'Google', 'Chrome', 'Application', 'chrome.exe'));
  }
  if (local) list.push(path.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe'));
  for (const p of list) {
    try { if (fs.statSync(p).isFile()) return p; } catch (_) {}
  }
  return '';
}

function openBrowser(url) {
  if (process.platform === 'win32') {
    // 优先用 Chrome / Edge 的「应用窗口」模式（不显示地址栏），Win7 上的 Chrome 109 也支持
    const app = findBrowserApp();
    if (app) {
      try {
        const child = spawn(app, ['--app=' + url, '--window-size=1200,820'], { detached: true, stdio: 'ignore' });
        child.on('error', () => {});
        child.unref();
        return;
      } catch (_) {}
    }
    try {
      // 打开浏览器也不能 windowsHide，否则新窗口会被隐藏
      const child = spawn('cmd', ['/c', 'start', '', url.replace(/&/g, '^&')], { detached: true, stdio: 'ignore' });
      child.on('error', () => {});
      child.unref();
    } catch (_) {}
    return;
  }
  const cmd = process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try {
    const child = spawn(cmd[0], cmd[1], { detached: true, stdio: 'ignore' });
    child.on('error', () => {});
    child.unref();
  } catch (_) {}
}

// ── 启动 ──
function listen(port) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port || 0, '127.0.0.1', () => {
      const p = server.address().port;
      console.log(`VideoHub ${VERSION} 已启动：http://127.0.0.1:${p}/`);
      warmCookies();
      resolve(p);
    });
  });
}

// 桌面壳（WebView2 / Electron）调用：启动本地服务（不打开浏览器），返回端口
function startServer(opts = {}) {
  return listen(opts.port || 0);
}

// 直接 `node server.js` 运行时，保持原来的浏览器模式
if (require.main === module) {
  const argPort = (() => {
    const a = process.argv.find((x) => x.startsWith('--port='));
    return a ? parseInt(a.split('=')[1], 10) : 0;
  })();
  const noOpen = process.argv.includes('--no-open');
  const portFile = (() => {
    const a = process.argv.find((x) => x.startsWith('--port-file='));
    return a ? a.slice('--port-file='.length) : '';
  })();

  listen(argPort).then((port) => {
    // 桌面壳靠这个文件拿到端口
    if (portFile) { try { fs.writeFileSync(portFile, String(port)); } catch (_) {} }
    if (!noOpen) openBrowser(`http://127.0.0.1:${port}/`);
  }).catch((e) => { console.error(e); process.exit(1); });

  // 浏览器关掉 1 分钟后、且没有任务时退出
  setInterval(() => {
    if (!lastBye) return;
    if (lastSeen > lastBye) return;
    if (Date.now() - lastBye < 60000) return;
    if (manager.activeCount() === 0) {
      console.log('浏览器已关闭，退出程序');
      process.exit(0);
    }
  }, 5000);
}

process.on('SIGINT', () => process.exit(0));

module.exports = { startServer, server, VERSION, getActiveCount: () => manager.activeCount() };
