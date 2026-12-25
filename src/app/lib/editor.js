'use strict';
// 极简视频剪辑器：用内置 ffmpeg 拼接 / 裁剪 / 加文字字幕水印并导出 MP4
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const net = require('./net');

const DATA_DIR = net.appDataDir();
const PREVIEW_DIR = path.join(DATA_DIR, 'editor-previews');
const TEMP_DIR = path.join(DATA_DIR, 'editor-tmp');
const RECORDS_FILE = path.join(DATA_DIR, 'edits.json');
const DRAFT_FILE = path.join(DATA_DIR, 'editor-draft.json');
const MAX_CLIPS = 30;
const MAX_TITLES = 10;
const POS_ALIGN = { tl: 7, tc: 8, tr: 9, ml: 4, mc: 5, mr: 6, bl: 1, bc: 2, br: 3 };
const CORNERS = ['tl', 'tr', 'bl', 'br'];
const TITLE_SIZE = { sm: 0.045, md: 0.06, lg: 0.08 };
const WM_TEXT_SIZE = { sm: 0.028, md: 0.036, lg: 0.046 };
const WM_IMAGE_SIZE = { sm: 0.12, md: 0.18, lg: 0.25 };
const IMAGE_EXT = ['.png', '.jpg', '.jpeg', '.webp', '.bmp'];

function even(n) {
  const v = Math.round(Number(n));
  return v % 2 === 0 ? v : v + 1;
}
function isNum(v) {
  return typeof v === 'number' && isFinite(v);
}
function rmrf(dir) {
  let list;
  try { list = fs.readdirSync(dir); } catch (_) { return; }
  for (const name of list) {
    const p = path.join(dir, name);
    try {
      const st = fs.statSync(p);
      if (st.isDirectory()) rmrf(p);
      else fs.unlinkSync(p);
    } catch (_) {}
  }
  try { fs.rmdirSync(dir); } catch (_) {}
}
function ensureDir(dir) {
  try { fs.mkdirSync(dir, { recursive: true }); } catch (_) {}
}
function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
function fileExists(p) {
  try { return fs.statSync(p).isFile(); } catch (_) { return false; }
}
function sameSourcePath(a, b) {
  const x = path.resolve(String(a || ''));
  const y = path.resolve(String(b || ''));
  return process.platform === 'win32' ? x.toLowerCase() === y.toLowerCase() : x === y;
}

