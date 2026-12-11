'use strict';

/*
 * New project from a file or text.
 * The user drops (or picks, or pastes) a brief, an email, a document, a picture or a link.
 * The app reads it, guesses the project name, client, price and deadline, and fills in the form.
 * Everything happens in the browser: nothing is uploaded and the file is not kept.
 *
 * Importer.analyze({ files, text, url }, { clients, lang }) -> Promise<draft>
 *   draft = { name, client, price, deadline, notes, found: ['name', 'client', …], source }
 */
const Importer = (() => {
  const MAX_TEXT_BYTES = 5 * 1024 * 1024;   // text files bigger than this: use only the name
  const MAX_PACKED_BYTES = 30 * 1024 * 1024; // .docx / .pdf bigger than this: use only the name
  const TEXT_EXT = new Set(['txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'xml', 'log', 'yaml', 'yml', 'ini']);
  const OFFICE = {
    docx: [/^word\/document\.xml$/],
    pptx: [/^ppt\/slides\/slide\d+\.xml$/],
    xlsx: [/^xl\/sharedStrings\.xml$/],
    odt: [/^content\.xml$/], odp: [/^content\.xml$/], ods: [/^content\.xml$/],
  };
  const OFFICE_TITLE = [/^docProps\/core\.xml$/, /^meta\.xml$/];

  const extOf = name => (String(name).match(/\.([a-z0-9]{1,6})$/i)?.[1] || '').toLowerCase();
  const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
  const capital = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  const norm = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

  /* ---------------- reading ---------------- */

  /** Bytes -> text. Tries UTF-8 first, then Windows-1251 (old Russian files). */
  function decodeText(bytes, charset) {
    if (charset) {
      try { return new TextDecoder(charset).decode(bytes); } catch { /* unknown charset */ }
    }
    const utf8 = new TextDecoder('utf-8').decode(bytes);
    const broken = (utf8.match(/�/g) || []).length;
    if (broken > 3 && broken > utf8.length / 200) {
      try { return new TextDecoder('windows-1251').decode(bytes); } catch { /* keep utf-8 */ }
    }
    return utf8.replace(/^﻿/, '');
  }

  const latin1 = bytes => {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return s;
  };

  /** Unpack compressed data. Keeps what was unpacked even if extra bytes follow (common in PDF files). */
  async function inflate(bytes, format) {
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format)).getReader();
    const chunks = [];
    let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        size += value.length;
      }
    } catch (err) {
      if (!size) throw err;
    }
    const out = new Uint8Array(size);
    let at = 0;
    for (const c of chunks) { out.set(c, at); at += c.length; }
    return out;
  }

  function decodeEntities(s) {
    return s.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|apos|nbsp);/gi, (m, e) => {
      const k = e.toLowerCase();
      if (k[0] === '#') return String.fromCodePoint(parseInt(k[1] === 'x' ? k.slice(2) : k.slice(1), k[1] === 'x' ? 16 : 10));
      return { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: ' ' }[k];
    });
  }

  /** Text from Word / PowerPoint / Excel / OpenDocument XML. */
  function xmlToText(xml) {
    return decodeEntities(xml
      .replace(/<\/(w:p|a:p|text:p|text:h|si|table:table-row)>/g, '\n')
      .replace(/<(w:tab|w:br|text:tab|text:line-break|text:s)\b[^>]*\/?>/g, ' ')
      .replace(/<[^>]+>/g, ''));
  }

  /** A tiny ZIP reader (Office files are ZIP archives). Returns { path: text } for the wanted paths. */
  async function unzip(buffer, wanted) {
    const v = new DataView(buffer);
    let eocd = -1;
    for (let i = buffer.byteLength - 22; i >= Math.max(0, buffer.byteLength - 65557); i--) {
      if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) return {};
    const count = v.getUint16(eocd + 10, true);
    let p = v.getUint32(eocd + 16, true);
    const out = {};
    const utf8 = new TextDecoder();
    for (let n = 0; n < count && p + 46 <= buffer.byteLength; n++) {
      if (v.getUint32(p, true) !== 0x02014b50) break;
      const method = v.getUint16(p + 10, true);
      const size = v.getUint32(p + 20, true);
      const nameLen = v.getUint16(p + 28, true);
      const skip = nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
      const local = v.getUint32(p + 42, true);
      const name = utf8.decode(new Uint8Array(buffer, p + 46, nameLen));
      p += 46 + skip;
      if (!wanted.some(re => re.test(name))) continue;
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const data = new Uint8Array(buffer, start, size);
      try {
        out[name] = method === 0 ? utf8.decode(data) : method === 8 ? utf8.decode(await inflate(data, 'deflate-raw')) : '';
      } catch { /* damaged part: skip it */ }
    }
    return out;
  }

  async function readOffice(file, ext) {
    const parts = await unzip(await file.arrayBuffer(), [...OFFICE[ext], ...OFFICE_TITLE]);
    const meta = Object.keys(parts).find(k => OFFICE_TITLE.some(re => re.test(k)));
    const title = meta ? clean(decodeEntities((parts[meta].match(/<dc:title>([\s\S]*?)<\/dc:title>/) || [])[1] || '')) : '';
    const body = Object.keys(parts)
      .filter(k => OFFICE[ext].some(re => re.test(k)))
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
      .map(k => xmlToText(parts[k])).join('\n');
    return { title, text: body };
  }

  /* PDF: the document title, plus the text when the PDF keeps it in a simple form. */
  function pdfString(s) {
    if (!s) return '';
    let bytes;
    if (s[0] === '<') {
      const hex = s.replace(/[<>\s]/g, '');
      bytes = Uint8Array.from(hex.match(/../g) || [], h => parseInt(h, 16));
    } else {
      const raw = s.slice(1, -1).replace(/\\(\r?\n|[nrtbf()\\]|[0-7]{1,3})/g, (m, e) => {
        if (/^[0-7]/.test(e)) return String.fromCharCode(parseInt(e, 8));
        return { n: '\n', r: '\r', t: '\t', b: '', f: '', '(': '(', ')': ')', '\\': '\\' }[e] ?? '';
      });
      bytes = Uint8Array.from(raw, c => c.charCodeAt(0) & 255);
    }
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
    return latin1(bytes);
  }

  function pdfPageText(content) {
    const lines = [];
    for (const block of content.split(/\bBT\b/).slice(1)) {
      const pieces = [];
      // Each character can be read in only one way here. (An older pattern could read "\" in two ways and
      // froze the page on Russian PDFs, which are full of "\320\237…" codes.)
      const re = /(\((?:\\[\s\S]|[^\\)])*\))\s*(?:Tj|'|")|\[((?:\((?:\\[\s\S]|[^\\)])*\)|<[0-9a-fA-F\s]*>|[^\]()<])*)\]\s*TJ/g;
      let m;
      while ((m = re.exec(block))) {
        if (m[1]) { pieces.push(pdfString(m[1])); continue; }
        let word = '';
        const part = /(\((?:\\[\s\S]|[^\\)])*\))|(-?\d+(?:\.\d+)?)/g;
        let q;
        while ((q = part.exec(m[2]))) {
          if (q[1]) word += pdfString(q[1]);
          else if (Number(q[2]) < -200) word += ' ';
        }
        pieces.push(word);
      }
      if (pieces.length) lines.push(pieces.join(' '));
    }
    return lines.join('\n');
  }

  async function readPdf(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const raw = latin1(bytes);
    const title = clean(pdfString((raw.match(/\/Title\s*(\((?:\\[\s\S]|[^\\)])*\)|<[0-9a-fA-F\s]*>)/) || [])[1]));
    let text = '';
    const re = /stream\r?\n/g;
    let m, streams = 0;
    const stopAt = Date.now() + 4000; // a big PDF must never block the app for long
    while ((m = re.exec(raw)) && streams < 80 && text.length < 20000 && Date.now() < stopAt) {
      const end = raw.indexOf('endstream', m.index);
      if (end < 0) break;
      const dict = raw.slice(raw.lastIndexOf('obj', m.index), m.index);
      re.lastIndex = end;
      if (/\/Subtype\s*\/Image|\/FontFile|\/Length1|\/Type\s*\/(XRef|ObjStm|Metadata)/.test(dict)) continue;
      streams++;
      let data = bytes.subarray(m.index + m[0].length, end);
      try {
        if (/\/FlateDecode/.test(dict)) data = await inflate(data, 'deflate');
        else if (/\/Filter/.test(dict)) continue;
      } catch { continue; }
      if (data.length > 2 * 1024 * 1024) continue; // a page with 2 MB of drawing commands: not worth reading
      const piece = pdfPageText(latin1(data));
      if (piece) text += piece + '\n';
    }
    // Many PDFs store letters as font codes, not real text. Keep the text only if it looks like words.
    const letters = (text.match(/[\p{L}\p{N}\s.,:;!?$€£₽%()\-–—/@"'«»]/gu) || []).length;
    if (text.length < 20 || letters / text.length < 0.9) text = '';
    // PDFs without Unicode text use Latin-1 bytes; turn Windows-1251 Russian back into letters.
    if (/[À-ÿ]{4,}/.test(text) && !/[a-z]{3}/i.test(text.replace(/[À-ÿ]/g, ''))) {
      text = new TextDecoder('windows-1251').decode(Uint8Array.from(text, c => c.charCodeAt(0) & 255));
    }
    return { title, text };
  }

  /* E-mail files (.eml): subject, sender and the text part. */
  function decodeMimeWords(s) {
    return String(s || '').replace(/=\?([^?]+)\?([bq])\?([^?]*)\?=\s*/gi, (m, charset, enc, data) => {
      try {
        const bytes = enc.toLowerCase() === 'b'
          ? Uint8Array.from(atob(data), c => c.charCodeAt(0))
          : Uint8Array.from(data.replace(/_/g, ' ').replace(/=([0-9a-f]{2})/gi, (x, h) => String.fromCharCode(parseInt(h, 16))), c => c.charCodeAt(0));
        return new TextDecoder(charset).decode(bytes);
      } catch { return data; }
    });
  }

  function decodeBody(body, headers) {
    const encoding = (headers.match(/content-transfer-encoding:\s*([\w-]+)/i) || [])[1]?.toLowerCase();
    const charset = (headers.match(/charset="?([\w-]+)"?/i) || [])[1];
    let bytes;
    if (encoding === 'base64') {
      try { bytes = Uint8Array.from(atob(body.replace(/\s+/g, '')), c => c.charCodeAt(0)); } catch { bytes = null; }
    } else if (encoding === 'quoted-printable') {
      const raw = body.replace(/=\r?\n/g, '').replace(/=([0-9a-f]{2})/gi, (m, h) => String.fromCharCode(parseInt(h, 16)));
      bytes = Uint8Array.from(raw, c => c.charCodeAt(0) & 255);
    }
    const text = bytes ? decodeText(bytes, charset) : body;
    return /<html|<body|<div|<p[\s>]/i.test(text) ? htmlToText(text).text : text;
  }

  function parseEmail(raw) {
    const split = raw.search(/\r?\n\r?\n/);
    const head = (split < 0 ? raw : raw.slice(0, split)).replace(/\r?\n[ \t]+/g, ' ');
    let body = split < 0 ? '' : raw.slice(split).replace(/^\s+/, '');
    const header = name => decodeMimeWords((head.match(new RegExp(`^${name}:[ \\t]*(.*)$`, 'im')) || [])[1]);
    const boundary = (head.match(/boundary="?([^";\r\n]+)"?/i) || [])[1];
    if (boundary) {
      const parts = body.split('--' + boundary).map(part => {
        const i = part.search(/\r?\n\r?\n/);
        return i < 0 ? null : { head: part.slice(0, i).replace(/\r?\n[ \t]+/g, ' '), body: part.slice(i).trim() };
      }).filter(Boolean);
      // nested multipart: look one level deeper
      const flat = parts.flatMap(p => {
        const inner = (p.head.match(/boundary="?([^";\r\n]+)"?/i) || [])[1];
        if (!inner) return [p];
        return p.body.split('--' + inner).map(part => {
          const i = part.search(/\r?\n\r?\n/);
          return i < 0 ? null : { head: part.slice(0, i), body: part.slice(i).trim() };
        }).filter(Boolean);
      });
      const pick = flat.find(p => /text\/plain/i.test(p.head)) || flat.find(p => /text\/html/i.test(p.head));
      body = pick ? decodeBody(pick.body, pick.head) : '';
    } else {
      body = decodeBody(body, head);
    }
    return { title: header('Subject'), from: header('From'), text: body };
  }

  function htmlToText(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script, style, noscript').forEach(n => n.remove());
    doc.querySelectorAll('br, p, div, li, tr, h1, h2, h3, h4, h5, h6').forEach(n => n.append('\n'));
    const heading = clean(doc.querySelector('h1')?.textContent);
    return { title: clean(doc.title) || heading, text: doc.body?.textContent || '' };
  }

  function rtfToText(rtf) {
    const charset = /\\ansicpg1251/.test(rtf) ? 'windows-1251' : 'windows-1252';
    const text = rtf
      .replace(/\{\\\*[^{}]*\}/g, '')
      .replace(/\{\\(fonttbl|colortbl|stylesheet|info)[\s\S]*?\}\}/g, '')
      .replace(/\\par[d]?\b/g, '\n')
      .replace(/\\u(-?\d+)\??/g, (m, n) => String.fromCharCode(n < 0 ? 65536 + Number(n) : Number(n)))
      .replace(/(?:\\'[0-9a-f]{2})+/gi, m => new TextDecoder(charset).decode(Uint8Array.from(m.match(/[0-9a-f]{2}/gi), h => parseInt(h, 16))))
      .replace(/\\[a-z]+-?\d* ?/gi, '')
      .replace(/[{}]/g, '');
    return { title: '', text };
  }

  /** Read one file. Unknown formats (pictures, design files, archives, video) give only the file name. */
  async function readFile(file) {
    const ext = extOf(file.name);
    const base = { fileName: file.name, title: '', from: '', text: '' };
    try {
      if (OFFICE[ext] && file.size <= MAX_PACKED_BYTES) return { ...base, ...(await readOffice(file, ext)) };
      if (ext === 'pdf' && file.size <= MAX_PACKED_BYTES) return { ...base, ...(await readPdf(file)) };
      if (file.size > MAX_TEXT_BYTES) return base;
      if (ext === 'eml' || file.type === 'message/rfc822') return { ...base, ...parseEmail(latin1Safe(await file.arrayBuffer())) };
      if (ext === 'html' || ext === 'htm') return { ...base, ...htmlToText(decodeText(new Uint8Array(await file.arrayBuffer()))) };
      if (ext === 'rtf') return { ...base, ...rtfToText(latin1(new Uint8Array(await file.arrayBuffer()))) };
      if (TEXT_EXT.has(ext) || file.type.startsWith('text/')) return { ...base, text: decodeText(new Uint8Array(await file.arrayBuffer())) };
    } catch (err) {
      console.warn('Could not read', file.name, err);
    }
    return base;
  }

  // E-mail headers and parts are ASCII, but some mail programs write 8-bit text: keep it as UTF-8 when possible.
  function latin1Safe(buffer) {
    const bytes = new Uint8Array(buffer);
    const utf8 = new TextDecoder('utf-8').decode(bytes);
    return utf8.includes('�') ? latin1(bytes) : utf8;
  }

  /* ---------------- understanding ---------------- */

  const L = '\\p{L}\\p{N}';
  const word = list => new RegExp(`(?<![${L}])(?:${list})(?![${L}])`, 'giu');
  const GENERIC_FILE = word('img|image|photo|scan|screenshot|screen shot|снимок экрана|скриншот|скан|фото|изображение|document|documents|doc|untitled|без названия|новый документ|new document|file|файл|at|в|from|от');
  const FILE_NOISE = word('final|finall|финал|финальный|итог|итоговый|copy|копия|draft|черновик|edit|edited|правки|fixed|new|новый|v ?\\d+|ver ?\\d+|версия ?\\d+|rev ?\\d+');
  // Words that only say what kind of document it is: "ТЗ на логотип" -> "логотип", "Re: Logo" -> "Logo".
  const GENERIC_START = new RegExp(`^(?:техническое задание|тех\\.? ?задание|техзадание|тз|бриф|brief|project brief|creative brief|technical specification|specification|spec|rfp|request for proposal|re|fwd?|отв|пересл)(?![${L}])[\\s:.\\-—–]*(?:(?:на|для|по|for|on|of|to)(?![${L}])\\s*)?`, 'iu');
  // These words go only with a link word after them: "Заявка на сайт" -> "сайт", but "Project Phoenix" stays.
  const GENERIC_WITH_LINK = new RegExp(`^(?:заявка|задание|заказ|order|task|задача|project|проект|request|запрос)\\s+(?:на|для|по|for|of)(?![${L}])\\s*`, 'iu');

  /** "Brief_GreenCafe_logo-v2_FINAL.pdf" -> "Green Cafe logo" */
  function nameFromFile(fileName) {
    let s = String(fileName).replace(/\.[a-z0-9]{1,6}$/i, '');
    s = s.replace(/([a-zа-яё])([A-ZА-ЯЁ])/g, '$1 $2');
    s = s.replace(/[_+.]+|\s-\s|-(?=\D)|(?<=\D)-/g, ' ');
    s = s.replace(/\(\d+\)|\[\d+\]/g, ' ');
    s = s.replace(/(?<![\d])(?:\d{4}[ -]?\d{2}[ -]?\d{2}|\d{2}[ -]\d{2}[ -]\d{4}|\d{6,})(?![\d])/g, ' ');
    s = s.replace(/(?<![\d])\d{1,2} \d{2}( \d{2})?(?![\d])/g, ' ');
    s = s.replace(FILE_NOISE, ' ');
    s = clean(s);
    if (!s || !clean(s.replace(GENERIC_FILE, '')).replace(/[\d\s]+/g, '')) return '';
    return capital(stripGeneric(s));
  }

  function stripGeneric(s) {
    s = clean(s);
    const start = s;
    for (let i = 0; i < 3; i++) {
      const next = s.replace(GENERIC_START, '').replace(GENERIC_WITH_LINK, '');
      if (next === s || !next) break;
      s = next;
    }
    // "ТЗ на разработку логотипа" -> "разработку…": after "на" a Russian word changes its ending; put it back.
    if (/(?:^|\s)(?:на|по)\s*$/i.test(start.slice(0, start.length - s.length))) {
      s = s.replace(/^([а-яё]+?)(ку|гу|цию|ию|ту|ду)(?![а-яё])/i, (m, stem, end) =>
        stem + { ку: 'ка', гу: 'га', цию: 'ция', ию: 'ия', ту: 'та', ду: 'да' }[end.toLowerCase()]);
    }
    return capital(clean(s.replace(/^["«“'(\s]+|["»”')\s.:;,!]+$/g, '')));
  }

  const LABEL = (labels, text) => {
    const m = text.match(new RegExp(`^[\\s*•\\-#>]*(?:${labels})[ \\t]*[:：—–-][ \\t]*(.{2,120})$`, 'imu'));
    return m ? clean(m[1].replace(/\*+/g, '')) : '';
  };

  const GREETING = /^(hi|hello|hey|dear|good (morning|afternoon|evening)|здравствуйте|привет|добрый (день|вечер)|доброе утро|уважаем)/i;
  const SIGN_OFF = /^(thanks|thank you|regards|best|cheers|kind regards|спасибо|с уважением|всего доброго)/i;

  function findName(src, text) {
    const labelled = LABEL('subject|тема|project name|project|проект|название проекта|название|title|task|задача|заказ', text);
    if (labelled) return stripGeneric(labelled);
    if (src.title) {
      const t = stripGeneric(src.title);
      if (t && t.length <= 90) return t;
    }
    const heading = text.match(/^#{1,3}\s+(.{3,90})$/m);
    if (heading) return stripGeneric(heading[1]);
    // a short first line is usually the title of a brief
    const line = clean(text.split(/\r?\n/).find(l => clean(l)) || '');
    // ...but not a message: several sentences, or a long sentence with a full stop
    const sentence = /[.!?]\s+\S/.test(line) || line.split(' ').length > 10 || (/[.!?]$/.test(line) && line.split(' ').length > 6);
    if (line.length >= 3 && line.length <= 80 && !sentence && !GREETING.test(line) && !SIGN_OFF.test(line) && !/@|https?:\/\/|^\S+:\s/.test(line)) {
      const name = stripGeneric(line);
      if (name.length >= 3) return name;
    }
    // "Could you make a set of 5 banners for…" -> "Set of 5 banners"; "Нужно сделать 10 постов для…" -> "10 постов"
    const ask = text.match(new RegExp(`(?<![${L}])(?:need|make|create|design|develop|build|draw|redesign|сделать|разработать|создать|нарисовать|подготовить|сверстать|нужен|нужна|нужно|нужны)\\s+(?:(?:a|an|the|us|me|some|new|нам|мне|to)\\s+)*(?:(?:make|create|design|do|draw|сделать|разработать|создать|нарисовать|подготовить)\\s+(?:(?:a|an|the|new)\\s+)?)?(.{3,60}?)(?=\\s+(?:by|until|till|before|within|asap|к|до|за|через|срочно)(?![${L}])|[.,!?;:\\n]|$)`, 'imu'));
    if (ask && !/^(to|it|this|that|you|это|вам|ли)$/i.test(ask[1])) return capital(clean(ask[1]));
    return '';
  }

  /** "Anna Smith <anna@studio.com>" -> "Anna Smith"; "info@greencafe.ru" -> "Greencafe" */
  const FREE_MAIL = /^(gmail|googlemail|yahoo|ymail|outlook|hotmail|live|msn|icloud|me|mac|aol|proton|protonmail|mail|inbox|list|bk|yandex|ya|rambler|gmx|zoho|qq|163|ukr|i)\./i;
  function clientFromSender(from) {
    from = clean(from);
    if (!from) return '';
    const name = clean(from.replace(/<[^>]*>/, '').replace(/^["']|["']$/g, ''));
    if (name && !name.includes('@')) return name;
    const email = (from.match(/[\w.+-]+@([\w-]+\.)+[\w-]+/) || [])[0];
    if (!email) return '';
    const [local, domain] = email.split('@');
    if (!FREE_MAIL.test(domain)) return capital(domain.split('.').slice(-2, -1)[0]);
    return capital(local.replace(/[._-]+/g, ' ').replace(/\d+/g, '').trim());
  }

  function findClient(src, text, clients) {
    const labelled = LABEL('client|customer|company|brand|клиент|заказчик|компания|организация|бренд', text);
    if (labelled) return labelled.replace(/\s*[<(].*$/, '');
    if (src.from) return clientFromSender(src.from);
    const fromLine = LABEL('from|от|отправитель', text);
    if (fromLine) return clientFromSender(fromLine);
    const company = text.match(/(?:ООО|ОАО|ЗАО|ПАО|АО|ИП|LLC|Ltd\.?|Inc\.?|GmbH|Co\.)\s*["«“]?([^"»”\n,]{2,40})["»”]?/u);
    if (company) return clean(company[0].replace(/["«»“”]/g, ''));
    const sign = text.match(/(?:best regards|kind regards|regards|thanks|thank you|cheers|с уважением|спасибо|всего доброго)[,!.]?\s*\r?\n\s*([^\n]{2,40})/i);
    if (sign && !/@|\d{3}/.test(sign[1])) return clean(sign[1]);
    return '';
  }

  /** An existing client mentioned in the file name or text (so "GreenCafe" matches "Green Cafe"). */
  function knownClient(haystack, clients) {
    const h = norm(haystack);
    return clients
      .filter(c => norm(c).length >= 3 && h.includes(norm(c)))
      .sort((a, b) => norm(b).length - norm(a).length)[0] || '';
  }

  /* money: "$1,500", "1 500 ₽", "800 USD", "Budget: 2k", "бюджет 50 тыс. руб." */
  const CUR = '(?:\\$|€|£|₽|₴|₸|¥|₹|₺|₾|usd|eur|gbp|rub|uah|kzt|byn|руб(?:лей|ля|ль)?\\.?|р\\.|грн\\.?|тенге|dollars?|долл(?:аров|ара|\\.)?|euros?|евро)';
  const NUM = '(\\d{1,3}(?:[ \\u00a0\\u202f,]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)\\s*(k|к|тыс\\.?|тысяч[аи]?)?(?![\\p{L}\\d])';
  const MONTHS_RE = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|янв|фев|мар|апр|ма[йя]|июн|июл|авг|сен|окт|ноя|дек';

  function toNumber(n, k) {
    let s = n.replace(/[   ]/g, '');
    if (/,\d{3}(?!\d)/.test(s)) s = s.replace(/,/g, '');
    let v = parseFloat(s.replace(',', '.'));
    if (k) v *= 1000;
    return Number.isFinite(v) && v > 0 && v < 1e8 ? Math.round(v * 100) / 100 : null;
  }

  function findPrice(text) {
    const labelled = new RegExp(`(?:budget|price|cost|fee|rate|total|amount|payment|бюджет|цена|стоимость|оплата|гонорар|сумма|вознаграждение)[^\\d\\n]{0,25}?${CUR}?\\s?${NUM}(?![.\\/]\\d)(?!\\s*%)(?!\\s*(?:${MONTHS_RE}))`, 'iu');
    const before = new RegExp(`${CUR}\\s?${NUM}`, 'iu');
    const after = new RegExp(`${NUM}\\s?${CUR}(?![\\p{L}])`, 'iu');
    for (const re of [labelled, before, after]) {
      const m = text.match(re);
      if (!m) continue;
      if (re === labelled && /^\d{1,2}[.,]\d{1,2}$/.test(m[1]) && !new RegExp(CUR, 'iu').test(m[0])) continue; // "до 20.12" is a date
      const v = toNumber(m[1], m[2]);
      if (v !== null && (re !== labelled || v >= 10)) return v;
    }
    return null;
  }

  /* deadline: "2026-12-20", "20.12.2026", "Dec 20", "20 декабря", "deadline: 20.12", "in 2 weeks" */
  const MONTH_INDEX = [
    /^(jan|янв)/i, /^(feb|фев)/i, /^(mar|мар)/i, /^(apr|апр)/i, /^(may|ма[йя])/i, /^(jun|июн)/i,
    /^(jul|июл)/i, /^(aug|авг)/i, /^(sep|сен)/i, /^(oct|окт)/i, /^(nov|ноя)/i, /^(dec|дек)/i,
  ];
  const monthOf = w => MONTH_INDEX.findIndex(re => re.test(w));
  const MONTH_WORD = `((?:${MONTHS_RE})[\\p{L}]*)\\.?`;
  const DEADLINE_WORD = /(?<![\p{L}])(deadline|due|until|till|by|no later than|before|срок|дедлайн|до|к|сдать|сдача|готов[оа]?|нужно к)[\s:.-]*$/iu;

  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  function findDeadline(text, lang) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const found = [];
    const add = (index, y, m, d, hasYear, strong = hasYear) => {
      if (m < 0 || m > 11 || d < 1 || d > 31) return;
      if (y < 100) y += 2000;
      let date = new Date(y, m, d);
      if (date.getMonth() !== m) return;
      if (!hasYear && date < today) date = new Date(y + 1, m, d);
      found.push({ index, date, strong });
    };
    const scan = (re, fn) => { for (const m of text.matchAll(re)) fn(m); };
    const year = today.getFullYear();
    scan(/(?<!\d)(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/g, m => add(m.index, +m[1], m[2] - 1, +m[3], true));
    scan(/(?<![\d.])(\d{1,2})\.(\d{1,2})(?:\.(\d{4}|\d{2}))?(?![\d]|\.\d)/g, m => add(m.index, m[3] ? +m[3] : year, m[2] - 1, +m[1], !!m[3]));
    scan(/(?<!\d)(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})(?!\d)/g, m => {
      const [a, b] = [+m[1], +m[2]];
      const dayFirst = a > 12 || (lang !== 'en' && b <= 12);
      add(m.index, +m[3], (dayFirst ? b : a) - 1, dayFirst ? a : b, true);
    });
    scan(new RegExp(`(?<![\\d])(\\d{1,2})(?:st|nd|rd|th|-?го)?\\s+${MONTH_WORD}(?:,?\\s+(\\d{4}))?`, 'giu'),
      m => add(m.index, m[3] ? +m[3] : year, monthOf(m[2]), +m[1], !!m[3], true));
    scan(new RegExp(`(?<![\\p{L}])${MONTH_WORD}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?![\\d])(?:,?\\s+(\\d{4}))?`, 'giu'),
      m => add(m.index, m[3] ? +m[3] : year, monthOf(m[1]), +m[2], !!m[3], true));
    scan(/(?:in|within|через|за)\s+(\d{1,3})\s+(days?|weeks?|months?|дн[еяй]*|день|недел[юиь]|месяц[аев]*)/giu, m => {
      const n = +m[1], unit = m[2].toLowerCase();
      const d = new Date(today);
      if (/^(week|недел)/.test(unit)) d.setDate(d.getDate() + 7 * n);
      else if (/^(month|месяц)/.test(unit)) d.setMonth(d.getMonth() + n);
      else d.setDate(d.getDate() + n);
      found.push({ index: m.index, date: d, strong: true, relative: true });
    });

    const near = f => DEADLINE_WORD.test(text.slice(Math.max(0, f.index - 30), f.index));
    const soon = f => f.date >= today && f.date - today < 2 * 365 * 864e5;
    const pick = found.filter(soon).sort((a, b) => a.index - b.index);
    // A date next to "deadline / до / by" wins. A bare "1.5" (maybe a price or a version) needs such a word.
    const best = pick.find(near) || pick.find(f => f.relative) || pick.find(f => f.strong);
    return best ? iso(best.date) : null;
  }

  function excerpt(text) {
    const s = clean(text);
    return s.length > 300 ? s.slice(0, 300).replace(/\s\S*$/, '') + '…' : s;
  }

  /* ---------------- main ---------------- */

  async function analyze({ files = [], text = '', url = '' } = {}, { clients = [], lang = 'en' } = {}) {
    const sources = await Promise.all([...files].map(readFile));
    // Dragged or pasted text. A pasted e-mail works too: its "Subject:" and "From:" lines are read as labels.
    if (text && !files.length) sources.push({ fileName: '', title: '', from: '', text });
    if (url && !files.length) sources.push(fromUrl(url));
    if (!sources.length) return null;

    const draft = { name: '', client: '', price: null, deadline: null, notes: '', found: [], source: '' };
    const mark = key => { if (!draft.found.includes(key)) draft.found.push(key); };

    for (const src of sources) {
      const body = String(src.text || '').slice(0, 200000);
      const all = [src.title, src.from, body].filter(Boolean).join('\n');
      if (!draft.name) { const n = findName(src, body); if (n) { draft.name = n; mark('name'); } }
      if (!draft.client) {
        const c = knownClient([all, src.fileName, src.urlName].filter(Boolean).join(' '), clients) || findClient(src, body, clients);
        if (c) { draft.client = c; mark('client'); }
      }
      if (draft.price === null) { const p = findPrice(all); if (p !== null) { draft.price = p; mark('price'); } }
      if (!draft.deadline) { const d = findDeadline(body, lang); if (d) { draft.deadline = d; mark('deadline'); } }
    }

    // No name inside the file: use the cleaned file name (or the link).
    const first = sources[0];
    if (!draft.name) draft.name = sources.map(s => s.urlName || nameFromFile(s.fileName)).find(Boolean) || '';
    // "Green Cafe logo" with client "Green Cafe" -> name "Logo"
    if (draft.client && draft.name && norm(draft.name) !== norm(draft.client)) {
      const re = new RegExp(draft.client.split(/\s+/).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*'), 'iu');
      const rest = clean(draft.name.replace(re, ' ').replace(/^[\s\-—–:,]+|[\s\-—–:,]+$/g, ''));
      if (rest.length >= 3) draft.name = capital(stripGeneric(rest) || rest);
    }

    const fileNames = sources.map(s => s.fileName).filter(Boolean);
    const notes = [];
    if (fileNames.length) notes.push('📎 ' + fileNames.join(', '));
    if (url) notes.push('🔗 ' + url);
    const mainText = sources.map(s => s.text).find(t => clean(t).length > 20);
    if (mainText) notes.push(excerpt(mainText));
    draft.notes = notes.join('\n');
    draft.source = first.fileName || first.urlHost || (text ? 'text' : '');
    return draft;
  }

  /** A dropped link: "https://www.figma.com/design/abc/Green-Cafe-Menu?node=1" -> name "Green Cafe Menu". */
  function fromUrl(url) {
    try {
      const u = new URL(url.trim().split(/\s/)[0]);
      const parts = u.pathname.split('/').filter(Boolean).map(p => decodeURIComponent(p))
        .filter(p => !/^[a-z0-9]{12,}$/i.test(p) && !/^(design|file|files|proto|board|d|edit|view|document|spreadsheets|presentation|folders?|drive|u|\d+)$/i.test(p));
      const last = parts[parts.length - 1] || '';
      return { fileName: '', title: '', from: '', text: '', urlName: nameFromFile(last.replace(/-/g, ' ')), urlHost: u.hostname.replace(/^www\./, '') };
    } catch {
      return { fileName: '', title: '', from: '', text: url };
    }
  }

  return { analyze, nameFromFile };
})();
