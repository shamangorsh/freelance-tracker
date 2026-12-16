'use strict';

/*
 * "One screen" board: requests on the left, current work with pictures in the middle,
 * finished work on the right. Computers show it in place of the list and the picture board, which are
 * for phones. Clicks on buttons and cards are handled in app.js ("View events"); this file draws the board and handles dragging and keys.
 * It is loaded before app.js and uses its helpers (projects, settings, t, esc, money…) only later, when it runs.
 */

// With a mouse: always the board (in a small window its columns stand one under another, see styles.css).
// Without a mouse: the board on a tablet, the list on a phone.
const notPhone = matchMedia('(hover: hover), (min-width: 761px) and (min-height: 500px)');
const isOneScreen = () => notPhone.matches;
notPhone.addEventListener('change', () => render());

/** What is folded and how big the pictures are, e.g. { lead: true, size: 3 }. No size: S. */
const boardState = () => settings.board || {};
function setBoard(changes) {
  settings.board = { ...settings.board, ...changes };
  saveSettings();
  renderBoard();
}

/** Colour and words for the deadline of a project in work. */
function urgency(p) {
  if (p.status === 'review') return { cls: 'green', text: t('bSent') };
  if (!p.deadline) return { cls: '', text: t('bNoDeadline') };
  const n = daysLeft(p.deadline);
  if (n < 0) return { cls: 'red', text: t('daysOverdue', { n: -n }) };
  if (n === 0) return { cls: 'red', text: t('dueToday') };
  if (n === 1) return { cls: 'amber', text: t('dueTomorrow') };
  return { cls: n <= 3 ? 'amber' : 'green', text: t('inDays', { n }) };
}

/** On small cards (XS, S) only the icon is shown: the words would cover the text. */
const boardMove = (to, icon, label, cls = '') =>
  `<button type="button" class="mini ${cls}" data-action="move" data-to="${to}" title="${esc(t('moveTo', { status: statusLabel(to) }))}">${icon}<span class="words"> ${esc(label)}</span></button>`;

/** The project's own picture, or a ready-made cover. draggable=false: the card is dragged, not the picture. */
function boardPicHTML(p, cls, used) {
  const own = Pictures.url(p.id);
  return `<span class="${cls} ${own ? '' : 'cover'}"><img src="${own || coverFile(p, used)}" alt="" draggable="false" decoding="async"></span>`;
}

function boardCardHTML(p, used) {
  const u = urgency(p);
  const tasks = p.tasks || [];
  const done = tasks.filter(s => s.done).length;
  const next = tasks.find(s => !s.done);
  const open = openChecklists.has(p.id) && tasks.length > 0;
  const pay = p.paid ? ` · <span class="green">${esc(t('paidLower'))}</span>`
    : prepaidOf(p) ? ` · ${esc(t('receivedShort', { sum: money(receivedOf(p)) }))}` : '';
  return `
    <article class="bcard late-${u.cls || 'none'} ${isFocus(p) ? 'focus' : ''}" draggable="true" data-id="${p.id}" tabindex="0">
      ${boardPicHTML(p, 'bpic', used)}
      <div class="bcard-body">
        <div class="bcard-title"><span title="${esc(p.name)}">${esc(p.name)}</span>${focusButtonHTML(p)}</div>
        ${p.client || p.share ? `<div class="bcard-client">${p.client ? `<span>${esc(p.client)}</span>` : ''}${sharedBadgeHTML(p)}</div>` : ''}
        <div class="bcard-line" title="${esc(`${u.text} · ${money(p.price)}`)}"><span class="${u.cls}">${esc(u.text)}</span> · ${priceOf(p) ? money(p.price) : '—'}${pay}</div>
        ${tasks.length ? `<button type="button" class="bcard-tasks ${next ? '' : 'all'}" data-action="tasks" aria-expanded="${open}">${open ? '▼' : '▶'} ${done}/${tasks.length}${next ? ' · ' + esc(next.text) : ''}</button>` : ''}
        ${open ? rowChecklistHTML(p) : ''}
        <div class="bcard-foot"><span>${p.deadline ? formatDate(p.deadline) : ''}</span><span class="acts">${
          p.status === 'progress' ? boardMove('review', '→', statusLabel('review')) : boardMove('progress', '↩', statusLabel('progress'))
        }${boardMove('done', '✓', statusLabel('done'), 'ok')}</span></div>
      </div>
    </article>`;
}

