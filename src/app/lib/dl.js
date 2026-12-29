'use strict';
// 下载队列：解析 → 下载（断点续传）→ 合并/图片
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { StringDecoder } = require('string_decoder');
const {
  UA_PC, safeName, uniqueFile, uniqueDir, extOf, fmtSize, bodyReader, getText,
} = require('./net');
const sites = require('./sites');

const STATE_TEXT = {
  queued: '排队中', resolve: '解析中', download: '下载中',
  merge: '合并中', done: '已完成', fail: '失败', cancel: '已取消',
};

class Manager {
  constructor(ctx) {
    this.ctx = ctx;          // { getSettings, exeDir }
    this.tasks = [];
    this.seq = 0;
    this.running = 0;
    this.queueTimer = null;
    this.schedule();
  }

  get settings() { return this.ctx.getSettings(); }

  submit(item, quality) {
    const t = {
      id: 't' + (++this.seq) + '-' + Date.now().toString(36),
      item, quality, state: 'queued', done: 0, total: -1, speed: 0,
      msg: '排队中', out: '', canceled: false,
      _lastDone: 0, _lastAt: Date.now(),
    };
    this.tasks.push(t);
    this.schedule();
    return t;
  }

  list() {
    const now = Date.now();
    return this.tasks.map((t) => {
      if (t.state === 'download') {
        const dt = (now - t._lastAt) / 1000;
        if (dt > 0.2) {
          t.speed = Math.round((t.done - t._lastDone) / dt);
          t._lastDone = t.done;
          t._lastAt = now;
        }
      } else t.speed = 0;
      const { canceled, _lastDone, _lastAt, ...rest } = t;
      return { ...rest, stateText: STATE_TEXT[t.state] || '' };
    });
  }

  cancel(id) {
    const t = this.tasks.find((x) => x.id === id);
    if (t) t.canceled = true;
  }

  clearFinished() {
    this.tasks = this.tasks.filter((t) => !['done', 'fail', 'cancel'].includes(t.state));
  }

  activeCount() {
    return this.tasks.filter((t) => !['done', 'fail', 'cancel'].includes(t.state)).length;
  }

  schedule() {
    if (this.queueTimer) return;
    this.queueTimer = setTimeout(() => {
      this.queueTimer = null;
      const limit = Math.max(1, Math.min(8, this.settings.concurrency || 3));
      while (this.running < limit) {
        const next = this.tasks.find((t) => t.state === 'queued' && !t._started);
        if (!next) break;
        next._started = true;
        this.running++;
        const ended = () => {
          if (next._ended) return;
          next._ended = true;
          try { if (this.ctx.onTaskEnd) this.ctx.onTaskEnd(next); } catch (_) {}
        };
        this.run(next).then(ended).catch((e) => {
          if (next.canceled) { next.state = 'cancel'; next.msg = '已取消'; }
          else { next.state = 'fail'; next.msg = e && e.message ? e.message : String(e); }
          ended();
        }).finally(() => {
          this.running--;
          this.schedule();
        });
      }
    }, 30);
  }

  async run(t) {
    if (t.canceled) { t.state = 'cancel'; return; }
    t.state = 'resolve';
    t.msg = '获取下载地址…';
    if (!t.quality || !t.quality.kind) {
      const qs = await resolveQualities(t.item, this.ctx);
      t.quality = qs[0];
    }
    const q = t.quality;
    const dir = this.settings.saveDir || require('os').homedir();
    fs.mkdirSync(dir, { recursive: true });
    const base = safeName(t.item.title + (t.item.author ? ' - ' + t.item.author : ''));

    t.state = 'download';
    t.msg = '下载中…';
    let out;
    if (q.kind === 'image') out = await this.downloadImages(t, q, dir, base);
    else if (q.kind === 'ytdlp') out = await this.ytdlpDownload(t, q, dir, base);
    else out = await this.downloadStream(t, q, dir, base);

    t.out = out;
    t.state = 'done';
    if (q.kind === 'image') {
      t.msg = q.urls.length + ' 张图片';
      t.done = q.urls.length;
      t.total = q.urls.length;
    } else {
      t.msg = path.basename(out);
      const st = fs.statSync(out);
      t.done = st.size;
      t.total = st.size;
    }
  }

