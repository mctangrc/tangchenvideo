'use strict';
// 格式转换器：用内置 ffmpeg 把视频 / 音频 / 图片转成其它格式
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { StringDecoder } = require('string_decoder');
const net = require('./net');

const VIDEO_EXT = new Set(['mp4', 'mkv', 'mov', 'webm', 'avi', 'flv', 'm4v', 'wmv', 'ts', 'mpg', 'mpeg', '3gp']);
const AUDIO_EXT = new Set(['mp3', 'm4a', 'wav', 'flac', 'aac', 'ogg', 'opus', 'wma']);
const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif', 'tif', 'tiff', 'avif', 'heic']);

const VIDEO_FORMATS = [
  {
    id: 'mp4', label: 'MP4', desc: 'H.264 + AAC，兼容性最好', ext: 'mp4',
    venc: ['libx264'], aenc: ['aac'],
    vargs: ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23'],
    aargs: ['-c:a', 'aac', '-b:a', '128k'],
    xargs: ['-movflags', '+faststart'],
  },
  {
    id: 'mp4_720', label: 'MP4 720p（压缩）', desc: 'H.264 720p，体积更小，适合发班级群', ext: 'mp4',
    venc: ['libx264'], aenc: ['aac'],
    vargs: ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-vf', "scale='min(iw,if(gte(iw,ih),1280,720))':-2"],
    aargs: ['-c:a', 'aac', '-b:a', '128k'],
    xargs: ['-movflags', '+faststart'],
  },
  {
    id: 'mp4_1080', label: 'MP4 1080p（压缩）', desc: 'H.264 1080p，比原片小一些', ext: 'mp4',
    venc: ['libx264'], aenc: ['aac'],
    vargs: ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-vf', "scale='min(iw,if(gte(iw,ih),1920,1080))':-2"],
    aargs: ['-c:a', 'aac', '-b:a', '128k'],
    xargs: ['-movflags', '+faststart'],
  },
  {
    id: 'compress_max', label: '极限压缩（480p）', desc: '480p H.264，24fps，单声道音频，体积最小', ext: 'mp4',
    venc: ['libx264'], aenc: ['aac'],
    vargs: ['-c:v', 'libx264', '-preset', 'slow', '-crf', '33', '-r', '24', '-vf', "scale='min(iw,if(gte(iw,ih),854,480))':-2"],
    aargs: ['-c:a', 'aac', '-b:a', '64k', '-ac', '1'],
    xargs: ['-movflags', '+faststart'],
  },
  {
    id: 'mkv', label: 'MKV', desc: 'H.264 + AAC 容器', ext: 'mkv',
    venc: ['libx264'], aenc: ['aac'],
    vargs: ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23'],
    aargs: ['-c:a', 'aac', '-b:a', '128k'],
  },
  {
    id: 'mov', label: 'MOV', desc: 'H.264 + AAC，苹果风格容器', ext: 'mov',
    venc: ['libx264'], aenc: ['aac'],
    vargs: ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23'],
    aargs: ['-c:a', 'aac', '-b:a', '128k'],
    xargs: ['-movflags', '+faststart'],
  },
  {
    id: 'webm', label: 'WebM', desc: 'VP9 + Opus，压缩慢、体积小', ext: 'webm',
    venc: ['libvpx-vp9'], aenc: ['libopus'],
    vargs: ['-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '32', '-row-mt', '1'],
    aargs: ['-c:a', 'libopus', '-b:a', '128k'],
  },
  {
    id: 'avi', label: 'AVI', desc: 'MPEG-4 + MP3，老设备兼容', ext: 'avi',
    venc: ['mpeg4'], aenc: ['libmp3lame'],
    vargs: ['-c:v', 'mpeg4', '-q:v', '5'],
    aargs: ['-c:a', 'libmp3lame', '-b:a', '128k'],
  },
  {
    id: 'flv', label: 'FLV', desc: 'H.264 + AAC', ext: 'flv',
    venc: ['libx264'], aenc: ['aac'],
    vargs: ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23'],
    aargs: ['-c:a', 'aac', '-b:a', '128k'],
  },
  {
    id: 'gif', label: 'GIF 动图', desc: '10 fps，宽 480', ext: 'gif',
    venc: ['gif'], aenc: [],
    args: ['-an', '-vf', 'fps=10,scale=480:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse', '-loop', '0'],
  },
];

const AUDIO_FORMATS = [
  { id: 'mp3', label: 'MP3', desc: '有损，最通用', ext: 'mp3', enc: ['libmp3lame'], args: ['-vn', '-c:a', 'libmp3lame', '-q:a', '2'] },
  { id: 'm4a', label: 'M4A (AAC)', desc: 'AAC 音轨', ext: 'm4a', enc: ['aac'], args: ['-vn', '-c:a', 'aac', '-b:a', '192k'] },
  { id: 'wav', label: 'WAV', desc: '无损 PCM', ext: 'wav', enc: ['pcm_s16le'], args: ['-vn', '-c:a', 'pcm_s16le'] },
  { id: 'flac', label: 'FLAC', desc: '无损压缩', ext: 'flac', enc: ['flac'], args: ['-vn', '-c:a', 'flac'] },
  { id: 'ogg', label: 'OGG', desc: 'Vorbis 音频', ext: 'ogg', enc: ['libvorbis'], args: ['-vn', '-c:a', 'libvorbis', '-q:a', '5'] },
  { id: 'opus', label: 'OPUS', desc: 'Opus 音频', ext: 'opus', enc: ['libopus'], args: ['-vn', '-c:a', 'libopus', '-b:a', '128k'] },
  { id: 'aac', label: 'AAC', desc: 'AAC 裸流', ext: 'aac', enc: ['aac'], args: ['-vn', '-c:a', 'aac', '-b:a', '192k'] },
  { id: 'compress_max', label: '极限压缩（MP3 64k）', desc: '64k 单声道 MP3，体积最小', ext: 'mp3', enc: ['libmp3lame'], args: ['-vn', '-c:a', 'libmp3lame', '-b:a', '64k', '-ac', '1'] },
];

const IMAGE_FORMATS = [
  { id: 'jpg', label: 'JPG', desc: '有损，体积小', ext: 'jpg', enc: ['mjpeg'], args: ['-frames:v', '1', '-c:v', 'mjpeg', '-q:v', '2', '-vf', 'format=yuvj420p'] },
  { id: 'png', label: 'PNG', desc: '无损，支持透明', ext: 'png', enc: ['png'], args: ['-frames:v', '1', '-c:v', 'png'] },
  { id: 'webp', label: 'WebP', desc: '体积小，支持透明', ext: 'webp', enc: ['libwebp'], args: ['-frames:v', '1', '-c:v', 'libwebp', '-quality', '85'] },
  { id: 'bmp', label: 'BMP', desc: '无压缩位图', ext: 'bmp', enc: ['bmp'], args: ['-frames:v', '1', '-c:v', 'bmp'] },
  { id: 'gif', label: 'GIF', desc: '单帧 GIF', ext: 'gif', enc: ['gif'], args: ['-frames:v', '1', '-c:v', 'gif'] },
  { id: 'tiff', label: 'TIFF', desc: '无损', ext: 'tiff', enc: ['tiff'], args: ['-frames:v', '1', '-c:v', 'tiff'] },
  { id: 'compress_max', label: '极限压缩（JPG 1280）', desc: '最长边 1280 内，JPG 低质量，体积最小', ext: 'jpg', enc: ['mjpeg'], args: ['-frames:v', '1', '-c:v', 'mjpeg', '-q:v', '8', '-vf', "scale=w='min(iw,1280)':h='min(ih,1280)':force_original_aspect_ratio=decrease,format=yuvj420p"] },
];

function describe(f) {
  return { id: f.id, label: f.label, desc: f.desc, ext: f.ext };
}

function createConverter(getFfmpeg, options) {
  const opts = options || {};
  const notify = (job) => {
    try { if (typeof opts.onDone === 'function') opts.onDone(job); } catch (_) {}
  };
  let encoderSet = null;
  let encoderLoading = null;
  const jobs = new Map();

  function requireFfmpeg() {
    const exe = getFfmpeg();
    if (!exe) throw new Error('没有找到 ffmpeg，无法转换');
    return exe;
  }

  function run(exe, args, timeoutMs) {
    return new Promise((resolve) => {
      let child;
      try {
        child = spawn(exe, args, { windowsHide: true });
      } catch (e) {
        resolve({ code: -1, stdout: '', stderr: String((e && e.message) || e) });
        return;
      }
      let stdout = '';
      let stderr = '';
      const outDec = new StringDecoder('utf8');
      const errDec = new StringDecoder('utf8');
      let timer = null;
      if (timeoutMs) timer = setTimeout(() => { try { child.kill(); } catch (_) {} }, timeoutMs);
      child.stdout.on('data', (c) => { stdout += outDec.write(c); });
      child.stderr.on('data', (c) => { stderr += errDec.write(c); });
      child.on('error', (e) => {
        if (timer) clearTimeout(timer);
        resolve({ code: -1, stdout, stderr: String((e && e.message) || e) });
      });
      child.on('close', (code) => {
        if (timer) clearTimeout(timer);
        stdout += outDec.end();
        stderr += errDec.end();
        resolve({ code, stdout, stderr });
      });
    });
  }

  async function getEncoders() {
    if (encoderSet) return encoderSet;
    if (encoderLoading) return encoderLoading;
    encoderLoading = (async () => {
      const exe = requireFfmpeg();
      const r = await run(exe, ['-hide_banner', '-encoders'], 20000);
      const set = new Set();
      const text = (r.stdout || '') + '\n' + (r.stderr || '');
      for (const line of text.split(/\r?\n/)) {
        const m = /^\s*[VAS][A-Za-z0-9.]*\s+([A-Za-z0-9_.-]+)/.exec(line);
        if (m && m[1] !== '=') set.add(m[1]);
      }
      encoderSet = set;
      return set;
    })();
    try {
      return await encoderLoading;
    } finally {
      encoderLoading = null;
    }
  }

  async function probe(exe, file) {
    const r = await run(exe, ['-hide_banner', '-i', file], 30000);
    const text = (r.stderr || '') + '\n' + (r.stdout || '');
    const hasAudio = /Stream #\d+:\d+.*: Audio:/.test(text);
    const videoLines = text.match(/Stream #\d+:\d+.*: Video:.*/g) || [];
    const hasVideo = videoLines.some((line) => !/attached pic/i.test(line));
    let duration = -1;
    const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(text);
    if (m) duration = Number(m[1]) * 3600 + Number(m[2]) * 60 + parseFloat(m[3]);
    return { hasAudio, hasVideo, duration };
  }

  function fitsEnc(f, enc) {
    return (f.enc || []).every((e) => enc.has(e));
  }

  function fitsVideo(f, enc, hasAudio) {
    if (!(f.venc || []).every((e) => enc.has(e))) return false;
    if (hasAudio && f.aenc && f.aenc.length && !f.aenc.every((e) => enc.has(e))) return false;
    return true;
  }

  async function inspect(filePath) {
    const exe = requireFfmpeg();
    let st;
    try {
      st = fs.statSync(filePath);
    } catch (_) {
      throw new Error('文件不存在或无法读取');
    }
    if (!st.isFile()) throw new Error('请选择一个文件，不是文件夹');

    const ext = path.extname(filePath).slice(1).toLowerCase();
    let category = '';
    let hasAudio = false;
    let duration = -1;

    if (IMAGE_EXT.has(ext)) {
      category = 'image';
    } else if (AUDIO_EXT.has(ext)) {
      const p = await probe(exe, filePath);
      category = 'audio';
      hasAudio = p.hasAudio;
      duration = p.duration;
      if (!hasAudio) throw new Error('这个文件里没有找到音频轨');
    } else if (VIDEO_EXT.has(ext)) {
      const p = await probe(exe, filePath);
      duration = p.duration;
      hasAudio = p.hasAudio;
      if (p.hasVideo) category = 'video';
      else if (p.hasAudio) category = 'audio';
      else throw new Error('这个文件里没有找到视频或音频轨');
    } else {
      const p = await probe(exe, filePath);
      duration = p.duration;
      hasAudio = p.hasAudio;
      if (p.hasVideo) category = 'video';
      else if (p.hasAudio) category = 'audio';
      else throw new Error('这个文件不是可转换的视频 / 音频 / 图片');
    }

    const enc = await getEncoders();
    const groups = [];

    if (category === 'video') {
      const vids = VIDEO_FORMATS.filter((f) => fitsVideo(f, enc, hasAudio)).map(describe);
      if (vids.length) groups.push({ group: '视频', items: vids });
      if (hasAudio) {
        const videoIds = new Set(vids.map((f) => f.id));
        const auds = AUDIO_FORMATS.filter((f) => fitsEnc(f, enc) && !videoIds.has(f.id)).map(describe);
        if (auds.length) groups.push({ group: '音频（提取音轨）', items: auds });
      }
    } else if (category === 'audio') {
      const auds = AUDIO_FORMATS.filter((f) => fitsEnc(f, enc)).map(describe);
      if (auds.length) groups.push({ group: '音频', items: auds });
    } else if (category === 'image') {
      const imgs = IMAGE_FORMATS.filter((f) => fitsEnc(f, enc)).map(describe);
      if (imgs.length) groups.push({ group: '图片', items: imgs });
    }

    if (!groups.length) throw new Error('内置的 ffmpeg 缺少可用编码器，无法转换这个文件');
    return {
      path: filePath, name: path.basename(filePath), ext,
      size: st.size, category, duration, hasAudio, groups,
    };
  }

  function buildArgs(info, def) {
    if (def.args) return def.args.slice();
    const args = [];
    if (def.vargs) args.push(...def.vargs);
    if (info.hasAudio && def.aargs) args.push(...def.aargs);
    else args.push('-an');
    if (def.xargs) args.push(...def.xargs);
    return args;
  }

  async function execute(job, src, tmp, finalPath, info, def, mode) {
    const exe = requireFfmpeg();
    const args = ['-y', '-hide_banner', '-loglevel', 'error', '-progress', 'pipe:1', '-nostats',
      '-i', src, ...buildArgs(info, def), tmp];
    const child = spawn(exe, args, { windowsHide: true });
    let stdoutBuf = '';
    let stderr = '';
    const outDec = new StringDecoder('utf8');
    const errDec = new StringDecoder('utf8');
    const duration = info.duration;

    child.stdout.on('data', (chunk) => {
      stdoutBuf += outDec.write(chunk);
      let idx;
      while ((idx = stdoutBuf.indexOf('\n')) >= 0) {
        const line = stdoutBuf.slice(0, idx).trim();
        stdoutBuf = stdoutBuf.slice(idx + 1);
        const m = /^out_time_(?:us|ms)=(\d+)/.exec(line);
        if (m && duration > 0) {
          const sec = Number(m[1]) / 1000000;
          job.percent = Math.max(0, Math.min(99, Math.round(sec / duration * 100)));
        }
      }
    });
    child.stderr.on('data', (chunk) => {
      stderr += errDec.write(chunk);
      if (stderr.length > 20000) stderr = stderr.slice(-20000);
    });

    await new Promise((resolve, reject) => {
      child.on('error', reject);
      child.on('close', (code) => {
        stderr += errDec.end();
        if (code === 0) resolve();
        else {
          const tail = stderr.split(/\r?\n/).filter(Boolean).slice(-2).join(' | ');
          reject(new Error('ffmpeg 转换失败：' + (tail || ('退出码 ' + code))));
        }
      });
    });

    if (!fs.existsSync(tmp)) throw new Error('转换完成但没有生成文件');

    if (mode === 'overwrite') {
      if (finalPath.toLowerCase() === src.toLowerCase()) {
        try { fs.unlinkSync(src); } catch (_) {}
        fs.renameSync(tmp, finalPath);
      } else {
        fs.renameSync(tmp, finalPath);
        try { fs.unlinkSync(src); } catch (_) { job.warning = '已转换，但原文件未能删除'; }
      }
    } else {
      fs.renameSync(tmp, finalPath);
    }

    job.state = 'done';
    job.percent = 100;
    job.out = finalPath;
    job.finishedAt = Date.now();
    notify(job);
    const timer = setTimeout(() => jobs.delete(job.id), 10 * 60 * 1000);
    if (timer.unref) timer.unref();
  }

  async function start(opts) {
    const filePath = String((opts && opts.path) || '');
    const mode = opts && opts.mode === 'overwrite' ? 'overwrite' : 'save';
    const formatId = String((opts && opts.format) || '');
    if (!filePath) throw new Error('缺少文件路径');
    if (!formatId) throw new Error('请选择目标格式');

    const info = await inspect(filePath);
    let def = null;
    if (info.category === 'video') {
      def = VIDEO_FORMATS.find((f) => f.id === formatId) || AUDIO_FORMATS.find((f) => f.id === formatId);
    } else if (info.category === 'audio') {
      def = AUDIO_FORMATS.find((f) => f.id === formatId);
    } else {
      def = IMAGE_FORMATS.find((f) => f.id === formatId);
    }
    const allowed = new Set(info.groups.flatMap((g) => g.items.map((x) => x.id)));
    if (!def || !allowed.has(formatId)) throw new Error('这个文件不支持转成所选格式');

    const dir = path.dirname(filePath);
    const base = path.basename(filePath, path.extname(filePath));
    let finalPath;
    if (mode === 'overwrite') {
      finalPath = path.join(dir, base + '.' + def.ext);
      if (finalPath.toLowerCase() !== filePath.toLowerCase() && fs.existsSync(finalPath)) {
        throw new Error('同目录下已有 ' + path.basename(finalPath) + '，请改用「另存为新文件」');
      }
    } else {
      finalPath = net.uniqueFile(dir, base + (formatId === 'compress_max' ? ' (压缩)' : ' (转换)'), def.ext);
    }
    const tmpPath = path.join(dir, '.videohub-conv-' + Date.now().toString(36) + '-' +
      Math.random().toString(36).slice(2, 8) + '.' + def.ext);

    const id = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const job = {
      id, state: 'running', percent: -1, name: path.basename(filePath),
      format: def.label, formatId, ext: def.ext, mode,
      source: filePath, out: finalPath, error: '', startedAt: Date.now(),
    };
    jobs.set(id, job);

    execute(job, filePath, tmpPath, finalPath, info, def, mode).catch((e) => {
      job.state = 'fail';
      job.error = (e && e.message) ? e.message : String(e);
      job.finishedAt = Date.now();
      try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch (_) {}
      notify(job);
    });

    return { id: job.id, name: job.name, out: job.out };
  }

  function status(id) {
    const job = jobs.get(String(id || ''));
    return job || null;
  }

  return { inspect, start, status };
}

module.exports = { createConverter, VIDEO_EXT, AUDIO_EXT, IMAGE_EXT };
