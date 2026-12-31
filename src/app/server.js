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
const crypto = require('crypto');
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
// 更新信息统一从 GitHub Releases 获取（公开仓库只放安装包）
const UPDATE_REPO = (process.env.VIDEOHUB_UPDATE_REPO || 'mctangrc/tangchenvideo').replace(/^\/+|\/+$/g, '');
const UPDATE_API = (process.env.VIDEOHUB_UPDATE_API || (`https://api.github.com/repos/${UPDATE_REPO}/releases?per_page=100`)).replace(/\/+$/, '');
const UPDATE_PAGE = `https://github.com/${UPDATE_REPO}/releases`;
const UPDATE_MIRROR_PREFIXES = ['https://ghproxy.net/', 'https://gh-proxy.com/'];
const MANUAL_DOWNLOAD_URL = process.env.VIDEOHUB_MANUAL_DOWNLOAD_URL || 'https://wwawp.lanzouu.com/b01jtmhd7a';
const MANUAL_DOWNLOAD_PASSWORD = 'i5k0';
const envPositiveInt = (name, fallback) => {
  const n = parseInt(process.env[name], 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};
const UPDATE_SLOW_WARMUP_MS = envPositiveInt('VIDEOHUB_UPDATE_WARMUP_MS', 6000);
const UPDATE_SLOW_WINDOW_MS = envPositiveInt('VIDEOHUB_UPDATE_WINDOW_MS', 3000);
const UPDATE_SLOW_MIN_BPS = envPositiveInt('VIDEOHUB_UPDATE_MIN_BPS', 100 * 1024);
const UPDATE_MONITOR_INTERVAL_MS = Math.max(100, Math.min(1000, Math.floor(UPDATE_SLOW_WARMUP_MS / 4)));
const UPDATE_STALL_MS = envPositiveInt('VIDEOHUB_UPDATE_STALL_MS', 90000);
const VERSION = '1.21.0';
const UPDATE_DIR = path.join(net.appDataDir(), 'updates');
const BROWSER_PID_FILE = path.join(net.appDataDir(), 'browser.pid');
// 桌面壳启动 node 时会带 --no-open；Win7 兼容版由 launcher 启动后自己打开浏览器
const SHELL_MODE = process.argv.includes('--no-open') ? 'webview' : 'browser';
const NODE_MAJOR = parseInt((process.versions.node || '0').split('.')[0], 10) || 0;
// 抖音搜索的签名库需要 Node 20+（Win7 兼容版用 Node 13，不支持）；
// 小红书搜索走 bws 网页网关，不依赖签名库，Node 13 也能用。
const PLATFORM_SEARCH = NODE_MAJOR >= 20;
const XHS_SEARCH = true;
// 底部导航样式：默认「浮岛让位」，其他样式可在「我的 → 个性化」里切换
const NAV_STYLES = ['stretch', 'island', 'line', 'lens', 'flip', 'orbit', 'bookmark', 'spotlight', 'dual', 'stream'];
const GLASS_MODES = ['off', 'frost', 'liquid'];
const FONT_SIZES = ['small', 'normal', 'large', 'xlarge'];
const EULA_VERSION = 1;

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
  bgImage: '', glassMode: 'liquid', fontSize: 'normal', eulaAcceptedVersion: 0,
  skippedUpdateVersion: '', navStyle: 'island' };
try {
  const raw = JSON.parse(fs.readFileSync(CONFIG, 'utf8'));
  settings = { ...settings, ...raw };
  if (raw.glassMode === undefined && raw.liquidGlass !== undefined) {
    settings.glassMode = raw.liquidGlass === false ? 'off' : 'liquid';
  }
} catch (_) {}
settings.bgImage = currentBgFile();
delete settings.liquidGlass;
try { fs.mkdirSync(settings.saveDir, { recursive: true }); } catch (_) {}

// 当前保存的背景文件名（仅接受程序自己生成的 background.png/jpg/gif/mp4/webm）
function currentBgFile() {
  const f = String(settings.bgImage || '');
  if (!/^background\.(?:png|jpg|gif|mp4|webm)$/.test(f)) return '';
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
  if (!NAV_STYLES.includes(settings.navStyle)) settings.navStyle = 'island';
  if (!GLASS_MODES.includes(settings.glassMode)) settings.glassMode = 'liquid';
  if (!FONT_SIZES.includes(settings.fontSize)) settings.fontSize = 'normal';
  settings.eulaAcceptedVersion = Math.max(0, parseInt(settings.eulaAcceptedVersion, 10) || 0);
  settings.autoOpenFolder = !!settings.autoOpenFolder;
  settings.guideSeen = !!settings.guideSeen;
  settings.skippedUpdateVersion = String(settings.skippedUpdateVersion || '');
  settings.bgImage = currentBgFile();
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
  // yt-dlp 的部分站点（如西瓜）只有在显式传入 --cookies 时才会尝试完整解析。
  // 即使没有登录 Cookie，也写一个仅含文件头的 cookies.txt，避免误回退成图片。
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
  write('.bilibili.com', settings.biliCookie);
  const f = path.join(net.appDataDir(), 'cookies.txt');
  try { fs.writeFileSync(f, lines.join('\n') + '\n'); return f; } catch (_) { return ''; }
}