  checkCancel(t) {
    if (t.canceled) throw new Error('已取消');
  }

  async downloadImages(t, q, dir, base) {
    const setDir = uniqueDir(dir, base);
    fs.mkdirSync(setDir, { recursive: true });
    const n = q.urls.length;
    t.total = n;
    for (let i = 0; i < n; i++) {
      this.checkCancel(t);
      t.msg = `图片 ${i + 1}/${n}`;
      const dest = path.join(setDir, `${String(i + 1).padStart(2, '0')}.${extOf(q.urls[i], q.ext)}`);
      await downloadFile(q.urls[i], {
        referer: t.item.pageUrl, cookie: cookieFor(t.item, this.ctx),
        dest, onProgress: () => {}, isCanceled: () => t.canceled,
      });
      t.done = i + 1;
    }
    return setDir;
  }

  async downloadStream(t, q, dir, base) {
    const tmpDir = path.join(dir, '.videohub_tmp');
    fs.mkdirSync(tmpDir, { recursive: true });
    const ref = t.item.pageUrl;
    const ck = cookieFor(t.item, this.ctx);
    const tag = Date.now().toString(36);

    if (q.audioOnly) {
      t.msg = '下载音频…';
      const a = path.join(tmpDir, `a_${tag}.m4a`);
      await downloadFile(q.audioUrl, { referer: ref, cookie: ck, dest: a, onProgress: p, isCanceled: () => t.canceled });
      const out = uniqueFile(dir, base, 'm4a');
      fs.renameSync(a, out);
      return out;
    }

    if (q.kind === 'dash') {
      t.msg = '下载视频…';
      const v = path.join(tmpDir, `v_${tag}.m4s`);
      let vSize = 0;
      await downloadFile(q.videoUrl, {
        referer: ref, cookie: ck, dest: v, isCanceled: () => t.canceled,
        onProgress: (d, tot) => { if (tot > 0) vSize = tot; t.done = d; t.total = tot + (q.audioSize || 0); },
      });
      if (!q.audioUrl) {
        const out = uniqueFile(dir, base, 'mp4');
        fs.renameSync(v, out);
        return out;
      }
      t.msg = '下载音频…';
      const a = path.join(tmpDir, `a_${tag}.m4a`);
      await downloadFile(q.audioUrl, {
        referer: ref, cookie: ck, dest: a, isCanceled: () => t.canceled,
        onProgress: (d, tot) => { t.done = vSize + d; t.total = vSize + tot; },
      });
      const ff = this.ctx.ffmpeg();
      if (!ff) {
        const mv = uniqueFile(dir, base + '_video', 'mp4');
        fs.renameSync(v, mv);
        const ma = uniqueFile(dir, base + '_audio', 'm4a');
        fs.renameSync(a, ma);
        return mv;
      }
      t.state = 'merge';
      t.msg = '合并音视频…';
      const out = uniqueFile(dir, base, 'mp4');
      await mergeAV(ff, v, a, out);
      try { fs.unlinkSync(v); fs.unlinkSync(a); } catch (_) {}
      t.state = 'download';
      return out;
    }

    // 单文件 / 多段
    const out = uniqueFile(dir, base, q.ext || 'mp4');
    const tmp = path.join(tmpDir, `f_${tag}.part`);
    let baseDone = 0;
    for (let i = 0; i < q.urls.length; i++) {
      this.checkCancel(t);
      if (q.urls.length > 1) t.msg = `下载中… (${i + 1}/${q.urls.length})`;
      await downloadFile(q.urls[i], {
        referer: ref, cookie: ck, dest: tmp, resume: i === 0, append: i > 0,
        isCanceled: () => t.canceled, onProgress: p,
      });
      baseDone = fs.existsSync(tmp) ? fs.statSync(tmp).size : 0;
      if (q.urls.length > 1) t.done = baseDone;
    }
    fs.renameSync(tmp, out);
    return out;

    function p(done, total) {
      t.done = done;
      if (total > 0) t.total = total;
    }
  }

