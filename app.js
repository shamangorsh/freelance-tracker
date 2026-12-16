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
let settings = Object.assign({ currency: 'USD', lang: defaultLanguage(), theme: '' }, load(KEYS.settings, {}));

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
const THEMES = { light: '#ffffff', dark: '#1e2029', cute: '#ffffff', 'cute-dark': '#231c3b' }; // theme -> phone status bar colour
// Styles from older versions: show the closest style that still exists.
const OLD_THEMES = { calm: 'light', 'classic-light': 'light', pro: 'dark', graphite: 'dark' };
if (OLD_THEMES[settings.theme]) settings.theme = OLD_THEMES[settings.theme];
/** Until the user picks a style, follow the device: Black in dark mode, Light otherwise. */
function deviceTheme() {
  return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
if (I18N[params.get('lang')]) settings.lang = params.get('lang');
if (DEMO) projects = demoProjects();
delete settings.oneScreen; // the old "One screen" button (versions 33-36)

/** The style to show: from the address (?theme=), then from the settings, then like the device. */
function currentTheme() {
  return [params.get('theme'), settings.theme].find(id => THEMES[id]) || deviceTheme();
}

function applyTheme() {
  const theme = currentTheme();
  // "Cute dark" = all the shapes and fonts of Cute (data-theme) with other colours (data-tone)
  document.documentElement.dataset.theme = theme === 'cute-dark' ? 'cute' : theme;
  document.documentElement.dataset.tone = /dark/.test(theme) ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]').content = THEMES[theme];
  if (theme.startsWith('cute')) loadCuteFonts();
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
    // more projects, so the "By client" groups have something to show
    ['Online shop design', 'Дизайн интернет-магазина', 'TechStart', 'progress', 9, 2200, false],
    ['App icon', 'Иконка приложения', 'TechStart', 'review', 2, 180, false],
    ['Pitch deck', 'Презентация для инвесторов', 'TechStart', 'done', -14, 650, true],
    ['Email newsletter', 'Email-рассылка', 'TechStart', 'lead', null, 350, false],
    ['Menu for the café', 'Меню для кафе', 'Green Cafe', 'progress', 3, 400, false],
    ['Coffee cup stickers', 'Наклейки на стаканы', 'Green Cafe', 'review', 0, 90, false],
    ['Wedding invitations', 'Свадебные приглашения', 'Olga Petrova', 'progress', 6, 280, false],
    ['Photo album layout', 'Вёрстка фотоальбома', 'Olga Petrova', 'lead', 30, 500, false],
    ['Stories templates', 'Шаблоны для сторис', 'Bloom Studio', 'review', -1, 200, false],
    ['Spring campaign banners', 'Весенние баннеры', 'Bloom Studio', 'lead', 20, 450, false],
    ['Website texts', 'Тексты для сайта', 'Bloom Studio', 'done', -20, 300, true],
    ['Book cover', 'Обложка книги', 'Ivan Sokolov', 'progress', 12, 350, false],
    ['Illustrations (5)', 'Иллюстрации к книге (5)', 'Ivan Sokolov', 'lead', null, 750, false],
    ['YouTube thumbnails', 'Превью для YouTube', 'Max Fit Gym', 'progress', 1, 120, false],
    ['Gym flyers', 'Флаеры для спортзала', 'Max Fit Gym', 'done', -3, 160, false],
    ['T-shirt print', 'Принт на футболки', 'Max Fit Gym', 'review', 4, 220, false],
    ['Portfolio website', 'Сайт-портфолио', 'Anna Smith', 'lead', 25, 1200, false],
    ['Logo update', 'Обновление логотипа', 'Anna Smith', 'done', -30, 400, true],
    ['Packaging design', 'Дизайн упаковки', 'Honey Farm', 'progress', 8, 900, false],
    ['Label for honey jars', 'Этикетка для мёда', 'Honey Farm', 'review', -4, 250, false],
    ['Price list', 'Прайс-лист', 'Nails by Kate', 'lead', 7, 80, false],
    ['Instagram avatar', 'Аватарка для Instagram', 'Nails by Kate', 'done', -8, 60, true],
  ];
  // subtasks for a few demo projects: [English, Russian, done]
  const tasks = {
    0: [['Collect requirements', 'Собрать требования', true], ['Wireframes', 'Вайрфреймы', false]],
    2: [['Prototype', 'Прототип', true], ['First screen design', 'Дизайн первого экрана', true], ['Mobile version', 'Мобильная версия', false], ['Send the files', 'Передать файлы', false]],
    7: [['Home page', 'Главная страница', true], ['Product page', 'Карточка товара', false], ['Cart', 'Корзина', false], ['Checkout', 'Оформление заказа', false], ['UI kit', 'UI-кит', false]],
    12: [['3 sketches', '3 эскиза', true], ['Final version', 'Финальная версия', true], ['Files for print', 'Файлы для печати', true]],
  };
  const advances = { 2: 500, 8: 150, 14: 300 }; // a few projects with a prepayment
  return rows.map(([en, ruName, client, status, d, price, paid], i) => ({
    payments: advances[i] ? [{ amount: advances[i], at: now }] : [],
    tasks: (tasks[i] || []).map(([tEn, tRu, done], k) => ({ id: `demo${i}-${k}`, text: ru ? tRu : tEn, done })),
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

/**
 * The work is with the client: on review or done. Then the deadline is met, so the project
 * is never overdue, shows no "due soon" warning and gets no reminders.
 */
function handedIn(p) {
  return p.status === 'review' || p.status === 'done';
}

/** Text and colour class for the deadline badge. */
function deadlineInfo(p) {
  if (!p.deadline) return null;
  if (handedIn(p)) return { cls: '', text: '📅 ' + formatDate(p.deadline) };
  const d = daysLeft(p.deadline);
  if (d < 0) return { cls: 'overdue', text: '⚠ ' + t('daysOverdue', { n: -d }) };
  if (d === 0) return { cls: 'overdue', text: '⏰ ' + t('dueToday') };
  if (d === 1) return { cls: 'soon', text: '⏰ ' + t('dueTomorrow') };
  if (d <= 3) return { cls: 'soon', text: '⏰ ' + t('inDays', { n: d }) };
  return { cls: '', text: '📅 ' + formatDate(p.deadline) };
}

function isOverdue(p) {
  return !handedIn(p) && p.deadline && daysLeft(p.deadline) < 0;
}

function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), Math.max(2200, message.length * 55)); // long text stays longer
}

/* ================= Filtering ================= */

// A click on a number at the top shows only the projects behind it.
const STAT_FILTERS = {
  active: p => p.status !== 'done',
  overdue: p => isOverdue(p),
  waiting: p => dueOf(p) > 0,
  earned: p => { const now = new Date(); return earnedIn(p, now.getFullYear(), now.getMonth()) > 0; },
};
let statFilter = null; // a key of STAT_FILTERS, or null = all projects; not saved

function filtered() {
  const q = $('#search').value.trim().toLowerCase();
  // the "One screen" board has no filters, only the search
  const status = isOneScreen() ? '' : $('#filterStatus').value;
  const pay = isOneScreen() ? '' : $('#filterPay').value;
  return projects.filter(p => {
    if (statFilter && !STAT_FILTERS[statFilter](p)) return false;
    const subtasks = (p.tasks || []).map(s => s.text).join(' ');
    if (q && !`${p.name} ${p.client} ${p.notes || ''} ${subtasks}`.toLowerCase().includes(q)) return false;
    if (status && p.status !== status) return false;
    if (pay === 'paid' && !p.paid) return false;
    if (pay === 'unpaid' && p.paid) return false;
    return true;
  });
}

