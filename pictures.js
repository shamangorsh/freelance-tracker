'use strict';

/*
 * Project pictures (for the "Current work" picture board).
 * A picture is made smaller (max 800 px) and kept in the browser's IndexedDB storage, one per project id.
 * They are not put into localStorage: pictures are big and localStorage is small (about 5 MB).
 * In demo mode pictures live only in memory.
 *
 * Pictures.ready            Promise: resolves when saved pictures are loaded
 * Pictures.url(id)          address for <img src>, or '' if the project has no picture
 * Pictures.set(id, file)    make smaller and save (returns a Promise)
 * Pictures.remove(id)
 * Pictures.exportAll()      { id: "data:image/…" } for the backup file
 * Pictures.importAll(map)   restore from a backup file
 */
const Pictures = (() => {
  const MAX_SIDE = 800;
  const MAX_INPUT = 40 * 1024 * 1024;
  const urls = new Map(); // id -> blob: URL
  const blobs = new Map(); // id -> Blob
  const memoryOnly = new URLSearchParams(location.search).has('demo'); // demo mode saves nothing
  let db = null;

  function openDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('freelance-tracker', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('pictures');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function tx(mode, fn) {
    if (!db) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const t = db.transaction('pictures', mode);
      const store = t.objectStore('pictures');
      const result = fn(store);
      t.oncomplete = () => resolve(result && result.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  }

  function remember(id, blob) {
    if (urls.has(id)) URL.revokeObjectURL(urls.get(id));
    blobs.set(id, blob);
    urls.set(id, URL.createObjectURL(blob));
  }
  function forget(id) {
    if (urls.has(id)) URL.revokeObjectURL(urls.get(id));
    urls.delete(id);
    blobs.delete(id);
  }

  async function load() {
    if (memoryOnly || !('indexedDB' in window)) return;
    try {
      db = await openDb();
      await new Promise((resolve, reject) => {
        const req = db.transaction('pictures').objectStore('pictures').openCursor();
        req.onsuccess = () => {
          const cur = req.result;
          if (!cur) return resolve();
          if (cur.value instanceof Blob) remember(String(cur.key), cur.value);
          cur.continue();
        };
        req.onerror = () => reject(req.error);
      });
    } catch (err) {
      console.warn('Pictures storage is not available:', err);
      db = null;
    }
  }

  /** Make the picture smaller: max 800 px on the long side, WebP or JPEG. */
  async function shrink(file) {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff'; // transparent PNGs get a white background in JPEG
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();
    const toBlob = type => new Promise(r => canvas.toBlob(r, type, 0.82));
    const webp = await toBlob('image/webp');
    if (webp && webp.type === 'image/webp') return webp; // Safari cannot make WebP: use JPEG there
    return (await toBlob('image/jpeg')) || webp;
  }

  async function set(id, file) {
    if (!file || !/^image\//.test(file.type) && !/\.(png|jpe?g|gif|webp|bmp|avif|svg)$/i.test(file.name || '')) {
      throw new Error('not a picture');
    }
    if (file.size > MAX_INPUT) throw new Error('too big');
    const blob = await shrink(file);
    if (!blob) throw new Error('cannot read');
    remember(id, blob);
    await tx('readwrite', s => s.put(blob, id));
  }

  async function remove(id) {
    if (!urls.has(id)) return;
    forget(id);
    await tx('readwrite', s => s.delete(id));
  }

  const toDataUrl = blob => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

  async function exportAll(ids) {
    const out = {};
    for (const [id, blob] of blobs) if (!ids || ids.includes(id)) out[id] = await toDataUrl(blob);
    return out;
  }

  async function importAll(map) {
    for (const [id, dataUrl] of Object.entries(map || {})) {
      if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) continue;
      const blob = await (await fetch(dataUrl)).blob();
      remember(id, blob);
      await tx('readwrite', s => s.put(blob, id));
    }
  }

  /** Put a ready picture (for example a demo picture) in memory only. */
  function setDemo(id, blob) { remember(id, blob); }

  return {
    ready: load(),
    url: id => urls.get(id) || '',
    has: id => urls.has(id),
    set, remove, exportAll, importAll, setDemo,
  };
})();