/** A thin row of the side columns. Its button appears in place of the number when you point at the row. */
function boardRowHTML(p, { dot, meta, cls = '', action }, used) {
  const tip = [p.name, p.client, priceOf(p) && money(p.price), p.deadline && formatDate(p.deadline)].filter(Boolean).join(' · ');
  return `
    <div class="brow ${isFocus(p) ? 'focus' : ''}" draggable="true" data-id="${p.id}" tabindex="0" title="${esc(tip)}">
      <i class="bdot ${dot}"></i>${boardPicHTML(p, 'bthumb', used)}<span class="name">${esc(p.name)}</span>${focusButtonHTML(p)}
      <span class="meta ${cls}">${meta}</span>${action}
    </div>`;
}

/** A request: the price, or the deadline when it is near. */
function leadRowHTML(p, used) {
  let meta = priceOf(p) ? money(p.price) : '', cls = '';
  const n = p.deadline ? daysLeft(p.deadline) : null;
  if (n !== null && n < 0) { meta = esc(t('bLate', { n: -n })); cls = 'red'; }
  else if (n !== null && n <= 7) { meta = esc(n ? t('bIn', { n }) : t('bToday')); cls = 'amber'; }
  return boardRowHTML(p, { dot: 'c-lead', meta, cls, action: boardMove('progress', '', t('bStart')) }, used);
}

function doneRowHTML(p, used) {
  if (p.paid) return boardRowHTML(p, { dot: 'c-done', meta: money(p.price), action: boardMove('progress', '↩', t('bReopen')) }, used);
  const action = `<button type="button" class="mini ok" data-action="togglePaid">${esc(t('bMarkPaid'))}</button>`;
  return boardRowHTML(p, { dot: 'c-review', meta: money(dueOf(p)), cls: 'amber', action }, used);
}

const BOARD_ICONS = {
  side: '<svg class="chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>',
  down: '<svg class="chev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
  picture: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/></svg>',
};
const PICTURE_SIZES = ['XS', 'S', 'M', 'L', 'XL'];

let manyCards = false; // S: two wide cards in a row do not fit on the screen, so use more columns

/** Show the picture size: the one the user picked, or S (a wide card with the picture on the left). */
function showPictureSize() {
  const board = document.querySelector('.board');
  if (!board) return;
  const size = boardState().size || 2;
  board.dataset.size = size;
  if (!board.querySelector('.bcard-tasks[aria-expanded="true"]')) { // an open task list must not move the cards
    board.classList.remove('many');
    const work = board.querySelector('[data-scroll="work"]');
    manyCards = work.scrollHeight > work.clientHeight;
  }
  board.classList.toggle('many', manyCards);
  board.querySelectorAll('[data-size-to]').forEach(b => {
    const on = Number(b.dataset.sizeTo) === size;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on);
  });
  packCards(board);
}
addEventListener('resize', showPictureSize);

/**
 * Cards in one row have the same height. While a task list is open, only its own card gets higher and
 * the cards under its neighbours move up, so there is no empty space: every card keeps its column and
 * the height it has with all lists closed, and the columns are filled one by one from the top.
 * (.packed in styles.css: rows of 1px, so a card may start at any height.)
 */
function packCards(board) {
  const work = board.querySelector('[data-scroll="work"]');
  const top = work.scrollTop;
  for (const grid of board.querySelectorAll('.bgrid')) {
    const cards = [...grid.querySelectorAll('.bcard')];
    grid.classList.remove('packed');
    cards.forEach(c => { c.style.minHeight = c.style.gridArea = ''; });
    if (!grid.querySelector('.row-tasks') || !grid.offsetHeight) continue;

    grid.classList.add('measuring');
    const closed = cards.map(c => c.getBoundingClientRect().height);
    grid.classList.remove('measuring');
    cards.forEach((c, i) => { c.style.minHeight = closed[i] + 'px'; });

    const { gridTemplateColumns, columnGap } = getComputedStyle(grid);
    const ends = gridTemplateColumns.split(' ').map(() => 1); // the first free row of every column
    grid.classList.add('packed');
    const spans = cards.map(c => Math.ceil(c.getBoundingClientRect().height + parseFloat(columnGap)));
    cards.forEach((c, i) => {
      const col = i % ends.length;
      c.style.gridArea = `${ends[col]} / ${col + 1} / span ${spans[i]}`;
      ends[col] += spans[i];
    });
  }
  work.scrollTop = top;
}
document.fonts?.addEventListener('loadingdone', showPictureSize); // another font = other heights