// ── 下载记录（跨重启保留） ──
const HISTORY_FILE = path.join(net.appDataDir(), 'history.json');
const wrapperEvents = [];
let history = [];
function cleanHistoryTitle(raw, fallback) {
  let title = String(raw == null ? '' : raw)
    .replace(/\uFFFD+/g, '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!title) title = String(fallback || '视频').trim() || '视频';
  if (title.length > 180) title = title.slice(0, 179) + '…';
  return title;
}
function normalizeHistoryRecord(rec) {
  if (!rec || typeof rec !== 'object') return rec;
  const out = Object.assign({}, rec);
  out.title = cleanHistoryTitle(out.title, out.out ? path.basename(out.out) : (out.site || '视频'));
  out.msg = String(out.msg || '').replace(/\uFFFD+/g, '').slice(0, 500);
  out.author = String(out.author || '').replace(/\uFFFD+/g, '').slice(0, 120);
  return out;
}
try {
  const raw = JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf8'));
  if (Array.isArray(raw)) history = raw.slice(0, 200).map(normalizeHistoryRecord);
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
    title: cleanHistoryTitle(t.item && t.item.title, t.out ? path.basename(t.out) : '视频'),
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

// ── 格式转换记录（跨重启保留） ──
const CONVERT_HISTORY_FILE = path.join(net.appDataDir(), 'convert-history.json');
let convertHistory = [];
try {
  const raw = JSON.parse(fs.readFileSync(CONVERT_HISTORY_FILE, 'utf8'));
  if (Array.isArray(raw)) convertHistory = raw.slice(0, 50);
} catch (_) {}
let convertHistoryTimer = null;
function saveConvertHistory() {
  clearTimeout(convertHistoryTimer);
  convertHistoryTimer = setTimeout(() => {
    try { fs.writeFileSync(CONVERT_HISTORY_FILE, JSON.stringify(convertHistory.slice(0, 50), null, 2)); } catch (_) {}
  }, 250);
  if (convertHistoryTimer.unref) convertHistoryTimer.unref();
}
function recordConversion(job) {
  if (!job || !job.id || !['done', 'fail'].includes(job.state)) return;
  const rec = {
    id: job.id,
    name: cleanHistoryTitle(job.name || path.basename(job.source || '') || (job.state === 'done' ? '转换完成' : '转换失败'), '转换任务'),
    format: job.format || '',
    formatId: job.formatId || '',
    ext: job.ext || '',
    mode: job.mode || 'save',
    source: job.source || '',
    out: job.state === 'done' ? (job.out || '') : '',
    state: job.state,
    error: job.state === 'fail' ? String(job.error || '转换失败').slice(0, 500) : '',
    warning: job.warning || '',
    time: job.finishedAt || Date.now(),
  };
  convertHistory = [rec, ...convertHistory.filter((x) => x.id !== rec.id)].slice(0, 50);
  saveConvertHistory();
}

const converter = createConverter(ffmpeg, { onDone: recordConversion });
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

  if (sites.haokanLooksLike(text)) return sites.haokanResolve(text);

  const link = /(https?:\/\/[^\s，,。；;、]+)/.exec(text);
  if (!link) throw new Error('没识别出链接，试试直接搜索关键词');
  const directVideo = /\.(mp4|webm|mov|m4v)(?:[?#]|$)/i.exec(link[1]);
  if (directVideo) {
    let name = '';
    try { name = decodeURIComponent(new URL(link[1]).pathname.split('/').filter(Boolean).pop() || ''); } catch (_) {}
    return {
      site: '视频直链', id: link[1], title: name || '视频直链', author: hostOfLink(link[1]),
      cover: '', pageUrl: link[1], duration: -1, extra: '直接下载', desc: '',
      _video: { qualities: [{
        label: '原画', kind: 'file', urls: [link[1]], ext: directVideo[1].toLowerCase(), height: 0,
      }] },
    };
  }
  let ytErr = null;
  if (ytdlp()) {
    try { return await dl.ytdlpProbe(ctx, link[1]); } catch (e) { ytErr = e; }
  }
  // 已知视频平台解析失败时，直接给出对应平台的原因，避免把页面广告 / 预告片当成原视频。
  // 只有未识别的网页才尝试从 HTML 里提取内嵌视频，再考虑图片图集。
  const knownVideo = isKnownVideoLink(link[1]);
  if (!knownVideo) {
    let pageItem = null;
    try { pageItem = await sites.pageVideoProbe(link[1]); } catch (_) {}
    if (pageItem) return pageItem;
  }
  if (knownVideo) {
    throw new Error(friendlyParseError(link[1], ytErr));
  }
  try { return await imageItem(link[1]); } catch (e) {
    if (ytErr) throw new Error(friendlyParseError(link[1], ytErr));
    throw e;
  }
}

function hostOfLink(link) {
  try { return new URL(link).hostname.toLowerCase(); } catch (_) { return ''; }
}
function isKnownVideoLink(link) {
  const h = hostOfLink(link);
  return ['iqiyi.com', 'youku.com', 'v.qq.com', 'film.qq.com', 'vip.qq.com', 'mgtv.com',
    'ixigua.com', 'haokan.baidu.com', 'weibo.com', 'weibo.cn', 'cctv.com', 'cntv.cn',
    'bilibili.com', 'b23.tv', 'douyin.com', 'iesdouyin.com', 'xiaohongshu.com', 'kuaishou.com']
    .some((d) => h === d || h.endsWith('.' + d));
}
function friendlyParseError(link, err) {
  const h = hostOfLink(link);
  const msg = String((err && err.message) || '');
  if (h.includes('iqiyi.com')) {
    if (/can't find any video|not available|404/i.test(msg)) return '爱奇艺没有找到可下载的视频；可能是会员 / 地区限制、链接已失效，或需要登录 Cookie';
    return '爱奇艺解析失败：' + (msg.replace(/^yt-dlp 出错：/, '').slice(0, 180) || '平台暂时限制了下载');
  }
  if (h.includes('youku.com')) {
    if (/-6004/.test(msg)) return '优酷提示该视频存在版权或账号限制，当前无法解析下载';
    return '优酷解析失败：' + (msg.replace(/^yt-dlp 出错：/, '').slice(0, 180) || '平台暂时限制了下载');
  }
  if (h.includes('ixigua.com')) {
    return '西瓜视频需要登录状态或当前接口受限；可先在「平台登录」填入抖音 Cookie，再重新解析';
  }
  if (h.includes('weibo.com') || h.includes('weibo.cn')) {
    return '微博解析失败：可能需要登录 Cookie，或该微博视频不对外公开';
  }
  if (h.includes('v.qq.com') || h.includes('film.qq.com') || h.includes('vip.qq.com')) {
    return '腾讯视频解析失败：可能是会员 / 版权限制或链接已失效';
  }
  if (h.includes('mgtv.com')) return '芒果TV解析失败：可能是会员 / 版权限制或链接已失效';
  if (h.includes('cctv.com') || h.includes('cntv.cn')) return '央视网解析失败：请确认是视频播放页链接，而不是栏目或直播页';
  if (h.includes('haokan.baidu.com')) return '好看视频解析失败：页面可能已改版或链接已失效';
  return '这个视频暂时无法解析：' + (msg.replace(/^yt-dlp 出错：/, '').slice(0, 160) || '平台限制了下载');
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
  if (item && item._video && Array.isArray(item._video.qualities) && item._video.qualities.length) {
    return item._video.qualities;
  }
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
        'Accept': 'application/vnd.github+json,application/json;q=0.9,text/html;q=0.8,*/*;q=0.7',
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

function releaseVersion(rel) {
  return String((rel && rel.tag_name) || '').trim().replace(/^v/i, '');
}

function isInstalledApp() {
  try { return fs.statSync(path.join(ROOT, 'uninstall.exe')).isFile(); } catch (_) { return false; }
}

function releaseAssetInfo(assets, name) {
  const want = String(name || '').toLowerCase();
  const a = (assets || []).find((x) => x && String(x.name || '').toLowerCase() === want);
  if (!a) return null;
  const url = String(a.browser_download_url || '');
  if (!/^https?:\/\//i.test(url)) return null;
  return {
    name: String(a.name || ''),
    url,
    size: parseInt(a.size, 10) || 0,
    digest: String(a.digest || '').replace(/^sha256:/i, '').trim(),
  };
}

function releaseNotesText(body) {
  let b = String(body || '').replace(/\r\n/g, '\n').trim();
  const cut = b.search(/\n#{1,6}\s*下载附件(?=\s|$)/);
  if (cut >= 0) b = b.slice(0, cut).trim();
  if (b.length > 6000) b = b.slice(0, 6000) + '\n…';
  return b;
}

async function getGithubUpdate() {
  const r = await fetchTextWithTimeout(UPDATE_API + (UPDATE_API.includes('?') ? '&' : '?') + 't=' + Date.now(), 8000);
  if (!r.ok || !r.text) return null;
  let data;
  try { data = JSON.parse(r.text); } catch (_) { return null; }
  const list = Array.isArray(data) ? data : (data && typeof data === 'object' ? [data] : []);
  const releases = list
    .filter((x) => x && !x.draft && !x.prerelease && /^\d+(\.\d+){1,2}$/.test(releaseVersion(x)))
    .sort((a, b) => compareVersions(releaseVersion(b), releaseVersion(a)));
  if (!releases.length) return null;
  const rel = releases[0];
  const latest = releaseVersion(rel);
  const assets = Array.isArray(rel.assets) ? rel.assets : [];
  const isWin7 = process.arch === 'ia32' || process.arch === 'x86';
  const suffix = isWin7 ? 'Win7-x86' : 'x64';
  const setupAsset = releaseAssetInfo(assets, `VideoHub-${latest}-Setup-${suffix}.exe`);
  const portableAsset = releaseAssetInfo(assets, `VideoHub-${latest}-Portable-${suffix}.zip`);
  const installed = isInstalledApp();
  // 自动更新统一优先使用便携包覆盖安装目录：不需要再启动 NSIS，
  // 不弹安装向导、不重建快捷方式，也更不容易被旧版本进程占用文件卡住。
  // 只有发布里没有便携包时才退回安装包。
  let updateMode = 'portable';
  let asset = portableAsset;
  if (!asset && setupAsset) {
    updateMode = 'setup';
    asset = setupAsset;
  }
  const htmlUrl = /^https?:\/\//i.test(String(rel.html_url || '')) ? String(rel.html_url) : UPDATE_PAGE;
  return {
    latest,
    url: htmlUrl,
    releaseUrl: htmlUrl,
    setupUrl: setupAsset ? setupAsset.url : '',
    portableUrl: portableAsset ? portableAsset.url : '',
    setupAsset,
    portableAsset,
    installed,
    updateMode,
    asset: asset || null,
    canAutoUpdate: !!asset,
    arch: isWin7 ? 'x86' : 'x64',
    archLabel: isWin7 ? 'Win7 32 位' : 'Windows 64 位',
    notes: releaseNotesText(rel.body),
    releaseName: String(rel.name || '').trim(),
    publishedAt: String(rel.published_at || ''),
    source: 'github',
    repo: UPDATE_REPO,
  };
}

async function fetchUpdateInfo() {
  const info = await getGithubUpdate();
  if (info) {
    lastUpdateInfo = info;
    lastUpdateAt = Date.now();
  }
  return info;
}

function updateDirFor(version) {
  const v = String(version || '');
  if (!/^\d+(\.\d+){1,2}$/.test(v)) return '';
  return path.join(UPDATE_DIR, 'v' + v);
}

function updateFilePath(version, assetName) {
  const dir = updateDirFor(version);
  const name = String(assetName || '');
  if (!dir || !/^[A-Za-z0-9][A-Za-z0-9._-]*\.(?:exe|zip)$/i.test(name)) return '';
  return path.join(dir, name);
}

function updatePayloadExists(info) {
  if (!info || !info.asset) return '';
  const file = updateFilePath(info.latest, info.asset.name);
  if (!file) return '';
  try {
    const st = fs.statSync(file);
    if (!st.isFile()) return '';
    if (info.asset.size > 0 && st.size !== info.asset.size) return '';
    return file;
  } catch (_) { return ''; }
}

function updateFileReady(info) {
  const file = updateFilePath(info.latest, info.asset && info.asset.name);
  if (!file) return false;
  try {
    const st = fs.statSync(file);
    return st.isFile() && (!info.asset.size || st.size === info.asset.size);
  } catch (_) { return false; }
}

function rimrafSync(target) {
  let st;
  try { st = fs.lstatSync(target); } catch (_) { return; }
  if (st.isDirectory()) {
    let entries = [];
    try { entries = fs.readdirSync(target); } catch (_) { return; }
    for (const name of entries) rimrafSync(path.join(target, name));
    try { fs.rmdirSync(target); } catch (_) {}
  } else {
    try { fs.unlinkSync(target); } catch (_) {}
  }
}

function cleanupOldUpdates() {
  try {
    const names = fs.readdirSync(UPDATE_DIR);
    for (const name of names) {
      if (!/^v\d+(\.\d+){1,2}$/.test(name)) continue;
      if (compareVersions(name.slice(1), VERSION) <= 0) rimrafSync(path.join(UPDATE_DIR, name));
    }
  } catch (_) {}
}

function updateSnapshot() {
  const out = { ok: true, state: updateJob.state || 'idle' };
  for (const k of ['version', 'assetName', 'assetType', 'total', 'received', 'percent', 'speed', 'error', 'via', 'message']) {
    if (updateJob[k] !== undefined) out[k] = updateJob[k];
  }
  return out;
}

function writeChunk(ws, buf) {
  return new Promise((resolve, reject) => {
    let done = false;
    const onErr = (e) => { if (!done) { done = true; reject(e); } };
    ws.once('error', onErr);
    ws.write(buf, (err) => {
      if (done) return;
      done = true;
      ws.removeListener('error', onErr);
      if (err) reject(err); else resolve();
    });
  });
}

function closeStream(ws) {
  return new Promise((resolve, reject) => {
    let done = false;
    const onErr = (e) => { if (!done) { done = true; reject(e); } };
    ws.once('error', onErr);
    ws.end(() => {
      if (done) return;
      done = true;
      ws.removeListener('error', onErr);
      resolve();
    });
  });
}

function updateMirrorPrefixes(assetUrl) {
  // 可用 VIDEOHUB_UPDATE_MIRRORS 指定镜像前缀（测试时也可指向本地）；默认仅对 GitHub 官方地址启用
  const raw = process.env.VIDEOHUB_UPDATE_MIRRORS;
  let list;
  if (raw !== undefined) {
    list = String(raw).split(',').map((x) => x.trim()).filter(Boolean);
  } else if (/^https:\/\/github\.com\//i.test(String(assetUrl || ''))) {
    list = UPDATE_MIRROR_PREFIXES;
  } else {
    list = [];
  }
  return list.map((x) => x.replace(/\/+$/, '') + '/');
}

function updateDownloadCandidates(info) {
  const url = info && info.asset && info.asset.url;
  if (!url) return [];
  const out = [{ url, via: '' }];
  for (const prefix of updateMirrorPrefixes(url)) {
    out.push({ url: prefix + url, via: '加速线路' });
  }
  return out;
}

async function downloadUpdateAttempt(cand, info, tmp, job, expected, digest, noProbe) {
  const ctrl = new AbortController();
  updateAbort = ctrl;
  let ws = null;
  let stallTimer = null;
  let slowTimer = null;
  let localSlow = false;
  let localStalled = false;
  let slowBps = 0;
  let lowChecks = 0;
  let received = 0;
  const startedAt = Date.now();
  const samples = [{ t: startedAt, b: 0 }];
  const clearTimers = () => {
    if (stallTimer) { clearTimeout(stallTimer); stallTimer = null; }
    if (slowTimer) { clearInterval(slowTimer); slowTimer = null; }
  };
  const armStall = () => {
    if (stallTimer) clearTimeout(stallTimer);
    stallTimer = setTimeout(() => {
      localStalled = true;
      try { ctrl.abort(); } catch (_) {}
    }, UPDATE_STALL_MS);
  };
  try {
    armStall();
    if (!noProbe) {
      slowTimer = setInterval(() => {
        const now = Date.now();
        if (now - startedAt < UPDATE_SLOW_WARMUP_MS) return;
        if (job.canceled) return;
        if (expected > 0 && received >= expected) return;
        samples.push({ t: now, b: received });
        while (samples.length > 2 && now - samples[0].t > UPDATE_SLOW_WINDOW_MS) samples.shift();
        if (samples.length < 2) return;
        const dt = (now - samples[0].t) / 1000;
        if (dt <= 0) return;
        const bps = (received - samples[0].b) / dt;
        if (bps < UPDATE_SLOW_MIN_BPS) {
          lowChecks++;
          if (lowChecks >= 2) {
            localSlow = true;
            slowBps = bps;
            try { ctrl.abort(); } catch (_) {}
          }
        } else {
          lowChecks = 0;
        }
      }, UPDATE_MONITOR_INTERVAL_MS);
    }
    const r = await fetch(cand.url, {
      headers: { 'User-Agent': 'VideoHub-Updater/1.0', Accept: 'application/octet-stream' },
      redirect: 'follow',
      signal: ctrl.signal,
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const len = r.headers && typeof r.headers.get === 'function' ? parseInt(r.headers.get('content-length'), 10) : 0;
    if (len > 0) job.total = len;
    const reader = net.bodyReader(r);
    if (!reader) throw new Error('no body');
    ws = fs.createWriteStream(tmp);
    ws.on('error', () => {});
    const hash = crypto.createHash('sha256');
    for (;;) {
      const step = await reader.read();
      if (step.done) break;
      if (job.canceled) throw new Error('canceled');
      const buf = Buffer.isBuffer(step.value) ? step.value : Buffer.from(step.value);
      if (!buf.length) continue;
      hash.update(buf);
      received += buf.length;
      armStall();
      await writeChunk(ws, buf);
      job.received = received;
      if (job.total > 0) job.percent = Math.min(99, Math.floor(received * 100 / job.total));
      const now = Date.now();
      if (!job._lastAt) { job._lastAt = now; job._lastDone = 0; }
      if (now - job._lastAt >= 500) {
        job.speed = Math.round((received - job._lastDone) * 1000 / Math.max(1, now - job._lastAt));
        job._lastAt = now;
        job._lastDone = received;
      }
    }
    clearTimers();
    if (job.canceled) throw new Error('canceled');
    await closeStream(ws);
    ws = null;
    if (expected > 0 && received !== expected) throw new Error('size');
    const sha = hash.digest('hex');
    if (digest && sha !== digest) throw new Error('digest');
    return { received, sha };
  } catch (e) {
    clearTimers();
    if (ws) { try { ws.destroy(); } catch (_) {} }
    try { fs.unlinkSync(tmp); } catch (_) {}
    if (job.canceled) throw new Error('canceled');
    if (localSlow) {
      const err = new Error('slow');
      err.slow = true;
      err.bps = Math.max(0, slowBps || (received * 1000 / Math.max(1, Date.now() - startedAt)));
      throw err;
    }
    if (localStalled) {
      const err = new Error('stalled');
      err.stalled = true;
      err.bps = 0;
      throw err;
    }
    throw e;
  } finally {
    clearTimers();
    if (updateAbort === ctrl) updateAbort = null;
  }
}

async function runUpdateDownload(info, dest) {
  const job = updateJob;
  const tmp = dest + '.part';
  try { fs.mkdirSync(path.dirname(dest), { recursive: true }); } catch (_) {}
  try { fs.unlinkSync(tmp); } catch (_) {}
  const expected = info.asset.size || 0;
  const digest = String(info.asset.digest || '').toLowerCase();
  const candidates = updateDownloadCandidates(info);
  let lastErr = null;
  let bestSlow = null;
  try {
    for (const cand of candidates) {
      if (job.canceled) throw new Error('canceled');
      job.via = cand.via;
      job.total = expected;
      job.received = 0;
      job.percent = 0;
      job.speed = 0;
      job._lastAt = 0;
      job._lastDone = 0;
      try { fs.unlinkSync(tmp); } catch (_) {}
      try {
        const res = await downloadUpdateAttempt(cand, info, tmp, job, expected, digest, false);
        if (job.canceled) throw new Error('canceled');
        try { fs.unlinkSync(dest); } catch (_) {}
        fs.renameSync(tmp, dest);
        updateJob = {
          state: 'done', version: info.latest, assetName: info.asset.name, assetType: info.updateMode,
          total: res.received, received: res.received, percent: 100, speed: 0, error: '', sha256: res.sha, via: cand.via,
          startedAt: job.startedAt || Date.now(), finishedAt: Date.now(),
        };
        return;
      } catch (e) {
        try { fs.unlinkSync(tmp); } catch (_) {}
        if (job.canceled) throw new Error('canceled');
        lastErr = e;
        if (e && e.slow && (!bestSlow || (e.bps || 0) > bestSlow.bps)) bestSlow = { cand, bps: e.bps || 0 };
      }
    }
    // 所有线路都试过仍偏慢时，继续用观测到速度最快的线路完成下载（不再测速淘汰）
    if (bestSlow && !job.canceled) {
      // 先询问用户是否改为手动更新；选择继续才用最快线路下完
      job.state = 'slow';
      job.speed = 0;
      job.error = '';
      job.message = '检测的速度过慢，是否手动更新';
      job.via = bestSlow.cand.via;
      const decision = await new Promise((resolve) => { updateSlowResolve = resolve; });
      updateSlowResolve = null;
      if (job.canceled || decision !== 'continue') throw new Error('canceled');
      job.state = 'downloading';
      job.message = '';
      job.speed = 0;
      job._lastAt = 0;
      job._lastDone = 0;
      const cand = bestSlow.cand;
      job.via = cand.via;
      job.total = expected;
      job.received = 0;
      job.percent = 0;
      job.speed = 0;
      job._lastAt = 0;
      job._lastDone = 0;
      try { fs.unlinkSync(tmp); } catch (_) {}
      try {
        const res = await downloadUpdateAttempt(cand, info, tmp, job, expected, digest, true);
        if (job.canceled) throw new Error('canceled');
        try { fs.unlinkSync(dest); } catch (_) {}
        fs.renameSync(tmp, dest);
        updateJob = {
          state: 'done', version: info.latest, assetName: info.asset.name, assetType: info.updateMode,
          total: res.received, received: res.received, percent: 100, speed: 0, error: '', sha256: res.sha, via: cand.via,
          startedAt: job.startedAt || Date.now(), finishedAt: Date.now(),
        };
        return;
      } catch (e) {
        if (job.canceled) throw new Error('canceled');
        lastErr = e;
      }
    }
    throw lastErr || new Error('download failed');
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (_) {}
    if (job.canceled) {
      updateJob = { state: 'canceled', version: info.latest, assetName: info.asset.name, assetType: info.updateMode, error: '', total: job.total || 0, received: job.received || 0, percent: 0, via: job.via || '' };
    } else if (lastErr && lastErr.slow) {
      updateJob = { state: 'error', version: info.latest, assetName: info.asset.name, assetType: info.updateMode, error: '下载超时或线路过慢，请检查网络后重试', via: job.via || '' };
    } else if (lastErr && lastErr.stalled) {
      updateJob = { state: 'error', version: info.latest, assetName: info.asset.name, assetType: info.updateMode, error: '下载超时，请检查网络后重试', via: job.via || '' };
    } else {
      const m = e && e.message ? e.message : '';
      let msg = '下载更新失败，请检查网络后重试';
      if (m === 'size') msg = '更新包大小不一致，请重试';
      else if (m === 'digest') msg = '更新包校验失败，请重试';
      else if (/^HTTP \d+/.test(m)) msg = '下载失败（' + m + '）';
      updateJob = { state: 'error', version: info.latest, assetName: info.asset.name, assetType: info.updateMode, error: msg, via: job.via || '' };
    }
  } finally {
    updateAbort = null;
  }
}

function beginUpdateDownload(info) {
  if (restartingUpdate) throw new Error('正在安装更新');
  if (updateJob.state === 'downloading' || updateJob.state === 'slow') {
    if (updateJob.version === info.latest) return updateJob;
    throw new Error('已有更新正在下载');
  }
  const dest = updateFilePath(info.latest, info.asset && info.asset.name);
  if (!dest) throw new Error('更新包名称无效');
  if (updateFileReady(info)) {
    try {
      const st = fs.statSync(dest);
      updateJob = {
        state: 'done', version: info.latest, assetName: info.asset.name, assetType: info.updateMode,
        total: st.size, received: st.size, percent: 100, speed: 0, error: '',
        startedAt: Date.now(), finishedAt: Date.now(),
      };
    } catch (_) {
      throw new Error('更新包不可用');
    }
    return updateJob;
  }
  updateJob = {
    state: 'downloading', version: info.latest, assetName: info.asset.name, assetType: info.updateMode,
    total: info.asset.size || 0, received: 0, percent: 0, speed: 0, error: '', via: '',
    canceled: false, startedAt: Date.now(),
  };
  runUpdateDownload(info, dest).catch(() => {
    if (updateJob.state === 'downloading') {
      updateJob = {
        state: 'error', version: info.latest, assetName: info.asset.name,
        assetType: info.updateMode, error: '下载更新失败，请重试',
      };
    }
  });
  return updateJob;
}

function findPowerShell() {
  const root = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows';
  const p = path.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  try { if (fs.statSync(p).isFile()) return p; } catch (_) {}
  return 'powershell.exe';
}

async function launchUpdateInstaller(info) {
  const file = updateFilePath(info.latest, info.asset && info.asset.name);
  if (!file) throw new Error('更新包名称无效');
  let st;
  try { st = fs.statSync(file); } catch (_) { throw new Error('更新包尚未下载完成'); }
  if (!st.isFile() || (info.asset.size > 0 && st.size !== info.asset.size)) throw new Error('更新包不完整，请重新下载');
  const script = path.join(APP_DIR, 'lib', 'update-apply.ps1');
  try { if (!fs.statSync(script).isFile()) throw new Error('missing'); } catch (_) { throw new Error('缺少更新脚本'); }
  const dryRun = process.env.VIDEOHUB_UPDATE_DRY_RUN === '1';
  if (process.platform !== 'win32' && !dryRun) throw new Error('当前系统不支持自动更新重启');
  try { fs.mkdirSync(UPDATE_DIR, { recursive: true }); } catch (_) {}
  const args = [
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script,
    '-TargetDir', ROOT, '-Package', file, '-Mode', info.updateMode,
    '-WaitPid', String(process.pid), '-Shell', SHELL_MODE,
    '-ExpectVersion', String(info.latest || ''),
    '-LogFile', path.join(UPDATE_DIR, 'update.log'),
  ];
  if (SHELL_MODE === 'webview') args.push('-WrapperPid', String(process.ppid || 0));
  else args.push('-BrowserPid', String(launchedBrowserPid || 0));
  const ps = findPowerShell();
  if (dryRun) return { dryRun: true, command: [ps].concat(args) };
  let child;
  try {
    child = spawn(ps, args, { cwd: UPDATE_DIR, detached: true, stdio: 'ignore', windowsHide: true });
  } catch (e) {
    throw new Error('启动更新程序失败：' + (e && e.message ? e.message : e));
  }
  await new Promise((resolve, reject) => {
    let settled = false;
    const done = (err) => {
      if (settled) return;
      settled = true;
      child.removeListener('spawn', onSpawn);
      child.removeListener('error', onErr);
      if (err) reject(new Error('启动更新程序失败：' + (err.message || err)));
      else resolve();
    };
    const onSpawn = () => done();
    const onErr = (e) => done(e);
    child.once('spawn', onSpawn);
    child.once('error', onErr);
  });
  child.unref();
  return { dryRun: false };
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
    const chunks = [];
    let size = 0, tooBig = false;
    req.on('data', (c) => {
      if (tooBig) return;
      size += c.length;
      if (size > (4 << 20)) { tooBig = true; chunks.length = 0; return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (tooBig) { resolve({}); return; }
      try {
        const data = Buffer.concat(chunks).toString('utf8');
        resolve(data ? JSON.parse(data) : {});
      } catch (e) { resolve({}); }
    });
  });
}

// 读取原始背景数据（背景图片 / 视频 / GIF，最大 30MB）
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
      if (tooBig) reject(new Error('文件太大，请选择 30MB 以内的图片、GIF 或视频'));
      else resolve(Buffer.concat(chunks));
    });
    req.on('error', reject);
  });
}

function bgImageExt(buf) {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
      buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) return 'png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length >= 6 && buf.slice(0, 6).toString('ascii') === 'GIF89a') return 'gif';
  if (buf.length >= 6 && buf.slice(0, 6).toString('ascii') === 'GIF87a') return 'gif';
  if (buf.length >= 12 && buf.slice(4, 8).toString('ascii') === 'ftyp') return 'mp4';
  if (buf.length >= 4 && buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return 'webm';
  return '';
}

function bgMime(f) {
  if (/\.png$/.test(f)) return 'image/png';
  if (/\.jpe?g$/.test(f)) return 'image/jpeg';
  if (/\.gif$/.test(f)) return 'image/gif';
  if (/\.webm$/.test(f)) return 'video/webm';
  if (/\.mp4$/.test(f)) return 'video/mp4';
  return 'application/octet-stream';
}

let lastSeen = Date.now();
let lastBye = 0;
let lastUpdateInfo = null;
let lastUpdateAt = 0;
let updateJob = { state: 'idle' };
let updateSlowResolve = null;
let updateAbort = null;
let restartingUpdate = false;
let launchedBrowserPid = 0;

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
          eulaAccepted: settings.eulaAcceptedVersion >= EULA_VERSION,
          eulaVersion: EULA_VERSION,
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
            return send(res, 200, buf, bgMime(f));
          } catch (_) {
            return send(res, 404, 'no background', 'text/plain');
          }
        }
        if (req.method === 'POST') {
          const buf = await readRawBody(req, 30 << 20);
          if (!buf.length) throw new Error('文件为空');
          const ext = bgImageExt(buf);
          if (!ext) throw new Error('只支持 PNG / JPG / GIF 图片，或 MP4 / WebM 视频');
          const dir = net.appDataDir();
          const name = 'background.' + ext;
          const target = path.join(dir, name);
          fs.writeFileSync(target, buf);
          for (const old of ['background.png', 'background.jpg', 'background.gif', 'background.mp4', 'background.webm']) {
            if (old !== name) { try { fs.unlinkSync(path.join(dir, old)); } catch (_) {} }
          }
          saveSettings({ bgImage: name });
          return sendJSON(res, { ok: true, file: name });
        }
        if (req.method === 'DELETE') {
          const dir = net.appDataDir();
          for (const f of ['background.png', 'background.jpg', 'background.gif', 'background.mp4', 'background.webm']) {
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
          glassMode: GLASS_MODES.includes(body.glassMode) ? body.glassMode : settings.glassMode,
          fontSize: FONT_SIZES.includes(body.fontSize) ? body.fontSize : settings.fontSize,
          navStyle: NAV_STYLES.includes(body.navStyle) ? body.navStyle : (settings.navStyle || 'island'),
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

      case '/api/eula': {
        if (req.method === 'POST') {
          const body = await readBody(req);
          saveSettings({ eulaAcceptedVersion: body.accepted ? EULA_VERSION : 0 });
        }
        return sendJSON(res, {
          ok: true,
          eulaVersion: EULA_VERSION,
          accepted: settings.eulaAcceptedVersion >= EULA_VERSION,
        });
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

      case '/api/convert/history': {
        const items = convertHistory.map((x) => {
          const item = Object.assign({}, x);
          if (item.state === 'done' && item.out) {
            try { item.exists = fs.statSync(item.out).isFile(); } catch (_) { item.exists = false; }
            if (!item.exists) item.missing = true;
          }
          return item;
        });
        return sendJSON(res, { ok: true, items });
      }

      case '/api/convert/history/clear': {
        const body = await readBody(req);
        if (body.id) {
          convertHistory = convertHistory.filter((x) => x.id !== body.id);
        } else {
          convertHistory = [];
        }
        try { fs.writeFileSync(CONVERT_HISTORY_FILE, JSON.stringify(convertHistory, null, 2)); } catch (_) {}
        return sendJSON(res, { ok: true, items: convertHistory });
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
        const info = await fetchUpdateInfo();
        if (!info) return sendJSON(res, { ok: false, error: '无法获取更新信息' });
        const hasUpdate = compareVersions(info.latest, VERSION) > 0;
        return sendJSON(res, {
          ok: true,
          current: VERSION,
          latest: info.latest,
          hasUpdate,
          url: info.url,
          releaseUrl: info.releaseUrl,
          setupUrl: info.setupUrl,
          portableUrl: info.portableUrl,
          arch: info.arch,
          archLabel: info.archLabel,
          notes: info.notes,
          releaseName: info.releaseName,
          publishedAt: info.publishedAt,
          installed: !!info.installed,
          updateMode: info.updateMode,
          canAutoUpdate: hasUpdate && !!info.asset,
          assetName: info.asset ? info.asset.name : '',
          assetSize: info.asset ? info.asset.size : 0,
          skipped: String(settings.skippedUpdateVersion || '') === info.latest,
          downloaded: hasUpdate && updateFileReady(info),
          update: updateSnapshot(),
          manualUrl: MANUAL_DOWNLOAD_URL,
          manualPassword: MANUAL_DOWNLOAD_PASSWORD,
          source: info.source,
          site: `https://github.com/${UPDATE_REPO}`,
        });
      }

      case '/api/update/status':
        return sendJSON(res, updateSnapshot());

      case '/api/update/start': {
        const body = await readBody(req);
        const version = String(body.version || '').trim();
        let info = (lastUpdateInfo && Date.now() - lastUpdateAt < 300000 &&
          (!version || lastUpdateInfo.latest === version)) ? lastUpdateInfo : null;
        if (!info || info.latest !== version) info = await fetchUpdateInfo();
        if (!info) return sendJSON(res, { ok: false, error: '无法获取更新信息' });
        if (version && info.latest !== version) {
          return sendJSON(res, { ok: false, error: '发现更新的版本，请重新检查更新' });
        }
        if (compareVersions(info.latest, VERSION) <= 0) {
          return sendJSON(res, { ok: false, error: '当前版本已是最新版本' });
        }
        if (!info.asset) {
          return sendJSON(res, { ok: false, error: '当前发布没有可直接更新的安装包，请打开下载页手动下载' });
        }
        try {
          beginUpdateDownload(info);
        } catch (e) {
          return sendJSON(res, { ok: false, error: e && e.message ? e.message : String(e) });
        }
        return sendJSON(res, {
          ...updateSnapshot(),
          latest: info.latest,
          notes: info.notes,
          releaseName: info.releaseName,
          publishedAt: info.publishedAt,
          updateMode: info.updateMode,
          manualUrl: MANUAL_DOWNLOAD_URL,
          manualPassword: MANUAL_DOWNLOAD_PASSWORD,
        });
      }

      case '/api/update/cancel': {
        const job = updateJob;
        if (job.state === 'downloading' || job.state === 'slow') {
          job.canceled = true;
          job.state = 'canceled';
          job.error = '';
          const resolve = updateSlowResolve;
          updateSlowResolve = null;
          if (resolve) resolve('cancel');
          try { if (updateAbort) updateAbort.abort(); } catch (_) {}
        }
        return sendJSON(res, updateSnapshot());
      }

      case '/api/update/continue': {
        const job = updateJob;
        if (job.state === 'slow') {
          job.state = 'downloading';
          job.error = '';
          job.message = '';
          const resolve = updateSlowResolve;
          updateSlowResolve = null;
          if (resolve) resolve('continue');
        }
        return sendJSON(res, updateSnapshot());
      }

      case '/api/update/skip': {
        const body = await readBody(req);
        const version = String(body.version || '').trim();
        if (!/^\d+(\.\d+){1,2}$/.test(version)) {
          return sendJSON(res, { ok: false, error: '版本号不正确' });
        }
        saveSettings({ skippedUpdateVersion: version });
        return sendJSON(res, { ok: true, skippedUpdateVersion: version });
      }

      case '/api/update/restart': {
        const body = await readBody(req);
        if (restartingUpdate) return sendJSON(res, { ok: false, error: '正在安装更新' });
        const version = String(body.version || '').trim();
        let info = (lastUpdateInfo && Date.now() - lastUpdateAt < 300000 &&
          (!version || lastUpdateInfo.latest === version)) ? lastUpdateInfo : null;
        if (!info || info.latest !== version) info = await fetchUpdateInfo();
        if (!info) return sendJSON(res, { ok: false, error: '无法获取更新信息' });
        if (version && info.latest !== version) {
          return sendJSON(res, { ok: false, error: '发现更新的版本，请重新检查更新' });
        }
        if (compareVersions(info.latest, VERSION) <= 0) {
          return sendJSON(res, { ok: false, error: '当前版本已是最新版本' });
        }
        if (!info.asset) return sendJSON(res, { ok: false, error: '当前发布没有可用的更新包' });
        if (!updateFileReady(info)) return sendJSON(res, { ok: false, error: '更新包尚未下载完成' });
        restartingUpdate = true;
        try {
          const r = await launchUpdateInstaller(info);
          sendJSON(res, {
            ok: true, dryRun: !!r.dryRun, command: r.command || null, version: info.latest,
          });
          if (!r.dryRun) setTimeout(() => process.exit(0), 600);
          else restartingUpdate = false;
          return;
        } catch (e) {
          restartingUpdate = false;
          return sendJSON(res, { ok: false, error: e && e.message ? e.message : String(e) });
        }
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
        // 独立配置目录：既不影响用户日常浏览器，也方便更新重启时只关闭本程序的窗口
        const profileDir = path.join(net.appDataDir(), 'browser-profile');
        try { fs.mkdirSync(profileDir, { recursive: true }); } catch (_) {}
        const child = spawn(app, [
          '--app=' + url, '--window-size=1200,820',
          '--user-data-dir=' + profileDir,
          '--no-first-run', '--no-default-browser-check',
        ], { detached: true, stdio: 'ignore' });
        launchedBrowserPid = child.pid || 0;
        if (launchedBrowserPid) {
          try { fs.writeFileSync(BROWSER_PID_FILE, String(launchedBrowserPid)); } catch (_) {}
        }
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
      cleanupOldUpdates();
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
