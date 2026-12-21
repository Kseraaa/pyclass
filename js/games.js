'use strict';

/* Story game (#/games): a short adventure about functions, one idea per level.
   1 snow mountain  — turn repeated code into a function (write code)
   2 robot bridge   — paint parameters and arguments (click words)
   3 hungry gate    — return vs print (write code)
   4 snack machine  — default values (predict + fill in)
   5 amnesia cave   — local variables (step through + predict)
   6 boss           — write a whole function (write code)
   7 secret vault   — two functions working together (write code), opens after level 6
   It is the exercise "Adventure Function" (a Tasks row with game = adventure). Levels open one at a time.
   Progress (character, passed levels, code drafts) and every attempt are saved on the server through
   gameLoad / gameSave, so a student can carry on from any computer and the teacher can see the history.
   This browser keeps a copy (localStorage) and the attempts not sent yet, in case the network drops.
   Uses el/show/store/toast/route/user/ensurePy/makeEditor/makeConsole/runInConsole/Py/API from the site. */

const StoryGame = (function () {
  const GAME = 'adventure';
  const PREV = { 1: 0, 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6 }; // level that must be passed first (same as core.js)
  const me = () => (typeof user === 'function' && user()) || null;
  const KEY = () => 'pyclass-game-story:' + ((me() && me().email) || 'guest');
  const blank = () => ({ hero: null, name: '', done: {}, drafts: {}, queue: [], dirty: false });
  const load = () => Object.assign(blank(), store(KEY()) || {});
  // Saves here at once and on the server a moment later (several changes go in one request).
  const save = (s) => { s.dirty = true; store(KEY(), s); schedule(1500); };
  let loadedFor = null; // email whose progress came from the server in this visit
  let curLevel = 0; // level on screen, for logging answers
  let timer = null;
  let pushing = null;
  let warned = false;

  // Fetches progress from the server once per visit. Unsent changes in this browser win over the
  // server's character and drafts; passed levels always come from the server.
  async function ensureLoaded() {
    const email = me().email;
    if (loadedFor === email) return;
    const data = await API.call('gameLoad', { game: GAME });
    const local = load();
    const st = data.state || {};
    const s = blank();
    s.done = data.done || {};
    if (local.dirty || local.queue.length) {
      Object.assign(s, { hero: local.hero, name: local.name, drafts: local.drafts || {}, queue: local.queue, dirty: true });
    } else {
      Object.assign(s, { hero: st.hero || null, name: st.name || '', drafts: st.drafts || {} });
    }
    store(KEY(), s);
    loadedFor = email;
    if (s.dirty) schedule(0);
  }

  function schedule(ms) {
    clearTimeout(timer);
    timer = setTimeout(push, ms);
  }
  // Sends the character, drafts and waiting attempts. Attempts stay queued until the server has them.
  async function push() {
    clearTimeout(timer);
    if (pushing) return pushing.then(() => push());
    const s = load();
    if (!me() || (!s.dirty && !s.queue.length)) return;
    const events = s.queue.slice(0, 20);
    pushing = API.call('gameSave', { game: GAME, state: { hero: s.hero, name: s.name, drafts: s.drafts }, events })
      .then((res) => {
        const now = load();
        now.queue = now.queue.slice(events.length);
        now.done = res.done || now.done;
        now.dirty = false;
        store(KEY(), now);
        warned = false;
        if (now.queue.length) schedule(0);
      })
      .catch((err) => {
        if (!warned) toast('บันทึกความคืบหน้าไม่สำเร็จ จะลองใหม่อัตโนมัติ (' + err.message + ')');
        warned = true;
        schedule(10000);
      })
      .finally(() => { pushing = null; });
    return pushing;
  }
  // One attempt for the teacher's history: event = submit (code) | answer (choice) | win.
  function track(level, event, ok, detail, code) {
    const s = load();
    s.queue.push({ level, event, ok: !!ok, detail: String(detail || '').slice(0, 500), code: code || '' });
    store(KEY(), s);
    schedule(300);
  }
  const isTeacherUser = () => !!(me() && me().role === 'teacher');
  const levelOpen = (s, n) => isTeacherUser() || !PREV[n] || !!s.done[PREV[n]];
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

  // First name of the signed-in account, without a Thai title; used as the name placeholder.
  function defaultName() {
    const u = typeof user === 'function' ? user() : null;
    let n = ((u && u.name) || '').trim();
    if (n.includes('@')) n = n.split('@')[0];
    n = n.replace(/^(นางสาว|นาย|นาง|เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.)\s*/, '');
    return n.split(/\s+/)[0] || 'นักผจญภัย';
  }
  const heroName = (s) => s.name || defaultName();

  const LOOKS = {
    boy: { label: 'ผมสั้น', coat: '#3b6fd8', hair: 'M32 54 Q30 22 60 21 Q90 22 88 54 Q84 38 70 36 Q58 42 44 38 Q36 42 32 54Z' },
    girl: { label: 'ผมยาว', coat: '#d9467a', hair: 'M29 58 Q26 19 60 19 Q94 19 91 58 L94 96 Q84 90 84 62 Q82 40 62 37 Q42 40 36 62 Q36 90 26 96Z' },
  };

  // Drawn character; the parent's class (cold / warm) changes face and colours in CSS.
  function heroSvg(kind, name) {
    const h = LOOKS[kind] || LOOKS.boy;
    return `<svg viewBox="0 0 120 170" role="img" aria-label="ตัวละคร ${esc(name)}">
      <rect x="40" y="132" width="14" height="30" rx="6" fill="#33415c"/><rect x="66" y="132" width="14" height="30" rx="6" fill="#33415c"/>
      <rect x="28" y="84" width="64" height="58" rx="22" fill="${h.coat}"/>
      <rect x="18" y="92" width="14" height="40" rx="7" fill="${h.coat}"/><rect x="88" y="92" width="14" height="40" rx="7" fill="${h.coat}"/>
      <rect x="38" y="80" width="44" height="12" rx="6" fill="#f4b400"/><rect x="66" y="86" width="10" height="24" rx="4" fill="#e0a200"/>
      <circle cx="60" cy="56" r="28" fill="#f2c9a0"/>
      <path d="${h.hair}" fill="#3a2a1e"/>
      <circle cx="50" cy="58" r="3.2" fill="#222"/><circle cx="70" cy="58" r="3.2" fill="#222"/>
      <circle class="cheek" cx="43" cy="67" r="5"/><circle class="cheek" cx="77" cy="67" r="5"/>
      <path class="mouth-cold" d="M51 72 l3 -2 l3 2 l3 -2 l3 2 l3 -2" fill="none" stroke="#5a3a2a" stroke-width="2" stroke-linecap="round"/>
      <path class="mouth-warm" d="M50 70 Q60 80 70 70" fill="none" stroke="#5a3a2a" stroke-width="2.4" stroke-linecap="round"/>
    </svg>`;
  }

  function robotSvg(boss) {
    const [head, body, eye] = boss ? ['#f87171', '#b91c1c', '#fde047'] : ['#94a3b8', '#64748b', '#38bdf8'];
    return `<svg viewBox="0 0 120 170" role="img" aria-label="${boss ? 'หุ่นยนต์ยักษ์' : 'หุ่นยนต์เฝ้าสะพาน'}">
      <line x1="60" y1="10" x2="60" y2="26" stroke="#64748b" stroke-width="3"/><circle cx="60" cy="9" r="5" fill="#f59e0b"/>
      <rect x="26" y="26" width="68" height="52" rx="14" fill="${head}"/>
      <rect x="36" y="38" width="48" height="24" rx="8" fill="#0f172a"/>
      <circle class="eye" cx="50" cy="50" r="5" fill="${eye}"/><circle class="eye" cx="70" cy="50" r="5" fill="${eye}"/>
      ${boss ? '<path d="M40 36 L54 42 M80 36 L66 42" stroke="#0f172a" stroke-width="4" stroke-linecap="round"/>' : ''}
      <rect x="32" y="84" width="56" height="54" rx="12" fill="${body}"/>
      <rect x="46" y="96" width="28" height="16" rx="4" fill="#cbd5e1"/>
      <rect x="16" y="90" width="12" height="38" rx="6" fill="${head}"/><rect x="92" y="90" width="12" height="38" rx="6" fill="${head}"/>
      <rect x="40" y="138" width="14" height="24" rx="5" fill="#475569"/><rect x="66" y="138" width="14" height="24" rx="5" fill="#475569"/>
    </svg>`;
  }

  const spiritSvg = () => `<svg viewBox="0 0 120 170" role="img" aria-label="วิญญาณถ้ำ">
      <path d="M22 150 Q20 40 60 36 Q100 40 98 150 L86 138 L74 150 L60 138 L46 150 L34 138Z" fill="#e0e7ff" opacity=".9"/>
      <circle class="eye" cx="48" cy="84" r="6" fill="#312e81"/><circle class="eye" cx="72" cy="84" r="6" fill="#312e81"/>
      <ellipse cx="60" cy="106" rx="8" ry="6" fill="#312e81"/>
    </svg>`;

  /* ---------------------------------------------------------------- shared page parts */

  // The picture at the top: hero on the left, someone or something on the right, one speech bubble.
  function stage(s, { cls = '', mood = 'warm', npc = null, npcName = '', badge = '', extra = null } = {}) {
    const name = heroName(s);
    const hero = el('div', { class: 'hero ' + mood, html: heroSvg(s.hero, name) });
    const say = el('div', { class: 'story-say', 'aria-live': 'polite' });
    const tag = el('div', { class: 'story-thermo' }, badge);
    const scene = el('div', { class: 'story-scene ' + cls }, el('div', { class: 'story-fx', 'aria-hidden': 'true' }), tag, hero, say, npc, extra);
    const talk = (who, text) => {
      say.classList.toggle('from-right', who !== name); // the bubble tail points at whoever speaks
      say.replaceChildren(el('b', {}, who + ': '), text);
    };
    return {
      scene, hero, name, talk,
      me: (t) => talk(name, t),
      npc: (t) => talk(npcName, t),
      badge: (t) => { tag.textContent = t; },
      shake: () => { hero.classList.remove('shiver-hard'); void hero.offsetWidth; hero.classList.add('shiver-hard'); },
    };
  }

  const stepHead = (n, title) => el('div', { class: 'story-step' }, el('span', { class: 'story-step-no' }, String(n)), typeof title === 'string' ? el('h2', {}, title) : title);
  const brief = (...kids) => el('section', { class: 'card story-brief' }, stepHead(1, 'โจทย์'), ...kids);
  const head = (n, title, mission) => el('div', { class: 'page-head' },
    el('h1', { class: 'page-title' }, `ด่าน ${n}: ${title}`), el('p', { class: 'muted' }, 'ภารกิจ: ' + mission));
  const goals = (title, items) => el('div', {}, el('h3', {}, title), el('ul', { class: 'story-goals' }, items.map((t) => el('li', {}, t))));

  // "You got an item" card; also links to the next level.
  function itemCard(n, ico, title, desc, hidden, extra) {
    return el('div', { class: 'story-item', hidden },
      el('div', { class: 'story-item-ico ' + ico, 'aria-hidden': 'true' }),
      el('div', { class: 'story-item-text' }, el('strong', {}, title), el('div', { class: 'muted small' }, desc)),
      extra || null,
      LEVELS[n + 1] ? el('a', { class: 'btn btn-brand', href: `#/games/${n + 1}` }, String(n + 1) === SECRET ? 'มีทางลับเปิดออก…' : `ไปด่าน ${n + 1}`) : null);
  }

  function markDone(n) {
    const s = load();
    s.done[n] = true;
    store(KEY(), s);
    track(n, 'win', true, 'ผ่านด่าน');
  }

  // Level links + change hero, under every level.
  function foot(n) {
    const s = load();
    return el('div', { class: 'story-foot' },
      el('a', { class: 'btn small ghost', href: '#/games/hero' }, 'เปลี่ยนตัวละคร'),
      el('nav', { class: 'story-levels', 'aria-label': 'ด่าน' }, Object.keys(LEVELS).filter((k) => k !== SECRET || s.done[6] || n === 7).map((k) => {
        const label = k === SECRET ? 'ด่านลับ' : `ด่าน ${k}`;
        if (!levelOpen(s, Number(k))) {
          return el('span', { class: 'story-level locked', title: `ผ่านด่าน ${PREV[k]} ก่อน` }, label);
        }
        return el('a', { href: `#/games/${k}`, class: 'story-level' + (k === SECRET ? ' secret' : '') + (Number(k) === n ? ' current' : '') + (s.done[k] ? ' done' : ''), 'aria-current': Number(k) === n ? 'page' : null }, label);
      })));
  }

  // A multiple-choice question. options: [{ text | code, ok, why }]. onRight runs once the right one is picked.
  function choice(prompt, options, onRight) {
    const why = el('div', { 'aria-live': 'polite' });
    const btns = options.map((o) => {
      const b = el('button', { type: 'button', class: 'story-opt' + (o.code ? ' code' : '') }, o.code ? el('pre', {}, o.code) : o.text);
      b.onclick = () => {
        const q = (typeof prompt === 'string' ? prompt : prompt.textContent || '').trim();
        track(curLevel, 'answer', o.ok, `${q} → ${o.code || o.text}`);
        if (o.ok) {
          btns.forEach((x) => { x.disabled = true; });
          b.classList.add('right');
          why.replaceChildren(el('div', { class: 'alert story-good' }, 'ถูกต้อง ', o.why));
          onRight();
        } else {
          b.classList.add('wrong');
          why.replaceChildren(el('div', { class: 'alert story-hint' }, 'ยังไม่ใช่ ', o.why));
        }
      };
      return b;
    });
    return el('div', { class: 'story-choice' }, el('div', { class: 'story-q' }, prompt), el('div', { class: 'story-opts' + (options.some((o) => o.code) ? ' code' : '') }, btns), why);
  }

  /* ------------------------------------------------------------ code levels (1, 3, 6) */

  const pyStr = (t) => JSON.stringify(JSON.stringify(t));
  // Indents a Python snippet to sit inside the checker's blocks (an empty snippet becomes pass).
  const indent = (code, n = 4) => (code && code.trim() ? code.replace(/^\s*\n/, '').replace(/\s+$/, '') : 'pass')
    .split('\n').map((l) => ' '.repeat(n) + l).join('\n');

  // Runs the student's code with the level's helpers and inspects it; prints one marked JSON line.
  // pyExtra sees tree/fns/r; pyAfter sees g (the program's variables) and r.
  const checker = (src, cfg) => `
import ast, io, json, contextlib
src = json.loads(${pyStr(src)})
r = {}
try:
    tree = ast.parse(src)
except SyntaxError as e:
    r['syntax'] = f'บรรทัด {e.lineno}: {e.msg}'
else:
    fns = [n for n in ast.walk(tree) if isinstance(n, ast.FunctionDef)]
    def _info(f):
        body = list(ast.walk(f))
        return {'name': f.name, 'args': [a.arg for a in f.args.args], 'defaults': [ast.unparse(d) for d in f.args.defaults],
                'ret': any(isinstance(x, ast.Return) and x.value is not None for x in body),
                'prints': any(isinstance(x, ast.Call) and isinstance(x.func, ast.Name) and x.func.id == 'print' for x in body)}
    r['defs'] = [_info(f) for f in fns]
${indent(cfg.pyExtra)}
    g = {'__name__': '__main__'}
    exec(json.loads(${pyStr(cfg.prelude || '')}), g)
    buf = io.StringIO()
    try:
        with contextlib.redirect_stdout(buf):
            exec(compile(tree, 'main.py', 'exec'), g)
    except Exception as e:
        r['error'] = f'{type(e).__name__}: {e}'
    r['out'] = buf.getvalue()
    with contextlib.redirect_stdout(io.StringIO()):
${indent(cfg.pyAfter, 8)}
print('@@STORY@@' + json.dumps(r, ensure_ascii=False))
`;

  // A level where the student writes code. cfg: n, title, mission, stage(passed), start(st, passed), brief(),
  // file, hints, prelude, pyExtra, pyAfter, judge(r) -> { ok, msg, who, tip }, detail(r), onFail(st, r), onWin(st, v), item
  function codeLevel(seq, s, cfg) {
    const passed = !!s.done[cfg.n];
    const st = stage(s, cfg.stage(passed));
    cfg.start(st, passed);
    const item = itemCard(cfg.n, cfg.item.ico, 'ได้รับไอเทม: ' + cfg.item.title, cfg.item.desc, !passed);

    const edWrap = el('div', { class: 'editor-wrap' });
    const outBox = el('div');
    const con = makeConsole(outBox, { panel: true });
    const runBtn = el('button', { type: 'button', class: 'btn-run small' }, '▶ Run');
    const checkBtn = el('button', { type: 'button', class: 'btn-brand' }, 'ส่งภารกิจ');
    const hintBtn = el('button', { type: 'button', class: 'ghost', hidden: true }, 'ขอคำใบ้');
    const hintBox = el('div');
    const detail = el('div');
    let hintsShown = 0;

    const BLANK = '\n'.repeat(4); // empty box that shows 5 numbered lines
    const cm = makeEditor(edWrap, (s.drafts && s.drafts[cfg.n]) || BLANK, {
      onRun: () => runBtn.click(),
      onChange: () => {
        const now = load();
        now.drafts[cfg.n] = cm.getValue().trim() ? cm.getValue() : '';
        save(now);
      },
    });
    // With helpers (like gate()), Run defines them first; errors still point at the student's own lines.
    const runnable = (src) => (cfg.prelude ? `import json as _json, linecache as _lc, traceback as _tb
${cfg.prelude}
_src = _json.loads(${pyStr(src)})
_lc.cache['main.py'] = (len(_src), None, _src.splitlines(True), 'main.py')
try:
    exec(compile(_src, 'main.py', 'exec'), globals())
except BaseException as _e:
    _t = _e.__traceback__
    while _t and _t.tb_frame.f_code.co_filename != 'main.py':
        _t = _t.tb_next
    _tb.print_exception(type(_e), _e, _t)` : src);
    runBtn.onclick = () => runInConsole(runnable(cm.getValue()), con);
    const resetBtn = el('button', { type: 'button', class: 'small ghost', onclick: () => { cm.setValue(BLANK); con.clear(); cm.focus(); cm.setCursor(0, 0); } }, '↺ Reset');

    hintBtn.onclick = () => {
      const text = cfg.hints[hintsShown];
      hintBox.append(el('div', { class: 'alert story-hint' }, el('b', {}, `คำใบ้ ${hintsShown + 1}: `), text.includes('\n') ? el('pre', {}, text) : text));
      hintsShown++;
      if (hintsShown >= cfg.hints.length) hintBtn.hidden = true;
    };

    checkBtn.onclick = async () => {
      checkBtn.disabled = true;
      checkBtn.textContent = 'กำลังตรวจ…';
      let r;
      try {
        const [res] = await Py.runTests(checker(cm.getValue(), cfg), ['']);
        const line = (res.out || '').split('\n').find((x) => x.startsWith('@@STORY@@'));
        if (!line) throw new Error(res.err || 'ตรวจไม่สำเร็จ');
        r = JSON.parse(line.slice(9));
      } catch (e) {
        if (e.code !== 'cancelled') toast(e.message);
        return;
      } finally {
        checkBtn.disabled = false;
        checkBtn.textContent = 'ส่งภารกิจ';
      }
      con.clear();
      if (r.out) con.text('out', r.out);
      if (r.error) con.text('err', r.error + '\n');
      let v;
      if (r.syntax) v = { msg: `โค้ดมีจุดที่ Python อ่านไม่ออก (${r.syntax}) ลองตรวจการเว้นวรรคกับเครื่องหมาย : ดูนะ` };
      else if (r.error) v = { msg: `รันแล้วเกิดข้อผิดพลาด: ${r.error}` };
      else v = cfg.judge(r);
      detail.replaceChildren(!r.syntax && cfg.detail ? cfg.detail(r) : '');
      track(cfg.n, 'submit', v.ok, v.ok ? 'ผ่าน' : v.msg, cm.getValue());
      if (!v.ok) {
        st.talk(v.who || st.name, v.msg);
        st.shake();
        if (cfg.onFail) cfg.onFail(st, r);
        if (hintsShown < cfg.hints.length) hintBtn.hidden = false;
        return;
      }
      markDone(cfg.n);
      item.hidden = false;
      cfg.onWin(st, v);
      item.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };

    show(seq,
      head(cfg.n, cfg.title, cfg.mission),
      st.scene,
      item,
      cfg.brief(),
      el('section', { class: 'card story-work' },
        stepHead(2, 'พิมพ์โค้ดของคุณในช่องนี้'),
        el('p', { class: 'muted small' }, 'เขียนโค้ดใหม่ทั้งหมดในกรอบด้านล่าง กด Run เพื่อลองดูผล เมื่อพร้อมแล้วกด "ส่งภารกิจ"'),
        el('div', { class: 'tryit story-editor' },
          el('div', { class: 'tryit-head' },
            el('span', { class: 'dots', 'aria-hidden': 'true' }, el('i'), el('i'), el('i')),
            el('span', {}, cfg.file), el('span', { class: 'spacer' }), resetBtn, runBtn),
          edWrap, outBox),
        el('div', { class: 'story-actions' }, checkBtn, hintBtn),
        detail,
        hintBox),
      foot(cfg.n));
    requestAnimationFrame(() => cm.refresh());
  }

  /* ---------------------------------------------------------------- character */

  function choose(seq) {
    const s = load();
    let kind = s.hero;
    const def = defaultName();
    const cards = Object.keys(LOOKS).map((k) => el('button', {
      type: 'button', class: 'story-pick-card', 'aria-pressed': k === kind ? 'true' : 'false', 'aria-label': 'ตัวละคร' + LOOKS[k].label,
      onclick: () => { kind = k; cards.forEach((c, i) => c.setAttribute('aria-pressed', Object.keys(LOOKS)[i] === k ? 'true' : 'false')); },
    }, el('div', { class: 'hero warm', html: heroSvg(k, LOOKS[k].label) }), el('span', { class: 'muted small' }, LOOKS[k].label)));
    const name = el('input', { type: 'text', class: 'story-name', id: 'storyName', maxlength: '20', autocomplete: 'off', placeholder: def, value: s.name || null });
    const go = (e) => {
      e.preventDefault();
      if (!kind) return toast('เลือกตัวละครก่อน');
      const st = load();
      st.hero = kind;
      st.name = name.value.replace(/[[\]|<>"]/g, '').trim();
      save(st);
      if (location.hash === '#/games') route(); // same address: no hashchange, so draw it ourselves
      else location.hash = '#/games';
    };
    show(seq,
      el('div', { class: 'page-head' },
        el('h1', { class: 'page-title' }, 'การผจญภัยของนักเขียนโค้ด'),
        el('p', { class: 'muted' }, 'แต่ละด่านมีปัญหาที่ต้องแก้ด้วย Python สร้างตัวละครของคุณก่อนออกเดินทาง')),
      el('form', { class: 'card story-create', onsubmit: go },
        stepHead(1, 'เลือกตัวละคร'),
        el('div', { class: 'story-pick' }, cards),
        stepHead(2, el('label', { for: 'storyName' }, el('h2', {}, 'ตั้งชื่อตัวละคร'))),
        name,
        el('div', { class: 'story-actions' }, el('button', { type: 'submit', class: 'btn-brand' }, 'เริ่มผจญภัย'))));
  }

  /* ---------------------------------------------------------------- level 1: snow mountain */

  const LEVEL1_CODE = `temp1 = 77
celsius1 = (temp1 - 32) * 5 / 9
print(celsius1)

temp2 = 95
celsius2 = (temp2 - 32) * 5 / 9
print(celsius2)

temp3 = 50
celsius3 = (temp3 - 32) * 5 / 9
print(celsius3)`;

  const level1 = (seq, s) => codeLevel(seq, s, {
    n: 1,
    title: 'ภูเขาหิมะ',
    mission: 'เปลี่ยนโค้ดที่ซ้ำกันให้เป็นฟังก์ชัน เพื่อรับไอเทมปรับอุณหภูมิ',
    file: 'thermostat.py',
    stage: (passed) => ({ cls: 'snow' + (passed ? ' warm' : ''), mood: passed ? 'warm' : 'cold', badge: passed ? 'ห้องนี้ 25 °C กำลังสบาย' : 'เทอร์โมมิเตอร์: 41 °F' }),
    start: (st, passed) => st.me(passed
      ? 'อุ่นขึ้นเยอะเลย ขอบคุณนะ! ไอเทมนี้จะช่วยเราในด่านต่อไปแน่ ๆ'
      : 'บรื๋อ… หนาวจัง เทอร์โมมิเตอร์ที่นี่บอกเป็นองศาฟาเรนไฮต์ ฉันอ่านไม่ออกเลย มีโค้ดแปลงเป็นเซลเซียสอยู่ แต่ใครก็ไม่รู้เขียนสูตรซ้ำไว้ 3 รอบ ช่วยเปลี่ยนให้เป็นฟังก์ชันที ฉันจะได้ประกอบเครื่องปรับอุณหภูมิได้'),
    brief: () => brief(
      el('p', {}, 'โค้ดนี้แปลงอุณหภูมิจาก °F เป็น °C แต่เขียนสูตรเดิมซ้ำ 3 ครั้ง ให้เขียนใหม่โดยใช้ฟังก์ชัน'),
      el('pre', { class: 'story-orig' }, LEVEL1_CODE),
      el('div', { class: 'story-brief-grid' },
        goals('ต้องทำให้ครบ', ['สร้างฟังก์ชันที่รับอุณหภูมิ °F แล้วคืนค่า °C', 'สูตรแปลงอุณหภูมิเหลือแค่ที่เดียว (อยู่ในฟังก์ชัน)', 'เรียกใช้ฟังก์ชันกับ 77, 95 และ 50']),
        el('div', {}, el('h3', {}, 'ผลลัพธ์ที่ต้องได้'), el('pre', { class: 'story-expect' }, '25.0\n35.0\n10.0')))),
    hints: [
      'สูตร (… - 32) * 5 / 9 ถูกเขียนซ้ำ 3 ครั้ง ลองย้ายสูตรนี้ไปไว้ในฟังก์ชันที่สร้างด้วย def แค่ที่เดียว',
      'ฟังก์ชันควรรับค่าองศาฟาเรนไฮต์ 1 ค่าเป็นพารามิเตอร์ แล้ว return ค่าองศาเซลเซียสกลับมา',
      'โครงประมาณนี้:\ndef to_celsius(f):\n    return ...\n\nprint(to_celsius(77))',
    ],
    pyExtra: `
def minus32(n):
    return isinstance(n, ast.BinOp) and isinstance(n.op, ast.Sub) and isinstance(n.right, ast.Constant) and n.right.value == 32
r['formula'] = sum(1 for n in ast.walk(tree) if minus32(n))
r['inDef'] = sum(1 for f in fns for n in ast.walk(f) if minus32(n))`,
    judge: (r) => {
      if (!r.defs.length) return { msg: 'ยังไม่มีฟังก์ชันเลย ลองสร้างด้วย def ก่อน แล้วย้ายสูตรเข้าไปข้างใน' };
      if (!r.defs.some((d) => d.args.length >= 1)) return { msg: 'ฟังก์ชันยังไม่รับค่าอะไรเลย ใส่พารามิเตอร์ในวงเล็บหลังชื่อฟังก์ชัน เช่น def to_celsius(f):' };
      if (r.formula > 1) return { msg: `สูตรแปลงอุณหภูมิยังถูกเขียนซ้ำ ${r.formula} ที่ ให้เหลือแค่ที่เดียวในฟังก์ชัน แล้วเรียกใช้ฟังก์ชันแทน` };
      if (r.inDef < 1) return { msg: 'สูตรแปลงอุณหภูมิยังอยู่นอกฟังก์ชัน ย้ายเข้าไปไว้ข้างในด้วยนะ' };
      const want = [25, 35, 10];
      const lines = r.out.split('\n').filter((x) => x.trim());
      const nums = lines.map((x) => {
        const m = x.match(/-?\d+(?:\.\d+)?/g);
        return m ? Number(m[m.length - 1]) : NaN;
      });
      if (!(nums.length === want.length && nums.every((v, k) => Math.abs(v - want[k]) < 1e-6))) {
        return { msg: `ผลที่แสดงยังไม่ตรง ต้องพิมพ์อุณหภูมิของ 77, 95 และ 50 °F ออกมา 3 บรรทัดตามลำดับ (ตอนนี้แสดง ${lines.length} บรรทัด)` };
      }
      return { ok: true, tip: r.defs.some((d) => d.ret) ? '' : 'เคล็ดลับ: ถ้าใช้ return แทน print ในฟังก์ชัน จะนำค่าไปใช้ต่อได้ เช่น เก็บไว้ในตัวแปร' };
    },
    onWin: (st, v) => {
      st.hero.classList.replace('cold', 'warm');
      st.scene.classList.add('warm');
      st.badge('ห้องนี้ 25 °C กำลังสบาย');
      st.me('อุ่นขึ้นแล้ว! ขอบคุณนะ ตอนนี้แค่เรียกฟังก์ชันก็แปลงอุณหภูมิได้ทุกค่าเลย' + (v.tip ? ' ' + v.tip : ''));
    },
    item: { ico: 'thermo-ico', title: 'เครื่องปรับอุณหภูมิ', desc: 'ฟังก์ชันที่คุณเขียนคือหัวใจของเครื่องนี้ เขียนครั้งเดียว ใช้ได้ทุกอุณหภูมิ' },
  });

  /* ---------------------------------------------------------------- level 2: robot bridge */

  // [p:x] parameter, [a:x] argument, [x:word|why] clickable but neither; everything else is plain code.
  const ROUNDS = (name) => [
    `def [x:greet|เป็นชื่อฟังก์ชัน]([p:who]):\n    print("สวัสดี", who)\n\n[x:greet|เป็นชื่อฟังก์ชัน]([a:"${name}"])`,
    'def [x:area|เป็นชื่อฟังก์ชัน]([p:width], [p:height]):\n    return width * height\n\n[x:room|เป็นตัวแปรที่เก็บผลลัพธ์ที่ฟังก์ชันคืนมา] = [x:area|เป็นชื่อฟังก์ชัน]([a:4], [a:5])',
    '[x:t|เป็นตัวแปรธรรมดาตอนกำหนดค่า ยังไม่ได้ส่งเข้าฟังก์ชัน] = 95\n\ndef [x:to_celsius|เป็นชื่อฟังก์ชัน]([p:f]):\n    return (f - 32) * 5 / 9\n\nprint([x:to_celsius|เป็นชื่อฟังก์ชัน]([a:t]))',
  ];
  const ROUND_TIPS = ['', 'ฟังก์ชันนี้รับค่า 2 ตัว ระวังอย่าลืมตัวไหนไปนะ', 'ข้อนี้มีกับดัก ตัวแปร t ปรากฏ 2 ที่ ลองคิดว่าที่ไหนคือการส่งค่าเข้าฟังก์ชัน'];
  const KIND = { p: 'parameter', a: 'argument' };
  const WHY = { p: 'อยู่ในวงเล็บตอนประกาศฟังก์ชันด้วย def จึงเป็น parameter', a: 'เป็นค่าที่ส่งเข้าไปตอนเรียกใช้ฟังก์ชัน จึงเป็น argument' };

  function level2(seq, s) {
    const rounds = ROUNDS(heroName(s));
    let round = s.done[2] ? rounds.length : 0;
    let pen = 'p';

    const planks = rounds.map(() => el('i'));
    const st = stage(s, {
      cls: 'bridge-scene', npcName: 'หุ่นยนต์เฝ้าสะพาน',
      npc: el('div', { class: 'hero robot', html: robotSvg(false) }),
      extra: el('div', { class: 'story-bridge', 'aria-hidden': 'true' }, planks),
    });

    const penBtns = ['p', 'a'].map((k) => el('button', {
      type: 'button', class: 'story-pen pen-' + k, 'aria-pressed': k === pen ? 'true' : 'false',
      onclick: () => { pen = k; penBtns.forEach((b, i) => b.setAttribute('aria-pressed', ['p', 'a'][i] === k ? 'true' : 'false')); },
    }, el('span', { class: 'story-swatch' }), KIND[k]));
    const codeBox = el('pre', { class: 'story-code' });
    const roundLabel = el('h2', {});
    const tip = el('p', { class: 'muted small' });
    const result = el('div', { 'aria-live': 'polite' });
    const checkBtn = el('button', { type: 'button', class: 'btn-brand' }, 'ตรวจคำตอบ');
    const clearBtn = el('button', { type: 'button', class: 'ghost' }, 'ล้างสีทั้งหมด');
    const work = el('section', { class: 'card story-work' });
    const win = itemCard(2, 'bridge-ico', 'ข้ามสะพานสำเร็จ',
      'คุณแยกได้แล้วว่า parameter คือชื่อที่รอรับค่าตอนประกาศ ส่วน argument คือค่าจริงที่ส่งเข้าไปตอนเรียกใช้', true,
      el('button', { type: 'button', class: 'ghost', onclick: () => { round = 0; showRound(); } }, 'เล่นอีกครั้ง'));

    let tokens = [];
    function paint(t, kind) {
      t.mark = kind;
      t.btn.className = 'story-tok' + (kind ? ' as-' + kind : '');
      t.btn.setAttribute('aria-label', `${t.text}${kind ? ' ระบายเป็น ' + KIND[kind] : ' ยังไม่ระบาย'}`);
    }
    function showRound() {
      st.badge(`แผ่นไม้ ${Math.min(round, rounds.length)} / ${rounds.length}`);
      planks.forEach((p, i) => p.classList.toggle('on', i < round));
      work.hidden = round >= rounds.length;
      win.hidden = round < rounds.length;
      if (round >= rounds.length) return st.npc(`ยอดเยี่ยม ${st.name} สะพานครบแล้ว เชิญข้ามไปได้เลย`);
      roundLabel.textContent = `ข้อ ${round + 1} จาก ${rounds.length}`;
      tip.textContent = ROUND_TIPS[round];
      result.replaceChildren();
      tokens = [];
      codeBox.replaceChildren();
      const src = rounds[round];
      const re = /\[(p|a|x):([^\]|]+)(?:\|([^\]]+))?\]/g;
      let last = 0;
      let m;
      while ((m = re.exec(src))) {
        codeBox.append(src.slice(last, m.index));
        const t = { kind: m[1], text: m[2], why: m[3], mark: null };
        t.btn = el('button', { type: 'button', onclick: () => { paint(t, t.mark === pen ? null : pen); result.replaceChildren(); } }, m[2]);
        paint(t, null);
        tokens.push(t);
        codeBox.append(t.btn);
        last = re.lastIndex;
      }
      codeBox.append(src.slice(last));
      if (round === 0) st.npc(`หยุดก่อน ${st.name}! สะพานนี้ยังไม่มีแผ่นไม้ ตอบถูกหนึ่งข้อ ฉันจะวางแผ่นไม้ให้หนึ่งแผ่น ระบายสีคำในโค้ดว่าคำไหนเป็น parameter คำไหนเป็น argument`);
    }

    clearBtn.onclick = () => { tokens.forEach((t) => paint(t, null)); result.replaceChildren(); };
    checkBtn.onclick = () => {
      const want = (t) => (t.kind === 'x' ? null : t.kind);
      const bad = tokens.filter((t) => t.mark !== want(t));
      track(2, 'answer', !bad.length, `ข้อ ${round + 1}: ` + (tokens.filter((t) => t.mark).map((t) => `${t.text}=${KIND[t.mark]}`).join(', ') || 'ยังไม่ได้ระบายสีคำไหนเลย'));
      tokens.forEach((t) => t.btn.classList.toggle('wrong', t.mark !== want(t) && t.mark != null));
      if (!bad.length) {
        round++;
        if (round >= rounds.length) markDone(2);
        else st.npc(['ถูกต้อง! วางแผ่นไม้แผ่นแรกแล้ว เหลืออีก 2 ข้อ', 'เก่งมาก ข้อสุดท้ายแล้ว'][round - 1] || 'ถูกต้อง');
        return showRound();
      }
      const missed = bad.filter((t) => t.mark == null).length;
      const lines = bad.filter((t) => t.mark != null).map((t) =>
        el('li', {}, el('code', {}, t.text), ' ' + (t.kind === 'x' ? `${t.why} ไม่ใช่ทั้ง parameter และ argument` : WHY[t.kind])));
      result.replaceChildren(el('div', { class: 'alert story-hint' },
        lines.length ? el('ul', { class: 'story-goals' }, lines) : null,
        missed ? el('div', {}, `ยังมีอีก ${missed} คำที่ควรระบายแต่ยังไม่ได้ระบาย`) : null));
      st.npc('ยังไม่ถูกทั้งหมด ดูคำที่มีกรอบแดงแล้วลองใหม่');
    };

    work.append(
      stepHead(2, roundLabel),
      el('div', { class: 'story-pens' }, el('span', { class: 'muted small' }, 'เลือกสี:'), penBtns),
      el('p', { class: 'muted small' }, 'คลิกคำในโค้ดเพื่อระบายสี คลิกซ้ำเพื่อลบสี'),
      codeBox, tip,
      el('div', { class: 'story-actions' }, checkBtn, clearBtn),
      result);

    show(seq,
      head(2, 'สะพานหุ่นยนต์', 'บอกให้ได้ว่าคำไหนคือ parameter คำไหนคือ argument เพื่อสร้างสะพานข้ามหุบเขา'),
      st.scene,
      win,
      brief(
        el('p', {}, `ในโค้ดแต่ละข้อ ให้ระบายสีทุกคำที่เป็น parameter และทุกคำที่เป็น argument คำที่ไม่ใช่ทั้งสองอย่างไม่ต้องระบาย ตอบถูกครบ ${rounds.length} ข้อจึงข้ามสะพานได้`),
        el('details', { class: 'help' }, el('summary', {}, 'ทบทวนก่อนเล่น'),
          el('ul', { class: 'story-goals' },
            el('li', {}, el('b', {}, 'parameter'), ' คือชื่อในวงเล็บตอนประกาศฟังก์ชัน เช่น def to_celsius(f): ตัว f รอรับค่า'),
            el('li', {}, el('b', {}, 'argument'), ' คือค่าที่ส่งเข้าไปตอนเรียกใช้ เช่น to_celsius(77) ค่า 77 ถูกส่งเข้าไปเป็น f')))),
      work,
      foot(2));
    showRound();
  }

  /* ---------------------------------------------------------------- level 3: hungry gate */

  const GATE_CODE = `def add_key(a, b):
    print(a + b)

gate(add_key(3, 4))`;
  const GATE_PRELUDE = `_gate_vals = []
def gate(x):
    _gate_vals.append(x)
    if x == 7:
        print("[ประตู] ได้รับ 7 ... เปิดแล้ว!")
    else:
        print(f"[ประตู] ได้รับ {x!r} ... ไม่เปิด")`;

  function level3(seq, s) {
    const door = el('div', { class: 'story-gate' + (s.done[3] ? ' open' : ''), role: 'img', 'aria-label': 'ประตูหิน' },
      el('i'), el('i'), el('span', { class: 'story-gate-slot' }, '7'));
    codeLevel(seq, s, {
      n: 3,
      title: 'ประตูหิว',
      mission: 'ส่งเลข 7 จากฟังก์ชันไปให้ประตูหิว',
      file: 'gate.py',
      stage: (passed) => ({ cls: 'gate-scene', npc: door, npcName: 'ประตูหิว', badge: passed ? 'ประตู: เปิดแล้ว' : 'ประตู: ปิดอยู่' }),
      start: (st, passed) => (passed
        ? st.me('ประตูเปิดแล้ว ได้กุญแจมาด้วย ไปต่อกันเถอะ')
        : st.talk('ประตูหิว', 'ข้าหิว… ส่งเลข 7 มาให้ข้ากิน แล้วข้าจะเปิดทางให้')),
      brief: () => brief(
        el('p', {}, 'ประตูจะเปิดเมื่อได้รับเลข 7 จากฟังก์ชัน add_key แต่รันโค้ดนี้แล้วประตูไม่ยอมเปิด หาสาเหตุแล้วแก้โค้ดให้ประตูเปิด'),
        el('pre', { class: 'story-orig' }, GATE_CODE),
        el('p', { class: 'muted small' }, 'ฟังก์ชัน gate() เตรียมไว้ให้แล้ว เรียกใช้ได้เลยไม่ต้องเขียนเอง'),
        el('div', { class: 'story-brief-grid' },
          goals('ต้องทำให้ครบ', ['มีฟังก์ชัน add_key รับค่า 2 ตัว', 'ส่งผลจาก add_key(3, 4) เข้าประตู: gate(add_key(3, 4))', 'ประตูได้รับเลข 7']),
          el('div', {}, el('h3', {}, 'ผลลัพธ์ที่ต้องได้'), el('pre', { class: 'story-expect' }, '[ประตู] ได้รับ 7 ... เปิดแล้ว!')))),
      hints: [
        'print แค่แสดงค่าบนจอ แต่ไม่ได้ส่งค่ากลับไปให้คนที่เรียกฟังก์ชัน ฟังก์ชันที่ไม่มี return จะส่ง None กลับไปแทน',
        'เปลี่ยนบรรทัด print(a + b) ในฟังก์ชันเป็น return a + b',
        'โครงประมาณนี้:\ndef add_key(a, b):\n    return ...\n\ngate(add_key(3, 4))',
      ],
      prelude: GATE_PRELUDE,
      pyExtra: `r['gateCall'] = any(isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id == 'gate' and n.args and isinstance(n.args[0], ast.Call) for n in ast.walk(tree))`,
      pyAfter: `
vals = g.get('_gate_vals', [])
r['got'] = [repr(v) for v in vals]
r['opened'] = any(isinstance(v, (int, float)) and v == 7 for v in vals)`,
      judge: (r) => {
        const fn = r.defs.find((d) => d.name === 'add_key');
        if (!fn) return { msg: 'ยังไม่มีฟังก์ชันชื่อ add_key เลย สร้างด้วย def add_key(a, b): ก่อนนะ' };
        if (fn.args.length !== 2) return { msg: `add_key ควรรับค่า 2 ตัว (a กับ b) แต่ตอนนี้รับ ${fn.args.length} ตัว` };
        if (!fn.ret) return { who: 'ประตูหิว', msg: 'ข้าได้รับ None! ข้ายังหิวอยู่' };
        if (!r.gateCall) return { who: 'ประตูหิว', msg: 'ส่งผลจากฟังก์ชันมาให้ข้าโดยตรงสิ แบบ gate(add_key(3, 4))' };
        if (!r.opened) return { who: 'ประตูหิว', msg: `ข้าได้รับ ${r.got.join(', ') || 'ไม่มีอะไรเลย'} แต่ข้าต้องการ 7` };
        return { ok: true, tip: fn.prints ? 'ในฟังก์ชันยังมี print อยู่ ไม่ผิด แต่ไม่จำเป็นแล้ว เพราะ return ส่งค่าให้ประตูแล้ว' : '' };
      },
      onWin: (st, v) => {
        door.classList.add('open');
        st.badge('ประตู: เปิดแล้ว');
        st.me('ประตูเปิดแล้ว! print แค่โชว์ให้ดู แต่ return ส่งค่าออกไปให้ใช้ต่อได้จริง' + (v.tip ? ' ' + v.tip : ''));
      },
      item: { ico: 'key-ico', title: 'กุญแจหมายเลข 7', desc: 'ได้มาเพราะฟังก์ชันส่งค่ากลับด้วย return ไม่ใช่แค่ print ให้ดู' },
    });
  }

  /* ---------------------------------------------------------------- level 4: snack machine */

  const BUY_CODE = `def buy(item, amount=1):
    print("ได้", item, amount, "ชิ้น")`;
  const BUY_ROUNDS = [
    { call: 'buy("ขนม", 3)', options: [
      { text: 'ได้ ขนม 3 ชิ้น', ok: true, why: 'ส่งค่ามาครบ 2 ค่า item = "ขนม" และ amount = 3' },
      { text: 'ได้ ขนม 1 ชิ้น', why: 'ค่าเริ่มต้น 1 ใช้เฉพาะตอนไม่ส่ง amount มา แต่ข้อนี้ส่ง 3 มา' },
      { text: 'Error', why: 'ไม่ error เพราะส่งค่ามาครบทั้ง 2 ตัว' }] },
    { call: 'buy("น้ำ")', options: [
      { text: 'Error: ขาด amount', why: 'amount มีค่าเริ่มต้นแล้ว จึงไม่ต้องส่งก็ได้' },
      { text: 'ได้ น้ำ 1 ชิ้น', ok: true, why: 'ไม่ได้ส่ง amount มา Python จึงใช้ค่าเริ่มต้น amount = 1' },
      { text: 'ได้ น้ำ ชิ้น', why: 'amount ไม่ได้หายไป เพราะมีค่าเริ่มต้นเป็น 1' }] },
    { call: 'buy()', options: [
      { text: 'ได้ 1 ชิ้น', why: 'item ไม่มีค่าเริ่มต้น ถ้าไม่ส่งมา Python ไม่รู้ว่าจะใช้อะไร' },
      { text: 'ได้ ขนม 1 ชิ้น', why: 'Python ไม่เดาค่าให้ item ต้องส่งมาเอง' },
      { text: 'Error: ขาด item', ok: true, why: "item ไม่มีค่าเริ่มต้น จึงต้องส่งมาทุกครั้ง Python จะแจ้ง TypeError: buy() missing 1 required positional argument: 'item'" }] },
  ];

  function level4(seq, s) {
    let round = s.done[4] ? BUY_ROUNDS.length + 1 : 0;
    const slots = [0, 1, 2, 3].map(() => el('i'));
    const st = stage(s, {
      cls: 'shop-scene', npcName: 'ตู้ขายขนม',
      npc: el('div', { class: 'story-vend', role: 'img', 'aria-label': 'ตู้ขายขนม' }, el('div', { class: 'story-vend-glass' }, slots), el('div', { class: 'story-vend-out' })),
    });
    const work = el('section', { class: 'card story-work' });
    const win = itemCard(4, 'snack-ico', 'ได้รับไอเทม: ขนมพลังงาน',
      'parameter ที่มีค่าเริ่มต้นจะส่งหรือไม่ส่งก็ได้ ส่วนตัวที่ไม่มีค่าเริ่มต้นต้องส่งมาทุกครั้ง', true,
      el('button', { type: 'button', class: 'ghost', onclick: () => { round = 0; next(); } }, 'เล่นอีกครั้ง'));

    function next() {
      const total = BUY_ROUNDS.length + 1;
      st.badge(`ขนมที่ได้ ${Math.min(round, total)} / ${total}`);
      slots.forEach((x, i) => x.classList.toggle('gone', i < round));
      work.hidden = round >= total;
      win.hidden = round < total;
      if (round >= total) return st.me('อิ่มแล้ว มีแรงเดินทางต่อ! ค่าเริ่มต้นช่วยให้เรียกฟังก์ชันได้สั้นลงจริง ๆ');
      if (round < BUY_ROUNDS.length) {
        const q = BUY_ROUNDS[round];
        work.replaceChildren(
          stepHead(2, `ข้อ ${round + 1} จาก ${total}: ทายผล`),
          choice(el('div', {}, 'เมื่อเรียก ', el('code', { class: 'story-call' }, q.call), ' จะได้อะไร'), q.options, () => {
            st.npc('ติ๊ง! ขนมหล่นออกมาแล้ว');
            round++;
            work.append(el('div', { class: 'story-actions' }, el('button', { type: 'button', class: 'btn-brand', onclick: next }, 'ข้อต่อไป')));
          }));
      } else {
        work.replaceChildren(stepHead(2, `ข้อ ${total} จาก ${total}: เติมค่าเริ่มต้นเอง`), fillDefault());
      }
    }

    // Last round: type the default value into the gap in the code.
    function fillDefault() {
      const gap = el('input', { type: 'text', class: 'story-gap', 'aria-label': 'ช่องเติมโค้ดต่อจาก size', autocomplete: 'off', spellcheck: 'false', placeholder: '______' });
      const msg = el('div', { 'aria-live': 'polite' });
      const check = (e) => {
        e.preventDefault();
        const v = gap.value.trim().replace(/\s*=\s*/, '=');
        let why = '';
        track(4, 'answer', /^=(["'])M\1$/.test(v), `เติมค่าเริ่มต้น def coffee(size${gap.value})`);
        if (/^=(["'])M\1$/.test(v)) {
          round++;
          markDone(4);
          st.npc('ติ๊ง! กาแฟแก้ว M มาแล้ว ขนมชิ้นสุดท้ายด้วย');
          return next();
        }
        if (!v.startsWith('=')) why = 'ค่าเริ่มต้นเขียนต่อจากชื่อ parameter ด้วยเครื่องหมาย = เช่น size=...';
        else if (/^=M$/i.test(v)) why = 'M เป็นข้อความ ต้องอยู่ในเครื่องหมายคำพูด เช่น "M"';
        else why = 'ค่าเริ่มต้นต้องเป็นขนาด M เพราะ coffee() ต้องได้ กาแฟแก้วขนาด M';
        gap.classList.add('wrong');
        msg.replaceChildren(el('div', { class: 'alert story-hint' }, why));
      };
      gap.addEventListener('input', () => gap.classList.remove('wrong'));
      return el('form', { onsubmit: check },
        el('p', {}, 'ตู้มีปุ่มกาแฟ ถ้ากดโดยไม่เลือกขนาดต้องได้แก้ว M เติมโค้ดในช่องว่างให้ coffee() ใช้ขนาด M เป็นค่าเริ่มต้น'),
        el('pre', { class: 'story-code' }, 'def coffee(size', gap, '):\n    print("กาแฟแก้วขนาด", size)\n\ncoffee()        ', el('span', { class: 'story-cmt' }, '# ต้องได้: กาแฟแก้วขนาด M'), '\ncoffee("L")     ', el('span', { class: 'story-cmt' }, '# ต้องได้: กาแฟแก้วขนาด L')),
        el('div', { class: 'story-actions' }, el('button', { type: 'submit', class: 'btn-brand' }, 'ตรวจคำตอบ')),
        msg);
    }

    show(seq,
      head(4, 'ตู้ขายขนม', 'ใช้ค่าเริ่มต้น (default) ของ parameter ให้ถูก เพื่อซื้อขนมมาเติมพลัง'),
      st.scene,
      win,
      brief(
        el('p', {}, 'ตู้ขายขนมทำงานด้วยฟังก์ชันนี้ parameter amount มีค่าเริ่มต้นเป็น 1 ทายผลการเรียกใช้แต่ละแบบให้ถูก แล้วเติมค่าเริ่มต้นให้ฟังก์ชันใหม่เอง'),
        el('pre', { class: 'story-orig' }, BUY_CODE),
        el('details', { class: 'help' }, el('summary', {}, 'ทบทวนก่อนเล่น'),
          el('p', {}, 'amount=1 หมายความว่า ถ้าตอนเรียกใช้ไม่ส่ง amount มา ให้ใช้ 1 แทน ส่วน item ไม่มีค่าเริ่มต้น จึงต้องส่งมาทุกครั้ง'))),
      work,
      foot(4));
    st.talk('ตู้ขายขนม', `ยินดีต้อนรับ ${st.name} ตอบถูกหนึ่งข้อ รับขนมหนึ่งชิ้น`);
    next();
  }

  /* ---------------------------------------------------------------- level 5: amnesia cave */

  const CAVE_CODE = `def cave():
    memory = "แผนที่"
    print("ในถ้ำ:", memory)

cave()
print("นอกถ้ำ:", memory)`;
  const CAVE_Q1 = [
    { code: 'ในถ้ำ: แผนที่\nนอกถ้ำ: แผนที่', why: 'memory ถูกสร้างในฟังก์ชัน พอฟังก์ชันทำงานจบ memory ก็หายไป' },
    { code: "ในถ้ำ: แผนที่\nNameError: name 'memory' is not defined", ok: true, why: 'ในฟังก์ชันใช้ memory ได้ แต่พอฟังก์ชันจบ memory ก็หายไป บรรทัดสุดท้ายจึงหา memory ไม่เจอ' },
    { code: "NameError: name 'memory' is not defined", why: 'ในฟังก์ชันยังใช้ memory ได้ บรรทัด print ในถ้ำจึงทำงานได้ปกติ' },
  ];
  const CAVE_Q2 = [
    { code: 'def cave():\n    memory = "แผนที่"\n    print(memory)\n\ncave()\nprint("นอกถ้ำ:", memory)', why: 'print แค่แสดงแผนที่บนจอ memory ก็ยังหายไปตอนฟังก์ชันจบ' },
    { code: 'def cave():\n    memory = "แผนที่"\n\nmemory = cave()\nprint("นอกถ้ำ:", memory)', why: 'ฟังก์ชันไม่มี return จึงส่ง None กลับมา จะได้ นอกถ้ำ: None' },
    { code: 'def cave():\n    memory = "แผนที่"\n    return memory\n\nmemory = cave()\nprint("นอกถ้ำ:", memory)', ok: true, why: 'return ส่ง "แผนที่" ออกมาก่อนฟังก์ชันจบ แล้วเก็บไว้ในตัวแปรนอกฟังก์ชัน' },
  ];

  function level5(seq, s) {
    let round = s.done[5] ? 2 : 0;
    const st = stage(s, {
      cls: 'cave-scene', npcName: 'วิญญาณถ้ำ',
      npc: el('div', { class: 'hero spirit', html: spiritSvg() }),
    });
    const work = el('section', { class: 'card story-work' });
    const win = itemCard(5, 'map-ico', 'ได้รับไอเทม: แผนที่ไปหาบอส',
      'ตัวแปรที่สร้างในฟังก์ชันจะหายไปเมื่อฟังก์ชันจบ ถ้าอยากได้ค่าออกมา ต้อง return', true,
      el('button', { type: 'button', class: 'ghost', onclick: () => { round = 0; next(); } }, 'เล่นอีกครั้ง'));
    const nextBtn = () => el('div', { class: 'story-actions' }, el('button', { type: 'button', class: 'btn-brand', onclick: next }, 'ข้อต่อไป'));

    function next() {
      st.badge(`ข้อ ${Math.min(round + 1, 2)} / 2`);
      work.hidden = round >= 2;
      win.hidden = round < 2;
      if (round >= 2) return st.npc('เจ้าฉลาดนัก ใช้ return พาของออกจากถ้ำได้ เอาแผนที่นี้ไป ทางไปหาบอสอยู่ข้างหน้า');
      if (round === 0) {
        st.npc(`${st.name}… ทุกอย่างที่สร้างในถ้ำของข้า จะถูกลืมเมื่อออกไป`);
        work.replaceChildren(
          stepHead(2, 'ข้อ 1 จาก 2: รันโค้ดในโจทย์แล้วจะได้อะไร'),
          choice('เลือกผลลัพธ์ที่ถูกต้อง', CAVE_Q1, () => {
            round++;
            st.me('ลืมแผนที่จริง ๆ ด้วย! ต้องหาวิธีพามันออกมา');
            work.append(nextBtn());
          }));
      } else {
        st.npc('ถ้าอยากพาของออกจากถ้ำ เจ้าต้องส่งมันออกมาเอง');
        work.replaceChildren(
          stepHead(2, 'ข้อ 2 จาก 2: แบบไหนพาแผนที่ออกมาได้'),
          choice('เลือกโค้ดที่รันแล้วได้ นอกถ้ำ: แผนที่', CAVE_Q2, () => {
            round++;
            markDone(5);
            work.append(el('div', { class: 'story-actions' }, el('button', { type: 'button', class: 'btn-brand', onclick: next }, 'รับไอเทม')));
          }));
      }
    }

    show(seq,
      head(5, 'ถ้ำแห่งความลืม', 'พาแผนที่ออกมาจากถ้ำให้ได้'),
      st.scene,
      win,
      brief(
        el('p', {}, 'ฟังก์ชัน cave() คือถ้ำ ตัวแปร memory ถูกสร้างไว้ข้างในถ้ำ ดูโค้ดนี้แล้วตอบคำถาม 2 ข้อ'),
        el('pre', { class: 'story-orig' }, CAVE_CODE)),
      work,
      foot(5));
    next();
  }

  /* ---------------------------------------------------------------- level 6: boss */

  const BOSS_TESTS = [['final_price(200)', 180], ['final_price(200, 50)', 100], ['final_price(80, 0)', 80]];

  function level6(seq, s) {
    const hp = el('i');
    const boss = el('div', { class: 'hero robot boss' + (s.done[6] ? ' down' : ''), html: robotSvg(true) });
    const setHp = (left) => { hp.style.width = `${(left / BOSS_TESTS.length) * 100}%`; };
    setHp(s.done[6] ? 0 : BOSS_TESTS.length);
    codeLevel(seq, s, {
      n: 6,
      title: 'หุ่นยนต์ยักษ์',
      mission: 'เขียนฟังก์ชันคิดราคาหลังลดเองทั้งหมด ใช้ทุกอย่างที่เรียนมา',
      file: 'boss.py',
      stage: (passed) => ({
        cls: 'boss-scene', npcName: 'หุ่นยนต์ยักษ์', badge: passed ? 'ชนะแล้ว' : 'ด่านสุดท้าย',
        npc: el('div', { class: 'story-boss' }, el('div', { class: 'story-hp', 'aria-label': 'พลังชีวิตบอส' }, hp), boss),
      }),
      start: (st, passed) => (passed
        ? st.npc('ข้ายอมแพ้… เจ้าคือนักเขียนฟังก์ชันตัวจริง')
        : st.npc(`ข้าคือเจ้าของร้านค้าทั้งหมดในดินแดนนี้ ${st.name} ถ้าเขียนฟังก์ชันคิดราคาของข้าได้ถูกทั้ง 3 กรณี ข้าจะยอมแพ้`)),
      brief: () => brief(
        el('p', {}, 'เขียนฟังก์ชัน final_price รับราคาสินค้า (price) และส่วนลดเป็นเปอร์เซ็นต์ (discount) แล้ว return ราคาหลังหักส่วนลด ถ้าไม่บอกส่วนลด ให้ลด 10%'),
        el('div', { class: 'story-brief-grid' },
          goals('ต้องทำให้ครบ', ['ฟังก์ชันชื่อ final_price', 'parameter 2 ตัว: price และ discount', 'discount มีค่าเริ่มต้นเป็น 10', 'return ราคาหลังลด (ไม่ต้อง print)']),
          el('div', {}, el('h3', {}, 'บอสจะทดสอบ'), el('pre', { class: 'story-expect' }, BOSS_TESTS.map(([c, w]) => `${c} → ${w}`).join('\n'))))),
      hints: [
        'ราคาหลังลด = price - price * discount / 100',
        'ค่าเริ่มต้นเขียนในวงเล็บตอนประกาศ เช่น def final_price(price, discount=10):',
        'โครงประมาณนี้:\ndef final_price(price, discount=10):\n    return ...',
      ],
      pyAfter: `
fp = g.get('final_price')
r['tests'] = []
if callable(fp):
    for call in ${JSON.stringify(BOSS_TESTS.map((t) => t[0]))}:
        try:
            got = eval(call, g)
            r['tests'].append([call, repr(got), got if isinstance(got, (int, float)) and not isinstance(got, bool) else None])
        except Exception as e:
            r['tests'].append([call, f'{type(e).__name__}: {e}', None])`,
      detail: (r) => (r.tests && r.tests.length ? el('table', { class: 'table story-tests' },
        el('thead', {}, el('tr', {}, el('th', {}, 'บอสทดสอบ'), el('th', {}, 'ต้องได้'), el('th', {}, 'ได้'), el('th', {}, ''))),
        el('tbody', {}, r.tests.map((t, i) => {
          const ok = t[2] != null && Math.abs(t[2] - BOSS_TESTS[i][1]) < 1e-6;
          return el('tr', { class: ok ? 'ok' : 'bad' }, el('td', {}, el('code', {}, t[0])), el('td', {}, String(BOSS_TESTS[i][1])), el('td', {}, el('code', {}, t[1])), el('td', {}, ok ? 'โดน' : 'พลาด'));
        }))) : ''),
      judge: (r) => {
        const fn = r.defs.find((d) => d.name === 'final_price');
        if (!fn) return { who: 'หุ่นยนต์ยักษ์', msg: 'ฮ่า ๆ ข้าหาฟังก์ชัน final_price ไม่เจอเลย ตั้งชื่อให้ตรงด้วยนะ' };
        if (fn.args.length !== 2) return { who: 'หุ่นยนต์ยักษ์', msg: `final_price ต้องรับ 2 ค่า (price กับ discount) แต่ของเจ้ารับ ${fn.args.length} ค่า` };
        if (!fn.defaults.length) return { who: 'หุ่นยนต์ยักษ์', msg: 'discount ยังไม่มีค่าเริ่มต้น final_price(200) ของข้าจึงพัง ใส่ discount=10 สิ' };
        if (!fn.ret) return { who: 'หุ่นยนต์ยักษ์', msg: 'ฟังก์ชันของเจ้าไม่ return อะไรเลย ข้าได้แต่ None' };
        const hits = r.tests.filter((t, i) => t[2] != null && Math.abs(t[2] - BOSS_TESTS[i][1]) < 1e-6).length;
        setHp(BOSS_TESTS.length - hits);
        if (hits < BOSS_TESTS.length) return { who: 'หุ่นยนต์ยักษ์', msg: `โดนข้าไป ${hits} จาก ${BOSS_TESTS.length} ครั้ง ยังไม่พอ! ดูตารางว่ากรณีไหนผิด` };
        return { ok: true };
      },
      onWin: (st) => {
        setHp(0);
        boss.classList.add('down');
        st.badge('ชนะแล้ว');
        st.me('ชนะแล้ว! ฟังก์ชันเดียว ใช้ทั้ง parameter ค่าเริ่มต้น และ return');
      },
      item: { ico: 'badge-ico', title: 'เหรียญนักเขียนฟังก์ชัน', desc: 'จบการผจญภัยแล้ว คุณใช้ def, parameter, argument, return, ค่าเริ่มต้น และตัวแปรภายในเป็นแล้ว' },
    });
  }

  /* ---------------------------------------------------------------- routing */

  /* ---------------------------------------------------------------- level 7: secret vault (opens after the boss) */

  // [call, expected value as Python literal, lock number]
  const VAULT_TESTS = [
    ['grade(80)', 'A', 1], ['grade(79)', 'B', 1], ['grade(60)', 'C', 1], ['grade(59)', 'F', 1],
    ['count_grade([95, 72, 80, 40])', 2, 2], ['count_grade([])', 0, 2],
    ['count_grade([95, 72, 80, 40], "F")', 1, 3], ['count_grade([60, 65, 69, 70], "C")', 3, 3],
  ];
  const show7 = (v) => (typeof v === 'string' ? `"${v}"` : String(v));

  function level7(seq, s) {
    if (!levelOpen(s, 7)) {
      return show(seq,
        head(7, 'ห้องสมบัติลับ', '???'),
        el('div', { class: 'card story-locked' },
          el('h2', {}, 'ด่านนี้ยังเป็นความลับ'),
          el('p', { class: 'muted' }, 'เอาชนะหุ่นยนต์ยักษ์ในด่าน 6 ให้ได้ก่อน แล้วทางลับจะเปิดออก'),
          el('a', { class: 'btn btn-brand', href: '#/games/6' }, 'ไปด่าน 6')),
        foot(7));
    }
    const locks = [1, 2, 3].map((k) => el('span', { class: 'story-lock' }, String(k)));
    const chest = el('div', { class: 'story-chest' + (s.done[7] ? ' open' : ''), role: 'img', 'aria-label': 'หีบสมบัติ' },
      el('div', { class: 'story-chest-lid' }), el('div', { class: 'story-chest-body' }, locks));
    const setLocks = (open) => locks.forEach((l, i) => l.classList.toggle('open', !!open[i]));
    if (s.done[7]) setLocks([1, 1, 1]);
    codeLevel(seq, s, {
      n: 7,
      title: 'ห้องสมบัติลับ',
      mission: 'เขียน 2 ฟังก์ชันที่ทำงานร่วมกัน เพื่อปลดกุญแจหีบสมบัติทั้ง 3 ดอก',
      file: 'vault.py',
      stage: (passed) => ({ cls: 'vault-scene', npc: chest, npcName: 'ผู้เฝ้าคลัง', badge: passed ? 'เปิดหีบแล้ว' : 'ด่านลับ' }),
      start: (st, passed) => (passed
        ? st.me('สมบัติลับเป็นของเราแล้ว!')
        : st.talk('ผู้เฝ้าคลัง', `ไม่มีใครหาห้องนี้เจอมานานแล้ว ${st.name} หีบนี้มีกุญแจ 3 ดอก จะเปิดให้คนที่ช่วยตัดเกรดนักเรียนทั้งโรงเรียนได้เท่านั้น`)),
      brief: () => brief(
        el('p', {}, 'เขียน 2 ฟังก์ชันนี้ให้ทำงานได้ถูกต้อง'),
        el('ol', { class: 'story-goals' },
          el('li', {}, el('code', {}, 'grade(score)'), ' คืนเกรดเป็นข้อความ: 80 ขึ้นไปได้ "A", 70–79 ได้ "B", 60–69 ได้ "C", ต่ำกว่า 60 ได้ "F"'),
          el('li', {}, el('code', {}, 'count_grade(scores, letter="A")'), ' รับลิสต์คะแนน แล้วคืนจำนวนคนที่ได้เกรดตาม letter ถ้าไม่บอก letter ให้นับเกรด A และต้องเรียกใช้ grade() ข้างใน ห้ามเขียนเงื่อนไขตัดเกรดซ้ำ')),
        el('div', { class: 'story-brief-grid' },
          goals('กุญแจ 3 ดอก', ['ดอกที่ 1: grade() ตัดเกรดถูกทุกช่วง', 'ดอกที่ 2: count_grade() นับเกรด A ได้ (ใช้ค่าเริ่มต้น)', 'ดอกที่ 3: count_grade() นับเกรดที่ระบุได้']),
          el('div', {}, el('h3', {}, 'ผู้เฝ้าคลังจะทดสอบ'), el('pre', { class: 'story-expect' }, VAULT_TESTS.map(([c, w]) => `${c} → ${show7(w)}`).join('\n'))))),
      hints: [
        'grade ใช้ if / elif / else ไล่จากเกรดสูงลงมา เช่น if score >= 80: return "A"',
        'count_grade ใช้ลูป for วนทุกคะแนนในลิสต์ ถ้า grade(คะแนน) == letter ให้นับเพิ่ม 1 จบลูปแล้วค่อย return ตัวนับ',
        'โครงประมาณนี้:\ndef grade(score):\n    if score >= 80:\n        return "A"\n    ...\n\ndef count_grade(scores, letter="A"):\n    count = 0\n    for s in scores:\n        ...\n    return count',
      ],
      pyExtra: `
cg = [f for f in fns if f.name == 'count_grade']
r['callsGrade'] = bool(cg) and any(isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id == 'grade' for n in ast.walk(cg[0]))`,
      pyAfter: `
r['tests'] = []
for call, want in ${JSON.stringify(VAULT_TESTS.map((t) => [t[0], t[1]]))}:
    try:
        got = eval(call, g)
        r['tests'].append([call, repr(got), type(got) == type(want) and got == want])
    except Exception as e:
        r['tests'].append([call, f'{type(e).__name__}: {e}', False])`,
      detail: (r) => (r.tests && r.tests.length ? el('table', { class: 'table story-tests' },
        el('thead', {}, el('tr', {}, el('th', {}, 'ทดสอบ'), el('th', {}, 'ต้องได้'), el('th', {}, 'ได้'), el('th', {}, 'กุญแจ'))),
        el('tbody', {}, r.tests.map((t, i) => el('tr', { class: t[2] ? 'ok' : 'bad' },
          el('td', {}, el('code', {}, t[0])), el('td', {}, el('code', {}, show7(VAULT_TESTS[i][1]))), el('td', {}, el('code', {}, t[1].replace(/^'(.*)'$/, '"$1"'))),
          el('td', {}, `${t[2] ? 'ผ่าน' : 'ไม่ผ่าน'} (ดอกที่ ${VAULT_TESTS[i][2]})`))))) : ''),
      judge: (r) => {
        const open = [1, 2, 3].map((k) => r.tests.every((t, i) => VAULT_TESTS[i][2] !== k || t[2]));
        if (!r.callsGrade) open[1] = open[2] = false;
        setLocks(open);
        const who = 'ผู้เฝ้าคลัง';
        const g = r.defs.find((d) => d.name === 'grade');
        const c = r.defs.find((d) => d.name === 'count_grade');
        if (!g) return { who, msg: 'ยังไม่มีฟังก์ชัน grade เลย' };
        if (!g.ret) return { who, msg: 'grade ต้อง return เกรดออกมา ไม่ใช่ print' };
        if (!c) return { who, msg: open[0] ? 'grade ถูกแล้ว กุญแจดอกแรกปลดแล้ว ต่อไปเขียน count_grade' : 'ยังไม่มีฟังก์ชัน count_grade' };
        if (c.args.length !== 2) return { who, msg: `count_grade ต้องรับ 2 ค่า (scores กับ letter) แต่ตอนนี้รับ ${c.args.length} ค่า` };
        if (!c.defaults.length) return { who, msg: 'letter ยังไม่มีค่าเริ่มต้น ถ้าไม่บอก letter ต้องนับเกรด A' };
        if (!r.callsGrade) return { who, msg: 'count_grade ต้องเรียกใช้ grade() ข้างใน ไม่ต้องเขียนเงื่อนไขตัดเกรดซ้ำอีกรอบ' };
        const n = open.filter(Boolean).length;
        if (n < 3) return { who, msg: `ปลดกุญแจได้ ${n} จาก 3 ดอก ดูตารางว่ากรณีไหนยังไม่ผ่าน` };
        return { ok: true };
      },
      onWin: (st) => {
        chest.classList.add('open');
        st.badge('เปิดหีบแล้ว');
        st.me('หีบเปิดแล้ว! ฟังก์ชันหนึ่งเรียกใช้อีกฟังก์ชัน ไม่ต้องเขียนอะไรซ้ำเลย');
      },
      item: { ico: 'chest-ico', title: 'สมบัติลับ', desc: 'คุณเขียนฟังก์ชันที่เรียกใช้ฟังก์ชันอื่น ใช้ทั้ง if, ลูป, ลิสต์, ค่าเริ่มต้น และ return ได้แล้ว' },
    });
  }

  const SECRET = '7';
  const LEVELS = { 1: level1, 2: level2, 3: level3, 4: level4, 5: level5, 6: level6, 7: level7 };

  async function page(seq) {
    if (typeof setNav === 'function') setNav('exercises');
    if (!me()) return show(seq, el('h1', { class: 'page-title' }, 'Adventure Function'), loginPrompt('เข้าสู่ระบบก่อน ระบบจะบันทึกความคืบหน้าของเกมไว้ให้'));
    try {
      await ensureLoaded();
    } catch (err) {
      if (err.code !== 'locked') throw err;
      return show(seq, el('div', { class: 'card center-card' },
        el('h2', {}, 'Adventure Function ยังล็อกอยู่'), el('p', {}, err.message), el('a', { class: 'btn', href: '#/exercises' }, 'กลับไปหน้า Exercises')));
    }
    ensurePy();
    onLeave(() => { if (load().dirty || load().queue.length) push(); });
    const s = load();
    const part = (location.hash.match(/^#\/games\/(\w+)/) || [])[1];
    if (!s.hero || part === 'hero') return choose(seq);
    const want = Number(part);
    const firstOpen = Object.keys(LEVELS).filter((k) => k !== SECRET).map(Number).find((k) => !s.done[k]) || 6;
    const n = LEVELS[want] ? want : firstOpen;
    if (!levelOpen(s, n)) {
      return show(seq, el('div', { class: 'card center-card story-locked' },
        el('h2', {}, n === Number(SECRET) ? 'ด่านนี้ยังเป็นความลับ' : `ด่าน ${n} ยังไม่เปิด`),
        el('p', {}, n === Number(SECRET) ? 'เอาชนะหุ่นยนต์ยักษ์ในด่าน 6 ให้ได้ก่อน แล้วทางลับจะเปิดออก' : `ต้องผ่านด่าน ${PREV[n]} ก่อน ด่านต่อไปจึงจะเปิด`),
        el('a', { class: 'btn btn-brand', href: `#/games/${firstOpen}` }, `ไปด่าน ${firstOpen}`)));
    }
    curLevel = n;
    LEVELS[n](seq, s);
  }

  // Leaving the page or closing the tab: send what is waiting.
  window.addEventListener('pagehide', () => { if (me() && (load().dirty || load().queue.length)) push(); });

  return { page };
})();
