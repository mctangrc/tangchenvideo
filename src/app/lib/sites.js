'use strict';
// 各站点解析：哔哩哔哩 / 抖音 / 快手 / 小红书 / 网页图片
const crypto = require('crypto');
const {
  UA_PC, UA_MOBILE, getText, getJSON, postJSON, redirectOf, sliceJSON, findObject,
  s, n, wan, stripTags, parseDuration, md5,
} = require('./net');

const DOUYIN_SECSALT = 'A96D855A08C0A9707F8BEF0D9A527E4E';

function cookieValue(raw, name) {
  const parts = String(raw || '').split(';');
  for (const part of parts) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    if (part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return '';
}

// ───────────── 哔哩哔哩 ─────────────
let buvid = null;
let mixin = null;

const QN = {
  127: '8K 超清', 126: '杜比视界', 125: 'HDR 真彩', 120: '4K 超清',
  116: '1080P60 高帧率', 112: '1080P+ 高码率', 80: '1080P 高清',
  74: '720P60 高帧率', 64: '720P 高清', 32: '480P 清晰', 16: '360P 流畅',
};
const WBI_TAB = [
  46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35,
  27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13,
  37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4,
  22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52,
];

async function biliBuvid() {
  if (buvid) return buvid;
  const j = await getJSON('https://api.bilibili.com/x/frontend/finger/spi', { referer: 'https://www.bilibili.com/' });
  buvid = (j.data && j.data.b_3) || '';
  return buvid;
}

async function biliCookie(settings) {
  const b = await biliBuvid();
  const extra = (settings.biliCookie || '').trim();
  const base = `buvid3=${b}; b_nut=0`;
  if (!extra) return base;
  return extra.endsWith(';') ? `${extra} ${base}` : `${extra}; ${base}`;
}

async function biliMixin(settings) {
  if (mixin) return mixin;
  const j = await getJSON('https://api.bilibili.com/x/web-interface/nav',
    { referer: 'https://www.bilibili.com/', cookie: await biliCookie(settings) });
  const wbi = (j.data && j.data.wbi_img) || {};
  const base = (u) => {
    const f = String(u).split('/').pop();
    return f.includes('.') ? f.slice(0, f.lastIndexOf('.')) : f;
  };
  const raw = base(wbi.img_url || '') + base(wbi.sub_url || '');
  let out = '';
  for (const i of WBI_TAB) if (i < raw.length) out += raw[i];
  mixin = out.slice(0, 32);
  return mixin;
}

async function biliWBI(url, settings) {
  const mk = await biliMixin(settings);
  const u = new URL(url);
  const params = {};
  for (const [k, v] of u.searchParams) params[k] = v;
  params.wts = String(Math.floor(Date.now() / 1000));
  const keys = Object.keys(params).sort();
  const q = keys.map((k) => {
    const v = String(params[k]).replace(/[!'()*]/g, '');
    return `${encodeURIComponent(k)}=${encodeURIComponent(v)}`;
  }).join('&');
  const rid = md5(q + mk);
  return `${u.origin}${u.pathname}?${q}&w_rid=${rid}`;
}

async function biliSearch(kw, page, settings) {
  const ck = await biliCookie(settings);
  const url = 'https://api.bilibili.com/x/web-interface/search/type?search_type=video'
    + `&keyword=${encodeURIComponent(kw)}&page=${page}&page_size=30&order=totalrank`;
  let j = await getJSON(url, { referer: 'https://search.bilibili.com/', cookie: ck });
  if (j.code !== 0) {
    try {
      const signed = await biliWBI(url, settings);
      const j2 = await getJSON(signed, { referer: 'https://search.bilibili.com/', cookie: ck });
      if (j2.code === 0) j = j2;
    } catch (_) {}
  }
  if (j.code !== 0) throw new Error(`哔哩哔哩搜索失败（code ${j.code}）`);
  const list = (j.data && j.data.result) || [];
  return list.filter((x) => x.type === 'video').map((x) => ({
    site: '哔哩哔哩',
    id: x.bvid,
    title: stripTags(x.title),
    author: stripTags(x.author),
    cover: String(x.pic || '').startsWith('//') ? 'https:' + x.pic : x.pic,
    pageUrl: 'https://www.bilibili.com/video/' + x.bvid,
    duration: parseDuration(x.duration),
    plays: wan(n(x.play)),
    extra: '弹幕 ' + wan(n(x.video_review)),
    desc: stripTags(x.description),
  }));
}

function biliBvidOf(text) {
  const m = /BV[0-9A-Za-z]{10}/.exec(text);
  return m ? m[0] : '';
}

async function biliDetail(bvid, settings) {
  const ck = await biliCookie(settings);
  const j = await getJSON('https://api.bilibili.com/x/web-interface/view?bvid=' + bvid,
    { referer: 'https://www.bilibili.com/', cookie: ck });
  if (j.code !== 0) throw new Error('获取视频信息失败：' + (j.message || j.code));
  const d = j.data;
  return {
    site: '哔哩哔哩', id: bvid, title: d.title, author: d.owner && d.owner.name,
    cover: d.pic, pageUrl: 'https://www.bilibili.com/video/' + bvid,
    duration: n(d.duration), plays: wan(n(d.stat && d.stat.view)),
    extra: '弹幕 ' + wan(n(d.stat && d.stat.danmaku)), desc: d.desc,
  };
}

async function biliQualities(item, settings) {
  const ck = await biliCookie(settings);
  const vj = await getJSON('https://api.bilibili.com/x/web-interface/view?bvid=' + item.id,
    { referer: 'https://www.bilibili.com/', cookie: ck });
  if (vj.code !== 0) throw new Error('获取视频信息失败：' + (vj.message || vj.code));
  const cid = n(vj.data.cid);
  let dur = n(vj.data.duration) || item.duration || 1;

  const pj = await getJSON(
    `https://api.bilibili.com/x/player/playurl?bvid=${item.id}&cid=${cid}&qn=127&fnval=4048&fourk=1`,
    { referer: 'https://www.bilibili.com/', cookie: ck });
  if (pj.code !== 0) throw new Error('获取播放地址失败：' + (pj.message || pj.code));
  const dash = pj.data && pj.data.dash;

  const out = [];
  if (dash) {
    let bestAudio = 0, audioUrl = '';
    for (const a of dash.audio || []) {
      if (n(a.bandwidth) >= bestAudio) {
        bestAudio = n(a.bandwidth);
        audioUrl = a.baseUrl || (a.backupUrl && a.backupUrl[0]) || '';
      }
    }
    const seen = new Set();
    for (const v of dash.video || []) {
      const qn = n(v.id);
      if (seen.has(qn)) continue;
      seen.add(qn);
      const url = v.baseUrl || (v.backupUrl && v.backupUrl[0]);
      if (!url) continue;
      out.push({
        label: (QN[qn] || `${n(v.height)}P`) + ' · ' + s(v.codecs),
        kind: 'dash', videoUrl: url, audioUrl,
        size: Math.round(n(v.bandwidth) * dur),
        audioSize: Math.round(bestAudio * dur),
        height: n(v.height), ext: 'mp4',
      });
    }
    if (audioUrl) {
      out.push({
        label: '仅音频 M4A', kind: 'dash', audioOnly: true, ext: 'm4a',
        audioUrl, audioSize: Math.round(bestAudio * dur),
      });
    }
  }
  if (!out.length) {
    const j2 = await getJSON(
      `https://api.bilibili.com/x/player/playurl?bvid=${item.id}&cid=${cid}&qn=80&fnval=1&fourk=1`,
      { referer: 'https://www.bilibili.com/', cookie: ck });
    const durl = (j2.data && j2.data.durl) || [];
    if (durl.length) {
      out.push({
        label: '单文件 MP4', kind: 'file', ext: 'mp4',
        urls: durl.map((d) => d.url), size: durl.reduce((a, d) => a + n(d.size), 0),
      });
    }
  }
  if (!out.length) throw new Error('没拿到可下载地址（可能需要登录 Cookie）');
  if (item.cover) out.push({ label: '封面图', kind: 'image', urls: [item.cover], ext: 'jpg' });
  return out;
}

// 预览用：拿带音轨的单文件 mp4（低清即可）
async function biliPreviewUrl(item, settings) {
  const ck = await biliCookie(settings);
  const vj = await getJSON('https://api.bilibili.com/x/web-interface/view?bvid=' + item.id,
    { referer: 'https://www.bilibili.com/', cookie: ck });
  if (vj.code !== 0) return '';
  const cid = n(vj.data.cid);
  for (const qn of [64, 32, 16]) {
    const pj = await getJSON(
      `https://api.bilibili.com/x/player/playurl?bvid=${item.id}&cid=${cid}&qn=${qn}&fnval=1&fourk=1`,
      { referer: 'https://www.bilibili.com/', cookie: ck });
    const durl = pj && pj.data && pj.data.durl;
    if (durl && durl.length) return durl[0].url;
  }
  return '';
}

// ───────────── 抖音 ─────────────
let ttwid = null;
let douyinUifidCache = { value: '', at: 0 };
const douyinDetailCache = new Map();

async function douyinTTWID() {
  if (ttwid) return ttwid;
  try {
    const { headers } = await postJSON('https://ttwid.bytedance.com/ttwid/union/register/?aid=6383&service=www.douyin.com', {
      region: 'cn', aid: 6383, needFid: false, service: 'www.douyin.com',
      migrate_info: { ticket: '', source: 'node' }, cbUrlProtocol: 'https', union: true,
    }, {});
    const setCookie = headers.getSetCookie ? headers.getSetCookie() : [headers.get('set-cookie') || ''];
    for (const c of setCookie) {
      const m = /ttwid=([^;]+)/.exec(c || '');
      if (m) { ttwid = m[1]; break; }
    }
  } catch (_) {}
  return ttwid || '';
}

async function douyinCookie(settings) {
  const extra = (settings.douyinCookie || '').trim().replace(/;$/, '');
  const parts = [];
  if (extra) parts.push(extra);
  if (!cookieValue(extra, 'ttwid')) {
    const t = await douyinTTWID();
    if (t) parts.push('ttwid=' + t);
  }
  return parts.join('; ');
}

function douyinLooksLike(text) {
  const l = String(text).toLowerCase();
  return l.includes('douyin.com') || l.includes('iesdouyin.com') || String(text).includes('抖音');
}

function douyinIdOf(text) {
  let m = /(?:video|note|slides|shipin)\/(\d{8,25})/.exec(text);
  if (m) return m[1];
  m = /[?&](?:modal_id|aweme_id|vid)=(\d{8,25})/.exec(text);
  if (m) return m[1];
  const t = String(text).trim();
  if (/^\d{15,25}$/.test(t)) return t;
  return '';
}

async function douyinResolveId(text) {
  const id = douyinIdOf(text);
  if (id) return id;
  if (String(text).includes('douyin.com')) {
    const m = /(https?:\/\/[^\s，,]+)/.exec(text);
    const real = await redirectOf(m ? m[1] : text);
    const m2 = /(?:video|note|slides|shipin)\/(\d{8,25})/.exec(real)
      || /[?&](?:modal_id|aweme_id|vid)=(\d{8,25})/.exec(real);
    if (m2) return m2[1];
  }
  return '';
}

// 抖音详情接口现在要求 UIFID + x-secsdk-web-signature；UIFID 可以先从 Cookie 读，
// 没有的话从抖音首页响应头 x-tt-trace-host 取，并缓存一段时间。
async function douyinUifid(settings) {
  const raw = (settings && settings.douyinCookie) || '';
  const existing = cookieValue(raw, 'UIFID_TEMP') || cookieValue(raw, 'UIFID') || cookieValue(raw, 'uifid');
  if (existing) return existing;
  const now = Date.now();
  if (douyinUifidCache.value && now - douyinUifidCache.at < 30 * 60 * 1000) return douyinUifidCache.value;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const ck = await douyinCookie(settings);
    const headers = { 'User-Agent': UA_PC, 'Accept-Language': 'zh-CN,zh;q=0.9' };
    if (ck) headers.Cookie = ck;
    const r = await fetch('https://www.douyin.com/', { headers, signal: ctrl.signal });
    const value = r.headers.get('x-tt-trace-host') || '';
    try { await r.text(); } catch (_) {}
    if (value) {
      douyinUifidCache = { value, at: now };
      return value;
    }
  } catch (_) {} finally { clearTimeout(timer); }
  return douyinUifidCache.value || '';
}

async function douyinDetailApi(id, settings) {
  const uifid = await douyinUifid(settings);
  if (!uifid) throw new Error('抖音接口缺少 UIFID，请重新登录抖音 Cookie 后再试');
  let ck = await douyinCookie(settings);
  if (!cookieValue(ck, 'passport_csrf_token')) {
    ck += (ck ? '; ' : '') + 'passport_csrf_token=' + crypto.randomBytes(16).toString('hex');
  }
  const hasUifid = cookieValue(ck, 'UIFID_TEMP') || cookieValue(ck, 'UIFID') || cookieValue(ck, 'uifid');
  if (!hasUifid) ck += (ck ? '; ' : '') + 'uifid=' + uifid;
  const ts = String(Math.floor(Date.now() / 1000));
  const query = { aweme_id: String(id), aid: '6383', uifid, timestamp: ts };
  const qs = new URLSearchParams(query).toString();
  const sig = md5(`${uifid}_${ts}_${DOUYIN_SECSALT}_${qs}`);
  const url = 'https://www.douyin.com/aweme/v1/web/aweme/detail/?' + qs + '&x-secsdk-web-signature=' + sig;
  const j = await getJSON(url, { referer: 'https://www.douyin.com/', cookie: ck, ua: UA_PC });
  if (j && j.aweme_detail) return j.aweme_detail;
  const reason = j && j.filter_detail && j.filter_detail.filter_reason;
  throw new Error('抖音没有返回作品数据' + (reason ? '（' + reason + '，可能需要重新登录 Cookie）' : '（可能需要重新登录 Cookie）'));
}

async function douyinFetchHtml(id, settings) {
  const html = await getText(`https://www.iesdouyin.com/share/video/${id}/`,
    { referer: 'https://www.iesdouyin.com/', cookie: await douyinCookie(settings), ua: UA_MOBILE });
  const i = html.indexOf('window._ROUTER_DATA');
  if (i < 0) throw new Error('抖音页面结构变了（需要登录 Cookie）');
  const brace = html.indexOf('{', i);
  const js = sliceJSON(html, brace);
  if (!js) throw new Error('抖音数据不完整');
  const j = JSON.parse(js);
  const ld = j.loaderData || {};
  for (const k of Object.keys(ld)) {
    if (!k.startsWith('video')) continue;
    const list = ld[k] && ld[k].videoInfoRes && ld[k].videoInfoRes.item_list;
    if (list && list.length) return list[0];
  }
  throw new Error('抖音没返回作品数据，请在设置里填抖音 Cookie 后重试');
}

async function douyinFetch(id, settings) {
  const key = String(id);
  const now = Date.now();
  const cached = douyinDetailCache.get(key);
  if (cached && now - cached.at < 5 * 60 * 1000) return cached.data;
  let apiError = null;
  try {
    const data = await douyinDetailApi(id, settings);
    douyinDetailCache.set(key, { at: now, data });
    return data;
  } catch (e) { apiError = e; }
  try {
    const data = await douyinFetchHtml(id, settings);
    douyinDetailCache.set(key, { at: now, data });
    return data;
  } catch (_) {
    throw apiError || new Error('抖音没返回作品数据，请重新登录抖音 Cookie 后重试');
  }
}

function douyinToItem(a, id) {
  const video = a.video || {};
  const cover = ((video.cover && video.cover.url_list) || [])[0]
    || ((video.origin_cover && video.origin_cover.url_list) || [])[0] || '';
  const dur = n(video.duration);
  return {
    site: '抖音', id,
    title: (a.desc || '').trim() || '抖音作品 ' + id,
    author: (a.author && a.author.nickname) || '',
    pageUrl: 'https://www.douyin.com/video/' + id,
    cover,
    duration: dur > 0 ? Math.round(dur / 1000) : -1,
    plays: wan(n(a.statistics && a.statistics.play_count)),
    extra: '点赞 ' + wan(n(a.statistics && a.statistics.digg_count)),
    desc: a.desc || '',
  };
}

async function douyinResolve(text, settings) {
  const id = await douyinResolveId(text);
  if (!id) throw new Error('没能从这段内容里找到抖音视频 ID');
  const a = await douyinFetch(id, settings);
  return douyinToItem(a, id);
}

function noWatermark(u) {
  return String(u).replace(/playwm/g, 'play').replace(/watermark=1/g, 'watermark=0');
}

async function douyinQualities(item, settings) {
  const a = await douyinFetch(item.id, settings);
  const out = [];
  const seen = new Set();
  const video = a.video || {};
  const gearHeight = (b) => {
    const h = n(b && b.height);
    if (h > 0) return h;
    const m = /(\d{3,4})/.exec(String((b && b.gear_name) || ''));
    return m ? n(m[1]) : 0;
  };
  const bitrates = (video.bit_rate || []).slice().sort((a, b) => {
    const dh = gearHeight(b) - gearHeight(a);
    return dh || (n(b.play_addr && b.play_addr.data_size) - n(a.play_addr && a.play_addr.data_size));
  });
  for (const b of bitrates) {
    const addr = b.play_addr || {};
    const u = ((addr.url_list) || [])[0];
    if (!u || seen.has(u)) continue;
    seen.add(u);
    const h = gearHeight(b);
    out.push({
      label: h ? h + 'P' : (b.gear_name ? '自适应' : '视频'), kind: 'file', urls: [noWatermark(u)],
      size: n(addr.data_size), height: h, ext: 'mp4',
    });
  }
  if (!out.length) {
    const u = ((video.play_addr && video.play_addr.url_list) || [])[0];
    if (u) out.push({ label: '视频', kind: 'file', urls: [noWatermark(u)], size: n(video.play_addr.data_size), ext: 'mp4' });
  }
  const imgs = a.images || [];
  if (imgs.length) {
    const urls = imgs.map((x) => (x.url_list || [])[0]).filter(Boolean);
    if (urls.length) out.push({ label: '图集 ×' + urls.length, kind: 'image', urls, ext: 'jpg' });
  }
  if (item.cover) out.push({ label: '封面图', kind: 'image', urls: [item.cover], ext: 'jpg' });
  if (!out.length) throw new Error('这个抖音作品没有可下载的地址');
  return out;
}

// ───────────── 快手 ─────────────
function kuaishouLooksLike(text) {
  const l = String(text).toLowerCase();
  return l.includes('kuaishou.com') || l.includes('v.kuaishou.com')
    || l.includes('chenzhongtech.com') || l.includes('gifshow.com');
}

async function kuaishouIdOf(text) {
  let m = /(?:short-video|photo)\/([0-9A-Za-z]{8,32})/.exec(text);
  if (m) return m[1];
  m = /photoId=([0-9A-Za-z]{8,32})/.exec(text);
  if (m) return m[1];
  if (String(text).includes('kuaishou.com')) {
    const um = /(https?:\/\/[^\s，,]+)/.exec(text);
    const real = await redirectOf(um ? um[1] : text);
    const m2 = /(?:short-video|photo)\/([0-9A-Za-z]{8,32})/.exec(real);
    if (m2) return m2[1];
  }
  return '';
}

async function kuaishouFetch(id) {
  const html = await getText('https://www.kuaishou.com/short-video/' + id,
    { referer: 'https://www.kuaishou.com/', ua: UA_MOBILE });
  const i = html.indexOf('window.INIT_STATE');
  if (i < 0) throw new Error('快手页面结构变了，没找到作品数据');
  const brace = html.indexOf('{', i);
  const js = sliceJSON(html, brace);
  if (!js) throw new Error('快手数据不完整');
  const j = JSON.parse(js);
  const photo = findObject(j, (m) => Array.isArray(m.mainMvUrls) || (m.caption !== undefined && m.photoId));
  if (!photo) throw new Error('快手没返回作品数据（作品可能已删除或需要登录）');
  return photo;
}

function kuaishouImages(p) {
  const out = [];
  const seen = new Set();
  const isImg = (u) => /\.(jpg|jpeg|png|webp)/i.test(u);
  const walk = (v, depth) => {
    if (depth > 6 || out.length > 80 || v == null) return;
    if (Array.isArray(v)) {
      for (const e of v) {
        if (typeof e === 'string' && e.startsWith('http') && isImg(e)) {
          if (!seen.has(e)) { seen.add(e); out.push(e); }
          continue;
        }
        if (e && typeof e === 'object') {
          const u = e.url || e.cdnUrl;
          if (u && isImg(u) && !seen.has(u)) { seen.add(u); out.push(u); continue; }
        }
        walk(e, depth + 1);
      }
      return;
    }
    if (typeof v === 'object') {
      for (const k of Object.keys(v)) {
        const lk = k.toLowerCase();
        if (!lk.includes('image') && !lk.includes('pic')) continue;
        walk(v[k], depth + 1);
      }
    }
  };
  walk(p, 0);
  return out;
}

function kuaishouFirst(p, key) {
  const arr = p[key] || [];
  if (!arr.length) return '';
  const first = arr[0];
  if (typeof first === 'string') return first;
  return first.url || '';
}

function kuaishouToItem(p, id) {
  const caption = (p.caption || '').trim() || '快手作品 ' + id;
  const imgs = kuaishouImages(p);
  const dur = n(p.duration);
  return {
    site: '快手', id, title: caption,
    author: p.userName || '',
    pageUrl: 'https://www.kuaishou.com/short-video/' + id,
    cover: kuaishouFirst(p, 'coverUrls') || kuaishouFirst(p, 'webpCoverUrls'),
    duration: dur > 0 ? Math.round(dur / 1000) : -1,
    plays: wan(n(p.viewCount)),
    extra: imgs.length > 1 ? `图文 ×${imgs.length}` : '点赞 ' + wan(n(p.likeCount)),
    desc: caption,
  };
}

async function kuaishouResolve(text) {
  const id = await kuaishouIdOf(text);
  if (!id) throw new Error('没能从这段内容里找到快手作品 ID');
  const p = await kuaishouFetch(id);
  return kuaishouToItem(p, id);
}

async function kuaishouQualities(item) {
  const p = await kuaishouFetch(item.id);
  const out = [];
  const seen = new Set();
  const clean = [];
  for (const e of p.mainMvUrls || []) {
    const u = e && e.url;
    if (u && !seen.has(u)) { seen.add(u); clean.push(u); }
  }
  if (clean.length) {
    out.push({ label: '原画 MP4', kind: 'file', urls: clean, height: n(p.height), ext: 'mp4' });
  }
  const sets = (p.manifest && p.manifest.adaptationSet) || [];
  for (const set of sets) {
    for (const rep of set.representation || []) {
      const u = rep.url;
      if (!u || seen.has(u) || u.includes('.m3u8')) continue;
      seen.add(u);
      const br = n(rep.maxBitrate);
      out.push({ label: 'MP4' + (br > 0 ? ` · ${Math.round(br / 1000)} Mbps` : ''), kind: 'file', urls: [u], ext: 'mp4' });
    }
  }
  const imgs = kuaishouImages(p);
  if (imgs.length > 1) out.push({ label: '图集 ×' + imgs.length, kind: 'image', urls: imgs.slice(0, 60), ext: 'jpg' });
  if (item.cover) out.push({ label: '封面图', kind: 'image', urls: [item.cover], ext: 'jpg' });
  if (!out.length) throw new Error('这个快手作品没有可下载的地址');
  return out;
}

// ───────────── 小红书 ─────────────
function xhsLooksLike(text) {
  const l = String(text).toLowerCase();
  return l.includes('xiaohongshu.com') || l.includes('xhslink.com') || l.includes('xhslink.cn')
    || l.includes('xhscdn.com') || l.includes('rednote.com');
}

async function xhsIdOf(text) {
  let m = /(?:explore|discovery\/item|item)\/([0-9a-fA-F]{16,32})/.exec(text);
  if (m) return m[1];
  const raw = String(text);
  if (raw.includes('xhslink.com') || raw.includes('xhslink.cn') || raw.includes('xiaohongshu.com') || raw.includes('rednote.com')) {
    const um = /(https?:\/\/[^\s，,]+)/.exec(raw);
    const real = await redirectOf(um ? um[1] : raw);
    const m2 = /(?:explore|discovery\/item|item)\/([0-9a-fA-F]{16,32})/.exec(real);
    if (m2) return m2[1];
  }
  return '';
}

// 短链的最终地址里常带 xsec_token，解析笔记时要保留；旧代码直接把短链丢掉了。
async function xhsFullUrl(text, id) {
  const um = /(https?:\/\/[^\s，,]+)/.exec(String(text));
  let u = um ? um[1] : '';
  if (u && /(xhslink\.com|xhslink\.cn)/i.test(u)) {
    try { u = await redirectOf(u); } catch (_) {}
  }
  if (u && /(xiaohongshu\.com|rednote\.com)/i.test(u) && !/(xhslink\.com|xhslink\.cn)/i.test(u)) return u;
  return 'https://www.xiaohongshu.com/explore/' + id;
}

// 小红书把 __INITIAL_STATE__ 从 JSON 改成了 JS 字面量（new Map / new Set / undefined），
// 直接 JSON.parse 会整页失败。只改字符串外的部分，正文里的 undefined 保持原样。
function jsLiteralToJson(literal) {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < literal.length; i++) {
    const c = literal[i];
    if (inString) {
      out += c;
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') { inString = true; out += c; continue; }
    const rest = literal.slice(i);
    if (rest.startsWith('new Map(') || rest.startsWith('new Set(')) {
      i += 7;
      if (literal[i + 1] === ')') { out += '[]'; i++; }
      continue;
    }
    if (c === ')') continue;
    if (rest.startsWith('undefined')) {
      const prev = i > 0 ? literal[i - 1] : '';
      const next = i + 9 < literal.length ? literal[i + 9] : '';
      const ident = /[A-Za-z0-9_$]/;
      if (!ident.test(prev) && !ident.test(next)) {
        out += 'null';
        i += 8;
        continue;
      }
    }
    out += c;
  }
  return out;
}

async function xhsFetch(text, id, settings) {
  const pageUrl = await xhsFullUrl(text, id);
  const html = await getText(pageUrl, {
    referer: 'https://www.xiaohongshu.com/', cookie: settings.xhsCookie || '', ua: UA_MOBILE,
  });
  const i = html.indexOf('__INITIAL_STATE__');
  if (i < 0) throw new Error('小红书页面没有返回数据（需要在设置里填小红书 Cookie，或链接已失效）');
  const brace = html.indexOf('{', i);
  const js = sliceJSON(html, brace);
  if (!js) throw new Error('小红书数据不完整');
  let j;
  try {
    j = JSON.parse(js);
  } catch (e) {
    try { j = JSON.parse(jsLiteralToJson(js)); }
    catch (e2) { throw new Error('小红书页面数据解析失败（页面结构可能又变了）'); }
  }
  const map = j.note && j.note.noteDetailMap;
  if (map) {
    for (const k of Object.keys(map)) {
      const nn = map[k] && map[k].note;
      if (nn) return nn;
    }
  }
  const fb = findObject(j, (m) => m.imageList && m.title !== undefined && m.noteId);
  if (fb) return fb;
  throw new Error('小红书没有返回笔记数据（需要登录 Cookie）');
}

function xhsImage(img, orig) {
  if (!img) return '';
  if (orig && img.infoList && img.infoList.length) {
    for (const it of img.infoList) {
      if (it.url && (!it.imageScene || it.imageScene === 'WB_DFT')) return it.url;
    }
    const last = img.infoList[img.infoList.length - 1];
    if (last && last.url) return last.url;
  }
  return img.urlDefault || img.urlPre || img.url || '';
}

function xhsToItem(nn, id) {
  let title = (nn.title || '').trim();
  const desc = nn.desc || '';
  if (!title) title = desc.slice(0, 40);
  const imgs = nn.imageList || [];
  let extra = nn.video ? '视频' : '图文';
  if (imgs.length > 1) extra += ` ×${imgs.length}`;
  return {
    site: '小红书', id, title: title || '小红书笔记 ' + id,
    author: (nn.user && nn.user.nickname) || '',
    pageUrl: 'https://www.xiaohongshu.com/explore/' + id,
    cover: imgs.length ? xhsImage(imgs[0], false) : '',
    duration: -1,
    plays: wan(n(nn.interactInfo && nn.interactInfo.likedCount)),
    extra, desc,
  };
}

async function xhsResolve(text, settings) {
  const id = await xhsIdOf(text);
  if (!id) throw new Error('没能从这段内容里找到小红书笔记 ID');
  const nn = await xhsFetch(text, id, settings);
  return xhsToItem(nn, id);
}

async function xhsQualities(item, settings) {
  const nn = await xhsFetch(item.pageUrl, item.id, settings);
  const out = [];
  const seen = new Set();
  if (nn.video) {
    for (const codec of ['h264', 'EF4', 'h265', 'av1']) {
      const arr = (nn.video.media && nn.video.media.stream && nn.video.media.stream[codec]) || [];
      for (const e of arr) {
        const u = e.masterUrl || (e.backupUrls && e.backupUrls[0]);
        if (!u || seen.has(u)) continue;
        seen.add(u);
        out.push({ label: `视频 · ${codec} ${n(e.qualityTypeOrDesc)}`, kind: 'file', urls: [u], ext: 'mp4' });
      }
    }
  }
  const pics = [];
  for (const img of nn.imageList || []) {
    const u = xhsImage(img, true);
    if (u && !seen.has(u)) { seen.add(u); pics.push(u); }
  }
  if (pics.length) out.push({ label: `图片 ×${pics.length}（原图）`, kind: 'image', urls: pics, ext: 'jpg' });
  if (!out.length) throw new Error('这篇笔记没有可下载的内容（可能需要登录 Cookie）');
  return out;
}

// ───────────── 好看视频（页面直链） ─────────────
function haokanLooksLike(text) {
  const t = String(text || '').toLowerCase();
  return /haokan\.baidu\.com\/v\?/.test(t) || /haokan\.baidu\.com\/video/.test(t);
}

function decodeJsString(raw) {
  try { return JSON.parse('"' + String(raw || '').replace(/\n/g, '\\n') + '"'); }
  catch (_) { return String(raw || ''); }
}

function lastJsString(html, key, before) {
  const re = new RegExp('"' + key + '":"((?:[^"\\\\]|\\\\.)*)"', 'g');
  let m, value = '', at = -1;
  while ((m = re.exec(html))) {
    if (before != null && m.index >= before) break;
    value = decodeJsString(m[1]);
    at = m.index;
  }
  return { value, at };
}

function lastJsNumber(html, key, before) {
  const re = new RegExp('"' + key + '":(\\d+)', 'g');
  let m, value = -1;
  while ((m = re.exec(html))) {
    if (before != null && m.index >= before) break;
    value = parseInt(m[1], 10);
  }
  return value;
}

function htmlMeta(html, names) {
  for (const name of names) {
    const re = new RegExp('<meta[^>]+(?:property|name)=["\']' + name + '["\'][^>]+content=["\']([^"\']+)["\']', 'i');
    const m = re.exec(html);
    if (m && m[1]) return stripTags(m[1].replace(/\\\//g, '/'));
    const re2 = new RegExp('<meta[^>]+content=["\']([^"\']+)["\'][^>]+(?:property|name)=["\']' + name + '["\']', 'i');
    const m2 = re2.exec(html);
    if (m2 && m2[1]) return stripTags(m2[1].replace(/\\\//g, '/'));
  }
  return '';
}

function htmlTitle(html, fallback) {
  return htmlMeta(html, ['og:title', 'twitter:title'])
    || stripTags((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [])[1] || '')
    || fallback || '';
}

// 从页面 HTML 里找直接的 mp4/webm/mov 地址（只用于网页内嵌视频的兜底）
function extractDirectVideos(html, baseUrl) {
  const out = [];
  const seen = new Set();
  const add = (raw) => {
    let u = String(raw || '').trim()
      .replace(/\\u002F/gi, '/').replace(/\\\//g, '/').replace(/&amp;/g, '&')
      .replace(/^["']|["']$/g, '');
    if (!u || out.length >= 6) return;
    if (u.startsWith('//')) u = 'https:' + u;
    else if (!/^https?:/i.test(u)) {
      try { u = new URL(u, baseUrl).toString(); } catch (_) { return; }
    }
    if (!/^https?:\/\//i.test(u)) return;
    if (!/\.(?:mp4|webm|mov|m4v)(?:[?#]|$)/i.test(u)) return;
    if (/(?:highlight[-_]?video|\/avatar|\.gif(?:[?#]|$))/i.test(u)) return;
    if (seen.has(u)) return;
    seen.add(u); out.push(u);
  };
  const meta = /<meta[^>]+(?:property|name)=["\'](?:og:video(?::url|:secure_url)?|twitter:player:stream)["\'][^>]+content=["\']([^"\']+)["\']/gi;
  let m;
  while ((m = meta.exec(html))) add(m[1]);
  const video = /<video\b[^>]*\bsrc=["\']([^"\']+)["\']/gi;
  while ((m = video.exec(html))) add(m[1]);
  const source = /<source\b[^>]*\bsrc=["\']([^"\']+)["\']/gi;
  while ((m = source.exec(html))) add(m[1]);
  const keys = 'contentUrl|playurl|playUrl|video_url|videoUrl|main_url|mainUrl|videoSrc|srcUrl';
  const keyRe = new RegExp('"(?:' + keys + ')":"((?:[^"\\\\]|\\\\.)*)"', 'gi');
  while ((m = keyRe.exec(html))) add(decodeJsString(m[1]));
  const raw = /https?:\/\/[^\s"'<>()\\]+?\.(?:mp4|webm|mov|m4v)(?:\?[^\s"'<>()\\]*)?/gi;
  while ((m = raw.exec(html))) add(m[0]);
  // 有些页面的地址是 JSON 转义后嵌在脚本里的
  const escaped = /https?:\\\/\\\/[^\s"'<>]+?\.(?:mp4|webm|mov|m4v)(?:\?[^\s"'<>]+)?/gi;
  while ((m = escaped.exec(html))) add(m[0].replace(/\\\//g, '/'));
  return out;
}

function heightLabel(url) {
  const m = /(?:^|[^\d])(1080|720|576|540|480|360|240)p?(?:[^\d]|$)/i.exec(url || '');
  return m ? m[1] + 'P' : '';
}

async function pageVideoProbe(url) {
  const html = await getText(url, { referer: url, timeout: 25000 });
  const urls = extractDirectVideos(html, url);
  if (!urls.length) return null;
  const title = htmlTitle(html, '网页视频');
  const cover = coverFromHtml(html, url);
  const qualities = urls.map((u, i) => {
    const h = heightLabel(u);
    return {
      label: (h || '视频直链') + (i === 0 ? ' · 原画' : ''),
      kind: 'file', urls: [u], ext: (u.match(/\.(mp4|webm|mov|m4v)(?:[?#]|$)/i) || [])[1] || 'mp4',
      height: h ? parseInt(h, 10) : 0,
    };
  }).sort((a, b) => (b.height || 0) - (a.height || 0));
  return {
    site: '网页视频', id: url, title, author: htmlMeta(html, ['og:site_name', 'author']) || hostOf(url),
    cover, pageUrl: url, duration: -1, extra: '页面视频直链', desc: '',
    _video: { qualities },
  };
}

function htmlCover(html, baseUrl) {
  const raw = htmlMeta(html, ['og:image', 'twitter:image']);
  if (!raw) return '';
  if (raw.startsWith('//')) return 'https:' + raw;
  try { return new URL(raw, baseUrl).toString(); } catch (_) { return raw; }
}

function coverFromHtml(html, baseUrl) {
  return htmlCover(html, baseUrl);
}

function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch (_) { return ''; }
}

async function haokanResolve(text) {
  let pageUrl = (String(text || '').match(/https?:\/\/[^\s，,。；;、]+/) || [''])[0];
  if (!pageUrl) throw new Error('没识别出好看视频链接');
  let vid = (/[?&]vid=(\d{6,30})/i.exec(pageUrl) || [])[1] || '';
  if (!vid) {
    const m = /haokan\.baidu\.com\/video\/(\d{6,30})/i.exec(pageUrl);
    if (m) vid = m[1];
  }
  if (vid) pageUrl = 'https://haokan.baidu.com/v?vid=' + encodeURIComponent(vid);
  let html = '';
  try {
    html = await getText(pageUrl, { ua: UA_MOBILE, referer: 'https://haokan.baidu.com/', timeout: 25000 });
  } catch (e) {
    throw new Error('好看视频页面打开失败，请检查网络后重试');
  }
  if (html.indexOf('"clarityUrl"') < 0) {
    // 桌面 UA 有时能拿到目标视频的直链
    try {
      const pc = await getText(pageUrl, { referer: 'https://haokan.baidu.com/', timeout: 25000 });
      if (pc.indexOf('"clarityUrl"') >= 0) html = pc;
    } catch (_) {}
  }
  const start = html.indexOf('"clarityUrl":[');
  if (start < 0) {
    const fallback = extractDirectVideos(html, pageUrl);
    if (fallback.length) {
      const title = htmlTitle(html, '好看视频');
      return {
        site: '好看视频', id: vid || pageUrl, title, author: candidateAuthor(html),
        cover: htmlCover(html, pageUrl), pageUrl, duration: -1, extra: '页面直链', desc: '',
        _video: { qualities: fallback.map((u) => ({ label: '视频直链', kind: 'file', urls: [u], ext: 'mp4' })) },
      };
    }
    throw new Error('好看视频页面里没有找到视频地址；可能链接已失效，或页面改版需要更新解析');
  }
  const end = html.indexOf(']', start);
  const arrText = html.slice(start, end > start ? end : start + 20000);
  const entries = [];
  const re = /"key":"([^"]+)","rank":(\d+),"title":"((?:[^"\\]|\\.)*)","url":"((?:[^"\\]|\\.)*)"/g;
  let m;
  while ((m = re.exec(arrText))) {
    const url = decodeJsString(m[4]);
    if (!/^https?:\/\//i.test(url)) continue;
    entries.push({
      rank: parseInt(m[2], 10) || 0,
      title: decodeJsString(m[3]) || m[1],
      url,
    });
  }
  if (!entries.length) throw new Error('好看视频页面里没有找到可用的视频地址');
  entries.sort((a, b) => b.rank - a.rank);
  const titleBefore = lastJsString(html, 'title', start);
  const title = titleBefore.value || htmlTitle(html, '好看视频');
  const author = lastJsString(html, 'source_name', start).value
    || lastJsString(html, 'author_name', start).value || '';
  const poster = lastJsString(html, 'poster', start).value;
  const duration = lastJsNumber(html, 'duration', start);
  return {
    site: '好看视频', id: vid || pageUrl, title, author: author || '好看视频',
    cover: poster || htmlCover(html, pageUrl), pageUrl,
    duration: duration > 0 ? duration : -1, extra: '直接解析', desc: '',
    _video: {
      qualities: entries.map((e) => ({
        label: (e.title || '视频') + ' · ' + (e.rank >= 2 ? '高清' : '清晰'),
        kind: 'file', urls: [e.url], ext: 'mp4', source: 'haokan', height: 0,
      })),
    },
  };
}

function candidateAuthor(html) {
  return htmlMeta(html, ['author', 'og:site_name']) || '好看视频';
}

// ───────────── 网页图片 ─────────────
const RE_IMG_TAG = /<img\b[^>]*>/gi;
const RE_ATTR = /(src|data-src|data-original|data-lazy-src|data-actualsrc|srcset)\s*=\s*["']([^"']+)["']/gi;
const RE_META_IMG = /<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]+content=["']([^"']+)["']/gi;
const RE_RAW_IMG = /https?:\/\/[^\s"'<>()\\]+?\.(?:jpg|jpeg|png|webp)(?:\?[^\s"'<>()\\]*)?/gi;

function extractImages(html, baseUrl) {
  const out = [];
  const seen = new Set();
  const add = (raw) => {
    let u = String(raw || '').trim();
    if (!u || out.length >= 80) return;
    if (u.startsWith('data:') || u.startsWith('blob:')) return;
    if (u.startsWith('//')) u = 'https:' + u;
    else if (!/^https?:/i.test(u)) {
      try { u = new URL(u, baseUrl).toString(); } catch (e) { return; }
    }
    if (!/^https?:/i.test(u)) return;
    const l = u.toLowerCase();
    if (l.endsWith('.svg') || l.includes('.svg?')) return;
    if (/(icon|logo|avatar|favicon|sprite)/.test(l)) return;
    if (!seen.has(u)) { seen.add(u); out.push(u); }
  };
  let m;
  RE_META_IMG.lastIndex = 0;
  while ((m = RE_META_IMG.exec(html))) add(m[1]);
  RE_IMG_TAG.lastIndex = 0;
  while ((m = RE_IMG_TAG.exec(html)) && out.length < 80) {
    const tag = m[0];
    let a;
    RE_ATTR.lastIndex = 0;
    while ((a = RE_ATTR.exec(tag))) {
      if (a[1].toLowerCase() === 'srcset') {
        const first = a[2].split(',')[0].trim().split(/\s+/)[0];
        add(first);
      } else add(a[2]);
      if (out.length >= 80) break;
    }
  }
  RE_RAW_IMG.lastIndex = 0;
  while ((m = RE_RAW_IMG.exec(html)) && out.length < 80) add(m[0]);
  return out;
}

async function scanImages(pageUrl) {
  const html = await getText(pageUrl, { referer: pageUrl });
  return extractImages(html, pageUrl);
}

module.exports = {
  biliSearch, biliDetail, biliQualities, biliBvidOf, biliCookie, biliPreviewUrl,
  douyinResolve, douyinQualities, douyinLooksLike, douyinCookie,
  kuaishouResolve, kuaishouQualities, kuaishouLooksLike,
  xhsResolve, xhsQualities, xhsLooksLike, xhsIdOf,
  scanImages, extractImages, jsLiteralToJson,
  haokanLooksLike, haokanResolve, pageVideoProbe, extractDirectVideos,
};
