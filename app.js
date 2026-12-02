(() => {
  'use strict';

  const MAX_PAGES = 100;
  const STORE_LONG_EDGE = 3200;   // 撮影時に保存しておく最大解像度（PDF作成時に設定値まで縮小）
  const STORE_QUALITY = 0.92;     // 保存用の中間JPEG品質（最終品質はPDF作成時に適用）
  const GUIDE_RATIOS = { landscape: 91 / 55, portrait: 55 / 91, a4: 210 / 297 };

  const $ = (s) => document.querySelector(s);
  const els = {
    video: $('#video'), viewfinder: $('#viewfinder'), guide: $('#guide'), flash: $('#flash'),
    camMessage: $('#camMessage'), camMessageText: $('#camMessageText'), btnStartCam: $('#btnStartCam'),
    btnShutter: $('#btnShutter'), btnMakePdf: $('#btnMakePdf'), btnClear: $('#btnClear'),
    filePick: $('#filePick'), fileCapture: $('#fileCapture'),
    count: $('#count'), thumbs: $('#thumbs'), empty: $('#empty'),
    result: $('#result'), progressBar: $('#progressBar'), resultText: $('#resultText'),
    resultActions: $('#resultActions'), btnDownload: $('#btnDownload'), btnShare: $('#btnShare'), btnOpen: $('#btnOpen'),
    quality: $('#quality'), qualityOut: $('#qualityOut'), maxEdge: $('#maxEdge'), pageSize: $('#pageSize'),
    margin: $('#margin'), gray: $('#gray'), guideMode: $('#guideMode'), crop: $('#crop'), fileName: $('#fileName'),
    log: $('#log'), btnCopyLog: $('#btnCopyLog'), btnClearLog: $('#btnClearLog'),
  };

  // ---------------- ログ ----------------
  function log(...args) {
    const t = new Date().toLocaleTimeString('ja-JP', { hour12: false });
    const line = `[${t}] ` + args.map((a) => (typeof a === 'string' ? a : safeJson(a))).join(' ');
    els.log.textContent += line + '\n';
    els.log.scrollTop = els.log.scrollHeight;
    console.log(line);
  }
  function safeJson(v) {
    if (v instanceof Error) return `${v.name}: ${v.message}`;
    try { return JSON.stringify(v); } catch { return String(v); }
  }
  window.addEventListener('error', (e) => log('ERROR', e.message, `${e.filename}:${e.lineno}`));
  window.addEventListener('unhandledrejection', (e) => log('UNHANDLED', safeJson(e.reason)));

  els.btnCopyLog.addEventListener('click', async () => {
    const text = `UA: ${navigator.userAgent}\nURL: ${location.href}\nsecure: ${window.isSecureContext}\n\n` + els.log.textContent;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text; document.body.appendChild(ta); ta.select();
      document.execCommand('copy'); ta.remove();
    }
    els.btnCopyLog.textContent = 'コピーしました';
    setTimeout(() => (els.btnCopyLog.textContent = 'ログをコピー'), 1500);
  });
  els.btnClearLog.addEventListener('click', () => (els.log.textContent = ''));

  // ---------------- 設定 ----------------
  const SETTINGS_KEY = 'pdfcam-settings';
  const defaults = { quality: 0.8, maxEdge: 2000, pageSize: 'fit', margin: 0, gray: false, guideMode: 'landscape', crop: true, fileName: '' };
  let settings = { ...defaults };
  try { Object.assign(settings, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')); } catch { /* 無視 */ }

  function applySettingsToUi() {
    els.quality.value = settings.quality;
    els.qualityOut.textContent = Math.round(settings.quality * 100);
    els.maxEdge.value = settings.maxEdge;
    els.pageSize.value = settings.pageSize;
    els.margin.value = settings.margin;
    els.gray.checked = settings.gray;
    els.guideMode.value = settings.guideMode;
    els.crop.checked = settings.crop;
    els.crop.disabled = settings.guideMode === 'off';
    els.fileName.value = settings.fileName;
  }
  function readSettingsFromUi() {
    settings = {
      quality: Number(els.quality.value),
      maxEdge: Number(els.maxEdge.value),
      pageSize: els.pageSize.value,
      margin: Number(els.margin.value),
      gray: els.gray.checked,
      guideMode: els.guideMode.value,
      crop: els.crop.checked,
      fileName: els.fileName.value.trim(),
    };
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* 無視 */ }
    applySettingsToUi();
    updateGuide();
  }
  ['quality', 'maxEdge', 'pageSize', 'margin', 'gray', 'guideMode', 'crop', 'fileName'].forEach((k) => {
    els[k].addEventListener(k === 'quality' || k === 'fileName' ? 'input' : 'change', () => {
      readSettingsFromUi();
      if (k !== 'fileName') log('設定変更', k, settings[k]);
    });
  });
  applySettingsToUi();

  // ---------------- IndexedDB（リロードやタブ破棄でも写真が消えないように） ----------------
  let db = null;
  function openDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('pdfcam', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('photos', { keyPath: 'id' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  function dbRun(mode, fn) {
    if (!db) return Promise.resolve(null);
    return new Promise((resolve, reject) => {
      const tx = db.transaction('photos', mode);
      const req = fn(tx.objectStore('photos'));
      tx.oncomplete = () => resolve(req ? req.result : null);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }
  const dbPut = (rec) => dbRun('readwrite', (s) => { s.put(rec); }).catch((e) => log('DB保存失敗', e));
  const dbDelete = (id) => dbRun('readwrite', (s) => { s.delete(id); }).catch((e) => log('DB削除失敗', e));
  const dbClear = () => dbRun('readwrite', (s) => { s.clear(); }).catch((e) => log('DBクリア失敗', e));
  const dbSaveOrder = () => dbRun('readwrite', (s) => {
    items.forEach((it, i) => { it.order = i; s.put(toRecord(it)); });
  }).catch((e) => log('DB並び保存失敗', e));
  const toRecord = (it) => ({ id: it.id, blob: it.blob, w: it.w, h: it.h, rot: it.rot, order: it.order });

  // ---------------- 写真リスト ----------------
  /** @type {{id:string, blob:Blob, w:number, h:number, rot:number, order:number, url:string}[]} */
  let items = [];

  async function addItem(blob, w, h) {
    const it = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, blob, w, h, rot: 0, order: items.length, url: URL.createObjectURL(blob) };
    items.push(it);
    renderThumbs();
    await dbPut(toRecord(it));
    log(`追加 #${items.length} ${w}x${h} ${(blob.size / 1024).toFixed(0)}KB`);
  }

  function removeItem(idx) {
    const [it] = items.splice(idx, 1);
    URL.revokeObjectURL(it.url);
    dbDelete(it.id);
    dbSaveOrder();
    renderThumbs();
    log(`削除 #${idx + 1}`);
  }

  function moveItem(idx, dir) {
    const j = idx + dir;
    if (j < 0 || j >= items.length) return;
    [items[idx], items[j]] = [items[j], items[idx]];
    dbSaveOrder();
    renderThumbs();
  }

  function rotateItem(idx) {
    const it = items[idx];
    it.rot = (it.rot + 90) % 360;
    dbPut(toRecord(it));
    renderThumbs();
    log(`回転 #${idx + 1} → ${it.rot}°`);
  }

  function renderThumbs() {
    els.thumbs.textContent = '';
    items.forEach((it, i) => {
      const li = document.createElement('li');
      li.className = 'thumb';
      li.innerHTML = `
        <div class="imgbox"><img alt="" class="r${it.rot}" style="transform:rotate(${it.rot}deg)"><span class="no">${i + 1}</span></div>
        <div class="tools">
          <button data-act="left" title="前へ" ${i === 0 ? 'disabled' : ''}>◀</button>
          <button data-act="rot" title="回転">⟳</button>
          <button data-act="right" title="後へ" ${i === items.length - 1 ? 'disabled' : ''}>▶</button>
          <button data-act="del" class="del" title="削除">✕</button>
        </div>`;
      li.querySelector('img').src = it.url;
      li.querySelector('.tools').addEventListener('click', (e) => {
        const act = e.target.closest('button')?.dataset.act;
        if (act === 'left') moveItem(i, -1);
        else if (act === 'right') moveItem(i, 1);
        else if (act === 'rot') rotateItem(i);
        else if (act === 'del') removeItem(i);
      });
      els.thumbs.appendChild(li);
    });
    const n = items.length;
    els.count.textContent = n;
    els.count.parentElement.classList.toggle('full', n >= MAX_PAGES);
    els.empty.hidden = n > 0;
    els.btnMakePdf.disabled = n === 0;
    els.btnClear.disabled = n === 0;
    els.btnShutter.disabled = !stream || n >= MAX_PAGES;
  }

  els.btnClear.addEventListener('click', async () => {
    if (!confirm(`${items.length}枚の写真をすべて削除しますか？`)) return;
    items.forEach((it) => URL.revokeObjectURL(it.url));
    items = [];
    await dbClear();
    renderThumbs();
    log('全削除');
  });

  // ---------------- 画像ユーティリティ ----------------
  const canvasToBlob = (canvas, q) => new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob失敗'))), 'image/jpeg', q));

  function loadImage(blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('画像の読み込みに失敗')); };
      img.src = url; // EXIFの向きはブラウザが自動適用する
    });
  }

  function releaseCanvas(c) { c.width = 0; c.height = 0; } // iOSのcanvasメモリ上限対策

  // ---------------- カメラ ----------------
  let stream = null;

  async function startCamera() {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      showCamMessage('この接続（HTTP）ではカメラを直接使えません。\nHTTPS で開くか、下の「端末のカメラアプリで撮る」「写真を選ぶ」を使ってください。', false);
      log('getUserMedia 利用不可', { secure: window.isSecureContext });
      return;
    }
    try {
      showCamMessage('カメラを起動しています…', false);
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } },
      });
      els.video.srcObject = stream;
      await els.video.play().catch(() => {});
      await waitVideoReady();
      const track = stream.getVideoTracks()[0];
      log('カメラ起動', track.label, `${els.video.videoWidth}x${els.video.videoHeight}`);
      // オートフォーカスを連続モードにできる端末では設定
      try {
        const caps = track.getCapabilities?.();
        if (caps?.focusMode?.includes('continuous')) await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] });
      } catch { /* 非対応 */ }
      els.camMessage.hidden = true;
      updateGuide();
    } catch (e) {
      stream = null;
      log('カメラ起動失敗', e);
      showCamMessage(`カメラを起動できませんでした（${e.name}）。\n権限を確認するか「端末のカメラアプリで撮る」を使ってください。`, true);
    }
    renderThumbs();
  }

  function waitVideoReady() {
    if (els.video.videoWidth) return Promise.resolve();
    return new Promise((resolve) => els.video.addEventListener('loadedmetadata', resolve, { once: true }));
  }

  function stopCamera() {
    if (!stream) return;
    stream.getTracks().forEach((t) => t.stop());
    stream = null;
    els.video.srcObject = null;
    log('カメラ停止');
    renderThumbs();
  }

  function showCamMessage(text, showButton) {
    els.camMessage.hidden = false;
    els.camMessageText.innerText = text;
    els.btnStartCam.hidden = !showButton;
  }

  els.btnStartCam.addEventListener('click', startCamera);

  // 画面を離れたらカメラを止め、戻ったら再開（バッテリー節約）
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (stream) { stopCamera(); resumeOnVisible = true; }
    } else if (resumeOnVisible) {
      resumeOnVisible = false;
      startCamera();
    }
  });
  let resumeOnVisible = false;

  // ガイド枠（表示座標）
  function guideRectCss() {
    const ratio = GUIDE_RATIOS[settings.guideMode];
    if (!ratio) return null;
    const cw = els.viewfinder.clientWidth, ch = els.viewfinder.clientHeight;
    let w = cw * 0.88, h = w / ratio;
    if (h > ch * 0.88) { h = ch * 0.88; w = h * ratio; }
    return { x: (cw - w) / 2, y: (ch - h) / 2, w, h };
  }
  function updateGuide() {
    const r = guideRectCss();
    els.guide.hidden = !r;
    if (!r) return;
    Object.assign(els.guide.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
  }
  window.addEventListener('resize', updateGuide);

  // 表示座標のガイド枠 → 映像のピクセル座標（object-fit: cover を考慮）
  function guideRectInVideo() {
    const r = guideRectCss();
    const vw = els.video.videoWidth, vh = els.video.videoHeight;
    if (!r) return { x: 0, y: 0, w: vw, h: vh };
    const cw = els.viewfinder.clientWidth, ch = els.viewfinder.clientHeight;
    const s = Math.max(cw / vw, ch / vh);
    const ox = (cw - vw * s) / 2, oy = (ch - vh * s) / 2;
    let x = (r.x - ox) / s, y = (r.y - oy) / s, w = r.w / s, h = r.h / s;
    x = Math.max(0, x); y = Math.max(0, y);
    w = Math.min(vw - x, w); h = Math.min(vh - y, h);
    return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
  }

  let capturing = false;
  async function captureFromVideo() {
    if (!stream || capturing) return;
    if (items.length >= MAX_PAGES) { alert(`最大${MAX_PAGES}枚までです`); return; }
    capturing = true;
    flash();
    try {
      const src = settings.crop ? guideRectInVideo() : { x: 0, y: 0, w: els.video.videoWidth, h: els.video.videoHeight };
      const s = Math.min(1, STORE_LONG_EDGE / Math.max(src.w, src.h));
      const c = document.createElement('canvas');
      c.width = Math.round(src.w * s); c.height = Math.round(src.h * s);
      c.getContext('2d').drawImage(els.video, src.x, src.y, src.w, src.h, 0, 0, c.width, c.height);
      const blob = await canvasToBlob(c, STORE_QUALITY);
      const { width, height } = c;
      releaseCanvas(c);
      await addItem(blob, width, height);
    } catch (e) {
      log('撮影失敗', e);
    } finally {
      capturing = false;
    }
  }
  els.btnShutter.addEventListener('click', captureFromVideo);

  function flash() {
    els.flash.classList.add('on');
    requestAnimationFrame(() => requestAnimationFrame(() => els.flash.classList.remove('on')));
    navigator.vibrate?.(30);
  }

  // ---------------- ファイルからの追加 ----------------
  async function addFiles(fileList) {
    const files = [...fileList].filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|heic|webp)$/i.test(f.name));
    const room = MAX_PAGES - items.length;
    if (files.length > room) alert(`最大${MAX_PAGES}枚までのため、先頭の${room}枚だけ追加します`);
    for (const f of files.slice(0, Math.max(0, room))) {
      try {
        const img = await loadImage(f);
        const s = Math.min(1, STORE_LONG_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        const blob = await canvasToBlob(c, STORE_QUALITY);
        const { width, height } = c;
        releaseCanvas(c);
        await addItem(blob, width, height);
      } catch (e) {
        log('読み込み失敗', f.name, e);
      }
    }
  }
  els.filePick.addEventListener('change', async (e) => { await addFiles(e.target.files); e.target.value = ''; });
  els.fileCapture.addEventListener('change', async (e) => { await addFiles(e.target.files); e.target.value = ''; });

  // ---------------- PDF作成 ----------------
  let lastPdf = null; // { blob, url, name }

  async function renderPage(it) {
    const img = await loadImage(it.blob);
    const s = Math.min(1, settings.maxEdge / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * s), h = Math.round(img.naturalHeight * s);
    const swap = it.rot === 90 || it.rot === 270;
    const c = document.createElement('canvas');
    c.width = swap ? h : w; c.height = swap ? w : h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate((it.rot * Math.PI) / 180);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (settings.gray) {
      const d = ctx.getImageData(0, 0, c.width, c.height);
      const p = d.data;
      for (let i = 0; i < p.length; i += 4) {
        const y = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
        p[i] = p[i + 1] = p[i + 2] = y;
      }
      ctx.putImageData(d, 0, 0);
    }
    const blob = await canvasToBlob(c, settings.quality);
    const page = { jpeg: new Uint8Array(await blob.arrayBuffer()), w: c.width, h: c.height };
    releaseCanvas(c);
    return page;
  }

  function makeFileName() {
    const d = new Date();
    const p = (v) => String(v).padStart(2, '0');
    const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
    const base = (settings.fileName || 'scan').replace(/[\\/:*?"<>|]/g, '_');
    return `${base}_${stamp}.pdf`;
  }

  els.btnMakePdf.addEventListener('click', async () => {
    if (!items.length) return;
    readSettingsFromUi();
    els.btnMakePdf.disabled = true;
    els.result.hidden = false;
    els.resultActions.hidden = true;
    els.progressBar.style.width = '0%';
    const t0 = performance.now();
    log('PDF作成開始', { pages: items.length, ...settings });
    try {
      const pages = [];
      for (let i = 0; i < items.length; i++) {
        els.resultText.textContent = `変換中… ${i + 1} / ${items.length}`;
        pages.push(await renderPage(items[i]));
        els.progressBar.style.width = `${((i + 1) / items.length) * 100}%`;
      }
      const blob = MiniPdf.makePdf(pages, { pageSize: settings.pageSize, margin: settings.margin });
      if (lastPdf) URL.revokeObjectURL(lastPdf.url);
      lastPdf = { blob, url: URL.createObjectURL(blob), name: makeFileName() };
      els.btnDownload.href = lastPdf.url;
      els.btnDownload.download = lastPdf.name;
      const mb = (blob.size / 1024 / 1024).toFixed(2);
      const sec = ((performance.now() - t0) / 1000).toFixed(1);
      els.resultText.textContent = `完成：${lastPdf.name}（${items.length}ページ / ${mb}MB）`;
      els.resultActions.hidden = false;
      els.btnShare.hidden = !canShareFile(lastPdf);
      log(`PDF作成完了 ${mb}MB ${sec}秒`);
    } catch (e) {
      els.resultText.textContent = `失敗しました：${e.message}`;
      log('PDF作成失敗', e);
    } finally {
      els.btnMakePdf.disabled = items.length === 0;
    }
  });

  function pdfFile(p) { return new File([p.blob], p.name, { type: 'application/pdf' }); }
  function canShareFile(p) {
    try { return !!navigator.canShare?.({ files: [pdfFile(p)] }); } catch { return false; }
  }
  els.btnShare.addEventListener('click', async () => {
    if (!lastPdf) return;
    try {
      await navigator.share({ files: [pdfFile(lastPdf)], title: lastPdf.name });
      log('共有完了');
    } catch (e) {
      log('共有キャンセル/失敗', e);
    }
  });
  els.btnOpen.addEventListener('click', () => { if (lastPdf) window.open(lastPdf.url, '_blank'); });

  // ---------------- 起動 ----------------
  (async () => {
    log('起動', { secure: window.isSecureContext, ua: navigator.userAgent });
    try {
      db = await openDb();
      const recs = (await dbRun('readonly', (s) => s.getAll())) || [];
      recs.sort((a, b) => a.order - b.order);
      items = recs.slice(0, MAX_PAGES).map((r) => ({ ...r, url: URL.createObjectURL(r.blob) }));
      if (items.length) log(`前回の写真 ${items.length}枚を復元`);
    } catch (e) {
      db = null;
      log('IndexedDB 利用不可（リロードで写真は消えます）', e);
    }
    renderThumbs();
    startCamera();
  })();
})();
