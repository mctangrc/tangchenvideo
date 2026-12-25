'use strict';
// 关键词搜索：抖音（需登录 Cookie + 随包签名）；小红书优先走 bws 网页网关（无需 Cookie）
const path = require('path');
const { pathToFileURL } = require('url');
const net = require('./net');
const sites = require('./sites');

const UA = net.UA_PC;
const NODE_MAJOR = parseInt((process.versions.node || '0').split('.')[0], 10) || 0;

function requireModernNode() {
  if (NODE_MAJOR < 20) throw new Error('当前运行环境不支持该平台搜索（需要 Node 20+），请粘贴链接下载');
}

function cookieGet(raw, name) {
  const parts = String(raw || '').split(';');
  for (const part of parts) {
    const p = part.trim();
    const i = p.indexOf('=');
    if (i <= 0) continue;
    if (p.slice(0, i).trim() === name) return p.slice(i + 1).trim();
  }
  return '';
}

function vendor(...parts) {
  return pathToFileURL(path.join(__dirname, '..', 'node_modules', ...parts)).href;
}

async function fetchJSON(url, opt, timeoutMs = 20000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { ...opt, signal: ctrl.signal });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch (_) {}
    return { status: r.status, text, json };
  } finally {
    clearTimeout(timer);
  }
}

// ── 抖音 ──
function randomWebId() {
  const chars = '0123456789abcdef';
  let out = '';
  for (let i = 0; i < 19; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

async function douyinSearch(keyword, settings) {
  requireModernNode();
  const kw = String(keyword || '').trim();
  if (!kw) return [];

  const rawUserCookie = String(settings.douyinCookie || '').trim();
  if (!rawUserCookie || (!cookieGet(rawUserCookie, 'sessionid') && !cookieGet(rawUserCookie, 'sessionid_ss'))) {
    throw new Error('搜索需要登录：请在「我的 → 抖音 Cookie」里重新登录获取完整 Cookie');
  }
  let cookie = '';
  try { cookie = await sites.douyinCookie(settings); } catch (_) {}
  if (!cookie) cookie = rawUserCookie;

  const ab = await import(vendor('abogus', 'dist', 'index.js'));

  let msToken = cookieGet(rawUserCookie, 'msToken') || cookieGet(cookie, 'msToken');
  if (!msToken) {
    try { msToken = await ab.getMsToken(undefined, UA); } catch (_) {}
  }
  if (msToken && !cookieGet(cookie, 'msToken')) cookie += '; msToken=' + msToken;

  let webid = cookieGet(rawUserCookie, 'webid') || cookieGet(cookie, 'webid');
  if (!webid) {
    try { webid = await ab.getWebId(); } catch (_) {}
  }
  if (!webid) webid = randomWebId();

  // 2026-12 的抖音网页搜索参数：必须带 webid / msToken，分页和来源字段也要对齐。
  const params = {
    device_platform: 'webapp', aid: '6383', channel: 'channel_pc_web',
    publish_video_strategy_type: '2', update_version_code: '170400',
    pc_client_type: '1', version_code: '170400', version_name: '17.4.0',
    cookie_enabled: 'true', screen_width: '2560', screen_height: '1440',
    browser_language: 'zh-CN', browser_platform: 'Win32', browser_name: 'Chrome',
    browser_version: '131.0.0.0', browser_online: 'true', engine_name: 'Blink',
    engine_version: '131.0.0.0', os_name: 'Windows', os_version: '10',
    cpu_core_num: '8', device_memory: '8', platform: 'PC',
    downlink: '4.45', effective_type: '4g', round_trip_time: '100',
    keyword: kw, offset: '0', search_channel: 'aweme_general',
    sort_type: '0', publish_time: '0', count: '20',
    enable_history: '1', search_source: 'tab_search',
    query_correct_type: '1', is_filter_search: '0',
    from_group_id: '7378810571505847586', need_filter_settings: '1', list_type: 'multi',
    webid,
  };
  if (msToken) params.msToken = msToken;
  const baseQs = new URLSearchParams(params).toString();
  const url = 'https://www.douyin.com/aweme/v1/web/general/search/single/';
  const headers = {
    'User-Agent': UA,
    'Accept-Language': 'zh-CN,zh;q=0.9',
    'Referer': 'https://www.douyin.com/search/' + encodeURIComponent(kw),
    'Cookie': cookie,
  };

  // 先按当前网页请求（不带 a_bogus）；若被要求验签/验证码，再用 a_bogus 重试一次。
  let r = await fetchJSON(url + '?' + baseQs, { headers });
  let json = r.json;
  const loginCode = (j) => j && (j.status_code === 2483 || j.status_code === 8 || j.status_code === 2484);
  const nilInfo = (j) => j && j.search_nil_info && j.search_nil_info.search_nil_type;
  const needRetry = !json || (!loginCode(json) && json.status_code !== 0)
    || (Array.isArray(json.data) && json.data.length === 0 && nilInfo(json));
  if (needRetry) {
    const aBogus = ab.abogus(baseQs, '', { env: { userAgent: UA } });
    r = await fetchJSON(url + '?' + baseQs + '&a_bogus=' + encodeURIComponent(aBogus), { headers });
    json = r.json;
  }

  if (!json) throw new Error('抖音搜索返回异常：' + String(r.text || '').slice(0, 80));
  if (loginCode(json)) {
    throw new Error('搜索需要登录：请在「我的 → 抖音 Cookie」里重新登录获取完整 Cookie');
  }
  if (json.status_code !== 0) {
    throw new Error('抖音搜索失败：' + (json.status_msg || ('code ' + json.status_code)));
  }

  const list = Array.isArray(json.data) ? json.data : [];
  const out = [];
  for (const entry of list) {
    const a = entry.aweme_info || (entry.aweme_list && entry.aweme_list[0]);
    if (!a || !a.aweme_id) continue;
    const video = a.video || {};
    const coverList = (video.cover && video.cover.url_list)
      || (video.origin_cover && video.origin_cover.url_list) || [];
    const dur = Number(video.duration) || 0;
    out.push({
      site: '抖音',
      id: a.aweme_id,
      title: (a.desc || '').trim() || ('抖音视频 ' + a.aweme_id),
      author: (a.author && a.author.nickname) || '',
      cover: coverList[0] || '',
      pageUrl: 'https://www.douyin.com/video/' + a.aweme_id,
      duration: dur > 0 ? Math.round(dur / 1000) : -1,
      plays: net.wan(Number(a.statistics && a.statistics.play_count) || 0),
      extra: '点赞 ' + net.wan(Number(a.statistics && a.statistics.digg_count) || 0),
      desc: a.desc || '',
    });
  }
  return out;
}

// ── 小红书 ──
function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      out[i] = await fn(items[i], i);
    }
  };
  return Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker)).then(() => out);
}

