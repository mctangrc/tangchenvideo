'use strict';
// 通用网络与工具
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const UA_PC = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const UA_MOBILE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

function headers({ referer, cookie, ua } = {}) {
  const h = { 'User-Agent': ua || UA_PC, 'Accept': '*/*', 'Accept-Language': 'zh-CN,zh;q=0.9' };
  if (referer) h['Referer'] = referer;
  if (cookie) h['Cookie'] = cookie;
  return h;
}

async function getText(url, opts = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeout || 30000);
  try {
    const r = await fetch(url, { headers: headers(opts), redirect: 'follow', signal: ctrl.signal });
    const buf = Buffer.from(await r.arrayBuffer());
    return buf.toString('utf8');
  } finally {
    clearTimeout(timer);
  }
}

async function getJSON(url, opts = {}) {
  const t = await getText(url, opts);
  return JSON.parse(t);
}

async function postJSON(url, body, opts = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeout || 30000);
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { ...headers(opts), 'Content-Type': 'application/json;charset=UTF-8' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
      signal: ctrl.signal,
    });
    return { text: await r.text(), headers: r.headers, status: r.status };
  } finally {
    clearTimeout(timer);
  }
}

async function redirectOf(url, ua = UA_MOBILE) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20000);
    try {
      const r = await fetch(url, { headers: headers({ ua }), redirect: 'follow', signal: ctrl.signal });
      try { await r.arrayBuffer(); } catch (_) {}
      return r.url || url;
    } finally {
      clearTimeout(timer);
    }
  } catch (e) {
    return url;
  }
}

// 截取配平的花括号 JSON
function sliceJSON(s, start) {
  if (start < 0 || start >= s.length) return '';
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return s.slice(start, i + 1);
    }
  }
  return '';
}

// 在任意对象里递归找第一个满足条件的对象
function findObject(v, match, depth = 0) {
  if (depth > 12 || v == null) return null;
  if (Array.isArray(v)) {
    for (const x of v) {
      const r = findObject(x, match, depth + 1);
      if (r) return r;
    }
    return null;
  }
  if (typeof v === 'object') {
    if (match(v)) return v;
    for (const k of Object.keys(v)) {
      const r = findObject(v[k], match, depth + 1);
      if (r) return r;
    }
  }
  return null;
}

const s = (v) => (v == null ? '' : typeof v === 'string' ? v : String(v));
const n = (v) => {
  if (v == null) return 0;
  if (typeof v === 'number') return v;
  const f = parseFloat(String(v).replace(/[^\d.-]/g, ''));
  return Number.isFinite(f) ? f : 0;
};

function wan(num) {
  if (!num || num <= 0) return '0';
  if (num < 10000) return String(Math.round(num));
  if (num < 1e8) return (num / 10000).toFixed(1) + '万';
  return (num / 1e8).toFixed(1) + '亿';
}

function stripTags(str) {
  if (!str) return '';
  return String(str).replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"').replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").trim();
}

function parseDuration(str) {
  if (!str) return -1;
  let total = 0;
  for (const p of String(str).split(':')) {
    const v = parseInt(p, 10);
    if (Number.isNaN(v)) return -1;
    total = total * 60 + v;
  }
  return total;
}

function md5(str) {
  return crypto.createHash('md5').update(str, 'utf8').digest('hex');
}

function safeName(str) {
  let out = String(str || 'video')
    .replace(/[\\/:*?"<>|\r\n\t]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  if (out.length > 70) out = out.slice(0, 70).trim();
  return out || 'video';
}

function fmtSize(b) {
  if (!b || b <= 0) return '';
  if (b < 1024) return b + ' B';
  if (b < 1048576) return (b / 1024).toFixed(0) + ' KB';
  if (b < 1073741824) return (b / 1048576).toFixed(1) + ' MB';
  return (b / 1073741824).toFixed(2) + ' GB';
}

function appDataDir() {
  const base = process.env.APPDATA || path.join(os.homedir(), '.videohub');
  const dir = process.env.APPDATA ? path.join(base, 'VideoHub') : base;
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function uniqueFile(dir, base, ext) {
  let p = path.join(dir, `${base}.${ext}`);
  let i = 1;
  while (fs.existsSync(p)) {
    p = path.join(dir, `${base} (${i}).${ext}`);
    i++;
  }
  return p;
}

function uniqueDir(parent, base) {
  let p = path.join(parent, base);
  let i = 1;
  while (fs.existsSync(p)) {
    try {
      if (fs.readdirSync(p).length === 0) return p;
    } catch (_) {}
    p = path.join(parent, `${base} (${i})`);
    i++;
  }
  return p;
}

// 兼容 Node 13 的 fetch（node-fetch v2 的 body 是 Node 流，不是 Web ReadableStream）
function bodyReader(res) {
  const body = res && res.body;
  if (!body) return null;
  if (typeof body.getReader === 'function') return body.getReader();
  if (typeof body[Symbol.asyncIterator] === 'function') {
    const it = body[Symbol.asyncIterator]();
    return {
      async read() {
        const step = await it.next();
        return { done: !!step.done, value: step.value == null ? undefined : Buffer.from(step.value) };
      },
      cancel() {
        try { if (typeof body.destroy === 'function') body.destroy(); } catch (_) {}
        try { if (typeof it.return === 'function') it.return(); } catch (_) {}
        return Promise.resolve();
      },
    };
  }
  return null;
}

function extOf(url, fallback) {
  let u = String(url || '').toLowerCase();
  const q = u.indexOf('?');
  if (q > 0) u = u.slice(0, q);
  for (const e of ['jpg', 'jpeg', 'png', 'webp', 'gif', 'mp4', 'm4a']) {
    if (u.endsWith('.' + e)) return e === 'jpeg' ? 'jpg' : e;
  }
  return fallback || 'jpg';
}

module.exports = {
  UA_PC, UA_MOBILE, headers, getText, getJSON, postJSON, redirectOf, sliceJSON, findObject,
  s, n, wan, stripTags, parseDuration, md5, safeName, fmtSize, appDataDir,
  uniqueFile, uniqueDir, extOf, bodyReader,
};
