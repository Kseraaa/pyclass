'use strict';

/* PyClass learning platform: lessons, graded exercises, timed exams, and a teacher dashboard.
   Single page app with hash routes; data comes from js/api.js. */

const view = document.getElementById('view');
const cfg = window.APP_CONFIG || {};
const LESSONS_DONE_KEY = 'pyclass-lessons-done';

/* ---------------------------------------------------------------- utils */

const fmtTime = (ms) => (ms ? new Date(ms).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : '');
const fmtScore = (n) => (n == null ? '–' : String(Math.round(n * 100) / 100));

function fmtClock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}

// ms → value for <input type="datetime-local"> in local time
function toLocalInput(ms) {
  if (!ms) return '';
  const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
}

function store(key, value) {
  try {
    if (value === undefined) return JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
  return null;
}

const user = () => API.session()?.user || null;
const isTeacher = () => user()?.role === 'teacher';
// Class / Classroom features appear only when the backend says it supports them.
const hasClasses = () => !!user()?.features?.classes;
const CLASS_KEY = 'pyclass-teacher-class';
const chosenClass = (v) => (v === undefined ? store(CLASS_KEY) || '' : store(CLASS_KEY, v));

function initials(name) {
  const t = String(name || '?').trim();
  const letter = (w) => (w.match(/\p{L}/u) || [''])[0];
  const parts = t.split(/\s+/).map(letter).filter(Boolean);
  return (parts.length > 1 ? parts[0] + parts[1] : t.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2) || '?').toUpperCase();
}