/** Active before done; finished but unpaid before paid; then nearest deadline (overdue first); then no deadline. */
/** ★ "Today": the project is highlighted and comes first in its group until midnight (p.focus = the day it was marked). */
const isFocus = p => p.focus === todayISO();
function focusButtonHTML(p) {
  const on = isFocus(p);
  return `<button type="button" class="focus-btn ${on ? 'on' : ''}" data-action="focus" aria-pressed="${on}" title="${esc(t(on ? 'focusOff' : 'focusOn'))}" aria-label="${esc(t(on ? 'focusOff' : 'focusOn'))}">★</button>`;
}

function byDeadline(a, b) {
  const aDone = a.status === 'done', bDone = b.status === 'done';
  if (aDone !== bDone) return aDone ? 1 : -1;
  if (isFocus(a) !== isFocus(b)) return isFocus(a) ? -1 : 1; // ★ today first
  if (aDone && !!a.paid !== !!b.paid) return a.paid ? 1 : -1; // money you still have to get comes first
  if (!a.deadline && !b.deadline) return (b.createdAt || 0) - (a.createdAt || 0);
  if (!a.deadline) return 1;
  if (!b.deadline) return -1;
  return a.deadline.localeCompare(b.deadline);
}

/* ================= Rendering ================= */

function render() {
  if (statFilter && !projects.some(STAT_FILTERS[statFilter])) statFilter = null; // nothing left there (e.g. the last late project is finished): show everything again
  document.body.classList.toggle('one-screen', isOneScreen());
  renderStats();
  renderClients();
  document.querySelectorAll('.tab[data-group]').forEach(t => {
    const on = t.dataset.group === (settings.groupBy || 'status');
    t.classList.toggle('active', on);
    t.setAttribute('aria-pressed', on);
  });
  if (isOneScreen()) return renderBoard(); // board.js
  renderList();
  renderPictureBoard();
}

/* ---------- "Current work" picture board (under the list) ---------- */

const PICTURE_STATUSES = ['lead', 'progress', 'review']; // finished work is not shown here

// Colours for client groups: the same client always gets the same colour.
const CLIENT_COLORS = ['#7c6cf0', '#2f8fe8', '#d9820f', '#16a34a', '#db2777', '#0891b2', '#9333ea', '#dc2626', '#65a30d', '#c2410c'];
function clientColor(name) {
  let h = 0;
  for (const ch of String(name).toLowerCase()) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return CLIENT_COLORS[h % CLIENT_COLORS.length];
}

/**
 * One group per client, in the order of the list. The list is sorted by deadline,
 * so the client with the most urgent work comes first. "green cafe" and "Green Cafe" are one client.
 */
function groupByClient(list) {
  const byName = new Map();
  for (const p of list) {
    const name = (p.client || '').trim();
    const key = name.toLowerCase(); // '' = projects without a client: one group "No client"
    if (!byName.has(key)) byName.set(key, { label: name || t('noClient'), none: !name, items: [] });
    const group = byName.get(key);
    if (name && group.label === group.label.toLowerCase() && name !== name.toLowerCase()) group.label = name; // "Green Cafe", not "green cafe"
    group.items.push(p);
  }
  return [...byName.values()];
}
const sumOf = items => items.reduce((s, p) => s + (Number(p.price) || 0), 0);

/*
 * Money received. A project can be paid in parts: p.payments = [{ amount, at }] is the money that came
 * before the project was fully paid (a prepayment / advance, or part of a salary from a regular employer).
 * p.paid means "fully paid"; the rest of the price arrived at p.paidAt.
 */
const priceOf = p => Number(p.price) || 0;
const paymentsOf = p => (Array.isArray(p.payments) ? p.payments : []).filter(x => Number(x?.amount) > 0);
const prepaidOf = p => paymentsOf(p).reduce((s, x) => s + Number(x.amount), 0);
const receivedOf = p => p.paid ? Math.max(priceOf(p), prepaidOf(p)) : Math.min(prepaidOf(p), priceOf(p) || Infinity);
const dueOf = p => p.paid ? 0 : Math.max(0, priceOf(p) - prepaidOf(p));
const receivedSum = items => items.reduce((s, p) => s + receivedOf(p), 0);
const dueSum = items => items.reduce((s, p) => s + dueOf(p), 0);

/** Money that came for this project in the given month (advances by their date, the rest when fully paid). */
function earnedIn(p, year, month) {
  const inMonth = time => { if (!time) return false; const d = new Date(time); return d.getFullYear() === year && d.getMonth() === month; };
  let sum = paymentsOf(p).filter(x => inMonth(x.at)).reduce((s, x) => s + Number(x.amount), 0);
  if (p.paid && inMonth(p.paidAt)) sum += Math.max(0, priceOf(p) - prepaidOf(p));
  return sum;
}

/** Changes the advances so they add up to `target`: a bigger number is a new payment today, a smaller one takes back the latest ones. */
function paymentsWithTotal(list, target) {
  const payments = list.map(x => ({ amount: Number(x.amount), at: x.at }));
  let diff = target - payments.reduce((s, x) => s + x.amount, 0);
  if (diff > 0) payments.push({ amount: diff, at: Date.now() });
  while (diff < 0 && payments.length) {
    const last = payments[payments.length - 1];
    const take = Math.min(last.amount, -diff);
    last.amount -= take; diff += take;
    if (!last.amount) payments.pop();
  }
  return payments;
}

/*
 * Ready-made covers (covers/*.webp) for cards without a picture of their own.
 * The first word of the project name (then of the notes) that fits a topic picks the cover,
 * so "Фото для сайта" gets the photo cover. A word fits when it starts with one of the stems;
 * the longest stem wins ("постер" is print, not "пост" = social).
 * Stems of 1–2 letters must be the whole word. Stems of 3–4 letters allow only a short ending
 * ("пост", "посты"), so "постоянный" or "знакомство" do not count.
 */
const COVER_WORDS = {
  architecture: 'архитект массинг генплан мастерплан фасад здани застройк квартал территор благоустр ландшафт урбан гп жк architect massing masterplan facade building urban landscape',
  interior: 'интерьер квартир планировк кухн спальн гостин ремонт мебел декор шоурум interior apartment furniture kitchen bedroom decor',
  brand: 'лого логот брендбук бренд фирменн айдентик нейминг визитк знак logo brand identity naming',
  web: 'сайт лендинг веб вебдиз интерфейс приложени интернет фигм дашборд landing website webdesign figma dashboard ecommerce ui ux app web',
  social: 'сторис пост соцсет инстаграм инста баннер реклам таргет контент карусел аватар smm instagram stories post banner social carousel ads вк vk',
  video: 'видео ролик монтаж превью ютуб рилс анимац моушн клип трейлер стрим тикток шортс youtube video reels motion animation trailer stream tiktok shorts',
  print: 'упаковк этикетк наклейк стикер флаер буклет листовк плакат постер афиш меню печат полиграф открытк приглашени прайс каталог журнал книг альбом фотоальбом мерч футболк вывеск label packaging package sticker flyer poster print menu catalog invitation magazine book merch signage',
  illustration: 'иллюстрац рисун рисов персонаж комикс скетч портрет картин арт illustration drawing character comic sketch portrait art',
  presentation: 'презентац слайд инфограф отчет питч диаграм график pitch deck presentation slides infographic report chart кп',
  text: 'текст стать копирайт рерайт перевод блог редактур сценари письм рассылк описани сео seo copy copywrit article translation blog text writing newsletter',
  code: 'разработ код программ скрипт бот парсер сервер бэкенд фронтенд интеграц автоматиз база api develop code coding bot script backend frontend parser server integration automation database',
  photo: 'фото фотос фотог фотош ретуш съемк предметк камер photo retouch shoot camera',
};
const COVER_STEMS = Object.entries(COVER_WORDS).flatMap(([cover, stems]) => stems.split(' ').map(stem => [stem, cover]));

