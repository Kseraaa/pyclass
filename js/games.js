'use strict';

/* Story game (#/games): a short adventure where each level is fixed by writing Python.
   Level 1: the hero is cold; turn copy-pasted Fahrenheit→Celsius code into a function to get the thermostat.
   Progress stays in this browser (localStorage). Uses el/show/store/toast/route/ensurePy/makeEditor/makeConsole/runInConsole/Py. */

const StoryGame = (function () {
  const KEY = 'pyclass-game-story';
  const load = () => store(KEY) || { hero: null, done: {} };
  const save = (s) => store(KEY, s);

  const HEROES = {
    boy: { label: 'ผู้ชาย', name: 'ภูมิ', coat: '#3b6fd8', hair: 'M32 54 Q30 22 60 21 Q90 22 88 54 Q84 38 70 36 Q58 42 44 38 Q36 42 32 54Z' },
    girl: { label: 'ผู้หญิง', name: 'ใบเตย', coat: '#d9467a', hair: 'M29 58 Q26 19 60 19 Q94 19 91 58 L94 96 Q84 90 84 62 Q82 40 62 37 Q42 40 36 62 Q36 90 26 96Z' },
  };

  // Drawn character; the parent's class (cold / warm) changes face and colours in CSS.
  function heroSvg(kind) {
    const h = HEROES[kind];
    return `<svg viewBox="0 0 120 170" role="img" aria-label="ตัวละคร ${h.name}">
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

  const LEVEL1_CODE = `temp1 = 77
celsius1 = (temp1 - 32) * 5 / 9
print(celsius1)

temp2 = 95
celsius2 = (temp2 - 32) * 5 / 9
print(celsius2)

temp3 = 50
celsius3 = (temp3 - 32) * 5 / 9
print(celsius3)
`;
  const LEVEL1_WANT = [25, 35, 10];
  const LEVEL1_HINTS = [
    'สูตร (… - 32) * 5 / 9 ถูกเขียนซ้ำ 3 ครั้ง ลองย้ายสูตรนี้ไปไว้ในฟังก์ชันที่สร้างด้วย def แค่ที่เดียว',
    'ฟังก์ชันควรรับค่าองศาฟาเรนไฮต์ 1 ค่าเป็นพารามิเตอร์ แล้ว return ค่าองศาเซลเซียสกลับมา',
    'โครงประมาณนี้:\ndef to_celsius(f):\n    return ...\n\nprint(to_celsius(77))',
  ];

  // Runs the student's code and inspects it; prints one marked JSON line for the page to read.
  const checker = (src) => `
import ast, io, json, contextlib
src = json.loads(${JSON.stringify(JSON.stringify(src))})
r = {}
try:
    tree = ast.parse(src)
except SyntaxError as e:
    r['syntax'] = f'บรรทัด {e.lineno}: {e.msg}'
else:
    fns = [n for n in ast.walk(tree) if isinstance(n, (ast.FunctionDef, ast.Lambda))]
    def minus32(n):
        return isinstance(n, ast.BinOp) and isinstance(n.op, ast.Sub) and isinstance(n.right, ast.Constant) and n.right.value == 32
    r['defs'] = [[f.name, len(f.args.args), any(isinstance(x, ast.Return) and x.value is not None for x in ast.walk(f))] for f in fns if isinstance(f, ast.FunctionDef)]
    r['formula'] = sum(1 for n in ast.walk(tree) if minus32(n))
    r['inDef'] = sum(1 for f in fns for n in ast.walk(f) if minus32(n))
    buf = io.StringIO()
    try:
        with contextlib.redirect_stdout(buf):
            exec(compile(tree, 'main.py', 'exec'), {'__name__': '__main__'})
    except Exception as e:
        r['error'] = f'{type(e).__name__}: {e}'
    r['out'] = buf.getvalue()
print('@@STORY@@' + json.dumps(r, ensure_ascii=False))
`;

  // What the hero says about a check result; ok = level passed.
  function judge(r) {
    if (r.syntax) return { msg: `โค้ดมีจุดที่ Python อ่านไม่ออก (${r.syntax}) ลองตรวจการเว้นวรรคกับเครื่องหมาย : ดูนะ` };
    if (r.error) return { msg: `รันแล้วเกิดข้อผิดพลาด: ${r.error}` };
    if (!r.defs.length) return { msg: 'ยังไม่มีฟังก์ชันเลย ลองสร้างด้วย def ก่อน แล้วย้ายสูตรเข้าไปข้างใน' };
    if (!r.defs.some((d) => d[1] >= 1)) return { msg: 'ฟังก์ชันยังไม่รับค่าอะไรเลย ใส่พารามิเตอร์ในวงเล็บหลังชื่อฟังก์ชัน เช่น def to_celsius(f):' };
    if (r.formula > 1) return { msg: `สูตรแปลงอุณหภูมิยังถูกเขียนซ้ำ ${r.formula} ที่ ให้เหลือแค่ที่เดียวในฟังก์ชัน แล้วเรียกใช้ฟังก์ชันแทน` };
    if (r.inDef < 1) return { msg: 'สูตรแปลงอุณหภูมิยังอยู่นอกฟังก์ชัน ย้ายเข้าไปไว้ข้างในด้วยนะ' };
    const lines = r.out.split('\n').filter((s) => s.trim());
    const nums = lines.map((s) => {
      const m = s.match(/-?\d+(?:\.\d+)?/g);
      return m ? Number(m[m.length - 1]) : NaN;
    });
    const good = nums.length === LEVEL1_WANT.length && nums.every((n, k) => Math.abs(n - LEVEL1_WANT[k]) < 1e-6);
    if (!good) return { msg: `ผลที่แสดงยังไม่ตรง ต้องพิมพ์อุณหภูมิของ 77, 95 และ 50 °F ออกมา 3 บรรทัดตามลำดับ (ตอนนี้แสดง ${lines.length} บรรทัด)` };
    const usesReturn = r.defs.some((d) => d[2]);
    return { ok: true, tip: usesReturn ? '' : 'เคล็ดลับ: ถ้าใช้ return แทน print ในฟังก์ชัน จะนำค่าไปใช้ต่อได้ เช่น เก็บไว้ในตัวแปร' };
  }

  function page(seq) {
    ensurePy();
    const s = load();
    if (!s.hero) return choose(seq);
    const want = Number((location.hash.match(/^#\/games\/(\d+)/) || [])[1]);
    const n = LEVELS[want] ? want : (s.done[1] ? 2 : 1);
    LEVELS[n](seq, s);
  }

  function choose(seq) {
    const pick = (kind) => {
      const s = load();
      s.hero = kind;
      save(s);
      route();
    };
    show(seq,
      el('div', { class: 'page-head' },
        el('h1', { class: 'page-title' }, 'การผจญภัยของนักเขียนโค้ด'),
        el('p', { class: 'muted' }, 'แต่ละด่านมีปัญหาที่ต้องแก้ด้วย Python เลือกตัวละครของคุณก่อนออกเดินทาง')),
      el('div', { class: 'story-pick' }, Object.keys(HEROES).map((k) =>
        el('button', { type: 'button', class: 'story-pick-card', onclick: () => pick(k) },
          el('div', { class: 'hero warm', html: heroSvg(k) }),
          el('strong', {}, HEROES[k].name),
          el('span', { class: 'muted small' }, HEROES[k].label)))));
  }

  function level1(seq, s) {
    const h = HEROES[s.hero];
    const passed = !!s.done[1];
    const hero = el('div', { class: 'hero ' + (passed ? 'warm' : 'cold'), html: heroSvg(s.hero) });
    const say = el('div', { class: 'story-say', 'aria-live': 'polite' });
    const talk = (text) => say.replaceChildren(el('b', {}, h.name + ': '), text);
    const thermo = el('div', { class: 'story-thermo' }, passed ? 'ห้องนี้ 25 °C กำลังสบาย' : 'เทอร์โมมิเตอร์: 41 °F');
    const scene = el('div', { class: 'story-scene' + (passed ? ' warm' : '') }, el('div', { class: 'story-snow', 'aria-hidden': 'true' }), thermo, hero, say);
    const item = el('div', { class: 'story-item', hidden: !passed },
      el('div', { class: 'story-item-ico', 'aria-hidden': 'true' }),
      el('div', {}, el('strong', {}, 'ได้รับไอเทม: เครื่องปรับอุณหภูมิ'),
        el('div', { class: 'muted small' }, 'ฟังก์ชันที่คุณเขียนคือหัวใจของเครื่องนี้ เขียนครั้งเดียว ใช้ได้ทุกอุณหภูมิ')),
      el('a', { class: 'btn btn-brand', href: '#/games/2' }, 'ไปด่าน 2'));

    if (passed) talk('อุ่นขึ้นเยอะเลย ขอบคุณนะ! ไอเทมนี้จะช่วยเราในด่านต่อไปแน่ ๆ');
    else talk('บรื๋อ… หนาวจัง เทอร์โมมิเตอร์ที่นี่บอกเป็นองศาฟาเรนไฮต์ ฉันอ่านไม่ออกเลย มีโค้ดแปลงเป็นเซลเซียสอยู่ แต่ใครก็ไม่รู้เขียนสูตรซ้ำไว้ 3 รอบ ช่วยเปลี่ยนให้เป็นฟังก์ชันที ฉันจะได้ประกอบเครื่องปรับอุณหภูมิได้');

    const edWrap = el('div', { class: 'editor-wrap' });
    const outBox = el('div');
    const con = makeConsole(outBox, { panel: true });
    const runBtn = el('button', { type: 'button', class: 'btn-run small' }, '▶ Run');
    const checkBtn = el('button', { type: 'button', class: 'btn-brand' }, 'ส่งภารกิจ');
    const hintBtn = el('button', { type: 'button', class: 'ghost', hidden: true }, 'ขอคำใบ้');
    const hintBox = el('div');
    let hintsShown = 0;

    const BLANK = '\n'.repeat(4); // empty box that shows 5 numbered lines
    const draftKey = KEY + ':draft1';
    const cm = makeEditor(edWrap, store(draftKey) || BLANK, {
      onRun: () => runBtn.click(),
      onChange: () => store(draftKey, cm.getValue()),
    });
    runBtn.onclick = () => runInConsole(cm.getValue(), con);
    const resetBtn = el('button', { type: 'button', class: 'small ghost', onclick: () => { cm.setValue(BLANK); con.clear(); cm.focus(); cm.setCursor(0, 0); } }, '↺ ล้างโค้ด');

    hintBtn.onclick = () => {
      const text = LEVEL1_HINTS[hintsShown];
      hintBox.append(el('div', { class: 'alert story-hint' }, el('b', {}, `คำใบ้ ${hintsShown + 1}: `), text.includes('\n') ? el('pre', {}, text) : text));
      hintsShown++;
      if (hintsShown >= LEVEL1_HINTS.length) hintBtn.hidden = true;
    };

    checkBtn.onclick = async () => {
      checkBtn.disabled = true;
      checkBtn.textContent = 'กำลังตรวจ…';
      let r;
      try {
        const [res] = await Py.runTests(checker(cm.getValue()), ['']);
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
      const v = judge(r);
      if (!v.ok) {
        talk(v.msg);
        hero.classList.remove('shiver-hard');
        void hero.offsetWidth; // restart the animation
        hero.classList.add('shiver-hard');
        if (hintsShown < LEVEL1_HINTS.length) hintBtn.hidden = false;
        return;
      }
      const st = load();
      st.done[1] = true;
      save(st);
      hero.classList.replace('cold', 'warm');
      scene.classList.add('warm');
      thermo.textContent = 'ห้องนี้ 25 °C กำลังสบาย';
      item.hidden = false;
      talk('อุ่นขึ้นแล้ว! ขอบคุณนะ ตอนนี้แค่เรียกฟังก์ชันก็แปลงอุณหภูมิได้ทุกค่าเลย' + (v.tip ? ' ' + v.tip : ''));
      item.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };

    show(seq,
      el('div', { class: 'page-head' },
        el('h1', { class: 'page-title' }, 'ด่าน 1: ภูเขาหิมะ'),
        el('p', { class: 'muted' }, 'ภารกิจ: เปลี่ยนโค้ดที่ซ้ำกันให้เป็นฟังก์ชัน เพื่อรับไอเทมปรับอุณหภูมิ')),
      scene,
      item,
      el('section', { class: 'card story-brief' },
        el('div', { class: 'story-step' }, el('span', { class: 'story-step-no' }, '1'), el('h2', {}, 'โจทย์')),
        el('p', {}, 'โค้ดนี้แปลงอุณหภูมิจาก °F เป็น °C แต่เขียนสูตรเดิมซ้ำ 3 ครั้ง ให้เขียนใหม่โดยใช้ฟังก์ชัน'),
        el('pre', { class: 'story-orig' }, LEVEL1_CODE.trim()),
        el('div', { class: 'story-brief-grid' },
          el('div', {},
            el('h3', {}, 'ต้องทำให้ครบ'),
            el('ul', { class: 'story-goals' },
              el('li', {}, 'สร้างฟังก์ชันที่รับอุณหภูมิ °F แล้วคืนค่า °C'),
              el('li', {}, 'สูตรแปลงอุณหภูมิเหลือแค่ที่เดียว (อยู่ในฟังก์ชัน)'),
              el('li', {}, 'เรียกใช้ฟังก์ชันกับ 77, 95 และ 50'))),
          el('div', {},
            el('h3', {}, 'ผลลัพธ์ที่ต้องได้'),
            el('pre', { class: 'story-expect' }, '25.0\n35.0\n10.0')))),
      el('section', { class: 'card story-work' },
        el('div', { class: 'story-step' }, el('span', { class: 'story-step-no' }, '2'), el('h2', {}, 'พิมพ์โค้ดของคุณในช่องนี้')),
        el('p', { class: 'muted small' }, 'เขียนโค้ดใหม่ทั้งหมดในกรอบด้านล่าง กด Run เพื่อลองดูผล เมื่อพร้อมแล้วกด "ส่งภารกิจ"'),
        el('div', { class: 'tryit story-editor' },
          el('div', { class: 'tryit-head' },
            el('span', { class: 'dots', 'aria-hidden': 'true' }, el('i'), el('i'), el('i')),
            el('span', {}, 'thermostat.py'), el('span', { class: 'spacer' }), resetBtn, runBtn),
          edWrap, outBox),
        el('div', { class: 'story-actions' }, checkBtn, hintBtn),
        hintBox),
      foot(1));
    requestAnimationFrame(() => cm.refresh());
  }

  // Level links + change hero, under every level.
  function foot(n) {
    const s = load();
    return el('div', { class: 'story-foot' },
      el('button', { type: 'button', class: 'small ghost', onclick: () => { const st = load(); st.hero = null; save(st); route(); } }, 'เปลี่ยนตัวละคร'),
      el('nav', { class: 'story-levels', 'aria-label': 'ด่าน' }, Object.keys(LEVELS).map((k) =>
        el('a', { href: `#/games/${k}`, class: 'story-level' + (Number(k) === n ? ' current' : '') + (s.done[k] ? ' done' : ''), 'aria-current': Number(k) === n ? 'page' : null },
          `ด่าน ${k}`))));
  }

  /* ---------- Level 2: the bridge guard. Paint each word in the code as parameter or argument. ---------- */

  // [p:x] parameter, [a:x] argument, [x:word|why] clickable but neither; everything else is plain code.
  const ROUNDS = [
    'def [x:greet|เป็นชื่อฟังก์ชัน]([p:name]):\n    print("สวัสดี", name)\n\n[x:greet|เป็นชื่อฟังก์ชัน]([a:"ภูมิ"])',
    'def [x:to_celsius|เป็นชื่อฟังก์ชัน]([p:f]):\n    return (f - 32) * 5 / 9\n\nprint([x:to_celsius|เป็นชื่อฟังก์ชัน]([a:77]))',
    'def [x:area|เป็นชื่อฟังก์ชัน]([p:width], [p:height]):\n    return width * height\n\n[x:room|เป็นตัวแปรที่เก็บผลลัพธ์ที่ฟังก์ชันคืนมา] = [x:area|เป็นชื่อฟังก์ชัน]([a:4], [a:5])',
    'def [x:power|เป็นชื่อฟังก์ชัน]([p:base], [p:exp]=2):\n    return base ** exp\n\nprint([x:power|เป็นชื่อฟังก์ชัน]([a:3]))\nprint([x:power|เป็นชื่อฟังก์ชัน]([a:2], [a:10]))',
    '[x:t|เป็นตัวแปรธรรมดาตอนกำหนดค่า ยังไม่ได้ส่งเข้าฟังก์ชัน] = 95\n\ndef [x:to_celsius|เป็นชื่อฟังก์ชัน]([p:f]):\n    return (f - 32) * 5 / 9\n\nprint([x:to_celsius|เป็นชื่อฟังก์ชัน]([a:t]))',
  ];
  const ROUND_TIPS = [
    '',
    '',
    'ฟังก์ชันนี้รับค่า 2 ตัว ระวังอย่าลืมตัวไหนไปนะ',
    'exp=2 คือค่าเริ่มต้น ถ้าตอนเรียกใช้ไม่ส่งค่ามา exp จะเป็น 2',
    'ข้อนี้มีกับดัก ตัวแปร t ปรากฏ 2 ที่ ลองคิดว่าที่ไหนคือการส่งค่าเข้าฟังก์ชัน',
  ];
  const KIND = { p: 'parameter', a: 'argument' };
  const WHY = { p: 'อยู่ในวงเล็บตอนประกาศฟังก์ชันด้วย def จึงเป็น parameter', a: 'เป็นค่าที่ส่งเข้าไปตอนเรียกใช้ฟังก์ชัน จึงเป็น argument' };

  function robotSvg() {
    return `<svg viewBox="0 0 120 170" role="img" aria-label="หุ่นยนต์เฝ้าสะพาน">
      <line x1="60" y1="10" x2="60" y2="26" stroke="#64748b" stroke-width="3"/><circle cx="60" cy="9" r="5" fill="#f59e0b"/>
      <rect x="26" y="26" width="68" height="52" rx="14" fill="#94a3b8"/>
      <rect x="36" y="38" width="48" height="24" rx="8" fill="#0f172a"/>
      <circle class="eye" cx="50" cy="50" r="5" fill="#38bdf8"/><circle class="eye" cx="70" cy="50" r="5" fill="#38bdf8"/>
      <rect x="32" y="84" width="56" height="54" rx="12" fill="#64748b"/>
      <rect x="46" y="96" width="28" height="16" rx="4" fill="#cbd5e1"/>
      <rect x="16" y="90" width="12" height="38" rx="6" fill="#94a3b8"/><rect x="92" y="90" width="12" height="38" rx="6" fill="#94a3b8"/>
      <rect x="40" y="138" width="14" height="24" rx="5" fill="#475569"/><rect x="66" y="138" width="14" height="24" rx="5" fill="#475569"/>
    </svg>`;
  }

  function level2(seq, s) {
    const h = HEROES[s.hero];
    let round = s.done[2] ? ROUNDS.length : 0;
    let pen = 'p';
    let mistakes = 0;

    const hero = el('div', { class: 'hero warm', html: heroSvg(s.hero) });
    const robot = el('div', { class: 'hero robot', html: robotSvg() });
    const say = el('div', { class: 'story-say', 'aria-live': 'polite' });
    const talk = (who, text) => {
      say.classList.toggle('from-right', who !== h.name); // bubble tail points at whoever speaks
      say.replaceChildren(el('b', {}, who + ': '), text);
    };
    const planks = ROUNDS.map(() => el('i'));
    const bridge = el('div', { class: 'story-bridge', 'aria-hidden': 'true' }, planks);
    const count = el('div', { class: 'story-thermo' });
    const scene = el('div', { class: 'story-scene bridge-scene' }, count, hero, say, robot, bridge);
    const ROBOT = 'หุ่นยนต์เฝ้าสะพาน';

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
    const win = el('div', { class: 'story-item', hidden: true },
      el('div', { class: 'story-item-ico bridge-ico', 'aria-hidden': 'true' }),
      el('div', {}, el('strong', {}, 'ข้ามสะพานสำเร็จ'),
        el('div', { class: 'muted small' }, 'คุณแยกได้แล้วว่า parameter คือชื่อที่รอรับค่าตอนประกาศ ส่วน argument คือค่าจริงที่ส่งเข้าไปตอนเรียกใช้')),
      el('button', { type: 'button', class: 'ghost', onclick: () => { round = 0; work.hidden = false; win.hidden = true; showRound(); } }, 'เล่นอีกครั้ง'));

    let tokens = [];
    function paint(t, kind) {
      t.mark = kind;
      t.btn.className = 'story-tok' + (kind ? ' as-' + kind : '');
      t.btn.setAttribute('aria-label', `${t.text}${kind ? ' ระบายเป็น ' + KIND[kind] : ' ยังไม่ระบาย'}`);
    }
    function showRound() {
      count.textContent = `แผ่นไม้ ${Math.min(round, ROUNDS.length)} / ${ROUNDS.length}`;
      planks.forEach((p, i) => p.classList.toggle('on', i < round));
      if (round >= ROUNDS.length) {
        work.hidden = true;
        win.hidden = false;
        talk(ROBOT, `ยอดเยี่ยม ${h.name} สะพานครบแล้ว เชิญข้ามไปได้เลย`);
        return;
      }
      roundLabel.textContent = `ข้อ ${round + 1} จาก ${ROUNDS.length}`;
      tip.textContent = ROUND_TIPS[round];
      result.replaceChildren();
      tokens = [];
      codeBox.replaceChildren();
      const src = ROUNDS[round];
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
      if (round === 0) talk(ROBOT, `หยุดก่อน ${h.name}! สะพานนี้ยังไม่มีแผ่นไม้ ตอบถูกหนึ่งข้อ ฉันจะวางแผ่นไม้ให้หนึ่งแผ่น ระบายสีคำในโค้ดว่าคำไหนเป็น parameter คำไหนเป็น argument`);
    }

    clearBtn.onclick = () => { tokens.forEach((t) => paint(t, null)); result.replaceChildren(); };
    checkBtn.onclick = () => {
      const want = (t) => (t.kind === 'x' ? null : t.kind);
      const bad = tokens.filter((t) => t.mark !== want(t));
      tokens.forEach((t) => t.btn.classList.toggle('wrong', t.mark !== want(t) && t.mark != null));
      if (!bad.length) {
        round++;
        if (round >= ROUNDS.length) {
          const st = load();
          st.done[2] = true;
          save(st);
        } else {
          talk(ROBOT, ['ถูกต้อง! วางแผ่นไม้แผ่นแรกแล้ว', 'ถูกอีกแล้ว ไปต่อ', 'เก่งมาก เหลืออีกนิดเดียว', 'ถูกต้อง ข้อสุดท้ายแล้ว'][round - 1] || 'ถูกต้อง');
        }
        showRound();
        return;
      }
      mistakes++;
      const missed = bad.filter((t) => t.mark == null).length;
      const lines = bad.filter((t) => t.mark != null).map((t) => {
        const what = t.kind === 'x' ? `${t.why} ไม่ใช่ทั้ง parameter และ argument` : WHY[t.kind];
        return el('li', {}, el('code', {}, t.text), ` ${what}`);
      });
      result.replaceChildren(el('div', { class: 'alert story-hint' },
        lines.length ? el('ul', { class: 'story-goals' }, lines) : null,
        missed ? el('div', {}, `ยังมีอีก ${missed} คำที่ควรระบายแต่ยังไม่ได้ระบาย`) : null));
      talk(ROBOT, 'ยังไม่ถูกทั้งหมด ดูคำที่มีกรอบแดงแล้วลองใหม่');
    };

    work.append(
      el('div', { class: 'story-step' }, el('span', { class: 'story-step-no' }, '2'), roundLabel),
      el('div', { class: 'story-pens' }, el('span', { class: 'muted small' }, 'เลือกสี:'), penBtns),
      el('p', { class: 'muted small' }, 'คลิกคำในโค้ดเพื่อระบายสี คลิกซ้ำเพื่อลบสี'),
      codeBox, tip,
      el('div', { class: 'story-actions' }, checkBtn, clearBtn),
      result);

    show(seq,
      el('div', { class: 'page-head' },
        el('h1', { class: 'page-title' }, 'ด่าน 2: สะพานหุ่นยนต์'),
        el('p', { class: 'muted' }, 'ภารกิจ: บอกให้ได้ว่าคำไหนคือ parameter คำไหนคือ argument เพื่อสร้างสะพานข้ามหุบเขา')),
      scene,
      win,
      el('section', { class: 'card story-brief' },
        el('div', { class: 'story-step' }, el('span', { class: 'story-step-no' }, '1'), el('h2', {}, 'โจทย์')),
        el('p', {}, 'ในโค้ดแต่ละข้อ ให้ระบายสีทุกคำที่เป็น parameter และทุกคำที่เป็น argument คำที่ไม่ใช่ทั้งสองอย่างไม่ต้องระบาย ตอบถูกครบ 5 ข้อจึงข้ามสะพานได้'),
        el('details', { class: 'help' }, el('summary', {}, 'ทบทวนก่อนเล่น'),
          el('ul', { class: 'story-goals' },
            el('li', {}, el('b', {}, 'parameter'), ' คือชื่อในวงเล็บตอนประกาศฟังก์ชัน เช่น def to_celsius(f): ตัว f รอรับค่า'),
            el('li', {}, el('b', {}, 'argument'), ' คือค่าที่ส่งเข้าไปตอนเรียกใช้ เช่น to_celsius(77) ค่า 77 ถูกส่งเข้าไปเป็น f')))),
      work,
      foot(2));
    showRound();
  }

  const LEVELS = { 1: level1, 2: level2 };

  return { page };
})();