function renderBoard() {
  const searching = !!statFilter || $('#search').value.trim() !== '';
  const state = boardState();
  const closed = id => !searching && !!state[id]; // a search looks into folded columns too
  const list = filtered().sort(byDeadline);
  const of = id => list.filter(p => p.status === id);
  const leads = of('lead'), progress = of('progress'), review = of('review'), done = of('done');
  const unpaid = done.filter(p => !p.paid);
  const paid = done.filter(p => p.paid)
    .sort((a, b) => (b.paidAt || 0) - (a.paidAt || 0) || (b.deadline || '').localeCompare(a.deadline || ''));
  const used = {}; // ready-made covers already shown (see coverFile)

  const empty = key => `<div class="bempty">${esc(t(searching ? 'nothingFound' : key))}</div>`;
  const addButton = id => {
    const label = esc(t('addToGroup', { group: statusLabel(id) }));
    return `<button type="button" class="bicon" data-add-status="${id}" title="${label}" aria-label="${label}">+</button>`;
  };
  const sideColumn = ({ id, title, sub, count, key, body, add = '' }) => `
      <section class="bcol side ${closed(id) ? 'collapsed' : ''}" id="bcol-${id}" data-drop="${id}" ${closed(id) ? `data-fold="${id}"` : ''}>
        <div class="bcol-head" data-fold="${id}" title="${esc(t('bFold'))}  ${key}">
          <i class="bdot c-${id}"></i><span>${esc(title)}</span><span class="soft">· ${esc(sub)}</span><span class="count">${count}</span>
          ${add}<button type="button" class="bicon" aria-label="${esc(t('bFold'))}" aria-expanded="${!closed(id)}">${BOARD_ICONS.side}</button>
        </div>
        <div class="bcol-body" data-scroll="${id}">${body}</div>
      </section>`;
  const workPart = (id, items, sub, emptyKey) => `
          <div class="bsub ${closed(id) ? 'closed' : ''}" data-drop="${id}">
            <div class="bsub-head" data-fold="${id}">
              <button type="button" class="bicon" aria-label="${esc(t('bFold'))}" aria-expanded="${!closed(id)}">${BOARD_ICONS.down}</button>
              <i class="bdot c-${id}"></i><b>${esc(statusLabel(id))}</b>${sub ? `<span>· ${esc(sub)}</span>` : ''}<span>${items.length}</span>
            </div>
            <div class="bgrid">${items.map(p => boardCardHTML(p, used)).join('') || empty(emptyKey)}</div>
          </div>`;
  const doneBody =
    (unpaid.length ? `<div class="blabel"><i class="bdot c-review"></i>${esc(t('bToBill'))} · ${money(dueSum(unpaid))}</div>${unpaid.map(p => doneRowHTML(p, used)).join('')}` : '')
    + (paid.length ? `<div class="blabel"><i class="bdot c-done"></i>${esc(t('paid'))} · ${paid.length}</div>${paid.map(p => doneRowHTML(p, used)).join('')}` : '')
    || empty('bNoDone');
  const sizeButtons = PICTURE_SIZES.map((name, i) =>
    `<button type="button" data-size-to="${i + 1}">${name}</button>`).join('');

  // every column scrolls by itself; drawing the board again must not move it
  const box = $('#view');
  const scrolled = new Map([...box.querySelectorAll('[data-scroll]')].map(el => [el.dataset.scroll, el.scrollTop]));
  box.innerHTML = `
    <div class="board">
      ${sideColumn({
        id: 'lead', title: t('bLeads'), sub: t('bLeadsSub'), count: leads.length, key: '[', add: addButton('lead'),
        body: leads.map(p => leadRowHTML(p, used)).join('') || empty('bNoLeads'),
      })}
      <section class="bcol mid" data-drop="progress">
        <div class="bcol-head">
          <i class="bdot c-progress"></i><span>${esc(t('bWork'))}</span><span class="soft">· ${esc(t('bWorkSub'))}</span><span class="count">${progress.length + review.length}</span>
          <div class="bsize" role="group" aria-label="${esc(t('bPicSize'))}" title="${esc(t('bPicSize'))}  1–5">${BOARD_ICONS.picture}${sizeButtons}</div>
          ${addButton('progress')}
        </div>
        <div class="bcol-body" data-scroll="work">
          ${workPart('progress', progress, '', 'bNoProgress')}
          ${workPart('review', review, t('bReviewSub'), 'bNoReview')}
        </div>
      </section>
      ${sideColumn({
        id: 'done', title: statusLabel('done'), count: done.length, key: ']', body: doneBody,
        sub: unpaid.length ? t('bToBillCount', { n: unpaid.length }) : t('bDoneSub'),
      })}
    </div>
    <p class="board-hint">${esc(t('bHint'))} · <kbd>1</kbd>–<kbd>5</kbd> ${esc(t('bPicSize').toLowerCase())} · <kbd>[</kbd> ${esc(t('bLeads').toLowerCase())} · <kbd>]</kbd> ${esc(statusLabel('done').toLowerCase())}</p>`;
  showPictureSize();
  box.querySelectorAll('[data-scroll]').forEach(el => { el.scrollTop = scrolled.get(el.dataset.scroll) || 0; });
}

