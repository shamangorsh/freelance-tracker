'use strict';

/* ================= Data ================= */

// The ids stay the same in saved data; the visible names come from i18n.js ("status.lead" etc.).
const STATUSES = ['lead', 'progress', 'review', 'done'].map(id => ({
  id,
  get label() { return t('status.' + id); },
  get hint() { return t('statusHint.' + id); },
}));
const statusLabel = id => t('status.' + id);
const isStatus = id => STATUSES.some(s => s.id === id);

const KEYS = {
  projects: 'ft.projects.v1',
  settings: 'ft.settings.v1',
  notified: 'ft.notified.v1',
  deleted: 'ft.deleted.v1', // id -> time of deletion (needed so sync can delete on other devices)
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
let settings = Object.assign({ currency: 'USD', view: 'board', lang: defaultLanguage(), theme: '' }, load(KEYS.settings, {}));

// Currencies in the settings list (ISO codes). The symbol and name come from the browser (Intl).
const CURRENCIES = ['USD', 'EUR', 'GBP', 'RUB', 'UAH', 'KZT', 'BYN', 'UZS', 'GEL', 'AMD', 'AZN', 'TRY', 'PLN', 'CNY', 'JPY', 'INR', 'VND', 'THB', 'AED', 'CAD', 'AUD'];
// Older versions saved a symbol ("$", "₽"…). Turn it into a code.
function currencyCode(value) {
  const v = String(value || '').trim();
  if (/^[A-Za-z]{3}$/.test(v)) return v.toUpperCase();
  const bySymbol = { '$': 'USD', '€': 'EUR', '£': 'GBP', '₽': 'RUB', 'руб': 'RUB', '₴': 'UAH', '₸': 'KZT', '¥': 'CNY', '₹': 'INR', '₫': 'VND', '₺': 'TRY', 'zł': 'PLN', '₾': 'GEL', '֏': 'AMD', '₼': 'AZN', '฿': 'THB' };
  return bySymbol[v] || 'USD';
}
settings.currency = currencyCode(settings.currency);
let editingId = null;

// Address options, used by the design comparison page:
//   ?demo=1      show sample projects, save nothing
//   ?theme=cute  show a theme without saving it
//   ?lang=ru     show a language without saving it
const params = new URLSearchParams(location.search);
const DEMO = params.has('demo');
const THEMES = { light: '#ffffff', dark: '#1e2029', cute: '#ffffff' }; // theme -> phone status bar colour
// Styles from older versions: show the closest style that still exists.
const OLD_THEMES = { calm: 'light', 'classic-light': 'light', pro: 'dark' };
if (OLD_THEMES[settings.theme]) settings.theme = OLD_THEMES[settings.theme];
/** Until the user picks a style, follow the device: Black in dark mode, Light otherwise. */
function deviceTheme() {
  return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
if (I18N[params.get('lang')]) settings.lang = params.get('lang');
if (DEMO) projects = demoProjects();

function applyTheme() {
  const theme = THEMES[params.get('theme')] ? params.get('theme') : (THEMES[settings.theme] ? settings.theme : deviceTheme());
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content = THEMES[theme];
  if (theme === 'cute') loadCuteFonts();
}

// The Cute style uses 3 Google Fonts. They are loaded only when this style is chosen.
function loadCuteFonts() {
  if (document.getElementById('cuteFonts')) return;
  const link = document.createElement('link');
  link.id = 'cuteFonts';
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Caveat:wght@700&family=Manrope:wght@500;700;800&family=Unbounded:wght@700;800&display=swap';
  document.head.append(link);
}

function demoProjects() {
  const ru = settings.lang === 'ru';
  const now = Date.now();
  const day = n => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const rows = [
    ['Mobile app mockups', 'Макеты приложения', 'TechStart', 'lead', 14, 1500, false],
    ['Logo for a café', 'Логотип для кафе', 'Green Cafe', 'lead', null, 300, false],
    ['Landing page', 'Лендинг', 'Anna Smith', 'progress', -2, 800, false],
    ['Instagram posts (10)', 'Посты для Instagram', 'Bloom Studio', 'progress', 5, 250, false],
    ['Banner set', 'Набор баннеров', 'Mark Lee', 'review', 1, 150, false],
    ['Business cards', 'Визитки', 'Mark Lee', 'done', -10, 120, false],
    ['Brand guide', 'Брендбук', 'Green Cafe', 'done', -5, 600, true],
  ];
  return rows.map(([en, ruName, client, status, d, price, paid], i) => ({
    id: 'demo' + i, name: ru ? ruName : en, client, status,
    deadline: d === null ? null : day(d), price, paid,
    paidAt: paid ? now : null, createdAt: now - i, updatedAt: now,
  }));
}

function saveProjects() {
  if (DEMO) { render(); return; } // demo data is never saved
  localStorage.setItem(KEYS.projects, JSON.stringify(projects));
  render();
  if (typeof Sync !== 'undefined') Sync.schedule();
}
function saveSettings() {
  if (DEMO) return;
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
  try {
    // The browser puts the symbol in the right place for the language: "$1,500" or "1 500 ₽".
    return new Intl.NumberFormat(LANG, { style: 'currency', currency: settings.currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(num);
  } catch {
    return settings.currency + ' ' + num.toLocaleString(LANG, { maximumFractionDigits: 2 });
  }
}

/** One line for the currency list, e.g. "₽  Russian ruble (RUB)". */
function currencyLabel(code) {
  let symbol = code, name = code;
  try {
    symbol = new Intl.NumberFormat(LANG, { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' })
      .formatToParts(0).find(p => p.type === 'currency')?.value || code;
  } catch {}
  try {
    name = new Intl.DisplayNames([LANG], { type: 'currency' }).of(code) || code;
    name = name.charAt(0).toUpperCase() + name.slice(1);
  } catch {}
  return symbol === code ? `${name} (${code})` : `${symbol}  ${name} (${code})`;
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
  return parseDate(iso).toLocaleDateString(LANG, { day: 'numeric', month: 'short' });
}

/** Text and colour class for the deadline badge. */
function deadlineInfo(p) {
  if (!p.deadline) return null;
  if (p.status === 'done') return { cls: '', text: '📅 ' + formatDate(p.deadline) };
  const d = daysLeft(p.deadline);
  if (d < 0) return { cls: 'overdue', text: '⚠ ' + t('daysOverdue', { n: -d }) };
  if (d === 0) return { cls: 'overdue', text: '⏰ ' + t('dueToday') };
  if (d === 1) return { cls: 'soon', text: '⏰ ' + t('dueTomorrow') };
  if (d <= 3) return { cls: 'soon', text: '⏰ ' + t('inDays', { n: d }) };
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
  toast.timer = setTimeout(() => el.classList.remove('show'), Math.max(2200, message.length * 55)); // long text stays longer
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
    <div class="stat"><div class="label">${t('activeProjects')}</div><div class="value">${active.length}</div></div>
    <div class="stat ${overdue.length ? 'alert' : ''}"><div class="label">${t('overdue')}</div><div class="value">${overdue.length}</div></div>
    <div class="stat"><div class="label">${t('waitingPayment')}</div><div class="value">${money(sum(waiting))}</div></div>
    <div class="stat"><div class="label">${t('earnedMonth')}</div><div class="value">${money(sum(earned))}</div></div>`;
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
    ? `<span class="badge ${p.paid ? 'paid' : 'unpaid'}">${money(p.price)} · ${t(p.paid ? 'paidLower' : 'unpaidLower')}</span>`
    : '';
  let actions = '';
  if (next) actions += `<button class="small-btn" data-action="next" title="${esc(t('moveTo', { status: next.label }))}">→ ${esc(next.label)}</button>`;
  if (p.status === 'done' && !p.paid) actions += `<button class="small-btn pay" data-action="pay">✓ ${t('markPaid')}</button>`;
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
        <h3 title="${esc(s.hint)}"><span>${esc(s.label)} <span class="info">ⓘ</span></span><span>${items.length}</span></h3>
        ${items.map(cardHTML).join('') || `<div class="empty">${t('dropHere')}</div>`}
      </section>`;
  }).join('')}</div>`;
}

function renderList() {
  const list = filtered().sort(byDeadline);
  if (!list.length) {
    $('#view').innerHTML = `<div class="nothing">${t(projects.length ? 'nothingFound' : 'noProjects')}</div>`;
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
            <span class="status-pill ${p.status}">${esc(statusLabel(p.status))}</span>
            ${dl ? `<span class="badge ${dl.cls}">${dl.text}</span>` : ''}
          </div>
        </div>
        <div class="price">${Number(p.price) > 0 ? money(p.price) : '—'}</div>
        <button class="small-btn ${p.paid ? '' : 'pay'}" data-action="togglePaid" title="${t('changePayment')}">${p.paid ? '✓ ' + t('paid') : t('unpaid')}</button>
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
  toast(t('movedTo', { name: p.name, status: next.label }));
}

/* ================= Dialog: add / edit ================= */

const dialog = $('#projectDialog');
const form = $('#projectForm');

function openProject(id = null) {
  editingId = id;
  const p = projects.find(x => x.id === id) || { status: 'lead' };
  form.reset();
  $('#dialogTitle').textContent = t(id ? 'editProject' : 'newProject');
  $('#deleteBtn').hidden = !id;
  form.name.value = p.name || '';
  form.client.value = p.client || '';
  form.status.value = p.status;
  form.deadline.value = p.deadline || '';
  form.price.value = p.price ?? '';
  form.paid.checked = !!p.paid;
  form.notes.value = p.notes || '';
  $('#importHint').hidden = true;
  updateStatusHint();
  dialog.showModal();
  if (!id) form.name.focus();
}

// Short explanation under the status field (e.g. what "New request" means).
function updateStatusHint() {
  $('#statusHint').textContent = 'ⓘ ' + t('statusHint.' + form.status.value);
}
form.status.addEventListener('change', updateStatusHint);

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
    toast(t('saved'));
  } else {
    projects.push({ id: newId(), createdAt: Date.now(), updatedAt: Date.now(), paidAt: data.paid ? Date.now() : null, ...data });
    saveProjects();
    toast(t('projectAdded'));
  }
  dialog.close();
});

$('#cancelBtn').addEventListener('click', () => dialog.close());

$('#deleteBtn').addEventListener('click', () => {
  const p = projects.find(x => x.id === editingId);
  if (!p || !confirm(t('confirmDelete', { name: p.name }))) return;
  projects = projects.filter(x => x.id !== editingId);
  if (!DEMO) {
    const deleted = load(KEYS.deleted, {});
    deleted[editingId] = Date.now();
    localStorage.setItem(KEYS.deleted, JSON.stringify(deleted));
  }
  saveProjects();
  dialog.close();
  toast(t('projectDeleted'));
});

/* ================= View events ================= */

const view = $('#view');

view.addEventListener('click', e => {
  const holder = e.target.closest('[data-id]');
  if (!holder) return;
  const id = holder.dataset.id;
  const action = e.target.closest('[data-action]')?.dataset.action;
  if (action === 'next') return moveToNext(id);
  if (action === 'pay') { update(id, { paid: true }); return toast(t('markedPaid')); }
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
  draggingCard = true;
});
view.addEventListener('dragend', e => {
  e.target.closest('.card')?.classList.remove('dragging');
  draggingCard = false;
});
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

/* ================= New project from a file, text or link ================= */
// Drop a brief, an e-mail, a document, a picture or a link anywhere on the window (or on a column to pick
// its status), paste it with Ctrl+V, or use "Fill in from a file" in the project form.
// importer.js reads it and fills in the form; the user checks it and presses Save.

let draggingCard = false; // true while a project card is dragged inside the app
const dropOverlay = $('#dropOverlay');
let overlayTimer;

function isOutsideDrag(e) {
  if (draggingCard || !e.dataTransfer) return false;
  const types = [...e.dataTransfer.types];
  return types.includes('Files') || types.includes('text/uri-list') || types.includes('text/plain');
}

document.addEventListener('dragover', e => {
  if (!isOutsideDrag(e)) return;
  e.preventDefault(); // otherwise the browser opens the file itself
  e.dataTransfer.dropEffect = 'copy';
  dropOverlay.hidden = false;
  // "dragover" repeats while the file is over the window; when it stops, hide the overlay
  clearTimeout(overlayTimer);
  overlayTimer = setTimeout(() => {
    dropOverlay.hidden = true;
    document.querySelectorAll('.column.drop').forEach(c => c.classList.remove('drop'));
  }, 250);
});

document.addEventListener('drop', e => {
  if (!isOutsideDrag(e)) return;
  e.preventDefault();
  clearTimeout(overlayTimer);
  dropOverlay.hidden = true;
  const status = e.target.closest?.('.column')?.dataset.status;
  const dt = e.dataTransfer;
  // read everything now: the browser empties dataTransfer after this event
  const input = {
    files: [...dt.files],
    url: (dt.getData('text/uri-list') || '').split(/\r?\n/).find(l => l && !l.startsWith('#')) || '',
    text: dt.getData('text/plain') || '',
  };
  if (input.url && input.text.trim() === input.url.trim()) input.text = '';
  importDraft(input, status);
});

// Paste a file or text on the main screen (not inside a text field).
document.addEventListener('paste', e => {
  if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
  if (menuDialog.open) return;
  const files = [...(e.clipboardData?.files || [])];
  const text = e.clipboardData?.getData('text/plain') || '';
  if (!files.length && !text.trim()) return;
  e.preventDefault();
  const isLink = /^https?:\/\/\S+$/.test(text.trim());
  importDraft({ files, text: isLink ? '' : text, url: isLink ? text.trim() : '' });
});

$('#fromFileBtn').addEventListener('click', () => $('#draftFile').click());
$('#draftFile').addEventListener('change', e => {
  const files = [...e.target.files];
  e.target.value = '';
  if (files.length) importDraft({ files });
});

// "Open with → Freelance Tracker" on a computer where the app is installed (see file_handlers in manifest.json)
if ('launchQueue' in window) {
  window.launchQueue.setConsumer(async params => {
    if (!params.files?.length) return;
    const files = await Promise.all(params.files.map(h => h.getFile()));
    importDraft({ files });
  });
}

/**
 * Analyse the input and put the result into the project form.
 * A new form opens if none is open. In an open form, only empty fields are filled.
 */
async function importDraft(input, status) {
  let draft = null;
  try {
    const clients = [...new Set(projects.map(p => p.client).filter(Boolean))];
    draft = await Importer.analyze(input, { clients, lang: LANG });
  } catch (err) {
    console.warn('Import failed:', err);
  }
  if (!draft) { toast(t('importFailed')); return; }

  if (!dialog.open) openProject();
  if (status && !editingId) { form.status.value = status; updateStatusHint(); }
  const empty = el => el.value.trim() === '';
  if (draft.name && empty(form.name)) form.name.value = draft.name;
  if (draft.client && empty(form.client)) form.client.value = draft.client;
  if (draft.deadline && empty(form.deadline)) form.deadline.value = draft.deadline;
  if (draft.price !== null && empty(form.price)) form.price.value = draft.price;
  if (draft.notes) form.notes.value = [form.notes.value.trim(), draft.notes].filter(Boolean).join('\n\n');

  const labels = { name: 'importName', client: 'importClient', deadline: 'importDeadline', price: 'importPrice' };
  const found = draft.found.map(k => t(labels[k]));
  const source = draft.source === 'text' ? t('importText') : t('importQuote', { name: draft.source });
  const hint = $('#importHint');
  hint.textContent = found.length ? t('importFound', { source, fields: found.join(', ') })
    : draft.name ? t('importNameOnly', { source })
    : t('importNothing', { source });
  hint.hidden = false;
  (empty(form.name) ? form.name : empty(form.client) ? form.client : form.name).focus();
}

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

$('#menuBtn').addEventListener('click', e => {
  // small "turn" animation of the gear
  const btn = e.currentTarget;
  btn.classList.remove('spin');
  void btn.offsetWidth;
  btn.classList.add('spin');
  menuForm.currency.value = settings.currency;
  menuForm.lang.value = LANG;
  menuForm.theme.value = document.documentElement.dataset.theme;
  menuDialog.showModal();
});

// The currency changes at once too.
menuForm.currency.addEventListener('change', () => {
  settings.currency = menuForm.currency.value;
  saveSettings();
  render();
});

menuForm.theme.addEventListener('change', () => {
  settings.theme = menuForm.theme.value;
  params.delete('theme');
  saveSettings();
  applyTheme();
});

// The language changes at once, without closing the dialog.
menuForm.lang.addEventListener('change', () => {
  settings.lang = menuForm.lang.value;
  saveSettings();
  applyLanguage();
});

/** Apply the current language to every part of the app. */
function applyLanguage() {
  setLanguage(settings.lang);
  const options = STATUSES.map(s => `<option value="${s.id}">${esc(s.label)}</option>`).join('');
  const filterValue = $('#filterStatus').value;
  const formValue = form.status.value;
  $('#filterStatus').innerHTML = `<option value="">${t('allStatuses')}</option>` + options;
  form.status.innerHTML = options;
  $('#filterStatus').value = filterValue;
  form.status.value = formValue || 'lead';
  menuForm.lang.innerHTML = Object.entries(LANGUAGES).map(([code, name]) => `<option value="${code}">${name}</option>`).join('');
  menuForm.lang.value = LANG;
  const codes = CURRENCIES.includes(settings.currency) ? CURRENCIES : [settings.currency, ...CURRENCIES];
  menuForm.currency.innerHTML = codes.map(code => `<option value="${code}">${esc(currencyLabel(code))}</option>`).join('');
  menuForm.currency.value = settings.currency;
  menuForm.theme.innerHTML = Object.keys(THEMES).map(id => `<option value="${id}">${t('theme.' + id)}</option>`).join('');
  menuForm.theme.value = document.documentElement.dataset.theme || deviceTheme();
  render();
  updateNotifyButton();
  if (typeof Sync !== 'undefined') Sync.refresh();
}
menuForm.addEventListener('submit', e => {
  e.preventDefault();
  settings.currency = menuForm.currency.value || 'USD';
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
  toast(t('backupDownloaded'));
});

$('#csvBtn').addEventListener('click', () => {
  const cols = ['name', 'client', 'status', 'deadline', 'price', 'paid', 'notes'];
  const cell = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = projects.map(p => cols.map(c => cell(c === 'status' ? statusLabel(p.status) : c === 'paid' ? t(p.paid ? 'yes' : 'no') : p[c])).join(','));
  download(`freelance-projects-${todayISO()}.csv`, '﻿' + [t('csvHeader'), ...rows].join('\r\n'), 'text/csv');
});

$('#importBtn').addEventListener('click', () => $('#importFile').click());
$('#importFile').addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const list = Array.isArray(data) ? data : data.projects;
    const valid = Array.isArray(list) && list.every(p => p && p.id && p.name && p.client && isStatus(p.status));
    if (!valid) throw new Error('bad file');
    if (!confirm(t('confirmImport', { current: projects.length, count: list.length }))) return;
    const now = Date.now();
    projects = list.map(p => ({ ...p, updatedAt: now })); // newest version wins in sync
    if (data.settings?.currency) settings.currency = currencyCode(data.settings.currency);
    saveSettings();
    saveProjects();
    menuDialog.close();
    toast(t('backupImported'));
  } catch {
    alert(t('badBackup'));
  }
});

/* ================= Deadline reminders ================= */

// Reminders are a simple on/off setting of the app (on by default).
// If the browser allows notifications, reminders come as system notifications.
// If it blocks them (or has no notifications), reminders appear inside the app, in a banner.
function remindersOn() {
  return settings.reminders !== false;
}
function canNotify() {
  return 'Notification' in window && Notification.permission === 'granted';
}

function updateNotifyButton(animate = false) {
  const btn = $('#notifyBtn');
  const on = remindersOn();
  btn.classList.toggle('off', !on);
  btn.setAttribute('aria-pressed', String(on));
  btn.title = t(on ? 'remindersOn' : 'remindersOff');
  btn.setAttribute('aria-label', btn.title);
  if (animate && on) {
    // restart the "ring" animation
    btn.classList.remove('ring');
    void btn.offsetWidth;
    btn.classList.add('ring');
  }
}
$('#notifyBtn').addEventListener('animationend', e => e.currentTarget.classList.remove('ring'));
$('#menuBtn').addEventListener('animationend', e => e.currentTarget.classList.remove('spin'));

$('#notifyBtn').addEventListener('click', async () => {
  settings.reminders = !remindersOn();
  saveSettings();
  updateNotifyButton(true);
  if (!settings.reminders) {
    hideReminderBanner();
    return toast(t('remindersTurnedOff'));
  }
  // Ask the browser once. If the person says no, reminders still work inside the app.
  if ('Notification' in window && Notification.permission === 'default') {
    try { await Notification.requestPermission(); } catch { /* old browsers */ }
  }
  toast(t(canNotify() ? 'remindersTurnedOn' : 'remindersInApp'));
  localStorage.removeItem(KEYS.notified); // show today's reminders again right now
  checkReminders();
});

async function showNotification(title, body, tag) {
  const options = { body, tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' };
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
    if (reg) await reg.showNotification(title, options);
    else new Notification(title, options);
  } catch (err) {
    console.warn('Could not show a reminder:', err.message); // e.g. permission was removed in browser settings
  }
}

/* --- in-app reminder banner --- */
function showReminderBanner(items) {
  const banner = $('#reminderBanner');
  banner.innerHTML = `
    <div class="rb-head">
      <strong>⏰ ${esc(t('needAttention', { n: items.length }))}</strong>
      <button type="button" class="rb-close" aria-label="${esc(t('close'))}" title="${esc(t('close'))}">✕</button>
    </div>
    <ul>${items.map(({ p, text }) => `
      <li><button type="button" class="rb-item" data-open="${esc(p.id)}"><b>${esc(p.name)}</b> · ${esc(p.client)} — <span class="${text.cls}">${esc(text.label)}</span></button></li>`).join('')}
    </ul>`;
  banner.hidden = false;
}
function hideReminderBanner() {
  $('#reminderBanner').hidden = true;
}
$('#reminderBanner').addEventListener('click', e => {
  if (e.target.closest('.rb-close')) return hideReminderBanner();
  const item = e.target.closest('[data-open]');
  if (item) openProject(item.dataset.open);
});

/** Once a day, remind about projects that are overdue, due today or due tomorrow. */
function checkReminders() {
  if (!remindersOn()) return hideReminderBanner();
  const today = todayISO();
  const sent = load(KEYS.notified, {});
  const due = [];
  for (const p of projects) {
    if (p.status === 'done' || !p.deadline) continue;
    const d = daysLeft(p.deadline);
    if (d > 1) continue;
    const key = `${p.id}:${today}`;
    if (sent[key]) continue;
    sent[key] = 1;
    due.push({ p, d });
  }
  if (due.length) {
    due.sort((a, b) => a.d - b.d);
    if (canNotify()) {
      for (const { p, d } of due) {
        const key = d < 0 ? 'notifOverdue' : d === 0 ? 'notifToday' : 'notifTomorrow';
        showNotification(t(key, { name: p.name }), t('notifClient', { client: p.client }), p.id);
      }
    } else {
      showReminderBanner(due.map(({ p, d }) => ({
        p,
        text: d < 0 ? { cls: 'overdue', label: t('daysOverdue', { n: -d }) }
          : { cls: 'soon', label: t(d === 0 ? 'dueToday' : 'dueTomorrow') },
      })));
    }
  }
  // forget old entries
  for (const k of Object.keys(sent)) if (!k.endsWith(today)) delete sent[k];
  if (!DEMO) localStorage.setItem(KEYS.notified, JSON.stringify(sent));
}

/* ================= Start ================= */

applyTheme();
applyLanguage(); // also renders the app
if (new URLSearchParams(location.search).has('new')) openProject(); // "Add project" app shortcut
checkReminders();
setInterval(() => { render(); checkReminders(); }, 30 * 60 * 1000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { render(); checkReminders(); }
});

// Keep data in sync if the app is open in two tabs.
window.addEventListener('storage', e => {
  if (e.key === KEYS.projects && !DEMO) { projects = load(KEYS.projects, []); render(); }
});

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(err => console.warn('Service worker failed:', err));
}
