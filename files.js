/* Чтение файлов клиента для ИИ-консультанта — прямо в браузере: PDF, Excel, Word, Блокнот.
   Сам файл на сервер не уходит, отправляется только его текст (у скана PDF — картинки страниц).
   Библиотеки (папка vendor, лицензия Apache-2.0) загружаются, только когда клиент выбрал такой файл. */
(function () {
  var MAXB = 15 * 1024 * 1024, MAXL = 250, MAXC = 14000, base = 'vendor/';
  var err = function (t) { var e = new Error(t); e.nice = true; return e; };
  var lib = {};
  function xlsx() { return lib.x || (lib.x = new Promise(function (ok, no) { if (window.XLSX) return ok(window.XLSX); var s = document.createElement('script'); s.src = base + 'xlsx.full.min.js'; s.onload = function () { ok(window.XLSX); }; s.onerror = function () { lib.x = null; no(err('Не загрузилось чтение файлов. Проверьте интернет и попробуйте ещё раз.')); }; document.head.appendChild(s); })); }
  function pdfjs() { return lib.p || (lib.p = import(new URL(base + 'pdf.min.mjs', document.baseURI).href).then(function (m) { m.GlobalWorkerOptions.workerSrc = new URL(base + 'pdf.worker.min.mjs', document.baseURI).href; return m; }, function () { lib.p = null; throw err('Этот браузер не смог открыть PDF. Пришлите скриншот списка.'); })); }
  // строки: лишние пробелы и пустые ячейки убираем
  function tidy(t) {
    return String(t).replace(/\r\n?/g, '\n').split('\n').map(function (l) { return l.replace(/[\u0000-\u0008\u000b-\u001f\ufffe\uffff]/g, ' ').split(/\s*\|\s*|\t/).map(function (c) { return c.replace(/\s+/g, ' ').trim(); }).filter(Boolean).join(' | '); }).filter(Boolean);
  }
  function done(lines) {
    var text = lines.join('\n'); if (text.replace(/[^a-zа-яё0-9]/gi, '').length < 4) throw err('В файле не нашлось текста. Пришлите фото или скриншот списка.');
    if (lines.length > MAXL || text.length > MAXC) throw err('Файл слишком большой: ' + lines.length + ' строк. Пришлите только тот список, который нужно подобрать (до ' + MAXL + ' строк).');
    return { text: text, lines: lines.length };
  }
  function decode(b) { // Блокнот: UTF-8, UTF-16 или старая кодировка Windows
    if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b); if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { return new TextDecoder('windows-1251').decode(b); }
  }
  async function readSheet(b) {
    var X = await xlsx(), wb; try { wb = X.read(b, { type: 'array', cellFormula: false, cellHTML: false, sheetRows: 2000 }); } catch (e) { throw err(/password|encrypt/i.test(String(e && e.message)) ? 'Файл Excel под паролем. Снимите пароль или пришлите скриншот.' : 'Не получилось открыть Excel. Пришлите скриншот списка.'); }
    var hid = (wb.Workbook && wb.Workbook.Sheets) || [], out = [];
    wb.SheetNames.forEach(function (n, i) { if (hid[i] && hid[i].Hidden) return; var L = tidy(X.utils.sheet_to_csv(wb.Sheets[n], { FS: '\t', blankrows: false, forceQuotes: false }).replace(/"((?:[^"]|"")*)"/g, function (m, t) { return t.replace(/""/g, '"').replace(/\n/g, ' '); })); if (L.length && wb.SheetNames.length > 1) out.push('Лист «' + n + '»'); out = out.concat(L); });
    return done(out);
  }
  var part = function (z, re) { var i = z.FullPaths.findIndex(function (p) { return re.test(p); }); return i < 0 ? null : new Uint8Array(z.FileIndex[i].content); };
  async function readDocx(z) {
    var x = part(z, /word\/document\.xml$/); if (!x) throw err('Не получилось открыть Word. Пришлите PDF или скриншот списка.');
    var d = new DOMParser().parseFromString(new TextDecoder().decode(x), 'application/xml'), W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', out = [];
    var txt = function (n) { var s = ''; (function go(e) { for (var c = e.firstChild; c; c = c.nextSibling) { if (c.localName === 't' && c.namespaceURI === W) s += c.textContent; else if (c.localName === 'tab') s += ' '; else if (c.localName === 'br' || c.localName === 'cr') s += '\n'; else if (c.localName !== 'Fallback' && c.localName !== 'del') { go(c); if (c.localName === 'p') s += '\n'; } } })(n); return s; };
    var body = d.getElementsByTagNameNS(W, 'body')[0];
    (function block(e) { for (var c = e && e.firstChild; c; c = c.nextSibling) { if (c.localName === 'p') out.push(txt(c)); else if (c.localName === 'tbl') { var rows = c.getElementsByTagNameNS(W, 'tr'); for (var i = 0; i < rows.length; i++) { var cells = []; for (var k = rows[i].firstChild; k; k = k.nextSibling) if (k.localName === 'tc') cells.push(txt(k).replace(/\s+/g, ' ').trim()); out.push(cells.join(' | ')); } } else if (c.localName === 'sdt' || c.localName === 'sdtContent') block(c); } })(body);
    var L = tidy(out.join('\n')); if (L.join('').length > 15) return done(L);
    var im = part(z, /word\/media\/[^/]+\.(png|jpe?g)$/i); if (im) return { image: new Blob([im], { type: im[0] === 0x89 ? 'image/png' : 'image/jpeg' }) }; // в Word вставлен скриншот
    return done(L);
  }
  function readDoc(z) { // старый Word (.doc): таблица кусков текста
    var w = part(z, /(^|\/)WordDocument$/); if (!w) throw err('Не получилось открыть Word. Сохраните файл как .docx или PDF.');
    var V = function (u) { return new DataView(u.buffer, u.byteOffset, u.byteLength); }, dv = V(w), fl = dv.getUint16(10, true); if (fl & 0x100) throw err('Файл Word под паролем. Снимите пароль или пришлите скриншот.');
    var t = part(z, fl & 0x200 ? /(^|\/)1Table$/ : /(^|\/)0Table$/), tv = V(t), p = dv.getUint32(0x1a2, true), end = p + dv.getUint32(0x1a6, true), s = '';
    while (p < end && t[p] === 1) p += 3 + tv.getUint16(p + 1, true);
    if (t[p] !== 2) throw err('Не получилось открыть Word. Сохраните файл как .docx или PDF.');
    var n = (tv.getUint32(p + 1, true) - 4) / 12; p += 5;
    for (var i = 0; i < n; i++) { var c = tv.getUint32(p + 4 * i + 4, true) - tv.getUint32(p + 4 * i, true), f = tv.getUint32(p + 4 * (n + 1) + 8 * i + 2, true), one = f & 0x40000000, o = one ? (f & 0x3fffffff) >>> 1 : f; s += new TextDecoder(one ? 'windows-1252' : 'utf-16le').decode(w.subarray(o, o + (one ? c : 2 * c))); }
    return done(tidy(s.replace(/\u0013[^\u0014\u0015]*\u0014?/g, '').replace(/\u0015/g, '').replace(/\u0007\u0007/g, '\n').replace(/\u0007/g, ' | ').replace(/[\r\u000b\u000c]/g, '\n')));
  }
  async function readPdf(b) {
    var P = await pdfjs(), d; try { d = await P.getDocument({ data: b, isEvalSupported: false, useSystemFonts: true, verbosity: 0 }).promise; } catch (e) { throw err(/password/i.test(String(e && e.name)) ? 'PDF под паролем. Снимите пароль или пришлите скриншот.' : 'Не получилось открыть PDF. Пришлите скриншот списка.'); }
    try {
      var out = [], n = Math.min(d.numPages, 15);
      for (var i = 1; i <= n; i++) {
        var pg = await d.getPage(i), it = (await pg.getTextContent()).items.filter(function (x) { return x.str && x.str.trim(); }).map(function (x) { return { s: x.str, x: x.transform[4], y: x.transform[5], w: x.width, h: Math.abs(x.transform[3]) || x.height || 10 }; });
        it.sort(function (a, c) { return Math.abs(a.y - c.y) > Math.min(a.h, c.h) * 0.4 ? c.y - a.y : a.x - c.x; });
        var cur = null; it.forEach(function (x) { if (!cur || Math.abs(cur.y - x.y) > Math.min(cur.h, x.h) * 0.5) { cur = { y: x.y, h: x.h, e: x.x + x.w, s: x.s }; out.push(cur); } else { var g = x.x - cur.e; cur.s += (g > x.h * 1.2 ? ' | ' : g > x.h * 0.12 ? ' ' : '') + x.s; cur.e = x.x + x.w; } });
      }
      var L = tidy(out.map(function (l) { return l.s; }).join('\n')), T = L.join(''), good = (T.match(/[a-zа-яё0-9]/gi) || []).length;
      if (good >= 15 && good > T.replace(/\s/g, '').length * 0.6) return done(L);
      var pages = []; // скан или «битый» текст — отправляем как фото, до трёх страниц
      for (var j = 1; j <= Math.min(d.numPages, 3); j++) { var q = await d.getPage(j), v0 = q.getViewport({ scale: 1 }), v = q.getViewport({ scale: 1700 / Math.max(v0.width, v0.height) }), c = document.createElement('canvas'); c.width = Math.round(v.width); c.height = Math.round(v.height); await q.render({ canvasContext: c.getContext('2d'), viewport: v }).promise; pages.push(c); }
      return { pages: pages, more: d.numPages > 3 };
    } finally { d.destroy(); }
  }
  // фото уменьшаем прямо в браузере: длинная сторона до 1800 px, JPEG — быстро уходит и с телефона
  async function shrink(file) {
    var u = URL.createObjectURL(file), im = new Image(); try { await new Promise(function (ok, no) { im.onload = ok; im.onerror = no; im.src = u; }); } catch (e) { throw err('Не получилось открыть фото. Пришлите JPG или PNG.'); } finally { URL.revokeObjectURL(u); }
    var draw = function (max, q) { var k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k)); var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', q); };
    var full = draw(1800, 0.86); if (full.length > 2.4e6) full = draw(1500, 0.75);
    return { images: [full], thumb: draw(320, 0.7) };
  }
  // → {text, lines} | {pages:[canvas]} | {image:Blob}
  window.BC_FILE = {
    accept: 'image/*,.pdf,.xlsx,.xls,.xlsm,.xlsb,.ods,.csv,.docx,.doc,.txt,application/pdf,text/plain,text/csv',
    isDoc: function (f) { return !/^image\//.test(f.type || '') && !/\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/i.test(f.name || ''); },
    // готово к отправке: {images:[dataURL], thumb} — фото; {doc, name, info, text | images} — файл. Ошибка — с понятным клиенту текстом
    prepare: async function (f) {
      if (!f.name || !this.isDoc(f)) return shrink(f);
      var name = String(f.name).slice(0, 80), r; try { r = await this.read(f); } catch (e) { throw e && e.nice ? e : err('Не получилось открыть файл. Пришлите скриншот списка.'); }
      if (r.image) return shrink(r.image);
      if (r.text) return { doc: true, name: name, text: r.text, info: 'Файл прочитан, строк: ' + r.lines + '.' };
      var jp = function (q, k) { return r.pages.map(function (c) { var d = document.createElement('canvas'); d.width = Math.round(c.width * k); d.height = Math.round(c.height * k); d.getContext('2d').drawImage(c, 0, 0, d.width, d.height); return d.toDataURL('image/jpeg', q); }); };
      var im = jp(0.8, 1); if (im.join('').length > 2.5e6) im = jp(0.65, 0.8);
      return { doc: true, name: name, images: im, info: r.more ? 'Возьму первые 3 страницы.' : 'Файл готов.' };
    },
    read: async function (f) {
      if (f.size > MAXB) throw err('Файл больше 15 МБ. Пришлите только нужный список или скриншот.'); if (!f.size) throw err('Файл пустой.');
      var b = new Uint8Array(await f.arrayBuffer()), ext = ((f.name || '').match(/\.([a-z0-9]+)$/i) || [])[1] || ''; ext = ext.toLowerCase();
      var zip = b[0] === 0x50 && b[1] === 0x4b, ole = b[0] === 0xd0 && b[1] === 0xcf, pdf = b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46;
      if (pdf) return readPdf(b);
      if (zip || ole) { var z; try { z = (await xlsx()).CFB.read(b, { type: 'array' }); } catch (e) { if (e.nice) throw e; throw err('Не получилось открыть файл. Пришлите скриншот списка.'); }
        var has = function (re) { return z.FullPaths.some(function (p) { return re.test(p); }); };
        if (has(/word\/document\.xml$/)) return readDocx(z); if (has(/(^|\/)WordDocument$/)) return readDoc(z);
        if (has(/(^|\/)(Workbook|Book)$/i) || has(/xl\/workbook\.(xml|bin)$/) || (ext === 'ods' && has(/content\.xml$/))) return readSheet(b);
        throw err(has(/EncryptedPackage$/) ? 'Файл под паролем. Снимите пароль или пришлите скриншот.' : 'Такой файл открыть не получится. Подойдут PDF, Excel, Word, Блокнот или фото.'); }
      if (/^(txt|csv|text|log|md|tsv)$/.test(ext) || /^text\//.test(f.type || '')) { var t = decode(b); return done(tidy(ext === 'csv' ? t.replace(/;/g, ' | ').replace(/"/g, '') : t)); }
      if (/^xls/.test(ext)) return readSheet(b); // бывает «xls», который на деле таблица HTML
      throw err('Такой файл открыть не получится. Подойдут PDF, Excel, Word, Блокнот или фото.');
    },
  };
})();
