'use strict';
// Win7 兼容版用 Node 13：补上全局 fetch / AbortController（现代 Node 有就不会生效）
if (typeof global.fetch !== 'function') {
  try {
    const fetch = require('node-fetch');
    global.fetch = fetch;
    if (!global.Headers) global.Headers = fetch.Headers;
    if (!global.Request) global.Request = fetch.Request;
    if (!global.Response) global.Response = fetch.Response;
  } catch (_) {}
}
if (typeof global.AbortController !== 'function') {
  try {
    const ac = require('abort-controller');
    global.AbortController = ac.AbortController;
    if (!global.AbortSignal) global.AbortSignal = ac.AbortSignal;
  } catch (_) {}
}
