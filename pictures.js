'use strict';

/*
 * Project pictures (for the "Current work" picture board).
 * A picture is made smaller (max 800 px) and kept in the browser's IndexedDB storage, one per project id.
 * They are not put into localStorage: pictures are big and localStorage is small (about 5 MB).
 * In demo mode pictures live only in memory.
 *
 * Sync between devices (when the user is signed in, see sync.js):
 *  - The picture file goes to Supabase Storage: pictures/<user id>/<project id>/<time of change>
 *  - The project gets a note  pic: { at: <time of change>, has: true | false }.
 *    Projects sync already, so other devices see the note and download (or remove) the picture.
 *  - The newest change wins, like for projects.
 *  - A shared project (shares.js) keeps its picture in  pictures/shared/<share id>/  so all its people can see it.
 *
 * Pictures.ready            Promise: resolves when saved pictures are loaded
 * Pictures.url(id)          address for <img src>, or '' if the project has no picture
 * Pictures.set(id, file)    make smaller and save; returns the time of the change
 * Pictures.remove(id)       returns the time of the change
 * Pictures.exportAll()      { id: "data:image/…" } for the backup file
 * Pictures.importAll(map)   restore from a backup file
 * Pictures.syncWithCloud(bucket, userId)   sync.js calls it after the projects are synced
 */
