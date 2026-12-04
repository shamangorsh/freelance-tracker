'use strict';

/* ================= Data ================= */

const STATUSES = [
  { id: 'lead', label: 'Lead' },
  { id: 'progress', label: 'In progress' },
  { id: 'review', label: 'Review' },
  { id: 'done', label: 'Done' },
];
const STATUS_LABEL = Object.fromEntries(STATUSES.map(s => [s.id, s.label]));

const KEYS = {
  projects: 'ft.projects.v1',
  settings: 'ft.settings.v1',
  notified: 'ft.notified.v1',
};

function load(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

let projects = load(KEYS.projects, []);
let settings = Object.assign({ currency: '$', view: 'board' }, load(KEYS.settings, {}));
let editingId = null;

function saveProjects() {
  localStorage.setItem(KEYS.projects, JSON.stringify(projects));
  render();
}
function saveSettings() {
  localStorage.setItem(KEYS.settings, JSON.stringify(settings));
}
function newId() {
  return (crypto.randomUUID && crypto.randomUUID()) || Date.now().toString(36) + Math.random().toString(36).slice(2);
}

/* ================= Helpers ================= */

const $ = sel => document.querySelector(sel);

function esc(text) {
  return String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function money(n) {
  const num = Number(n) || 0;
  return settings.currency + num.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function parseDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Whole days from today until the date (negative = in the past). */
function daysLeft(iso) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((parseDate(iso) - today) / 86400000);
}

function formatDate(iso) {
  return parseDate(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** Text and colour class for the deadline badge. */
function deadlineInfo(p) {
  if (!p.deadline) return null;
  if (p.status === 'done') return { cls: '', text: '📅 ' + formatDate(p.deadline) };
  const d = daysLeft(p.deadline);
  if (d < 0) return { cls: 'overdue', text: `⚠ ${-d} day${d === -1 ? '' : 's'} overdue` };
  if (d === 0) return { cls: 'overdue', text: '⏰ Due today' };
  if (d === 1) return { cls: 'soon', text: '⏰ Due tomorrow' };
  if (d <= 3) return { cls: 'soon', text: `⏰ In ${d} days` };
  return { cls: '', text: '📅 ' + formatDate(p.deadline) };
}

function isOverdue(p) {
  return p.status !== 'done' && p.deadline && daysLeft(p.deadline) < 0;
}

function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), 2200);
}

/* ================= Filtering ================= */

function filtered() {
  const q = $('#search').value.trim().toLowerCase();
  const status = $('#filterStatus').value;
  const pay = $('#filterPay').value;
  return projects.filter(p => {
    if (q && !`${p.name} ${p.client} ${p.notes || ''}`.toLowerCase().includes(q)) return false;
    if (status && p.status !== status) return false;
    if (pay === 'paid' && !p.paid) return false;
    if (pay === 'unpaid' && p.paid) return false;
    return true;
  });
}

/** Active before done; then nearest deadline (overdue first); then projects with no deadline. */
function byDeadline(a, b) {
  const aDone = a.status === 'done', bDone = b.status === 'done';
  if (aDone !== bDone) return aDone ? 1 : -1;
  if (!a.deadline && !b.deadline) return (b.createdAt || 0) - (a.createdAt || 0);
  if (!a.deadline) return 1;
  if (!b.deadline) return -1;
  return a.deadline.localeCompare(b.deadline);
}

/* ================= Rendering ================= */

function render() {
  renderStats();
  renderClients();
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.view === settings.view));
  $('#filterStatus').hidden = settings.view === 'board';
  if (settings.view === 'board') renderBoard(); else renderList();
}

function renderStats() {
  const now = new Date();
  const active = projects.filter(p => p.status !== 'done');
  const overdue = projects.filter(isOverdue);
  const waiting = projects.filter(p => p.status === 'done' && !p.paid);
  const earned = projects.filter(p => {
    if (!p.paid || !p.paidAt) return false;
    const d = new Date(p.paidAt);
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  });
  const sum = list => list.reduce((s, p) => s + (Number(p.price) || 0), 0);

  $('#stats').innerHTML = `
    <div class="stat"><div class="label">Active projects</div><div class="value">${active.length}</div></div>
    <div class="stat ${overdue.length ? 'alert' : ''}"><div class="label">Overdue</div><div class="value">${overdue.length}</div></div>
    <div class="stat"><div class="label">Waiting for payment</div><div class="value">${money(sum(waiting))}</div></div>
    <div class="stat"><div class="label">Earned this month</div><div class="value">${money(sum(earned))}</div></div>`;
}