/* Modal dialog. body: nodes; actions: [{label, cls, onclick(close)}]. Esc / backdrop closes unless locked. */
function dialog(title, body, actions = [], { locked = false } = {}) {
  const host = document.getElementById('dialog');
  const close = () => { host.hidden = true; host.replaceChildren(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape' && !locked) close(); };
  const box = el('div', { class: 'overlay-box', role: 'dialog', 'aria-modal': 'true' },
    el('h2', {}, title), ...[].concat(body),
    el('div', { class: 'dialog-actions' }, actions.map((a) => el('button', { class: a.cls || '', onclick: () => a.onclick(close) }, a.label))));
  host.replaceChildren(box);
  host.hidden = false;
  host.onclick = (e) => { if (e.target === host && !locked) close(); };
  document.addEventListener('keydown', onKey);
  const first = box.querySelector('input, select, button.primary, button');
  if (first) setTimeout(() => first.focus(), 0);
  return close;
}

/* Teacher pages: show the last data at once, then refresh from the server in the background
   (Apps Script takes a second or two per call). Re-renders only if something changed and the
   teacher isn't typing in a field. */
const pageCache = new Map();
async function cachedCall(action, params, render) {
  const key = action + JSON.stringify(params || {});
  const old = pageCache.get(key);
  if (old) render(JSON.parse(old));
  document.body.classList.add('syncing');
  try {
    const fresh = await API.call(action, params);
    const text = JSON.stringify(fresh);
    pageCache.set(key, text);
    const a = document.activeElement;
    const typing = a && view.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
    if (!old || (text !== old && !typing)) render(fresh);
  } finally {
    document.body.classList.remove('syncing');
  }
}

let pyStarted = false;
function ensurePy() {
  if (pyStarted) return;
  pyStarted = true;
  const pill = document.getElementById('pyStatus');
  Py.onStatus((text, kind) => {
    pill.hidden = false;
    pill.textContent = '' + text;
    pill.className = 'py-status ' + kind;
  });
  Py.start();
}

function overlay(text) {
  const o = document.getElementById('overlay');
  o.hidden = !text;
  document.getElementById('overlayText').textContent = text || '';
}

function stateBadge(task) {
  const map = {
    open: ['open', task.close_at ? `เปิดอยู่ · ปิด ${fmtTime(task.close_at)}` : 'เปิดอยู่'],
    scheduled: ['scheduled', `เปิด ${fmtTime(task.open_at)}`],
    locked: ['locked', 'ล็อกอยู่'],
    closed: ['closed', 'ปิดแล้ว'],
  };
  const [cls, text] = map[task.state] || map.locked;
  return el('span', { class: `badge ${cls}` }, text);
}

/* ------------------------------------------------------------- routing */

let viewSeq = 0;
let leaveFns = [];
const onLeave = (fn) => leaveFns.push(fn);

// Replace the page only if the user hasn't navigated elsewhere meanwhile
function show(seq, ...nodes) {
  if (seq !== viewSeq) return false;
  view.replaceChildren(...nodes.flat().filter((n) => n != null && n !== false));
  return true;
}

function errorBox(err) {
  if (err.code === 'auth') return loginPrompt('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
  return el('div', { class: 'card error-card' }, el('h2', {}, 'เกิดข้อผิดพลาด'), el('p', {}, err.message || String(err)),
    el('button', { onclick: () => route() }, 'ลองใหม่'));
}

function loginPrompt(msg) {
  return el('div', { class: 'card center-card' },
    el('h2', {}, 'กรุณาเข้าสู่ระบบ'),
    el('p', {}, msg || 'เข้าสู่ระบบด้วยบัญชี Google เพื่อทำแบบฝึกหัดและสอบ'),
    el('a', { class: 'btn primary', href: loginUrl() }, 'เข้าสู่ระบบด้วย Google'));
}

const loginUrl = () => 'login.html?next=' + encodeURIComponent(location.hash || '#/');

const routes = [
  [/^#?\/?$/, home],
  [/^#\/learn(?:\/([^/]+))?$/, lessonPage],
  [/^#\/exercises$/, (seq) => taskList(seq, 'exercise')],
  [/^#\/exams$/, (seq) => taskList(seq, 'exam')],
  [/^#\/task\/([^/]+)$/, taskPage],
  [/^#\/teacher$/, (seq) => teacherHome(seq, 'exercise')],
  [/^#\/teacher\/quizzes$/, (seq) => teacherHome(seq, 'exam')],
  [/^#\/profile$/, profilePage],
  [/^#\/teacher\/task\/([^/]+)$/, teacherTask],
  [/^#\/teacher\/grades$/, gradebookPage],
  [/^#\/teacher\/students$/, studentsPage],
  [/^#\/teacher\/game\/([^/]+)$/, gameHistoryPage],
  [/^#\/shortcuts$/, shortcutsPage],
  [/^#\/games(?:\/.*)?$/, (seq) => StoryGame.page(seq)],
];

let lastList = 'exercises';
function setNav(name) {
  document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === name));
}

async function route() {
  leaveFns.forEach((f) => f());
  leaveFns = [];
  const seq = ++viewSeq;
  const hash = location.hash || '#/';
  const section = (hash.match(/^#\/(\w+)/) || [])[1] || '';
  if (section === 'exercises' || section === 'exams') lastList = section;
  // a task page belongs to the list it came from until it knows its own type (see taskPage)
  setNav(section === 'task' ? lastList : section);
  window.scrollTo(0, 0);
  for (const [re, fn] of routes) {
    const m = hash.match(re);
    if (!m) continue;
    view.replaceChildren(el('div', { class: 'loading', 'aria-label': 'กำลังโหลด' },
      el('div', { class: 'skeleton skeleton-line', style: 'width:40%;height:28px' }),
      el('div', { class: 'skeleton skeleton-line', style: 'width:65%' }),
      el('div', { class: 'skeleton skeleton-block' }),
      el('div', { class: 'skeleton skeleton-block' })));
    try {
      await fn(seq, ...m.slice(1).map((x) => (x ? decodeURIComponent(x) : x)));
    } catch (err) {
      console.error(err);
      show(seq, errorBox(err));
    }
    return;
  }
  show(seq, el('div', { class: 'card center-card' }, el('h2', {}, 'ไม่พบหน้านี้'), el('a', { href: '#/' }, 'กลับหน้าแรก')));
}

/* ----------------------------------------------------------- shortcuts */

// Opens in a new tab so an exam or unsaved code is never left behind.
function shortcutLink() {
  return el('a', { class: 'shortcut-link', href: '#/shortcuts', target: '_blank', rel: 'noopener', title: 'คีย์ลัดทั้งหมด' }, 'Shortcuts');
}

function shortcutsPage(seq) {
  const mac = EditorKit.isMac;
  const kbd = (combo) => {
    const span = el('span', { class: 'kbd-combo' });
    combo.split(/(\s*\/\s*|\+)/).forEach((part) => {
      if (part === '+') span.append(el('span', { class: 'kbd-plus' }, '+'));
      else if (/\//.test(part)) span.append(el('span', { class: 'kbd-or' }, ' / '));
      else if (part.trim()) span.append(el('kbd', { class: 'kbd' }, part.trim()));
    });
    return span;
  };
  show(seq,
    el('div', { class: 'page-head' },
      el('h1', { class: 'page-title' }, 'Keyboard Shortcuts'),
      el('p', { class: 'muted' }, `คีย์ลัดในช่องเขียนโค้ด ใช้ได้ทั้งในแบบฝึกหัด ข้อสอบ บทเรียน และโน้ตบุ๊ก — เหมือน VS Code${mac ? ' (บน Mac ใช้ ⌘ Cmd แทน Ctrl)' : ''}`)),
    ...EditorKit.SHORTCUTS.map((g) => el('section', { class: 'card shortcut-group' },
      el('h2', { class: 'card-title' }, g.group),
      el('table', { class: 'table shortcut-table' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Windows'), el('th', {}, 'Mac'), el('th', {}, 'ทำอะไร'))),
        el('tbody', {}, g.items.map(([k, desc]) => el('tr', {},
          el('td', {}, kbd(k.win)), el('td', {}, kbd(k.mac)), el('td', {}, desc))))))),
    el('div', { class: 'card shortcut-tip' },
      el('h2', { class: 'card-title' }, 'เส้นบอก indent'),
      el('p', {}, 'ทุกระดับย่อหน้ามีเส้นแนวตั้งบาง ๆ เมื่อคลิกที่บรรทัด if / for / while / def (บรรทัดที่ลงท้ายด้วย :) หรือคลิกในบล็อกนั้น เส้นของบล็อกจะเข้มขึ้น ช่วยให้เห็นว่าโค้ดบรรทัดไหนอยู่ในบล็อกเดียวกัน')));
}

/* -------------------------------------------------------------- header */

function renderHeader() {
  document.getElementById('siteName').textContent = cfg.SITE_NAME || 'PyClass';
  document.getElementById('demoBanner').hidden = !API.DEMO;
  document.getElementById('navTeacher').hidden = !isTeacher();
  const area = document.getElementById('userArea');
  const u = user();
  if (!u) {
    area.replaceChildren(petButton(), themeButton(), el('a', { class: 'btn primary small', href: loginUrl() }, 'Sign in'));
    return;
  }
  const sub = u.role === 'teacher' ? 'ครู' : [u.classes && u.classes.join(', '), u.number ? `เลขที่ ${u.number}` : ''].filter(Boolean).join(' · ');
  area.replaceChildren(
    petButton(),
    themeButton(),
    el('a', { class: 'user-name', href: '#/profile', title: 'โปรไฟล์และประวัติการส่งงาน' },
      el('span', { class: 'avatar', 'aria-hidden': 'true' }, initials(u.name)),
      el('span', { class: 'user-meta' }, u.name, sub ? el('small', {}, sub) : null)),
    el('button', {
      class: 'small ghost',
      onclick: () => {
        if (Exam.active && !confirm('กำลังสอบอยู่ ถ้าออกจากระบบ ข้อสอบจะไม่ถูกส่ง ยืนยัน?')) return;
        Exam.end();
        API.clearSession();
        renderHeader();
        location.hash = '#/';
        route();
      },
    }, 'Sign out'),
  );
}

function petButton() {
  return el('button', { class: 'ghost icon-btn small', title: 'สัตว์เลี้ยงบนจอ', 'aria-label': 'เลือกสัตว์เลี้ยงบนจอ', onclick: petDialog }, '🐾');
}

// Pets follow the account: saved there (a moment after the last click) and loaded on sign-in.
let petSaveTimer = null;
function savePets(ids) {
  if (!user()) return;
  clearTimeout(petSaveTimer);
  petSaveTimer = setTimeout(() => {
    API.call('setPref', { key: 'pets', value: ids.join(',') }).catch(() => toast('บันทึกสัตว์เลี้ยงในบัญชีไม่สำเร็จ (ยังเก็บไว้ในเครื่องนี้)'));
  }, 800);
}
function applyAccountPets(prefs) {
  if (!prefs || prefs.pets === undefined || !window.Pets) return;
  const ids = prefs.pets ? prefs.pets.split(',').filter(Boolean) : [];
  if (ids.join(',') !== Pets.chosen().join(',')) Pets.set(ids);
}

function petDialog() {
  let picked = Pets.chosen();
  const grid = el('div', { class: 'pet-grid' });
  const note = el('p', { class: 'muted small' });
  const draw = () => {
    note.textContent = `เลือกได้สูงสุด ${Pets.MAX} ตัว · เลือกแล้ว ${picked.length} ตัว · คลิกที่สัตว์บนจอเพื่อให้มันกระโดด`;
    grid.replaceChildren(...Pets.CATALOG.map((c) => el('button', {
      class: 'pet-choice' + (picked.includes(c.id) ? ' on' : ''),
      'aria-pressed': picked.includes(c.id) ? 'true' : 'false',
      onclick: () => {
        if (picked.includes(c.id)) picked = picked.filter((x) => x !== c.id);
        else if (picked.length < Pets.MAX) picked = [...picked, c.id];
        else { toast(`เลือกได้สูงสุด ${Pets.MAX} ตัว`); return; }
        Pets.set(picked);
        savePets(picked);
        draw();
      },
    }, el('span', { class: 'e', html: c.svg }), c.name)));
  };
  draw();
  dialog('สัตว์เลี้ยงบนจอ', [
    el('p', { class: 'muted small' }, 'สัตว์จะเดินเล่นด้านล่างจอ ส่งเสียงเชียร์เมื่อทำโจทย์ผ่าน และจะหลบไปตอนสอบ'),
    grid, note,
  ], [
    { label: 'ไม่เอาเลย', cls: 'ghost', onclick: (close) => { picked = []; Pets.set([]); savePets([]); close(); } },
    { label: 'เสร็จ', cls: 'primary', onclick: (close) => close() },
  ]);
}

// Small line icons (paths from Lucide, ISC licence) — used instead of emoji.
const ICONS = {
  book: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
  pencil: '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/>',
  timer: '<line x1="10" x2="14" y1="2" y2="2"/><line x1="12" x2="15" y1="14" y2="11"/><circle cx="12" cy="14" r="8"/>',
  code: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  panel: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
};
function icon(name) {
  const s = document.createElement('span');
  s.className = 'icon';
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = '<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + ICONS[name] + '</svg>';
  return s;
}

function themeButton() {
  const label = () => icon(Theme.get() === 'dark' ? 'sun' : 'moon');
  const b = el('button', { class: 'ghost icon-btn small', title: 'สลับโหมดสว่าง/มืด', 'aria-label': 'สลับโหมดสว่าง/มืด' }, label());
  b.onclick = () => { Theme.toggle(); b.replaceChildren(label()); };
  return b;
}

// Refresh the saved user (class, number, features) from the server, then ask for a number if needed.
async function refreshMe() {
  const s = API.session();
  if (!s || !s.token) return;
  try {
    const me = await API.call('me');
    if (me && me.email) {
      s.user = Object.assign({}, s.user, me);
      API.setSession(s);
      renderHeader();
      // first time on this account: keep the pets already picked on this computer
      if (me.prefs && me.prefs.pets === undefined && Pets.chosen().length) savePets(Pets.chosen());
      else applyAccountPets(me.prefs);
    }
  } catch (err) {
    if (err.code === 'auth') { API.clearSession(); renderHeader(); }
    return;
  }
  askNumber();
}

function askNumber() {
  const u = user();
  if (!u || u.role === 'teacher' || !u.needsNumber || !hasClasses()) return;
  const input = el('input', { type: 'number', min: 1, max: 999, inputmode: 'numeric', placeholder: 'เช่น 12', style: 'width:100%' });
  const err = el('p', { class: 'error small' });
  const save = async (close) => {
    err.textContent = '';
    try {
      const me = await API.call('setNumber', { number: input.value });
      const s = API.session();
      s.user = Object.assign({}, s.user, me);
      API.setSession(s);
      renderHeader();
      close();
      toast('บันทึกเลขที่แล้ว');
    } catch (e) {
      err.textContent = e.message;
    }
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(closeFn); });
  const closeFn = dialog('กรอกเลขที่ของคุณ', [
    el('p', { class: 'muted' }, `${u.name}${u.classes && u.classes.length ? ' · ' + u.classes.join(', ') : ''}`),
    el('p', {}, 'ใส่เลขที่ในห้องเรียน (กรอกครั้งเดียว ถ้าผิดให้แจ้งครูแก้)'),
    input, err,
  ], [{ label: 'บันทึก', cls: 'primary', onclick: (close) => save(close) }], { locked: true });
}

/* ---------------------------------------------------------------- home */

async function home(seq) {
  const lessons = await loadLessons().catch(() => null);
  const done = new Set(store(LESSONS_DONE_KEY) || []);
  const total = lessons ? lessons.flat.length : 0;
  const count = lessons ? lessons.flat.filter((l) => done.has(l.id)).length : 0;
  const next = lessons ? lessons.flat.find((l) => !done.has(l.id)) || lessons.flat[0] : null;
  const card = (icon, title, text, href) =>
    el('a', { class: 'feature', href }, el('span', { class: 'arrow', 'aria-hidden': 'true' }, '→'),
      el('div', { class: 'feature-icon' }, icon), el('h3', {}, title), el('p', {}, text));
  const u = user();

  show(seq,
    el('section', { class: 'home-hero' },
      el('div', { class: 'hero-kicker' }, el('b', {}, 'Python 3'), u ? `สวัสดี ${u.name.split(/\s+/)[0]}` : 'รันในเบราว์เซอร์ ไม่ต้องติดตั้ง'),
      el('h1', {}, 'เรียน ', el('span', { class: 'grad' }, 'Python'), ' ด้วยตัวเอง'),
      el('p', {}, 'อ่านบทเรียน ลองรันโค้ดได้ทันทีในเบราว์เซอร์ แล้วฝึกทำโจทย์ — ไม่มี AI ช่วย พิมพ์เองทุกตัวอักษร'),
      el('div', { class: 'hero-actions' },
        next ? el('a', { class: 'btn primary', href: `#/learn/${next.id}` }, count ? 'เรียนต่อ →' : 'เริ่มเรียน →') : null,
        el('a', { class: 'btn', href: '#/exercises' }, 'Exercises')),
      total ? el('div', { class: 'progress' },
        el('div', { class: 'progress-bar' }, el('div', { class: 'progress-fill', style: `width:${(count / total) * 100}%` })),
        el('span', {}, `เรียนแล้ว ${count}/${total} บท`)) : null),
    el('section', { class: 'features' },
      card(icon('book'), 'Lessons', 'เนื้อหาเป็นขั้นตอน พร้อมตัวอย่างที่แก้และรันได้', '#/learn'),
      card(icon('pencil'), 'Exercises', 'โจทย์เก็บคะแนน ตรวจอัตโนมัติ ส่งซ้ำได้', '#/exercises'),
      card(icon('timer'), 'Quizzes', 'จับเวลา ส่งได้ครั้งเดียว ดูผลหลังปิดสอบ', '#/exams'),
      card(icon('code'), 'Notebook', 'พื้นที่ทดลองเขียนโค้ดแบบ Colab', 'notebook.html')),
  );
}

/* ------------------------------------------------------------- lessons */

let lessonsCache = null;
async function loadLessons() {
  if (lessonsCache) return lessonsCache;
  const r = await fetch('lessons/index.json');
  if (!r.ok) throw new Error('โหลดรายการบทเรียนไม่ได้');
  const data = await r.json();
  data.flat = data.chapters.flatMap((c) => c.lessons);
  lessonsCache = data;
  return data;
}

/* Teacher's edits to lessons live in the backend and replace the lesson files.
   Fetched once per page load (lessons are public, no sign-in needed); falls back to the last copy. */
const LESSON_EDITS_KEY = 'pyclass-lesson-edits';
const LESSON_NAV_KEY = 'pyclass-lesson-nav-hidden';
let lessonEditsP = null;
function lessonEdits() {
  if (!lessonEditsP) {
    const cached = store(LESSON_EDITS_KEY) || {};
    lessonEditsP = Promise.race([
      API.call('lessons').then((d) => { store(LESSON_EDITS_KEY, d || {}); return d || {}; }),
      new Promise((ok) => setTimeout(() => ok(cached), 6000)),
    ]).catch(() => cached);
  }
  return lessonEditsP;
}

/* Lesson markdown -> article: python blocks become runnable boxes, text blocks get indent guides. */
function lessonArticle(md) {
  const article = el('article', { class: 'lesson', html: renderMarkdown(md) });
  article.querySelectorAll('pre > code.language-python').forEach((code) => {
    code.parentElement.replaceWith(tryIt(code.textContent.replace(/\n$/, ''))); // also works inside <details>
  });
  article.querySelectorAll('pre > code:not(.language-python)').forEach((code) => {
    code.replaceChildren(...code.textContent.split('\n').flatMap((line, i) => {
      const parts = i ? ['\n'] : [];
      const m = line.match(/^( {4})+/);
      if (m) for (let k = 0; k < m[0].length / 4; k++) parts.push(el('span', { class: 'ig-text' }, '    '));
      parts.push(line.slice(m ? m[0].length : 0));
      return parts;
    }));
  });
  return article;
}

/* The teacher edits a lesson's markdown in place, with a preview. Saved to the backend for everyone. */
function lessonEditor(article, lesson, md, edited) {
  const ta = el('textarea', { class: 'lesson-editor', 'data-allow-paste': '', spellcheck: 'false', 'aria-label': 'เนื้อหาบทเรียน (Markdown)' });
  ta.value = md;
  const preview = el('div', { class: 'lesson-preview', hidden: true });
  const tabEdit = el('button', { class: 'small active' }, 'แก้ไข');
  const tabView = el('button', { class: 'small' }, 'ดูตัวอย่าง');
  const showTab = (view) => {
    tabEdit.classList.toggle('active', !view);
    tabView.classList.toggle('active', view);
    ta.hidden = view;
    preview.hidden = !view;
    if (view) preview.replaceChildren(lessonArticle(ta.value));
  };
  tabEdit.onclick = () => showTab(false);
  tabView.onclick = () => showTab(true);
  const msg = el('span', { class: 'muted small' });
  const save = async (content) => {
    msg.textContent = 'กำลังบันทึก…';
    try {
      const res = await API.call('lessonSave', { id: lesson.id, content });
      const edits = Object.assign({}, await lessonEdits());
      if (res) edits[lesson.id] = res; else delete edits[lesson.id];
      store(LESSON_EDITS_KEY, edits);
      lessonEditsP = Promise.resolve(edits);
      toast(content ? 'บันทึกบทเรียนแล้ว นักเรียนจะเห็นเนื้อหาใหม่เมื่อเปิดหน้านี้' : 'กลับไปใช้เนื้อหาต้นฉบับแล้ว');
      route();
    } catch (err) {
      msg.textContent = '';
      toast(err.message);
    }
  };
  const saveBtn = el('button', { class: 'small primary', onclick: () => save(ta.value) }, 'บันทึก');
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      ta.setRangeText('    ', ta.selectionStart, ta.selectionEnd, 'end');
    } else if ((e.ctrlKey || e.metaKey) && e.key === 's') {
      e.preventDefault();
      save(ta.value);
    }
  });
  article.replaceChildren(
    el('div', { class: 'lesson-edit-head' },
      el('h2', {}, `แก้ไข: ${lesson.title}`),
      el('p', { class: 'muted small' }, 'เขียนแบบ Markdown — กล่องโค้ด ```python จะกลายเป็นกล่องที่กด Run ได้ · Ctrl+S บันทึก')),
    el('div', { class: 'lesson-edit-bar' }, tabEdit, tabView, el('span', { class: 'spacer' }), msg,
      edited ? el('button', { class: 'small ghost', onclick: () => { if (confirm('ลบการแก้ไขทั้งหมด แล้วกลับไปใช้เนื้อหาต้นฉบับ?')) save(''); } }, 'คืนค่าต้นฉบับ') : null,
      el('button', { class: 'small', onclick: () => { if (ta.value === md || confirm('ยกเลิกการแก้ไข?')) route(); } }, 'ยกเลิก'),
      saveBtn),
    ta, preview);
  ta.focus();
}

async function lessonPage(seq, id) {
  const data = await loadLessons();
  if (!id) {
    location.replace('#/learn/' + data.flat[0].id);
    return;
  }
  const idx = data.flat.findIndex((l) => l.id === id);
  if (idx < 0) throw new Error('ไม่พบบทเรียนนี้');
  const lesson = data.flat[idx];
  const edits = await lessonEdits();
  const edit = edits[id] || null;
  let md;
  if (edit) md = edit.content;
  else {
    const r = await fetch(`lessons/${id}.md`);
    if (!r.ok) throw new Error('โหลดบทเรียนไม่ได้');
    md = await r.text();
  }
  ensurePy();

  const done = new Set(store(LESSONS_DONE_KEY) || []);
  const search = el('input', { type: 'search', class: 'lesson-search', placeholder: 'ค้นหาบทเรียน…', 'aria-label': 'ค้นหาบทเรียน' });
  const toggle = el('button', { class: 'lesson-nav-toggle ghost' }, el('span', {}, `${lesson.title}`), el('span', {}, '☰'));
  const hideBtn = el('button', { class: 'ghost icon-btn small lesson-nav-hide', title: 'ซ่อนเมนูบทเรียน', 'aria-label': 'ซ่อนเมนูบทเรียน' }, icon('panel'));
  const side = el('aside', { class: 'lesson-nav collapsed' }, toggle, el('div', { class: 'lesson-nav-top' }, search, hideBtn),
    data.chapters.map((ch) => el('div', { class: 'chapter' },
      el('div', { class: 'chapter-title' }, ch.title),
      ch.lessons.map((l) => el('a', {
        href: `#/learn/${l.id}`,
        class: (l.id === id ? 'current ' : '') + (done.has(l.id) ? 'done' : ''),
      }, l.title)))));
  toggle.onclick = () => side.classList.toggle('collapsed');
  search.addEventListener('input', () => {
    const q = search.value.trim().toLowerCase();
    side.querySelectorAll('.chapter').forEach((ch) => {
      let any = false;
      ch.querySelectorAll('a').forEach((a) => {
        const hit = !q || a.textContent.toLowerCase().includes(q);
        a.hidden = !hit;
        any = any || hit;
      });
      ch.hidden = !any;
    });
  });

  const article = lessonArticle(md);
  if (isTeacher() && user()?.features?.lessonEdit) {
    article.prepend(el('div', { class: 'lesson-admin' },
      el('span', { class: 'muted small' }, edit ? `ครูแก้ไขบทนี้เมื่อ ${fmtTime(edit.updated)}` : 'เนื้อหาต้นฉบับ'),
      el('span', { class: 'spacer' }),
      el('button', { class: 'small', onclick: () => lessonEditor(article, lesson, md, !!edit) }, 'แก้ไขบทเรียนนี้')));
  }

  const prev = data.flat[idx - 1];
  const next = data.flat[idx + 1];
  const markDone = () => {
    done.add(id);
    store(LESSONS_DONE_KEY, [...done]);
  };
  article.append(el('div', { class: 'lesson-pager' },
    prev ? el('a', { class: 'btn', href: `#/learn/${prev.id}` }, el('small', {}, '← Previous'), prev.title) : el('span'),
    next
      ? el('a', { class: 'btn primary next', href: `#/learn/${next.id}`, onclick: markDone }, el('small', {}, 'Next →'), next.title)
      : el('a', { class: 'btn primary next', href: '#/exercises', onclick: markDone }, el('small', {}, 'จบบทเรียน'), 'ไปทำ Exercises')));

  document.title = `${lesson.title} — ${cfg.SITE_NAME || 'PyClass'}`;
  onLeave(() => { document.title = cfg.SITE_NAME || 'PyClass'; });
  const layout = el('div', { class: 'lesson-layout' + (store(LESSON_NAV_KEY) ? ' nav-hidden' : '') }, side, article);
  const showBtn = el('button', { class: 'small lesson-nav-show', title: 'แสดงเมนูบทเรียน' }, icon('panel'), 'บทเรียนทั้งหมด');
  hideBtn.onclick = () => { layout.classList.add('nav-hidden'); store(LESSON_NAV_KEY, true); };
  showBtn.onclick = () => { layout.classList.remove('nav-hidden'); store(LESSON_NAV_KEY, false); };
  article.prepend(showBtn);
  show(seq, layout);
}

/* "Try it yourself" box: an editable example with its own Run button and output. */
function tryIt(code) {
  const box = el('div', { class: 'tryit' });
  const runBtn = el('button', { class: 'btn-run small' }, '▶ Run');
  const resetBtn = el('button', { class: 'small ghost', title: 'คืนค่าโค้ดตัวอย่าง' }, '↺ Reset');
  box.append(el('div', { class: 'tryit-head' },
    el('span', { class: 'dots', 'aria-hidden': 'true' }, el('i'), el('i'), el('i')),
    el('span', {}, 'main.py — ลองแก้แล้วกด Run'), el('span', { class: 'spacer' }), shortcutLink(), resetBtn, runBtn));
  const edWrap = el('div', { class: 'editor-wrap' });
  box.append(edWrap);
  const con = makeConsole(box, { panel: true });
  let running = false;
  const run = async () => {
    if (running) return Py.stop();
    running = true;
    runBtn.textContent = '■ Stop';
    runBtn.classList.add('running');
    try {
      await runInConsole(cm.getValue(), con);
    } finally {
      running = false;
      runBtn.textContent = '▶ Run';
      runBtn.classList.remove('running');
    }
  };
  const cm = makeEditor(edWrap, code, { onRun: run });
  runBtn.onclick = run;
  resetBtn.onclick = () => {
    cm.setValue(code);
    con.clear();
  };
  requestAnimationFrame(() => cm.refresh());
  return box;
}

/* ------------------------------------------------------- tasks & exams */

async function taskList(seq, type) {
  const title = type === 'exam' ? 'Quizzes' : 'Exercises';
  if (!user()) return show(seq, el('h1', { class: 'page-title' }, title), loginPrompt());
  const tasks = (await API.call('tasks')).filter((t) => t.type === type);
  const u = user();
  const cards = tasks.map((t) => {
    const can = t.state === 'open' || t.state === 'closed' || isTeacher();
    let mine = '';
    if (type === 'exam') {
      if (t.my.submitted) mine = t.my.score != null ? `คะแนน ${fmtScore(t.my.score)}/${t.points}` : 'ส่งแล้ว รอประกาศผล';
      else if (t.my.started && t.state === 'open') mine = 'กำลังสอบ';
      else if (t.state === 'closed') mine = t.my.started ? `คะแนน ${fmtScore(t.my.score)}/${t.points}` : 'ไม่ได้เข้าสอบ';
    } else if (t.game) {
      if (t.my.attempted) mine = `ผ่านแล้ว ${t.my.levels}/${t.levels} ด่าน${t.my.secret ? ' + ด่านลับ' : ''}`;
    } else if (t.my.score != null) {
      mine = `คะแนน ${fmtScore(t.my.score)}/${t.points}`;
    }
    const full = t.game ? t.my.levels >= t.levels : t.my.score != null && t.my.score >= t.points;
    const pct = t.game ? (t.my.attempted ? Math.round((t.my.levels / t.levels) * 100) : null)
      : t.my.score != null && t.points ? Math.round((t.my.score / t.points) * 100) : null;
    const href = t.game ? '#/games' : `#/task/${encodeURIComponent(t.id)}`;
    return el(can ? 'a' : 'div', { class: 'task-row' + (can ? '' : ' disabled') + (full ? ' done' : '') + (t.game ? ' game' : ''), href: can ? href : null },
      el('div', { class: 'task-ico', 'aria-hidden': 'true' }, icon(full ? 'check' : t.state === 'locked' ? 'lock' : type === 'exam' ? 'timer' : 'pencil')),
      el('div', {},
        el('h3', {}, t.title),
        el('div', { class: 'task-meta' },
          el('span', {}, t.game ? `เกมผจญภัย ${t.levels} ด่าน + ด่านลับ · ผ่านทีละด่าน` : `${t.questions} ข้อ · ${t.points} คะแนน`),
          type === 'exam' && t.time_limit_min ? el('span', {}, `เวลา ${t.time_limit_min} นาที`) : null,
          isTeacher() && t.classes && t.classes.length ? el('span', {}, 'ห้อง ' + t.classes.join(', ')) : null)),
      el('div', { class: 'task-side' },
        stateBadge(t),
        mine ? el('span', { class: 'my-score' }, mine) : null,
        pct != null && type !== 'exam' ? el('div', { class: 'bar-mini' + (pct < 50 ? ' low' : pct < 100 ? ' mid' : ''), style: 'width:90px' }, el('i', { style: `width:${pct}%` })) : null));
  });
  const done = tasks.filter((t) => (t.game ? t.my.levels >= t.levels : t.my.score != null && t.my.score >= t.points)).length;
  show(seq,
    el('div', { class: 'page-head' },
      el('h1', { class: 'page-title' }, title),
      el('p', { class: 'muted' },
        type === 'exam' ? 'จับเวลา ส่งได้ครั้งเดียว คะแนนประกาศหลังปิดสอบ' : `โจทย์เก็บคะแนน ตรวจอัตโนมัติ ส่งซ้ำได้ไม่จำกัด${tasks.length ? ` · ทำเต็มแล้ว ${done}/${tasks.length}` : ''}`,
        u && u.classes && u.classes.length ? ` · ห้อง ${u.classes.join(', ')}` : '')),
    cards.length ? el('div', { class: 'task-list' }, cards)
      : el('div', { class: 'card empty' }, `ยังไม่มี ${title} ตอนนี้`));
}

const draftKey = (taskId, q) => `pyclass-draft:${user()?.email}:${taskId}:${q}`;

async function taskPage(seq, id) {
  if (!user()) return show(seq, loginPrompt());
  let data;
  try {
    data = await API.call('task', { id });
  } catch (err) {
    if (err.code !== 'locked') throw err;
    return show(seq, el('div', { class: 'card center-card' },
      el('h2', {}, 'งานนี้ยังล็อกอยู่'), el('p', {}, 'รอครูเปิดก่อนนะ'), el('a', { class: 'btn', href: '#/exercises' }, 'กลับ')));
  }
  if (data.task.game) {
    location.replace('#/games');
    return;
  }
  ensurePy();
  const t = data.task;
  document.title = `${t.title} — ${cfg.SITE_NAME || 'PyClass'}`;
  onLeave(() => { document.title = cfg.SITE_NAME || 'PyClass'; });

  setNav(t.type === 'exam' ? 'exams' : 'exercises');
  const head = el('div', { class: 'task-head' },
    el('a', { class: 'back', href: t.type === 'exam' ? '#/exams' : '#/exercises' }, '← ' + (t.type === 'exam' ? 'Quizzes' : 'Exercises')),
    el('h1', {}, t.title),
    el('div', { class: 'task-meta' }, stateBadge(t), ` ${t.questions} ข้อ · ${t.points} คะแนน`,
      t.type === 'exam' && t.time_limit_min ? ` · เวลา ${t.time_limit_min} นาที` : ''),
    t.description ? el('div', { class: 'task-desc', html: renderMarkdown(t.description) }) : null,
    data.preview ? el('div', { class: 'note' }, 'โหมดครู: เห็นเฉลยและทดลองส่งได้ คะแนนจะไม่ถูกบันทึก') : null,
    t.random && data.preview ? el('div', { class: 'note' }, `งานนี้สุ่มโจทย์: นักเรียนแต่ละคนได้ ${t.questions} ข้อ (1 ข้อจากแต่ละชุด) ครูเห็นทุกข้อด้านล่าง`) : null,
    t.random && !data.preview ? el('div', { class: 'note' }, 'โจทย์ของเธอสุ่มมาเฉพาะคน อาจไม่เหมือนของเพื่อน') : null);

  if (t.type === 'exam' && !data.preview) return show(seq, head, examBody(t, data));

  const editable = t.state === 'open' || data.preview;
  const qs = data.questions.map((q) => questionCard(t, q, { editable, canSubmit: editable, exam: false, preview: data.preview }));
  show(seq, head, ...qs, editable ? submitAllBar(t, qs) : null);
}

/* Exercises: one Submit for every question. Runs each question's tests, sends all answers at once. */
function submitAllBar(task, cards) {
  const btn = el('button', { class: 'primary big' }, 'ส่งคำตอบ');
  const note = el('p', {}, cards.length > 1
    ? 'กดครั้งเดียว ระบบตรวจทุกข้อพร้อมกัน · ส่งซ้ำได้ เก็บคะแนนที่ดีที่สุดของแต่ละข้อ'
    : 'ส่งซ้ำได้ เก็บคะแนนที่ดีที่สุด');
  let checking = false;
  btn.onclick = async () => {
    // while the tests run (an endless loop waits 5 s per test case) the button stops them
    if (checking) return Py.cancel();
    checking = true;
    btn.textContent = '■ หยุดตรวจ';
    cards.forEach((c) => c.setBusy(true));
    const answers = [];
    const byQ = {};
    let skipped = 0;
    try {
      for (let i = 0; i < cards.length; i++) {
        const c = cards[i];
        c.message(cards.length > 1 ? `กำลังตรวจข้อ ${i + 1}/${cards.length}…` : 'กำลังตรวจคำตอบ…');
        const a = await c.collect();
        if (!a) { skipped++; c.message('ยังไม่ได้เลือกคำตอบ — ข้อนี้ไม่ถูกส่ง'); continue; }
        answers.push(a);
        byQ[a.q] = { card: c, answer: a };
      }
      checking = false;
      btn.textContent = 'กำลังส่ง…';
      btn.disabled = true;
      if (!answers.length) return toast('ยังไม่มีคำตอบให้ส่ง');
      const res = await API.call('submit', { id: task.id, answers });
      let pass = 0;
      res.results.forEach((r) => {
        const x = byQ[r.q];
        if (!x) return;
        x.card.showResult(r, x.answer);
        if (r.passed === r.total) pass++;
      });
      if (window.Pets) Pets.react(pass === res.results.length ? 'win' : 'try');
      const got = res.results.reduce((n, r) => n + r.score, 0);
      const max = res.results.reduce((n, r) => n + r.points, 0);
      toast(`ส่งแล้ว ได้ ${fmtScore(got)}/${max} คะแนน${skipped ? ` (ไม่ได้ส่ง ${skipped} ข้อ)` : ''}`);
    } catch (err) {
      cards.forEach((c) => c.message(''));
      toast(err.code === 'cancelled' ? 'หยุดตรวจแล้ว ยังไม่ได้ส่ง' : err.message);
    } finally {
      checking = false;
      btn.textContent = 'ส่งคำตอบ';
      btn.disabled = false;
      cards.forEach((c) => c.setBusy(false));
    }
  };
  return el('div', { class: 'exam-submit' }, note, btn);
}

/* One question: prompt, examples, editor, run/check/submit buttons. */
function questionCard(task, q, { editable, canSubmit, exam, preview = false }) {
  const card = el('section', { class: 'q-card' });
  card.append(el('div', { class: 'q-head' },
    el('h2', {}, el('span', { class: 'q-num' }, String(q.no || q.q)), q.title,
      q.pool ? el('span', { class: 'chip', title: 'นักเรียนแต่ละคนได้ 1 ข้อจากชุดนี้' }, `ชุด ${q.pool}`) : null),
    el('span', { class: 'q-points' }, `${q.points} คะแนน`)));
  card.append(el('div', { class: 'q-prompt', html: renderMarkdown(q.prompt) }));
  if (q.choices) return choiceCard(task, q, card, { editable, canSubmit, exam, preview });

  const examples = q.tests.filter((x) => !x.hidden);
  if (examples.length) {
    card.append(el('div', { class: 'examples' }, examples.map((x, i) => el('div', { class: 'example' },
      el('div', {}, el('div', { class: 'ex-label' }, `Test case ${i + 1} — Input`), el('pre', {}, x.input || '(ไม่มี)')),
      el('div', {}, el('div', { class: 'ex-label' }, 'Expected Output'), el('pre', {}, x.expected))))));
  }
  const hiddenCount = q.tests.filter((x) => x.hidden).length;
  if (hiddenCount && editable) card.append(el('p', { class: 'muted small' }, `+ Hidden test case อีก ${hiddenCount} ชุด (ใช้ตรวจตอนส่งคำตอบ)`));

  const key = draftKey(task.id, q.q);
  const draft = editable ? store(key) : null;
  const initial = draft ?? q.my?.code ?? q.starter;
  const edWrap = el('div', { class: 'editor-wrap' });
  card.append(edWrap);

  // Run just runs the code (input() is typed in the Output box);
  // the task's one Submit button (submitAllBar) checks it against every test case.
  const runBtn = el('button', { class: 'btn-run', title: 'Run (Ctrl+Enter)' }, '▶ Run');
  const resetBtn = editable && q.starter != null ? el('button', { class: 'ghost small', title: 'กลับไปใช้โค้ดเริ่มต้นของโจทย์' }, '↺ Reset') : null;
  const bar = el('div', { class: 'q-actions' }, runBtn, resetBtn, el('span', { class: 'spacer' }), exam ? null : shortcutLink());
  card.append(bar);
  const con = makeConsole(card, { panel: true });
  // Exercises: after Run, how many test cases the output matches (count only, no details)
  const canCheck = !exam && editable && q.tests.length && q.tests.every((x) => x.check);
  const checkLine = canCheck ? el('div', { class: 'run-check', hidden: true }) : null;
  if (checkLine) card.append(checkLine);
  const result = el('div', { class: 'q-result' });
  card.append(result);

  let running = false;
  let stopped = false;
  const run = async () => {
    if (running) {
      stopped = true;
      return Py.cancel();
    }
    running = true;
    stopped = false;
    runBtn.textContent = '■ Stop';
    runBtn.classList.add('running');
    if (checkLine) checkLine.hidden = true;
    try {
      const code = cm.getValue();
      await runInConsole(code, con);
      if (checkLine && !stopped) {
        checkLine.hidden = false;
        checkLine.className = 'run-check';
        checkLine.textContent = 'กำลังเทียบกับ test case…';
        const outs = await Py.runTests(code, q.tests.map((x) => x.input));
        const ok = q.tests.filter((x, i) => !outs[i].err && PyClassCore.outputCheck(task.id, q.q, i, outs[i].out) === x.check).length;
        checkLine.className = 'run-check ' + (ok === q.tests.length ? 'pass' : 'partial');
        checkLine.textContent = `ตรง ${ok}/${q.tests.length} test case` +
          (ok === q.tests.length ? ' — กด "ส่งคำตอบ" ด้านล่างเพื่อส่งคะแนน' : '');
      }
    } catch (err) {
      if (checkLine) checkLine.hidden = true;
      if (err.code !== 'cancelled') throw err;
    } finally {
      running = false;
      runBtn.textContent = '▶ Run';
      runBtn.classList.remove('running');
    }
  };
  const cm = makeEditor(edWrap, initial, {
    readOnly: !editable,
    onRun: run,
    onChange: editable ? (v) => store(key, v) : null,
  });
  requestAnimationFrame(() => cm.refresh());
  runBtn.onclick = run;
  if (resetBtn) {
    resetBtn.onclick = () => {
      if (cm.getValue() !== (q.starter || '') && !confirm('ล้างโค้ดที่เขียนไว้ แล้วกลับไปใช้โค้ดเริ่มต้น?')) return;
      cm.setValue(q.starter || '');
      con.clear();
      cm.focus();
    };
  }

  if (canSubmit && !exam) {
    card.collect = async () => {
      const code = cm.getValue();
      const outputs = await Py.runTests(code, q.tests.map((x) => x.input));
      return { q: q.q, code, outputs };
    };
    card.setBusy = (b) => { runBtn.disabled = b; };
    card.message = (m) => result.replaceChildren(m ? el('p', { class: 'muted' }, m) : '');
    card.showResult = (r, a) => {
      result.replaceChildren(
        el('div', { class: 'score-line ' + (r.passed === r.total ? 'pass' : 'partial') },
          `ได้ ${fmtScore(r.score)}/${r.points} คะแนน · ผ่าน ${r.passed}/${r.total} test case`),
        testTable(q.tests, r.details, a.outputs, 'รายละเอียด'));
      if (!preview) {
        q.my = { score: Math.max(r.score, q.my?.score ?? 0) };
        best.textContent = bestText({ score: q.my.score, points: q.points });
      }
    };
  }

  const bestText = ({ score, points }) => `คะแนนดีที่สุดของข้อนี้: ${fmtScore(score)}/${points}`;
  const best = el('div', { class: 'best' }, q.my && q.my.score != null ? bestText({ score: q.my.score, points: q.points }) : '');
  if (!exam) card.append(best);
  if (q.my && q.my.score != null && exam) {
    card.append(el('div', { class: 'score-line' }, `ได้ ${fmtScore(q.my.score)}/${q.points} คะแนน · ผ่าน ${q.my.passed}/${q.my.total} test case`));
  }

  if (q.solution) {
    const sol = el('details', { class: 'solution' }, el('summary', {}, 'ดูเฉลย'));
    const solWrap = el('div', { class: 'editor-wrap' });
    sol.append(solWrap);
    let solCm = null;
    sol.addEventListener('toggle', () => {
      if (sol.open && !solCm) solCm = makeEditor(solWrap, q.solution, { readOnly: true });
    });
    card.append(sol);
  }

  card.getCode = () => cm.getValue();
  return card;
}

/* Multiple choice question: pick one. The choice is kept in the same draft slot as code. */
const letter = (i) => String.fromCharCode(97 + i);
function choiceCard(task, q, card, { editable, canSubmit, exam, preview }) {
  const key = draftKey(task.id, q.q);
  const saved = editable ? store(key) : null;
  let picked = saved != null && saved !== '' ? Number(saved) : (q.my && q.my.choice >= 0 ? q.my.choice : -1);
  const showAns = q.answer != null;
  const name = `choice-${task.id}-${q.q}`;
  card.append(el('div', { class: 'choices', role: 'radiogroup' }, q.choices.map((c, i) => {
    const input = el('input', { type: 'radio', name, value: String(i), disabled: !editable });
    input.checked = i === picked;
    input.onchange = () => { picked = i; store(key, String(i)); };
    const right = showAns && q.answer >= 0 && q.answer === i;
    const wrong = showAns && q.answer >= 0 && i === picked && !right;
    return el('label', { class: 'choice' + (right ? ' correct' : '') + (wrong ? ' wrong' : '') },
      input, el('span', { class: 'choice-letter' }, letter(i) + ')'), el('span', {}, c));
  })));
  if (showAns) {
    card.append(el('p', { class: 'muted small' }, q.answer < 0 ? 'ข้อนี้ตอบข้อใดก็ได้คะแนน'
      : `คำตอบที่ถูก: ${letter(q.answer)}) ${q.choices[q.answer]}`));
  }
  const result = el('div', { class: 'q-result' });
  if (canSubmit && !exam) {
    card.collect = async () => (picked < 0 ? null : { q: q.q, choice: picked });
    card.setBusy = () => {};
    card.message = (m) => result.replaceChildren(m ? el('p', { class: 'muted' }, m) : '');
    card.showResult = (r) => result.replaceChildren(el('div', { class: 'score-line ' + (r.passed ? 'pass' : 'partial') },
      `ได้ ${fmtScore(r.score)}/${r.points} คะแนน`));
  }
  card.append(result);
  if (q.my && q.my.score != null) {
    card.append(el('div', { class: exam ? 'score-line' : 'best' }, exam
      ? `ได้ ${fmtScore(q.my.score)}/${q.points} คะแนน`
      : `คะแนนดีที่สุดของข้อนี้: ${fmtScore(q.my.score)}/${q.points}`));
  }
  card.getCode = () => '';
  return card;
}

/* Where the output first differs from the expected output, in words a student understands. */
function diffHint(expected, got) {
  const clean = (v) => String(v ?? '').replace(/\r/g, '').split('\n').map((l) => l.replace(/\s+$/, '')).join('\n').replace(/\n+$/, '');
  const e = clean(expected).split('\n');
  const g = clean(got).split('\n');
  if (!clean(got)) return 'ไม่มีผลลัพธ์ — ลืม print() หรือเปล่า?';
  for (let i = 0; i < Math.max(e.length, g.length); i++) {
    if (e[i] === g[i]) continue;
    if (g[i] === undefined) return `ผลลัพธ์ขาดบรรทัดที่ ${i + 1}: ควรเป็น "${e[i]}"`;
    if (e[i] === undefined) return `มีบรรทัดเกินมา (บรรทัดที่ ${i + 1}: "${g[i]}")`;
    if (e[i].toLowerCase() === g[i].toLowerCase()) return `บรรทัดที่ ${i + 1}: ตัวพิมพ์เล็ก/ใหญ่ไม่ตรง`;
    if (e[i].replace(/\s+/g, '') === g[i].replace(/\s+/g, '')) return `บรรทัดที่ ${i + 1}: เว้นวรรคไม่ตรง`;
    return `บรรทัดที่ ${i + 1} ไม่ตรง: ได้ "${g[i]}" แต่ควรเป็น "${e[i]}"`;
  }
  return '';
}

/* Table of test results. checks[i].ok; outs[i] = local run output (may be missing). */
function testTable(tests, checks, outs, caption) {
  return el('table', { class: 'tests' },
    el('caption', {}, caption),
    el('thead', {}, el('tr', {}, el('th', {}, '#'), el('th', {}, 'Input'), el('th', {}, 'Expected Output'), el('th', {}, 'Your Output'), el('th', {}, ''))),
    el('tbody', {}, tests.map((x, i) => {
      const o = outs[i] || {};
      const ok = checks[i] && checks[i].ok;
      const hidden = x.hidden && x.expected == null;
      return el('tr', { class: ok ? 'ok' : 'bad' },
        el('td', {}, String(i + 1)),
        el('td', {}, el('pre', {}, hidden ? '(ซ่อน)' : x.input || '(ไม่มี)')),
        el('td', {}, el('pre', {}, hidden ? '(ซ่อน)' : x.expected)),
        el('td', {}, el('pre', { class: o.err ? 'err' : '' }, hidden ? (ok ? '' : o.err ? o.err : '(ไม่ตรง)') : o.err || o.out || ''),
          !ok && !hidden && !o.err ? el('span', { class: 'diff-hint' }, diffHint(x.expected, o.out || '')) : null),
        el('td', { class: 'mark' }, ok ? '✓' : '✗'));
    })));
}

/* ---------------------------------------------------------------- exam */

function examBody(t, data) {
  const ses = data.session;
  const box = el('div');

  if (!ses && t.state === 'open') {
    // Shared clock (ends_at): time has been running since the teacher opened the exam.
    const shared = !!t.ends_at;
    const skew = data.server_now - Date.now();
    const leftNow = () => t.ends_at - (Date.now() + skew);
    if (shared && leftNow() <= 0) {
      box.append(el('div', { class: 'card center-card' }, el('h2', {}, 'หมดเวลาสอบแล้ว'),
        el('p', { class: 'muted' }, `การสอบนี้หมดเวลาเมื่อ ${fmtTime(t.ends_at)}`)));
      return box;
    }
    const startBtn = el('button', { class: 'primary big' }, 'เริ่มทำข้อสอบ');
    const leftLine = shared ? el('li', {}) : null;
    if (leftLine) {
      const upd = () => { leftLine.textContent = `เวลาเริ่มนับตั้งแต่ครูเปิดสอบ หมดเวลา ${fmtTime(t.ends_at)} — ตอนนี้เหลือ ${fmtClock(Math.max(0, leftNow()))}`; };
      upd();
      const iv = setInterval(() => (document.body.contains(leftLine) ? upd() : clearInterval(iv)), 1000);
    }
    startBtn.onclick = async () => {
      if (!confirm(shared ? 'เวลากำลังเดินอยู่ ยืนยันเริ่มสอบ?' : 'เริ่มจับเวลาทันทีที่กด ยืนยันเริ่มสอบ?')) return;
      startBtn.disabled = true;
      try {
        const d = await API.call('startExam', { id: t.id });
        Exam.begin(d);
        route();
      } catch (err) {
        toast(err.message);
        startBtn.disabled = false;
      }
    };
    box.append(el('div', { class: 'card rules' },
      el('h2', {}, 'ก่อนเริ่มสอบ'),
      el('ul', {},
        shared ? leftLine : el('li', {}, t.time_limit_min ? `มีเวลา ${t.time_limit_min} นาที นับตั้งแต่กดเริ่ม` : 'ไม่จำกัดเวลา (แต่ต้องส่งก่อนปิดสอบ)'),
        t.close_at && !shared ? el('li', {}, `ต้องส่งก่อน ${fmtTime(t.close_at)}`) : null,
        el('li', {}, 'ส่งได้ครั้งเดียว ส่งแล้วแก้ไม่ได้'),
        el('li', {}, 'หมดเวลาแล้วระบบจะส่งให้อัตโนมัติ'),
        el('li', {}, 'ระบบจะบันทึกจำนวนครั้งที่ออกจากหน้าสอบ (สลับแท็บ/หน้าต่าง) ให้ครูเห็น'),
        el('li', {}, 'วางโค้ดไม่ได้ ต้องพิมพ์เอง'),
        el('li', {}, 'คะแนนและเฉลยจะแสดงหลังปิดสอบ')),
      startBtn));
    return box;
  }

  if (ses && !ses.submitted_at && t.state !== 'closed') {
    if (!Exam.active || Exam.active.id !== t.id) Exam.begin(data);
    const cards = data.questions.map((q) => questionCard(t, q, { editable: true, canSubmit: false, exam: true }));
    const submitBtn = el('button', { class: 'primary big' }, 'ส่งข้อสอบ');
    submitBtn.onclick = () => Exam.submit(false);
    box.append(...cards, el('div', { class: 'exam-submit' },
      el('p', {}, 'ตรวจทานให้เรียบร้อย ส่งได้ครั้งเดียวเท่านั้น · หมดเวลาแล้วระบบส่งให้อัตโนมัติ'), submitBtn));
    return box;
  }

  if (ses && ses.submitted_at && t.state !== 'closed') {
    box.append(el('div', { class: 'card center-card' },
      el('h2', {}, 'ส่งข้อสอบแล้ว'),
      el('p', {}, `ส่งเมื่อ ${fmtTime(ses.submitted_at)}`),
      el('p', { class: 'muted' }, t.close_at ? `คะแนนจะประกาศหลัง ${fmtTime(t.close_at)}` : 'คะแนนจะประกาศหลังครูปิดสอบ')));
    return box;
  }

  // Closed: results and solutions
  const total = data.questions.reduce((s, q) => s + (q.my?.score || 0), 0);
  box.append(el('div', { class: 'card result-card' },
    ses ? el('h2', {}, `คะแนนของคุณ: ${fmtScore(total)}/${t.points}`) : el('h2', {}, 'คุณไม่ได้เข้าสอบนี้'),
    ses && ses.tab_switches ? el('p', { class: 'muted' }, `ออกจากหน้าสอบ ${ses.tab_switches} ครั้ง`) : null));
  box.append(...data.questions.map((q) => questionCard(t, q, { editable: false, canSubmit: false, exam: true })));
  return box;
}

/* The exam in progress. Lives outside the page so the timer and auto-submit keep working on any page. */
const Exam = {
  active: null,

  begin(data) {
    this.end();
    const u = user();
    const t = data.task;
    const switchKey = `pyclass-switch:${u.email}:${t.id}`;
    this.active = {
      id: t.id,
      title: t.title,
      deadline: data.session?.deadline || 0,
      offset: data.server_now - Date.now(),
      questions: data.questions,
      switches: Math.max(store(switchKey) || 0, data.session?.tab_switches || 0),
      switchKey,
      away: false,
      submitting: false,
    };
    this.onAway = () => this.away();
    this.onBack = () => { if (this.active) this.active.away = false; };
    this.onVis = () => (document.hidden ? this.away() : this.onBack());
    this.onUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('blur', this.onAway);
    window.addEventListener('focus', this.onBack);
    document.addEventListener('visibilitychange', this.onVis);
    window.addEventListener('beforeunload', this.onUnload);
    if (window.Pets) Pets.pause(true);
    document.body.classList.add('exam-mode');
    this.timer = setInterval(() => this.tick(), 1000);
    this.tick();
  },

  end() {
    clearInterval(this.timer);
    window.removeEventListener('blur', this.onAway);
    window.removeEventListener('focus', this.onBack);
    document.removeEventListener('visibilitychange', this.onVis);
    window.removeEventListener('beforeunload', this.onUnload);
    this.active = null;
    document.getElementById('examBar').hidden = true;
    document.body.classList.remove('exam-mode');
    if (window.Pets) Pets.pause(false);
  },

  remaining() {
    const a = this.active;
    return a && a.deadline ? a.deadline - (Date.now() + a.offset) : Infinity;
  },

  away() {
    const a = this.active;
    if (!a || a.away || a.submitting) return;
    a.away = true;
    a.switches += 1;
    store(a.switchKey, a.switches);
    API.call('examEvent', { id: a.id, tabSwitches: a.switches }).catch(() => {});
    toast(`ออกจากหน้าสอบ ครั้งที่ ${a.switches} — ครูจะเห็นจำนวนนี้`);
  },

  tick() {
    const a = this.active;
    if (!a) return;
    const left = this.remaining();
    const bar = document.getElementById('examBar');
    bar.hidden = false;
    bar.classList.toggle('urgent', left < 5 * 60000);
    bar.replaceChildren(...[
      el('span', {}, `กำลังสอบ: ${a.title}`),
      el('span', { class: 'exam-clock' }, Number.isFinite(left) ? `เหลือ ${fmtClock(left)}` : 'ไม่จำกัดเวลา'),
      a.switches ? el('span', { class: 'exam-switch' }, `ออกนอกหน้า ${a.switches} ครั้ง`) : null,
      el('span', { class: 'spacer' }),
      location.hash !== `#/task/${encodeURIComponent(a.id)}` ? el('a', { class: 'btn small', href: `#/task/${encodeURIComponent(a.id)}` }, 'กลับไปที่ข้อสอบ') : null,
    ].filter(Boolean));
    if (left <= 0 && !a.submitting) this.submit(true);
  },

  // Runs every question's tests with the latest draft, then sends everything at once.
  async submit(auto) {
    const a = this.active;
    if (!a || a.submitting) return;
    if (!auto && !confirm('ยืนยันส่งข้อสอบ? ส่งแล้วแก้ไม่ได้')) return;
    a.submitting = true;
    try {
      if (auto) {
        // everyone's time runs out at the same second: spread the sends over 0–5 s
        overlay('หมดเวลา — กำลังเตรียมส่งข้อสอบ…');
        await new Promise((ok) => setTimeout(ok, Math.random() * 5000));
      }
      const answers = [];
      for (const q of a.questions) {
        overlay(`${auto ? 'หมดเวลา — ' : ''}กำลังตรวจข้อ ${q.no || q.q}/${a.questions.length}…`);
        if (q.choices) {
          const c = store(draftKey(a.id, q.q));
          answers.push({ q: q.q, choice: c == null || c === '' ? -1 : Number(c) });
          continue;
        }
        const code = store(draftKey(a.id, q.q)) ?? q.starter ?? '';
        const outputs = await Py.runTests(code, q.tests.map((x) => x.input));
        answers.push({ q: q.q, code, outputs });
      }
      overlay('กำลังส่งข้อสอบ…');
      await API.call('submit', { id: a.id, answers, tabSwitches: a.switches });
      this.end();
      overlay('');
      toast('ส่งข้อสอบเรียบร้อย');
      route();
    } catch (err) {
      overlay('');
      a.submitting = false;
      if (/ส่งข้อสอบไปแล้ว|หมดเวลาสอบแล้ว/.test(err.message)) {
        this.end();
        toast(err.message);
        route();
        return;
      }
      alert('ส่งไม่สำเร็จ: ' + err.message + '\nคำตอบยังอยู่ในเครื่อง กด "ส่งข้อสอบ" อีกครั้ง');
    }
  },
};

// After a reload, pick up an exam that is still in progress
async function resumeExam() {
  if (!user() || isTeacher()) return;
  try {
    const list = await API.call('tasks');
    const t = list.find((x) => x.type === 'exam' && x.my.started && !x.my.submitted && x.state === 'open');
    if (!t || Exam.active) return;
    const d = await API.call('task', { id: t.id });
    if (d.session && !d.session.submitted_at && d.questions) {
      ensurePy();
      Exam.begin(d);
    }
  } catch (err) {
    if (err.code === 'auth') renderHeader();
  }
}

/* ------------------------------------------------------------- profile */

// A student's own page: who they are, totals, and every exercise / quiz they sent.
async function profilePage(seq) {
  const u = user();
  if (!u) return show(seq, loginPrompt());
  setNav('');
  const head = el('section', { class: 'card profile-card' },
    el('span', { class: 'avatar big', 'aria-hidden': 'true' }, initials(u.name)),
    el('div', {},
      el('h1', { class: 'profile-name' }, u.name),
      el('div', { class: 'muted small' }, u.email),
      el('div', { class: 'profile-tags' },
        isTeacher() ? el('span', { class: 'chip' }, 'ครู') : null,
        ...(u.classes || []).map((c) => el('span', { class: 'chip' }, 'ห้อง ' + c)),
        u.number ? el('span', { class: 'chip' }, 'เลขที่ ' + u.number) : null)));
  if (isTeacher()) {
    return show(seq, head, el('div', { class: 'card empty' }, 'บัญชีครูไม่มีประวัติการส่งงาน — ดูงานของนักเรียนได้ที่ ', el('a', { href: '#/teacher' }, 'หน้า Teacher')));
  }
  const [tasks, hist] = await Promise.all([
    API.call('tasks'),
    API.call('history').catch((err) => ({ error: err })),
  ]);
  if (hist.error && hist.error.code === 'auth') throw hist.error;
  // a server without the history action still shows each task's best score
  const noHist = !!hist.error;
  const list0 = noHist ? [] : hist;
  const attempts = {};
  list0.forEach((h) => (attempts[h.task_id] = attempts[h.task_id] || []).push(h));

  const exercises = tasks.filter((t) => t.type !== 'exam');
  const exams = tasks.filter((t) => t.type === 'exam');
  const exFull = exercises.filter((t) => t.my.score != null && t.my.score >= t.points).length;
  const exGot = exercises.reduce((n, t) => n + (t.my.score || 0), 0);
  const exMax = exercises.reduce((n, t) => n + t.points, 0);
  const examsSent = exams.filter((t) => t.my.submitted).length;
  const graded = exams.filter((t) => t.state === 'closed' && t.my.score != null);
  const stat = (label, value, sub) => el('div', { class: 'stat' }, el('div', { class: 'label' }, label), el('div', { class: 'value' }, value), sub ? el('div', { class: 'sub' }, sub) : null);
  const stats = el('div', { class: 'stat-grid' },
    stat('แบบฝึกหัดที่ได้เต็ม', `${exFull}/${exercises.length}`, 'งาน'),
    stat('คะแนนแบบฝึกหัด', fmtScore(exGot), `เต็ม ${exMax}`),
    stat('ส่งข้อสอบแล้ว', `${examsSent}/${exams.length}`, 'ครั้ง'),
    stat('คะแนนสอบ (ประกาศแล้ว)', fmtScore(graded.reduce((n, t) => n + t.my.score, 0)), `เต็ม ${graded.reduce((n, t) => n + t.points, 0)}`),
    noHist ? null : stat('ส่งงานทั้งหมด', String(list0.filter((h) => !h.inProgress).length), 'ครั้ง'));

  const taskBlock = (t) => {
    const list = attempts[t.id] || [];
    let mine;
    if (t.type === 'exam') {
      if (t.my.submitted) mine = t.state === 'closed' ? `${fmtScore(t.my.score)}/${t.points}` : 'รอประกาศผล';
      else if (t.my.started) mine = t.state === 'closed' ? `${fmtScore(t.my.score ?? 0)}/${t.points}` : 'กำลังสอบ';
      else mine = t.state === 'closed' ? 'ไม่ได้เข้าสอบ' : t.state === 'open' ? 'ยังไม่ได้ทำ' : 'ยังไม่เปิด';
    } else {
      mine = t.my.score != null ? `ดีที่สุด ${fmtScore(t.my.score)}/${t.points}` : t.state === 'open' ? 'ยังไม่ได้ส่ง' : '–';
    }
    const full = t.my.score != null && t.my.score >= t.points;
    const box = el('details', { class: 'history-task' + (list.length ? '' : ' no-attempts') },
      el('summary', {},
        el('span', { class: 'task-ico', 'aria-hidden': 'true' }, icon(full ? 'check' : t.type === 'exam' ? 'timer' : 'pencil')),
        el('span', { class: 'history-title' }, t.title, el('small', { class: 'muted' }, list.length ? ` · ส่ง ${list.filter((h) => !h.inProgress).length} ครั้ง` : '')),
        el('span', { class: 'my-score' }, mine)));
    if (!list.length) {
      box.append(el('p', { class: 'muted small' }, noHist ? 'รายละเอียดแต่ละครั้งที่ส่งยังไม่พร้อมใช้งาน' : 'ยังไม่มีการส่ง'));
      return box;
    }
    box.append(el('div', { class: 'table-wrap' }, el('table', { class: 'admin history-table' },
      el('thead', {}, el('tr', {}, el('th', {}, 'ส่งเมื่อ'), el('th', {}, 'คะแนน'), el('th', {}, 'รายข้อ'))),
      el('tbody', {}, list.map((h) => el('tr', {},
        el('td', { class: 'nowrap' }, h.inProgress ? 'เริ่มสอบ ' + fmtTime(h.time) : fmtTime(h.time)),
        el('td', {}, h.inProgress ? 'กำลังสอบ' : h.score == null ? 'รอประกาศผล' : `${fmtScore(h.score)}/${h.points}`),
        el('td', {}, h.answers.map((a) => el('span', {
          class: 'chip ' + (a.passed == null ? '' : a.total && a.passed === a.total ? 'ok' : 'warn'),
          title: a.title,
        }, `ข้อ ${a.q}` + (a.passed == null ? '' : ` · ${a.passed}/${a.total}`))))))))));
    box.append(el('a', { class: 'btn small', href: `#/task/${encodeURIComponent(t.id)}` }, t.type === 'exam' ? 'เปิดข้อสอบ' : 'เปิดแบบฝึกหัด'));
    return box;
  };
  const section = (title, list, empty) => el('section', { class: 'history-section' },
    el('h2', { class: 'section-title' }, title),
    list.length ? list.map(taskBlock) : el('div', { class: 'card empty' }, empty));

  show(seq, head, stats,
    section('Exercises', exercises, 'ยังไม่มีแบบฝึกหัด'),
    section('Quizzes', exams, 'ยังไม่มีข้อสอบ'));
}

/* ------------------------------------------------------------- teacher */

function teacherOnly(seq) {
  if (isTeacher()) return true;
  show(seq, user() ? el('div', { class: 'card center-card' }, el('h2', {}, 'สำหรับครูเท่านั้น')) : loginPrompt());
  return false;
}

function teacherTabs(active) {
  return el('div', { class: 'tabs', role: 'tablist' },
    el('a', { href: '#/teacher', class: active === 'exercise' ? 'active' : '' }, 'Exercises'),
    el('a', { href: '#/teacher/quizzes', class: active === 'exam' ? 'active' : '' }, 'Quizzes'),
    el('a', { href: '#/teacher/grades', class: active === 'grades' ? 'active' : '' }, 'Gradebook'),
    hasClasses() ? el('a', { href: '#/teacher/students', class: active === 'students' ? 'active' : '' }, 'Students') : null);
}

/* Teacher pages: class list on the left (like Google Classroom), the page on the right.
   Picking a class filters every teacher page; "ทุกห้อง" shows everyone. */
function classHue(name) {
  let h = 0;
  for (const ch of String(name)) h = (h * 33 + ch.codePointAt(0)) >>> 0;
  return Math.round((h * 137.508) % 360); // golden angle: names that differ by one letter get far-apart colors
}
// Short label for the class circle: the room number (4/1) when the name has one.
const classLabel = (c) => (String(c).match(/\d+\/\d+/) || [initials(c)])[0];
function teacherShell(classes, ...content) {
  const main = el('div', { class: 'teacher-main' }, ...content);
  if (!hasClasses()) return main;
  let cur = chosenClass();
  if (cur && !(classes || []).includes(cur)) cur = '';
  const item = (c) => el('button', {
    class: 'class-item' + (c === cur ? ' active' : ''),
    title: c || 'นักเรียนทุกห้อง',
    onclick: () => { chosenClass(c); route(); },
  },
  c ? el('span', { class: 'class-dot', style: `--h:${classHue(c)}` }, classLabel(c)) : el('span', { class: 'class-dot all' }, icon('users')),
  el('span', { class: 'class-name' }, c || 'ทุกห้อง'));
  const aside = el('aside', { class: 'class-nav', 'aria-label': 'ห้องเรียน' },
    el('div', { class: 'class-nav-title' }, 'ห้องเรียน'),
    item(''),
    ...(classes || []).map(item),
    classes && classes.length ? null : el('p', { class: 'muted small class-nav-empty' }, 'ยังไม่มีห้อง — ดึงรายชื่อจาก Classroom หรือใส่คอลัมน์ class ในชีต Students'));
  return el('div', { class: 'teacher-layout' }, aside, main);
}

/* Pick Google Classroom courses and copy their students into the roster. */
async function classroomDialog() {
  const list = el('div', { class: 'task-list dialog-scroll' }, el('div', { class: 'skeleton skeleton-line' }), el('div', { class: 'skeleton skeleton-line' }));
  const search = el('input', { type: 'search', placeholder: 'ค้นหาวิชา เช่น ม.4/5 หรือ วิทยาการคำนวณ', 'aria-label': 'ค้นหาวิชา', style: 'width:100%', hidden: true });
  const count = el('span', { class: 'muted small' });
  const msg = el('div');
  const close = dialog('ดึงรายชื่อจาก Google Classroom', [
    el('p', { class: 'muted small' }, 'เลือกวิชาที่ต้องการ ระบบจะเพิ่มนักเรียนลงชีต Students โดยใช้ชื่อวิชา (+ section) เป็นชื่อห้อง ดึงซ้ำได้ เลขที่เดิมไม่หาย และไม่ลบใครออก'),
    search, list, count, msg,
  ], [
    { label: 'ยกเลิก', cls: 'ghost', onclick: (c) => c() },
    { label: '⟳ ดึงรายชื่อ', cls: 'primary', onclick: () => sync() },
  ]);
  let courses = [];
  try {
    courses = await API.call('classroomCourses');
  } catch (err) {
    list.replaceChildren(el('div', { class: 'alert warn' }, err.message));
    return;
  }
  if (!courses.length) {
    list.replaceChildren(el('div', { class: 'alert' }, 'ไม่พบวิชาที่คุณเป็นครูใน Google Classroom'));
    return;
  }
  const boxes = courses.map((c) => {
    const cb = el('input', { type: 'checkbox', value: c.id });
    if (c.synced) cb.checked = true;
    return [cb, el('label', { class: 'check task-row', style: 'grid-template-columns:auto 1fr auto' }, cb,
      el('span', {}, el('b', {}, c.label)), c.synced ? el('span', { class: 'chip ok' }, 'เคยดึงแล้ว') : el('span'))];
  });
  list.replaceChildren(...boxes.map((b) => b[1]));
  const updateCount = () => { count.textContent = `เลือกแล้ว ${boxes.filter((b) => b[0].checked).length} วิชา จาก ${courses.length}`; };
  boxes.forEach((b) => b[0].addEventListener('change', updateCount));
  updateCount();
  search.hidden = false;
  search.addEventListener('input', () => {
    const q = search.value.trim().toLowerCase();
    boxes.forEach((b, i) => { b[1].hidden = !!q && !courses[i].label.toLowerCase().includes(q); });
  });
  search.focus();
  async function sync() {
    const ids = boxes.filter((b) => b[0].checked).map((b) => b[0].value);
    if (!ids.length) return toast('เลือกอย่างน้อย 1 วิชา');
    msg.replaceChildren(el('p', { class: 'muted' }, 'กำลังดึงรายชื่อ…'));
    try {
      const r = await API.call('syncClassroom', { courseIds: ids });
      close();
      toast(`ดึงแล้ว: เพิ่ม ${r.added} คน · อัปเดต ${r.updated} คน`);
      route();
    } catch (err) {
      msg.replaceChildren(el('div', { class: 'alert warn' }, err.message));
    }
  }
}

/* Which classes see a task (none ticked = every class). */
function taskClassEditor(t, classes, onSaved) {
  const boxes = classes.map((c) => {
    const cb = el('input', { type: 'checkbox', value: c });
    cb.checked = (t.classes || []).includes(c);
    return el('label', { class: 'check' }, cb, c);
  });
  const save = el('button', {
    class: 'small primary',
    onclick: async (e) => {
      e.target.disabled = true;
      try {
        const picked = boxes.map((b) => b.querySelector('input')).filter((i) => i.checked).map((i) => i.value);
        const m = await API.call('setClasses', { id: t.id, classes: picked });
        toast(picked.length ? 'งานนี้เห็นเฉพาะ ' + picked.join(', ') : 'งานนี้เห็นทุกห้อง');
        onSaved(m);
      } catch (err) {
        toast(err.message);
        e.target.disabled = false;
      }
    },
  }, 'บันทึกห้อง');
  return el('div', { class: 'class-picker', hidden: true }, el('b', { class: 'small' }, 'ห้องที่เห็นงานนี้:'), ...boxes, save,
    el('span', { class: 'muted small' }, 'ไม่ติ๊กเลย = ทุกห้อง'));
}

async function teacherHome(seq, type) {
  if (!teacherOnly(seq)) return;
  const cls = hasClasses() ? chosenClass() : '';
  const params = cls ? { class: cls } : {};
  await cachedCall('adminTasks', params, (data) => renderTeacherHome(seq, data, params, type));
}

function renderTeacherHome(seq, data, params, type) {
  const cls = params['class'] || '';
  const classes = data.classes || [];

  // The server answers with the task's new state: update that row only, no full reload.
  const replaceTask = (m) => {
    const i = data.tasks.findIndex((x) => x.id === m.id);
    if (i >= 0) data.tasks[i] = Object.assign({}, data.tasks[i], m, { submitted: data.tasks[i].submitted });
    pageCache.set('adminTasks' + JSON.stringify(params), JSON.stringify(data));
    const y = window.scrollY;
    renderTeacherHome(seq, data, params, type);
    window.scrollTo(0, y);
  };
  const setStatus = async (t, p, btn) => {
    if (btn) { btn.disabled = true; btn.textContent = '…'; }
    try {
      replaceTask(await API.call('setStatus', Object.assign({ id: t.id }, p)));
      toast('บันทึกแล้ว');
    } catch (err) {
      toast(err.message);
      if (btn) btn.disabled = false;
    }
  };

  const list = data.tasks.filter((t) => t.type === type);
  const rows = list.map((t) => {
    const openIn = el('input', { type: 'datetime-local', value: toLocalInput(t.open_at) });
    const closeIn = el('input', { type: 'datetime-local', value: toLocalInput(t.close_at) });
    const sched = el('div', { class: 'schedule', hidden: true },
      el('label', {}, 'เปิด ', openIn), el('label', {}, 'ปิด ', closeIn),
      el('button', {
        class: 'small primary',
        onclick: (e) => setStatus(t, {
          status: 'open',
          open_at: openIn.value ? new Date(openIn.value).getTime() : '',
          close_at: closeIn.value ? new Date(closeIn.value).getTime() : '',
        }, e.target),
      }, 'บันทึกเวลา'),
      el('span', { class: 'muted small' }, 'เว้นว่าง = ไม่กำหนด'));
    const btn = (label, params, cls = '') => el('button', { class: 'small ' + cls, onclick: (e) => setStatus(t, params, e.target) }, label);
    const clsEdit = hasClasses() && classes.length ? taskClassEditor(t, classes, replaceTask) : null;
    return [
      el('tr', {},
        el('td', {}, el('div', { class: 'cell-title' }, t.title),
          el('span', { class: 'muted small' }, t.game ? `${t.id} · เกม ${t.levels} ด่าน + ด่านลับ` : `${t.id} · ${t.questions} ข้อ · ${t.points} คะแนน${t.time_limit_min ? ` · ${t.time_limit_min} นาที` : ''}`),
          hasClasses() && classes.length ? el('div', { class: 'muted small' }, 'ห้อง: ' + (t.classes && t.classes.length ? t.classes.join(', ') : 'ทุกห้อง')) : null,
          t.type === 'exercise' && !t.game ? el('div', { class: 'muted small' }, t.show_solution ? 'นักเรียนเห็นเฉลยอยู่' : 'ซ่อนเฉลยจากนักเรียน') : null,
          t.type === 'exam' && t.ends_at && t.state === 'open' ? el('div', { class: 'muted small' }, `จับเวลาตั้งแต่เปิดสอบ · หมดเวลา ${fmtTime(t.ends_at)}`) : null),
        el('td', {}, stateBadge(t)),
        el('td', {}, String(t.submitted)),
        el('td', { class: 'actions' },
          t.state !== 'open'
            ? btn('เปิดเลย', Object.assign({ status: 'open', open_at: '' }, t.close_at && t.close_at <= Date.now() ? { close_at: '' } : {}), 'primary')
            : null,
          t.state !== 'locked' ? btn('ล็อก', { status: 'locked' }) : null,
          t.state === 'open' ? btn('ปิดรับ', { status: 'closed' }) : null,
          t.type === 'exercise' && !t.game
            ? btn(t.show_solution ? 'ซ่อนเฉลย' : 'แสดงเฉลย', { show_solution: !t.show_solution }, t.show_solution ? 'on' : '')
            : null,
          el('button', { class: 'small', onclick: () => { sched.hidden = !sched.hidden; } }, 'ตั้งเวลา'),
          clsEdit ? el('button', { class: 'small', onclick: () => { clsEdit.hidden = !clsEdit.hidden; } }, 'ห้อง') : null,
          el('a', { class: 'btn small', href: t.game ? '#/games' : `#/task/${encodeURIComponent(t.id)}` }, t.game ? 'ลองเล่น' : 'Preview'),
          t.game
            ? el('a', { class: 'btn small primary', href: `#/teacher/game/${encodeURIComponent(t.game)}` }, 'ประวัตินักเรียน')
            : el('a', { class: 'btn small', href: `#/teacher/task/${encodeURIComponent(t.id)}` }, 'งานที่ส่ง'))),
      el('tr', { class: 'sched-row' }, el('td', { colspan: 4 }, sched)),
      clsEdit ? el('tr', { class: 'sched-row' }, el('td', { colspan: 4 }, clsEdit)) : null,
    ].filter(Boolean);
  });

  const what = type === 'exam' ? 'Quiz' : 'Exercise';
  show(seq, teacherShell(classes,
    el('h1', { class: 'page-title' }, cls || 'Teacher Dashboard'),
    teacherTabs(type),
    el('div', { class: 'toolbar-row' },
      hasClasses() && data.classroom ? el('button', { class: 'btn-brand', onclick: classroomDialog }, 'ดึงรายชื่อจาก Classroom') : null,
      data.sheetUrl ? el('a', { class: 'btn', href: data.sheetUrl, target: '_blank', rel: 'noopener' }, dataStoreName(data) + ' (แก้โจทย์ / รายชื่อ)') : null,
      API.DEMO ? el('button', {
        onclick: () => {
          if (!confirm('ล้างข้อมูลทดลองทั้งหมด (งานที่ส่ง, สถานะ) แล้วเริ่มใหม่?')) return;
          API.resetDemo();
          route();
        },
      }, 'รีเซ็ตข้อมูลทดลอง') : null,
      el('button', { onclick: () => route() }, '↻ รีเฟรช')),
    list.length ? el('div', { class: 'table-wrap' }, el('table', { class: 'admin' },
      el('thead', {}, el('tr', {}, el('th', {}, what), el('th', {}, 'สถานะ'), el('th', {}, cls ? `ส่งแล้ว (${cls})` : 'ส่งแล้ว (คน)'), el('th', {}, ''))),
      el('tbody', {}, rows.flat())))
      : el('div', { class: 'card empty' }, `ยังไม่มี ${what} — เพิ่มแถวในชีต Tasks โดยใส่ type = ${type}`),
    el('details', { class: 'help' }, el('summary', {}, 'วิธีเพิ่ม/แก้โจทย์'),
      el('div', {
        html: renderMarkdown(
          (isSupabase(data)
            ? 'แก้ใน Supabase Table Editor (ปุ่ม "เปิดตารางข้อมูล" ด้านบน) — ชื่อตารางเป็นตัวพิมพ์เล็ก: `tasks`, `questions`, `tests`, `students` คอลัมน์เหมือนเดิมทุกอย่าง แก้แล้วกด Save ในหน้านั้น:\n\n'
            : 'แก้ใน Google Sheet ได้เลย (โหมดทดลองแก้ไม่ได้):\n\n') +
          '- **Tasks** — หนึ่งแถวต่อหนึ่งงาน: `id` (ห้ามซ้ำ), `type` = `exercise` หรือ `exam`, `title`, `description`, `status` = `open` / `locked` / `closed`, `open_at` / `close_at` (วันเวลา), `time_limit_min` (นาที สำหรับสอบ), `order` (ลำดับ)\n' +
          '- **Questions** — โจทย์แต่ละข้อ: `task_id`, `q` (ข้อที่), `title`, `prompt` (Markdown), `starter` (โค้ดเริ่มต้น), `solution` (เฉลย แสดงหลังปิด), `points`\n' +
          '- **Tests** — test case: `task_id`, `q`, `input` (หนึ่งบรรทัดต่อหนึ่ง `input()`), `expected` (ผลลัพธ์ที่ถูก), `hidden` (TRUE = ซ่อนจากนักเรียน)\n' +
          '- **Students** — รายชื่อนักเรียน (ถ้าใส่ จะเข้าได้เฉพาะอีเมลในรายชื่อ)\n\n' +
          'การตรวจ: เทียบผลที่ `print` ออกมากับ `expected` (ไม่สนช่องว่างท้ายบรรทัด) ข้อความใน `input("...")` ไม่นับเป็นผลลัพธ์\n\n' +
          'ข้อแบบเลือกตอบ: ใส่ตัวเลือกบรรทัดละ 1 ตัวในคอลัมน์ `choices` ของชีต Questions และใส่คำตอบที่ถูก (เช่น `a`) ใน `answer` — เว้นว่าง = ตอบข้อใดก็ได้คะแนน'),
      }))));
}

/* Story game: every student's progress, and one student's attempts (code, answers) when the row is opened. */
const GAME_EVENT = { submit: 'ส่งโค้ด', answer: 'ตอบ', win: 'ผ่านด่าน' };
const gameLevelName = (k) => (k === 7 ? 'ด่านลับ' : `ด่าน ${k}`);

async function gameHistoryPage(seq, game) {
  if (!teacherOnly(seq)) return;
  const cls = hasClasses() ? chosenClass() : '';
  const data = await API.call('gameHistory', cls ? { game, class: cls } : { game });
  const title = (data.task && data.task.title) || game;
  const list = data.students;
  const played = list.filter((st) => st.started);
  const finished = list.filter((st) => st.passed >= data.main.length);
  const search = el('input', { type: 'search', placeholder: 'ค้นหาชื่อหรือเลขที่', 'aria-label': 'ค้นหานักเรียน' });
  const onlyPlayed = el('input', { type: 'checkbox' });

  const levelDots = (st) => el('div', { class: 'game-dots' }, data.levels.map((k) => el('span', {
    class: 'game-dot' + (st.done.includes(k) ? ' on' : '') + (k === st.current ? ' now' : '') + (data.main.includes(k) ? '' : ' secret'),
    title: `${gameLevelName(k)}: ${st.done.includes(k) ? 'ผ่านแล้ว' : k === st.current ? 'กำลังเล่น' : 'ยังไม่ผ่าน'}`,
  }, k === 7 ? '★' : String(k))));

  async function openLog(st, cell) {
    cell.replaceChildren(el('div', { class: 'skeleton skeleton-line' }));
    try {
      const log = await API.call('gameLog', { game, email: st.email });
      if (!log.events.length) return cell.replaceChildren(el('p', { class: 'muted' }, 'ยังไม่มีประวัติการเล่น'));
      const byLevel = {};
      log.events.forEach((e) => { (byLevel[e.level] = byLevel[e.level] || []).push(e); });
      cell.replaceChildren(
        el('div', { class: 'game-summary' }, data.levels.filter((k) => byLevel[k]).map((k) => {
          const evs = byLevel[k];
          const tries = evs.filter((e) => e.event !== 'win').length;
          const win = evs.filter((e) => e.event === 'win').pop();
          return el('span', { class: 'chip' + (win ? ' ok' : '') }, `${gameLevelName(k)}: ลอง ${tries} ครั้ง${win ? ' · ผ่าน ' + fmtTime(win.time) : ''}`);
        })),
        el('table', { class: 'table game-log' },
          el('thead', {}, el('tr', {}, el('th', {}, 'เวลา'), el('th', {}, 'ด่าน'), el('th', {}, 'ทำอะไร'), el('th', {}, 'ผล'), el('th', {}, 'รายละเอียด'))),
          el('tbody', {}, log.events.map((e) => el('tr', { class: e.event === 'win' ? 'win' : '' },
            el('td', { class: 'nowrap' }, fmtTime(e.time)),
            el('td', { class: 'nowrap' }, gameLevelName(e.level)),
            el('td', {}, GAME_EVENT[e.event] || e.event),
            el('td', {}, e.event === 'win' ? el('span', { class: 'chip ok' }, 'ผ่าน') : el('span', { class: 'chip ' + (e.ok ? 'ok' : 'bad') }, e.ok ? 'ถูก' : 'ไม่ถูก')),
            el('td', {}, e.event === 'win' ? '' : e.detail,
              e.code ? el('details', { class: 'game-code' }, el('summary', {}, 'ดูโค้ด'), el('pre', {}, e.code)) : null))))));
    } catch (err) {
      cell.replaceChildren(el('div', { class: 'alert warn' }, err.message));
    }
  }

  const tbody = el('tbody');
  function draw() {
    const q = search.value.trim().toLowerCase();
    tbody.replaceChildren(...list.filter((st) => (!onlyPlayed.checked || st.started) &&
      (!q || `${st.name} ${st.number} ${st.email} ${st.hero}`.toLowerCase().includes(q))).flatMap((st) => {
      const detailCell = el('td', { colspan: 7 });
      const detailRow = el('tr', { class: 'game-detail', hidden: true }, detailCell);
      const toggle = el('button', { class: 'small ghost', disabled: !st.started, 'aria-expanded': 'false' }, 'ดูประวัติ');
      toggle.onclick = () => {
        detailRow.hidden = !detailRow.hidden;
        toggle.setAttribute('aria-expanded', String(!detailRow.hidden));
        toggle.textContent = detailRow.hidden ? 'ดูประวัติ' : 'ซ่อน';
        if (!detailRow.hidden && !detailCell.childNodes.length) openLog(st, detailCell);
      };
      return [
        el('tr', {},
          el('td', {}, st.number || ''),
          el('td', {}, el('div', { class: 'cell-title' }, st.name || st.email), el('div', { class: 'muted small' }, [st['class'], st.hero ? `ตัวละคร: ${st.hero}` : ''].filter(Boolean).join(' · '))),
          el('td', {}, st.started ? levelDots(st) : el('span', { class: 'muted small' }, 'ยังไม่เริ่ม')),
          el('td', {}, st.started ? `${st.passed}/${data.main.length}` : '-'),
          el('td', {}, st.started ? String(st.attempts) : '-'),
          el('td', { class: 'nowrap' }, st.updated ? fmtTime(st.updated) : '-'),
          el('td', {}, toggle)),
        detailRow,
      ];
    }));
  }
  search.addEventListener('input', draw);
  onlyPlayed.addEventListener('change', draw);
  draw();

  show(seq, teacherShell(data.classes,
    el('a', { class: 'back', href: '#/teacher' }, '← Exercises'),
    el('h1', { class: 'page-title' }, `${title}${cls ? ' · ' + cls : ''}`),
    el('p', { class: 'muted' }, `เริ่มเล่นแล้ว ${played.length}/${list.length} คน · ผ่านครบ ${data.main.length} ด่าน ${finished.length} คน · ผ่านด่านลับ ${list.filter((st) => st.done.includes(7)).length} คน`),
    el('div', { class: 'toolbar-row' }, search,
      el('label', { class: 'check' }, onlyPlayed, 'เฉพาะคนที่เริ่มเล่นแล้ว'),
      el('button', { onclick: () => route() }, '↻ รีเฟรช')),
    el('div', { class: 'table-wrap' }, el('table', { class: 'admin game-table' },
      el('thead', {}, el('tr', {}, el('th', {}, 'เลขที่'), el('th', {}, 'ชื่อ'), el('th', {}, 'ด่าน'), el('th', {}, 'ผ่าน'), el('th', {}, 'จำนวนครั้งที่ลอง'), el('th', {}, 'เล่นล่าสุด'), el('th', {}, ''))),
      tbody)),
    el('p', { class: 'muted small' }, 'วงสีเขียว = ผ่านแล้ว · วงที่มีกรอบ = ด่านที่กำลังเล่น · ★ = ด่านลับ · "จำนวนครั้งที่ลอง" นับทุกครั้งที่ส่งโค้ดหรือตอบ')));
}

/* Where the teacher edits tasks and rosters: the Google Sheet, or Supabase's Table Editor. */
function isSupabase(data) { return /supabase\.(com|co)\//.test(data.sheetUrl || ''); }
function dataStoreName(data) { return isSupabase(data) ? 'เปิดตารางข้อมูล (Supabase)' : 'เปิด Google Sheet'; }

async function teacherTask(seq, id) {
  if (!teacherOnly(seq)) return;
  const cls = hasClasses() ? chosenClass() : '';
  await cachedCall('taskSubmissions', cls ? { id, class: cls } : { id }, (data) => {
  const t = data.task;
  const isExam = t.type === 'exam';

  const saveScore = async (input, subId) => {
    try {
      await API.call('setScore', { subId, score: input.value });
      input.classList.add('saved');
      toast('บันทึกคะแนนแล้ว');
    } catch (err) {
      toast(err.message);
    }
  };

  const rows = data.rows.map((r) => {
    const codeRow = el('tr', { class: 'code-row', hidden: true },
      el('td', { colspan: 3 + data.questions.length + (isExam ? 3 : 1) },
        r.answers.map((a, i) => el('div', { class: 'code-view' },
          el('div', { class: 'ex-label' }, `ข้อ ${data.questions[i].q}. ${a && a.title ? a.title : data.questions[i].title}` + (a ? ` · ส่ง ${fmtTime(a.time)}` : '')),
          el('pre', {}, a ? a.code || '(ว่าง)' : '(ไม่ได้ส่ง)')))));
    const st = r.student;
    return [
      el('tr', {},
        el('td', {}, st.number || ''),
        el('td', {}, el('div', {}, st.name || st.email), el('div', { class: 'muted small' }, [st['class'], st.email].filter(Boolean).join(' · '))),
        ...r.answers.map((a) => {
          if (!a) return el('td', { class: 'muted' }, '–');
          const input = el('input', {
            type: 'number', step: 'any', class: 'score-input',
            value: a.teacher_score != null ? a.teacher_score : '', placeholder: fmtScore(a.auto_score),
            title: 'เว้นว่าง = ใช้คะแนนอัตโนมัติ',
          });
          input.addEventListener('change', () => saveScore(input, a.id));
          return el('td', {}, input, el('div', { class: 'muted small' }, `ผ่าน ${a.passed}/${a.total}`));
        }),
        el('td', { class: 'total' }, fmtScore(r.total)),
        isExam ? el('td', {}, r.session ? (r.session.submitted_at ? 'ส่งแล้ว ' + fmtTime(r.session.submitted_at) : 'กำลังทำ') : '–') : null,
        isExam ? el('td', { class: r.session && r.session.tab_switches ? 'warn' : '' }, r.session ? String(r.session.tab_switches) : '–') : null,
        el('td', {}, r.attempts ? el('button', { class: 'small', onclick: () => { codeRow.hidden = !codeRow.hidden; } }, 'ดูโค้ด') : null)),
      codeRow,
    ];
  });

  show(seq, teacherShell(data.classes,
    el('a', { class: 'back', href: isExam ? '#/teacher/quizzes' : '#/teacher' }, '← ' + (isExam ? 'Quizzes' : 'Exercises')),
    el('h1', { class: 'page-title' }, t.title),
    el('div', { class: 'task-meta' }, stateBadge(t), ` ${t.questions} ข้อ · ${t.points} คะแนน`, cls ? ` · ห้อง ${cls}` : ''),
    statsRow(data),
    el('p', { class: 'muted small' }, 'ช่องคะแนน: เว้นว่างไว้ = ใช้คะแนนที่ตรวจอัตโนมัติ (ตัวเลขจาง) พิมพ์ตัวเลขเพื่อแก้คะแนน'),
    el('div', { class: 'table-wrap' }, el('table', { class: 'admin subs' },
      el('thead', {}, el('tr', {},
        el('th', {}, 'เลขที่'), el('th', {}, 'นักเรียน'),
        ...data.questions.map((q) => el('th', {}, `ข้อ ${q.q} (${q.points})`)),
        el('th', {}, 'รวม'),
        isExam ? el('th', {}, 'ส่งข้อสอบ') : null,
        isExam ? el('th', {}, 'ออกนอกหน้า') : null,
        el('th', {}, ''))),
      el('tbody', {}, rows.flat()))),
    data.rows.length ? null : el('p', { class: 'muted' }, 'ยังไม่มีนักเรียน')));
  });
}

/* Summary for one task: who sent, average, and how many got each question fully right. */
function statsRow(data) {
  const n = data.rows.length;
  if (!n) return null;
  const sent = data.rows.filter((r) => r.attempts || r.answers.some(Boolean)).length;
  const avg = sent ? data.rows.filter((r) => r.answers.some(Boolean)).reduce((s, r) => s + (r.total || 0), 0) / sent : 0;
  const stat = (label, value, sub, pct) => el('div', { class: 'stat' }, el('div', { class: 'label' }, label), el('div', { class: 'value' }, value),
    sub ? el('div', { class: 'sub' }, sub) : null,
    pct != null ? el('div', { class: 'bar-mini' + (pct < 50 ? ' low' : pct < 80 ? ' mid' : '') }, el('i', { style: `width:${pct}%` })) : null);
  return el('div', { class: 'stat-grid' },
    stat('ส่งแล้ว', `${sent}/${n}`, 'คน', Math.round((sent / n) * 100)),
    stat('คะแนนเฉลี่ย (คนที่ส่ง)', fmtScore(avg), `เต็ม ${data.task.points}`, data.task.points ? Math.round((avg / data.task.points) * 100) : null),
    ...data.questions.map((q, i) => {
      const tried = data.rows.filter((r) => r.answers[i]);
      const full = tried.filter((r) => r.answers[i].passed === r.answers[i].total).length;
      return stat(`ข้อ ${q.q} ผ่านทุกเคส`, `${full}/${tried.length}`, q.title, tried.length ? Math.round((full / tried.length) * 100) : 0);
    }));
}

async function studentsPage(seq) {
  if (!teacherOnly(seq)) return;
  const cls = chosenClass();
  await cachedCall('roster', cls ? { class: cls } : {}, (data) => {
  show(seq, teacherShell(data.classes,
    el('h1', { class: 'page-title' }, cls || 'Teacher Dashboard'),
    teacherTabs('students'),
    el('div', { class: 'toolbar-row' },
      data.classroom ? el('button', { class: 'btn-brand', onclick: classroomDialog }, 'ดึงรายชื่อจาก Classroom') : null,
      el('span', { class: 'muted small' }, `${data.students.length} คน · แก้เลขที่/ชื่อได้ในชีต Students`)),
    data.students.length
      ? el('div', { class: 'table-wrap' }, el('table', { class: 'admin' },
        el('thead', {}, el('tr', {}, el('th', {}, 'เลขที่'), el('th', {}, 'ชื่อ'), el('th', {}, 'ห้อง'), el('th', {}, 'อีเมล'))),
        el('tbody', {}, data.students.map((st) => el('tr', {},
          el('td', { class: 'num' }, st.number || el('span', { class: 'chip warn' }, 'ยังไม่กรอก')),
          el('td', {}, st.name || '–'),
          el('td', {}, st.classes.length ? st.classes.map((c) => el('span', { class: 'chip', style: 'margin-right:4px' }, c)) : el('span', { class: 'muted' }, '–')),
          el('td', { class: 'muted small' }, st.email))))))
      : el('div', { class: 'card empty' },
        data.classroom ? 'ยังไม่มีรายชื่อ — กด "ดึงรายชื่อจาก Classroom"' : 'ยังไม่มีรายชื่อ — ใส่ในชีต Students หรือเปิดใช้ Classroom API')));
  });
}

async function gradebookPage(seq) {
  if (!teacherOnly(seq)) return;
  const cls = hasClasses() ? chosenClass() : '';
  await cachedCall('gradebook', cls ? { class: cls } : {}, (data) => {
  data.tasks = data.tasks.filter((t) => t.type !== 'exam').concat(data.tasks.filter((t) => t.type === 'exam'));
  const totalOf = (r) => data.tasks.reduce((s, t) => s + (r.scores[t.id] || 0), 0);
  const maxTotal = data.tasks.reduce((s, t) => s + t.points, 0);

  const exportCsv = () => {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [['เลขที่', 'ชื่อ', 'ห้อง', 'อีเมล', ...data.tasks.map((t) => `${t.title} (${t.points})`), `รวม (${maxTotal})`].map(esc).join(',')];
    for (const r of data.rows) {
      const s = r.student;
      lines.push([s.number, s.name, s['class'], s.email, ...data.tasks.map((t) => r.scores[t.id] ?? ''), totalOf(r)].map(esc).join(','));
    }
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = el('a', { href: URL.createObjectURL(blob), download: `คะแนน${cls ? '-' + cls.replace(/[\\/:*?"<>|]/g, '-') : ''}.csv` });
    document.body.append(a);
    a.click();
    a.remove();
  };

  show(seq, teacherShell(data.classes,
    el('h1', { class: 'page-title' }, cls || 'Teacher Dashboard'),
    teacherTabs('grades'),
    el('div', { class: 'toolbar-row' }, el('button', { onclick: exportCsv }, `ดาวน์โหลด CSV${cls ? ' — ' + cls : ''} (เปิดด้วย Excel ได้)`)),
    el('div', { class: 'table-wrap' }, el('table', { class: 'admin grades' },
      el('thead', {}, el('tr', {},
        el('th', {}, 'เลขที่'), el('th', {}, 'นักเรียน'),
        ...data.tasks.map((t) => el('th', {}, el('a', { href: `#/teacher/task/${encodeURIComponent(t.id)}` }, t.title), el('div', { class: 'muted small' }, `${t.points} คะแนน`))),
        el('th', {}, `รวม (${maxTotal})`))),
      el('tbody', {}, data.rows.map((r) => el('tr', {},
        el('td', {}, r.student.number || ''),
        el('td', {}, el('div', {}, r.student.name || r.student.email), el('div', { class: 'muted small' }, r.student['class'] || '')),
        ...data.tasks.map((t) => el('td', { class: r.scores[t.id] == null ? 'muted' : '' }, fmtScore(r.scores[t.id]))),
        el('td', { class: 'total' }, fmtScore(totalOf(r)))))))),
    data.rows.length ? null : el('p', { class: 'muted' }, 'ยังไม่มีนักเรียน')));
  });
}

/* ---------------------------------------------------------------- init */

window.addEventListener('hashchange', route);
renderHeader();
route();
resumeExam();
refreshMe();
