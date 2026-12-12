'use strict';

/*
 * Shared projects: two or more people work on one project (each person has their own account).
 *
 *  - Shared: name, client, status, deadline, notes, picture and tasks (with "who does it").
 *    Private: price, advances and payment. They are never sent to the shared tables.
 *  - In the cloud every field and every task is its own row (share_items), so two people
 *    can tick different tasks at the same moment and nothing is lost.
 *  - On each device the project is a normal project with  p.share = { id, me, owner, members, base }.
 *    base remembers what the cloud had at the last sync: { key: { at, v } }.
 *    A value that differs from base was changed here; a cloud value that differs from base was changed there.
 *
 * sync.js calls Shares.sync() as a part of every sync. The database part is in supabase-sharing.sql.
 */
const Shares = (() => {
  const JOIN_KEY = 'ft.join.v1'; // an invite that waits until the person signs in
  const FIELDS = ['name', 'client', 'status', 'deadline', 'notes', 'pic'];
  const PAGE = 1000; // the cloud returns at most 1000 rows at once

  let available = null; // false = the setup script was not run yet
  let channel = null;
  let dialogId = null; // project in the "Share" dialog

  /* ---------- values ---------- */

  const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

  /** Never trust data that another person sent: keep only the known fields, with the right types. */
  function clean(key, v) {
    if (key.startsWith('t:')) {
      if (!v || typeof v !== 'object') return null; // deleted task
      const task = { text: str(v.text, 500), done: !!v.done, c: Number(v.c) || 0 };
      if (v.who) task.who = str(v.who, 40);
      if (v.done && v.by) task.by = str(v.by, 40);
      return task;
    }
    switch (key) {
      case 'f:name': return str(v, 300) || '…';
      case 'f:client': return str(v, 300);
      case 'f:notes': return str(v, 20000);
      case 'f:status': return isStatus(v) ? v : 'lead';
      case 'f:deadline': return /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : null;
      case 'f:pic': return Number(v?.at) > 0 ? { at: Number(v.at), has: !!v.has } : null;
    }
    return null;
  }
  const isKnownKey = key => /^t:[\w-]{1,80}$/.test(key) || (key.startsWith('f:') && FIELDS.includes(key.slice(2)));

  // The database changes the order of the keys, so compare with sorted keys.
  const canon = v => JSON.stringify(v && typeof v === 'object' ? Object.keys(v).sort().map(k => [k, v[k]]) : v ?? null);
  const same = (a, b) => canon(a) === canon(b);

  function valuesOf(p) {
    const out = new Map(FIELDS.map(f => ['f:' + f, clean('f:' + f, p[f])]));
    for (const s of p.tasks || []) out.set('t:' + s.id, clean('t:' + s.id, s));
    return out;
  }

  function apply(p, key, v) {
    if (key.startsWith('f:')) {
      const field = key.slice(2);
      if (field === 'pic' && !v) delete p.pic; else p[field] = v;
      return;
    }
    const id = key.slice(2);
    const tasks = (p.tasks || []).filter(s => v || s.id !== id);
    const i = tasks.findIndex(s => s.id === id);
    if (v && i >= 0) tasks[i] = { id, ...v };
    else if (v) tasks.push({ id, ...v });
    p.tasks = tasks.sort((a, b) => (a.c || 0) - (b.c || 0));
  }

  /* ---------- merge one project ---------- */

  /**
   * Compare this device, the last known state (base) and the cloud (rows: key -> { at, v, by }).
   * Returns { changed, push: Map(key -> { at, v, prev: the cloud version we saw }), by: Set(ids of people whose changes arrived) }.
   */
  function merge(p, rows) {
    const base = p.share.base;
    const push = new Map();
    const by = new Set();
    let changed = false;

    // every task needs an id and a fixed place in the list ("c")
    const now = Date.now();
    (p.tasks || []).forEach((s, i) => {
      if (!s.id || !isKnownKey('t:' + s.id)) { s.id = newId(); changed = true; }
      if (!s.c) { s.c = now + i; changed = true; }
    });

    const local = valuesOf(p);
    for (const key of new Set([...local.keys(), ...Object.keys(base), ...rows.keys()])) {
      const mine = local.get(key) ?? null;
      const b = base[key];
      const r = rows.get(key);
      if (!r) {
        if (!b && mine !== null) push.set(key, { at: now, v: mine, prev: null }); // new here
        continue;
      }
      if (same(r.v, mine)) {
        if (!b || b.at !== r.at || !same(b.v, r.v)) { base[key] = { at: r.at, v: r.v }; changed = true; }
        continue;
      }
      const changedHere = !!b && !same(mine, b.v);
      const changedThere = !b || !same(r.v, b.v);
      const at = Math.max(now, r.at + 1); // later than the cloud, even if a clock is wrong

      if (changedHere && changedThere && key.startsWith('t:') && mine && r.v && b.v) {
        // both changed the same task (one fixed the text, the other ticked it): keep both changes
        const both = { ...r.v };
        for (const k of ['text', 'done', 'who', 'by', 'c']) if (!same(mine[k], b.v[k])) both[k] = mine[k];
        const v = clean(key, both);
        apply(p, key, v);
        base[key] = { at: r.at, v: r.v };
        push.set(key, { at, v, prev: r.at });
        if (r.by && r.by !== p.share.me) by.add(r.by);
        changed = true;
        continue;
      }
      const mineIsNewer = key === 'f:pic' && mine && r.v ? mine.at > r.v.at : (p.updatedAt || 0) > r.at;
      if (changedHere && (!changedThere || mineIsNewer)) {
        push.set(key, { at, v: mine, prev: r.at });
      } else {
        apply(p, key, r.v);
        base[key] = { at: r.at, v: r.v };
        if (r.by && r.by !== p.share.me) by.add(r.by);
        changed = true;
      }
    }
    return { changed, push, by };
  }

  /* ---------- sync (called by sync.js) ---------- */

  async function selectAll(client, table, columns, order) {
    const all = [];
    for (let from = 0; ; from += PAGE) {
      let query = client.from(table).select(columns);
      for (const column of order) query = query.order(column);
      const { data, error } = await query.range(from, from + PAGE - 1);
      if (error) throw error;
      all.push(...data);
      if (data.length < PAGE) return all;
    }
  }

  function store() {
    localStorage.setItem(KEYS.projects, JSON.stringify(projects));
    render();
  }

  /** A place for a project that comes from another person; merge() fills it. Money is private, so it starts empty. */
  function addEmpty(id) {
    const p = {
      id, name: '…', client: '', status: 'lead', deadline: null, notes: '', tasks: [],
      price: null, paid: false, paidAt: null, payments: [], createdAt: Date.now(), updatedAt: Date.now(),
    };
    projects.push(p);
    return p;
  }

  async function sync(client, user) {
    let shares;
    try {
      shares = await selectAll(client, 'shares', 'id, owner_id, project_id', ['id']);
    } catch (err) {
      if (!['PGRST205', '42P01'].includes(err.code)) throw err;
      available = false; // no tables yet: the rest of the app works as before
      return;
    }
    available = true;
    const ids = new Set(shares.map(s => s.id));
    const items = new Map(shares.map(s => [s.id, new Map()]));
    let members = [];
    if (shares.length) {
      listen(client);
      members = await selectAll(client, 'share_members', 'share_id, user_id, name', ['share_id', 'user_id']);
      for (const r of await selectAll(client, 'share_items', 'share_id, key, data, updated_at, updated_by', ['share_id', 'key'])) {
        if (isKnownKey(r.key)) items.get(r.share_id)?.set(r.key, { at: Number(r.updated_at), v: clean(r.key, r.data), by: r.updated_by });
      }
    }

    // --- merge (no "await" until the end of this part, so edits made meanwhile are not lost) ---
    const tombs = load(KEYS.deleted, {});
    const pushes = []; // { pid, share_id, key, at, v, prev }
    const toEnd = [];
    const news = [];
    let anyChange = false;
    for (const s of shares) {
      const owner = s.owner_id === user.id;
      const pid = owner ? s.project_id : 'share-' + s.id;
      const rows = items.get(s.id);
      let p = projects.find(x => x.id === pid);
      let isNew = false;
      if (!p) {
        if (tombs[pid]) { toEnd.push({ id: s.id, owner }); continue; } // deleted here: stop sharing, or leave
        if (owner || !rows.has('f:name')) continue; // not downloaded or not uploaded yet
        p = addEmpty(pid);
        isNew = true;
      }
      const people = members.filter(m => m.share_id === s.id).map(m => ({ id: m.user_id, name: str(m.name, 40) }));
      let changed = isNew;
      if (p.share?.id !== s.id || p.share.me !== user.id) {
        p.share = { id: s.id, me: user.id, owner, members: people, base: {} };
        changed = true;
      } else if (JSON.stringify(p.share.members?.map(m => [m.id, m.name])) !== JSON.stringify(people.map(m => [m.id, m.name]))) {
        p.share.members = people;
        changed = true;
      }
      const result = merge(p, rows);
      for (const [key, x] of result.push) pushes.push({ pid, share_id: s.id, key, ...x });
      if (changed || result.changed) { p.updatedAt = Date.now(); anyChange = true; }
      const author = people.find(m => result.by.has(m.id));
      if (author && !isNew) news.push(t('shareNews', { who: author.name, name: p.name }));
    }
    // Sharing was stopped, or I was removed: the project stays here as my own copy.
    for (const p of projects) {
      if (p.share?.me !== user.id || ids.has(p.share.id)) continue;
      delete p.share;
      p.updatedAt = Date.now();
      anyChange = true;
      news.push(t('shareEnded', { name: p.name }));
    }
    if (anyChange) store();
    if (news.length) toast(news[0]);

    // --- upload ---
    if (pushes.length) {
      const { data: accepted, error } = await client.from('share_items').upsert(
        pushes.map(x => ({ share_id: x.share_id, key: x.key, data: x.v, updated_at: x.at, prev_at: x.prev })),
        { onConflict: 'share_id,key' }).select('share_id, key');
      if (error) throw error;
      const done = new Set(accepted.map(r => r.share_id + r.key));
      if (done.size < pushes.length) Sync.schedule(); // another person was faster: merge with their change and try again
      for (const x of pushes) { // only now: a change that was not accepted is sent again next time
        if (!done.has(x.share_id + x.key)) continue;
        const p = projects.find(y => y.id === x.pid);
        if (p?.share?.id !== x.share_id) continue;
        p.share.base[x.key] = { at: x.at, v: x.v };
        p.updatedAt = Date.now();
      }
      store();
    }
    for (const s of toEnd) await end(client, user, s);
  }

  /** Owner: stop sharing for everybody. Other people: leave. */
  async function end(client, user, share) {
    if (share.owner) {
      const bucket = client.storage.from('pictures');
      const { data: files } = await bucket.list('shared/' + share.id);
      if (files?.length) await bucket.remove(files.map(f => `shared/${share.id}/${f.name}`));
    }
    const { error } = share.owner
      ? await client.from('shares').delete().eq('id', share.id)
      : await client.from('share_members').delete().eq('share_id', share.id).eq('user_id', user.id);
    if (error) throw error;
  }

  /** Live updates: when somebody changes a shared project, sync soon. (Other syncs: every 5 minutes and when the app is opened.) */
  function listen(client) {
    if (channel) return;
    const changed = row => { if (row.new?.updated_by !== Sync.user()?.id) Sync.schedule(); };
    channel = client.channel('share-items')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'share_items' }, changed)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'share_items' }, changed)
      .subscribe();
  }
  /** After signing out: the live connection belongs to one account. */
  function reset(client) {
    if (channel) client.removeChannel(channel);
    channel = null;
  }

  /* ---------- "Share" dialog ---------- */

  const shareDialog = $('#shareDialog');
  const project = () => projects.find(p => p.id === dialogId);
  const teller = sel => (text = '', isError = false) => {
    $(sel).textContent = text;
    $(sel).classList.toggle('error', isError);
  };
  const say = teller('#shareMsg');

  function rememberName(input) {
    const name = input.value.trim().slice(0, 40);
    if (!name) { input.focus(); return ''; }
    settings.myName = name;
    saveSettings();
    return name;
  }

  function errorText(err) {
    const msg = err?.message || String(err);
    if (msg.includes('invite_invalid')) return t('inviteInvalid');
    if (!navigator.onLine) return t('noInternet');
    return msg;
  }

  /** Run one cloud action: block the buttons meanwhile, then show the problem if there is one. */
  async function act(box, show, work) {
    const buttons = [...box.querySelectorAll('button')];
    buttons.forEach(b => { b.disabled = true; });
    show(t('working'));
    try {
      await work();
      show('');
    } catch (err) {
      console.warn('Sharing:', err);
      show(errorText(err), true);
    } finally {
      buttons.forEach(b => { b.disabled = false; });
    }
  }

  function openShare(id) {
    if (!Sync.user()) { toast(t('shareNeedsSignIn')); return $('#menuBtn').click(); }
    if (available === false) return toast(t('shareNotReady'));
    dialogId = id;
    $('#shareName').value = settings.myName || '';
    $('#shareLinkBox').hidden = true;
    say();
    renderShare();
    shareDialog.showModal();
  }

  function renderShare() {
    const p = project();
    if (!p) return shareDialog.close();
    const share = p.share;
    $('#shareTitle').textContent = t('shareTitle', { name: p.name });
    $('#shareMembers').innerHTML = (share?.members || []).map(m => `
      <li><span>👤 ${esc(m.name)}${m.id === share.me ? ` <small>(${esc(t('you'))})</small>` : ''}</span>
        ${share.owner && m.id !== share.me ? `<button type="button" class="ghost" data-remove="${esc(m.id)}">${esc(t('removePerson'))}</button>` : ''}</li>`).join('');
    const canInvite = !share || share.owner; // only the owner invites people
    $('#shareInvite').hidden = !canInvite;
    $('#shareNameLabel').hidden = !canInvite;
    $('#shareEnd').hidden = !share;
    $('#shareEnd').textContent = t(canInvite ? 'stopSharing' : 'leaveShare');
  }

  $('#shareClose').addEventListener('click', () => shareDialog.close());

  $('#shareForm').addEventListener('submit', e => {
    e.preventDefault();
    if ($('#shareInvite').hidden) return;
    const name = rememberName($('#shareName'));
    if (!name) return say(t('needName'), true);
    act(shareDialog, say, async () => {
      const made = await Sync.client().rpc('create_share', { p_project: dialogId, p_name: name });
      if (made.error) throw made.error;
      await Sync.syncFully(); // upload the project first, so the other person does not get an empty one
      const invite = await Sync.client().rpc('create_share_invite', { p_share: made.data });
      if (invite.error) throw invite.error;
      $('#shareLink').value = `${location.origin}${location.pathname}#join=${invite.data}`;
      $('#shareLinkBox').hidden = false;
      renderShare();
      renderField(dialogId);
    });
  });

  $('#shareCopy').addEventListener('click', async () => {
    const link = $('#shareLink');
    link.select();
    try { await navigator.clipboard.writeText(link.value); } catch { document.execCommand('copy'); }
    toast(t('linkCopied'));
  });

  $('#shareMembers').addEventListener('click', e => {
    const id = e.target.closest('[data-remove]')?.dataset.remove;
    const share = project()?.share;
    const person = share?.members.find(m => m.id === id);
    if (!person || !confirm(t('confirmRemovePerson', { name: person.name }))) return;
    act(shareDialog, say, async () => {
      const { error } = await Sync.client().from('share_members').delete().eq('share_id', share.id).eq('user_id', id);
      if (error) throw error;
      await Sync.syncFully();
      renderShare();
      renderField(dialogId);
    });
  });

  $('#shareEnd').addEventListener('click', () => {
    const share = project()?.share;
    if (!share || !confirm(t(share.owner ? 'confirmStopSharing' : 'confirmLeave'))) return;
    act(shareDialog, say, async () => {
      await end(Sync.client(), Sync.user(), share);
      await Sync.syncFully();
      renderField(dialogId);
      shareDialog.close();
    });
  });

  /** The "People" line in the project form. */
  function renderField(id) {
    const box = $('#shareField');
    box.hidden = !id || !Sync.enabled;
    if (box.hidden) return;
    const share = projects.find(p => p.id === id)?.share;
    $('#sharePeople').textContent = share ? share.members.map(m => m.name).join(', ') : t('onlyYou');
    $('#shareBtn').textContent = t(share ? 'sharePeopleBtn' : 'shareBtn');
  }
  $('#shareBtn').addEventListener('click', () => openShare(editingId));

  /* ---------- joining with an invite link ---------- */

  const joinDialog = $('#joinDialog');
  const sayJoin = teller('#joinMsg');

  /** Take the invite out of the address (…#join=<secret>) and keep it until the person joins. */
  function readInvite() {
    const token = /^#join=([0-9a-f]{64})$/.exec(location.hash)?.[1];
    if (!token) return false;
    localStorage.setItem(JOIN_KEY, token);
    history.replaceState(null, '', location.pathname + location.search);
    return true;
  }

  /** Show the invite, if there is one. sync.js calls this after the start and after signing in. */
  function showInvite() {
    if (!localStorage.getItem(JOIN_KEY) || !Sync.enabled) return;
    const signedIn = !!Sync.user();
    $('#joinText').textContent = t(signedIn ? 'joinText' : 'joinSignIn');
    $('#joinNameLabel').hidden = !signedIn;
    $('#joinName').value = settings.myName || '';
    $('#joinBtn').textContent = t(signedIn ? 'joinBtn' : 'joinSignInBtn');
    sayJoin();
    if (signedIn) $('#menuDialog').close(); // the person has just signed in there
    if (!joinDialog.open) joinDialog.showModal();
  }

  $('#joinForm').addEventListener('submit', e => {
    e.preventDefault();
    if (!Sync.user()) { joinDialog.close(); return $('#menuBtn').click(); }
    const name = rememberName($('#joinName'));
    if (!name) return sayJoin(t('needName'), true);
    act(joinDialog, sayJoin, async () => {
      const { data: shareId, error } = await Sync.client().rpc('join_share', { p_token: localStorage.getItem(JOIN_KEY), p_name: name });
      if (!error || error.message.includes('invite_invalid')) localStorage.removeItem(JOIN_KEY); // used, or useless
      if (error) throw error;
      const pid = 'share-' + shareId;
      const tombs = load(KEYS.deleted, {});
      if (tombs[pid]) { // joining again after deleting the project: the new copy is newer than the deletion
        delete tombs[pid];
        localStorage.setItem(KEYS.deleted, JSON.stringify(tombs));
        if (!projects.some(x => x.id === pid)) addEmpty(pid);
        store();
      }
      await Sync.syncFully();
      const p = projects.find(x => x.share?.id === shareId);
      joinDialog.close();
      if (!p) return;
      openChecklists.add(p.id); // show the tasks at once
      render();
      toast(t('joined', { name: p.name }));
    });
  });
  $('#joinCancel').addEventListener('click', () => { localStorage.removeItem(JOIN_KEY); joinDialog.close(); });

  if (!DEMO) {
    readInvite();
    window.addEventListener('hashchange', () => { if (readInvite()) showInvite(); });
  }

  return { sync, reset, showInvite, renderField };
})();