// ── 字体（标题 / 字幕用） ──
let fontCache;
function findFont() {
  if (fontCache !== undefined) return fontCache;
  const cands = [];
  if (process.platform === 'win32') {
    const win = process.env.WINDIR || process.env.SystemRoot || 'C:\\Windows';
    const dirs = [path.join(win, 'Fonts'), path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'Windows', 'Fonts')];
    const names = [
      ['msyh.ttc', 'Microsoft YaHei', true], ['msyh.ttf', 'Microsoft YaHei', true],
      ['msyhbd.ttc', 'Microsoft YaHei', true], ['msyhbd.ttf', 'Microsoft YaHei', true],
      ['simhei.ttf', 'SimHei', true], ['simsun.ttc', 'SimSun', true], ['simsun.ttf', 'SimSun', true],
      ['msjh.ttc', 'Microsoft JhengHei', true], ['msjh.ttf', 'Microsoft JhengHei', true],
      ['Deng.ttf', 'DengXian', true], ['arialuni.ttf', 'Arial Unicode MS', true],
      ['arial.ttf', 'Arial', false], ['segoeui.ttf', 'Segoe UI', false],
    ];
    for (const d of dirs) {
      if (!d) continue;
      for (const n of names) cands.push([path.join(d, n[0]), n[1], n[2]]);
    }
  } else if (process.platform === 'darwin') {
    cands.push(['/System/Library/Fonts/PingFang.ttc', 'PingFang SC', true]);
    cands.push(['/System/Library/Fonts/Supplemental/Arial Unicode.ttf', 'Arial Unicode MS', true]);
    cands.push(['/Library/Fonts/Arial Unicode.ttf', 'Arial Unicode MS', true]);
  } else {
    cands.push(['/usr/share/fonts/truetype/wqy/wqy-microhei.ttc', 'WenQuanYi Micro Hei', true]);
    cands.push(['/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc', 'Noto Sans CJK SC', true]);
    cands.push(['/system/fonts/NotoSansCJK-Regular.ttc', 'Noto Sans CJK SC', true]);
    cands.push(['/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 'DejaVu Sans', false]);
  }
  for (const c of cands) {
    if (fileExists(c[0])) { fontCache = { file: c[0], family: c[1], cjk: c[2] }; return fontCache; }
  }
  fontCache = { file: '', family: 'Arial', cjk: false };
  return fontCache;
}

// ── ASS 文本 ──
function bgr(hex) {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(String(hex || ''));
  if (!m) return 'FFFFFF';
  const s = m[1].toUpperCase();
  return s.slice(4, 6) + s.slice(2, 4) + s.slice(0, 2);
}
function decodeSrt(buf) {
  if (buf.length >= 2) {
    if (buf[0] === 0xFE && buf[1] === 0xFF) {
      try { return require('iconv-lite').decode(buf.slice(2), 'utf16be').replace(/^\uFEFF/, ''); } catch (_) {}
    }
    if (buf[0] === 0xFF && buf[1] === 0xFE) {
      try { return require('iconv-lite').decode(buf.slice(2), 'utf16le').replace(/^\uFEFF/, ''); } catch (_) {}
    }
  }
  let text = buf.toString('utf8');
  if (text.indexOf('\uFFFD') >= 0) {
    try { text = require('iconv-lite').decode(buf, 'gb18030'); } catch (_) {}
  }
  return text.replace(/^\uFEFF/, '');
}
function srtTime(h, m, s, frac) {
  let ms = String(frac || '0');
  while (ms.length < 3) ms += '0';
  ms = ms.slice(0, 3);
  return parseInt(h, 10) * 3600 + parseInt(m, 10) * 60 + parseInt(s, 10) + parseInt(ms, 10) / 1000;
}
function parseSrt(text) {
  const blocks = String(text || '').replace(/\r/g, '').split(/\n{2,}/);
  const cues = [];
  for (const block of blocks) {
    const lines = block.split('\n').map((x) => x.trim());
    if (!lines.length) continue;
    let idx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].indexOf('-->') >= 0) { idx = i; break; }
    }
    if (idx < 0) continue;
    const tm = /(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/.exec(lines[idx]);
    if (!tm) continue;
    const start = srtTime(tm[1], tm[2], tm[3], tm[4]);
    const end = srtTime(tm[5], tm[6], tm[7], tm[8]);
    if (end <= start) continue;
    let body = lines.slice(idx + 1).join('\n').trim();
    if (!body) continue;
    body = body
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/?(?:i|b|u|font)(?:\s[^>]*)?>/gi, '')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ');
    cues.push({ start, end, text: body });
    if (cues.length >= 2000) break;
  }
  return cues;
}
function assText(raw) {
  return String(raw == null ? '' : raw)
    .replace(/\r/g, '')
    .replace(/\\/g, '＼')
    .replace(/\{/g, '｛')
    .replace(/\}/g, '｝')
    .replace(/\n/g, '\\N');
}
function assTime(t) {
  t = Math.max(0, Number(t) || 0);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = Math.floor(t % 60);
  const cs = Math.floor((t - Math.floor(t)) * 100);
  const p = (n) => String(n).padStart(2, '0');
  return h + ':' + p(m) + ':' + p(s) + '.' + p(cs);
}
function posXY(pos, W, H) {
  const mx = Math.round(W * 0.05);
  const my = Math.round(H * 0.05);
  let x = W / 2;
  let y = H / 2;
  if (pos === 'tl' || pos === 'ml' || pos === 'bl') x = mx;
  else if (pos === 'tr' || pos === 'mr' || pos === 'br') x = W - mx;
  if (pos === 'tl' || pos === 'tc' || pos === 'tr') y = my;
  else if (pos === 'bl' || pos === 'bc' || pos === 'br') y = H - my;
  return { x: Math.round(x), y: Math.round(y), an: POS_ALIGN[pos] || 5 };
}
function makeAss(opts) {
  const { W, H, total, titles, cues, wmText, font, hasSubs } = opts;
  const base = Math.min(W, H);
  const outline = Math.max(1, Math.round(base * 0.0025));
  const subSize = Math.max(14, Math.round(base * 0.055));
  const marginL = Math.round(W * 0.04);
  const marginV = Math.round(H * 0.05);
  const family = (font && font.family) || 'Arial';
  const events = [];
  if (hasSubs) {
    for (const cue of cues) {
      let s = cue.start;
      let e = Math.min(cue.end, total);
      if (s >= total) continue;
      if (e <= s) continue;
      events.push({ layer: 0, start: s, end: e, text: assText(cue.text) });
    }
  }
  for (const t of titles) {
    if (!t.text) continue;
    const size = TITLE_SIZE[t.size] || TITLE_SIZE.md;
    const fs = Math.max(12, Math.round(base * size));
    const p = posXY(t.pos, W, H);
    const text = assText(t.text);
    if (!text) continue;
    events.push({
      layer: 1, start: t.start, end: t.end,
      text: '{\\an' + p.an + '\\pos(' + p.x + ',' + p.y + ')\\fs' + fs + '\\c&H' + bgr(t.color) + '&\\b1}' + text,
    });
  }
  if (wmText && wmText.text) {
    const size = WM_TEXT_SIZE[wmText.size] || WM_TEXT_SIZE.sm;
    const fs = Math.max(12, Math.round(base * size));
    const p = posXY(wmText.pos, W, H);
    const text = assText(wmText.text);
    if (text) {
      events.push({
        layer: 2, start: 0, end: total,
        text: '{\\an' + p.an + '\\pos(' + p.x + ',' + p.y + ')\\fs' + fs + '\\c&HFFFFFF&\\alpha&H50&\\b0}' + text,
      });
    }
  }
  if (!events.length) return '';
  const lines = [
    '[Script Info]',
    'ScriptType: v4.00+',
    'PlayResX: ' + W,
    'PlayResY: ' + H,
    'ScaledBorderAndShadow: yes',
    'WrapStyle: 0',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    'Style: Default,' + family + ',' + subSize + ',&H00FFFFFF,&H000000FF,&H00000000,&H64000000,0,0,0,0,100,100,0,0,1,' + outline + ',0,2,' + marginL + ',' + marginL + ',' + marginV + ',1',
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];
  for (const ev of events) {
    lines.push('Dialogue: ' + ev.layer + ',' + assTime(ev.start) + ',' + assTime(ev.end) + ',Default,,0,0,0,,' + ev.text);
  }
  return lines.join('\n') + '\n';
}

