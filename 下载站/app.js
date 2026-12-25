/* 视频聚合下载器 · 下载站 */
(() => {
  'use strict';

  const modal = document.getElementById('dlModal');
  const closeBtn = document.getElementById('dlClose');
  const copyBtn = document.getElementById('copyPw');
  const hint = document.getElementById('dlHint');
  const PASSWORD = 'i5k0';
  let lastFocus = null;
  let copyTimer = 0;

  function openModal(e) {
    if (e) e.preventDefault();
    lastFocus = document.activeElement;
    modal.hidden = false;
    document.documentElement.style.overflow = 'hidden';
    setTimeout(() => { try { copyBtn.focus(); } catch (_) {} }, 30);
  }

  function closeModal() {
    modal.hidden = true;
    document.documentElement.style.overflow = '';
    if (lastFocus && lastFocus.focus) {
      try { lastFocus.focus(); } catch (_) {}
    }
  }

  document.querySelectorAll('[data-download]').forEach((a) => {
    a.addEventListener('click', openModal);
  });
  closeBtn.addEventListener('click', closeModal);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.hidden) closeModal();
  });

  function showCopied() {
    copyBtn.textContent = '已复制';
    copyBtn.classList.add('copied');
    hint.textContent = '已复制密码，点「跳转」打开网盘并粘贴密码。';
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      copyBtn.textContent = '复制密码';
      copyBtn.classList.remove('copied');
      hint.textContent = '打开蓝奏云后粘贴密码即可下载；安装版 .exe 与便携版 .zip 都在里面。';
    }, 4000);
  }

  function fallbackCopy() {
    const code = document.getElementById('pw');
    const range = document.createRange();
    range.selectNodeContents(code);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (_) {}
    if (ok) showCopied();
    else hint.textContent = '复制失败，请手动选中密码 i5k0 复制。';
  }

  copyBtn.addEventListener('click', () => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(PASSWORD).then(showCopied).catch(fallbackCopy);
    } else {
      fallbackCopy();
    }
  });
})();