  async ytdlpDownload(t, q, dir, base) {
    const exe = this.ctx.ytdlp();
    if (!exe) throw new Error('没有找到 yt-dlp');
    const fmt = q.ytdlpFmt || 'bv*+ba/b';
    const tmpl = path.join(dir, base + '.%(ext)s');
    const args = ['--no-warnings', '--no-playlist', '--ignore-config', '--encoding', 'utf-8'];
    const ff = this.ctx.ffmpeg();
    if (ff) args.push('--ffmpeg-location', ff);
    const ck = this.ctx.cookiesFile();
    if (ck) args.push('--cookies', ck);
    args.push('-f', fmt, '--merge-output-format', 'mp4', '--newline', '-o', tmpl, t.item.pageUrl);

    await new Promise((resolve, reject) => {
      const child = spawn(exe, args, { windowsHide: true });
      let buf = '';
      const outDec = new StringDecoder('utf8');
      const errDec = new StringDecoder('utf8');
      child.stdout.on('data', (chunk) => {
        buf += outDec.write(chunk);
        let idx;
        while ((idx = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, idx).trim();
          buf = buf.slice(idx + 1);
          if (t.canceled) { child.kill(); return; }
          const m = /\[download\]\s+([\d.]+)%\s+of\s+~?\s*([\d.]+)([KMGT]?i?B)/.exec(line);
          if (m) {
            const pct = parseFloat(m[1]);
            const unit = m[3].toUpperCase().replace('I', '');
            const mul = unit === 'KB' ? 1024 : unit === 'MB' ? 1048576 : unit === 'GB' ? 1073741824 : 1;
            const total = Math.round(parseFloat(m[2]) * mul * 100 / Math.max(pct, 0.01));
            t.total = total;
            t.done = Math.round(total * pct / 100);
          }
        }
      });
      child.stderr.on('data', (c) => { buf += errDec.write(c); });
      child.on('error', reject);
      child.on('close', (code) => {
        buf += outDec.end() + errDec.end();
        if (code === 0) resolve();
        else reject(new Error('yt-dlp 退出码 ' + code + '：' + buf.split('\n').slice(-3).join(' | ')));
      });
    });

    const files = fs.readdirSync(dir).filter((f) => f.startsWith(base + '.'));
    if (!files.length) throw new Error('下载完成但没找到文件');
    files.sort((a, b) => fs.statSync(path.join(dir, b)).mtimeMs - fs.statSync(path.join(dir, a)).mtimeMs);
    return path.join(dir, files[0]);
  }
}

// ── 单文件下载（断点续传） ──
async function downloadFile(url, opt) {
  const { referer, cookie, dest, onProgress, isCanceled, append } = opt;
  const resume = opt.resume !== false && !append;
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (isCanceled()) throw new Error('已取消');
    try {
      await downloadOnce(url, { referer, cookie, dest, onProgress, isCanceled, resume });
      return;
    } catch (e) {
      lastErr = e;
      if (String(e.message).includes('已取消')) throw e;
      await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
    }
  }
  throw lastErr;
}

async function downloadOnce(url, { referer, cookie, dest, onProgress, isCanceled, resume }) {
  let have = resume && fs.existsSync(dest) ? fs.statSync(dest).size : 0;
  const h = { 'User-Agent': UA_PC, 'Accept': '*/*' };
  if (referer) h['Referer'] = referer;
  if (cookie) h['Cookie'] = cookie;
  if (have > 0) h['Range'] = `bytes=${have}-`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 120000);
  let res;
  try {
    res = await fetch(url, { headers: h, signal: ctrl.signal, redirect: 'follow' });
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 416) { onProgress && onProgress(have, have); return; }
  if (res.status !== 200 && res.status !== 206) {
    throw new Error(`HTTP ${res.status}：下载地址可能已过期，请重试`);
  }
  let total = 0;
  if (res.status === 206) {
    const cr = res.headers.get('content-range') || '';
    const m = /\/(\d+)$/.exec(cr);
    total = m ? parseInt(m[1], 10) : Number(res.headers.get('content-length') || 0) + have;
  } else {
    have = 0;
    total = Number(res.headers.get('content-length') || 0);
  }
  const ws = fs.createWriteStream(dest, { flags: have > 0 && res.status === 206 ? 'a' : 'w' });
  const reader = bodyReader(res);
  if (!reader) throw new Error('下载失败：无法读取响应');
  let done = have;
  let last = Date.now();
  try {
    for (;;) {
      const { done: ended, value } = await reader.read();
      if (ended) break;
      if (isCanceled()) { reader.cancel().catch(() => {}); throw new Error('已取消'); }
      if (!ws.write(Buffer.from(value))) {
        await new Promise((r) => ws.once('drain', r));
      }
      done += value.length;
      if (Date.now() - last > 120) {
        last = Date.now();
        onProgress && onProgress(done, total);
      }
    }
  } finally {
    await new Promise((r) => ws.end(r));
  }
  onProgress && onProgress(done, total);
  if (total > 0 && done < total) throw new Error('下载不完整，正在重试');
}