function renderClients() {
  const names = [...new Set(projects.map(p => p.client).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  $('#clientList').innerHTML = names.map(n => `<option value="${esc(n)}">`).join('');
}

function cardHTML(p) {
  const dl = deadlineInfo(p);
  const idx = STATUSES.findIndex(s => s.id === p.status);
  const next = STATUSES[idx + 1];
  const price = Number(p.price) > 0
    ? `<span class="badge ${p.paid ? 'paid' : 'unpaid'}">${money(p.price)} · ${p.paid ? 'paid' : 'unpaid'}</span>`
    : '';
  let actions = '';
  if (next) actions += `<button class="small-btn" data-action="next" title="Move to ${next.label}">→ ${next.label}</button>`;
  if (p.status === 'done' && !p.paid) actions += `<button class="small-btn pay" data-action="pay">✓ Mark paid</button>`;
  return `
    <article class="card" draggable="true" data-id="${p.id}">
      <div class="title">${esc(p.name)}</div>
      <div class="client">${esc(p.client)}</div>
      ${(dl || price) ? `<div class="meta">${dl ? `<span class="badge ${dl.cls}">${dl.text}</span>` : ''}${price}</div>` : ''}
      ${actions ? `<div class="card-actions">${actions}</div>` : ''}
    </article>`;
}

function renderBoard() {
  const list = filtered().sort(byDeadline);
  $('#view').innerHTML = `<div class="board">${STATUSES.map(s => {
    const items = list.filter(p => p.status === s.id);
    return `
      <section class="column" data-status="${s.id}">
        <h3><span>${s.label}</span><span>${items.length}</span></h3>
        ${items.map(cardHTML).join('') || '<div class="empty">Drop projects here</div>'}
      </section>`;
  }).join('')}</div>`;
}

function renderList() {
  const list = filtered().sort(byDeadline);
  if (!list.length) {
    $('#view').innerHTML = `<div class="nothing">${projects.length ? 'Nothing matches your search.' : 'No projects yet. Tap + to add your first one.'}</div>`;
    return;
  }
  $('#view').innerHTML = `<div class="list">${list.map(p => {
    const dl = deadlineInfo(p);
    return `
      <div class="list-row" data-id="${p.id}">
        <div>
          <div class="title">${esc(p.name)}</div>
          <div class="client">${esc(p.client)}</div>
          <div class="row-meta">
            <span class="status-pill ${p.status}">${STATUS_LABEL[p.status]}</span>
            ${dl ? `<span class="badge ${dl.cls}">${dl.text}</span>` : ''}
          </div>
        </div>
        <div class="price">${Number(p.price) > 0 ? money(p.price) : '—'}</div>
        <button class="small-btn ${p.paid ? '' : 'pay'}" data-action="togglePaid" title="Change payment status">${p.paid ? '✓ Paid' : 'Unpaid'}</button>
      </div>`;
  }).join('')}</div>`;
}

/* ================= Actions ================= */

function update(id, changes) {
  const p = projects.find(x => x.id === id);
  if (!p) return;
  Object.assign(p, changes);
  if ('paid' in changes) p.paidAt = changes.paid ? (p.paidAt || Date.now()) : null;
  p.updatedAt = Date.now();
  saveProjects();
}

function moveToNext(id) {
  const p = projects.find(x => x.id === id);
  const idx = STATUSES.findIndex(s => s.id === p.status);
  const next = STATUSES[idx + 1];
  if (!next) return;
  update(id, { status: next.id });
  toast(`"${p.name}" → ${next.label}`);
}

/* ================= Dialog: add / edit ================= */

const dialog = $('#projectDialog');
const form = $('#projectForm');

function openProject(id = null) {
  editingId = id;
  const p = projects.find(x => x.id === id) || { status: 'lead' };
  form.reset();
  $('#dialogTitle').textContent = id ? 'Edit project' : 'New project';
  $('#deleteBtn').hidden = !id;
  form.name.value = p.name || '';
  form.client.value = p.client || '';
  form.status.value = p.status;
  form.deadline.value = p.deadline || '';
  form.price.value = p.price ?? '';
  form.paid.checked = !!p.paid;
  form.notes.value = p.notes || '';
  dialog.showModal();
  if (!id) form.name.focus();
}

form.addEventListener('submit', e => {
  e.preventDefault();
  const data = {
    name: form.name.value.trim(),
    client: form.client.value.trim(),
    status: form.status.value,
    deadline: form.deadline.value || null,
    price: form.price.value === '' ? null : Number(form.price.value),
    paid: form.paid.checked,
    notes: form.notes.value.trim(),
  };
  if (!data.name || !data.client) return;

  if (editingId) {
    update(editingId, data);
    toast('Saved');
  } else {
    projects.push({ id: newId(), createdAt: Date.now(), updatedAt: Date.now(), paidAt: data.paid ? Date.now() : null, ...data });
    saveProjects();
    toast('Project added');
  }
  dialog.close();
});

$('#cancelBtn').addEventListener('click', () => dialog.close());

$('#deleteBtn').addEventListener('click', () => {
  const p = projects.find(x => x.id === editingId);
  if (!p || !confirm(`Delete "${p.name}"? This cannot be undone.`)) return;
  projects = projects.filter(x => x.id !== editingId);
  saveProjects();
  dialog.close();
  toast('Project deleted');
});

/* ================= View events ================= */

const view = $('#view');

view.addEventListener('click', e => {
  const holder = e.target.closest('[data-id]');
  if (!holder) return;
  const id = holder.dataset.id;
  const action = e.target.closest('[data-action]')?.dataset.action;
  if (action === 'next') return moveToNext(id);
  if (action === 'pay') { update(id, { paid: true }); return toast('Marked as paid 💰'); }
  if (action === 'togglePaid') {
    const p = projects.find(x => x.id === id);
    return update(id, { paid: !p.paid });
  }
  openProject(id);
});

// Drag and drop between board columns (mouse). On phones, use the "→" button.
view.addEventListener('dragstart', e => {
  const card = e.target.closest('.card');
  if (!card) return;
  e.dataTransfer.setData('text/plain', card.dataset.id);
  e.dataTransfer.effectAllowed = 'move';
  card.classList.add('dragging');
});
view.addEventListener('dragend', e => e.target.closest('.card')?.classList.remove('dragging'));
view.addEventListener('dragover', e => {
  const col = e.target.closest('.column');
  if (!col) return;
  e.preventDefault();
  document.querySelectorAll('.column.drop').forEach(c => c !== col && c.classList.remove('drop'));
  col.classList.add('drop');
});
view.addEventListener('dragleave', e => {
  const col = e.target.closest('.column');
  if (col && !col.contains(e.relatedTarget)) col.classList.remove('drop');
});
view.addEventListener('drop', e => {
  const col = e.target.closest('.column');
  if (!col) return;
  e.preventDefault();
  col.classList.remove('drop');
  const id = e.dataTransfer.getData('text/plain');
  const p = projects.find(x => x.id === id);
  if (p && p.status !== col.dataset.status) update(id, { status: col.dataset.status });
});

/* ================= Toolbar ================= */

document.querySelectorAll('.tab').forEach(tab => tab.addEventListener('click', () => {
  settings.view = tab.dataset.view;
  saveSettings();
  render();
}));
['#search', '#filterStatus', '#filterPay'].forEach(sel => $(sel).addEventListener('input', render));
$('#addBtn').addEventListener('click', () => openProject());

document.addEventListener('keydown', e => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
  if (e.key.toLowerCase() === 'n' && !typing && !dialog.open && !menuDialog.open && !e.ctrlKey && !e.metaKey) {
    e.preventDefault();
    openProject();
  }
  if (e.key === '/' && !typing) { e.preventDefault(); $('#search').focus(); }
});

/* ================= Settings & backup ================= */

const menuDialog = $('#menuDialog');
const menuForm = $('#menuForm');

$('#menuBtn').addEventListener('click', () => {
  menuForm.currency.value = settings.currency;
  menuDialog.showModal();
});
menuForm.addEventListener('submit', e => {
  e.preventDefault();
  settings.currency = menuForm.currency.value.trim() || '$';
  saveSettings();
  render();
  menuDialog.close();
});

function download(filename, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$('#exportBtn').addEventListener('click', () => {
  const backup = { app: 'freelance-tracker', version: 1, exportedAt: new Date().toISOString(), settings, projects };
  download(`freelance-backup-${todayISO()}.json`, JSON.stringify(backup, null, 2), 'application/json');
  toast('Backup downloaded');
});

$('#csvBtn').addEventListener('click', () => {
  const cols = ['name', 'client', 'status', 'deadline', 'price', 'paid', 'notes'];
  const cell = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = projects.map(p => cols.map(c => cell(c === 'status' ? STATUS_LABEL[p.status] : c === 'paid' ? (p.paid ? 'yes' : 'no') : p[c])).join(','));
  download(`freelance-projects-${todayISO()}.csv`, '﻿' + [cols.join(','), ...rows].join('\r\n'), 'text/csv');
});

$('#importBtn').addEventListener('click', () => $('#importFile').click());
$('#importFile').addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const list = Array.isArray(data) ? data : data.projects;
    const valid = Array.isArray(list) && list.every(p => p && p.id && p.name && p.client && STATUS_LABEL[p.status]);
    if (!valid) throw new Error('bad file');
    if (!confirm(`Replace your ${projects.length} project(s) with ${list.length} from the backup?`)) return;
    projects = list;
    if (data.settings?.currency) settings.currency = data.settings.currency;
    saveSettings();
    saveProjects();
    menuDialog.close();
    toast('Backup imported');
  } catch {
    alert('This file is not a valid Freelance Tracker backup.');
  }
});