function calcTarget(aspect, customW, customH, resolution, preview) {
  let ratio;
  if (aspect === 'custom') {
    const a = Number(customW) || 16;
    const b = Number(customH) || 9;
    ratio = clamp(a, 1, 100) / clamp(b, 1, 100);
  } else {
    const map = { '16:9': 16 / 9, '9:16': 9 / 16, '4:3': 4 / 3, '1:1': 1 };
    ratio = map[aspect] || 16 / 9;
  }
  const short = Number(resolution) === 720 ? 720 : 1080;
  let W, H;
  if (ratio >= 1) { H = short; W = Math.round(short * ratio); }
  else { W = short; H = Math.round(short / ratio); }
  W = even(W);
  H = even(H);
  if (preview) {
    const f = 640 / Math.max(W, H);
    W = even(Math.round(W * f));
    H = even(Math.round(H * f));
  }
  return { W: W, H: H, ratio: ratio };
}

function pathBaseName(p) {
  try { return path.basename(p); } catch (_) { return 'video'; }
}
function fmtErr(e) {
  return e && e.message ? e.message : String(e);
}

function createEditor(getFfmpeg, getSettings) {
  const jobs = new Map();
  const media = new Map();
  let records = [];
  try {
    const r = JSON.parse(fs.readFileSync(RECORDS_FILE, 'utf8'));
    if (Array.isArray(r)) records = r.slice(0, 100);
  } catch (_) {}
  ensureDir(PREVIEW_DIR);
  ensureDir(TEMP_DIR);

  // 删除一天前的预览文件，避免越积越多
  try {
    const now = Date.now();
    for (const name of fs.readdirSync(PREVIEW_DIR)) {
      const p = path.join(PREVIEW_DIR, name);
      try {
        const st = fs.statSync(p);
        if (st.isFile() && now - st.mtimeMs > 24 * 3600 * 1000) fs.unlinkSync(p);
      } catch (_) {}
    }
  } catch (_) {}

  function ff() {
    const exe = getFfmpeg();
    if (!exe) throw new Error('没有找到 ffmpeg，无法剪辑');
    return exe;
  }
  function addMedia(p) {
    for (const item of media) {
      if (item[1] === p) return '/api/edit/media/' + item[0];
    }
    const token = crypto.randomBytes(12).toString('hex');
    media.set(token, p);
    if (media.size > 500) {
      const first = media.keys().next().value;
      media.delete(first);
    }
    return '/api/edit/media/' + token;
  }
  function getMedia(token) {
    const p = media.get(String(token || ''));
    return p ? { path: p } : null;
  }
  function runProbe(exe, file) {
    return new Promise((resolve, reject) => {
      let child;
      try {
        child = spawn(exe, ['-hide_banner', '-i', file], { windowsHide: true });
      } catch (e) { reject(e); return; }
      let err = '';
      let done = false;
      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        try { child.kill(); } catch (_) {}
        reject(new Error('读取视频信息超时'));
      }, 30000);
      child.stderr.on('data', (c) => {
        err += c.toString('utf8');
        if (err.length > 30000) err = err.slice(-30000);
      });
      child.on('error', (e) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        reject(e);
      });
      child.on('close', () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(err);
      });
    });
  }
  const probeCache = new Map();
  async function probeOne(file) {
    const p = path.resolve(String(file || ''));
    if (!p) throw new Error('缺少文件路径');
    let st;
    try { st = fs.statSync(p); } catch (_) { throw new Error('文件不存在或无法读取：' + p); }
    if (!st.isFile()) throw new Error('请选择文件，不是文件夹：' + p);
    const cached = probeCache.get(p);
    if (cached && cached.size === st.size && cached.mtimeMs === st.mtimeMs) return cached.info;
    const exe = ff();
    const text = await runProbe(exe, p);
    const hasAudio = /Stream #\d+:\d+.*: Audio:/.test(text);
    const vlines = text.match(/Stream #\d+:\d+.*: Video:.*/g) || [];
    const vline = vlines.find((l) => !/attached pic/i.test(l)) || '';
    let duration = -1;
    const dm = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(text);
    if (dm) duration = Number(dm[1]) * 3600 + Number(dm[2]) * 60 + parseFloat(dm[3]);
    let width = 0;
    let height = 0;
    const wh = /(\d{2,5})x(\d{2,5})/.exec(vline);
    if (wh) { width = Number(wh[1]); height = Number(wh[2]); }
    const info = { video: !!vline, audio: hasAudio, duration, width, height };
    probeCache.set(p, { size: st.size, mtimeMs: st.mtimeMs, info });
    if (probeCache.size > 200) {
      const first = probeCache.keys().next().value;
      probeCache.delete(first);
    }
    return info;
  }
  async function probePaths(paths) {
    const list = (Array.isArray(paths) ? paths : [paths]).map((x) => String(x || '')).filter(Boolean).slice(0, 50);
    const items = [];
    const errors = [];
    for (const p of list) {
      try {
        const info = await probeOne(p);
        if (!info.video) throw new Error('这个文件里没有视频画面');
        if (!(info.duration > 0)) throw new Error('读不到视频时长');
        items.push({
          path: path.resolve(p), name: pathBaseName(p), duration: info.duration,
          width: info.width, height: info.height, hasAudio: info.audio,
          mediaUrl: addMedia(path.resolve(p)),
        });
      } catch (e) {
        errors.push({ path: String(p), error: fmtErr(e) });
      }
    }
    return { items, errors };
  }

  function saveDraft(project, selected) {
    if (!project || typeof project !== 'object') throw new Error('草稿数据不正确');
    const payload = { savedAt: Date.now(), selected: Number(selected) || 0, project: project };
    const text = JSON.stringify(payload, null, 2);
    if (text.length > 2 * 1024 * 1024) throw new Error('草稿太大了，保存失败');
    fs.writeFileSync(DRAFT_FILE, text, 'utf8');
  }
  function clearDraft() {
    try { fs.unlinkSync(DRAFT_FILE); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  async function loadDraft() {
    let saved;
    try {
      saved = JSON.parse(fs.readFileSync(DRAFT_FILE, 'utf8'));
    } catch (_) {
      return { draft: null, selected: 0, warnings: [] };
    }
    const project = saved && saved.project ? saved.project : null;
    if (!project || !Array.isArray(project.clips) || !project.clips.length) {
      return { draft: null, selected: 0, warnings: [] };
    }
    const warnings = [];
    const clips = [];
    const src = project.clips.slice(0, MAX_CLIPS);
    for (let i = 0; i < src.length; i++) {
      const c = src[i] || {};
      let p = String(c.path || '').trim();
      if (!p) { warnings.push('草稿第 ' + (i + 1) + ' 个片段没有文件路径，已跳过'); continue; }
      p = path.resolve(p);
      let info;
      try { info = await probeOne(p); } catch (e) {
        warnings.push('草稿片段文件找不到：' + pathBaseName(p));
        continue;
      }
      if (!info.video || !(info.duration > 0)) {
        warnings.push('草稿片段不是可用视频：' + pathBaseName(p));
        continue;
      }
      let start = Number(c.start);
      if (!isFinite(start)) start = 0;
      let end = c.end === null || c.end === undefined || c.end === '' ? info.duration : Number(c.end);
      if (!isFinite(end)) end = info.duration;
      start = clamp(start, 0, info.duration);
      end = clamp(end, 0, info.duration);
      if (start >= info.duration || end - start < 0.1) {
        warnings.push('草稿片段裁剪区间无效，已跳过：' + pathBaseName(p));
        continue;
      }
      clips.push({
        path: p, name: pathBaseName(p), duration: info.duration, width: info.width, height: info.height,
        hasAudio: !!info.audio, start: start, end: end, mediaUrl: addMedia(p),
      });
    }
    if (!clips.length) return { draft: null, selected: 0, warnings };
    let subtitlePath = String(project.subtitlePath || '');
    if (subtitlePath && !fileExists(subtitlePath)) {
      warnings.push('草稿里的 SRT 字幕文件找不到了，已移除');
      subtitlePath = '';
    }
    let wmImage = project.wmImage && typeof project.wmImage === 'object' ? Object.assign({}, project.wmImage) : {};
    if (wmImage.path && !fileExists(wmImage.path)) {
      warnings.push('草稿里的水印图片找不到了，已移除');
      wmImage.path = '';
    }
    const draft = Object.assign({}, project, { clips: clips, subtitlePath: subtitlePath, wmImage: wmImage });
    let selected = parseInt(saved.selected, 10) || 0;
    if (selected < 0 || selected >= clips.length) selected = 0;
    return { draft: draft, selected: selected, warnings: warnings };
  }

  function validateProject(raw) {
    if (!raw || typeof raw !== 'object') throw new Error('剪辑数据为空');
    return raw;
  }
  async function uniqueProbes(clips) {
    const out = new Map();
    const result = [];
    for (const c of clips) {
      const p = path.resolve(String((c && c.path) || ''));
      let info = out.get(p);
      if (!info) {
        info = await probeOne(p);
        out.set(p, info);
      }
      result.push(info);
    }
    return result;
  }
  function normTitles(raw, total) {
    const arr = Array.isArray(raw) ? raw.slice(0, MAX_TITLES) : [];
    const out = [];
    for (const t of arr) {
      if (!t || !String(t.text || '').trim()) continue;
      let start = Number(t.start);
      if (!isFinite(start)) start = 0;
      let end = t.end;
      if (end === null || end === undefined || end === '') end = total;
      else end = Number(end);
      if (!isFinite(end)) end = total;
      if (start < 0) start = 0;
      if (start >= total) continue;
      if (end > total) end = total;
      if (end <= start) throw new Error('标题「' + String(t.text).slice(0, 16) + '」的出现时间不正确');
      out.push({
        text: String(t.text).slice(0, 500), start, end,
        pos: POS_ALIGN[t.pos] ? t.pos : 'bc',
        size: TITLE_SIZE[t.size] ? t.size : 'md',
        color: /^#[0-9a-fA-F]{6}$/.test(String(t.color || '')) ? t.color : '#ffffff',
      });
    }
    return out;
  }
  function normWmText(raw) {
    const t = raw && typeof raw === 'object' ? raw : {};
    return {
      text: String(t.text || '').slice(0, 200),
      pos: POS_ALIGN[t.pos] ? t.pos : 'br',
      size: WM_TEXT_SIZE[t.size] ? t.size : 'sm',
    };
  }
  function normWmImage(raw) {
    const t = raw && typeof raw === 'object' ? raw : {};
    let p = String(t.path || '').trim();
    if (p) p = path.resolve(p);
    if (p && !fileExists(p)) throw new Error('水印图片不存在：' + p);
    const opacity = isNum(Number(t.opacity)) ? clamp(Number(t.opacity), 0, 100) : 80;
    return {
      path: p,
      pos: CORNERS.indexOf(t.pos) >= 0 ? t.pos : 'br',
      size: WM_IMAGE_SIZE[t.size] ? t.size : 'md',
      opacity: opacity,
    };
  }
  async function normalizeProject(raw) {
    validateProject(raw);
    let rawClips = Array.isArray(raw.clips) ? raw.clips : [];
    if (!rawClips.length) throw new Error('还没有添加视频片段');
    if (rawClips.length > MAX_CLIPS) throw new Error('片段太多了，最多 ' + MAX_CLIPS + ' 段');
    const metas = await uniqueProbes(rawClips.map((c) => ({ path: c && c.path })));
    const clips = [];
    let total = 0;
    for (let i = 0; i < rawClips.length; i++) {
      const c = rawClips[i] || {};
      const meta = metas[i];
      if (!meta.video) throw new Error('第 ' + (i + 1) + ' 个文件没有视频画面');
      if (!(meta.duration > 0)) throw new Error('第 ' + (i + 1) + ' 个文件读不到时长');
      let start = Number(c.start);
      if (!isFinite(start)) start = 0;
      let end = c.end === null || c.end === undefined || c.end === '' ? meta.duration : Number(c.end);
      if (!isFinite(end)) end = meta.duration;
      start = clamp(start, 0, meta.duration);
      end = clamp(end, 0, meta.duration);
      if (start >= meta.duration || end - start < 0.1) {
        throw new Error('第 ' + (i + 1) + ' 个片段的裁剪区间太短或为空');
      }
      const name = pathBaseName(c.path);
      clips.push({
        path: path.resolve(String(c.path || '')), name: name || 'video',
        start: start, end: end, hasAudio: !!meta.audio, duration: meta.duration,
      });
      total += end - start;
    }
    if (!(total > 0.05)) throw new Error('成片时长太短');
    const aspectRaw = String(raw.aspect || '16:9');
    const aspect = ['16:9', '9:16', '4:3', '1:1', 'custom'].indexOf(aspectRaw) >= 0 ? aspectRaw : '16:9';
    const target = calcTarget(aspect, raw.customW, raw.customH, raw.resolution, false);
    const previewTarget = calcTarget(aspect, raw.customW, raw.customH, raw.resolution, true);
    const rotateRaw = Number(raw.rotate);
    const rotate = [0, 90, 180, 270].indexOf(rotateRaw) >= 0 ? rotateRaw : 0;
    const titles = normTitles(raw.titles, total);
    const wmText = normWmText(raw.wmText);
    const wmImage = normWmImage(raw.wmImage);
    let subtitlePath = String(raw.subtitlePath || '').trim();
    if (subtitlePath) {
      subtitlePath = path.resolve(subtitlePath);
      if (!fileExists(subtitlePath)) throw new Error('SRT 字幕文件不存在：' + subtitlePath);
    }
    const volume = isNum(Number(raw.volume)) ? clamp(Number(raw.volume), 0, 200) : 100;
    const subtitleAuto = !!raw.subtitleAuto;
    const subtitleOffset = isNum(Number(raw.subtitleOffset)) ? clamp(Number(raw.subtitleOffset), -600, 600) : 0;
    if (subtitleAuto && subtitlePath) {
      const first = clips[0].path;
      if (clips.some((c) => !sameSourcePath(c.path, first))) {
        throw new Error('自动对齐字幕只支持同一个原视频切出来的片段；多个来源请取消自动对齐，改用字幕偏移');
      }
    }
    return {
      clips: clips,
      total: total,
      aspect: aspect,
      fit: raw.fit === 'fill' ? 'fill' : 'fit',
      resolution: Number(raw.resolution) === 720 ? 720 : 1080,
      rotate: rotate,
      hflip: !!raw.hflip,
      vflip: !!raw.vflip,
      volume: volume,
      mute: !!raw.mute,
      titles: titles,
      wmText: wmText,
      wmImage: wmImage,
      subtitlePath: subtitlePath,
      subtitleAuto: subtitleAuto,
      subtitleOffset: subtitleOffset,
      outputName: String(raw.outputName || '').trim(),
      target: target,
      previewTarget: previewTarget,
    };
  }

  async function start(raw, opts) {
    const preview = !!(opts && opts.preview);
    const proj = await normalizeProject(raw);
    const ffmpeg = ff();
    const jobId = 'y' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
    const tmpDir = path.join(TEMP_DIR, jobId);
    ensureDir(tmpDir);
    ensureDir(path.join(tmpDir, 'fonts'));
    const warnings = [];
    const font = findFont();
    const target = preview ? proj.previewTarget : proj.target;
    const W = target.W;
    const H = target.H;

    let cues = [];
    if (proj.subtitlePath) {
      let buf;
      try { buf = fs.readFileSync(proj.subtitlePath); } catch (_) { throw new Error('SRT 字幕文件读取失败'); }
      if (buf.length > 3 * 1024 * 1024) throw new Error('SRT 字幕文件太大了（超过 3MB）');
      cues = parseSrt(decodeSrt(buf));
      if (!cues.length) throw new Error('SRT 字幕文件里没有读到字幕');
    }
    if (cues.length && proj.subtitleAuto) {
      const offsets = [];
      let at = 0;
      for (const c of proj.clips) { offsets.push(at); at += c.end - c.start; }
      const mapped = [];
      for (const cue of cues) {
        for (let i = 0; i < proj.clips.length; i++) {
          const clip = proj.clips[i];
          const os = Math.max(cue.start, clip.start);
          const oe = Math.min(cue.end, clip.end);
          if (oe - os > 0.001) {
            mapped.push({
              start: offsets[i] + (os - clip.start),
              end: offsets[i] + (oe - clip.start),
              text: cue.text,
            });
          }
        }
      }
      cues = mapped.sort((a, b) => a.start - b.start);
      if (!cues.length) warnings.push('字幕按原视频自动对齐后没有落在成片里');
    }
    if (cues.length && proj.subtitleOffset) {
      cues = cues.map((c) => ({
        start: Math.max(0, c.start + proj.subtitleOffset),
        end: Math.max(0, c.end + proj.subtitleOffset),
        text: c.text,
      })).filter((c) => c.end > 0.01 && c.start < proj.total + 0.01);
    }
    const wmText = proj.wmText.text ? proj.wmText : null;
    let hasAss = proj.titles.length > 0 || cues.length > 0 || !!wmText;
    let assWritten = false;
    const hasLogo = !!proj.wmImage.path;
    if (hasAss) {
      let cjk = false;
      const checkText = (proj.titles.map((t) => t.text).join('') + cues.map((c) => c.text).join('') + (wmText ? wmText.text : ''));
      cjk = /[^\u0000-\u007f]/.test(checkText);
      if (font.file) {
        try { fs.copyFileSync(font.file, path.join(tmpDir, 'fonts', path.basename(font.file))); } catch (_) {}
      }
      if (cjk && !font.cjk) warnings.push('没有找到中文字体，标题 / 字幕中的中文可能显示不出来');
      const ass = makeAss({
        W: W, H: H, total: proj.total, titles: proj.titles, cues: cues,
        wmText: wmText, font: font, hasSubs: cues.length > 0,
      });
      if (ass) {
        fs.writeFileSync(path.join(tmpDir, 'subs.ass'), ass, 'utf8');
        assWritten = true;
      } else {
        hasAss = false;
      }
    }
    let logoW = 0;
    if (hasLogo) {
      const pct = WM_IMAGE_SIZE[proj.wmImage.size] || WM_IMAGE_SIZE.md;
      logoW = Math.max(24, Math.round(W * pct));
      const alpha = clamp(proj.wmImage.opacity / 100, 0, 1);
      if (alpha <= 0) warnings.push('水印图片透明度是 0，图片水印不会显示');
    }

    // 目标文件
    let outPath;
    let base = '';
    if (preview) {
      outPath = path.join(PREVIEW_DIR, 'preview-' + jobId + '.mp4');
    } else {
      const saveDir = getSettings().saveDir || '';
      ensureDir(saveDir);
      base = proj.outputName || (path.parse(proj.clips[0].name).name + ' (剪辑)');
      base = net.safeName(base.replace(/\.mp4$/i, ''));
      outPath = net.uniqueFile(saveDir, base, 'mp4');
    }

    // 拼滤镜
    const parts = [];
    for (let i = 0; i < proj.clips.length; i++) {
      const c = proj.clips[i];
      const s = c.start.toFixed(3);
      const e = c.end.toFixed(3);
      let vf = 'trim=start=' + s + ':end=' + e + ',setpts=PTS-STARTPTS';
      if (proj.rotate === 90) vf += ',transpose=1';
      else if (proj.rotate === 180) vf += ',hflip,vflip';
      else if (proj.rotate === 270) vf += ',transpose=2';
      if (proj.hflip) vf += ',hflip';
      if (proj.vflip) vf += ',vflip';
      if (proj.fit === 'fill') vf += ',scale=' + W + ':' + H + ':force_original_aspect_ratio=increase,crop=' + W + ':' + H;
      else vf += ',scale=' + W + ':' + H + ':force_original_aspect_ratio=decrease,pad=' + W + ':' + H + ':(ow-iw)/2:(oh-ih)/2:color=black';
      vf += ',fps=30,setsar=1,format=yuv420p';
      parts.push('[' + i + ':v]' + vf + '[v' + i + ']');
      if (c.hasAudio) {
        parts.push('[' + i + ':a]atrim=start=' + s + ':end=' + e + ',asetpts=PTS-STARTPTS,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo:sample_rates=48000[a' + i + ']');
      } else {
        const dur = (c.end - c.start).toFixed(3);
        parts.push('anullsrc=sample_rate=48000:channel_layout=stereo,atrim=duration=' + dur + ',asetpts=PTS-STARTPTS,aformat=sample_fmts=fltp:channel_layouts=stereo:sample_rates=48000[a' + i + ']');
      }
    }
    let catIn = '';
    for (let i = 0; i < proj.clips.length; i++) catIn += '[v' + i + '][a' + i + ']';
    parts.push(catIn + 'concat=n=' + proj.clips.length + ':v=1:a=1[basev][basea]');
    let vlabel = 'basev';
    if (hasLogo) {
      const lm = proj.wmImage;
      const alpha = clamp(lm.opacity / 100, 0, 1);
      parts.push('[' + proj.clips.length + ':v]scale=' + logoW + ':-2,format=rgba,colorchannelmixer=aa=' + alpha.toFixed(3) + '[wm]');
      let x, y;
      const mx = Math.round(W * 0.04);
      const my = Math.round(H * 0.04);
      if (lm.pos === 'tl') { x = mx; y = my; }
      else if (lm.pos === 'tr') { x = 'W-w-' + mx; y = my; }
      else if (lm.pos === 'bl') { x = mx; y = 'H-h-' + my; }
      else { x = 'W-w-' + mx; y = 'H-h-' + my; }
      parts.push('[' + vlabel + '][wm]overlay=' + x + ':' + y + ':shortest=1[wmlogo]');
      vlabel = 'wmlogo';
    }
    if (assWritten) {
      const fdir = font.file ? ':fontsdir=fonts' : '';
      parts.push('[' + vlabel + ']ass=subs.ass' + fdir + '[assv]');
      vlabel = 'assv';
    }
    const vol = proj.mute ? 0 : proj.volume / 100;
    parts.push('[basea]volume=' + vol.toFixed(3) + '[aout]');
    const graph = parts.join(';');
    if (graph.length > 28000) throw new Error('片段太多，滤镜太长，请减少片段数');

    const args = ['-y', '-hide_banner', '-loglevel', 'error', '-progress', 'pipe:1', '-nostats'];
    for (const c of proj.clips) args.push('-i', c.path);
    if (hasLogo) args.push('-loop', '1', '-framerate', '30', '-i', proj.wmImage.path);
    args.push('-filter_complex', graph, '-map', '[' + vlabel + ']', '-map', '[aout]');
    args.push('-t', proj.total.toFixed(3));
    args.push('-c:v', 'libx264', '-preset', preview ? 'ultrafast' : 'veryfast', '-crf', preview ? '30' : '23', '-pix_fmt', 'yuv420p');
    args.push('-c:a', 'aac', '-b:a', preview ? '96k' : '160k');
    args.push('-movflags', '+faststart', '-max_muxing_queue_size', '1024', outPath);
    if (args.join(' ').length > 30000) throw new Error('片段太多，命令行太长，请减少片段数');

    const job = {
      id: jobId, state: 'running', percent: 0, preview: preview,
      name: path.basename(outPath), out: outPath, error: '', warning: warnings.join('；'),
      size: 0, duration: proj.total, title: base,
    };
    jobs.set(jobId, job);

    const cleanup = () => {
      try { rmrf(tmpDir); } catch (_) {}
    };
    let finished = false;
    const finish = (ok, errMsg) => {
      if (finished) return;
      finished = true;
      cleanup();
      if (ok) {
        try { job.size = fs.statSync(outPath).size; } catch (_) {}
        job.state = 'done';
        job.percent = 100;
        if (preview) job.mediaUrl = addMedia(outPath);
        else {
          try {
            records.unshift({
              id: jobId, name: job.name, title: job.title || base, out: outPath,
              time: Date.now(), size: job.size, duration: proj.total,
            });
            records = records.slice(0, 100);
            fs.writeFileSync(RECORDS_FILE, JSON.stringify(records, null, 2));
          } catch (_) {}
        }
      } else {
        job.state = 'fail';
        job.error = errMsg || '剪辑导出失败';
        try { if (fs.existsSync(outPath)) fs.unlinkSync(outPath); } catch (_) {}
      }
      const timer = setTimeout(() => jobs.delete(jobId), 30 * 60 * 1000);
      if (timer.unref) timer.unref();
    };

    let child;
    try {
      child = spawn(ffmpeg, args, { cwd: tmpDir, windowsHide: true });
    } catch (e) {
      finish(false, fmtErr(e));
      return { id: jobId, preview: preview };
    }
    let stdoutBuf = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdoutBuf += chunk.toString('utf8');
      let idx;
      while ((idx = stdoutBuf.indexOf('\n')) >= 0) {
        const line = stdoutBuf.slice(0, idx).trim();
        stdoutBuf = stdoutBuf.slice(idx + 1);
        const m = /^out_time_(?:us|ms)=(\d+)/.exec(line);
        if (m) {
          const sec = Number(m[1]) / 1000000;
          job.percent = Math.max(0, Math.min(99, Math.round(sec / proj.total * 100)));
        }
      }
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
      if (stderr.length > 30000) stderr = stderr.slice(-30000);
    });
    child.on('error', (e) => finish(false, fmtErr(e)));
    child.on('close', (code) => {
      if (code === 0) finish(true);
      else {
        const tail = stderr.split(/\r?\n/).filter(Boolean).slice(-3).join(' | ');
        finish(false, 'ffmpeg 剪辑失败：' + (tail || ('退出码 ' + code)));
      }
    });
    return { id: jobId, preview: preview };
  }

  function status(id) {
    const job = jobs.get(String(id || ''));
    if (!job) return null;
    return job;
  }
  function getRecords() {
    return records.slice(0, 50);
  }
  return { probe: probePaths, start: start, status: status, records: getRecords, getMedia: getMedia,
    saveDraft: saveDraft, loadDraft: loadDraft, clearDraft: clearDraft };
}

module.exports = { createEditor };
