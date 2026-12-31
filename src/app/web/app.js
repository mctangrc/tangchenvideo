/* 视频聚合下载器 · 前端 */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const el = {
    q: $('q'), go: $('go'), hint: $('hint'), source: $('source'),
    batchbar: $('batchbar'), selAll: $('selAll'), selCount: $('selCount'), btnBatch: $('btnBatch'),
    filterbar: $('filterbar'), fSite: $('fSite'), fDur: $('fDur'), fText: $('fText'), fReset: $('fReset'), fCount: $('fCount'),
    historyBar: $('historyBar'), hState: $('hState'), hTime: $('hTime'), hText: $('hText'), hReset: $('hReset'),
    list: $('list'), empty: $('empty'), emptyTitle: $('emptyTitle'), emptyTips: $('emptyTips'),
    activeTasks: $('activeTasks'), history: $('history'), qcount: $('qcount'),
    btnClearHistory: $('btnClearHistory'),
    statLeft: $('statLeft'), statRight: $('statRight'),
    modal: $('modal'), sheet: $('sheet'), toast: $('toast'), ver: $('ver'),
    pages: { videos: $('page-videos'), tasks: $('page-tasks'), edit: $('page-edit'), compress: $('page-compress'), convert: $('page-convert'), me: $('page-me') },
    tabs: Array.from(document.querySelectorAll('.tab')), tabbar: document.querySelector('.tabbar'),
    tabMarker: document.querySelector('.tab-marker'), navStyleRow: $('navStyleRow'),
    sDir: $('sDir'), sConc: $('sConc'), sBili: $('sBili'), sDy: $('sDy'), sXhs: $('sXhs'),
    sProxy: $('sProxy'), sAutoOpen: $('sAutoOpen'), themeSeg: $('themeSeg'), accentRow: $('accentRow'),
    fontSizeSeg: $('fontSizeSeg'),
    sGlassMode: $('sGlassMode'), liquidGlassRow: $('liquidGlassRow'),
    bgName: $('bgName'), btnBgPick: $('btnBgPick'), btnBgClear: $('btnBgClear'), bgFile: $('bgFile'),
    bgVideo: $('bgVideo'),
    btnPickDir: $('btnPickDir'), btnOpenDir: $('btnOpenDir'), meAutoSave: $('meAutoSave'),
    btnUninstall: $('btnUninstall'), btnCheckUpdate: $('btnCheckUpdate'),
    updateRow: $('updateRow'), updateText: $('updateText'), btnUpdateRow: $('btnUpdateRow'),
    btnLoginBili: $('btnLoginBili'), btnLoginDouyin: $('btnLoginDouyin'), btnLoginXhs: $('btnLoginXhs'),
    biliCookieTip: $('biliCookieTip'), douyinCookieTip: $('douyinCookieTip'), xhsCookieTip: $('xhsCookieTip'),
    btnPickConvert: $('btnPickConvert'), convertTip: $('convertTip'),
    convertLast: $('convertLast'), convertLastText: $('convertLastText'), btnConvertOpen: $('btnConvertOpen'),
    convPathRow: $('convPathRow'), convPathInput: $('convPathInput'), btnConvPath: $('btnConvPath'),
    btnConvertHistory: $('btnConvertHistory'), btnConvertBatch: $('btnConvertBatch'),
    convertRecordList: $('convertRecordList'), btnClearConvertRecords: $('btnClearConvertRecords'),
    btnPickCompress: $('btnPickCompress'), btnCompressHistory: $('btnCompressHistory'),
    compressPathRow: $('compressPathRow'), compressPathInput: $('compressPathInput'), btnCompressPath: $('btnCompressPath'),
    compressFiles: $('compressFiles'), compressCount: $('compressCount'), btnCompressStart: $('btnCompressStart'),
    btnCompressClear: $('btnCompressClear'), compressTip: $('compressTip'),
    meVer: $('meVer'), meConfig: $('meConfig'), dotFfmpeg: $('dotFfmpeg'), dotYtdlp: $('dotYtdlp'),
    btnShowGuide: $('btnShowGuide'),
    guide: $('guide'), guideCard: $('guideCard'), guideArt: $('guideArt'), guideKicker: $('guideKicker'),
    guideTitle: $('guideTitle'), guideDesc: $('guideDesc'), guideTip: $('guideTip'),
    guideDots: $('guideDots'), guidePrev: $('guidePrev'), guideNext: $('guideNext'), guideSkip: $('guideSkip'),
    guideSpot: $('guideSpot'),
    eula: $('eula'), eulaText: $('eulaText'), eulaAgreeCheck: $('eulaAgreeCheck'),
    eulaAgree: $('eulaAgree'), eulaDecline: $('eulaDecline'), btnShowEula: $('btnShowEula'),
  };

  const ed = {
    pathRow: $('editPathRow'), pathInput: $('editPathInput'), btnAddPath: $('btnEditAddPath'),
    btnAddVideos: $('btnEditAddVideos'), btnAddRecord: $('btnEditAddRecord'),
    clips: $('editClips'), clipEmpty: $('editClipEmpty'), clipLabel: $('editClipLabel'),
    sourceVideo: $('editSourceVideo'), srcMsg: $('editSrcMsg'),
    btnPlaySeg: $('btnEditPlaySeg'), now: $('editNow'), start: $('editStart'), end: $('editEnd'),
    btnSetStart: $('btnEditSetStart'), btnSetEnd: $('btnEditSetEnd'), btnSplit: $('btnEditSplit'), btnDelete: $('btnEditDelete'),
    aspect: $('editAspect'), customWrap: $('editCustomRatioWrap'), customW: $('editCustomW'), customH: $('editCustomH'),
    fit: $('editFit'), resolution: $('editResolution'), rotate: $('editRotate'),
    hflip: $('editHflip'), vflip: $('editVflip'), volume: $('editVolume'), volLabel: $('editVolLabel'), mute: $('editMute'),
    outInfo: $('editOutInfo'), titles: $('editTitles'), btnAddTitle: $('btnEditAddTitle'),
    wmText: $('editWmText'), wmTextPos: $('editWmTextPos'), wmTextSize: $('editWmTextSize'),
    wmImage: $('editWmImage'), btnWmImagePick: $('btnEditWmImagePick'), wmImagePos: $('editWmImagePos'),
    wmImageSize: $('editWmImageSize'), wmOpacity: $('editWmImageOpacity'), wmOpacityLabel: $('editWmOpacityLabel'),
    subtitle: $('editSubtitle'), btnSubtitlePick: $('btnEditSubtitlePick'),
    outputName: $('editOutputName'), btnPreview: $('btnEditPreview'), btnExport: $('btnEditExport'),
    exportTip: $('editExportTip'), records: $('editRecords'),
    wrap: $('page-edit'), draftState: $('editDraftState'),
    undo: $('btnEditUndo'), redo: $('btnEditRedo'), btnNew: $('btnEditNew'),
    subAuto: $('editSubAuto'), subOffset: $('editSubOffset'),
  };

  let items = [];
  let visible = [];
  const checked = new Set();
  let busy = false;
  let status = {};
  let tasksCache = [];
  let historyCache = [];
  let convertLastOut = '';
  let batchBusy = false;
  let compressFiles = [];
  let edClips = [];
  let edSel = -1;
  let edTitleList = [];
  let edRecordList = [];
  let edBusy = false;
  let edAdding = false;
  let edStopping = false;
  let edWantTime = null;
  let edUndoStack = [];
  let edRedoStack = [];
  let edApplying = false;
  let edPreFocus = null;
  let edDraftReady = false;
  let edDraftPromise = null;
  let edDraftTimer = 0;
  let edDraftQueue = Promise.resolve();
  let edDraftLoadStarted = false;
  const ACCENTS = ['blue', 'purple', 'green', 'orange', 'pink'];
  const FONT_SIZE_OPTIONS = [
    ['small', '小', '0.9'], ['normal', '正常', '1'], ['large', '大', '1.1'], ['xlarge', '超大', '1.22'],
  ];
  const FONT_SIZES = FONT_SIZE_OPTIONS.map((o) => o[0]);
  const GLASS_MODES = ['off', 'frost', 'liquid'];
  // 底部导航样式：与视频中的 10 种样式对应，默认第 2 种「浮岛让位」
  const NAV_STYLE_OPTIONS = [
    ['stretch', '伸缩标签'], ['island', '浮岛让位', '默认'], ['line', '弹线落点'],
    ['lens', '磨砂透镜'], ['flip', '翻面选中'], ['orbit', '环轨居中'],
    ['bookmark', '抽屉书签'], ['spotlight', '聚光追踪'], ['dual', '双岛开合'],
    ['stream', '星流相连'],
  ];
  const NAV_STYLES = NAV_STYLE_OPTIONS.map((o) => o[0]);
  let currentTheme = 'auto';
  let currentAccent = 'blue';
  let currentNavStyle = 'island';
  let currentFontSize = 'normal';
  let currentGlassMode = 'liquid';
  let navMarkerTimer = 0;
  // 设置自动保存：输入类防抖，开关 / 选择类立即保存
  let settingsLoaded = false;
  let settingsSaveTimer = 0;
  let settingsSaving = false;
  let settingsSaveAgain = false;
  let convertHistoryCache = [];
  // 背景图片（保存后的文件名）与待上传的导入 / 移除操作
  let savedBgImage = '';
  let bgRemoved = false;
  let pendingBg = null;
  let pendingBgUrl = '';
  let bgStamp = Date.now();

  el.navStyleRow.innerHTML = NAV_STYLE_OPTIONS.map(([id, name, badge]) => `
    <button type="button" class="nav-option" data-nav-style="${id}" aria-pressed="false">
      <span class="nav-mini" aria-hidden="true"><i></i><i></i><i class="on"></i><i></i><i></i></span>
      <span class="nav-option-name">${name}${badge ? `<em>${badge}</em>` : ''}</span>
    </button>`).join('');

  // ── 基础 ──
  const api = async (path, body) => {
    const opt = body === undefined
      ? { method: 'GET' }
      : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
    const r = await fetch(path, opt);
    const j = await r.json().catch(() => ({ ok: false, error: '返回数据异常' }));
    if (!j.ok) throw new Error(j.error || '请求失败');
    return j;
  };

  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const fmtSize = (n) => {
    if (!n || n <= 0) return '';
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(0) + ' KB';
    if (n < 1073741824) return (n / 1048576).toFixed(1) + ' MB';
    return (n / 1073741824).toFixed(2) + ' GB';
  };
  const fmtSpeed = (v) => {
    if (!v || v <= 0) return '';
    if (v < 1024) return v.toFixed(0) + ' B/s';
    if (v < 1048576) return (v / 1024).toFixed(0) + ' KB/s';
    return (v / 1048576).toFixed(1) + ' MB/s';
  };
  const fmtDur = (s) => {
    if (!s || s < 0) return '';
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`
      : `${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`;
  };
  const fmtTime = (ms) => {
    if (!ms) return '';
    const d = new Date(ms);
    const p = (x) => String(x).padStart(2, '0');
    return `${d.getMonth() + 1}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  };

  let toastTimer = 0;
  const toast = (msg) => {
    el.toast.textContent = msg;
    el.toast.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('on'), 2600);
  };

  const thumb = (it) => it.cover
    ? `<img loading="lazy" src="/api/thumb?u=${encodeURIComponent(it.cover)}" alt="">`
    : '';

  const siteClass = (site) => ({
    '哔哩哔哩': 'bili', '抖音': 'dy', '快手': 'ks',
    '小红书': 'xhs', 'YouTube': 'yt', '网页图片': 'web',
    '微博': 'wb', '央视网': 'cctv', '央视频': 'ysp',
    '爱奇艺': 'iqiyi', '优酷': 'youku', '腾讯视频': 'tx',
    '芒果TV': 'mgtv', '西瓜视频': 'xigua', '好看视频': 'haokan',
    'TikTok': 'tt', '其他': 'other',
  })[site] || 'web';

  // ── 外观 ──
  function applyAppearance(theme, accent) {
    const t = ['light', 'dark', 'auto'].includes(theme) ? theme : 'auto';
    const a = ACCENTS.includes(accent) ? accent : 'blue';
    document.documentElement.dataset.theme = t;
    document.documentElement.dataset.accent = a;
    el.themeSeg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.theme === t));
    el.accentRow.querySelectorAll('.sw').forEach((b) => b.classList.toggle('on', b.dataset.accent === a));
    applyFontSize(currentFontSize);
  }
  function applyFontSize(size) {
    const s = FONT_SIZES.includes(size) ? size : 'normal';
    currentFontSize = s;
    const scale = (FONT_SIZE_OPTIONS.find((o) => o[0] === s) || FONT_SIZE_OPTIONS[1])[2];
    document.documentElement.style.setProperty('--font-scale', scale);
    if (el.fontSizeSeg) {
      el.fontSizeSeg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.fontSize === s));
    }
  }
  function previewAppearance(theme, accent) {
    currentTheme = theme || currentTheme;
    currentAccent = accent || currentAccent;
    applyAppearance(currentTheme, currentAccent);
    scheduleSettingsSave(120);
  }
  const normalizeNavStyle = (style) => (NAV_STYLES.includes(style) ? style : 'island');
  // 把导航指示器的位置算成像素，供各样式的高亮 / 落入线 / 环轨使用
  function positionMarker() {
    if (!el.tabbar) return;
    const active = el.tabs.find((t) => t.classList.contains('on'));
    if (!active) return;
    const bar = el.tabbar.getBoundingClientRect();
    const tab = active.getBoundingClientRect();
    const x = tab.left - bar.left - el.tabbar.clientLeft;
    const w = tab.width;
    el.tabbar.style.setProperty('--mk-x', x.toFixed(2) + 'px');
    el.tabbar.style.setProperty('--mk-w', w.toFixed(2) + 'px');
    el.tabbar.style.setProperty('--mk-cx', (x + w / 2).toFixed(2) + 'px');
  }
  function applyNavStyle(style) {
    const s = normalizeNavStyle(style);
    document.documentElement.dataset.navStyle = s;
    if (el.navStyleRow) {
      el.navStyleRow.querySelectorAll('[data-nav-style]').forEach((b) => {
        const on = b.dataset.navStyle === s;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    clearTimeout(navMarkerTimer);
    requestAnimationFrame(positionMarker);
    navMarkerTimer = setTimeout(positionMarker, 380);
  }
  function previewNavStyle(style) {
    currentNavStyle = normalizeNavStyle(style);
    applyNavStyle(currentNavStyle);
    scheduleSettingsSave(120);
  }

  function discardPendingBg() {
    if (pendingBgUrl) {
      try { URL.revokeObjectURL(pendingBgUrl); } catch (_) {}
    }
    pendingBg = null;
    pendingBgUrl = '';
  }

  function backgroundDisplayUrl() {
    if (pendingBg) return pendingBgUrl;
    if (bgRemoved || !savedBgImage) return '';
    return '/api/background?v=' + encodeURIComponent(savedBgImage) + '&t=' + bgStamp;
  }

  function bgKindOf(name, type) {
    const ext = (String(name || '').match(/\.([a-z0-9]+)$/i) || [])[1] || '';
    if (/^(mp4|webm)$/i.test(ext) || /^video\//i.test(String(type || ''))) return 'video';
    if (/^gif$/i.test(ext) || /^image\/gif/i.test(String(type || ''))) return 'gif';
    return 'image';
  }

  function applyBackground() {
    const url = backgroundDisplayUrl();
    const hasBg = !!url;
    const kind = pendingBg ? bgKindOf(pendingBg.name, pendingBg.type) : bgKindOf(savedBgImage, '');
    const isVideo = hasBg && kind === 'video';
    const body = document.body;
    body.classList.toggle('has-bg', hasBg);
    body.classList.toggle('has-bg-video', isVideo);
    body.classList.toggle('glass', hasBg && currentGlassMode !== 'off');
    body.classList.toggle('glass-liquid', hasBg && currentGlassMode === 'liquid');
    if (hasBg && !isVideo) body.style.setProperty('--bg-photo', 'url("' + url.replace(/"/g, '%22') + '")');
    else body.style.removeProperty('--bg-photo');
    if (el.bgVideo) {
      el.bgVideo.classList.toggle('hidden', !isVideo);
      if (isVideo) {
        if (el.bgVideo.getAttribute('src') !== url) el.bgVideo.setAttribute('src', url);
        try { el.bgVideo.play().catch(() => {}); } catch (_) {}
      } else {
        try { el.bgVideo.pause(); } catch (_) {}
        if (el.bgVideo.getAttribute('src')) {
          el.bgVideo.removeAttribute('src');
          try { el.bgVideo.load(); } catch (_) {}
        }
      }
    }
    el.liquidGlassRow.classList.toggle('hidden', !hasBg);
    el.btnBgClear.classList.toggle('hidden', !hasBg);
    el.bgName.textContent = pendingBg ? pendingBg.name : (hasBg ? '已设置' : '未设置');
    el.btnBgPick.textContent = hasBg ? '更换' : '导入';
  }

  function chooseBackground(file) {
    if (!file) return;
    const name = file.name || '';
    const ext = (name.match(/\.([a-z0-9]+)$/i) || [])[1];
    const okExt = !ext || /^(?:png|jpe?g|gif|mp4|webm)$/i.test(ext);
    const okMime = !file.type || /^(?:image\/(?:png|jpeg|gif)|video\/(?:mp4|webm))$/i.test(file.type);
    if (!okExt || !okMime) { toast('只支持 PNG / JPG / GIF，或 MP4 / WebM 视频'); return; }
    if (file.size >= 30 * 1024 * 1024) { toast('文件太大，请选择小于 30MB 的背景'); return; }
    discardPendingBg();
    pendingBg = file;
    pendingBgUrl = URL.createObjectURL(file);
    bgRemoved = false;
    if (currentGlassMode === 'off') {
      currentGlassMode = 'liquid';
      if (el.sGlassMode) el.sGlassMode.value = 'liquid';
      scheduleSettingsSave(0);
    }
    applyBackground();
    uploadBackgroundNow(file);
  }

  async function uploadBackgroundNow(file) {
    try {
      const r = await fetch('/api/background', {
        method: 'POST',
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        body: file,
      });
      const j = await r.json().catch(() => ({ ok: false, error: '背景保存失败' }));
      if (!j.ok) throw new Error(j.error || '背景保存失败');
      savedBgImage = j.file || '';
      bgStamp = Date.now();
      discardPendingBg();
      bgRemoved = false;
      applyBackground();
      setSaveState('已自动保存', 'saved');
    } catch (e) {
      discardPendingBg();
      applyBackground();
      setSaveState('保存失败', 'error');
      toast(e.message || '背景保存失败');
    }
  }

  function readSettingsForm() {
    const conc = parseInt(el.sConc.value, 10);
    return {
      saveDir: el.sDir.value.trim(),
      concurrency: Number.isFinite(conc) ? Math.max(1, Math.min(8, conc)) : 3,
      biliCookie: el.sBili.value.trim(),
      douyinCookie: el.sDy.value.trim(),
      xhsCookie: el.sXhs.value.trim(),
      proxy: el.sProxy.value.trim(),
      autoOpenFolder: !!el.sAutoOpen.checked,
      theme: currentTheme,
      accent: currentAccent,
      navStyle: currentNavStyle,
      glassMode: currentGlassMode,
      fontSize: currentFontSize,
    };
  }

  function setSaveState(text, cls) {
    const node = el.meAutoSave;
    if (!node) return;
    node.textContent = text;
    node.classList.remove('saving', 'saved', 'error');
    if (cls) node.classList.add(cls);
  }

  function scheduleSettingsSave(delay) {
    if (!settingsLoaded) return;
    setSaveState('正在保存…', 'saving');
    clearTimeout(settingsSaveTimer);
    settingsSaveTimer = setTimeout(() => {
      settingsSaveTimer = 0;
      saveSettings();
    }, delay == null ? 650 : delay);
  }

  // ── 视频筛选 ──
  const rebuildSiteOptions = () => {
    const cur = el.fSite.value;
    const names = [...new Set(items.map((it) => it.site).filter(Boolean))];
    el.fSite.innerHTML = '<option value="">全部平台</option>'
      + names.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
    el.fSite.value = names.includes(cur) ? cur : '';
  };

  const filterIndexes = () => {
    const site = el.fSite.value;
    const dur = el.fDur.value;
    const kw = el.fText.value.trim().toLowerCase();
    return items.map((_, i) => i).filter((i) => {
      const it = items[i];
      if (site && it.site !== site) return false;
      if (dur) {
        const d = Number(it.duration);
        if (dur === 'unknown') return !(d > 0);
        if (!(d > 0)) return false;
        if (dur === 'short' && d >= 60) return false;
        if (dur === 'mid' && (d < 60 || d > 600)) return false;
        if (dur === 'long' && d <= 600) return false;
      }
      if (kw) {
        const text = ((it.title || '') + ' ' + (it.author || '')).toLowerCase();
        if (!text.includes(kw)) return false;
      }
      return true;
    });
  };

  const resetFilters = () => {
    el.fSite.value = '';
    el.fDur.value = '';
    el.fText.value = '';
  };

  // ── 渲染结果 ──
  const renderItems = () => {
    if (!items.length) {
      visible = [];
      el.filterbar.classList.add('hidden');
      el.fCount.textContent = '';
      updateBatchBar();
      return;
    }
    el.filterbar.classList.remove('hidden');
    rebuildSiteOptions();
    visible = filterIndexes();
    el.fCount.textContent = `显示 ${visible.length} / ${items.length}`;
    if (!visible.length) {
      el.list.innerHTML = '';
      showEmpty('没有符合条件的条目', '放宽筛选条件，或者点「重置」');
      updateBatchBar();
      return;
    }
    el.empty.classList.add('hidden');
    el.list.innerHTML = visible.map((i) => {
      const it = items[i];
      const meta = [it.author, fmtDur(it.duration), it.plays && it.plays !== '0' ? it.plays + ' 播放' : '', it.extra]
        .filter(Boolean).join('  ·  ');
      return `<div class="row${checked.has(i) ? ' sel' : ''}" data-i="${i}">
        <label class="pick" title="勾选后可批量下载"><input type="checkbox" data-pick="${i}"${checked.has(i) ? ' checked' : ''}></label>
        <div class="thumb">${thumb(it)}</div>
        <div class="info">
          <div class="title">${esc(it.title)}<span class="badge ${siteClass(it.site)}">${esc(it.site)}</span></div>
          <div class="meta">${esc(meta)}</div>
        </div>
        <button class="pv" type="button" data-pvitem="${i}">预览</button>
      </div>`;
    }).join('');
    updateBatchBar();
  };

  const updateBatchBar = () => {
    const show = visible.length > 0;
    el.batchbar.classList.toggle('hidden', !show);
    if (!show) { el.selCount.textContent = ''; return; }
    el.selCount.textContent = `已选 ${checked.size} / 显示 ${visible.length}`;
    el.selAll.checked = visible.every((i) => checked.has(i));
    el.btnBatch.disabled = checked.size === 0;
    el.btnBatch.textContent = checked.size ? `批量下载 (${checked.size})` : '批量下载';
  };

  const showEmpty = (title, tips) => {
    el.emptyTitle.textContent = title;
    if (tips) el.emptyTips.innerHTML = esc(tips).replace(/\n/g, '<br>');
    el.empty.classList.remove('hidden');
  };

  // ── 搜索 / 解析 ──
  const isLink = (t) => /https?:\/\//.test(t) || /BV[0-9A-Za-z]{10}/.test(t) || /^\d{15,25}$/.test(t.trim());

  async function doSearch() {
    const text = el.q.value.trim();
    if (!text || busy) return;
    busy = true;
    items = [];
    checked.clear();
    el.list.innerHTML = '';
    resetFilters();
    el.filterbar.classList.add('hidden');
    el.fCount.textContent = '';
    updateBatchBar();
    const lines = text.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    const looksPlatform = /douyin|kuaishou|xiaohongshu|bilibili|xhslink|xhs/i.test(text);
    el.hint.textContent = lines.length > 1 ? '正在批量解析链接…' : (isLink(text) ? '正在解析链接…' : '正在搜索…');
    try {
      if (lines.length > 1 || isLink(text) || looksPlatform) {
        const r = await api('/api/resolve', { text });
        items = r.items || (r.item ? [r.item] : []);
        if ((r.errors || []).length) toast(r.errors.join('；'));
        el.hint.textContent = `${items.length} 条解析成功 · 点条目选清晰度，勾选可批量下载`;
      } else {
        const r = await api(`/api/search?q=${encodeURIComponent(text)}&source=${encodeURIComponent(el.source.value)}`);
        items = r.items || [];
        el.hint.textContent = `共 ${items.length} 条结果 · 点条目选清晰度，勾选可批量下载`;
        if ((r.errors || []).length) toast(r.errors.join('；'));
      }
      if (!items.length) showEmpty('没有找到结果', '换个关键词，或直接粘贴视频链接');
      renderItems();
    } catch (e) {
      showEmpty('出错了', e.message);
      el.hint.textContent = '';
    }
    busy = false;
  }

  // ── 清晰度 / 下载 ──
  async function openQuality(it) {
    if (!it) return;
    openSheet(`<div class="sheet-head"><b>选择清晰度</b><small>${esc(it.title)}</small></div>
      <div class="sheet-body" id="qs"><div class="qempty">正在获取可用清晰度…</div></div>
      <div class="sheet-foot"><span class="tip">选中的清晰度决定画质和体积</span>
        <div><button class="btn ghost" id="pvQ" type="button">预览</button>
        <button class="btn ghost" data-close>取消</button>
        <button class="btn primary" id="okQ" disabled>开始下载</button></div></div>`);
    let qs = [];
    let pick = 0;
    $('pvQ').addEventListener('click', () => {
      if (!qs[pick]) return;
      openPreview(it, qs[pick]);
    });
    $('okQ').addEventListener('click', () => {
      if (!qs[pick]) return;
      startDownload(it, qs[pick]);
      closeSheet();
    });
    try {
      const r = await api('/api/qualities', { item: it });
      qs = r.qualities || [];
      const box = $('qs');
      if (!qs.length) {
        box.innerHTML = '<div class="qempty">没有可下载的清晰度</div>';
        return;
      }
      const draw = () => {
        box.innerHTML = qs.map((q, i) => {
          const right = q.kind === 'image'
            ? (q.urls ? q.urls.length + ' 张' : '图片')
            : (q.size > 0 ? '约 ' + fmtSize(q.size + (q.audioSize || 0)) : '大小未知');
          return `<div class="opt${i === pick ? ' sel' : ''}${q.kind === 'image' ? ' img' : ''}" data-q="${i}">
            <span class="l">${esc(q.label || '未知')}</span><span class="r">${esc(right)}</span></div>`;
        }).join('');
        box.querySelectorAll('.opt').forEach((n) => {
          n.addEventListener('click', () => {
            pick = +n.dataset.q;
            draw();
          });
        });
        $('okQ').disabled = false;
      };
      draw();
    } catch (e) {
      $('qs').innerHTML = `<div class="qempty">${esc(e.message)}</div>`;
    }
  }

  async function startDownload(it, q) {
    try {
      await api('/api/download', { item: it, quality: q });
      toast('已加入下载队列，可在「任务」查看');
      pollTasks();
    } catch (e) {
      toast(e.message);
    }
  }

  // ── 任务 / 记录 ──
  const isActive = (t) => !['done', 'fail', 'cancel'].includes(t.state);

  function renderActiveTasks(list) {
    const active = list.filter(isActive);
    el.qcount.textContent = active.length ? `进行中 ${active.length}` : '';
    if (!active.length) {
      el.activeTasks.innerHTML = '<div class="qempty">还没有正在下载的任务<br><small>到「视频」页选一个开始下载</small></div>';
      return;
    }
    el.activeTasks.innerHTML = active.map((t) => {
      const pct = t.total > 0 ? Math.min(100, Math.round(t.done * 100 / t.total)) : 0;
      let line2;
      if (t.state === 'download') {
        line2 = [t.quality && t.quality.kind === 'image' ? t.msg : '',
          t.total > 0 ? `${fmtSize(t.done)} / ${fmtSize(t.total)}` : '',
          fmtSpeed(t.speed)].filter(Boolean).join('  · ');
        if (!line2) line2 = t.msg || '下载中…';
      } else {
        line2 = (t.stateText || '') + (t.msg ? ' · ' + t.msg : '');
      }
      return `<div class="task ${t.state}">
        <div class="t1"><span class="tt">${esc(t.item.title || '')}</span><span class="tp">${pct}%</span></div>
        <div class="bar"><div class="fill" style="width:${pct}%"></div></div>
        <div class="t2"><span class="sp">${esc(line2)}</span><button class="x" data-cancel="${t.id}">取消</button></div>
      </div>`;
    }).join('');
  }

  function historyPasses(h) {
    const state = el.hState.value;
    if (state && h.state !== state) return false;
    const time = el.hTime.value;
    if (time) {
      const now = Date.now();
      if (time === 'today') {
        const d = new Date();
        const start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
        if (!(h.time >= start)) return false;
      } else if (time === '7' && !(h.time >= now - 7 * 86400000)) return false;
      else if (time === '30' && !(h.time >= now - 30 * 86400000)) return false;
    }
    const kw = el.hText.value.trim().toLowerCase();
    if (kw) {
      const text = ((h.title || '') + ' ' + (h.site || '') + ' ' + (h.author || '')).toLowerCase();
      if (!text.includes(kw)) return false;
    }
    return true;
  }

  function isVideoPath(p) {
    return /\.(mp4|mkv|mov|webm|avi|flv|m4v|wmv|ts|mpg|mpeg|3gp)$/i.test(String(p || ''));
  }
  function renderHistory(list) {
    if (!historyCache.length) {
      el.history.innerHTML = '<div class="qempty">还没有下载记录<br><small>下载完成或失败的任务会留在这里</small></div>';
      return;
    }
    const filtered = (list || []).filter(historyPasses);
    if (!filtered.length) {
      el.history.innerHTML = '<div class="qempty">没有符合条件的记录<br><small>换个筛选条件试试</small></div>';
      return;
    }
    el.history.innerHTML = filtered.map((h) => {
      const stateLabel = h.state === 'done' ? '已完成' : h.state === 'fail' ? '失败' : h.state === 'cancel' ? '已取消' : (h.state || '');
      const sizeText = h.kind === 'image' ? (h.count ? h.count + ' 张' : '') : fmtSize(h.size);
      const pieces = [h.site, h.quality, sizeText].filter(Boolean);
      const fileGone = !!h.fileDeleted;
      return `<div class="task ${h.state}">
        <div class="t1"><span class="tt">${esc(h.title || '')}</span><span class="tp">${esc(stateLabel)}</span></div>
        <div class="hist-meta"><span>${esc(pieces.join(' · '))}</span><span class="when">${esc(fmtTime(h.time))}</span></div>
        <div class="t2">
          <span class="sp"${h.msg ? ` title="${esc(h.msg)}"` : ''}>${esc(h.state === 'fail' ? h.msg : '')}</span>
          ${fileGone ? '<span class="hist-deleted">文件已删除</span>' : ''}
          ${h.out && !fileGone ? `<button class="x" data-pv="${esc(h.out)}">预览</button><button class="x" data-open="${esc(h.out)}">打开</button>` : ''}
          ${h.state === 'done' && h.out && !fileGone && h.kind !== 'image' && isVideoPath(h.out) ? `<button class="x" data-hedit="${esc(h.id)}" title="把这个视频加入剪辑器">去剪辑</button>` : ''}
          ${h.state === 'done' && h.out && !fileGone ? `<button class="x" data-hconv="${esc(h.id)}" title="${h.kind === 'image' ? '从这条图集里选一张去转换' : '打开格式转换器'}">去转换</button>` : ''}
          ${h.state === 'done' && h.out && !fileGone ? `<button class="x hf" data-hfile="${esc(h.id)}" title="只删除已下载的文件，保留下载记录">删除文件</button>` : ''}
          <button class="x" data-hdel="${esc(h.id)}" title="只删除这条记录，已下载的文件保留">删记录</button>
        </div>
      </div>`;
    }).join('');
  }

  async function pollTasks() {
    try {
      const r = await api('/api/tasks');
      tasksCache = r.tasks || [];
      historyCache = r.history || [];
      renderActiveTasks(tasksCache);
      renderHistory(historyCache);
      const activeList = tasksCache.filter(isActive);
      const active = activeList.length;
      const done = historyCache.filter((h) => h.state === 'done').length;
      el.statRight.textContent = `下载中 ${active} · 已完成 ${done} · 并发 ${status.concurrency || ''}`;
      if (!(window.chrome && window.chrome.webview)) {
        if (active) {
          let sum = 0, known = 0;
          for (const t of activeList) {
            if (t.total > 0) { sum += Math.max(0, Math.min(1, t.done / t.total)) * 100; known++; }
          }
          const pct = known ? Math.round(sum / active) : -1;
          document.title = (pct >= 0 ? '下载中 ' + pct + '%' : '下载中') + ' · 视频聚合下载器';
        } else document.title = '视频聚合下载器';
      }
    } catch (e) { /* 忽略 */ }
  }

  // ── 视频预览 ──
  async function openPreview(it, q) {
    const wrap = document.createElement('div');
    wrap.className = 'pmodal';
    wrap.innerHTML = `<div class="pbox">
      <div class="phead"><b>${esc(it.title)}</b><button class="pclose" type="button">关闭</button></div>
      <div class="pbody"><div class="ploading">正在准备预览…</div></div>
      <div class="pfoot" id="pfoot"></div>
    </div>`;
    document.body.appendChild(wrap);
    let hls = null;
    let fallbackTried = false;
    const close = () => {
      try { if (hls) hls.destroy(); } catch (_) {}
      hls = null;
      wrap.remove();
      document.removeEventListener('keydown', onKey);
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    wrap.querySelector('.pclose').addEventListener('click', close);
    wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });

    const body = wrap.querySelector('.pbody');
    const foot = wrap.querySelector('#pfoot');
    try {
      if (!q || !q.kind) {
        const rq = await api('/api/qualities', { item: it });
        const qs = rq.qualities || [];
        q = qs.find((x) => x.kind !== 'image') || qs[0] || {};
      }
      const r = await api('/api/preview', { item: it, quality: q });
      if (r.kind === 'image') {
        body.innerHTML = `<div class="pgrid">${r.images.map((u) =>
          `<a href="${u}" target="_blank"><img src="${u}" loading="lazy" alt=""></a>`).join('')}</div>`;
        foot.textContent = `共 ${r.images.length} 张图片 · 点开可看大图`;
        return;
      }
      body.innerHTML = '<video controls autoplay playsinline preload="metadata"></video>';
      const v = body.querySelector('video');
      v.addEventListener('error', () => {
        body.innerHTML = '<div class="ploading">这个地址播放不了，可能已过期，重新打开试试</div>';
      });
      if (r.hls) {
        if (window.Hls && window.Hls.isSupported()) {
          hls = new window.Hls({ enableWorker: true, lowLatencyMode: false });
          hls.on(window.Hls.Events.ERROR, (evt, data) => {
            if (!data || !data.fatal) return;
            try { hls.destroy(); } catch (_) {}
            hls = null;
            if (fallbackTried) {
              body.innerHTML = '<div class="ploading">HLS 预览加载失败，地址可能已过期；可以直接下载。</div>';
              return;
            }
            fallbackTried = true;
            body.innerHTML = '<div class="ploading">当前浏览器播放不了这个分段流，正在生成兼容预览…</div>';
            api('/api/preview', { item: it, quality: q, transcode: true }).then((r2) => {
              body.innerHTML = `<video src="${r2.url}" controls autoplay playsinline preload="metadata"></video>`;
              foot.textContent = '已生成前 30 秒兼容预览；下载后是完整文件';
            }).catch((e2) => {
              body.innerHTML = `<div class="ploading">HLS 预览加载失败：${esc(e2.message)}</div>`;
            });
          });
          hls.loadSource(r.url);
          hls.attachMedia(v);
        } else if (v.canPlayType('application/vnd.apple.mpegurl')) {
          v.src = r.url;
        } else {
          body.innerHTML = '<div class="ploading">当前浏览器不支持 HLS 预览，请直接下载。</div>';
          return;
        }
      } else {
        v.src = r.url;
      }
      foot.textContent = r.transcoded
        ? '已生成前 30 秒兼容预览；下载后是完整文件'
        : (r.hls
          ? '已按分段加载预览；下载后是完整文件'
          : (r.muxed ? '预览为低清版本，下载后是完整画质' : '这条流没有音轨（下载后会自动合并声音）'));
    } catch (e) {
      body.innerHTML = `<div class="ploading">${esc(e.message)}</div>`;
    }
  }

  // 已下载文件预览
  async function previewFile(path) {
    const wrap = document.createElement('div');
    wrap.className = 'pmodal';
    wrap.innerHTML = `<div class="pbox">
      <div class="phead"><b>本地预览</b><button class="pclose" type="button">关闭</button></div>
      <div class="pbody"><video src="/api/file?p=${encodeURIComponent(path)}" controls autoplay playsinline></video></div>
      <div class="pfoot">来自下载目录</div></div>`;
    document.body.appendChild(wrap);
    const close = () => wrap.remove();
    wrap.querySelector('.pclose').addEventListener('click', close);
    wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
  }

  // ── 批量下载 ──
  function openBatch() {
    const picks = [...checked].sort((a, b) => a - b).map((i) => items[i]).filter(Boolean);
    if (!picks.length) { toast('先勾选要下载的条目'); return; }
    openSheet(`<div class="sheet-head"><b>批量下载</b><small>共 ${picks.length} 个 · 按各平台默认最高画质下载</small></div>
      <div class="sheet-body"><div class="form" style="gap:8px">
        ${picks.map((it) => `<div class="opt" style="cursor:default"><span class="l" style="font-size:12.5px;font-weight:500">${esc(it.title)}<span class="badge ${siteClass(it.site)}">${esc(it.site)}</span></span></div>`).join('')}
      </div></div>
      <div class="sheet-foot"><span class="tip">图片会整组保存，同名自动加序号</span>
        <div><button class="btn ghost" data-close type="button">取消</button>
        <button class="btn primary" id="okBatch" type="button">加入队列</button></div></div>`);
    $('okBatch').addEventListener('click', async () => {
      try {
        await api('/api/downloadBatch', { items: picks.map((it) => ({ item: it })) });
        closeSheet();
        toast(`已加入 ${picks.length} 个下载任务`);
        pollTasks();
      } catch (e) { toast(e.message); }
    });
  }

  // ── 弹窗基础 ──
  function openSheet(html) {
    el.sheet.innerHTML = html;
    el.sheet.style.width = '';
    el.modal.classList.remove('hidden');
    el.sheet.querySelectorAll('[data-close]').forEach((b) =>
      b.addEventListener('click', closeSheet));
  }
  function closeSheet() {
    el.modal.classList.add('hidden');
    el.sheet.innerHTML = '';
    if (updateSheetOpen) {
      updateSheetOpen = false;
      updateSheetMode = '';
    }
    maybeShowPendingUpdate();
  }
  el.modal.addEventListener('click', (e) => {
    if (e.target === el.modal && updateSheetMode !== 'slow') closeSheet();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && updateSheetMode !== 'slow') closeSheet();
  });

  // ── 最终用户许可协议 ──
  let eulaRequired = false;
  function showEula(required) {
    if (required && eulaRequired && !el.eula.classList.contains('hidden')) return;
    eulaRequired = !!required;
    el.eula.classList.remove('hidden');
    el.eulaAgreeCheck.checked = !eulaRequired;
    el.eulaAgree.disabled = eulaRequired;
    el.eulaAgree.textContent = eulaRequired ? '同意并继续' : '关闭';
    el.eulaDecline.classList.toggle('hidden', !eulaRequired);
    const check = el.eulaAgreeCheck.closest('.eula-check');
    if (check) check.classList.toggle('hidden', !eulaRequired);
  }
  function hideEula() {
    el.eula.classList.add('hidden');
  }
  function acceptEula() {
    if (!eulaRequired) { hideEula(); return; }
    api('/api/eula', { accepted: true }).then(() => {
      status.eulaAccepted = true;
      hideEula();
      if (!status.guideSeen) openGuide();
    }).catch((e) => toast('保存协议状态失败：' + (e.message || '请重试')));
  }
  function declineEula() {
    const wv = window.chrome && window.chrome.webview;
    if (wv) {
      try { wv.postMessage('quitApp'); } catch (_) {}
    } else {
      try { window.close(); } catch (_) {}
    }
    el.eulaText.innerHTML = '<p>你已选择不同意本协议。请关闭本窗口，不再使用本软件。</p>';
  }
  if (el.btnShowEula) {
    el.btnShowEula.addEventListener('click', () => showEula(false));
  }
  el.eulaAgreeCheck.addEventListener('change', () => {
    el.eulaAgree.disabled = eulaRequired && !el.eulaAgreeCheck.checked;
  });
  el.eulaAgree.addEventListener('click', acceptEula);
  el.eulaDecline.addEventListener('click', declineEula);

  // ── 新手指引 ──
  let guideOpen = false;
  let guideStep = 0;
  let guideChecked = false;
  let guideLastFocus = null;
  let guideStartPage = 'videos';

  function guideArt(kind) {
    if (kind === 'search') {
      return `<svg viewBox="0 0 220 200" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="18" y="36" width="184" height="44" rx="13" fill="var(--card)" stroke="var(--accent-border)" stroke-width="2"/>
        <circle cx="42" cy="58" r="7" stroke="var(--accent)" stroke-width="3"/>
        <path d="M47 63l7 7" stroke="var(--accent)" stroke-width="3" stroke-linecap="round"/>
        <rect x="64" y="53" width="78" height="9" rx="4.5" fill="var(--line-strong)"/>
        <rect x="150" y="50" width="38" height="16" rx="8" fill="var(--accent)"/>
        <rect x="158" y="56" width="22" height="4" rx="2" fill="#fff"/>
        <g font-family="sans-serif" font-size="12" font-weight="600" text-anchor="middle">
          <rect x="22" y="106" width="48" height="28" rx="14" fill="var(--chip)"/>
          <text x="46" y="124" fill="var(--sub)">B站</text>
          <rect x="82" y="106" width="48" height="28" rx="14" fill="var(--chip)"/>
          <text x="106" y="124" fill="var(--sub)">抖音</text>
          <rect x="142" y="106" width="56" height="28" rx="14" fill="var(--chip)"/>
          <text x="170" y="124" fill="var(--sub)">小红书</text>
          <rect x="34" y="146" width="148" height="28" rx="14" fill="var(--accent-soft)"/>
          <text x="108" y="164" fill="var(--accent)">粘贴链接 · 一行一个</text>
        </g>
      </svg>`;
    }
    if (kind === 'download') {
      return `<svg viewBox="0 0 220 200" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="24" y="22" width="172" height="150" rx="18" fill="var(--card)" stroke="var(--line-strong)"/>
        <circle cx="47" cy="52" r="9" fill="var(--accent)"/>
        <path d="M43 52l3 3 6-7" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="66" y="45" width="82" height="8" rx="4" fill="var(--line-strong)"/>
        <rect x="66" y="59" width="50" height="6" rx="3" fill="var(--line)"/>
        <rect x="158" y="45" width="24" height="14" rx="7" fill="var(--accent-soft)" stroke="var(--accent-border)"/>
        <rect x="24" y="82" width="172" height="1" fill="var(--line-soft)"/>
        <circle cx="47" cy="112" r="9" fill="var(--accent-soft)"/>
        <path d="M43 112l3 3 6-7" stroke="var(--accent)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="66" y="104" width="100" height="8" rx="4" fill="var(--line-strong)"/>
        <rect x="66" y="118" width="62" height="6" rx="3" fill="var(--line)"/>
        <rect x="33" y="144" width="154" height="8" rx="4" fill="var(--bar)"/>
        <rect x="33" y="144" width="108" height="8" rx="4" fill="var(--accent)"/>
        <path d="M174 137v24m0 0l-7-7m7 7l7-7" stroke="var(--accent)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`;
    }
    if (kind === 'login') {
      return `<svg viewBox="0 0 220 200" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="48" y="24" width="124" height="152" rx="20" fill="var(--card)" stroke="var(--line-strong)"/>
        <circle cx="110" cy="74" r="30" fill="var(--accent-soft)" stroke="var(--accent)" stroke-width="2"/>
        <rect x="95" y="70" width="30" height="24" rx="6" fill="var(--accent)"/>
        <path d="M101 70v-7a9 9 0 0118 0v7" stroke="var(--accent)" stroke-width="3"/>
        <circle cx="110" cy="80" r="3.5" fill="#fff"/>
        <path d="M110 83v6" stroke="#fff" stroke-width="3" stroke-linecap="round"/>
        <rect x="78" y="122" width="64" height="8" rx="4" fill="var(--line-strong)"/>
        <rect x="90" y="138" width="40" height="6" rx="3" fill="var(--line)"/>
        <circle cx="40" cy="66" r="6" fill="var(--accent-soft)" stroke="var(--accent)"/>
        <circle cx="180" cy="142" r="6" fill="var(--accent-soft)" stroke="var(--accent)"/>
      </svg>`;
    }
    if (kind === 'tools') {
      return `<svg viewBox="0 0 220 200" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="26" y="26" width="82" height="70" rx="17" fill="var(--card)" stroke="var(--line-strong)"/>
        <circle cx="48" cy="50" r="8" stroke="var(--accent)" stroke-width="3"/>
        <circle cx="48" cy="74" r="8" stroke="var(--accent)" stroke-width="3"/>
        <path d="M54 56l20 14M54 68L74 54" stroke="var(--accent)" stroke-width="3" stroke-linecap="round"/>
        <path d="M72 62h18" stroke="var(--line-strong)" stroke-width="4" stroke-linecap="round"/>
        <rect x="122" y="34" width="72" height="62" rx="17" fill="var(--accent-soft)" stroke="var(--accent-border)"/>
        <path d="M146 50v28m0 0l-9-9m9 9l9-9" stroke="var(--accent)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M170 66V38m0 0l-7 7m7-7l7 7" stroke="var(--accent)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="38" y="122" width="144" height="52" rx="16" fill="var(--card)" stroke="var(--line-strong)"/>
        <g font-family="sans-serif" font-size="13" font-weight="700" text-anchor="middle" fill="var(--sub)">
          <rect x="52" y="138" width="40" height="20" rx="7" fill="var(--chip)"/>
          <text x="72" y="152">MP4</text>
          <rect x="100" y="138" width="40" height="20" rx="7" fill="var(--chip)"/>
          <text x="120" y="152">MP3</text>
          <rect x="148" y="138" width="22" height="20" rx="7" fill="var(--accent-soft)"/>
          <text x="159" y="152" fill="var(--accent)">⇄</text>
        </g>
      </svg>`;
    }
    return `<svg viewBox="0 0 220 200" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="24" y="24" width="172" height="126" rx="20" fill="var(--card)" stroke="var(--line-strong)"/>
      <rect x="38" y="38" width="144" height="82" rx="13" fill="var(--accent-soft)"/>
      <circle cx="110" cy="79" r="25" fill="var(--accent)"/>
      <path d="M103 66l21 13-21 13V66z" fill="#fff"/>
      <rect x="38" y="128" width="74" height="7" rx="3.5" fill="var(--line-strong)"/>
      <rect x="120" y="128" width="38" height="7" rx="3.5" fill="var(--line)"/>
      <path d="M110 156v24m0 0l-10-10m10 10l10-10" stroke="var(--accent)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="42" cy="172" r="7" fill="var(--accent-soft)" stroke="var(--accent)"/>
      <circle cx="178" cy="172" r="7" fill="var(--accent-soft)" stroke="var(--accent)"/>
    </svg>`;
  }

  function guideSteps() {
    const limitedSearch = status && status.platformSearch === false;
    const searchTip = limitedSearch
      ? 'Win7 兼容版：可搜索 B站 / 小红书；抖音搜索不可用，抖音、快手等请粘贴链接下载。'
      : 'B站、快手等多数平台可直接粘贴链接；抖音搜索需要先登录，小红书搜索可直接用。';
    const downloadTip = '在「我的」里可以设置下载目录；下载完成后，任务页还能直接去剪辑或转换。';
    return [
      {
        title: '欢迎使用视频聚合下载器',
        desc: '把视频链接粘贴进来，就能<strong>解析、预览并下载</strong>。支持 B站、抖音、快手、小红书、微博、腾讯视频、优酷、爱奇艺、央视网等平台，还能搜索、批量下载、剪辑和转换。',
        tip: '大概一分钟，带你快速了解最常用的功能。',
        art: guideArt('welcome'),
      },
      {
        title: '粘贴链接，或直接搜索',
        desc: '把分享链接粘贴到顶部输入框，点「搜索」。<strong>一行一个链接</strong>可以批量解析。也可以输入关键词，按平台搜索视频。',
        tip: searchTip,
        art: guideArt('search'),
        target: '.searchbar', tab: 'videos',
      },
      {
        title: '先预览，再选清晰度下载',
        desc: '点搜索结果可以预览，不用先下载。点视频行或「预览」旁的下载入口选择清晰度；勾选多个结果后，点「批量下载」。下载进度和记录都在底部「任务」。',
        tip: downloadTip,
        art: guideArt('download'),
        target: '.results', tab: 'videos',
      },
      {
        title: '登录一下，解锁更多内容',
        desc: 'B站登录后可解锁 1080P / 4K；抖音搜索需要登录；小红书部分内容也需要登录。到「我的」→「平台登录」里登录并获取，或手动粘贴 Cookie。',
        tip: 'Cookie 只保存在本机，不要发给别人；失效后重新登录即可。',
        art: guideArt('login'),
        target: '#me-platform > summary', tab: 'me', open: '#me-platform',
      },
      {
        title: '还有这些工具，按需使用',
        desc: '「剪辑」可以裁剪、拼接、加字幕和水印；「压缩」可以减小文件体积；「格式转换器」可以在视频、音频、图片格式之间转换。设置都在「我的」里，随时可以重新打开这份指引。',
        tip: '准备好后，点「开始使用」。',
        art: guideArt('tools'),
        target: '.tabbar',
      },
    ];
  }

  function renderGuide() {
    const steps = guideSteps();
    const s = steps[guideStep];
    if (!s) return;
    el.guideKicker.textContent = `第 ${guideStep + 1} 步 / 共 ${steps.length} 步`;
    el.guideArt.innerHTML = s.art;
    el.guideTitle.textContent = s.title;
    el.guideDesc.innerHTML = s.desc;
    el.guideTip.textContent = s.tip;
    el.guideDots.innerHTML = steps.map((_, i) =>
      `<button type="button" class="guide-dot${i === guideStep ? ' on' : ''}" data-gstep="${i}" aria-label="第 ${i + 1} 步"${i === guideStep ? ' aria-current="step"' : ''}></button>`).join('');
    el.guidePrev.disabled = guideStep === 0;
    el.guideNext.textContent = guideStep === steps.length - 1 ? '开始使用' : '下一步';
    prepareGuideTarget(s);
    requestAnimationFrame(positionGuide);
    setTimeout(positionGuide, 90);
  }

  function prepareGuideTarget(s) {
    if (!s) return;
    if (s.tab) showPage(s.tab);
    if (s.open) {
      const box = document.querySelector(s.open);
      if (box) box.open = true;
    }
    const target = s.target ? document.querySelector(s.target) : null;
    if (target) {
      try { target.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (_) {}
    }
  }

  function positionGuide() {
    if (!guideOpen) return;
    const s = guideSteps()[guideStep];
    const target = s && s.target ? document.querySelector(s.target) : null;
    if (!target) {
      el.guide.classList.remove('tour');
      el.guideSpot.classList.add('hidden');
      el.guideCard.style.left = '';
      el.guideCard.style.top = '';
      return;
    }
    const r = target.getBoundingClientRect();
    const pad = 8;
    el.guide.classList.add('tour');
    el.guideSpot.classList.remove('hidden');
    el.guideSpot.style.left = Math.max(4, r.left - pad) + 'px';
    el.guideSpot.style.top = Math.max(4, r.top - pad) + 'px';
    el.guideSpot.style.width = Math.min(window.innerWidth - 8, r.width + pad * 2) + 'px';
    el.guideSpot.style.height = Math.min(window.innerHeight - 8, r.height + pad * 2) + 'px';
    const card = el.guideCard;
    const cw = card.offsetWidth || 420;
    const ch = card.offsetHeight || 300;
    let left = Math.min(Math.max(12, r.left + r.width / 2 - cw / 2), window.innerWidth - cw - 12);
    let top = r.bottom + 18;
    if (top + ch > window.innerHeight - 12) top = r.top - ch - 18;
    if (top < 12) top = 12;
    card.style.left = left + 'px';
    card.style.top = top + 'px';
  }

  function markGuideSeen() {
    if (status && status.guideSeen) return;
    if (status) status.guideSeen = true;
    api('/api/guide', { seen: true }).catch(() => {});
  }

  function openGuide() {
    if (guideOpen) return;
    guideOpen = true;
    guideChecked = true;
    guideStep = 0;
    guideStartPage = Object.keys(el.pages).find((k) => el.pages[k].classList.contains('on')) || 'videos';
    guideLastFocus = document.activeElement;
    renderGuide();
    el.guide.classList.remove('hidden');
    setTimeout(() => {
      try { el.guideCard.focus({ preventScroll: true }); } catch (_) {}
    }, 30);
  }

  function closeGuide() {
    if (!guideOpen) return;
    guideOpen = false;
    el.guide.classList.add('hidden');
    el.guide.classList.remove('tour');
    el.guideSpot.classList.add('hidden');
    el.guideCard.style.left = '';
    el.guideCard.style.top = '';
    if (guideStartPage && el.pages[guideStartPage] && !el.pages[guideStartPage].classList.contains('on')) {
      showPage(guideStartPage);
    }
    markGuideSeen();
    try { if (guideLastFocus && guideLastFocus.focus) guideLastFocus.focus(); } catch (_) {}
    maybeShowPendingUpdate();
  }

  function stepGuide(delta) {
    const steps = guideSteps();
    const next = guideStep + delta;
    if (next < 0) return;
    if (next >= steps.length) { closeGuide(); return; }
    guideStep = next;
    renderGuide();
  }

  el.guideDots.addEventListener('click', (e) => {
    const dot = e.target.closest('[data-gstep]');
    if (!dot) return;
    guideStep = parseInt(dot.getAttribute('data-gstep'), 10) || 0;
    renderGuide();
  });
  el.guidePrev.addEventListener('click', () => stepGuide(-1));
  el.guideNext.addEventListener('click', () => stepGuide(1));
  el.guideSkip.addEventListener('click', closeGuide);
  el.btnShowGuide.addEventListener('click', openGuide);
  el.guide.addEventListener('click', (e) => {
    if (e.target === el.guide) closeGuide();
  });
  el.guide.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); closeGuide(); return; }
    if (e.key === 'ArrowLeft') { e.preventDefault(); stepGuide(-1); return; }
    if (e.key === 'ArrowRight') { e.preventDefault(); stepGuide(1); return; }
    if (e.key !== 'Tab') return;
    const btns = Array.from(el.guide.querySelectorAll('button:not([disabled])'));
    if (!btns.length) return;
    const first = btns[0];
    const last = btns[btns.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || !el.guide.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !el.guide.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  });

  // ── 设置 ──
  async function loadSettings() {
    try {
      const s = await api('/api/settings');
      el.sDir.value = s.saveDir || '';
      el.sConc.value = s.concurrency || 3;
      el.sBili.value = s.biliCookie || '';
      el.sDy.value = s.douyinCookie || '';
      el.sXhs.value = s.xhsCookie || '';
      el.sProxy.value = s.proxy || '';
      el.sAutoOpen.checked = !!s.autoOpenFolder;
      currentTheme = ['light', 'dark', 'auto'].includes(s.theme) ? s.theme : 'auto';
      currentAccent = ACCENTS.includes(s.accent) ? s.accent : 'blue';
      currentNavStyle = normalizeNavStyle(s.navStyle);
      currentFontSize = FONT_SIZES.includes(s.fontSize) ? s.fontSize : 'normal';
      currentGlassMode = GLASS_MODES.includes(s.glassMode)
        ? s.glassMode
        : (s.liquidGlass === false ? 'off' : 'liquid');
      savedBgImage = s.bgImage || '';
      bgStamp = Date.now();
      bgRemoved = false;
      discardPendingBg();
      if (el.sGlassMode) el.sGlassMode.value = currentGlassMode;
      applyAppearance(currentTheme, currentAccent);
      applyNavStyle(currentNavStyle);
      applyBackground();
      settingsLoaded = true;
      setSaveState('已同步', 'saved');
    } catch (e) {
      settingsLoaded = true;
      setSaveState('读取失败', 'error');
      toast(e.message);
    }
  }

  async function saveSettings() {
    clearTimeout(settingsSaveTimer);
    settingsSaveTimer = 0;
    if (!settingsLoaded) return;
    if (settingsSaving) { settingsSaveAgain = true; return; }
    settingsSaving = true;
    const payload = readSettingsForm();
    if (el.sConc) el.sConc.value = payload.concurrency;
    try {
      await api('/api/settings', payload);
      setSaveState('已自动保存', 'saved');
      await loadStatus();
    } catch (e) {
      setSaveState('保存失败', 'error');
      toast('自动保存失败：' + (e.message || '请检查输入'));
    } finally {
      settingsSaving = false;
      if (settingsSaveAgain) {
        settingsSaveAgain = false;
        scheduleSettingsSave(40);
      }
    }
  }

  async function applyPlatformCookie(platform, cookie) {
    const value = String(cookie || '').trim();
    if (!value) { toast('没有读到 Cookie，请确认已经登录'); return; }
    if (platform === 'bili') el.sBili.value = value;
    else if (platform === 'douyin') el.sDy.value = value;
    else if (platform === 'xhs') el.sXhs.value = value;
    else return;
    try {
      await api('/api/settings/cookie', { platform: platform, cookie: value });
      setSaveState('已自动保存', 'saved');
      const name = platform === 'bili' ? '哔哩哔哩' : platform === 'douyin' ? '抖音' : '小红书';
      toast(name + ' Cookie 已保存');
    } catch (e) { toast(e.message); }
  }

  // ── 检查更新 ──
  let updateInfo = null;
  let updatePollTimer = 0;
  let updatePollBusy = false;
  let updatePollEpoch = 0;
  let updateSheetOpen = false;
  let updateSheetMode = '';
  let updatePending = null;
  let updateDismissed = false;
  let updateRestarting = false;
  let updateStarting = false;
  let updateErrorText = '';

  const updateInline = (s) => esc(String(s == null ? '' : s))
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (m, t, u) =>
      `<a href="${u}" target="_blank" rel="noopener noreferrer">${t}</a>`);

  function updateNotesHtml(text) {
    const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    let html = '';
    let inList = false;
    let inCode = false;
    const closeList = () => { if (inList) { html += '</div>'; inList = false; } };
    for (const raw of lines) {
      if (/^\s*```/.test(raw)) {
        closeList();
        inCode = !inCode;
        continue;
      }
      if (inCode) {
        html += `<div class="p"><code>${esc(raw)}</code></div>`;
        continue;
      }
      const line = raw.replace(/\s+$/, '');
      if (!line.trim()) { closeList(); continue; }
      const h = line.match(/^(#{1,6})\s+(.+)$/);
      if (h) {
        closeList();
        html += `<div class="h">${updateInline(h[2])}</div>`;
        continue;
      }
      const li = line.match(/^\s*(?:[-*+]|\d+\.)\s+(.+)$/);
      if (li) {
        if (!inList) { html += '<div class="list">'; inList = true; }
        html += `<div class="li">${updateInline(li[1])}</div>`;
        continue;
      }
      if (/^\s*[-*_]{3,}\s*$/.test(line)) { closeList(); continue; }
      closeList();
      html += `<div class="p">${updateInline(line.replace(/^>\s?/, ''))}</div>`;
    }
    closeList();
    return html || '<div class="p">该版本没有附带更新说明。</div>';
  }

  function updateDateText(v) {
    if (!v) return '';
    const d = new Date(v);
    if (isNaN(d.getTime())) return '';
    const p = (x) => String(x).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  const updateArchLabel = (info) =>
    String(info.archLabel || (info.arch === 'x86' ? 'Win7 32 位' : 'Windows 64 位'));
  const updatePkgLabel = (info) => info.updateMode === 'portable' ? '便携版' : '安装版';
  const updateReleaseUrl = (info) => /^https?:\/\//i.test(info.releaseUrl || info.url || '')
    ? (info.releaseUrl || info.url)
    : 'https://github.com/mctangrc/tangchenvideo/releases';
  const updateSheetHead = (info, title) =>
    `<div class="sheet-head"><b>${esc(title)} v${esc(info.latest)}</b>
      <small>当前 v${esc(info.current)} → 最新 v${esc(info.latest)}${info.assetSize ? ' · ' + esc(fmtSize(info.assetSize)) : ''}</small></div>`;

  function updateProgressUI(u) {
    const fill = $('updFill');
    if (!fill) return;
    const total = Number(u.total) || 0;
    const received = Number(u.received) || 0;
    const hasTotal = total > 0;
    const pct = hasTotal ? Math.max(0, Math.min(100, Math.round(received / total * 100))) : 0;
    fill.style.width = hasTotal ? pct + '%' : '';
    const bar = $('updBar');
    if (bar) bar.classList.toggle('indeterminate', !hasTotal);
    const pctEl = $('updPct');
    if (pctEl) pctEl.textContent = hasTotal ? pct + '%' : '下载中';
    const sizeEl = $('updSize');
    if (sizeEl) sizeEl.textContent = (received > 0 ? fmtSize(received) : '') +
      (hasTotal ? ' / ' + fmtSize(total) : '');
    const speedEl = $('updSpeed');
    if (speedEl) {
      const via = u.via ? ' · ' + u.via : '';
      speedEl.textContent = (u.speed
        ? '速度 ' + fmtSpeed(u.speed)
        : (hasTotal && received > 0 ? '正在下载…' : '正在连接…')) + via;
    }
  }

  function updateUpdateRow() {
    if (!el.updateRow) return;
    const info = updateInfo;
    let show = false;
    let text = '';
    if (info && info.hasUpdate) {
      const u = info.update || {};
      if (u.state === 'downloading') {
        show = true;
        const pct = u.total > 0 ? Math.min(100, Math.round((u.received || 0) / u.total * 100)) : -1;
        text = `正在下载 v${info.latest}` + (pct >= 0 ? ` · ${pct}%` : '');
      } else if (u.state === 'slow') {
        show = true;
        text = `v${info.latest} 更新速度过慢，等待选择`;
      } else if (info.downloaded || u.state === 'done') {
        show = true;
        text = `v${info.latest} 已下载，待重启`;
      } else if (u.state === 'error') {
        show = true;
        text = `v${info.latest} 下载失败`;
      } else {
        show = true;
        text = `发现新版本 v${info.latest}`;
      }
    }
    el.updateRow.classList.toggle('hidden', !show);
    if (show) {
      el.updateText.textContent = text;
      el.btnUpdateRow.textContent = '查看';
    }
  }

  function bindUpdateSheet(mode) {
    if (mode === 'prompt') {
      const skip = $('updSkip');
      const start = $('updStart');
      const manual = $('updManual');
      if (skip) skip.addEventListener('click', ignoreCurrentUpdate);
      if (start) start.addEventListener('click', startCurrentUpdate);
      if (manual) manual.addEventListener('click', () => renderUpdateSheet('manual'));
    } else if (mode === 'downloading') {
      const cancel = $('updCancel');
      const bg = $('updBg');
      if (cancel) cancel.addEventListener('click', cancelCurrentUpdate);
      if (bg) bg.addEventListener('click', backgroundUpdate);
    } else if (mode === 'slow') {
      const manual = $('updSlowManual');
      const auto = $('updSlowAuto');
      if (manual) manual.addEventListener('click', chooseManualUpdate);
      if (auto) auto.addEventListener('click', continueSlowUpdate);
    } else if (mode === 'manual') {
      const copy = $('updCopyPw');
      if (copy) copy.addEventListener('click', copyManualPassword);
    } else if (mode === 'done') {
      const later = $('updLater');
      const restart = $('updRestart');
      if (later) later.addEventListener('click', laterUpdate);
      if (restart) restart.addEventListener('click', restartCurrentUpdate);
    } else if (mode === 'error') {
      const retry = $('updRetry');
      if (retry) retry.addEventListener('click', startCurrentUpdate);
    }
  }

  function renderUpdateSheet(mode) {
    const info = updateInfo;
    if (!info) return;
    updateSheetOpen = true;
    updateSheetMode = mode;
    const u = info.update || {};
    const canAuto = !!info.canAutoUpdate;
    const releaseUrl = updateReleaseUrl(info);
    const notes = updateNotesHtml(info.notes);
    const pkg = updatePkgLabel(info);
    const arch = updateArchLabel(info);
    const pub = updateDateText(info.publishedAt);
    let html = '';
    if (mode === 'slow') {
      html = `${updateSheetHead(info, '更新速度过慢')}
        <div class="sheet-body">
          <p class="upd-lead">检测的速度过慢，是否手动更新？</p>
          <p class="upd-hint">选择「是」将显示蓝奏云密码和跳转按钮，由你手动下载；选择「否」继续自动更新。</p>
          <div class="upd-notes">${notes}</div>
        </div>
        <div class="sheet-foot"><span class="tip">当前 v${esc(info.current)} → 最新 v${esc(info.latest)}</span>
          <div class="upd-actions"><button class="btn ghost" id="updSlowManual" type="button">是</button>
          <button class="btn primary" id="updSlowAuto" type="button">否</button></div></div>`;
    } else if (mode === 'manual') {
      const manualUrl = /^https?:\/\//i.test(info.manualUrl || '') ? info.manualUrl : 'https://wwawp.lanzouu.com/b01jtmhd7a';
      const manualPw = String(info.manualPassword || 'i5k0');
      html = `${updateSheetHead(info, '手动更新')}
        <div class="sheet-body">
          <p class="upd-lead">请复制密码：</p>
          <div class="upd-pw-row">
            <code class="upd-pw-code" id="updPw">${esc(manualPw)}</code>
            <button class="btn ghost sm" id="updCopyPw" type="button">复制密码</button>
          </div>
          <p class="upd-hint" id="updPwHint">复制密码后点「跳转」打开蓝奏云，粘贴密码即可下载。</p>
          <div class="upd-notes">${notes}</div>
        </div>
        <div class="sheet-foot"><span class="tip">当前 v${esc(info.current)} → 最新 v${esc(info.latest)}</span>
          <div class="upd-actions"><button class="btn ghost" data-close type="button">关闭</button>
          <a class="btn primary" href="${esc(manualUrl)}" target="_blank" rel="noopener noreferrer">跳转</a></div></div>`;
    } else if (mode === 'downloading') {
      html = `${updateSheetHead(info, '正在更新')}
        <div class="sheet-body">
          <p class="upd-lead">正在下载 ${esc(arch)} 的${esc(pkg)}…</p>
          <div class="upd-progress">
            <div class="upd-progress-row"><span id="updPct">0%</span><span id="updSize"></span></div>
            <div class="cbar" id="updBar"><div class="cfill" id="updFill"></div></div>
            <div class="cstate upd-hint" id="updSpeed">正在连接…</div>
          </div>
          <p class="upd-hint">会自动检测下载速度，GitHub 过慢时切换加速线路；全部线路过慢时会询问是否手动更新。可以点「后台下载」边用边下，下载完成后会提示是否立即重启。</p>
        </div>
        <div class="sheet-foot"><span class="tip">请保持网络畅通</span>
          <div class="upd-actions"><button class="btn ghost" id="updCancel" type="button">取消</button>
          <button class="btn primary" id="updBg" type="button">后台下载</button></div></div>`;
    } else if (mode === 'done') {
      html = `${updateSheetHead(info, '更新已下载')}
        <div class="sheet-body">
          <p class="upd-lead">v${esc(info.latest)} ${esc(pkg)}已下载完成，是否立即重启并安装？</p>
          <p class="upd-hint">重启会关闭当前窗口；正在进行的下载任务会被中断。</p>
          <div class="upd-notes">${notes}</div>
        </div>
        <div class="sheet-foot"><span class="tip">当前 v${esc(info.current)} → 最新 v${esc(info.latest)}</span>
          <div class="upd-actions"><button class="btn ghost" id="updLater" type="button">稍后</button>
          <button class="btn primary" id="updRestart" type="button">重启</button></div></div>`;
    } else if (mode === 'error') {
      const err = updateErrorText || u.error || '下载更新失败，请重试';
      html = `${updateSheetHead(info, '更新失败')}
        <div class="sheet-body">
          <p class="upd-lead">未能完成 ${esc(arch)} ${esc(pkg)} 的更新。</p>
          <p class="upd-hint">${esc(err)}</p>
          <p class="upd-hint">${canAuto ? '可以重新下载更新包。' : '请打开下载页手动下载最新版本。'}</p>
        </div>
        <div class="sheet-foot"><span class="tip">${canAuto ? '网络恢复后可重试' : '打开下载页可查看全部文件'}</span>
          <div class="upd-actions"><button class="btn ghost" data-close type="button">关闭</button>
          ${canAuto ? '<button class="btn primary" id="updRetry" type="button">重试</button>'
            : `<a class="btn primary" href="${esc(releaseUrl)}" target="_blank" rel="noopener noreferrer">打开下载页</a>`}</div></div>`;
    } else {
      html = `${updateSheetHead(info, '发现新版本')}
        <div class="sheet-body">
          <p class="upd-lead">${info.releaseName ? esc(info.releaseName) : '新版本已发布'}${pub ? ' · ' + esc(pub) : ''}</p>
          <div class="upd-notes-title">更新内容</div>
          <div class="upd-notes">${notes}</div>
          <p class="upd-hint">${canAuto
            ? `将自动下载 ${esc(arch)} 的${esc(pkg)}，下载完成后可选择立即重启安装。`
            : '这个版本没有可直接更新的安装包，请打开下载页手动下载。'}</p>
          <p class="upd-hint"><a href="${esc(releaseUrl)}" target="_blank" rel="noopener noreferrer">打开发布页查看全部文件</a></p>
        </div>
        <div class="sheet-foot"><span class="tip">更新不会删除你的下载和设置</span>
          <div class="upd-actions"><button class="btn ghost" id="updSkip" type="button">忽略</button>
          <button class="btn ghost" id="updManual" type="button">手动下载</button>
          ${canAuto ? '<button class="btn primary" id="updStart" type="button">更新</button>'
            : `<a class="btn primary" href="${esc(releaseUrl)}" target="_blank" rel="noopener noreferrer">打开下载页</a>`}</div></div>`;
    }
    openSheet(html);
    bindUpdateSheet(mode);
    if (mode === 'downloading') updateProgressUI(u);
  }

  function maybeShowPendingUpdate() {
    if (!updatePending) return;
    if (!el.modal.classList.contains('hidden')) return;
    if (el.guide && !el.guide.classList.contains('hidden')) return;
    const p = updatePending;
    updatePending = null;
    showUpdate(p.info, p.opts);
  }

  function showUpdate(info, opts) {
    if (!info || !info.hasUpdate) return;
    opts = opts || {};
    if (!opts.manual && updateDismissed) return;
    const prevUpdate = (updateInfo && updateInfo.update) || {};
    updateInfo = Object.assign({}, updateInfo || {}, info, { hasUpdate: true });
    updateInfo.update = Object.assign({}, prevUpdate, info.update || {});
    const u = updateInfo.update || {};
    let mode = 'prompt';
    if (updateInfo.downloaded || u.state === 'done') mode = 'done';
    else if (u.state === 'downloading') mode = 'downloading';
    else if (u.state === 'slow') mode = 'slow';
    else if (u.state === 'error') mode = 'error';
    const guideVisible = el.guide && !el.guide.classList.contains('hidden');
    if (!el.modal.classList.contains('hidden') || guideVisible) {
      if (updateSheetOpen) renderUpdateSheet(mode);
      else updatePending = { info: updateInfo, opts: opts };
      updateUpdateRow();
      return;
    }
    updatePending = null;
    renderUpdateSheet(mode);
    if (mode === 'downloading') ensureUpdatePolling();
    updateUpdateRow();
  }

  function stopUpdatePolling() {
    if (updatePollTimer) { clearInterval(updatePollTimer); updatePollTimer = 0; }
    updatePollEpoch++;
    updatePollBusy = false;
  }

  async function pollUpdateStatus() {
    if (updatePollBusy) return;
    updatePollBusy = true;
    const epoch = updatePollEpoch;
    try {
      const s = await api('/api/update/status');
      if (epoch !== updatePollEpoch) return;
      applyUpdateStatus(s);
    } catch (_) {
      /* 忽略单次轮询失败 */
    } finally {
      if (epoch === updatePollEpoch) updatePollBusy = false;
    }
  }

  function ensureUpdatePolling() {
    if (updatePollTimer) return;
    updatePollTimer = setInterval(pollUpdateStatus, 700);
    pollUpdateStatus();
  }

  function applyUpdateStatus(s) {
    if (!updateInfo) return;
    updateInfo.update = Object.assign({}, updateInfo.update || {}, s);
    const state = s.state || 'idle';
    if (state === 'downloading') {
      updateInfo.downloaded = false;
      ensureUpdatePolling();
      updateProgressUI(s);
      updateUpdateRow();
      return;
    }
    stopUpdatePolling();
    if (state === 'slow') {
      updateInfo.downloaded = false;
      if (updateSheetOpen) {
        if (updateSheetMode !== 'manual') renderUpdateSheet('slow');
      } else {
        showUpdate(updateInfo, { manual: true });
      }
      updateUpdateRow();
      return;
    }
    if (state === 'done') {
      updateInfo.downloaded = true;
      if (updateSheetOpen && (updateSheetMode === 'downloading' || updateSheetMode === 'slow')) renderUpdateSheet('done');
      else if (!updateSheetOpen && !updateDismissed) {
        showUpdate(Object.assign({}, updateInfo, { downloaded: true, update: s }), { auto: true });
      }
      updateUpdateRow();
      return;
    }
    if (state === 'error') {
      updateInfo.downloaded = false;
      updateErrorText = s.error || '下载更新失败，请重试';
      if (updateSheetOpen && (updateSheetMode === 'downloading' || updateSheetMode === 'slow')) renderUpdateSheet('error');
      else if (!updateSheetOpen && !updateDismissed) showUpdate(updateInfo, { auto: true });
      updateUpdateRow();
      return;
    }
    if (state === 'canceled') {
      updateInfo.downloaded = false;
      if (updateSheetOpen && (updateSheetMode === 'downloading' || updateSheetMode === 'slow')) {
        closeSheet();
        toast('已取消更新下载');
      }
      updateUpdateRow();
      return;
    }
    updateUpdateRow();
  }

  function ignoreCurrentUpdate() {
    const info = updateInfo;
    if (!info) return;
    // 只忽略本次提醒；下次启动或手动检查更新时仍会显示版本和更新内容
    updateDismissed = true;
    updateUpdateRow();
    closeSheet();
    toast('已忽略 v' + info.latest + '，下次检查更新仍会提醒');
  }

  async function chooseManualUpdate() {
    const info = updateInfo;
    if (!info) return;
    const btn = $('updSlowManual');
    const auto = $('updSlowAuto');
    if (btn) btn.disabled = true;
    if (auto) auto.disabled = true;
    try {
      const r = await api('/api/update/cancel', {});
      stopUpdatePolling();
      updateInfo.update = Object.assign({}, updateInfo.update || {}, r);
      if (r.state === 'done') {
        updateInfo.downloaded = true;
        if (updateSheetOpen) renderUpdateSheet('done');
        updateUpdateRow();
        return;
      }
      if (r.state === 'error') {
        updateErrorText = r.error || '下载更新失败，请重试';
        if (updateSheetOpen) renderUpdateSheet('error');
        updateUpdateRow();
        return;
      }
      updateInfo.downloaded = false;
      if (updateSheetOpen) renderUpdateSheet('manual');
      updateUpdateRow();
    } catch (e) {
      if (btn) btn.disabled = false;
      if (auto) auto.disabled = false;
      toast(e.message || '切换手动更新失败，请重试');
    }
  }

  async function continueSlowUpdate() {
    const info = updateInfo;
    if (!info) return;
    const manual = $('updSlowManual');
    const auto = $('updSlowAuto');
    if (manual) manual.disabled = true;
    if (auto) auto.disabled = true;
    try {
      const r = await api('/api/update/continue', {});
      updateInfo.update = Object.assign({}, updateInfo.update || {}, r);
      if (r.state === 'downloading') {
        if (updateSheetOpen) renderUpdateSheet('downloading');
        ensureUpdatePolling();
        updateUpdateRow();
      } else {
        applyUpdateStatus(r);
      }
    } catch (e) {
      if (manual) manual.disabled = false;
      if (auto) auto.disabled = false;
      toast(e.message || '继续更新失败，请重试');
    }
  }

  let updateCopyTimer = 0;
  function copyManualPassword() {
    const info = updateInfo || {};
    const pw = String(info.manualPassword || 'i5k0');
    const btn = $('updCopyPw');
    const hint = $('updPwHint');
    const done = (ok) => {
      if (btn) {
        btn.textContent = ok ? '已复制' : '复制失败';
        btn.disabled = false;
      }
      if (hint) {
        hint.textContent = ok
          ? '已复制密码，点「跳转」打开蓝奏云并粘贴密码。'
          : '复制失败，请手动选中密码 ' + pw + ' 复制。';
      }
      clearTimeout(updateCopyTimer);
      updateCopyTimer = setTimeout(() => {
        if (btn) { btn.textContent = '复制密码'; btn.disabled = false; }
        if (hint) hint.textContent = '复制密码后点「跳转」打开蓝奏云，粘贴密码即可下载。';
      }, 2500);
    };
    const fallback = () => {
      try {
        const ta = document.createElement('textarea');
        ta.value = pw;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        done(!!ok);
      } catch (_) {
        done(false);
      }
    };
    if (btn) btn.disabled = true;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(pw).then(() => done(true)).catch(fallback);
    } else {
      fallback();
    }
  }

  async function startCurrentUpdate() {
    if (!updateInfo || updateStarting || updateRestarting) return;
    const info = updateInfo;
    updateStarting = true;
    updateDismissed = false;
    updateErrorText = '';
    updateInfo.downloaded = false;
    updateInfo.update = Object.assign({}, info.update || {}, {
      state: 'downloading', received: 0, total: info.assetSize || 0, percent: 0, speed: 0, error: '',
    });
    if (updateSheetOpen) renderUpdateSheet('downloading');
    try {
      const r = await api('/api/update/start', { version: info.latest });
      updateInfo = Object.assign({}, updateInfo, r, { hasUpdate: true });
      updateInfo.update = r;
      updateInfo.downloaded = r.state === 'done';
      if (r.state === 'downloading') {
        if (updateSheetOpen) renderUpdateSheet('downloading');
        ensureUpdatePolling();
      } else if (r.state === 'slow') {
        if (updateSheetOpen) renderUpdateSheet('slow');
      } else if (r.state === 'done') {
        if (updateSheetOpen) renderUpdateSheet('done');
      } else if (r.state === 'error') {
        updateErrorText = r.error || '下载更新失败，请重试';
        if (updateSheetOpen) renderUpdateSheet('error');
      }
      updateUpdateRow();
    } catch (e) {
      updateErrorText = e.message || '下载更新失败，请重试';
      updateInfo.update = Object.assign({}, updateInfo.update || {}, { state: 'error', error: updateErrorText });
      if (updateSheetOpen) renderUpdateSheet('error');
      toast(updateErrorText);
      updateUpdateRow();
    } finally {
      updateStarting = false;
    }
  }

  async function cancelCurrentUpdate() {
    const cancel = $('updCancel');
    const bg = $('updBg');
    if (cancel) cancel.disabled = true;
    if (bg) bg.disabled = true;
    try {
      // 如果下载请求刚发出，等它进入 downloading 状态后再取消，避免取消过早被丢掉
      const startedAt = Date.now();
      while (updateStarting && Date.now() - startedAt < 5000) {
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
      const r = await api('/api/update/cancel', {});
      if (updateInfo) {
        updateInfo.update = Object.assign({}, updateInfo.update || {}, r);
        updateInfo.downloaded = r.state === 'done';
      }
      if (r.state === 'done') {
        stopUpdatePolling();
        updateUpdateRow();
        if (updateSheetOpen) renderUpdateSheet('done');
        return;
      }
      if (r.state === 'error') {
        stopUpdatePolling();
        updateErrorText = r.error || '下载更新失败，请重试';
        updateUpdateRow();
        if (updateSheetOpen) renderUpdateSheet('error');
        return;
      }
      stopUpdatePolling();
      updateUpdateRow();
      closeSheet();
      toast('已取消更新下载');
    } catch (e) {
      if (cancel) cancel.disabled = false;
      if (bg) bg.disabled = false;
      toast(e.message);
    }
  }

  function backgroundUpdate() {
    closeSheet();
    toast('已转入后台下载');
    ensureUpdatePolling();
  }

  function laterUpdate() {
    updateDismissed = true;
    closeSheet();
    toast('已下载，下次启动或手动检查更新时可重启安装');
  }

  async function restartCurrentUpdate() {
    if (!updateInfo || updateRestarting) return;
    const info = updateInfo;
    const active = tasksCache.filter(isActive).length;
    if (active) {
      const sure = window.confirm(`还有 ${active} 个下载任务正在进行。\n重启后会中断这些任务，确定继续吗？`);
      if (!sure) return;
    }
    updateRestarting = true;
    const restartBtn = $('updRestart');
    const laterBtn = $('updLater');
    if (restartBtn) restartBtn.disabled = true;
    if (laterBtn) laterBtn.disabled = true;
    try {
      const r = await api('/api/update/restart', { version: info.latest });
      if (r.dryRun) {
        updateRestarting = false;
        if (restartBtn) restartBtn.disabled = false;
        if (laterBtn) laterBtn.disabled = false;
        updateDismissed = true;
        closeSheet();
        toast('更新程序已就绪（测试模式，未重启）');
        return;
      }
      updateSheetOpen = false;
      updateSheetMode = '';
      updatePending = null;
      openSheet(`<div class="sheet-head"><b>正在重启并安装更新</b><small>v${esc(info.latest)}</small></div>
        <div class="sheet-body"><p class="upd-lead">程序即将退出，更新完成后会自动重新打开。请稍候…</p>
        <p class="upd-hint">如果没有自动打开，请手动启动 VideoHub。</p></div>`);
      const wv = window.chrome && window.chrome.webview;
      if (wv && wv.postMessage) {
        wv.postMessage('quitForUpdate');
      } else {
        setTimeout(() => { try { window.close(); } catch (_) {} }, 300);
      }
    } catch (e) {
      updateRestarting = false;
      if (restartBtn) restartBtn.disabled = false;
      if (laterBtn) laterBtn.disabled = false;
      toast(e.message || '重启安装失败，请重试');
    }
  }

  async function checkUpdate(silent) {
    try {
      const r = await api('/api/check-update');
      if (r.hasUpdate) {
        showUpdate(r, { manual: !silent });
        updateUpdateRow();
        return;
      }
      if (!silent) toast('当前已是最新版本');
    } catch (e) {
      if (!silent) toast('检查更新失败，请检查网络');
    }
  }

  // ── 格式转换器 ──
  async function openConvertHistorySheet(recordId) {
    try {
      const r = await api('/api/convert/sources');
      let items = Array.isArray(r.items) ? r.items : [];
      if (recordId) items = items.filter((it) => it.recordId === recordId);
      if (!items.length) { toast(recordId ? '这条下载记录里没有可转换的文件' : '还没有可转换的下载文件'); return; }
      const rows = items.map((it, i) => {
        const name = it.name || '';
        const title = it.title && it.title !== name ? it.title + ' · ' + name : name;
        const meta = [it.site, fmtSize(it.size), fmtTime(it.time)].filter(Boolean).join(' · ');
        return `<div class="edit-record">
          <b title="${esc(it.path)}">${esc(title)}</b>
          <small>${esc(meta)}</small>
          <button class="btn ghost sm" type="button" data-cfile="${i}">选择</button>
        </div>`;
      }).join('');
      openSheet(`<div class="sheet-head"><b>从下载记录选择</b><small>${recordId ? '只显示这条记录里的图片' : '只显示已下载完成、文件还在的记录'}</small></div>
        <div class="sheet-body">${rows}<p class="conv-warn">电脑上的文件仍然可以用「选择文件」导入；Win7 / 浏览器窗口版用路径输入框。</p></div>
        <div class="sheet-foot"><span class="tip">选一个文件继续选转换格式</span>
        <div><button class="btn primary" data-close type="button">关闭</button></div></div>`);
      el.sheet.querySelectorAll('[data-cfile]').forEach((b) => {
        b.addEventListener('click', () => {
          const it = items[Number(b.dataset.cfile)];
          if (!it) return;
          closeSheet();
          onConvertFile(it.path);
        });
      });
    } catch (e) { toast(e.message); }
  }

  const BATCH_TARGETS = [
    { group: '极限压缩', items: [
      ['compress_max', '极限压缩（视频 / 音频 / 图片都适用）'],
    ] },
    { group: '压缩视频', items: [
      ['mp4_720', 'MP4 720p（压缩，推荐）'],
      ['mp4_1080', 'MP4 1080p（压缩）'],
    ] },
    { group: '视频', items: [
      ['mp4', 'MP4（保持原分辨率）'], ['mkv', 'MKV'], ['mov', 'MOV'], ['webm', 'WebM'],
      ['avi', 'AVI'], ['flv', 'FLV'], ['gif', 'GIF（视频动图）'],
    ] },
    { group: '音频', items: [
      ['mp3', 'MP3'], ['m4a', 'M4A (AAC)'], ['wav', 'WAV'], ['flac', 'FLAC'],
      ['ogg', 'OGG'], ['opus', 'OPUS'], ['aac', 'AAC'],
    ] },
    { group: '图片', items: [
      ['jpg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP'], ['bmp', 'BMP'], ['tiff', 'TIFF'],
    ] },
  ];
  function batchTargetOptions(selected) {
    return BATCH_TARGETS.map((g) => `<optgroup label="${esc(g.group)}">` +
      g.items.map(([id, label]) => `<option value="${id}"${id === selected ? ' selected' : ''}>${esc(label)}</option>`).join('') +
      '</optgroup>').join('');
  }
  function batchTargetLabel(id) {
    for (const g of BATCH_TARGETS) for (const [fid, label] of g.items) if (fid === id) return label;
    return id || '';
  }
  function batchDirName(p) {
    const str = String(p || '');
    const i = Math.max(str.lastIndexOf('\\'), str.lastIndexOf('/'));
    return i > 0 ? str.slice(0, i) : '';
  }
  function batchPathName(p) {
    const s = String(p || '').replace(/[\\/]+$/, '');
    const i = Math.max(s.lastIndexOf('\\'), s.lastIndexOf('/'));
    return s.slice(i + 1) || s;
  }
  function batchLocalPaths(text) {
    return cleanPathList(String(text || '').split(/\r?\n/));
  }
  function appendBatchLocalPaths(raw) {
    const box = $('batchLocal');
    if (!box) return;
    const existing = batchLocalPaths(box.value);
    const incoming = cleanPathList(String(raw || '').split(/\r?\n/));
    const merged = existing.concat(incoming.filter((p) => existing.indexOf(p) < 0));
    box.value = merged.join('\n');
    try { box.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
  }
  async function openBatchSheet() {
    if (batchBusy) { toast('批量任务正在处理，请稍等'); return; }
    let items = [];
    try {
      const r = await api('/api/convert/sources');
      items = Array.isArray(r.items) ? r.items : [];
    } catch (e) { toast(e.message); }
    const histRows = items.map((it, i) => {
      const name = it.name || '';
      const title = it.title && it.title !== name ? it.title + ' · ' + name : name;
      const meta = [it.site, fmtSize(it.size), fmtTime(it.time)].filter(Boolean).join(' · ');
      return `<label class="batch-row">
        <input type="checkbox" class="batch-chk" data-bi="${i}">
        <span class="batch-info"><b title="${esc(it.path)}">${esc(title)}</b><small>${esc(meta)}</small></span>
      </label>`;
    }).join('');
    const hasWv2 = !!(window.chrome && window.chrome.webview);
    openSheet(`<div class="sheet-head"><b>批量压缩 / 批量转换</b><small>勾选下载记录里的文件，或在下面填电脑上的路径</small></div>
      <div class="sheet-body">
        <div class="batch-target">
          <label>压缩方式 / 目标格式
            <select id="batchTarget">${batchTargetOptions('mp4_720')}</select>
          </label>
          <small id="batchTargetTip">压缩预设只处理视频；不支持目标的文件会自动跳过。</small>
        </div>
        <div class="batch-hist-head"><b>下载记录文件</b><span>
          ${items.length ? '<button class="btn ghost sm" id="btnBatchAll" type="button">全选</button><button class="btn ghost sm" id="btnBatchNone" type="button">清空</button>' : ''}
        </span></div>
        ${items.length ? `<div class="batch-list">${histRows}</div>` : '<p class="conv-warn">下载记录里没有可转换的文件。</p>'}
        <div class="batch-local">
          <label>本地文件完整路径（每行一个，可选）
            <textarea id="batchLocal" rows="3" placeholder="C:\\Videos\\a.mp4"></textarea>
          </label>
          ${hasWv2 ? '<button class="btn ghost sm" id="btnBatchPick" type="button">从电脑选多个</button>' : ''}
        </div>
        <p class="conv-warn">支持视频 / 音频 / 图片；一次最多处理 50 个。输出都另存为新文件，原文件不会被覆盖。</p>
      </div>
      <div class="sheet-foot"><span class="tip" id="batchCount">已选 0 个文件</span>
        <div><button class="btn primary" id="btnBatchStart" type="button" disabled>开始批量处理</button></div></div>`);
    const sheet = el.sheet;
    const update = () => {
      const paths = new Set();
      sheet.querySelectorAll('.batch-chk:checked').forEach((chk) => {
        const it = items[Number(chk.dataset.bi)];
        if (it && it.path) paths.add(it.path);
      });
      batchLocalPaths(sheet.querySelector('#batchLocal') ? sheet.querySelector('#batchLocal').value : '').forEach((p) => paths.add(p));
      const count = paths.size;
      const cnt = sheet.querySelector('#batchCount');
      if (cnt) cnt.textContent = '已选 ' + count + ' 个文件' + (count > 50 ? '（最多处理前 50 个）' : '');
      const start = sheet.querySelector('#btnBatchStart');
      if (start) start.disabled = count === 0;
    };
    sheet.querySelectorAll('.batch-chk').forEach((chk) => chk.addEventListener('change', update));
    const local = sheet.querySelector('#batchLocal');
    if (local) local.addEventListener('input', update);
    const all = sheet.querySelector('#btnBatchAll');
    if (all) all.addEventListener('click', () => {
      sheet.querySelectorAll('.batch-chk').forEach((chk) => { chk.checked = true; });
      update();
    });
    const none = sheet.querySelector('#btnBatchNone');
    if (none) none.addEventListener('click', () => {
      sheet.querySelectorAll('.batch-chk').forEach((chk) => { chk.checked = false; });
      update();
    });
    const pick = sheet.querySelector('#btnBatchPick');
    if (pick) pick.addEventListener('click', () => {
      try { window.chrome.webview.postMessage('pickMediaFiles'); } catch (_) { toast('选择文件失败'); }
    });
    const targetSel = sheet.querySelector('#batchTarget');
    if (targetSel) targetSel.addEventListener('change', () => {
      const tip = sheet.querySelector('#batchTargetTip');
      if (tip) tip.textContent = targetSel.value.indexOf('mp4_') === 0
        ? '压缩预设只处理视频；图片 / 音频会跳过。'
        : '不支持所选目标的文件会自动跳过。';
    });
    const start = sheet.querySelector('#btnBatchStart');
    if (start) start.addEventListener('click', () => {
      const picked = [];
      const seen = new Set();
      sheet.querySelectorAll('.batch-chk:checked').forEach((chk) => {
        const it = items[Number(chk.dataset.bi)];
        if (!it || !it.path || seen.has(it.path)) return;
        seen.add(it.path);
        picked.push({ path: it.path, name: it.name || batchPathName(it.path) });
      });
      batchLocalPaths(sheet.querySelector('#batchLocal') ? sheet.querySelector('#batchLocal').value : '').forEach((p) => {
        if (!p || seen.has(p)) return;
        seen.add(p);
        picked.push({ path: p, name: batchPathName(p) });
      });
      if (!picked.length) { toast('先选择至少一个文件'); return; }
      let files = picked;
      if (files.length > 50) {
        files = files.slice(0, 50);
        toast('一次最多处理 50 个，已只取前 50 个');
      }
      const target = targetSel ? targetSel.value : 'mp4_720';
      closeSheet();
      startBatchConvert(files, target);
    });
    update();
  }
  async function startBatchConvert(files, target) {
    if (batchBusy) { toast('批量任务正在处理，请稍等'); return; }
    batchBusy = true;
    const total = files.length;
    const label = batchTargetLabel(target);
    openSheet(`<div class="sheet-head"><b>${target === 'compress_max' ? '正在极限压缩' : '正在批量处理'}</b><small>${esc(label)} · 共 ${total} 个</small></div>
      <div class="sheet-body"><div class="convert-progress">
        <div class="cbar" id="batchBar"><div class="cfill" id="batchFill"></div></div>
        <div class="cstate" id="batchHead">准备中…</div>
        <p class="conv-warn" id="batchNow"></p>
        <div class="batch-log" id="batchLog"></div>
      </div></div>
      <div class="sheet-foot"><span class="tip">按顺序处理，可以等它跑完</span></div>`);
    const results = [];
    const setOverall = (idx, pct) => {
      const bar = $('batchBar');
      const fill = $('batchFill');
      const head = $('batchHead');
      const now = $('batchNow');
      if (bar && fill) {
        bar.classList.remove('indeterminate');
        fill.style.width = Math.max(0, Math.min(100, Math.round((idx + pct / 100) / total * 100))) + '%';
      }
      if (head) head.textContent = '第 ' + (idx + 1) + ' / ' + total + ' 个 · ' + files[idx].name;
      if (now) now.textContent = '当前进度：' + Math.round(pct) + '%';
    };
    const logLine = (text, ok) => {
      const box = $('batchLog');
      if (!box) return;
      const div = document.createElement('div');
      div.className = ok ? 'ok' : 'bad';
      div.textContent = text;
      box.appendChild(div);
      box.scrollTop = box.scrollHeight;
    };
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    try {
      for (let i = 0; i < total; i++) {
        const f = files[i];
        setOverall(i, 0);
        try {
          const r = await api('/api/convert', { path: f.path, format: target, mode: 'save' });
          const jobId = r.id;
          let ok = false;
          for (;;) {
            const s = await api('/api/convert/status?id=' + encodeURIComponent(jobId));
            if (s.state === 'running') {
              const pct = s.percent >= 0 ? s.percent : 0;
              setOverall(i, pct);
              await wait(700);
              continue;
            }
            if (s.state === 'done') { ok = true; break; }
            throw new Error(s.error || '转换失败');
          }
          if (ok) {
            results.push({ ok: true, name: f.name, path: r.out || '', out: r.out || '' });
            logLine('✓ ' + f.name, true);
          }
        } catch (e) {
          results.push({ ok: false, name: f.name, error: e.message || '转换失败' });
          logLine('✗ ' + f.name + '：' + (e.message || '转换失败'), false);
        }
        setOverall(i, 100);
      }
    } finally {
      batchBusy = false;
    }
    const okCount = results.filter((r) => r.ok).length;
    const failCount = results.length - okCount;
    const outDirs = [];
    for (const r of results) {
      if (!r.ok || !r.out) continue;
      const dir = batchDirName(r.out);
      if (dir && outDirs.indexOf(dir) < 0) outDirs.push(dir);
    }
    const locationText = outDirs.length === 1
      ? '保存位置：' + outDirs[0]
      : (outDirs.length > 1 ? '成功文件已分别保存在各自原文件旁边。' : '');
    const rows = results.map((r) => `<div class="${r.ok ? 'ok' : 'bad'}">${r.ok ? '✓' : '✗'} ${esc(r.name)}${r.ok ? '' : '：' + esc(r.error || '转换失败')}</div>`).join('');
    openSheet(`<div class="sheet-head"><b>${target === 'compress_max' ? '极限压缩完成' : '批量处理完成'}</b><small>成功 ${okCount} 个 · 跳过 / 失败 ${failCount} 个</small></div>
      <div class="sheet-body"><div class="batch-log">${rows}</div>
      <p class="conv-warn">目标：${esc(label)}。文件都另存为新文件（写在原文件所在文件夹），原文件没有改动。${locationText ? ' ' + esc(locationText) : ''}</p></div>
      <div class="sheet-foot"><span class="tip">${failCount ? '失败通常是文件不支持所选格式或文件已不在' : '全部完成'}</span>
        <div>${outDirs.length === 1 ? '<button class="btn primary" id="btnBatchOpenDir" type="button">打开保存位置</button>' : ''}<button class="btn ghost" data-close type="button">关闭</button></div></div>`);
    const openDir = $('btnBatchOpenDir');
    if (openDir) openDir.addEventListener('click', async () => {
      try { await api('/api/open', { path: outDirs[0] || '' }); } catch (e) { toast(e.message); }
    });
  }

  function compressMetaForItem(it) {
    return [it.site, it.size ? fmtSize(it.size) : ''].filter(Boolean).join(' · ');
  }
  function addCompressPaths(rawPaths) {
    const list = cleanPathList(rawPaths);
    if (!list.length) return 0;
    const known = new Set(compressFiles.map((f) => String(f.path).toLowerCase()));
    let added = 0;
    let full = false;
    for (const p of list) {
      if (!p) continue;
      if (compressFiles.length >= 50) { full = true; break; }
      const key = String(p).toLowerCase();
      if (known.has(key)) continue;
      known.add(key);
      compressFiles.push({ path: p, name: batchPathName(p), meta: '电脑文件' });
      added++;
    }
    if (full) toast('一次最多压缩 50 个文件');
    if (added) renderCompressFiles();
    else if (!full) toast('这些文件已经在列表里了');
    return added;
  }
  function addCompressEntries(items) {
    const known = new Set(compressFiles.map((f) => String(f.path).toLowerCase()));
    let added = 0;
    let full = false;
    for (const it of (items || [])) {
      if (!it || !it.path) continue;
      if (compressFiles.length >= 50) { full = true; break; }
      const key = String(it.path).toLowerCase();
      if (known.has(key)) continue;
      known.add(key);
      compressFiles.push({
        path: it.path,
        name: it.name || batchPathName(it.path),
        meta: compressMetaForItem(it) || '下载记录',
      });
      added++;
    }
    if (full) toast('一次最多压缩 50 个文件');
    if (added) renderCompressFiles();
    else if (!full) toast('这些文件已经在列表里了');
    return added;
  }
  function renderCompressFiles() {
    if (!el.compressFiles) return;
    if (el.compressCount) el.compressCount.textContent = compressFiles.length + ' 个';
    if (el.btnCompressStart) el.btnCompressStart.disabled = !compressFiles.length;
    if (!compressFiles.length) {
      el.compressFiles.innerHTML = '<div class="edit-records-empty">还没有文件。点上面的按钮导入，或从下载记录里选。</div>';
      return;
    }
    el.compressFiles.innerHTML = compressFiles.map((f, i) => `<div class="edit-record">
      <b title="${esc(f.path)}">${esc(f.name || batchPathName(f.path))}</b>
      <small>${esc(f.meta || '')}</small>
      <button class="btn ghost sm" type="button" data-cremove="${i}">移除</button>
    </div>`).join('');
  }
  async function openCompressHistorySheet() {
    if (compressFiles.length >= 50) { toast('列表已经满 50 个文件了'); return; }
    try {
      const r = await api('/api/convert/sources');
      const all = Array.isArray(r.items) ? r.items : [];
      const known = new Set(compressFiles.map((f) => String(f.path).toLowerCase()));
      const items = all.filter((it) => it && it.path && !known.has(String(it.path).toLowerCase()));
      if (!items.length) { toast('下载记录里没有新的可压缩文件'); return; }
      const rows = items.map((it, i) => {
        const name = it.name || '';
        const title = it.title && it.title !== name ? it.title + ' · ' + name : name;
        const meta = compressMetaForItem(it);
        return `<label class="batch-row">
          <input type="checkbox" class="batch-chk" data-ci="${i}">
          <span class="batch-info"><b title="${esc(it.path)}">${esc(title)}</b><small>${esc(meta)}</small></span>
        </label>`;
      }).join('');
      openSheet(`<div class="sheet-head"><b>从下载记录选择</b><small>勾选要极限压缩的文件，最多 50 个</small></div>
        <div class="sheet-body">
          <div class="batch-hist-head"><b>文件</b><span><button class="btn ghost sm" id="btnCompressHistAll" type="button">全选</button></span></div>
          <div class="batch-list">${rows}</div>
          <p class="conv-warn">只显示已下载完成、文件还在的记录；图片图集会展开成单张图片。</p>
        </div>
        <div class="sheet-foot"><span class="tip" id="compressHistCount">已选 0 个</span>
          <div><button class="btn primary" id="btnCompressHistAdd" type="button" disabled>添加选中</button>
          <button class="btn ghost" data-close type="button">关闭</button></div></div>`);
      const sheet = el.sheet;
      const update = () => {
        const count = sheet.querySelectorAll('.batch-chk:checked').length;
        const cnt = sheet.querySelector('#compressHistCount');
        if (cnt) cnt.textContent = '已选 ' + count + ' 个';
        const add = sheet.querySelector('#btnCompressHistAdd');
        if (add) add.disabled = count === 0;
      };
      sheet.querySelectorAll('.batch-chk').forEach((chk) => chk.addEventListener('change', update));
      const allBtn = sheet.querySelector('#btnCompressHistAll');
      if (allBtn) allBtn.addEventListener('click', () => {
        sheet.querySelectorAll('.batch-chk').forEach((chk) => { chk.checked = true; });
        update();
      });
      const addBtn = sheet.querySelector('#btnCompressHistAdd');
      if (addBtn) addBtn.addEventListener('click', () => {
        const picked = [];
        sheet.querySelectorAll('.batch-chk:checked').forEach((chk) => {
          const it = items[Number(chk.dataset.ci)];
          if (it) picked.push(it);
        });
        closeSheet();
        addCompressEntries(picked);
      });
    } catch (e) { toast(e.message); }
  }
  function startCompressAll() {
    if (!compressFiles.length) { toast('先添加要压缩的文件'); return; }
    if (batchBusy) { toast('压缩任务正在处理，请稍等'); return; }
    let files = compressFiles.map((f) => ({ path: f.path, name: f.name }));
    if (files.length > 50) files = files.slice(0, 50);
    startBatchConvert(files, 'compress_max');
  }
  function initCompress() {
    renderCompressFiles();
    if (el.compressFiles) {
      el.compressFiles.addEventListener('click', (e) => {
        const b = e.target.closest ? e.target.closest('[data-cremove]') : null;
        if (!b) return;
        const i = Number(b.dataset.cremove);
        if (i >= 0 && i < compressFiles.length) {
          compressFiles.splice(i, 1);
          renderCompressFiles();
        }
      });
    }
    if (el.btnCompressHistory) el.btnCompressHistory.addEventListener('click', openCompressHistorySheet);
    if (el.btnCompressStart) el.btnCompressStart.addEventListener('click', startCompressAll);
    if (el.btnCompressClear) el.btnCompressClear.addEventListener('click', () => {
      compressFiles = [];
      renderCompressFiles();
    });
    if (el.btnCompressPath) {
      el.btnCompressPath.addEventListener('click', () => {
        const list = cleanPathList([el.compressPathInput.value]);
        if (!list.length) { toast('请输入文件的完整路径'); return; }
        addCompressPaths(list);
        el.compressPathInput.value = '';
      });
    }
    if (el.compressPathInput) {
      el.compressPathInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); if (el.btnCompressPath) el.btnCompressPath.click(); }
      });
    }
    if (wv2) {
      if (el.btnPickCompress) el.btnPickCompress.addEventListener('click', () => {
        try { wv2.postMessage('pickCompressFiles'); } catch (e) { toast('选择文件失败'); }
      });
    } else {
      if (el.btnPickCompress) el.btnPickCompress.style.display = 'none';
      if (el.compressPathRow) el.compressPathRow.classList.remove('hidden');
    }
  }

  async function onConvertFile(filePath) {
    if (!filePath) return;
    toast('正在识别文件…');
    try {
      const info = await api('/api/convert/info', { path: filePath });
      openConvertSheet(info);
    } catch (e) {
      toast(e.message);
    }
  }

  function openConvertSheet(info) {
    const cat = { video: '视频', audio: '音频', image: '图片' }[info.category] || '';
    const groups = info.groups || [];
    openSheet(`<div class="sheet-head"><b>选择转换格式</b><small>${esc(info.name)} · ${esc(cat)} · ${esc(fmtSize(info.size))}</small></div>
      <div class="sheet-body">
        ${groups.map((g) => `<div class="conv-group"><div class="conv-group-name">${esc(g.group)}</div><div class="conv-grid">${g.items.map((f) => `<button type="button" class="fmt" data-fmt="${esc(f.id)}"><b>${esc(f.label)}</b><small>${esc(f.desc || '')}</small></button>`).join('')}</div></div>`).join('')}
        <div class="conv-mode">
          <label class="conv-radio"><input type="radio" name="convMode" value="save" checked> 另存为新文件</label>
          <label class="conv-radio"><input type="radio" name="convMode" value="overwrite"> 覆盖原文件</label>
        </div>
        <p class="conv-warn" id="convWarn">转换会生成一个新文件（名字加「(转换)」），原文件保留。</p>
      </div>
      <div class="sheet-foot"><span class="tip" id="convSheetTip">先选一个目标格式</span>
        <div><button class="btn ghost" data-close type="button">取消</button>
        <button class="btn primary" id="convOk" disabled type="button">确定</button></div></div>`);

    let pick = '';
    const tip = $('convSheetTip');
    const ok = $('convOk');
    const warn = $('convWarn');
    el.sheet.querySelectorAll('.fmt').forEach((b) => {
      b.addEventListener('click', () => {
        pick = b.dataset.fmt;
        el.sheet.querySelectorAll('.fmt').forEach((x) => x.classList.toggle('on', x === b));
        ok.disabled = false;
        const label = b.querySelector('b') ? b.querySelector('b').textContent : pick;
        tip.textContent = '已选：' + label;
      });
    });
    el.sheet.querySelectorAll('input[name="convMode"]').forEach((r) => {
      r.addEventListener('change', () => {
        const checked = el.sheet.querySelector('input[name="convMode"]:checked');
        const overwrite = checked && checked.value === 'overwrite';
        warn.textContent = overwrite
          ? '覆盖原文件：转换成功后原文件会被删除（同目录已有同名目标文件时会提示改用另存）。'
          : '转换会生成一个新文件（名字加「(转换)」），原文件保留。';
      });
    });
    ok.addEventListener('click', () => {
      if (!pick) return;
      const checked = el.sheet.querySelector('input[name="convMode"]:checked');
      const mode = checked ? checked.value : 'save';
      startConvert(info, pick, mode);
    });
  }

  async function startConvert(info, format, mode) {
    let label = format;
    for (const g of info.groups || []) {
      for (const f of g.items) if (f.id === format) label = f.label;
    }
    openSheet(`<div class="sheet-head"><b>正在转换</b><small>${esc(info.name)} → ${esc(label)}</small></div>
      <div class="sheet-body">
        <div class="convert-progress">
          <div class="cbar" id="cBar"><div class="cfill" id="cFill"></div></div>
          <div class="cstate" id="cState">准备中…</div>
          <p class="conv-warn" style="margin-top:12px">${mode === 'overwrite' ? '转换成功后会替换原文件。' : '转换成功后另存为新文件。'}</p>
        </div>
      </div>`);
    let jobId = '';
    try {
      const r = await api('/api/convert', { path: info.path, format, mode });
      jobId = r.id;
    } catch (e) {
      showConvertError(e.message);
      return;
    }
    const cbar = $('cBar');
    const fill = $('cFill');
    const state = $('cState');
    const poll = async () => {
      try {
        const s = await api('/api/convert/status?id=' + encodeURIComponent(jobId));
        if (s.state === 'running') {
          if (cbar && fill) {
            if (s.percent >= 0) {
              cbar.classList.remove('indeterminate');
              fill.style.width = s.percent + '%';
              if (state) state.textContent = `正在转换… ${s.percent}%`;
            } else {
              cbar.classList.add('indeterminate');
              if (state) state.textContent = '正在转换…';
            }
          }
          setTimeout(poll, 700);
          return;
        }
        if (s.state === 'done') {
          showConvertDone(s, info);
          return;
        }
        showConvertError(s.error || '转换失败');
      } catch (e) {
        showConvertError(e.message);
      }
    };
    poll();
  }

  function showConvertError(msg) {
    loadConvertHistory();
    openSheet(`<div class="sheet-head"><b>转换失败</b></div>
      <div class="sheet-body"><p class="conv-warn">${esc(msg || '转换失败')}</p></div>
      <div class="sheet-foot"><span class="tip">转换成功前原文件不会被改动</span>
        <div><button class="btn primary" data-close type="button">关闭</button></div></div>`);
  }

  function renderConvertHistory(list) {
    if (!el.convertRecordList) return;
    if (!list || !list.length) {
      el.convertRecordList.innerHTML = '<div class="convert-record-empty">转换完成后会记录在这里，重启软件也不会消失。</div>';
      return;
    }
    el.convertRecordList.innerHTML = list.slice(0, 30).map((r) => {
      const state = r.state === 'done' ? '已完成' : '失败';
      const mode = r.mode === 'overwrite' ? '覆盖原文件' : '另存';
      const meta = [r.format, r.time ? fmtTime(r.time) : '', mode].filter(Boolean).join(' · ');
      const detail = r.state === 'done' ? (r.out || '') : (r.error || '转换失败');
      return `<div class="convert-record ${r.state}">
        <div class="cr-main"><span class="cr-name">${esc(r.name || '转换任务')}${r.state === 'done' && r.format ? ' → ' + esc(r.format) : ''}</span>
        <span class="cr-meta" title="${esc(detail)}">${esc(meta)}${detail ? ' · ' + esc(detail) : ''}</span></div>
        <span class="cr-state">${state}</span>
        ${r.state === 'done' && r.out ? `<button class="btn ghost sm cr-btn" type="button" data-cr-open="${esc(r.out)}">打开</button>` : ''}
        <button class="btn ghost sm cr-btn" type="button" data-cr-remove="${esc(r.id)}">移除</button>
      </div>`;
    }).join('');
  }

  function restoreConvertLast() {
    const last = convertHistoryCache.find((r) => r.state === 'done' && r.out);
    if (!last) return;
    convertLastOut = last.out;
    if (el.convertLast) {
      el.convertLast.classList.remove('hidden');
      el.convertLastText.textContent = last.out;
    }
  }

  async function loadConvertHistory() {
    try {
      const r = await api('/api/convert/history');
      convertHistoryCache = r.items || [];
      renderConvertHistory(convertHistoryCache);
      restoreConvertLast();
    } catch (_) {}
  }

  function showConvertDone(s, info) {
    convertLastOut = s.out;
    if (el.convertLast) {
      el.convertLast.classList.remove('hidden');
      el.convertLastText.textContent = s.out;
    }
    loadConvertHistory();
    const overwrite = s.mode === 'overwrite';
    openSheet(`<div class="sheet-head"><b>转换完成</b><small>${esc(info.name)} → ${esc(s.format || '')}</small></div>
      <div class="sheet-body">
        <p class="convert-done-path">${esc(s.out)}</p>
        ${s.warning ? `<p class="conv-warn">${esc(s.warning)}</p>` : ''}
        <p class="conv-warn">${overwrite ? '原文件已被替换为上面这个文件。' : '已另存为新文件，原文件保留。'}</p>
      </div>
      <div class="sheet-foot"><span class="tip">转换成功</span>
        <div><button class="btn ghost" id="convOpen" type="button">打开所在文件夹</button>
        <button class="btn primary" data-close type="button">完成</button></div></div>`);
    const openBtn = $('convOpen');
    if (openBtn) {
      openBtn.addEventListener('click', async () => {
        try { await api('/api/open', { path: s.out }); } catch (e) { toast(e.message); }
      });
    }
  }

  // ── 极简视频剪辑器 ──
  const EDIT_POS_LABEL = {
    tl: '左上', tc: '上方居中', tr: '右上',
    ml: '左侧居中', mc: '正中', mr: '右侧居中',
    bl: '左下', bc: '下方居中', br: '右下',
  };
  const EDIT_POS_ALL = ['tl', 'tc', 'tr', 'ml', 'mc', 'mr', 'bl', 'bc', 'br'];
  const EDIT_POS_CORNERS = ['tl', 'tr', 'bl', 'br'];

  const cleanPath = (s) => String(s == null ? '' : s).trim().replace(/^["']+|["']+$/g, '');
  const cleanPathList = (list) => (list || []).map(cleanPath).filter(Boolean);

  function editSizeOptions(sel) {
    return [['sm', '小'], ['md', '中'], ['lg', '大']]
      .map((x) => `<option value="${x[0]}"${x[0] === sel ? ' selected' : ''}>${x[1]}</option>`).join('');
  }
  function editPosOptions(sel, corners) {
    const list = corners ? EDIT_POS_CORNERS : EDIT_POS_ALL;
    return list.map((p) => `<option value="${p}"${p === sel ? ' selected' : ''}>${EDIT_POS_LABEL[p]}</option>`).join('');
  }

  function editCalcTarget() {
    const aspect = ed.aspect.value;
    let ratio;
    if (aspect === 'custom') {
      const a = Math.max(1, Math.min(100, Number(ed.customW.value) || 16));
      const b = Math.max(1, Math.min(100, Number(ed.customH.value) || 9));
      ratio = a / b;
    } else {
      ratio = ({ '16:9': 16 / 9, '9:16': 9 / 16, '4:3': 4 / 3, '1:1': 1 })[aspect] || 16 / 9;
    }
    const short = ed.resolution.value === '720' ? 720 : 1080;
    let W, H;
    if (ratio >= 1) { H = short; W = Math.round(short * ratio); }
    else { W = short; H = Math.round(short / ratio); }
    return { W: W % 2 ? W + 1 : W, H: H % 2 ? H + 1 : H };
  }
  function updateEditMeta() {
    const custom = ed.aspect.value === 'custom';
    ed.customWrap.classList.toggle('hidden', !custom);
    const t = editCalcTarget();
    const ratioLabel = custom ? (ed.customW.value + ':' + ed.customH.value) : ed.aspect.value;
    ed.outInfo.textContent = '输出：' + t.W + ' × ' + t.H + '（' + ratioLabel + ' · ' + ed.resolution.value + 'p）';
    ed.volLabel.textContent = ed.volume.value + '%';
    ed.wmOpacityLabel.textContent = ed.wmOpacity.value + '%';
  }
  function editSetControlsEnabled(on) {
    [ed.btnPlaySeg, ed.btnSetStart, ed.btnSetEnd, ed.btnSplit, ed.btnDelete].forEach((b) => { if (b) b.disabled = !on; });
    if (ed.start) ed.start.disabled = !on;
    if (ed.end) ed.end.disabled = !on;
  }
  function editClipInfo(c) {
    return '原片 ' + Number(c.duration || 0).toFixed(1) + ' 秒 · 本段 ' + (Number(c.end) - Number(c.start)).toFixed(1) + ' 秒';
  }
  function renderEditClips() {
    if (!edClips.length) {
      ed.clips.innerHTML = '';
      ed.clipEmpty.classList.remove('hidden');
      return;
    }
    ed.clipEmpty.classList.add('hidden');
    ed.clips.innerHTML = edClips.map((c, i) => `<div class="edit-clip${i === edSel ? ' on' : ''}" data-ci="${i}">
      <span class="idx">${i + 1}</span>
      <div class="cinfo"><b>${esc(c.name || '视频')}</b><small>${esc(editClipInfo(c))}</small></div>
      <div class="cacts">
        <button type="button" data-act="up" title="上移"${i === 0 ? ' disabled' : ''}>↑</button>
        <button type="button" data-act="down" title="下移"${i === edClips.length - 1 ? ' disabled' : ''}>↓</button>
        <button type="button" data-act="del" title="删除">删除</button>
      </div>
    </div>`).join('');
  }
  function setEditSubtitle(p) {
    const v = cleanPath(p);
    if (ed.subtitle.value === v) return;
    pushEditUndo();
    ed.subtitle.value = v;
    scheduleEditDraft();
  }
  function setEditWmImage(p) {
    const v = cleanPath(p);
    if (ed.wmImage.value === v) return;
    pushEditUndo();
    ed.wmImage.value = v;
    scheduleEditDraft();
  }
  function clearEditVideo() {
    const v = ed.sourceVideo;
    try { v.pause(); } catch (_) {}
    v.removeAttribute('src');
    v.dataset.media = '';
    try { v.load(); } catch (_) {}
    ed.srcMsg.classList.add('hidden');
    ed.now.textContent = '00:00';
    edWantTime = null;
    edStopping = false;
  }
  function selectEditClip(i) {
    const c = edClips[i];
    if (!c) {
      edSel = -1;
      ed.clipLabel.textContent = '没有选中片段';
      editSetControlsEnabled(false);
      renderEditClips();
      clearEditVideo();
      return;
    }
    edSel = i;
    ed.clipLabel.textContent = '第 ' + (i + 1) + ' 段 / 共 ' + edClips.length + ' 段 · ' + (c.name || '视频');
    ed.start.value = c.start;
    ed.end.value = c.end;
    editSetControlsEnabled(true);
    renderEditClips();
    const v = ed.sourceVideo;
    v.pause();
    ed.srcMsg.classList.add('hidden');
    edStopping = false;
    if (v.dataset.media !== c.mediaUrl) {
      edWantTime = c.start;
      v.dataset.media = c.mediaUrl;
      v.src = c.mediaUrl;
    } else if (v.readyState >= 1) {
      try { v.currentTime = c.start; } catch (_) {}
    } else {
      edWantTime = c.start;
    }
  }
  function renderEditTitles() {
    if (!edTitleList.length) {
      ed.titles.innerHTML = '<div class="edit-records-empty">还没有标题。需要时点「添加文字」。</div>';
      return;
    }
    ed.titles.innerHTML = edTitleList.map((t, i) => `<div class="edit-title" data-ti="${i}">
      <div class="edit-title-main">
        <input class="t-text" type="text" value="${esc(t.text)}" placeholder="例如：第三章 细胞的结构">
        <button class="btn ghost sm" type="button" data-del-title="${i}">删除</button>
      </div>
      <div class="edit-title-opts">
        <label>开始（秒）<input class="t-start" type="number" min="0" step="0.1" value="${esc(t.start)}"></label>
        <label>结束（秒，留空到结尾）<input class="t-end" type="number" min="0" step="0.1" placeholder="留空到结尾" value="${t.end === null || t.end === undefined || t.end === '' ? '' : esc(t.end)}"></label>
        <label>位置<select class="t-pos">${editPosOptions(t.pos, false)}</select></label>
        <label>大小<select class="t-size">${editSizeOptions(t.size)}</select></label>
        <label>颜色<input class="t-color" type="color" value="${esc(t.color)}"></label>
      </div>
    </div>`).join('');
  }
  function onEditTitleInput(e) {
    const row = e.target.closest ? e.target.closest('.edit-title') : null;
    if (!row) return;
    const t = edTitleList[Number(row.dataset.ti)];
    if (!t) return;
    const cls = e.target.classList;
    if (cls.contains('t-text')) t.text = e.target.value;
    else if (cls.contains('t-start')) t.start = e.target.value === '' ? 0 : Number(e.target.value);
    else if (cls.contains('t-end')) t.end = e.target.value === '' ? null : Number(e.target.value);
    else if (cls.contains('t-pos')) t.pos = e.target.value;
    else if (cls.contains('t-size')) t.size = e.target.value;
    else if (cls.contains('t-color')) t.color = e.target.value;
  }
  function addEditTitle() {
    if (edTitleList.length >= 10) { toast('最多加 10 个标题'); return; }
    pushEditUndo();
    edTitleList.push({ text: '', start: 0, end: null, pos: 'bc', size: 'md', color: '#ffffff' });
    renderEditTitles();
    scheduleEditDraft();
    const rows = ed.titles.querySelectorAll('.edit-title');
    const last = rows[rows.length - 1];
    if (last) {
      const inp = last.querySelector('.t-text');
      if (inp) inp.focus();
    }
  }
  function removeEditTitle(i) {
    if (i < 0 || i >= edTitleList.length) return;
    pushEditUndo();
    edTitleList.splice(i, 1);
    renderEditTitles();
    scheduleEditDraft();
  }
  function editReadClipTimes() {
    const c = edClips[edSel];
    if (!c) return null;
    const start = Number(ed.start.value);
    const end = Number(ed.end.value);
    if (!isFinite(start) || !isFinite(end) || start < 0 || end > c.duration + 0.001 || end - start < 0.1) {
      toast('起点 / 终点不正确：终点要大于起点，且不能超过原片时长');
      ed.start.value = c.start;
      ed.end.value = c.end;
      return null;
    }
    return { start: start, end: end };
  }
  function commitEditTimes() {
    const c = edClips[edSel];
    if (!c) return;
    const t = editReadClipTimes();
    if (!t) return;
    c.start = t.start;
    c.end = t.end;
    ed.start.value = c.start;
    ed.end.value = c.end;
    renderEditClips();
    ed.clipLabel.textContent = '第 ' + (edSel + 1) + ' 段 / 共 ' + edClips.length + ' 段 · ' + (c.name || '视频');
    scheduleEditDraft();
  }
  function setEditStartAtNow() {
    const c = edClips[edSel];
    const v = ed.sourceVideo;
    if (!c) return;
    const t = Number(v.currentTime) || 0;
    if (t >= c.end - 0.05) { toast('当前播放位置不在本段起点之前'); return; }
    pushEditUndo();
    c.start = Math.max(0, Math.min(t, c.duration));
    ed.start.value = c.start;
    renderEditClips();
    scheduleEditDraft();
  }
  function setEditEndAtNow() {
    const c = edClips[edSel];
    const v = ed.sourceVideo;
    if (!c) return;
    const t = Number(v.currentTime) || 0;
    if (t <= c.start + 0.05) { toast('当前播放位置不在本段终点之后'); return; }
    pushEditUndo();
    c.end = Math.max(0, Math.min(t, c.duration));
    ed.end.value = c.end;
    renderEditClips();
    scheduleEditDraft();
  }
  function splitEditClip() {
    const c = edClips[edSel];
    if (!c) return;
    if (edClips.length >= 30) { toast('最多 30 段'); return; }
    const t = Number(ed.sourceVideo.currentTime) || 0;
    if (t <= c.start + 0.05 || t >= c.end - 0.05) { toast('把播放位置停在片段中间，再分割'); return; }
    pushEditUndo();
    const right = Object.assign({}, c, { start: t, end: c.end });
    c.end = t;
    edClips.splice(edSel + 1, 0, right);
    edSel += 1;
    selectEditClip(edSel);
    scheduleEditDraft();
    toast('已分割成两段；删除不要的那段即可');
  }
  function deleteEditClip(i) {
    if (i < 0 || i >= edClips.length) return;
    const name = edClips[i].name || '这个片段';
    if (!window.confirm('删除第 ' + (i + 1) + ' 段「' + name + '」？\n只是从列表里移除，原视频文件不会被删。')) return;
    pushEditUndo();
    edClips.splice(i, 1);
    if (!edClips.length) edSel = -1;
    else {
      if (edSel > i) edSel -= 1;
      if (edSel >= edClips.length) edSel = edClips.length - 1;
    }
    selectEditClip(edSel);
    scheduleEditDraft();
  }
  function moveEditClip(i, dir) {
    const j = i + dir;
    if (i < 0 || j < 0 || j >= edClips.length) return;
    pushEditUndo();
    const tmp = edClips[i];
    edClips[i] = edClips[j];
    edClips[j] = tmp;
    if (edSel === i) edSel = j;
    else if (edSel === j) edSel = i;
    selectEditClip(edSel);
    scheduleEditDraft();
  }
  async function addEditPaths(rawPaths) {
    if (edAdding) return false;
    if (edDraftPromise && !edDraftReady) {
      try { await edDraftPromise; } catch (_) {}
    }
    let list = cleanPathList(rawPaths);
    if (!list.length) { toast('请输入视频文件的完整路径'); return false; }
    const room = 30 - edClips.length;
    if (room <= 0) { toast('最多 30 段'); return false; }
    if (list.length > room) { list = list.slice(0, room); toast('最多 30 段，已只取前 ' + room + ' 个'); }
    edAdding = true;
    [ed.btnAddVideos, ed.btnAddRecord, ed.btnAddPath].forEach((b) => { if (b) b.disabled = true; });
    try {
      const r = await api('/api/edit/probe', { paths: list });
      const items = Array.isArray(r.items) ? r.items : [];
      const errors = Array.isArray(r.errors) ? r.errors : [];
      if (items.length) {
        pushEditUndo();
        const startIndex = edClips.length;
        for (const it of items) {
          edClips.push({
            path: it.path, name: it.name, duration: it.duration, width: it.width, height: it.height,
            hasAudio: it.hasAudio, mediaUrl: it.mediaUrl, start: 0, end: it.duration,
          });
        }
        edSel = startIndex;
        ed.pathInput.value = '';
        selectEditClip(startIndex);
        scheduleEditDraft();
        if (errors.length) toast('已添加 ' + items.length + ' 个；' + errors.length + ' 个失败：' + errors[0].error);
        else toast('已添加 ' + items.length + ' 个视频');
      } else {
        toast(errors.length ? errors[0].error : '没有可添加的视频');
      }
      return items.length > 0;
    } catch (e) {
      toast(e.message);
      return false;
    } finally {
      edAdding = false;
      [ed.btnAddVideos, ed.btnAddRecord, ed.btnAddPath].forEach((b) => { if (b) b.disabled = false; });
    }
  }
  async function openEditRecordSheet() {
    try {
      const r = await api('/api/history');
      const list = (r.items || []).filter((h) => h && h.out && h.state === 'done' && h.kind !== 'image').slice(0, 30);
      if (!list.length) { toast('还没有下载记录，先去「视频」页下载一个'); return; }
      const rows = list.map((h, i) => `<div class="edit-record">
        <b title="${esc(h.out)}">${esc(h.title || h.out)}</b>
        <small>${esc(h.site || '')}</small>
        <button class="btn ghost sm" type="button" data-hist="${i}">添加</button>
      </div>`).join('');
      openSheet(`<div class="sheet-head"><b>从下载记录添加</b><small>只显示已下载完成的视频</small></div>
        <div class="sheet-body">${rows}<p class="conv-warn">如果文件已经移动过，添加会失败。</p></div>
        <div class="sheet-foot"><span class="tip">可以连续添加多条</span>
        <div><button class="btn primary" data-close type="button">关闭</button></div></div>`);
      el.sheet.querySelectorAll('[data-hist]').forEach((b) => {
        b.addEventListener('click', async () => {
          if (b.disabled) return;
          const h = list[Number(b.dataset.hist)];
          if (!h) return;
          b.disabled = true;
          b.textContent = '添加中…';
          const ok = await addEditPaths([h.out]);
          if (ok) b.textContent = '已添加';
          else { b.disabled = false; b.textContent = '添加'; }
        });
      });
    } catch (e) { toast(e.message); }
  }
  async function loadEditRecords() {
    try {
      const r = await api('/api/edit/records');
      edRecordList = Array.isArray(r.items) ? r.items : [];
    } catch (_) {
      edRecordList = [];
    }
    if (!ed.records) return;
    if (!edRecordList.length) {
      ed.records.innerHTML = '<div class="edit-records-empty">还没有导出过成片。</div>';
      return;
    }
    ed.records.innerHTML = edRecordList.slice(0, 8).map((rec, i) => `<div class="edit-record">
      <b title="${esc(rec.out)}">${esc(rec.name || rec.title || '成片')}</b>
      <small>${esc(fmtTime(rec.time))}${rec.size ? ' · ' + esc(fmtSize(rec.size)) : ''}</small>
      <button class="btn ghost sm" type="button" data-open-record="${i}">打开位置</button>
    </div>`).join('');
  }
  function buildEditProject() {
    return {
      clips: edClips.map((c) => ({ path: c.path, start: Number(c.start), end: Number(c.end) })),
      aspect: ed.aspect.value,
      customW: Number(ed.customW.value),
      customH: Number(ed.customH.value),
      fit: ed.fit.value,
      resolution: Number(ed.resolution.value),
      rotate: Number(ed.rotate.value),
      hflip: !!ed.hflip.checked,
      vflip: !!ed.vflip.checked,
      volume: Number(ed.volume.value),
      mute: !!ed.mute.checked,
      titles: edTitleList.map((t) => ({
        text: t.text,
        start: Number(t.start) || 0,
        end: (t.end === null || t.end === undefined || t.end === '') ? null : Number(t.end),
        pos: t.pos, size: t.size, color: t.color,
      })),
      wmText: { text: ed.wmText.value, pos: ed.wmTextPos.value, size: ed.wmTextSize.value },
      wmImage: { path: cleanPath(ed.wmImage.value), pos: ed.wmImagePos.value, size: ed.wmImageSize.value, opacity: Number(ed.wmOpacity.value) },
      subtitlePath: cleanPath(ed.subtitle.value),
      subtitleAuto: !!ed.subAuto.checked,
      subtitleOffset: Number(ed.subOffset.value) || 0,
      outputName: ed.outputName.value.trim(),
    };
  }
  function captureEditState() {
    return {
      clips: JSON.parse(JSON.stringify(edClips)),
      titles: JSON.parse(JSON.stringify(edTitleList)),
      aspect: ed.aspect.value,
      customW: ed.customW.value,
      customH: ed.customH.value,
      fit: ed.fit.value,
      resolution: ed.resolution.value,
      rotate: ed.rotate.value,
      hflip: !!ed.hflip.checked,
      vflip: !!ed.vflip.checked,
      volume: ed.volume.value,
      mute: !!ed.mute.checked,
      wmText: { text: ed.wmText.value, pos: ed.wmTextPos.value, size: ed.wmTextSize.value },
      wmImage: { path: cleanPath(ed.wmImage.value), pos: ed.wmImagePos.value, size: ed.wmImageSize.value, opacity: ed.wmOpacity.value },
      subtitlePath: cleanPath(ed.subtitle.value),
      subtitleAuto: !!ed.subAuto.checked,
      subtitleOffset: ed.subOffset.value,
      outputName: ed.outputName.value,
      sel: edSel,
    };
  }
  function editNormalizeTitles(rawList) {
    const list = Array.isArray(rawList) ? rawList.slice(0, 10) : [];
    return list.map((t) => {
      const x = t || {};
      const end = (x.end === null || x.end === undefined || x.end === '') ? null : Number(x.end);
      const color = /^#[0-9a-f]{6}$/i.test(String(x.color || '')) ? x.color : '#ffffff';
      return {
        text: x.text != null ? String(x.text) : '',
        start: isFinite(Number(x.start)) ? Number(x.start) : 0,
        end: isFinite(Number(end)) ? Number(end) : null,
        pos: EDIT_POS_ALL.indexOf(String(x.pos)) >= 0 ? String(x.pos) : 'bc',
        size: ['sm', 'md', 'lg'].indexOf(String(x.size)) >= 0 ? String(x.size) : 'md',
        color: color,
      };
    });
  }
  function updateEditUndoButtons() {
    if (ed.undo) ed.undo.disabled = !edUndoStack.length;
    if (ed.redo) ed.redo.disabled = !edRedoStack.length;
  }
  function pushEditUndo(snapshot) {
    if (edApplying) return;
    if (!snapshot) edPreFocus = null;
    const s = snapshot || captureEditState();
    let serialized;
    try { serialized = JSON.stringify(s); } catch (_) { return; }
    if (edUndoStack.length) {
      try { if (JSON.stringify(edUndoStack[edUndoStack.length - 1]) === serialized) return; } catch (_) {}
    }
    edUndoStack.push(s);
    if (edUndoStack.length > 50) edUndoStack.shift();
    edRedoStack = [];
    updateEditUndoButtons();
  }
  function applyEditState(state, opts) {
    const p = state || {};
    const saveDraft = !opts || opts.save !== false;
    edApplying = true;
    edPreFocus = null;
    try {
      edClips = JSON.parse(JSON.stringify(p.clips || []));
      edTitleList = editNormalizeTitles(p.titles);
      ed.aspect.value = ['16:9', '9:16', '4:3', '1:1', 'custom'].indexOf(String(p.aspect)) >= 0 ? String(p.aspect) : '16:9';
      ed.customW.value = p.customW != null ? String(p.customW) : '16';
      ed.customH.value = p.customH != null ? String(p.customH) : '9';
      ed.fit.value = String(p.fit) === 'fill' ? 'fill' : 'fit';
      ed.resolution.value = String(p.resolution) === '720' ? '720' : '1080';
      ed.rotate.value = ['0', '90', '180', '270'].indexOf(String(p.rotate)) >= 0 ? String(p.rotate) : '0';
      ed.hflip.checked = !!p.hflip;
      ed.vflip.checked = !!p.vflip;
      const vol = Number(p.volume);
      ed.volume.value = isFinite(vol) ? String(Math.max(0, Math.min(200, vol))) : '100';
      ed.mute.checked = !!p.mute;
      const wt = (p.wmText && typeof p.wmText === 'object') ? p.wmText : {};
      ed.wmText.value = wt.text != null ? String(wt.text) : '';
      ed.wmTextPos.value = ['tl', 'tr', 'bl', 'br'].indexOf(String(wt.pos)) >= 0 ? String(wt.pos) : 'br';
      ed.wmTextSize.value = ['sm', 'md', 'lg'].indexOf(String(wt.size)) >= 0 ? String(wt.size) : 'sm';
      const wi = (p.wmImage && typeof p.wmImage === 'object') ? p.wmImage : {};
      ed.wmImage.value = cleanPath(wi.path || '');
      ed.wmImagePos.value = ['tl', 'tr', 'bl', 'br'].indexOf(String(wi.pos)) >= 0 ? String(wi.pos) : 'br';
      ed.wmImageSize.value = ['sm', 'md', 'lg'].indexOf(String(wi.size)) >= 0 ? String(wi.size) : 'md';
      const op = Number(wi.opacity);
      ed.wmOpacity.value = isFinite(op) ? String(Math.max(0, Math.min(100, op))) : '80';
      ed.subtitle.value = cleanPath(p.subtitlePath || '');
      ed.subAuto.checked = !!p.subtitleAuto;
      ed.subOffset.value = p.subtitleOffset != null ? String(p.subtitleOffset) : '0';
      ed.outputName.value = p.outputName != null ? String(p.outputName) : '';
      edSel = -1;
      updateEditMeta();
      renderEditTitles();
      let sel = Number.isInteger(p.sel) ? p.sel : 0;
      if (sel < 0 || sel >= edClips.length) sel = edClips.length ? 0 : -1;
      selectEditClip(sel);
    } finally {
      edApplying = false;
    }
    updateEditUndoButtons();
    if (saveDraft && edDraftReady) scheduleEditDraft();
  }
  function undoEdit() {
    if (edApplying || !edUndoStack.length) return;
    const cur = captureEditState();
    edRedoStack.push(cur);
    const s = edUndoStack.pop();
    edPreFocus = null;
    applyEditState(s);
  }
  function redoEdit() {
    if (edApplying || !edRedoStack.length) return;
    const cur = captureEditState();
    edUndoStack.push(cur);
    const s = edRedoStack.pop();
    edPreFocus = null;
    applyEditState(s);
  }
  function scheduleEditDraft() {
    if (!edDraftReady || edApplying) return;
    if (ed.draftState) ed.draftState.textContent = '草稿待保存…';
    clearTimeout(edDraftTimer);
    edDraftTimer = setTimeout(flushEditDraft, 700);
  }
  function queueEditDraft(fn) {
    const run = edDraftQueue.then(fn, fn);
    edDraftQueue = run.catch(() => {});
    return run;
  }
  function flushEditDraft() {
    if (!edDraftReady) return;
    let payload;
    try {
      payload = { project: buildEditProject(), selected: edSel };
    } catch (_) { return; }
    queueEditDraft(async () => {
      if (!edDraftReady) return;
      try {
        await api('/api/edit/draft', payload);
        if (ed.draftState) ed.draftState.textContent = '草稿已保存';
      } catch (_) {
        if (ed.draftState) ed.draftState.textContent = '草稿保存失败';
      }
    });
  }
  async function loadEditDraft() {
    if (edDraftLoadStarted) return;
    edDraftLoadStarted = true;
    let restored = false;
    try {
      const r = await api('/api/edit/draft');
      if (r.draft && Array.isArray(r.draft.clips) && r.draft.clips.length) {
        const state = Object.assign({}, r.draft, { sel: Number(r.selected) || 0 });
        edUndoStack = [];
        edRedoStack = [];
        applyEditState(state, { save: false });
        restored = true;
        if (Array.isArray(r.warnings) && r.warnings.length) toast('草稿提示：' + r.warnings[0]);
      }
    } catch (_) {}
    edDraftReady = true;
    if (ed.wrap) ed.wrap.classList.remove('loading');
    if (ed.draftState) ed.draftState.textContent = restored ? '已恢复上次草稿' : '草稿自动保存';
    updateEditUndoButtons();
  }
  function newEditProject() {
    if (!edDraftReady) { toast('正在读取上次草稿，请稍等一下'); return; }
    if (!window.confirm('新建空工程？当前工程和自动保存的草稿会被清空，已经导出的文件不受影响。')) return;
    clearTimeout(edDraftTimer);
    edPreFocus = null;
    applyEditState({
      clips: [], titles: [], sel: -1, aspect: '16:9', customW: '16', customH: '9', fit: 'fit',
      resolution: '1080', rotate: '0', hflip: false, vflip: false, volume: '100', mute: false,
      wmText: { text: '', pos: 'br', size: 'sm' },
      wmImage: { path: '', pos: 'br', size: 'md', opacity: '80' },
      subtitlePath: '', subtitleAuto: false, subtitleOffset: '0', outputName: '',
    }, { save: false });
    edUndoStack = [];
    edRedoStack = [];
    updateEditUndoButtons();
    queueEditDraft(async () => {
      try { await api('/api/edit/draft/clear', {}); } catch (_) {}
    });
    if (ed.draftState) ed.draftState.textContent = '已新建空工程';
    toast('已新建空工程');
  }
  function onEditFocusIn(e) {
    if (edApplying) return;
    const t = e.target;
    if (!t || !t.matches || !t.matches('input,select,textarea')) return;
    edPreFocus = captureEditState();
  }
  function onEditValueStart(e) {
    if (edApplying) return;
    const t = e.target;
    if (!t || !t.matches || !t.matches('input,select,textarea')) return;
    if (!edPreFocus) return;
    pushEditUndo(edPreFocus);
    edPreFocus = null;
  }
  function editSetBusy(b) {
    edBusy = !!b;
    ed.btnPreview.disabled = edBusy;
    ed.btnExport.disabled = edBusy;
  }
  function showEditError(msg) {
    openSheet(`<div class="sheet-head"><b>剪辑失败</b></div>
      <div class="sheet-body"><p class="conv-warn">${esc(msg || '剪辑失败')}</p></div>
      <div class="sheet-foot"><span class="tip">原视频文件没有被改动</span>
      <div><button class="btn primary" data-close type="button">关闭</button></div></div>`);
  }
  function showEditPreview(s) {
    const dur = Number(s.duration) || 0;
    openSheet(`<div class="sheet-head"><b>成片预览</b><small>${esc((s.title || '成片'))} · ${esc(fmtDur(Math.round(dur)))}</small></div>
      <div class="sheet-body">
        <video class="edit-preview-video" controls preload="metadata" src="${esc(s.mediaUrl || '')}"></video>
        ${s.warning ? `<p class="conv-warn">${esc(s.warning)}</p>` : ''}
        <p class="edit-preview-note">这是低清晰度预览，标题 / 字幕 / 水印已烧录。导出时会按上面选的清晰度重新生成。</p>
      </div>
      <div class="sheet-foot"><span class="tip">预览成功</span>
      <div><button class="btn ghost" data-close type="button">关闭</button>
      <button class="btn primary" id="edPvExport" type="button">导出成片</button></div></div>`);
    const b = $('edPvExport');
    if (b) b.addEventListener('click', () => { closeSheet(); startEditJob(false); });
  }
  function showEditResult(s) {
    openSheet(`<div class="sheet-head"><b>导出完成</b><small>${esc(s.name || '成片.mp4')}</small></div>
      <div class="sheet-body">
        <p class="convert-done-path">${esc(s.out || '')}</p>
        <p class="conv-warn">${esc(fmtDur(Math.round(Number(s.duration) || 0)))}${s.size ? ' · ' + esc(fmtSize(s.size)) : ''}</p>
        ${s.warning ? `<p class="conv-warn">${esc(s.warning)}</p>` : ''}
      </div>
      <div class="sheet-foot"><span class="tip">原视频文件没有被改动</span>
      <div><button class="btn ghost" id="edOpenOut" type="button">打开所在文件夹</button>
      <button class="btn primary" data-close type="button">完成</button></div></div>`);
    const b = $('edOpenOut');
    if (b) b.addEventListener('click', async () => {
      try { await api('/api/open', { path: s.out }); } catch (e) { toast(e.message); }
    });
  }
  function startEditJob(preview) {
    if (edBusy) { toast('正在处理，请稍等'); return; }
    if (!edClips.length) { toast('先添加视频片段'); return; }
    for (const c of edClips) {
      if (!(Number(c.end) - Number(c.start) >= 0.1)) { toast('有片段的裁剪区间太短或为空'); return; }
    }
    if (cleanPath(ed.subtitle.value) && ed.subAuto.checked && edClips.length > 1) {
      const first = String(edClips[0].path || '').toLowerCase();
      if (edClips.some((c) => String(c.path || '').toLowerCase() !== first)) {
        toast('字幕自动对齐要求所有片段来自同一个原视频；多个来源请改用字幕偏移');
        return;
      }
    }
    editSetBusy(true);
    openSheet(`<div class="sheet-head"><b>${preview ? '正在生成预览' : '正在导出成片'}</b><small>${preview ? '低清晰度预览' : '导出 MP4'}</small></div>
      <div class="sheet-body"><div class="convert-progress"><div class="cbar" id="edBar"><div class="cfill" id="edFill"></div></div><div class="cstate" id="edState">准备中…</div></div></div>`);
    const project = buildEditProject();
    const poll = async (id) => {
      try {
        const s = await api('/api/edit/status?id=' + encodeURIComponent(id));
        if (s.state === 'running') {
          const fill = $('edFill');
          const bar = $('edBar');
          const state = $('edState');
          if (fill && bar) {
            if (Number(s.percent) >= 0) {
              bar.classList.remove('indeterminate');
              fill.style.width = s.percent + '%';
              if (state) state.textContent = (preview ? '正在生成预览… ' : '正在导出… ') + s.percent + '%';
            } else {
              bar.classList.add('indeterminate');
              if (state) state.textContent = preview ? '正在生成预览…' : '正在导出…';
            }
          }
          setTimeout(() => poll(id), 600);
          return;
        }
        editSetBusy(false);
        if (s.state === 'done') {
          if (preview) showEditPreview(s);
          else { showEditResult(s); loadEditRecords(); }
        } else {
          showEditError(s.error || '剪辑失败');
        }
      } catch (e) {
        editSetBusy(false);
        showEditError(e.message);
      }
    };
    api('/api/edit/start', { project: project, preview: !!preview }).then((r) => {
      poll(r.id);
    }).catch((e) => {
      editSetBusy(false);
      showEditError(e.message);
    });
  }
  function initEditor() {
    if (ed.wrap) ed.wrap.classList.add('loading');
    if (ed.draftState) ed.draftState.textContent = '正在读取上次草稿…';
    updateEditMeta();
    renderEditClips();
    renderEditTitles();
    editSetControlsEnabled(false);
    ed.clipLabel.textContent = '没有选中片段';
    loadEditRecords();
    ed.volume.addEventListener('input', () => { ed.volLabel.textContent = ed.volume.value + '%'; });
    ed.wmOpacity.addEventListener('input', () => { ed.wmOpacityLabel.textContent = ed.wmOpacity.value + '%'; });
    ed.aspect.addEventListener('change', updateEditMeta);
    ed.resolution.addEventListener('change', updateEditMeta);
    ed.customW.addEventListener('input', updateEditMeta);
    ed.customH.addEventListener('input', updateEditMeta);
    ed.start.addEventListener('change', commitEditTimes);
    ed.end.addEventListener('change', commitEditTimes);
    ed.btnSetStart.addEventListener('click', setEditStartAtNow);
    ed.btnSetEnd.addEventListener('click', setEditEndAtNow);
    ed.btnSplit.addEventListener('click', splitEditClip);
    ed.btnDelete.addEventListener('click', () => deleteEditClip(edSel));
    ed.btnPlaySeg.addEventListener('click', () => {
      const c = edClips[edSel];
      if (!c) return;
      const v = ed.sourceVideo;
      try { v.currentTime = c.start; } catch (_) {}
      edStopping = true;
      const p = v.play();
      if (p && p.catch) p.catch(() => { edStopping = false; toast('浏览器可能播不了这个源视频，但不影响成片预览和导出'); });
    });
    ed.sourceVideo.addEventListener('loadedmetadata', () => {
      const c = edClips[edSel];
      if (!c) return;
      const v = ed.sourceVideo;
      let t = edWantTime === null ? c.start : edWantTime;
      edWantTime = null;
      if (!isFinite(t)) t = 0;
      const dur = Number(v.duration) || 0;
      if (dur > 0) t = Math.max(0, Math.min(t, Math.max(0, dur - 0.05)));
      try { v.currentTime = t; } catch (_) {}
    });
    ed.sourceVideo.addEventListener('timeupdate', () => {
      const v = ed.sourceVideo;
      ed.now.textContent = (Number(v.currentTime) || 0).toFixed(1) + ' 秒';
      const c = edClips[edSel];
      if (c && edStopping && v.currentTime >= c.end - 0.03) {
        v.pause();
        edStopping = false;
      }
    });
    ed.sourceVideo.addEventListener('error', () => {
      if (!ed.sourceVideo.getAttribute('src')) return;
      ed.srcMsg.textContent = '浏览器可能不支持这个源视频格式；可以用数字时间框裁剪，成片预览和导出不受影响。';
      ed.srcMsg.classList.remove('hidden');
    });
    ed.clips.addEventListener('click', (e) => {
      const act = e.target.closest ? e.target.closest('button[data-act]') : null;
      if (act) {
        const row = act.closest('.edit-clip');
        const i = row ? Number(row.dataset.ci) : -1;
        if (i >= 0) {
          if (act.dataset.act === 'up') moveEditClip(i, -1);
          else if (act.dataset.act === 'down') moveEditClip(i, 1);
          else if (act.dataset.act === 'del') deleteEditClip(i);
        }
        return;
      }
      const row = e.target.closest ? e.target.closest('.edit-clip') : null;
      if (row) selectEditClip(Number(row.dataset.ci));
    });
    ed.titles.addEventListener('input', onEditTitleInput);
    ed.titles.addEventListener('change', onEditTitleInput);
    ed.titles.addEventListener('click', (e) => {
      const del = e.target.closest ? e.target.closest('[data-del-title]') : null;
      if (del) removeEditTitle(Number(del.dataset.delTitle));
    });
    ed.btnAddTitle.addEventListener('click', addEditTitle);
    ed.records.addEventListener('click', async (e) => {
      const b = e.target.closest ? e.target.closest('[data-open-record]') : null;
      if (!b) return;
      const rec = edRecordList[Number(b.dataset.openRecord)];
      if (!rec) return;
      try { await api('/api/open', { path: rec.out }); } catch (er) { toast(er.message); }
    });
    ed.btnAddRecord.addEventListener('click', openEditRecordSheet);
    ed.btnPreview.addEventListener('click', () => startEditJob(true));
    ed.btnExport.addEventListener('click', () => startEditJob(false));
    ed.wmTextPos.innerHTML = editPosOptions('br', true);
    ed.wmImagePos.innerHTML = editPosOptions('br', true);
    ed.wmTextSize.innerHTML = editSizeOptions('sm');
    ed.wmImageSize.innerHTML = editSizeOptions('md');

    if (wv2) {
      ed.btnAddVideos.addEventListener('click', () => {
        try { wv2.postMessage('pickVideos'); } catch (e) { toast('选择视频失败'); }
      });
      ed.btnSubtitlePick.addEventListener('click', () => {
        try { wv2.postMessage('pickSubtitle'); } catch (e) { toast('选择字幕失败'); }
      });
      ed.btnWmImagePick.addEventListener('click', () => {
        try { wv2.postMessage('pickImage'); } catch (e) { toast('选择图片失败'); }
      });
    } else {
      ed.btnAddVideos.style.display = 'none';
      ed.pathRow.classList.remove('hidden');
      ed.btnAddPath.addEventListener('click', () => {
        const list = cleanPathList(ed.pathInput.value.split(/\r?\n/));
        if (!list.length) { toast('请输入视频文件的完整路径'); return; }
        addEditPaths(list);
      });
      ed.btnSubtitlePick.style.display = 'none';
      ed.btnWmImagePick.style.display = 'none';
    }
    ed.wrap.addEventListener('focusin', onEditFocusIn);
    ed.wrap.addEventListener('input', onEditValueStart, true);
    ed.wrap.addEventListener('change', onEditValueStart, true);
    ed.wrap.addEventListener('input', scheduleEditDraft);
    ed.wrap.addEventListener('change', scheduleEditDraft);
    ed.undo.addEventListener('click', undoEdit);
    ed.redo.addEventListener('click', redoEdit);
    ed.btnNew.addEventListener('click', newEditProject);
    document.addEventListener('keydown', (e) => {
      if (!ed.wrap.classList.contains('on')) return;
      if (!el.modal.classList.contains('hidden')) return;
      const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable)) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = String(e.key || '').toLowerCase();
      if (k === 'z') { e.preventDefault(); if (e.shiftKey) redoEdit(); else undoEdit(); }
      else if (k === 'y') { e.preventDefault(); redoEdit(); }
    });
    updateEditUndoButtons();
    edDraftPromise = loadEditDraft();
  }

  // ── 状态 ──
  async function loadStatus() {
    try {
      status = await api('/api/status');
      el.statLeft.textContent = '保存到：' + status.saveDir;
      if (status.version) {
        el.ver.textContent = 'v' + status.version;
        el.meVer.textContent = 'v' + status.version;
      }
      el.meConfig.textContent = status.config || '';
      el.dotFfmpeg.classList.toggle('ok', !!status.ffmpeg);
      el.dotYtdlp.classList.toggle('ok', !!status.ytdlp);
      const canDouyin = status.platformSearch !== false && status.douyinSearch !== false;
      const canXhs = status.xhsSearch !== false;
      if (!canDouyin || !canXhs) {
        [...el.source.options].forEach((o) => {
          if ((o.value === 'douyin' && !canDouyin) || (o.value === 'xhs' && !canXhs)) o.remove();
        });
        if ((el.source.value === 'douyin' && !canDouyin) || (el.source.value === 'xhs' && !canXhs)) el.source.value = 'bili';
      }
      if (!canDouyin && !canXhs) {
        el.q.placeholder = '输入关键词搜哔哩哔哩，或粘贴链接；每行一个可批量解析';
        el.hint.textContent = 'Win7 兼容版：关键词搜哔哩哔哩；其它平台粘贴链接下载';
      } else if (!canDouyin) {
        el.q.placeholder = '输入关键词搜 B 站 / 小红书（抖音搜索不可用，请粘贴抖音链接）';
        el.hint.textContent = 'Win7 兼容版：可搜 B 站 / 小红书；抖音请粘贴链接下载';
      }
      if (status.eulaAccepted === false) showEula(true);
      // 首次启动自动显示新手指引；用户看过 / 跳过后不再自动弹出
      if (!guideChecked && typeof status.guideSeen === 'boolean') {
        guideChecked = true;
        if (!status.guideSeen && status.eulaAccepted !== false) openGuide();
      }
    } catch (e) { /* 忽略 */ }
  }

  // ── 页面切换 ──
  function showPage(name) {
    Object.keys(el.pages).forEach((k) => el.pages[k].classList.toggle('on', k === name));
    el.tabs.forEach((t) => t.classList.toggle('on', t.dataset.tab === name));
    requestAnimationFrame(positionMarker);
    if (name === 'videos') el.q.focus();
    if (name === 'edit') loadEditRecords();
    else if (ed.sourceVideo) { try { ed.sourceVideo.pause(); } catch (_) {} }
  }
  el.tabs.forEach((t) => t.addEventListener('click', () => showPage(t.dataset.tab)));

  // ── 事件 ──
  el.go.addEventListener('click', doSearch);
  el.q.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); doSearch(); }
  });

  el.list.addEventListener('click', (e) => {
    if (e.target.closest('.pick')) return;
    const pv = e.target.closest('[data-pvitem]');
    if (pv) { openPreview(items[+pv.dataset.pvitem]); return; }
    const row = e.target.closest('.row');
    if (!row) return;
    openQuality(items[+row.dataset.i]);
  });
  el.list.addEventListener('change', (e) => {
    const box = e.target.closest('[data-pick]');
    if (!box) return;
    const i = +box.dataset.pick;
    if (box.checked) checked.add(i); else checked.delete(i);
    box.closest('.row').classList.toggle('sel', box.checked);
    updateBatchBar();
  });

  el.activeTasks.addEventListener('click', async (e) => {
    const c = e.target.closest('[data-cancel]');
    if (!c) return;
    try {
      await api('/api/cancel', { id: c.dataset.cancel });
      toast('正在取消…');
      pollTasks();
    } catch (err) { toast(err.message); }
  });

  el.history.addEventListener('click', async (e) => {
    const pv = e.target.closest('[data-pv]');
    if (pv) {
      const p = pv.dataset.pv;
      if (/\.(mp4|m4a|webm|mov)$/i.test(p)) previewFile(p);
      else { try { await api('/api/open', { path: p }); } catch (err) { toast(err.message); } }
      return;
    }
    const o = e.target.closest('[data-open]');
    if (o) {
      try { await api('/api/open', { path: o.dataset.open }); } catch (err) { toast(err.message); }
      return;
    }
    const he = e.target.closest('[data-hedit]');
    if (he) {
      const rec = historyCache.find((x) => x.id === he.dataset.hedit);
      if (!rec) return;
      showPage('edit');
      addEditPaths([rec.out]);
      return;
    }
    const hc = e.target.closest('[data-hconv]');
    if (hc) {
      const rec = historyCache.find((x) => x.id === hc.dataset.hconv);
      if (!rec) return;
      showPage('convert');
      if (rec.kind === 'image') openConvertHistorySheet(rec.id);
      else onConvertFile(rec.out);
      return;
    }
    const hf = e.target.closest('[data-hfile]');
    if (hf) {
      const rec = historyCache.find((x) => x.id === hf.dataset.hfile);
      if (!rec) return;
      const what = rec.kind === 'image' ? '图片文件夹' : '文件';
      const sure = window.confirm('确定删除这个已下载的' + what + '吗？\n\n' + (rec.title || rec.out || '') + '\n\n只删除文件，下载记录会保留；删除后无法恢复。');
      if (!sure) return;
      try {
        const r = await api('/api/history/delete-file', { id: rec.id });
        toast(r.message || '文件已删除');
        pollTasks();
      } catch (err) { toast(err.message); }
      return;
    }
    const del = e.target.closest('[data-hdel]');
    if (del) {
      try {
        await api('/api/history/remove', { id: del.dataset.hdel });
        pollTasks();
      } catch (err) { toast(err.message); }
    }
  });

  el.btnClearHistory.addEventListener('click', async () => {
    if (!historyCache.length) { toast('没有记录可清空'); return; }
    if (!window.confirm('确定清空全部下载记录？已下载的文件不会被删除。')) return;
    try {
      await api('/api/history/clear', {});
      pollTasks();
      toast('记录已清空');
    } catch (e) { toast(e.message); }
  });

  el.selAll.addEventListener('change', () => {
    if (el.selAll.checked) visible.forEach((i) => checked.add(i));
    else visible.forEach((i) => checked.delete(i));
    renderItems();
  });
  el.btnBatch.addEventListener('click', openBatch);

  el.fSite.addEventListener('change', renderItems);
  el.fDur.addEventListener('change', renderItems);
  el.fText.addEventListener('input', renderItems);
  el.fReset.addEventListener('click', () => { resetFilters(); renderItems(); });

  el.hState.addEventListener('change', () => renderHistory(historyCache));
  el.hTime.addEventListener('change', () => renderHistory(historyCache));
  el.hText.addEventListener('input', () => renderHistory(historyCache));
  el.hReset.addEventListener('click', () => {
    el.hState.value = '';
    el.hTime.value = '';
    el.hText.value = '';
    renderHistory(historyCache);
  });

  const autoGrow = () => {
    el.q.style.height = 'auto';
    el.q.style.height = Math.min(el.q.scrollHeight, 96) + 'px';
  };
  el.q.addEventListener('input', autoGrow);

  // 外观按钮（即时预览）
  el.themeSeg.addEventListener('click', (e) => {
    const b = e.target.closest('[data-theme]');
    if (b) previewAppearance(b.dataset.theme, currentAccent);
  });
  el.accentRow.addEventListener('click', (e) => {
    const b = e.target.closest('[data-accent]');
    if (b) previewAppearance(currentTheme, b.dataset.accent);
  });
  el.fontSizeSeg.addEventListener('click', (e) => {
    const b = e.target.closest('[data-font-size]');
    if (!b) return;
    currentFontSize = FONT_SIZES.includes(b.dataset.fontSize) ? b.dataset.fontSize : 'normal';
    applyFontSize(currentFontSize);
    scheduleSettingsSave(120);
  });
  el.navStyleRow.addEventListener('click', (e) => {
    const b = e.target.closest('[data-nav-style]');
    if (b) previewNavStyle(b.dataset.navStyle);
  });

  // 背景图片 / 液态玻璃
  el.btnBgPick.addEventListener('click', () => {
    try { el.bgFile.click(); } catch (_) { toast('无法打开图片选择框'); }
  });
  el.bgFile.addEventListener('change', () => {
    const f = el.bgFile.files && el.bgFile.files[0];
    el.bgFile.value = '';
    if (f) chooseBackground(f);
  });
  el.btnBgClear.addEventListener('click', async () => {
    try {
      const r = await fetch('/api/background', { method: 'DELETE' });
      const j = await r.json().catch(() => ({ ok: false, error: '移除背景失败' }));
      if (!j.ok) throw new Error(j.error || '移除背景失败');
      discardPendingBg();
      bgRemoved = false;
      savedBgImage = '';
      applyBackground();
      setSaveState('已自动保存', 'saved');
    } catch (e) {
      setSaveState('保存失败', 'error');
      toast(e.message || '移除背景失败');
    }
  });

  // 我的页操作：更改即自动保存，不再需要「保存设置」按钮
  const saveOnChangeIds = new Set(['sDir', 'sConc', 'sBili', 'sDy', 'sXhs', 'sProxy', 'sAutoOpen', 'sGlassMode']);
  function onMeSettingsEvent(e) {
    const t = e.target;
    if (!t || !t.id) return;
    if (e.type === 'input') {
      if (t.id === 'sDir' || t.id === 'sBili' || t.id === 'sDy' || t.id === 'sXhs') return;
      if (t.id === 'sConc' || t.id === 'sProxy') scheduleSettingsSave(700);
      return;
    }
    if (e.type === 'change' && saveOnChangeIds.has(t.id)) {
      if (t.id === 'sGlassMode') {
        currentGlassMode = GLASS_MODES.includes(t.value) ? t.value : 'liquid';
        applyBackground();
      }
      scheduleSettingsSave(0);
    }
  }
  el.pages.me.addEventListener('input', onMeSettingsEvent);
  el.pages.me.addEventListener('change', onMeSettingsEvent);

  document.querySelectorAll('[data-me-jump]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const section = document.getElementById(btn.dataset.meJump);
      if (!section) return;
      section.open = true;
      try { section.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      catch (_) { section.scrollIntoView(); }
    });
  });

  el.btnCheckUpdate.addEventListener('click', () => checkUpdate(false));
  if (el.btnUpdateRow) {
    el.btnUpdateRow.addEventListener('click', () => {
      if (updateInfo && updateInfo.hasUpdate) showUpdate(updateInfo, { manual: true });
      else checkUpdate(false);
    });
  }

  el.btnUninstall.addEventListener('click', async () => {
    const sure = window.confirm('确定卸载视频聚合下载器？\n\n会删除程序本体和快捷方式，正在进行的下载会中断；\n下载的视频、设置和 Cookie 会保留。');
    if (!sure) return;
    try {
      const r = await api('/api/uninstall', {});
      if (!r.installed) {
        toast(r.message || '便携版没有卸载程序，直接删除程序文件夹即可');
        if (r.folder) {
          try { await api('/api/open', { path: r.folder }); } catch (_) {}
        }
        return;
      }
      toast('正在启动卸载程序…');
      const wv = window.chrome && window.chrome.webview;
      setTimeout(() => {
        if (wv) {
          try { wv.postMessage('quitApp'); } catch (_) {}
        } else {
          try {
            document.body.innerHTML = '<div style="padding:40px;font-size:15px">卸载程序已启动，可以关闭此窗口了。</div>';
            window.close();
          } catch (_) {}
        }
      }, 400);
    } catch (e) {
      toast(e.message);
    }
  });
  el.btnOpenDir.addEventListener('click', async () => {
    try { await api('/api/open', { path: el.sDir.value.trim() || status.saveDir || '' }); }
    catch (e) { toast(e.message); }
  });
  const wv2 = (window.chrome && window.chrome.webview) ? window.chrome.webview : null;
  const loginDefs = [
    {
      btn: el.btnLoginBili, tip: el.biliCookieTip, platform: 'bili', name: '哔哩哔哩',
      url: 'https://passport.bilibili.com/login',
      normalTip: '点「登录并获取」登录后自动保存 Cookie；也可以手动粘贴。可解锁 1080P / 4K',
      fallbackTip: 'Win7 / 浏览器窗口版：点「打开登录页」登录后，手动复制 Cookie 粘贴到这里',
    },
    {
      btn: el.btnLoginDouyin, tip: el.douyinCookieTip, platform: 'douyin', name: '抖音',
      url: 'https://www.douyin.com/',
      normalTip: '点「登录并获取」登录后自动保存整条 Cookie；也可以手动粘贴',
      fallbackTip: 'Win7 / 浏览器窗口版：点「打开登录页」登录后，手动复制整条 Cookie 粘贴到这里',
    },
    {
      btn: el.btnLoginXhs, tip: el.xhsCookieTip, platform: 'xhs', name: '小红书',
      url: 'https://www.xiaohongshu.com/',
      normalTip: '点「登录并获取」登录后自动保存 Cookie；也可以手动粘贴',
      fallbackTip: 'Win7 / 浏览器窗口版：点「打开登录页」登录后，手动复制 Cookie 粘贴到这里',
    },
  ];
  loginDefs.forEach((d) => {
    if (!d.btn) return;
    if (wv2) {
      d.btn.addEventListener('click', () => {
        try { wv2.postMessage('login:' + d.platform); } catch (e) { toast('打开登录窗口失败'); }
      });
      if (d.tip) d.tip.textContent = d.normalTip;
    } else {
      d.btn.textContent = '打开登录页';
      d.btn.addEventListener('click', () => {
        const win = window.open(d.url, '_blank');
        if (!win) toast('登录页被浏览器拦截了，请允许弹窗后再试');
        else toast('登录后把 Cookie 复制粘贴到下面，粘贴后会自动保存');
      });
      if (d.tip) d.tip.textContent = d.fallbackTip;
    }
  });
  if (window.videoHub && window.videoHub.pickFolder) {
    // Electron 壳
    el.btnPickDir.addEventListener('click', async () => {
      try {
        const dir = await window.videoHub.pickFolder();
        if (dir) { el.sDir.value = dir; scheduleSettingsSave(0); }
      } catch (e) { toast(e.message); }
    });
  } else if (wv2) {
    // WebView2 窗口壳：通过 web message 调系统选文件夹
    wv2.addEventListener('message', (e) => {
      const d = e && e.data;
      if (typeof d === 'string' && d.indexOf('dirname:') === 0) { el.sDir.value = d.slice(8); scheduleSettingsSave(0); }
      else if (typeof d === 'string' && d.indexOf('filepath:') === 0) onConvertFile(d.slice(9));
      else if (typeof d === 'string' && d.indexOf('filepaths:') === 0) addEditPaths(d.slice(10).split(/\r?\n/));
      else if (typeof d === 'string' && d.indexOf('mediapaths:') === 0) appendBatchLocalPaths(d.slice(11));
      else if (typeof d === 'string' && d.indexOf('compresspaths:') === 0) addCompressPaths(d.slice(14).split(/\r?\n/));
      else if (typeof d === 'string' && d.indexOf('cookies:') === 0) {
        const rest = d.slice(8);
        const k = rest.indexOf('\n');
        if (k >= 0) applyPlatformCookie(rest.slice(0, k), rest.slice(k + 1));
      }
      else if (typeof d === 'string' && d.indexOf('subtitlepath:') === 0) setEditSubtitle(d.slice(13));
      else if (typeof d === 'string' && d.indexOf('imagepath:') === 0) setEditWmImage(d.slice(10));
    });
    el.btnPickDir.addEventListener('click', () => {
      try { wv2.postMessage('pickFolder'); } catch (e) { toast('选择文件夹失败'); }
    });
  } else {
    el.btnPickDir.style.display = 'none';
  }

  if (wv2) {
    el.btnPickConvert.addEventListener('click', () => {
      try { wv2.postMessage('pickFile'); } catch (e) { toast('选择文件失败'); }
    });
  } else {
    el.btnPickConvert.style.display = 'none';
    el.convPathRow.classList.remove('hidden');
    el.convertTip.textContent = '当前是浏览器窗口：请粘贴文件完整路径（桌面窗口可直接选择文件），也可以从下载记录里选';
    el.btnConvPath.addEventListener('click', () => {
      const p = el.convPathInput.value.trim();
      if (!p) { toast('请输入文件的完整路径'); return; }
      onConvertFile(p);
    });
    el.convPathInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') el.btnConvPath.click();
    });
  }

  el.btnConvertOpen.addEventListener('click', async () => {
    if (!convertLastOut) return;
    try { await api('/api/open', { path: convertLastOut }); } catch (e) { toast(e.message); }
  });

  el.btnConvertHistory.addEventListener('click', () => openConvertHistorySheet());
  el.btnConvertBatch.addEventListener('click', openBatchSheet);
  if (el.convertRecordList) {
    el.convertRecordList.addEventListener('click', async (e) => {
      const open = e.target.closest ? e.target.closest('[data-cr-open]') : null;
      if (open) {
        try { await api('/api/open', { path: open.dataset.crOpen }); } catch (err) { toast(err.message); }
        return;
      }
      const rm = e.target.closest ? e.target.closest('[data-cr-remove]') : null;
      if (rm) {
        try { await api('/api/convert/history/clear', { id: rm.dataset.crRemove }); await loadConvertHistory(); }
        catch (err) { toast(err.message); }
      }
    });
  }
  if (el.btnClearConvertRecords) {
    el.btnClearConvertRecords.addEventListener('click', async () => {
      if (!convertHistoryCache.length) { toast('还没有转换记录'); return; }
      if (!window.confirm('确定清空转换记录？这不会删除已经生成的文件。')) return;
      try { await api('/api/convert/history/clear', {}); await loadConvertHistory(); toast('转换记录已清空'); }
      catch (err) { toast(err.message); }
    });
  }

  initEditor();
  initCompress();

  window.addEventListener('beforeunload', () => {
    try {
      if (settingsLoaded && settingsSaveTimer && navigator.sendBeacon) {
        const body = JSON.stringify(readSettingsForm());
        navigator.sendBeacon('/api/settings', new Blob([body], { type: 'application/json' }));
      }
    } catch (_) {}
    try {
      if (edDraftReady && !edApplying && navigator.sendBeacon) {
        const blob = new Blob([JSON.stringify({ project: buildEditProject(), selected: edSel })], { type: 'application/json' });
        navigator.sendBeacon('/api/edit/draft', blob);
      }
    } catch (_) {}
    navigator.sendBeacon && navigator.sendBeacon('/api/bye');
  });

  // ── 启动 ──
  loadStatus();
  loadSettings();
  loadConvertHistory();
  window.addEventListener('resize', () => { positionMarker(); positionGuide(); });
  if (window.ResizeObserver) {
    const navResize = new ResizeObserver(positionMarker);
    navResize.observe(el.tabbar);
    el.tabs.forEach((t) => navResize.observe(t));
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(positionMarker).catch(() => {});
  pollTasks();
  setInterval(pollTasks, 800);
  setInterval(loadStatus, 15000);
  showPage('videos');
  // 每次启动从 GitHub Releases 检查一次更新（失败不打扰）
  setTimeout(() => checkUpdate(true), 1800);
})();