async function mergeAV(ffmpeg, video, audio, out) {
  await new Promise((resolve, reject) => {
    const child = spawn(ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error',
      '-i', video, '-i', audio, '-c', 'copy', '-movflags', '+faststart', out], { windowsHide: true });
    let err = '';
    const errDec = new StringDecoder('utf8');
    child.stderr.on('data', (c) => { err += errDec.write(c); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error('ffmpeg 合并失败：' + err.split('\n').slice(-2).join(' ')));
    });
  });
}

function cookieFor(item, ctx) {
  switch (item.site) {
    case '哔哩哔哩': return ctx.biliCookieSync();
    case '抖音': return ctx.douyinCookieSync();
    case '小红书': return (ctx.getSettings().xhsCookie || '').trim();
  }
  return '';
}

async function resolveQualities(item, ctx) {
  if (item && item._video && Array.isArray(item._video.qualities) && item._video.qualities.length) {
    return item._video.qualities;
  }
  const s = ctx.getSettings();
  switch (item.site) {
    case '哔哩哔哩': return sites.biliQualities(item, s);
    case '快手': return sites.kuaishouQualities(item);
    case '小红书': {
      try { return await sites.xhsQualities(item, s); }
      catch (e) {
        if (ctx.ytdlp()) {
          const qs = await ytdlpQualities(item, ctx);
          if (qs.length) return qs;
        }
        throw e;
      }
    }
    case '抖音': {
      try { return await sites.douyinQualities(item, s); }
      catch (e) {
        if (ctx.ytdlp()) {
          const qs = await ytdlpQualities(item, ctx);
          if (qs.length) return qs;
        }
        throw e;
      }
    }
  }
  if (ctx.ytdlp()) return ytdlpQualities(item, ctx);
  throw new Error('这个站点需要 yt-dlp 支持，请把 yt-dlp.exe 放到程序的 bin 目录');
}

async function ytdlpQualities(item, ctx) {
  const json = await runYtdlp(ctx, ['-J', '--no-download', item.pageUrl]);
  const start = json.indexOf('{');
  if (start < 0) throw new Error('yt-dlp 解析失败');
  const j = JSON.parse(json.slice(start));
  const best = new Map();
  const rank = (f) => {
    const p = String(f.protocol || '').toLowerCase();
    if (!p || p.startsWith('http')) return 3;
    if (p.includes('m3u8')) return 2;
    if (p.includes('dash')) return 1;
    return 0;
  };
  for (const f of j.formats || []) {
    if (f.vcodec === 'none') continue;
    const h = Math.round(f.height || 0);
    if (h <= 0) continue;
    // 抖音 / 腾讯 / 爱奇艺 / 优酷等站点经常只给 HLS 或 DASH；不能再按协议把它们过滤掉。
    const cur = best.get(h);
    if (!cur) { best.set(h, f); continue; }
    const rf = rank(f), rc = rank(cur);
    if (rf > rc || (rf === rc && (f.tbr || 0) > (cur.tbr || 0))) best.set(h, f);
  }
  const out = [];
  for (const [h, f] of [...best.entries()].sort((a, b) => b[0] - a[0])) {
    const proto = String(f.protocol || '').toLowerCase();
    const isHls = proto.includes('m3u8');
    const isDash = proto.includes('dash');
    const hasAudio = f.acodec && f.acodec !== 'none';
    const combined = hasAudio || (!f.acodec && !f.vcodec && (isHls || isDash));
    const codec = /av01/.test(f.vcodec || '') ? 'AV1' : /vp9|vp09/.test(f.vcodec || '') ? 'VP9'
      : /hev1|hvc1|hevc/.test(f.vcodec || '') ? 'HEVC' : 'H.264';
    const note = f.format_note || ((h ? h + 'P' : '') + (isHls ? ' · HLS' : isDash ? ' · DASH' : ''));
    out.push({
      label: (note || '视频') + (combined ? '' : ' + 音频'),
      kind: 'ytdlp', height: h,
      ytdlpFmt: combined ? f.format_id : f.format_id + '+bestaudio/best',
      ext: f.ext || 'mp4',
      size: Math.round(f.filesize || f.filesize_approx || 0),
      hls: isHls,
      dash: isDash,
    });
  }
  if (!out.length) out.push({ label: '最佳画质（自动）', kind: 'ytdlp', ytdlpFmt: 'bv*+ba/b', ext: 'mp4' });
  return out;
}