// 浏览器搜索网关：不需要 x-s / Cookie，适合只做关键词搜索。
async function xhsSearchBws(keyword) {
  const kw = String(keyword || '').trim();
  if (!kw) return [];
  const seed = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const body = {
    keyword: kw, page: 1, pageSize: 20, scene: 'ecology', source: 'ecology',
    searchId: seed, requestId: seed, pagePos: 0,
    sessionId: Math.random().toString(36).slice(2, 4), xhsBrowserChannel: 'default',
  };
  const headers = {
    'User-Agent': UA,
    'Accept': 'application/json, text/plain, */*',
    'Content-Type': 'application/json;charset=UTF-8',
    'uuid': '000000',
    'Referer': 'https://www.xiaohongshu.com/',
  };
  const base = 'https://bws.xiaohongshu.com';
  const r = await fetchJSON(base + '/api/growth/browser/search/result', {
    method: 'POST', headers, body: JSON.stringify(body),
  });
  if (!r.json) throw new Error('小红书搜索返回异常：' + String(r.text || '').slice(0, 80));
  if (!r.json.success) throw new Error('小红书搜索失败：' + (r.json.msg || ('code ' + r.json.code)));
  const list = (r.json.data && r.json.data.items) || [];
  const notes = [];
  for (const it of list) {
    const note = it && it.note;
    if (note && note.id) notes.push(note);
  }
  const pairs = await mapLimit(notes, 6, async (note) => {
    try {
      const dr = await fetchJSON(base + '/api/growth/resource/decrypt', {
        method: 'POST', headers, body: JSON.stringify({ resourceId: note.id, resourceType: 1 }),
      });
      if (dr.json && dr.json.data && dr.json.data.resourceId) return { note, id: dr.json.data.resourceId };
    } catch (_) {}
    return null;
  });
  const out = [];
  for (const pair of pairs) {
    if (!pair) continue;
    const note = pair.note;
    const id = pair.id;
    const imgs = note.imagesList || [];
    const cover = imgs.length ? (imgs[0].urlSizeLarge || imgs[0].url || '') : '';
    const desc = note.desc || '';
    let title = (note.title || '').trim();
    if (!title) title = desc.trim().slice(0, 40);
    if (!title) title = '小红书笔记 ' + id;
    const liked = note.likedCount;
    out.push({
      site: '小红书',
      id,
      title,
      author: (note.user && note.user.nickname) || '',
      cover,
      pageUrl: 'https://www.xiaohongshu.com/explore/' + id,
      duration: -1,
      plays: liked ? '点赞 ' + liked : '',
      extra: note.type === 'video' ? '视频' : '图文',
      desc,
    });
  }
  return out;
}

