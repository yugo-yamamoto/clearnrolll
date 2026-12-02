// 依存なしの最小PDFライター。JPEGをそのまま（DCTDecode）埋め込み、1画像 = 1ページで出力する。
(function (global) {
  'use strict';

  const MM = 72 / 25.4;          // 1mm = 2.8346pt
  const A4 = { w: 595.28, h: 841.89 };
  const FIT_LONG_EDGE = A4.h;    // 「写真に合わせる」時のページ長辺（A4長辺と同じ）

  const num = (n) => String(Math.round(n * 100) / 100);

  // ページサイズと画像配置を決める
  function layout(imgW, imgH, pageSize, marginMm) {
    const m = (marginMm || 0) * MM;
    let pw, ph;
    if (pageSize === 'fit') {
      const s = FIT_LONG_EDGE / Math.max(imgW, imgH);
      pw = imgW * s + m * 2;
      ph = imgH * s + m * 2;
    } else {
      const portrait = pageSize === 'a4p' || (pageSize === 'a4auto' && imgH >= imgW);
      pw = portrait ? A4.w : A4.h;
      ph = portrait ? A4.h : A4.w;
    }
    const aw = pw - m * 2, ah = ph - m * 2;
    const s = Math.min(aw / imgW, ah / imgH);
    const dw = imgW * s, dh = imgH * s;
    return { pw, ph, dw, dh, dx: (pw - dw) / 2, dy: (ph - dh) / 2 };
  }

  /**
   * @param {{jpeg: Uint8Array, w: number, h: number}[]} pages
   * @param {{pageSize: string, margin: number, title?: string}} opt
   * @returns {Blob}
   */
  function makePdf(pages, opt) {
    const enc = new TextEncoder();
    const parts = [];
    const offsets = [];
    let pos = 0;
    const push = (x) => {
      const b = typeof x === 'string' ? enc.encode(x) : x;
      parts.push(b);
      pos += b.length;
    };
    const obj = (id, writeBody) => {
      offsets[id] = pos;
      push(`${id} 0 obj\n`);
      writeBody();
      push('\nendobj\n');
    };

    const n = pages.length;
    // 1: Catalog, 2: Pages, 3: Info, 以降ページごとに [Page, Image, Contents]
    const pageId = (i) => 4 + i * 3;
    const total = 3 + n * 3;

    push('%PDF-1.4\n');
    push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])); // バイナリ判定用コメント

    obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
    obj(2, () => push(`<< /Type /Pages /Kids [${pages.map((_, i) => `${pageId(i)} 0 R`).join(' ')}] /Count ${n} >>`));
    obj(3, () => push(`<< /Producer (pdfcam) /CreationDate (D:${pdfDate(new Date())}) >>`));

    pages.forEach((p, i) => {
      const pid = pageId(i), iid = pid + 1, cid = pid + 2;
      const L = layout(p.w, p.h, opt.pageSize, opt.margin);
      obj(pid, () => push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(L.pw)} ${num(L.ph)}] ` +
        `/Resources << /XObject << /Im0 ${iid} 0 R >> >> /Contents ${cid} 0 R >>`));
      obj(iid, () => {
        push(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} ` +
          `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
        push(p.jpeg);
        push('\nendstream');
      });
      const content = `q ${num(L.dw)} 0 0 ${num(L.dh)} ${num(L.dx)} ${num(L.dy)} cm /Im0 Do Q`;
      obj(cid, () => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
    });

    const xref = pos;
    let x = `xref\n0 ${total + 1}\n0000000000 65535 f \n`;
    for (let k = 1; k <= total; k++) x += String(offsets[k]).padStart(10, '0') + ' 00000 n \n';
    push(x);
    push(`trailer\n<< /Size ${total + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

    return new Blob(parts, { type: 'application/pdf' });
  }

  function pdfDate(d) {
    const p = (v) => String(v).padStart(2, '0');
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  }

  global.MiniPdf = { makePdf, layout };
})(window);