/** Move a project to another status. On the board a folded place opens, and the card flashes there. */
function moveProject(id, to) {
  const p = projects.find(x => x.id === id);
  if (!p || !isStatus(to) || p.status === to) return;
  if (isOneScreen() && settings.board?.[to]) {
    settings.board = { ...settings.board, [to]: false };
    saveSettings();
  }
  update(id, { status: to });
  toast(t('movedTo', { name: p.name, status: statusLabel(to) }));
  const el = document.querySelector(`.board [data-id="${CSS.escape(id)}"]`);
  if (!el) return;
  el.classList.add('flash');
  el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

/* ---------- drag a card to another column ---------- */
// The drag carries its own data type, so "new project from a file" (app.js) does not react to it.

let draggedId = null;
const clearDragMarks = (except = null) =>
  document.querySelectorAll('.board .over').forEach(el => el !== except && el.classList.remove('over'));

document.addEventListener('dragstart', e => {
  const el = e.target.closest?.('.board [data-id]');
  if (!el) return;
  draggedId = el.dataset.id;
  e.dataTransfer.setData('application/x-ft-project', draggedId);
  e.dataTransfer.effectAllowed = 'move';
  el.classList.add('dragging');
});
document.addEventListener('dragend', () => {
  draggedId = null;
  clearDragMarks();
  document.querySelectorAll('.board .dragging').forEach(el => el.classList.remove('dragging'));
});
document.addEventListener('dragover', e => {
  if (!draggedId) return;
  const zone = e.target.closest?.('.board [data-drop]');
  clearDragMarks(zone);
  if (!zone) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  zone.classList.add('over');
});
document.addEventListener('drop', e => {
  const zone = draggedId && e.target.closest?.('.board [data-drop]');
  if (!zone) return;
  e.preventDefault();
  const id = draggedId;
  draggedId = null;
  clearDragMarks();
  moveProject(id, zone.dataset.drop);
});

/* ---------- keys: Enter opens a card, 1–5 picture size, [ and ] fold the side columns ---------- */

document.addEventListener('keydown', e => {
  if (!isOneScreen() || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
  if (e.target.matches?.('.bcard, .brow') && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    return openProject(e.target.dataset.id);
  }
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
  if (/^[1-5]$/.test(e.key)) setBoard({ size: Number(e.key) });
  // e.code is the place of the key, so it works with the Russian layout too ("х" and "ъ")
  else if (e.code === 'BracketLeft') setBoard({ lead: !boardState().lead });
  else if (e.code === 'BracketRight') setBoard({ done: !boardState().done });
});
