'use strict';

/*
 * Translations. To add a language: copy the "en" block, translate the texts,
 * and add the language to LANGUAGES.
 * {name} parts are replaced with values. Plural texts use the forms of
 * Intl.PluralRules: one / few / many / other.
 */
const LANGUAGES = { en: 'English', ru: 'Русский' };

const I18N = {
  en: {
    appTitle: 'Freelance Tracker',

    // statuses
    'status.lead': 'New request',
    'status.progress': 'In progress',
    'status.review': 'Review',
    'status.done': 'Done',
    'statusHint.lead': 'A client asked about work, but you have not agreed on it yet.',
    'statusHint.progress': 'You agreed on the work and you are doing it now.',
    'statusHint.review': 'You sent the work to the client and wait for feedback.',
    'statusHint.done': 'The work is finished and accepted.',

    // top bar and toolbar
    settingsTitle: 'Settings and backup',
    search: 'Search client or project…',
    allStatuses: 'All statuses',
    anyPayment: 'Any payment',
    paid: 'Paid',
    paidFully: 'Fully paid',
    prepaid: 'Prepaid / received',
    leftToReceive: 'Left to receive: {sum}',
    allReceived: 'All money received',
    paymentsCount: { one: '{n} payment', other: '{n} payments' },
    receivedShort: 'received {sum}',
    receivedOf: 'received {got} of {total}',
    unpaid: 'Unpaid',
    addProject: 'Add project',

    // stats
    activeProjects: 'Active projects',
    overdue: 'Overdue',
    waitingPayment: 'Waiting for payment',
    finishedWork: 'for finished work:',
    earnedMonth: 'Earned this month',

    // deadlines
    daysOverdue: { one: '{n} day overdue', other: '{n} days overdue' },
    dueToday: 'Due today',
    dueTomorrow: 'Due tomorrow',
    inDays: { one: 'In {n} day', other: 'In {n} days' },

    // board and list
    unpaidLower: 'unpaid',
    paidLower: 'paid',
    addToGroup: 'Add a project to "{group}"',
    groupEmpty: 'Nothing here yet. Press + to add a project.',
    subtasks: 'Subtasks',
    subtaskPh: 'New subtask… (Enter to add)',
    addSubtask: 'Add',
    removeSubtask: 'Remove subtask',
    editSubtask: 'Edit subtask',
    subtasksDone: '{done} of {total} done',
    showSubtasks: 'click to show the list',
    hideSubtasks: 'click to hide the list',
    allSubtasksDone: 'All subtasks of "{name}" are done 🎉',
    finishBtn: 'Done',
    moveTo: 'Move to: {status}',
    movedTo: '"{name}" → {status}',

    // new project from a file
    dropTitle: 'Drop to create a project',
    dropText: 'A brief, an e-mail, a document, a picture or a link. The app reads it and fills in the project for you. Drop it on a column to choose the status.',
    fromFile: 'From a file',
    fromFileTitle: 'Fill in the project from a file: a brief, an e-mail, a document, a picture…',
    importFound: 'Found in {source}: {fields}. Please check and press Save.',
    importNameOnly: 'The name comes from {source}. Please add the other details.',
    importNothing: 'Could not find details in {source}. The file is listed in the notes.',
    importFailed: 'Could not read this file.',
    importText: 'the text',
    importQuote: '“{name}”',
    importName: 'name',
    importClient: 'client',
    importDeadline: 'deadline',
    importPrice: 'price',

    // "Current work" picture board
    pbTitle: 'Current work',
    pbHint: 'Drop a picture on a project to see your work at a glance.',
    pbHide: 'Hide',
    pbShow: 'Show',
    pbEmpty: 'Nothing here',
    pbGroupBy: 'Group by',
    pbByStatus: 'By status',
    pbByClient: 'By client',
    picture: 'Picture',
    noPicture: 'No picture',
    addPicture: 'Add picture',
    changePicture: 'Change picture',
    choosePicture: 'Choose a picture…',
    removePicture: 'Remove',
    pictureAdded: 'Picture added',
    pictureDemo: 'Demo: this picture will be gone after a reload.',
    pictureFailed: 'Could not use this picture.',
    demoNote: 'This is a demo: nothing here is saved. After a reload everything goes back to the start.',
    demoOpenOwn: 'Open my tracker →',
    nothingFound: 'Nothing matches your search.',
    noProjects: 'No projects yet. Tap + to add your first one.',
    changePayment: 'Change payment status',

    // project dialog
    newProject: 'New project',
    editProject: 'Edit project',
    projectName: 'Project name *',
    projectNamePh: 'e.g. Logo redesign',
    client: 'Client',
    noClient: 'No client',
    clientPh: 'e.g. Anna Smith',
    status: 'Status',
    deadline: 'Deadline',
    price: 'Price',
    notes: 'Notes',
    notesPh: 'Links, contacts, details…',
    delete: 'Delete',
    cancel: 'Cancel',
    save: 'Save',

    // messages
    saved: 'Saved',
    projectAdded: 'Project added',
    confirmDelete: 'Delete "{name}"? This cannot be undone.',
    projectDeleted: 'Project deleted',

    // settings
    language: 'Language',
    currency: 'Currency',
    theme: 'Design style',
    'theme.cute': 'Cute (soft, friendly)',
    'theme.light': 'Light (white and indigo)',
    'theme.dark': 'Black (dark and indigo)',
    localHint: 'Without sync, your data is saved only on this device. A backup file can move it to another device.',
    exportBackup: '⬇ Export backup',
    importBackup: '⬆ Import backup',
    exportCsv: '📄 Export CSV',
    done: 'Done',
    backupDownloaded: 'Backup downloaded',
    confirmImport: 'Replace your {current} project(s) with {count} from the backup?',
    backupImported: 'Backup imported',
    badBackup: 'This file is not a valid Freelance Tracker backup.',
    yes: 'yes',
    no: 'no',
    csvHeader: 'Project,Client,Status,Deadline,Price,Received,Paid,Notes',

    // reminders
    remindersOn: 'Deadline reminders are on. Click to turn off.',
    remindersOff: 'Deadline reminders are off. Click to turn on.',
    remindersTurnedOn: '🔔 Reminders are on',
    remindersTurnedOff: 'Reminders are off',
    remindersInApp: '🔔 Reminders are on. The browser blocks notifications, so reminders will appear here in the app.',
    needAttention: { one: '{n} project needs attention', other: '{n} projects need attention' },
    close: 'Close',
    notifOverdue: '"{name}" is overdue!',
    notifToday: '"{name}" is due today',
    notifTomorrow: '"{name}" is due tomorrow',
    notifClient: 'Client: {client}',

    // sync
    syncTitle: '☁️ Sync between devices',
    syncIntro: 'Sign in with the same account on your phone and computer.',
    email: 'Email',
    password: 'Password (6+ characters)',
    signIn: 'Sign in',
    createAccount: 'Create account',
    signedInAs: 'Signed in as',
    syncNow: '🔄 Sync now',
    signOut: 'Sign out',
    syncOffHint: 'Sync is off. Click to sign in.',
    syncing: 'Syncing…',
    syncOffline: 'Offline. Changes will sync later.',
    syncOfflineLong: '📴 Offline. Changes will sync when you are online.',
    syncProblem: 'Sync problem: {msg}',
    synced: 'Synced',
    lastSync: 'Last sync: {time}',
    needEmailPassword: 'Enter your email and a password of 6+ characters.',
    noInternet: 'No internet connection.',
    creatingAccount: 'Creating account…',
    signingIn: 'Signing in…',
    accountCreated: 'Account created! Open the email we sent you, confirm it, then come back and click "Sign in".',
    signedInToast: 'Signed in. Syncing…',
    confirmSignOut: 'Sign out? Your projects stay on this device, but they will not sync until you sign in again.',
    signedOut: 'Signed out',
  },

  ru: {
    appTitle: 'Фриланс-трекер',

    'status.lead': 'Заявка',
    'status.progress': 'В работе',
    'status.review': 'На проверке',
    'status.done': 'Готово',
    'statusHint.lead': 'Клиент спросил о работе, но вы ещё не договорились.',
    'statusHint.progress': 'Вы договорились и сейчас выполняете работу.',
    'statusHint.review': 'Вы отправили работу клиенту и ждёте ответа.',
    'statusHint.done': 'Работа закончена и принята.',

    settingsTitle: 'Настройки и резервная копия',
    search: 'Поиск клиента или проекта…',
    allStatuses: 'Все статусы',
    anyPayment: 'Любая оплата',
    paid: 'Оплачено',
    paidFully: 'Оплачено полностью',
    prepaid: 'Аванс / получено',
    leftToReceive: 'Осталось получить: {sum}',
    allReceived: 'Все деньги получены',
    paymentsCount: { one: '{n} платёж', few: '{n} платежа', many: '{n} платежей', other: '{n} платежа' },
    receivedShort: 'получено {sum}',
    receivedOf: 'выдано {got} из {total}',
    unpaid: 'Не оплачено',
    addProject: 'Добавить проект',

    activeProjects: 'Активные проекты',
    overdue: 'Просрочено',
    waitingPayment: 'Ждут оплаты',
    finishedWork: 'за готовые:',
    earnedMonth: 'Заработано за месяц',

    daysOverdue: { one: 'Просрочено на {n} день', few: 'Просрочено на {n} дня', many: 'Просрочено на {n} дней', other: 'Просрочено на {n} дня' },
    dueToday: 'Срок сегодня',
    dueTomorrow: 'Срок завтра',
    inDays: { one: 'Через {n} день', few: 'Через {n} дня', many: 'Через {n} дней', other: 'Через {n} дня' },

    unpaidLower: 'не оплачено',
    paidLower: 'оплачено',
    addToGroup: 'Добавить проект в «{group}»',
    groupEmpty: 'Пока пусто. Нажмите +, чтобы добавить проект.',
    subtasks: 'Подзадачи',
    subtaskPh: 'Новая подзадача… (Enter — добавить)',
    addSubtask: 'Добавить',
    removeSubtask: 'Удалить подзадачу',
    editSubtask: 'Изменить подзадачу',
    subtasksDone: 'Сделано {done} из {total}',
    showSubtasks: 'нажмите, чтобы открыть список',
    hideSubtasks: 'нажмите, чтобы скрыть список',
    allSubtasksDone: 'Все подзадачи «{name}» сделаны 🎉',
    finishBtn: 'Готово',
    moveTo: 'Перенести: {status}',
    movedTo: '«{name}» → {status}',

    // новый проект из файла
    dropTitle: 'Отпустите, чтобы создать проект',
    dropText: 'ТЗ, письмо, документ, картинка или ссылка. Приложение прочитает его и заполнит проект за вас. Отпустите на колонке, чтобы выбрать статус.',
    fromFile: 'Из файла',
    fromFileTitle: 'Заполнить проект из файла: ТЗ, письма, документа, картинки…',
    importFound: 'Найдено в {source}: {fields}. Проверьте и нажмите «Сохранить».',
    importNameOnly: 'Название взято из {source}. Добавьте остальные данные.',
    importNothing: 'В {source} не нашлось данных. Файл указан в заметках.',
    importFailed: 'Не удалось прочитать этот файл.',
    importText: 'тексте',
    importQuote: '«{name}»',
    importName: 'название',
    importClient: 'клиент',
    importDeadline: 'срок',
    importPrice: 'цена',

    // доска «Текущая работа» с картинками
    pbTitle: 'Текущая работа',
    pbHint: 'Перетащите картинку на проект, чтобы видеть работу с первого взгляда.',
    pbHide: 'Скрыть',
    pbShow: 'Показать',
    pbEmpty: 'Пусто',
    pbGroupBy: 'Группировать',
    pbByStatus: 'По статусу',
    pbByClient: 'По клиентам',
    picture: 'Картинка',
    noPicture: 'Нет картинки',
    addPicture: 'Добавить картинку',
    changePicture: 'Сменить картинку',
    choosePicture: 'Выбрать картинку…',
    removePicture: 'Убрать',
    pictureAdded: 'Картинка добавлена',
    pictureDemo: 'Демо: картинка пропадёт после перезагрузки.',
    pictureFailed: 'Не удалось использовать эту картинку.',
    demoNote: 'Это демо: здесь ничего не сохраняется. После перезагрузки всё вернётся как было.',
    demoOpenOwn: 'Открыть мой трекер →',
    nothingFound: 'Ничего не найдено.',
    noProjects: 'Проектов пока нет. Нажмите +, чтобы добавить первый.',
    changePayment: 'Изменить статус оплаты',

    newProject: 'Новый проект',
    editProject: 'Изменить проект',
    projectName: 'Название проекта *',
    projectNamePh: 'напр. Новый логотип',
    client: 'Клиент',
    noClient: 'Без клиента',
    clientPh: 'напр. Анна Смирнова',
    status: 'Статус',
    deadline: 'Срок',
    price: 'Цена',
    notes: 'Заметки',
    notesPh: 'Ссылки, контакты, детали…',
    delete: 'Удалить',
    cancel: 'Отмена',
    save: 'Сохранить',

    saved: 'Сохранено',
    projectAdded: 'Проект добавлен',
    confirmDelete: 'Удалить «{name}»? Это нельзя отменить.',
    projectDeleted: 'Проект удалён',

    language: 'Язык',
    currency: 'Валюта',
    theme: 'Стиль оформления',
    'theme.cute': 'Милый (мягкий, дружелюбный)',
    'theme.light': 'Светлый (белый и индиго)',
    'theme.dark': 'Чёрный (тёмный и индиго)',
    localHint: 'Без синхронизации данные хранятся только на этом устройстве. Перенести их можно через файл резервной копии.',
    exportBackup: '⬇ Сохранить копию',
    importBackup: '⬆ Загрузить копию',
    exportCsv: '📄 Экспорт CSV',
    done: 'Готово',
    backupDownloaded: 'Копия сохранена',
    confirmImport: 'Заменить ваши проекты ({current}) на проекты из копии ({count})?',
    backupImported: 'Копия загружена',
    badBackup: 'Этот файл не является резервной копией Фриланс-трекера.',
    yes: 'да',
    no: 'нет',
    csvHeader: 'Проект,Клиент,Статус,Срок,Цена,Получено,Оплачено,Заметки',

    remindersOn: 'Напоминания о сроках включены. Нажмите, чтобы выключить.',
    remindersOff: 'Напоминания о сроках выключены. Нажмите, чтобы включить.',
    remindersTurnedOn: '🔔 Напоминания включены',
    remindersTurnedOff: 'Напоминания выключены',
    remindersInApp: '🔔 Напоминания включены. Браузер блокирует уведомления, поэтому напоминания появятся здесь, в приложении.',
    needAttention: { one: '{n} проект требует внимания', few: '{n} проекта требуют внимания', many: '{n} проектов требуют внимания', other: '{n} проекта требуют внимания' },
    close: 'Закрыть',
    notifOverdue: '«{name}» — срок прошёл!',
    notifToday: '«{name}» — срок сегодня',
    notifTomorrow: '«{name}» — срок завтра',
    notifClient: 'Клиент: {client}',

    syncTitle: '☁️ Синхронизация между устройствами',
    syncIntro: 'Войдите в один и тот же аккаунт на телефоне и компьютере.',
    email: 'Эл. почта',
    password: 'Пароль (от 6 символов)',
    signIn: 'Войти',
    createAccount: 'Создать аккаунт',
    signedInAs: 'Вы вошли как',
    syncNow: '🔄 Синхронизировать',
    signOut: 'Выйти',
    syncOffHint: 'Синхронизация выключена. Нажмите, чтобы войти.',
    syncing: 'Синхронизация…',
    syncOffline: 'Нет сети. Изменения синхронизируются позже.',
    syncOfflineLong: '📴 Нет сети. Изменения синхронизируются, когда появится интернет.',
    syncProblem: 'Ошибка синхронизации: {msg}',
    synced: 'Синхронизировано',
    lastSync: 'Последняя синхронизация: {time}',
    needEmailPassword: 'Введите почту и пароль (от 6 символов).',
    noInternet: 'Нет подключения к интернету.',
    creatingAccount: 'Создаём аккаунт…',
    signingIn: 'Входим…',
    accountCreated: 'Аккаунт создан! Откройте письмо, подтвердите почту, затем вернитесь и нажмите «Войти».',
    signedInToast: 'Вы вошли. Синхронизация…',
    confirmSignOut: 'Выйти? Проекты останутся на этом устройстве, но не будут синхронизироваться, пока вы снова не войдёте.',
    signedOut: 'Вы вышли',
  },
};

let LANG = 'en';

/** Translate a key. vars fills {placeholders}; vars.n also picks the plural form. */
function t(key, vars = {}) {
  let text = I18N[LANG]?.[key] ?? I18N.en[key] ?? key;
  if (typeof text === 'object') {
    const form = new Intl.PluralRules(LANG).select(vars.n ?? 0);
    text = text[form] ?? text.other;
  }
  return text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
}

function setLanguage(lang) {
  LANG = I18N[lang] ? lang : 'en';
  document.documentElement.lang = LANG;
  document.title = t('appTitle');
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
  document.querySelectorAll('[data-i18n-title]').forEach(el => {
    el.title = t(el.dataset.i18nTitle);
    el.setAttribute('aria-label', el.title);
  });
}

/** First visit: use the browser language if we have it. */
function defaultLanguage() {
  const preferred = (navigator.languages || [navigator.language || 'en']).map(l => l.slice(0, 2).toLowerCase());
  return preferred.find(l => I18N[l]) || 'en';
}