// 旧版需要登录 Cookie 的签名接口；只在 BWS 网关失败时作为回退（Node 20+）。
async function xhsSearchSigned(keyword, settings) {
  requireModernNode();
  const kw = String(keyword || '').trim();
  if (!kw) return [];

  const raw = String(settings.xhsCookie || '').trim();
  const a1 = cookieGet(raw, 'a1');
  const session = cookieGet(raw, 'web_session');
  if (!a1 || !session) {
    throw new Error('小红书搜索需要登录：请在「我的 → 小红书 Cookie」里填登录后的 Cookie');
  }

  const { Client } = await import(vendor('xhshow-js', 'dist', 'index.js'));
  const client = new Client();
  const uri = '/api/sns/web/v1/search/notes';
  const payload = {
    keyword: kw,
    page: 1,
    page_size: 20,
    search_id: String(Date.now()) + Math.random().toString(36).slice(2, 8),
    sort: 'general',
    note_type: 0,
  };
  const xs = client.signXS('POST', uri, a1, 'xhs-pc-web', payload);
  const xt = client.getXT();
  const xsCommon = client.signXSCommon({ a1, web_session: session });

  const { text, json } = await fetchJSON('https://edith.xiaohongshu.com' + uri, {
    method: 'POST',
    headers: {
      'User-Agent': UA,
      'Accept': 'application/json, text/plain, */*',
      'Content-Type': 'application/json;charset=UTF-8',
      'x-s': xs,
      'x-t': String(xt),
      'x-s-common': xsCommon,
      'Origin': 'https://www.xiaohongshu.com',
      'Referer': 'https://www.xiaohongshu.com/search_result?keyword='
        + encodeURIComponent(kw) + '&source=web_explore_feed',
      'Cookie': raw,
    },
    body: JSON.stringify(payload),
  });

  if (!json) throw new Error('小红书搜索返回异常：' + String(text || '').slice(0, 80));
  if (!json.success) {
    const msg = json.msg || ('code ' + json.code);
    if (json.code === -100 || /登录/.test(msg)) {
      throw new Error('小红书搜索需要登录：请在「我的 → 小红书 Cookie」里填登录后的 Cookie');
    }
    throw new Error('小红书搜索失败：' + msg);
  }

  const list = (json.data && json.data.items) || [];
  const out = [];
  for (const it of list) {
    const nc = it.note_card || null;
    if (!nc) continue;
    const id = nc.note_id || it.id || it.note_id;
    if (!id) continue;
    const cover = (nc.cover && (nc.cover.url_default || nc.cover.url_pre)) || '';
    const liked = nc.interact_info && nc.interact_info.liked_count;
    out.push({
      site: '小红书',
      id,
      title: (nc.display_title || nc.title || '').trim() || ('小红书笔记 ' + id),
      author: (nc.user && nc.user.nickname) || '',
      cover,
      pageUrl: 'https://www.xiaohongshu.com/explore/' + id,
      duration: -1,
      plays: liked ? '点赞 ' + liked : '',
      extra: nc.type === 'video' ? '视频' : '图文',
      desc: nc.desc || '',
    });
  }
  return out;
}

async function xhsSearch(keyword, settings) {
  const kw = String(keyword || '').trim();
  if (!kw) return [];
  try {
    return await xhsSearchBws(kw);
  } catch (e) {
    const raw = String((settings && settings.xhsCookie) || '');
    if (NODE_MAJOR >= 20 && cookieGet(raw, 'a1') && cookieGet(raw, 'web_session')) {
      try { return await xhsSearchSigned(kw, settings); } catch (_) {}
    }
    throw e;
  }
}

module.exports = { douyinSearch, xhsSearch, xhsSearchBws, cookieGet };