const Pictures = (() => {
  const MAX_SIDE = 800;
  const MAX_INPUT = 40 * 1024 * 1024;
  const STATE_KEY = 'ft.pictureSync.v1';
  const urls = new Map(); // id -> blob: URL
  const blobs = new Map(); // id -> Blob
  const memoryOnly = new URLSearchParams(location.search).has('demo'); // demo mode saves nothing
  let db = null;
  let missing = 0; // pictures that another device has noted but not uploaded yet

  // What the cloud needs to know:
  //   mine: { id: { at, up, in } }  pictures in this browser: time of the change, already uploaded? to which folder?
  //   gone: { id: at }          removed here: the cloud copy is deleted at the next sync
  const state = loadState();

  function loadState() {
    try {
      const s = JSON.parse(localStorage.getItem(STATE_KEY)) || {};
      return { mine: s.mine || {}, gone: s.gone || {} };
    } catch {
      return { mine: {}, gone: {} };
    }
  }
  function saveState() {
    if (!memoryOnly) localStorage.setItem(STATE_KEY, JSON.stringify(state));
  }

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
      return;
    }
    // Pictures saved before sync had pictures: upload them. Notes about lost pictures: forget them.
    for (const id of blobs.keys()) state.mine[id] ||= { at: Date.now(), up: false };
    for (const id of Object.keys(state.mine)) if (!blobs.has(id)) delete state.mine[id];
    saveState();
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

  /**
   * Browsers may delete a site's saved data when the disk is nearly full.
   * Once the user saves a picture, ask the browser to keep this site's data (it may say no; that is fine).
   */
  let askedToKeep = false;
  function askToKeep() {
    if (askedToKeep || !db || !navigator.storage?.persist) return;
    askedToKeep = true;
    navigator.storage.persisted()
      .then(kept => kept || navigator.storage.persist())
      .catch(() => {});
  }

  /** Save a picture in this browser. up = it is already in the cloud (it was downloaded). */
  async function keep(id, blob, at, up, folder) {
    remember(id, blob);
    state.mine[id] = { at, up, in: folder };
    delete state.gone[id];
    saveState();
    await tx('readwrite', s => s.put(blob, id));
  }

  /** Remove a picture from this browser only (the cloud is not changed). */
  async function dropLocal(id) {
    forget(id);
    delete state.mine[id];
    saveState();
    await tx('readwrite', s => s.delete(id));
  }

  async function set(id, file) {
    if (!file || !/^image\//.test(file.type) && !/\.(png|jpe?g|gif|webp|bmp|avif|svg)$/i.test(file.name || '')) {
      throw new Error('not a picture');
    }
    if (file.size > MAX_INPUT) throw new Error('too big');
    const blob = await shrink(file);
    if (!blob) throw new Error('cannot read');
    const at = Date.now();
    await keep(id, blob, at, false);
    askToKeep();
    return at;
  }

  async function remove(id) {
    const at = Date.now();
    state.gone[id] = at; // the cloud may have a copy even if this browser has none
    await dropLocal(id);
    return at;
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
      await keep(id, blob, Date.now(), false);
    }
    askToKeep();
  }

  /** Put a ready picture (for example a demo picture) in memory only. */
  function setDemo(id, blob) { remember(id, blob); }

  /**
   * Bring this browser and the cloud together. Uses the global `projects` list (app.js).
   * bucket = supabase.storage.from('pictures'), userId = the signed-in user's id.
   * Returns true if a project's "pic" note changed: then the projects must be saved and synced again.
   * Throws when the cloud refuses (for example, the setup script was not run).
   */
  async function syncWithCloud(bucket, userId) {
    if (memoryOnly || !db) return false;
    await ready;
    const ownFolder = id => `${userId}/${id}`;
    const folder = id => {
      const share = projects.find(p => p.id === id)?.share;
      return share?.me === userId ? `shared/${share.id}` : ownFolder(id);
    };
    missing = 0;
    const ok = ({ error }) => { if (error) throw error; };
    /** Files of one project's folder: [{ path, at }]. */
    const filesOf = async (id, dir = folder(id)) => {
      const { data, error } = await bucket.list(dir);
      if (error) throw error;
      return (data || []).map(f => ({ path: `${dir}/${f.name}`, at: Number(f.name) })).filter(f => f.at > 0);
    };
    let notesChanged = false;
    let picturesChanged = false;

    // 1. Pictures removed here: delete the cloud copies made before the removal.
    for (const [id, at] of Object.entries(state.gone)) {
      const old = (await filesOf(id)).filter(f => f.at <= at).map(f => f.path);
      if (old.length) ok(await bucket.remove(old));
      if (state.gone[id] === at) delete state.gone[id];
      saveState();
    }

    for (const p of [...projects]) {
      const mine = state.mine[p.id];
      const cloud = p.pic; // { at, has } or undefined (no picture was ever synced)

      // 2. The newest change wins.
      if (mine && (!cloud || cloud.at < mine.at)) {
        p.pic = { at: mine.at, has: true }; // my picture is newer: tell the other devices
        p.updatedAt = Date.now();
        notesChanged = true;
      } else if (cloud?.has && (!mine || cloud.at > mine.at)) {
        const { data: blob, error } = await bucket.download(`${folder(p.id)}/${cloud.at}`);
        if (error) {
          // the other device may not have uploaded it yet: try again at the next sync
          console.warn(`Picture of "${p.name}" is not in the cloud yet:`, error.message || error);
          missing++;
        } else if (state.mine[p.id] === mine) { // the user did not change the picture meanwhile
          await keep(p.id, blob, cloud.at, true, folder(p.id));
          picturesChanged = true;
        }
      } else if (cloud && !cloud.has && mine && cloud.at >= mine.at) {
        await dropLocal(p.id); // removed on another device
        picturesChanged = true;
      }

      // 3. Upload my picture if the cloud does not have it yet, then delete older copies.
      // When a project becomes shared (or stops being shared), its folder changes: the picture moves there.
      const now = state.mine[p.id];
      const dir = folder(p.id);
      const moved = !!now && (now.in || ownFolder(p.id)) !== dir;
      if (now && (!now.up || moved) && blobs.has(p.id)) {
        const blob = blobs.get(p.id);
        ok(await bucket.upload(`${dir}/${now.at}`, blob, { contentType: blob.type || 'image/webp', upsert: true }));
        const old = (await filesOf(p.id, dir)).filter(f => f.at < now.at).map(f => f.path);
        if (dir !== ownFolder(p.id)) old.push(...(await filesOf(p.id, ownFolder(p.id))).map(f => f.path));
        if (old.length) ok(await bucket.remove(old));
        if (state.mine[p.id]?.at === now.at) Object.assign(state.mine[p.id], { up: true, in: dir });
        saveState();
      }
    }

    // 4. Pictures of projects that were deleted on another device: remove them here too.
    for (const id of Object.keys(state.mine)) {
      if (!projects.some(p => p.id === id)) { await dropLocal(id); picturesChanged = true; }
    }

    if (picturesChanged && !notesChanged) render();
    return notesChanged;
  }

  const ready = load();
  return {
    ready,
    url: id => urls.get(id) || '',
    has: id => urls.has(id),
    set, remove, exportAll, importAll, setDemo, syncWithCloud,
    waiting: () => missing > 0,
  };
})();