/* ================= Deadline reminders ================= */

function updateNotifyButton() {
  const btn = $('#notifyBtn');
  if (!('Notification' in window)) { btn.hidden = true; return; }
  const on = Notification.permission === 'granted';
  btn.classList.toggle('on', on);
  btn.textContent = on ? '🔔' : '🔕';
  btn.title = on ? 'Reminders are on' : 'Turn on deadline reminders';
}

$('#notifyBtn').addEventListener('click', async () => {
  if (Notification.permission === 'granted') return toast('Reminders are on. You can turn them off in browser settings.');
  if (Notification.permission === 'denied') return toast('Notifications are blocked. Allow them in browser settings.');
  await Notification.requestPermission();
  updateNotifyButton();
  if (Notification.permission === 'granted') { toast('Reminders are on'); checkReminders(); }
});

async function showNotification(title, body, tag) {
  const options = { body, tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' };
  const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
  if (reg) reg.showNotification(title, options);
  else new Notification(title, options);
}

/** Notify once a day about projects that are overdue, due today or due tomorrow. */
function checkReminders() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const today = todayISO();
  const sent = load(KEYS.notified, {});
  for (const p of projects) {
    if (p.status === 'done' || !p.deadline) continue;
    const d = daysLeft(p.deadline);
    if (d > 1) continue;
    const key = `${p.id}:${today}`;
    if (sent[key]) continue;
    const when = d < 0 ? 'is overdue!' : d === 0 ? 'is due today' : 'is due tomorrow';
    showNotification(`${p.name} ${when}`, `Client: ${p.client}`, p.id);
    sent[key] = 1;
  }
  // forget old entries
  for (const k of Object.keys(sent)) if (!k.endsWith(today)) delete sent[k];
  localStorage.setItem(KEYS.notified, JSON.stringify(sent));
}

/* ================= Start ================= */

$('#filterStatus').innerHTML = '<option value="">All statuses</option>' + STATUSES.map(s => `<option value="${s.id}">${s.label}</option>`).join('');
form.status.innerHTML = STATUSES.map(s => `<option value="${s.id}">${s.label}</option>`).join('');

render();
if (new URLSearchParams(location.search).has('new')) openProject(); // "Add project" app shortcut
updateNotifyButton();
checkReminders();
setInterval(() => { render(); checkReminders(); }, 30 * 60 * 1000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { render(); checkReminders(); }
});

// Keep data in sync if the app is open in two tabs.
window.addEventListener('storage', e => {
  if (e.key === KEYS.projects) { projects = load(KEYS.projects, []); render(); }
});

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(err => console.warn('Service worker failed:', err));
}