function runYtdlp(ctx, args) {
  const exe = ctx.ytdlp();
  return new Promise((resolve, reject) => {
    if (!exe) return reject(new Error('没有找到 yt-dlp'));
    const full = ['--no-warnings', '--no-playlist', '--ignore-config', '--encoding', 'utf-8'];
    const ff = ctx.ffmpeg();
    if (ff) full.push('--ffmpeg-location', ff);
    const ck = ctx.cookiesFile();
    if (ck) full.push('--cookies', ck);
    full.push(...args);
    const child = spawn(exe, full, { windowsHide: true });
    let out = '', err = '';
    const outDec = new StringDecoder('utf8');
    const errDec = new StringDecoder('utf8');
    child.stdout.on('data', (c) => { out += outDec.write(c); });
    child.stderr.on('data', (c) => { err += errDec.write(c); });
    child.on('error', reject);
    child.on('close', (code) => {
      out += outDec.end();
      err += errDec.end();
      if (code === 0) resolve(out);
      else reject(new Error('yt-dlp 出错：' + (err || out).split('\n').filter(Boolean).slice(-2).join(' | ')));
    });
  });
}

function coverUrl(raw) {
  let u = String(raw || '').trim().replace(/\\\//g, '/').replace(/&amp;/g, '&');
  if (u.startsWith('//')) u = 'https:' + u;
  return /^https?:\/\//i.test(u) ? u : '';
}

async function pageThumbnail(pageUrl) {
  if (!pageUrl) return '';
  try {
    const html = await getText(pageUrl, { timeout: 15000 });
    const pats = [
      /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i,
      /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i,
      /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i,
      /<meta[^>]+property=["']twitter:image["'][^>]+content=["']([^"']+)["']/i,
    ];
    for (const re of pats) {
      const m = re.exec(html);
      if (m) { const u = coverUrl(m[1]); if (u) return u; }
    }
    const m = /"cover"\s*:\s*"([^"]+)"/i.exec(html) || /"poster"\s*:\s*"([^"]+)"/i.exec(html);
    if (m) { const u = coverUrl(m[1]); if (u) return u; }
  } catch (_) {}
  return '';
}

async function tencentInfo(id) {
  try {
    const t = await getText('https://vv.video.qq.com/getinfo?vids=' + encodeURIComponent(id)
      + '&platform=101001&charge=0&otype=json', { referer: 'https://v.qq.com/', timeout: 15000 });
    const m = /QZOutputJson=(\{[\s\S]*\})\s*;?\s*$/.exec(t);
    if (!m) return null;
    const j = JSON.parse(m[1]);
    const vi = j.vl && j.vl.vi && j.vl.vi[0];
    return {
      title: (vi && vi.ti) || '',
      duration: vi && vi.totalduration ? Math.round(vi.totalduration / 1000) : 0,
    };
  } catch (_) { return null; }
}

async function ytdlpProbe(ctx, url) {
  const out = await runYtdlp(ctx, ['-J', '--no-download', url]);
  const start = out.indexOf('{');
  if (start < 0) throw new Error('yt-dlp 解析失败');
  const j = JSON.parse(out.slice(start));
  const l = String(url).toLowerCase();
  const host = (() => { try { return new URL(url).hostname.toLowerCase(); } catch (_) { return ''; } })();
  const isHost = (...ds) => ds.some((d) => host === d || host.endsWith('.' + d));
  const site = isHost('douyin.com', 'iesdouyin.com') ? '抖音'
    : isHost('kuaishou.com', 'chenzhongtech.com', 'gifshow.com') ? '快手'
      : isHost('xiaohongshu.com', 'xhslink.com', 'rednote.com') ? '小红书'
        : isHost('bilibili.com', 'b23.tv') ? '哔哩哔哩'
          : isHost('yangshipin.cn') ? '央视频'
            : isHost('cctv.com', 'cntv.cn') ? '央视网'
              : isHost('weibo.com', 'weibo.cn') ? '微博'
                : isHost('iqiyi.com') ? '爱奇艺'
                  : isHost('youku.com') ? '优酷'
                    : isHost('v.qq.com', 'film.qq.com', 'vip.qq.com') ? '腾讯视频'
                      : isHost('mgtv.com') ? '芒果TV'
                        : isHost('ixigua.com') ? '西瓜视频'
                          : isHost('haokan.baidu.com') ? '好看视频'
                            : isHost('tiktok.com') ? 'TikTok'
                              : isHost('facebook.com') || isHost('fb.watch') ? 'Facebook'
                                : isHost('twitter.com') || isHost('x.com') ? 'X'
                                  : isHost('instagram.com') ? 'Instagram' : '其他';
  let title = String(j.title || '').replace(/\uFFFD+/g, '').replace(/\s+/g, ' ').trim();
  let duration = Math.round(j.duration || 0);
  if (site === '腾讯视频' && j.id) {
    const info = await tencentInfo(j.id);
    if (info) {
      if (info.title) title = info.title;
      if (!duration && info.duration) duration = info.duration;
    }
  }
  let cover = coverUrl(j.thumbnail);
  if (!cover && Array.isArray(j.thumbnails)) {
    const thumbs = j.thumbnails.slice().filter((t) => t && t.url)
      .sort((a, b) => ((b.width || 0) * (b.height || 0)) - ((a.width || 0) * (a.height || 0)));
    if (thumbs.length) cover = coverUrl(thumbs[0].url);
  }
  // 腾讯 / 优酷 / 爱奇艺等站点 yt-dlp 经常拿不到 thumbnail；补平台封面或页面 og:image。
  if (!cover && site === '腾讯视频' && j.id) {
    cover = 'https://puui.qpic.cn/vpic/' + encodeURIComponent(j.id) + '/' + encodeURIComponent(j.id) + '.jpg/0';
  }
  if (!cover) cover = await pageThumbnail(j.webpage_url || url);
  return {
    site, id: j.id || '', title,
    author: j.uploader || j.channel || '',
    cover,
    pageUrl: j.webpage_url || url,
    duration,
    plays: require('./net').wan(j.view_count || 0),
    desc: j.description || '',
  };
}

async function ytdlpPreviewFile(ctx, item, q, dest) {
  const fmt = (q && q.ytdlpFmt) || 'bv*+ba/b';
  await runYtdlp(ctx, [
    '-f', fmt, '--download-sections', '*0-30', '--force-keyframes-at-cuts',
    '--no-part', '--merge-output-format', 'mp4', '-o', dest, item.pageUrl,
  ]);
  if (fs.existsSync(dest)) return dest;
  const alt = dest.replace(/\.mp4$/i, '') + '.mp4';
  if (fs.existsSync(alt)) return alt;
  throw new Error('预览片段生成失败');
}

async function ytdlpDirectUrl(ctx, item, q) {
  // 优先拿音视频合一的低清文件，实在没有就退回单轨
  const tries = ['b[height<=720][protocol*=m3u8]', 'b[height<=720]/b', 'bv*[height<=720]', q && q.ytdlpFmt ? q.ytdlpFmt : 'bv*+ba/b'];
  for (const fmt of tries) {
    try {
      const out = await runYtdlp(ctx, ['-g', '-f', fmt, item.pageUrl]);
      const first = out.split('\n').map((x) => x.trim()).filter((x) => x.startsWith('http'))[0];
      if (first) return first;
    } catch (_) {}
  }
  return '';
}

module.exports = {
  Manager, downloadFile, mergeAV, resolveQualities, ytdlpDirectUrl,
  ytdlpQualities, ytdlpProbe, ytdlpPreviewFile, STATE_TEXT,
};