function coverFor(p) {
  const text = `${p.name || ''} ${(p.notes || '').slice(0, 200)}`.toLowerCase().replace(/ё/g, 'е');
  for (const word of text.split(/[^a-zа-я0-9]+/)) {
    if (!word) continue;
    let best = null;
    for (const [stem, cover] of COVER_STEMS) {
      const fits = stem.length <= 2 ? word === stem
        : word.startsWith(stem) && (stem.length > 4 || word.length <= stem.length + 3);
      if (fits && (!best || stem.length > best[0].length)) best = [stem, cover];
    }
    if (best) return best[1];
  }
  return 'general';
}

// Every topic has 3 covers: "print.webp", "print-2.webp", "print-3.webp".
// The project id picks one, so a project usually keeps the same cover.
// used = { topic: [times each cover is already used in this group] }: if the picked cover is
// already used there, the least used one is taken, so cards side by side look different.
const COVER_VARIANTS = ['', '-2', '-3'];
function coverFile(p, used = {}) {
  const topic = coverFor(p);
  let h = 0;
  for (const ch of String(p.id)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  const counts = used[topic] ||= COVER_VARIANTS.map(() => 0);
  let pick = h % COVER_VARIANTS.length;
  for (let k = 1; k < COVER_VARIANTS.length; k++) {
    const other = (h + k) % COVER_VARIANTS.length;
    if (counts[other] < counts[pick]) pick = other;
  }
  counts[pick]++;
  return `covers/${topic}${COVER_VARIANTS[pick]}.webp`;
}

/**
 * byClient: the card shows the status (the group already shows the client).
 * usedCovers: covers already shown in this group (see coverFile).
 */
function pictureCardHTML(p, byClient = false, usedCovers = {}) {
  const src = Pictures.url(p.id);
  const dl = deadlineInfo(p);
  const price = Number(p.price) > 0 ? `<span class="pcard-price">${money(p.price)}</span>` : '';
  const letter = esc((p.name || '?').trim().charAt(0).toUpperCase());
  const second = byClient
    ? `<span class="pcard-status" data-status="${p.status}">${esc(statusLabel(p.status))}</span>`
    : p.client ? `<div class="client">${esc(p.client)}</div>` : '';
  return `
    <article class="pcard ${isOverdue(p) ? 'late' : ''}" data-id="${p.id}" tabindex="0">
      <div class="pcard-pic ${src ? '' : 'cover'}">
        ${src ? `<img src="${src}" alt="">`
          // the letter stays under the ready-made cover, so it shows if the cover cannot load
          : `<span class="pcard-letter" aria-hidden="true">${letter}</span><img src="${coverFile(p, usedCovers)}" alt="" loading="lazy" decoding="async">`}
        <button type="button" class="pcard-add" data-action="picture">${src ? '✎ ' + esc(t('changePicture')) : '+ ' + esc(t('addPicture'))}</button>
      </div>
      <div class="pcard-body">
        <div class="title">${esc(p.name)}</div>
        ${second}
        ${(dl || price || p.tasks?.length || p.share) ? `<div class="pcard-meta">${dl ? `<span class="badge ${dl.cls}">${dl.text}</span>` : ''}${subtaskBadgeHTML(p)}${sharedBadgeHTML(p)}${price}</div>` : ''}
      </div>
    </article>`;
}

function pictureGroupHTML({ label, count, items, attrs, byClient }) {
  const usedCovers = {};
  return `
    <section class="pb-col" ${attrs}>
      <div class="pb-arrow"><span>${esc(label)}</span> <b>(${count})</b></div>
      <div class="pb-sum">${money(sumOf(items))}</div>
      <div class="pb-cards">${items.map(p => pictureCardHTML(p, byClient, usedCovers)).join('') || `<div class="pb-empty">${esc(t('pbEmpty'))}</div>`}</div>
    </section>`;
}

function renderPictureBoard() {
  const box = $('#pictureBoard');
  const open = settings.pictureBoard !== false;
  const byClient = settings.pbGroup === 'client';
  const switcher = open ? `
      <div class="tabs pb-group" role="group" aria-label="${esc(t('pbGroupBy'))}">
        <button type="button" class="tab ${byClient ? '' : 'active'}" data-pbgroup="status" aria-pressed="${!byClient}">${esc(t('pbByStatus'))}</button>
        <button type="button" class="tab ${byClient ? 'active' : ''}" data-pbgroup="client" aria-pressed="${byClient}">${esc(t('pbByClient'))}</button>
      </div>` : '';
  const head = `
    <div class="pb-head">
      <h2 id="pbTitle">${esc(t('pbTitle'))}</h2>
      ${open ? `<span class="hint">${esc(t('pbHint'))}</span>` : ''}
      ${switcher}
      <button type="button" class="ghost pb-toggle" data-pb="toggle" aria-expanded="${open}">${esc(t(open ? 'pbHide' : 'pbShow'))}</button>
    </div>`;
  box.classList.toggle('closed', !open);
  if (!open) { box.innerHTML = head; return; }
  const list = filtered().filter(p => PICTURE_STATUSES.includes(p.status)).sort(byDeadline);

  let groups;
  if (byClient) {
    groups = groupByClient(list).map(g => ({
      ...g, count: g.items.length, byClient: true,
      attrs: `data-client="${esc(g.label)}" style="--pbc: ${clientColor(g.label)}"`,
    }));
    if (!groups.length) {
      box.innerHTML = head + `<div class="pb-empty">${esc(t('pbEmpty'))}</div>`;
      return;
    }
  } else {
    groups = PICTURE_STATUSES.map(id => {
      const items = list.filter(p => p.status === id);
      return { label: statusLabel(id), count: items.length, items, byClient: false, attrs: `data-status="${id}"` };
    });
  }
  box.innerHTML = head + `<div class="pb-cols ${byClient ? 'by-client' : ''}">${groups.map(pictureGroupHTML).join('')}</div>`;
}

function renderStats() {
  const now = new Date();
  const active = projects.filter(p => p.status !== 'done');
  const overdue = projects.filter(isOverdue);
  // All money not received yet, whatever the status (advances already subtracted); the finished part is shown below it.
  const waiting = dueSum(projects);
  const toBill = dueSum(projects.filter(p => p.status === 'done'));
  const earned = projects.reduce((s, p) => s + earnedIn(p, now.getFullYear(), now.getMonth()), 0);

  const box = (key, label, count, value, { cls = '', sub = '' } = {}) => {
    const on = statFilter === key;
    const inside = `<span class="label">${esc(t(label))}</span><span class="value">${value}${on ? ' <small>✕</small>' : ''}</span>${sub ? `<span class="stat-sub">${esc(sub)}</span>` : ''}`;
    return count
      ? `<button type="button" class="stat ${cls}" data-stat="${key}" aria-pressed="${on}" title="${esc(t(on ? 'showAll' : 'showStat.' + key))}">${inside}</button>`
      : `<div class="stat">${inside}</div>`; // nothing to show
  };
  const count = key => projects.filter(STAT_FILTERS[key]).length;
  $('#stats').innerHTML =
    box('active', 'activeProjects', active.length, active.length)
    + box('overdue', 'overdue', overdue.length, overdue.length, { cls: 'alert' })
    + box('waiting', 'waitingPayment', count('waiting'), money(waiting), { sub: toBill && toBill !== waiting ? `${t('finishedWork')} ${money(toBill)}` : '' })
    + box('earned', 'earnedMonth', count('earned'), money(earned));
}

function renderClients() {
  const names = [...new Set(projects.map(p => p.client).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  $('#clientList').innerHTML = names.map(n => `<option value="${esc(n)}">`).join('');
}

const byClientView = () => settings.groupBy === 'client';

/** Title of a group (a client or a status): colour dot, name, number of projects, total money ("received ₽X of ₽Y" once some money came). */
function clientHeadHTML(g) {
  const total = sumOf(g.items);
  const got = receivedSum(g.items);
  const moneyText = !got || !total ? money(total)
    : got >= total ? `${money(total)} <span class="client-paid" title="${esc(t('allReceived'))}">✓</span>`
    : `<span class="client-unpaid">${esc(t('receivedOf', { got: money(got), total: money(total) }))}</span>`;
  const late = g.items.filter(isOverdue).length;
  // a <span>, so it can sit inside the <summary> of a folding group
  return `
    <span class="client-head">
      <span class="client-name"><i class="client-dot" aria-hidden="true"></i>${esc(g.label)} <b>(${g.items.length})</b>${late ? `<span class="head-alert" title="${esc(t('overdue'))}">⚠ ${late}</span>` : ''}</span>
      <span class="client-money">${moneyText}</span>
    </span>`;
}

/**
 * Buttons that move a project to its next step:
 * Request → "In progress"; In progress → "Done" (goes to Review);
 * Review → back "In progress" or "Done"; Done → the payment button.
 */
function rowActionsHTML(p) {
  const move = (to, label, cls = '') =>
    `<button type="button" class="small-btn move ${cls}" data-action="move" data-to="${to}" title="${esc(t('moveTo', { status: statusLabel(to) }))}">${esc(label)}</button>`;
  switch (p.status) {
    case 'lead': return move('progress', '→ ' + statusLabel('progress'));
    case 'progress': return move('review', '✓ ' + t('finishBtn'), 'ok');
    case 'review': return move('progress', '↩ ' + statusLabel('progress')) + move('done', '✓ ' + statusLabel('done'), 'ok');
    default:
      return `<button type="button" class="small-btn ${p.paid ? '' : 'pay'}" data-action="togglePaid" title="${t('changePayment')}">${p.paid ? '✓ ' + t('paid') : t('unpaid')}</button>`;
  }
}

// "By status": work you are doing now comes first, finished work last.
const LIST_STATUS_ORDER = ['progress', 'review', 'lead', 'done'];
const STATUS_COLORS = { lead: '#7c6cf0', progress: '#2f8fe8', review: '#d9820f', done: '#16a34a' };

/** In a client group the row hides the client; in a status group it hides the status (the group title shows it). */
function listRowHTML(p, byClient) {
  const dl = deadlineInfo(p);
  const pill = byClient ? `<span class="status-pill ${p.status}">${esc(statusLabel(p.status))}</span>` : '';
  const tasks = subtaskBadgeHTML(p, true);
  return `
      <div class="list-row ${isFocus(p) ? 'focus' : ''}" data-id="${p.id}">
        <div>
          <div class="title">${esc(p.name)} ${focusButtonHTML(p)}</div>
          ${byClient || !p.client ? '' : `<div class="client">${esc(p.client)}</div>`}
          ${(pill || dl || tasks || p.share) ? `<div class="row-meta">${pill}${dl ? `<span class="badge ${dl.cls}">${dl.text}</span>` : ''}${tasks}${sharedBadgeHTML(p)}</div>` : ''}
        </div>
        <div class="price">${Number(p.price) > 0 ? money(p.price) : '—'}${p.paid && p.status !== 'done' ? `<small class="paid-mark">✓ ${esc(t('paidLower'))}</small>` : !p.paid && prepaidOf(p) ? `<small class="prepaid-mark">${esc(t('receivedShort', { sum: money(receivedOf(p)) }))}</small>` : ''}</div>
        <div class="row-actions">${rowActionsHTML(p)}</div>
        ${openChecklists.has(p.id) ? rowChecklistHTML(p) : ''}
      </div>`;
}

// Rows whose subtask checklist is open (click "☑ 2/4" to open or close it). Kept while the page is open.
const openChecklists = new Set();

/** The subtasks of a project, right in the list: a tick is saved at once. */
function rowChecklistHTML(p) {
  return `
        <ul class="row-tasks">${(p.tasks || []).map((s, i) => `
          <li class="${s.done ? 'done' : ''}"><label><input type="checkbox" data-task-index="${i}" ${s.done ? 'checked' : ''}><span>${esc(s.text)}</span></label>${taskPersonHTML(p.share, s, i)}</li>`).join('')}
        </ul>`;
}

/* ---------- shared projects (shares.js) ---------- */

/** "👥 Sasha" on a shared project: the other people who see it. */
function sharedBadgeHTML(p) {
  if (!p.share) return '';
  const others = (p.share.members || []).filter(m => m.id !== p.share.me).map(m => m.name);
  return `<span class="badge shared" title="${esc(t('sharedProject'))}">👥 ${esc(others.join(', ') || t('nobodyYet'))}</span>`;
}

/** In a shared project every task has a list "who does it". A finished task also shows who ticked it. */
function taskPersonHTML(share, s, i) {
  if (!share) return '';
  const people = share.members || [];
  const author = s.done && s.by !== s.who && people.find(m => m.id === s.by);
  return `${author ? `<small class="task-by">✓ ${esc(author.name)}</small>` : ''}
    <select class="task-who" data-who-index="${i}" aria-label="${esc(t('whoDoes'))}" title="${esc(t('whoDoes'))}">
      <option value="">${esc(t('anyone'))}</option>
      ${people.map(m => `<option value="${esc(m.id)}" ${m.id === s.who ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}
    </select>`;
}

/** Tick or untick a task. In a shared project, remember who did it. */
function tickTask(share, s, done) {
  const task = { ...s, done };
  if (done && share) task.by = share.me; else delete task.by;
  return task;
}

/**
 * The form was open for a while, and sync may have changed the project meanwhile (another person or another device).
 * Keep only what the user really changed in the form: opened = the project when the form was opened,
 * data = the form now, current = the project now.
 */
function onlyMyChanges(opened, data, current) {
  const same = (a, b) => JSON.stringify(a === '' ? null : a ?? null) === JSON.stringify(b === '' ? null : b ?? null);
  const changes = {};
  for (const [key, value] of Object.entries(data)) if (!same(value, opened[key])) changes[key] = value;
  if (!changes.tasks) return changes;

  const before = new Map((opened.tasks || []).map(s => [s.id, s]));
  const draft = new Map(data.tasks.map(s => [s.id, s]));
  const now = current.tasks || [];
  const result = [];
  for (const s of now) {
    const mine = draft.get(s.id);
    const old = before.get(s.id);
    if (!mine) { if (!old) result.push(s); continue; } // not in the form: new from sync (keep), or deleted by me
    const task = { ...s };
    for (const k of ['text', 'done', 'who', 'by']) {
      if (same(mine[k], old?.[k])) continue;
      if (mine[k] === undefined) delete task[k]; else task[k] = mine[k];
    }
    result.push(task);
  }
  const have = new Set(now.map(s => s.id));
  for (const s of data.tasks) if (!have.has(s.id) && (!before.has(s.id) || !same(s, before.get(s.id)))) result.push(s); // added by me
  changes.tasks = result;
  return changes;
}

/**
 * Groups fold and unfold. id is a status ('progress', 'done'…) or 'client:<name in small letters>'.
 * At first every group is open except "Done"; after that each group stays the way you left it
 * (settings.openGroups). A group always opens by itself when you search, or when the status
 * filter shows only that group.
 */
function groupOpen(id) {
  if (statFilter || $('#search').value.trim() !== '' || $('#filterStatus').value === id) return true;
  const saved = settings.openGroups?.[id];
  if (typeof saved === 'boolean') return saved;
  return id === 'done' ? !!settings.doneOpen : true; // doneOpen: saved by the previous version
}

const filtersOn = () => !!(statFilter || $('#search').value.trim() || $('#filterStatus').value || $('#filterPay').value);

/** "+" in a group title: a new project that already has this group's status (or client). */
function groupAddHTML(g, byClient) {
  const data = byClient ? `data-add-client="${esc(g.none ? '' : g.label)}"` : `data-add-status="${g.id}"`;
  const label = t('addToGroup', { group: g.label });
  return `<button type="button" class="group-add" ${data} title="${esc(label)}" aria-label="${esc(label)}">+</button>`;
}

function renderList() {
  const list = filtered().sort(byDeadline);
  const byClient = byClientView();
  // By status without filters, all 4 groups are shown, even empty ones, so you can add a project to any of them.
  const showEmpty = !byClient && !filtersOn();
  if (!list.length && !showEmpty) {
    $('#view').innerHTML = `<div class="nothing">${t(projects.length ? 'nothingFound' : 'noProjects')}</div>`;
    return;
  }
  const groups = byClient
    ? groupByClient(list).map(g => ({ ...g, id: 'client:' + g.label.toLowerCase(), color: clientColor(g.label) }))
    : LIST_STATUS_ORDER.map(id => ({
        id, label: statusLabel(id), color: STATUS_COLORS[id],
        items: list.filter(p => p.status === id),
      })).filter(g => g.items.length || showEmpty);
  $('#view').innerHTML = `<div class="list grouped">${groups.map(g => `
    <details class="list-group fold" data-group="${esc(g.id)}" style="--cc: ${g.color}" ${groupOpen(g.id) ? 'open' : ''}>
      <summary>${clientHeadHTML(g)}${groupAddHTML(g, byClient)}</summary>
      ${g.items.map(p => listRowHTML(p, byClient)).join('') || `<div class="group-empty">${esc(t('groupEmpty'))}</div>`}
    </details>`).join('')}</div>`;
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

/* ================= Dialog: add / edit ================= */

const dialog = $('#projectDialog');
const form = $('#projectForm');

/** preset: fields for a new project, e.g. { status: 'review' } or { client: 'Green Cafe' } (the "+" of a group). */
function openProject(id = null, preset = {}) {
  leaveForm(true); // the last form, if the browser has not reported its closing yet
  editingId = id;
  const p = projects.find(x => x.id === id) || { status: 'lead', ...preset };
  form.reset();
  $('#dialogTitle').textContent = t(id ? 'editProject' : 'newProject');
  $('#deleteBtn').hidden = !id;
  form.name.value = p.name || '';
  form.client.value = p.client || '';
  form.status.value = p.status;
  form.deadline.value = p.deadline || '';
  form.price.value = p.price ?? '';
  form.paid.checked = !!p.paid;
  form.prepaid.value = prepaidOf(p) || '';
  draftPayments = paymentsOf(p);
  updatePrepaidHint();
  form.notes.value = p.notes || '';
  draftTasks = (p.tasks || []).map(s => ({ ...s })); // a copy: "Don't save" throws the changes away
  draftShare = p.share || null;
  openedProject = JSON.parse(JSON.stringify(p));
  if (typeof Shares !== 'undefined') Shares.renderField(id);
  editingTask = -1;
  renderSubtasks();
  $('#importHint').hidden = true;
  pendingPicture = null;
  showPicturePreview();
  updateStatusHint();
  formAtStart = JSON.stringify(formData());
  formLeft = false;
  dialog.showModal();
  if (!id) form.name.focus();
}

// Short explanation under the status field (e.g. what "New request" means).
function updateStatusHint() {
  $('#statusHint').textContent = 'ⓘ ' + t('statusHint.' + form.status.value);
}
form.status.addEventListener('change', updateStatusHint);

// Advances of the project in the dialog, and a line like "Left to receive: ₽3,000" under the price.
let draftPayments = [];
function updatePrepaidHint() {
  const price = Number(form.price.value) || 0;
  const got = Number(form.prepaid.value) || 0;
  const hint = $('#prepaidHint');
  hint.hidden = !(got > 0) || form.paid.checked;
  if (hint.hidden) return;
  const dates = draftPayments.length > 1 ? ' · ' + t('paymentsCount', { n: draftPayments.length }) : '';
  hint.textContent = price > got ? t('leftToReceive', { sum: money(price - got) }) + dates : '✓ ' + t('allReceived') + dates;
}
['input', 'change'].forEach(ev => [form.price, form.prepaid, form.paid].forEach(el => el.addEventListener(ev, updatePrepaidHint)));

/** What is in the form now. A number or a date that is only half typed does not count: the old one stays. */
function formData() {
  const typed = (el, value, old) => el.validity.valid ? value : old ?? null;
  return {
    name: form.name.value.trim(),
    client: form.client.value.trim(),
    status: form.status.value,
    deadline: typed(form.deadline, form.deadline.value || null, openedProject.deadline),
    price: typed(form.price, form.price.value === '' ? null : Number(form.price.value), openedProject.price),
    paid: form.paid.checked,
    payments: form.prepaid.validity.valid ? paymentsWithTotal(draftPayments, Number(form.prepaid.value) || 0) : draftPayments,
    notes: form.notes.value.trim(),
    tasks: draftTasks.map(s => ({ ...s })),
  };
}

/** Save the form. When nothing was changed, nothing happens (and an empty new project is not added). */
function saveForm() {
  finishSubtaskEdit(true); // a subtask text that is still open is saved too
  addSubtask(); // text typed in "New subtask" but not added yet is not lost
  const data = formData();
  if (JSON.stringify(data) === formAtStart && !pendingPicture) return;
  data.name ||= openedProject.name || data.client || t('noName'); // closed without a name

  const id = editingId || newId();
  if (editingId) {
    const current = projects.find(p => p.id === editingId);
    if (!current) return; // deleted on another device in the meantime
    update(editingId, onlyMyChanges(openedProject, data, current));
    toast(t('saved'));
  } else {
    statFilter = null; // a new project must be visible
    projects.push({ id, createdAt: Date.now(), updatedAt: Date.now(), paidAt: data.paid ? Date.now() : null, ...data });
    saveProjects();
    toast(t('projectAdded'));
  }
  savePendingPicture(id);
}

// Every way out of the form saves it: Save, Esc, a click outside, "back" on a phone.
// Only "Don't save" and "Delete" throw the changes away.
let formAtStart = ''; // formData() when the form was opened
let formLeft = true; // the open form is already saved or thrown away
function leaveForm(save) {
  if (formLeft) return;
  formLeft = true;
  if (save) saveForm();
}
function closeForm(save) {
  leaveForm(save);
  dialog.close();
}
form.addEventListener('submit', e => { e.preventDefault(); closeForm(true); });
dialog.addEventListener('cancel', e => { if (e.target === dialog) leaveForm(true); }); // Esc (the file fields send "cancel" too)
dialog.addEventListener('close', () => leaveForm(true)); // any other way; this event comes a little late

// A click outside closes the form. The mouse must go down there too: selecting text may end outside.
let pressedOutside = false;
const isOutside = e => {
  const r = dialog.getBoundingClientRect();
  return e.target === dialog && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
};
dialog.addEventListener('mousedown', e => { pressedOutside = isOutside(e); });
dialog.addEventListener('click', e => { if (pressedOutside && isOutside(e)) closeForm(true); });

/* ---------- subtasks in the project form ---------- */
// Like the picture, the list is changed here and saved with the project when the form is closed.
let draftTasks = []; // [{ id, text, done }]
let draftShare = null; // who works on the project in the form (p.share), or null
let openedProject = {}; // the project as it was when the form was opened
let editingTask = -1; // index of the subtask whose text is being changed (✎), or -1

function renderSubtasks() {
  $('#subtaskList').innerHTML = draftTasks.map((s, i) => i === editingTask ? `
    <li class="subtask editing" data-i="${i}">
      <input class="subtask-edit-input" value="${esc(s.text)}" maxlength="200" aria-label="${esc(t('editSubtask'))}">
    </li>` : `
    <li class="subtask ${s.done ? 'done' : ''}" data-i="${i}">
      <label><input type="checkbox" ${s.done ? 'checked' : ''}><span>${esc(s.text)}</span></label>${taskPersonHTML(draftShare, s, i)}
      <button type="button" class="subtask-edit" title="${esc(t('editSubtask'))}" aria-label="${esc(t('editSubtask'))}">✎</button>
      <button type="button" class="subtask-del" title="${esc(t('removeSubtask'))}" aria-label="${esc(t('removeSubtask'))}">×</button>
    </li>`).join('');
  const done = draftTasks.filter(s => s.done).length;
  $('#subtaskCount').textContent = draftTasks.length ? t('subtasksDone', { done, total: draftTasks.length }) : '';
}

/** Open the text of a subtask for changing. */
function startSubtaskEdit(i) {
  finishSubtaskEdit(true);
  editingTask = i;
  renderSubtasks();
  const input = $('#subtaskList .subtask-edit-input');
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length); // cursor at the end, to fix a typo
}

/** Close the open subtask text: keep = save the new text (an empty text keeps the old one). */
function finishSubtaskEdit(keep) {
  if (editingTask < 0) return;
  const i = editingTask;
  const text = $('#subtaskList .subtask-edit-input')?.value.trim();
  editingTask = -1; // first, so the "blur" that comes when the field disappears does nothing
  if (keep && text && draftTasks[i]) draftTasks[i].text = text;
  renderSubtasks();
}

function addSubtask() {
  const input = $('#subtaskInput');
  const text = input.value.trim();
  if (!text) return false;
  draftTasks.push({ id: newId(), text, done: false });
  input.value = '';
  renderSubtasks();
  return true;
}

$('#subtaskAddBtn').addEventListener('click', () => { addSubtask(); $('#subtaskInput').focus(); });
$('#subtaskInput').addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.isComposing) return;
  e.preventDefault(); // Enter adds a subtask; it does not save the whole form
  addSubtask();
});
$('#subtaskList').addEventListener('change', e => {
  const li = e.target.closest('.subtask');
  if (!li) return;
  const i = Number(li.dataset.i);
  if (e.target.matches('.task-who')) {
    if (e.target.value) draftTasks[i].who = e.target.value; else delete draftTasks[i].who;
    return;
  }
  if (e.target.type !== 'checkbox') return; // the ✎ text field sends "change" too
  draftTasks[i] = tickTask(draftShare, draftTasks[i], e.target.checked);
  renderSubtasks();
});
$('#subtaskList').addEventListener('click', e => {
  const li = e.target.closest('.subtask');
  if (!li) return;
  if (e.target.closest('.subtask-edit')) return startSubtaskEdit(Number(li.dataset.i));
  if (!e.target.closest('.subtask-del')) return;
  finishSubtaskEdit(true);
  draftTasks.splice(Number(li.dataset.i), 1);
  renderSubtasks();
});
$('#subtaskList').addEventListener('keydown', e => {
  if (!e.target.matches('.subtask-edit-input') || e.isComposing) return;
  if (e.key === 'Enter') {
    e.preventDefault(); // Enter saves this subtask, not the whole form
    finishSubtaskEdit(true);
  } else if (e.key === 'Escape') {
    e.preventDefault(); // Esc closes only the subtask field, not the whole form
    e.stopPropagation();
    finishSubtaskEdit(false);
  }
});
// Pressing ✎ or × must not take the focus from an open subtask field first:
// that would redraw the list under the mouse, and the click would be lost.
$('#subtaskList').addEventListener('mousedown', e => {
  if (e.target.closest('.subtask-edit, .subtask-del')) e.preventDefault();
});
$('#subtaskList').addEventListener('focusout', e => {
  if (e.target.matches('.subtask-edit-input')) finishSubtaskEdit(true);
});

/**
 * "☑ 2/5" for the list and the picture cards; empty when the project has no subtasks.
 * In the list (asButton) it is a button that opens or closes the checklist under the row.
 */
function subtaskBadgeHTML(p, asButton = false) {
  const all = p.tasks || [];
  if (!all.length) return '';
  const done = all.filter(s => s.done).length;
  const cls = `badge tasks ${done === all.length ? 'all-done' : ''}`;
  const title = esc(t('subtasksDone', { done, total: all.length }));
  if (!asButton) return `<span class="${cls}" title="${title}">☑ ${done}/${all.length}</span>`;
  const open = openChecklists.has(p.id);
  return `<button type="button" class="${cls} tasks-toggle" data-action="tasks" aria-expanded="${open}" title="${title} · ${esc(t(open ? 'hideSubtasks' : 'showSubtasks'))}">☑ ${done}/${all.length} <span class="chev" aria-hidden="true">▾</span></button>`;
}

/* ---------- picture in the project form ---------- */
// The chosen picture waits here until the form is closed: a File, 'remove', or null (no change).
let pendingPicture = null;
let previewUrl = '';

function showPicturePreview() {
  if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = ''; }
  let src = '';
  if (pendingPicture instanceof Blob) src = previewUrl = URL.createObjectURL(pendingPicture);
  else if (pendingPicture !== 'remove' && editingId) src = Pictures.url(editingId);
  const img = $('#picPreview img');
  img.hidden = !src;
  if (src) img.src = src; else img.removeAttribute('src');
  $('#picPreview .pp-empty').hidden = !!src;
  $('#picRemove').hidden = !src;
  $('#picChoose').textContent = t(src ? 'changePicture' : 'choosePicture');
}

function isPicture(file) {
  return !!file && (/^image\//.test(file.type) || /\.(png|jpe?g|gif|webp|bmp|avif|svg)$/i.test(file.name || ''));
}

/**
 * Write the picture change into the project. Projects sync, so this note tells
 * the other devices to download or remove the picture (see pictures.js).
 */
function notePicture(id, at, has) {
  const p = projects.find(x => x.id === id);
  if (!p || DEMO) return render();
  p.pic = { at, has };
  p.updatedAt = Date.now();
  saveProjects();
}

function savePendingPicture(id) {
  const pic = pendingPicture;
  pendingPicture = null;
  if (pic instanceof Blob) {
    Pictures.set(id, pic).then(at => notePicture(id, at, true)).catch(() => toast(t('pictureFailed')));
  } else if (pic === 'remove') {
    Pictures.remove(id).then(at => notePicture(id, at, false));
  }
}

$('#picChoose').addEventListener('click', () => { pictureTarget = null; $('#picFile').click(); });
$('#picRemove').addEventListener('click', () => { pendingPicture = 'remove'; showPicturePreview(); });

// Choosing a picture: in the open form it waits for Save; from a card on the picture board it is saved at once.
let pictureTarget = null;
function choosePictureFor(id) {
  pictureTarget = id;
  $('#picFile').click();
}
$('#picFile').addEventListener('change', e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  if (!isPicture(file)) return toast(t('pictureFailed'));
  if (pictureTarget) {
    setPictureNow(pictureTarget, file);
    pictureTarget = null;
  } else {
    pendingPicture = file;
    showPicturePreview();
  }
});

function setPictureNow(id, file) {
  Pictures.set(id, file)
    .then(at => { notePicture(id, at, true); toast(t(DEMO ? 'pictureDemo' : 'pictureAdded')); })
    .catch(() => toast(t('pictureFailed')));
}

$('#cancelBtn').addEventListener('click', () => closeForm(false));

$('#deleteBtn').addEventListener('click', () => {
  const p = projects.find(x => x.id === editingId);
  const question = !p?.share ? 'confirmDelete' : p.share.owner ? 'confirmDeleteShared' : 'confirmDeleteJoined';
  if (!p || !confirm(t(question, { name: p.name }))) return;
  projects = projects.filter(x => x.id !== editingId);
  Pictures.remove(editingId);
  if (!DEMO) {
    const deleted = load(KEYS.deleted, {});
    deleted[editingId] = Date.now();
    localStorage.setItem(KEYS.deleted, JSON.stringify(deleted));
  }
  saveProjects();
  closeForm(false);
  toast(t('projectDeleted'));
});

/* ================= View events ================= */

const view = $('#view');

view.addEventListener('click', e => {
  // "+" in a group title: new project in this group (preventDefault: the click must not fold the group)
  const add = e.target.closest('.group-add, [data-add-status]');
  if (add) {
    e.preventDefault();
    const preset = add.dataset.addStatus ? { status: add.dataset.addStatus } : { client: add.dataset.addClient };
    return openProject(null, preset);
  }
  // folding group (a status or a client): remember if it is open (the browser opens or closes it after this click)
  const summary = e.target.closest('summary');
  if (summary) {
    const group = summary.parentElement;
    settings.openGroups = { ...settings.openGroups, [group.dataset.group]: !group.open };
    delete settings.doneOpen; // replaced by openGroups.done
    saveSettings();
    return;
  }
  // "One screen" board: picture size, fold a column
  const size = e.target.closest('[data-size-to]');
  if (size) return setBoard({ size: Number(size.dataset.sizeTo) });
  const fold = e.target.closest('[data-fold]');
  if (fold) return setBoard({ [fold.dataset.fold]: !boardState()[fold.dataset.fold] });
  const holder = e.target.closest('[data-id]');
  if (!holder) return;
  if (e.target.closest('.row-tasks')) return; // ticking a subtask is handled in "change" below; it does not open the project
  const id = holder.dataset.id;
  const actionEl = e.target.closest('[data-action]');
  const action = actionEl?.dataset.action;
  if (action === 'tasks') {
    if (openChecklists.has(id)) openChecklists.delete(id); else openChecklists.add(id);
    return isOneScreen() ? renderBoard() : renderList();
  }
  if (action === 'move') {
    return moveProject(id, actionEl.dataset.to); // board.js
  }
  if (action === 'togglePaid') {
    const p = projects.find(x => x.id === id);
    return update(id, { paid: !p.paid });
  }
  if (action === 'focus') {
    const p = projects.find(x => x.id === id);
    return update(id, { focus: isFocus(p) ? null : todayISO() });
  }
  openProject(id);
});

// Ticking a subtask in the list saves it at once.
view.addEventListener('change', e => {
  const who = e.target.closest('[data-who-index]'); // "who does it" in a shared project
  if (who) {
    const id = who.closest('[data-id]').dataset.id;
    const index = Number(who.dataset.whoIndex);
    const p = projects.find(x => x.id === id);
    if (p?.tasks) update(id, { tasks: p.tasks.map((s, i) => (i === index ? { ...s, who: who.value || undefined } : s)) });
    return;
  }
  const box = e.target.closest('[data-task-index]');
  if (!box) return;
  const id = box.closest('[data-id]').dataset.id;
  const p = projects.find(x => x.id === id);
  if (!p?.tasks) return;
  const index = Number(box.dataset.taskIndex);
  const tasks = p.tasks.map((s, i) => (i === index ? tickTask(p.share, s, box.checked) : s));
  update(id, { tasks }); // saves and draws the list again
  view.querySelector(`[data-id="${CSS.escape(id)}"] [data-task-index="${index}"]`)?.focus(); // keyboard users stay in place
  if (box.checked && tasks.every(s => s.done)) toast(t('allSubtasksDone', { name: p.name }));
});

// Picture board: open a project, add a picture, hide or show the board.
const pictureBoard = $('#pictureBoard');
pictureBoard.addEventListener('click', e => {
  if (e.target.closest('[data-pb="toggle"]')) {
    settings.pictureBoard = settings.pictureBoard === false;
    saveSettings();
    return renderPictureBoard();
  }
  const group = e.target.closest('[data-pbgroup]');
  if (group) {
    settings.pbGroup = group.dataset.pbgroup;
    saveSettings();
    return renderPictureBoard();
  }
  const card = e.target.closest('[data-id]');
  if (!card) return;
  if (e.target.closest('[data-action="picture"]')) return choosePictureFor(card.dataset.id);
  openProject(card.dataset.id);
});
pictureBoard.addEventListener('keydown', e => {
  const card = e.target.closest('.pcard');
  if (card && e.target === card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openProject(card.dataset.id); }
});

/* ================= New project from a file, text or link ================= */
// Drop a brief, an e-mail, a document, a picture or a link anywhere on the window,
// paste it with Ctrl+V, or use "Fill in from a file" in the project form.
// importer.js reads it and fills in the form; the user checks it and presses Save.

const dropOverlay = $('#dropOverlay');
let overlayTimer;

function isOutsideDrag(e) {
  if (!e.dataTransfer) return false;
  const types = [...e.dataTransfer.types];
  return types.includes('Files') || types.includes('text/uri-list') || types.includes('text/plain');
}

/** A picture dragged over a project (in the list or on the picture board) becomes that project's picture. */
function pictureDropTarget(e) {
  if (dialog.open) return null;
  const card = e.target.closest?.('#view [data-id], #pictureBoard [data-id]');
  if (!card) return null;
  const items = [...(e.dataTransfer.items || [])];
  const hasPicture = items.some(i => i.kind === 'file' && i.type.startsWith('image/'))
    || [...e.dataTransfer.files].some(isPicture);
  return hasPicture ? card : null;
}

function clearDropMarks() {
  document.querySelectorAll('.drop-pic').forEach(c => c.classList.remove('drop-pic'));
}

document.addEventListener('dragover', e => {
  if (!isOutsideDrag(e)) return;
  e.preventDefault(); // otherwise the browser opens the file itself
  e.dataTransfer.dropEffect = 'copy';
  const card = pictureDropTarget(e);
  document.querySelectorAll('.drop-pic').forEach(c => c !== card && c.classList.remove('drop-pic'));
  card?.classList.add('drop-pic');
  dropOverlay.hidden = !!card; // over a card: "add a picture", not "create a project"
  // "dragover" repeats while the file is over the window; when it stops, hide the overlay
  clearTimeout(overlayTimer);
  overlayTimer = setTimeout(() => {
    dropOverlay.hidden = true;
    clearDropMarks();
  }, 250);
});

document.addEventListener('drop', e => {
  if (!isOutsideDrag(e)) return;
  e.preventDefault();
  clearTimeout(overlayTimer);
  dropOverlay.hidden = true;
  const card = pictureDropTarget(e);
  clearDropMarks();
  if (card) {
    setPictureNow(card.dataset.id, [...e.dataTransfer.files].find(isPicture));
    return;
  }
  const dt = e.dataTransfer;
  // read everything now: the browser empties dataTransfer after this event
  const input = {
    files: [...dt.files],
    url: (dt.getData('text/uri-list') || '').split(/\r?\n/).find(l => l && !l.startsWith('#')) || '',
    text: dt.getData('text/plain') || '',
  };
  if (input.url && input.text.trim() === input.url.trim()) input.text = '';
  importDraft(input);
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
async function importDraft(input) {
  let draft = null;
  try {
    const clients = [...new Set(projects.map(p => p.client).filter(Boolean))];
    draft = await Importer.analyze(input, { clients, lang: LANG });
  } catch (err) {
    console.warn('Import failed:', err);
  }
  if (!draft) { toast(t('importFailed')); return; }

  if (!dialog.open) openProject();
  // a dropped picture also becomes the project's picture (saved with the project)
  const picture = (input.files || []).find(isPicture);
  if (picture) { pendingPicture = picture; showPicturePreview(); }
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

// "By status / By client": changes the list and the "Current work" board together.
document.querySelectorAll('.tab[data-group]').forEach(tab => tab.addEventListener('click', () => {
  settings.groupBy = settings.pbGroup = tab.dataset.group;
  saveSettings();
  render();
}));
// A click on a number shows only its projects; one more click on it shows everything again.
$('#stats').addEventListener('click', e => {
  const key = e.target.closest('[data-stat]')?.dataset.stat;
  if (!key) return;
  statFilter = statFilter === key ? null : key;
  if (statFilter) ['#search', '#filterStatus', '#filterPay'].forEach(sel => { $(sel).value = ''; }); // so you see all of them
  render();
  $(`#stats [data-stat="${key}"]`)?.focus({ preventScroll: true }); // the button was drawn again
});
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
  menuForm.theme.value = currentTheme();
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
  menuForm.theme.value = currentTheme();
  renderDemoNote();
  render();
  updateNotifyButton();
  if (typeof Sync !== 'undefined') Sync.refresh();
}
/** In the demo nothing is saved: say so at the top, with a link to the user's own tracker. */
function renderDemoNote() {
  const box = $('#demoNote');
  box.hidden = !DEMO;
  if (!DEMO) return;
  const own = new URL(location.href);
  own.searchParams.delete('demo');
  box.innerHTML = `<span>🧪 ${esc(t('demoNote'))}</span><a href="${esc(own.pathname + own.search)}">${esc(t('demoOpenOwn'))}</a>`;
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

$('#exportBtn').addEventListener('click', async () => {
  const pictures = await Pictures.exportAll(projects.map(p => p.id)); // pictures go into the backup too
  const backup = { app: 'freelance-tracker', version: 1, exportedAt: new Date().toISOString(), settings, projects, pictures };
  download(`freelance-backup-${todayISO()}.json`, JSON.stringify(backup, null, 2), 'application/json');
  toast(t('backupDownloaded'));
});

$('#csvBtn').addEventListener('click', () => {
  const cols = ['name', 'client', 'status', 'deadline', 'price', 'received', 'paid', 'notes'];
  const cell = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const value = (p, c) => c === 'status' ? statusLabel(p.status) : c === 'paid' ? t(p.paid ? 'yes' : 'no') : c === 'received' ? receivedOf(p) : p[c];
  const rows = projects.map(p => cols.map(c => cell(value(p, c))).join(','));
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
    const valid = Array.isArray(list) && list.every(p => p && p.id && p.name && isStatus(p.status));
    if (!valid) throw new Error('bad file');
    if (!confirm(t('confirmImport', { current: projects.length, count: list.length }))) return;
    const now = Date.now();
    projects = list.map(p => ({ ...p, updatedAt: now })); // newest version wins in sync
    if (data.settings?.currency) settings.currency = currencyCode(data.settings.currency);
    if (data.pictures) await Pictures.importAll(data.pictures).catch(err => console.warn('Pictures not restored:', err));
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
      <li><button type="button" class="rb-item" data-open="${esc(p.id)}"><b>${esc(p.name)}</b>${p.client ? ` · ${esc(p.client)}` : ''} — <span class="${text.cls}">${esc(text.label)}</span></button></li>`).join('')}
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
    if (handedIn(p) || !p.deadline) continue;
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
        showNotification(t(key, { name: p.name }), p.client ? t('notifClient', { client: p.client }) : '', p.id);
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

/**
 * "Own" pictures for four demo projects, in the same clay style as the covers.
 * The other demo projects show ready-made covers. If a file cannot load (offline), that card shows a cover too.
 */
async function addDemoPictures() {
  const files = { demo0: 'app', demo2: 'landing', demo3: 'instagram', demo4: 'banners' };
  await Promise.all(Object.entries(files).map(async ([id, name]) => {
    try {
      const res = await fetch(`demo/${name}.webp`);
      if (res.ok) Pictures.setDemo(id, await res.blob());
    } catch { /* no network: keep the cover */ }
  }));
  render();
}
if (DEMO) addDemoPictures();

applyTheme();
applyLanguage(); // also renders the app
Pictures.ready.then(render); // show saved pictures as soon as they are loaded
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
