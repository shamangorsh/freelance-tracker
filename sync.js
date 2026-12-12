'use strict';

/*
 * Sync between devices with Supabase.
 *
 * How it works (simple "newest change wins" per project):
 *  1. Download all of the user's projects from the cloud.
 *  2. For every project, keep the version with the newest `updatedAt`.
 *     Deleted projects are remembered as "tombstones" so a delete also reaches other devices.
 *  3. Exchange the changes of shared projects with the other people (shares.js explains how).
 *  4. Upload the local projects that are newer than the cloud copy.
 *  5. Sync the project pictures (pictures.js explains how).
 * The app keeps working offline; sync runs again when the device is back online.
 */
const Sync = (() => {
  const cfg = window.FT_CONFIG || {};
  const enabled = Boolean(cfg.supabaseUrl && cfg.supabaseKey) && !DEMO; // never sync demo data
  const LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
  const LAST_KEY = 'ft.lastSync.v1';

  let client = null;
  let user = null;
  let timer = null;
  let running = false;
  let runAgain = false;
  let pictureTries = 0;
  let status = 'off'; // off | ok | syncing | offline | error
  let message = '';
  let lastSync = Number(localStorage.getItem(LAST_KEY)) || 0;

  const stamp = p => Number(p.updatedAt || p.createdAt || 0);

  /* ---------- connection ---------- */

  async function connect() {
    if (client) return true;
    try {
      const { createClient } = await import(LIB);
      client = createClient(cfg.supabaseUrl, cfg.supabaseKey, {
        auth: { persistSession: true, autoRefreshToken: true, storageKey: 'ft.auth.v1' },
      });
    } catch {
      setStatus('offline');
      return false;
    }
    const { data } = await client.auth.getSession();
    user = data.session?.user || null;
    client.auth.onAuthStateChange((_event, session) => {
      const before = user?.id;
      user = session?.user || null;
      renderUI();
      // Run outside the auth callback (Supabase recommends not awaiting inside it).
      if (user?.id !== before) Shares.reset(client);
      if (user && user.id !== before) setTimeout(() => { Shares.showInvite(); syncNow(); }, 0);
    });
    return true;
  }

  /* ---------- the sync itself ---------- */

  async function syncNow() {
    if (!enabled) return;
    if (!navigator.onLine) return setStatus('offline');
    if (!(await connect()) || !user) return renderUI();
    if (running) { runAgain = true; return; }
    running = true;
    setStatus('syncing');
    try {
      const { data: rows, error } = await client.from('projects').select('id, data, updated_at, deleted');
      if (error) throw error;

      // --- merge (no "await" here, so edits made during the download are not lost) ---
      const local = new Map(projects.map(p => [p.id, p]));
      let tombs = load(KEYS.deleted, {});
      const remote = new Map(rows.map(r => [r.id, r]));
      let changed = false;

      for (const r of rows) {
        const mine = local.get(r.id);
        const mineTime = mine ? stamp(mine) : (tombs[r.id] || 0);
        if (Number(r.updated_at) <= mineTime) continue; // my copy is newer or the same
        if (r.deleted) {
          if (mine) { local.delete(r.id); changed = true; }
          tombs[r.id] = Number(r.updated_at);
        } else {
          local.set(r.id, { ...r.data, id: r.id, updatedAt: Number(r.updated_at) });
          delete tombs[r.id];
          changed = true;
        }
      }

      localStorage.setItem(KEYS.deleted, JSON.stringify(tombs));
      if (changed) {
        projects = [...local.values()];
        localStorage.setItem(KEYS.projects, JSON.stringify(projects));
        render();
      }

      // --- shared projects; a problem there must not stop the sync of my own projects ---
      let shareError = null;
      try { await Shares.sync(client, user); } catch (err) { shareError = err; }

      // --- upload (read the lists again: the user may have changed something meanwhile) ---
      tombs = load(KEYS.deleted, {});
      const ids = new Set(projects.map(p => p.id));
      const upload = [];
      for (const p of projects) {
        const r = remote.get(p.id);
        if (!r || stamp(p) > Number(r.updated_at)) {
          upload.push({ user_id: user.id, id: p.id, data: p, updated_at: stamp(p), deleted: false });
        }
      }
      for (const [id, time] of Object.entries(tombs)) {
        const r = remote.get(id);
        if (ids.has(id) || (r && (r.deleted || Number(r.updated_at) >= time))) continue;
        upload.push({ user_id: user.id, id, data: {}, updated_at: time, deleted: true });
      }
      if (upload.length) {
        const { error: upError } = await client.from('projects').upsert(upload, { onConflict: 'user_id,id' });
        if (upError) throw upError;
      }

      // --- pictures (see pictures.js): upload new ones, download the other devices' ones ---
      if (await Pictures.syncWithCloud(client.storage.from('pictures'), user.id)) {
        localStorage.setItem(KEYS.projects, JSON.stringify(projects));
        render();
        runAgain = true; // send the new picture notes to the cloud right away
      }
      if (shareError) throw shareError;
      // A shared picture may still be on its way from the other person: look again soon, a few times.
      if (Pictures.waiting() && pictureTries < 4) { pictureTries++; setTimeout(syncNow, 15000); }
      else if (!Pictures.waiting()) pictureTries = 0;

      lastSync = Date.now();
      localStorage.setItem(LAST_KEY, String(lastSync));
      setStatus('ok');
    } catch (err) {
      console.warn('Sync failed:', err);
      setStatus(navigator.onLine ? 'error' : 'offline', err.message || String(err));
    } finally {
      running = false;
      if (runAgain) { runAgain = false; schedule(); }
    }
  }

  /** Sync now and wait until it is finished (for actions where the next step needs the result). */
  async function syncFully() {
    while (running) await new Promise(r => setTimeout(r, 100));
    await syncNow();
    if (status === 'error') throw new Error(message);
  }

  /** Called by the app after every change: wait a moment, then sync once. */
  function schedule() {
    if (!enabled || !user) return;
    clearTimeout(timer);
    timer = setTimeout(syncNow, 1500);
  }

  /* ---------- user interface ---------- */

  function setStatus(next, msg = '') {
    status = next;
    if (next === 'error') message = msg;
    else if (next === 'ok') message = '';
    renderUI();
  }

  function showMsg(text, isError = false) {
    const el = $('#syncMsg');
    el.textContent = text;
    el.classList.toggle('error', isError);
  }

  function renderUI() {
    if (!enabled) return;
    const btn = $('#syncBtn');
    btn.hidden = false;
    btn.classList.toggle('spin', status === 'syncing');
    const look = !user
      ? ['☁️', t('syncOffHint')]
      : { syncing: ['🔄', t('syncing')], offline: ['📴', t('syncOffline')], error: ['⚠️', t('syncProblem', { msg: message })] }[status]
        || ['✅', t('synced')];
    btn.textContent = look[0];
    btn.title = look[1];
    btn.setAttribute('aria-label', look[1]);

    $('#syncLoggedOut').hidden = Boolean(user);
    $('#syncLoggedIn').hidden = !user;
    if (user) {
      $('#syncUser').textContent = user.email;
      $('#syncInfo').textContent = status === 'error'
        ? '⚠️ ' + message
        : status === 'offline' ? t('syncOfflineLong')
        : lastSync ? t('lastSync', { time: new Date(lastSync).toLocaleString(LANG) }) : '';
    }
  }

  async function signIn(create) {
    const email = $('#syncEmail').value.trim();
    const password = $('#syncPassword').value;
    if (!email || password.length < 6) return showMsg(t('needEmailPassword'), true);
    if (!(await connect())) return showMsg(t('noInternet'), true);
    showMsg(t(create ? 'creatingAccount' : 'signingIn'));
    const { data, error } = create
      ? await client.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } })
      : await client.auth.signInWithPassword({ email, password });
    if (error) return showMsg(error.message, true);
    $('#syncPassword').value = '';
    if (create && !data.session) {
      return showMsg(t('accountCreated'));
    }
    showMsg('');
    toast(t('signedInToast'));
  }

  async function signOut() {
    if (!confirm(t('confirmSignOut'))) return;
    await client.auth.signOut();
    user = null;
    status = 'off';
    showMsg('');
    renderUI();
    toast(t('signedOut'));
  }

  /* ---------- start ---------- */

  async function init() {
    if (!enabled) return;
    $('#syncSection').hidden = false;
    renderUI();

    $('#syncBtn').addEventListener('click', () => $('#menuBtn').click());
    $('#signInBtn').addEventListener('click', () => signIn(false));
    $('#signUpBtn').addEventListener('click', () => signIn(true));
    $('#signOutBtn').addEventListener('click', signOut);
    $('#syncNowBtn').addEventListener('click', syncNow);
    $('#syncPassword').addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); signIn(false); }
    });

    window.addEventListener('online', syncNow);
    window.addEventListener('offline', () => setStatus('offline'));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') syncNow();
    });
    setInterval(syncNow, 5 * 60 * 1000);

    await syncNow();
    Shares.showInvite();
  }

  init();
  return { enabled, schedule, syncNow, syncFully, refresh: renderUI, client: () => client, user: () => user };
})();
