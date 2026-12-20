'use strict';

/* Screen pets: little animated animals that walk along the bottom of the page.
   Each pet is a small SVG drawn here (facing right) with parts the CSS in css/pets.css moves:
   .lg1/.lg2 legs step in turn, .tail wags, .eye blinks (and closes while asleep), .wing flaps,
   .ear twitches, .bd waddles, .seg makes the snake slither.
   The choice is kept in this browser and, when signed in, in the account (see platform.js).
   Pets only show when someone picks them, so they move even with the system's "reduce motion"
   setting (many school computers have it on); "ไม่เอาเลย" in the picker turns them off.
   Click a pet and it jumps and cheers. They cheer when every test case passes and go away during an exam. */
(function () {
  const KEY = 'pyclass-pets';
  const MAX = 3;

  const eye = (x, y, r = 1.6) => `<circle class="eye" cx="${x}" cy="${y}" r="${r}" fill="#1f2937"/>`;
  const leg = (cls, x, y, w, h, fill, extra = '') =>
    `<g class="lg ${cls}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(w, h) / 2}" fill="${fill}"/>${extra}</g>`;
  const svg = (inner) => `<svg viewBox="0 0 64 48" width="60" height="45" aria-hidden="true">${inner}</svg>`;

  const ART = {
    cat: svg(`
      <path class="tail" style="transform-origin:15px 28px" d="M15 28 Q4 22 9 9" stroke="#d97706" stroke-width="4" fill="none" stroke-linecap="round"/>
      ${leg('lg2', 17, 32, 4, 13, '#d97706')}${leg('lg1', 39, 32, 4, 13, '#d97706')}
      <g class="bd">
        <ellipse cx="30" cy="30" rx="16" ry="9" fill="#f59e0b"/>
        <path d="M24 22 q2 5 0 9 M30 21 q2 5 0 9" stroke="#d97706" stroke-width="2" fill="none"/>
        <polygon points="41,15 43,4 48,12" fill="#f59e0b"/><polygon points="50,12 55,4 56,15" fill="#f59e0b"/>
        <polygon points="43,13 44,8 46,12" fill="#fda4af"/><polygon points="52,12 54,8 55,13" fill="#fda4af"/>
        <circle cx="48" cy="20" r="9" fill="#f59e0b"/>
        ${eye(46, 19)}${eye(52, 19)}
        <circle cx="56" cy="22.5" r="1.2" fill="#fb7185"/>
        <path d="M57 24 l5 -1 M57 25 l5 1" stroke="#92400e" stroke-width=".7"/>
      </g>
      ${leg('lg1', 22, 33, 4, 12, '#f59e0b')}${leg('lg2', 43, 33, 4, 12, '#f59e0b')}`),

    dog: svg(`
      <path class="tail" style="transform-origin:13px 25px" d="M13 25 Q6 18 10 10" stroke="#92400e" stroke-width="4.5" fill="none" stroke-linecap="round"/>
      ${leg('lg2', 16, 31, 5, 14, '#92400e')}${leg('lg1', 38, 31, 5, 14, '#92400e')}
      <g class="bd">
        <ellipse cx="29" cy="28" rx="17" ry="10" fill="#b45309"/>
        <ellipse cx="31" cy="32" rx="11" ry="5" fill="#fcd9b6"/>
        <circle cx="47" cy="18" r="10" fill="#b45309"/>
        <ellipse cx="55" cy="22" rx="7" ry="5" fill="#fcd9b6"/>
        <circle cx="61" cy="20" r="2.2" fill="#1f2937"/>
        <ellipse class="ear" style="transform-origin:42px 12px" cx="42" cy="18" rx="3.6" ry="7.5" fill="#78350f" transform="rotate(12 42 18)"/>
        ${eye(50, 15)}
        <path class="tongue" d="M55 26 q1 4 3 0" fill="#fb7185"/>
      </g>
      ${leg('lg1', 21, 32, 5, 13, '#b45309')}${leg('lg2', 42, 32, 5, 13, '#b45309')}`),

    snake: svg(`
      ${[6, 13, 20, 27, 34].map((x, i) => `<circle class="seg" style="animation-delay:${-i * 0.12}s" cx="${x}" cy="39" r="${4 + i * 0.4}" fill="${i % 2 ? '#ffd43b' : '#3776ab'}"/>`).join('')}
      <g class="seg" style="animation-delay:-.6s">
        <ellipse cx="45" cy="35" rx="9" ry="7" fill="#3776ab"/>
        <circle cx="48" cy="32" r="2.6" fill="#fff"/>${eye(48.6, 32, 1.3)}
        <path class="tongue" d="M53.5 37 h5 l2 -2 M58.5 37 l2 2" stroke="#ef4444" stroke-width="1.2" fill="none" stroke-linecap="round"/>
      </g>`),

    hamster: svg(`
      ${leg('lg2', 20, 38, 4, 7, '#ea9a5b')}${leg('lg1', 36, 38, 4, 7, '#ea9a5b')}
      <g class="bd">
        <circle cx="38" cy="20" r="3.8" fill="#fb923c"/><circle cx="38" cy="20" r="1.8" fill="#fda4af"/>
        <ellipse cx="31" cy="31" rx="17" ry="12" fill="#fdba74"/>
        <ellipse cx="36" cy="35" rx="10" ry="7" fill="#fff7ed"/>
        <circle cx="44" cy="20" r="3.8" fill="#fb923c"/><circle cx="44" cy="20" r="1.8" fill="#fda4af"/>
        ${eye(45, 27)}
        <circle cx="47" cy="32" r="3" fill="#fda4af" opacity=".8"/>
        <circle cx="51" cy="29" r="1.2" fill="#9a3412"/>
      </g>
      ${leg('lg1', 25, 39, 4, 6, '#fdba74')}${leg('lg2', 41, 39, 4, 6, '#fdba74')}`),

    penguin: svg(`
      ${leg('lg1', 23, 41, 7, 4, '#f97316')}${leg('lg2', 32, 41, 7, 4, '#f97316')}
      <g class="bd waddle">
        <ellipse cx="31" cy="26" rx="12" ry="17" fill="#1f2937"/>
        <ellipse cx="33" cy="29" rx="8" ry="12.5" fill="#f8fafc"/>
        <ellipse class="wing" style="transform-origin:22px 20px" cx="21" cy="28" rx="3.2" ry="9" fill="#111827" transform="rotate(12 21 28)"/>
        <circle cx="35" cy="16" r="2.5" fill="#fff"/>${eye(35.8, 16, 1.3)}
        <polygon points="40,18 47,20 40,22" fill="#f97316"/>
      </g>`),

    turtle: svg(`
      ${leg('lg2', 17, 35, 5, 9, '#65a30d')}${leg('lg1', 39, 35, 5, 9, '#65a30d')}
      <polygon class="tail" style="transform-origin:13px 36px" points="13,34 6,37 13,39" fill="#84cc16"/>
      <g class="bd">
        <rect x="44" y="28" width="7" height="6" rx="3" fill="#84cc16"/>
        <circle cx="53" cy="29" r="6.5" fill="#84cc16"/>${eye(55, 27.5)}
        <path d="M12 38 Q30 6 49 38 Z" fill="#15803d"/>
        <path d="M22 37 l4 -10 h8 l4 10 M30 27 v-8" stroke="#22c55e" stroke-width="2" fill="none"/>
        <rect x="11" y="36" width="39" height="4" rx="2" fill="#166534"/>
      </g>
      ${leg('lg1', 22, 36, 5, 9, '#84cc16')}${leg('lg2', 44, 36, 5, 9, '#84cc16')}`),

    rabbit: svg(`
      <g class="bd hopper">
        <g class="ear" style="transform-origin:42px 18px">
          <ellipse cx="39" cy="9" rx="3.2" ry="9.5" fill="#e5e7eb" transform="rotate(-12 39 9)"/>
          <ellipse cx="39" cy="9" rx="1.5" ry="7" fill="#fbcfe8" transform="rotate(-12 39 9)"/>
          <ellipse cx="46" cy="8" rx="3.2" ry="9.5" fill="#e5e7eb" transform="rotate(10 46 8)"/>
          <ellipse cx="46" cy="8" rx="1.5" ry="7" fill="#fbcfe8" transform="rotate(10 46 8)"/>
        </g>
        <ellipse cx="27" cy="32" rx="14" ry="10" fill="#f3f4f6"/>
        <circle cx="13.5" cy="29" r="4.5" fill="#fff"/>
        <circle cx="43" cy="24" r="8.5" fill="#f3f4f6"/>
        ${eye(46, 22)}
        <circle cx="51" cy="25" r="1.4" fill="#f472b6"/>
        ${leg('lg1', 15, 39, 14, 5, '#e5e7eb')}${leg('lg2', 35, 36, 4, 9, '#e5e7eb')}
      </g>`),

    dino: svg(`
      <polygon class="tail" style="transform-origin:18px 29px" points="3,33 18,24 19,34" fill="#16a34a"/>
      ${leg('lg2', 21, 34, 5, 11, '#15803d')}
      <g class="bd">
        <polygon points="15,22 18,16 21,21 24,15 27,20 30,15 32,20" fill="#15803d"/>
        <ellipse cx="27" cy="28" rx="13" ry="10" fill="#22c55e"/>
        <ellipse cx="30" cy="31" rx="8" ry="5.5" fill="#bbf7d0"/>
        <rect x="33" y="7" width="22" height="14" rx="6" fill="#22c55e"/>
        <rect x="42" y="17" width="13" height="5" rx="2.5" fill="#16a34a"/>
        <path d="M45 17 l1.5 2.5 l1.5 -2.5 l1.5 2.5 l1.5 -2.5" stroke="#fff" stroke-width=".9" fill="none"/>
        ${eye(46, 12)}
        <rect class="wing" style="transform-origin:37px 28px" x="37" y="27" width="6" height="2.6" rx="1.3" fill="#16a34a"/>
      </g>
      ${leg('lg1', 29, 34, 5, 11, '#22c55e')}`),

    duck: svg(`
      ${leg('lg2', 27, 37, 3, 7, '#f97316', '<rect x="27" y="42.5" width="7" height="2.5" rx="1.2" fill="#f97316"/>')}
      <g class="bd waddle">
        <polygon points="16,26 7,21 17,32" fill="#eab308"/>
        <ellipse cx="29" cy="30" rx="15" ry="10" fill="#facc15"/>
        <ellipse class="wing" style="transform-origin:22px 27px" cx="27" cy="29" rx="8.5" ry="5" fill="#eab308"/>
        <circle cx="43" cy="17" r="8" fill="#facc15"/>
        ${eye(45.5, 15)}
        <path d="M50 17 L58.5 18.5 L50 22 Z" fill="#f97316"/>
      </g>
      ${leg('lg1', 33, 37, 3, 7, '#f97316', '<rect x="33" y="42.5" width="7" height="2.5" rx="1.2" fill="#f97316"/>')}`),

    robot: svg(`
      ${leg('lg2', 21, 34, 6, 11, '#475569')}${leg('lg1', 32, 34, 6, 11, '#475569')}
      <g class="bd">
        <line x1="31" y1="4" x2="31" y2="0.5" stroke="#64748b" stroke-width="1.5"/>
        <circle class="light" cx="31" cy="2" r="2" fill="#f43f5e"/>
        <rect x="21" y="4" width="20" height="14" rx="4" fill="#cbd5e1"/>
        <rect class="eye" x="29" y="8.5" width="9" height="4.5" rx="2.2" fill="#38bdf8"/>
        <rect x="18" y="19" width="26" height="16" rx="4" fill="#94a3b8"/>
        <circle cx="31" cy="27" r="3.5" fill="#38bdf8" opacity=".8"/>
        <rect class="wing" style="transform-origin:43px 21px" x="42" y="21" width="4" height="11" rx="2" fill="#64748b"/>
      </g>`),
  };

  const CATALOG = [
    { id: 'snake', name: 'งูน้อยไพ', speed: 0.55 },
    { id: 'cat', name: 'แมวส้ม', speed: 0.9 },
    { id: 'dog', name: 'หมาน้อย', speed: 1.15 },
    { id: 'hamster', name: 'แฮมสเตอร์', speed: 1.3 },
    { id: 'penguin', name: 'เพนกวิน', speed: 0.6 },
    { id: 'turtle', name: 'เต่าช้า', speed: 0.28 },
    { id: 'rabbit', name: 'กระต่าย', speed: 1.4 },
    { id: 'dino', name: 'ไดโน', speed: 1.0 },
    { id: 'duck', name: 'เป็ด', speed: 0.75 },
    { id: 'robot', name: 'หุ่นยนต์', speed: 0.85 },
  ].map((c) => Object.assign(c, { svg: ART[c.id] }));

  const CHEER = ['สู้ ๆ นะ!', 'เก่งมาก!', 'ลองใช้ print() ดูค่าตัวแปรสิ', 'อย่าลืม : หลัง if นะ', 'ย่อหน้า 4 ช่องนะ', 'พักสายตาบ้างนะ ', 'ค่อย ๆ อ่าน error นะ', 'ใกล้แล้ว!', 'Python ง่ายนิดเดียว '];
  const WIN = ['เย้! ผ่านหมดเลย', 'สุดยอด!', 'เก่งมาก!'];
  const TRY = ['ไม่เป็นไร ลองใหม่', 'ดูบรรทัดที่ไม่ตรงนะ', 'ใกล้แล้ว สู้ ๆ!'];

  let layer = null;
  let pets = [];
  let paused = false;
  let raf = 0;
  let last = 0;

  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const rand = (a, b) => a + Math.random() * (b - a);

  function clean(ids) {
    return (Array.isArray(ids) ? ids : []).filter((id, i, a) => ART[id] && a.indexOf(id) === i).slice(0, MAX);
  }

  function chosen() {
    try {
      return clean(JSON.parse(localStorage.getItem(KEY)));
    } catch (e) {
      return [];
    }
  }

  function save(ids) {
    try { localStorage.setItem(KEY, JSON.stringify(clean(ids))); } catch (e) {}
  }

  function ensureLayer() {
    if (layer) return layer;
    layer = document.createElement('div');
    layer.className = 'pet-layer';
    layer.setAttribute('aria-hidden', 'true');
    document.body.append(layer);
    return layer;
  }

  function say(p, text, ms = 2200) {
    p.bubble.textContent = text;
    p.bubble.classList.add('show');
    clearTimeout(p.sayTimer);
    p.sayTimer = setTimeout(() => p.bubble.classList.remove('show'), ms);
  }

  function jump(p) {
    p.node.classList.remove('jump');
    void p.node.offsetWidth; // restart the animation
    p.node.classList.add('jump');
  }

  function setMode(p, mode, ms) {
    p.mode = mode;
    p.until = performance.now() + ms;
    p.node.dataset.mode = mode;
  }

  function make(info, i) {
    const node = document.createElement('div');
    node.className = 'pet pet-' + info.id;
    const bubble = document.createElement('div');
    bubble.className = 'pet-bubble';
    const body = document.createElement('div');
    body.className = 'pet-body';
    body.innerHTML = info.svg;
    node.append(bubble, body);
    // a slower pet takes slower steps
    node.style.setProperty('--step', (0.5 / Math.max(0.3, info.speed)).toFixed(2) + 's');
    node.addEventListener('animationend', (e) => { if (e.animationName === 'pet-jump') node.classList.remove('jump'); });
    const w = window.innerWidth;
    const p = { info, node, body, bubble, x: Math.min(w - 70, rand(40, Math.max(60, w - 100)) + i * 40), dir: Math.random() < 0.5 ? -1 : 1 };
    setMode(p, 'walk', rand(2000, 6000));
    node.addEventListener('click', () => {
      jump(p);
      say(p, pick(CHEER));
      setMode(p, 'idle', 1600);
    });
    ensureLayer().append(node);
    return p;
  }

  function step(now) {
    const dt = Math.min(64, now - (last || now));
    last = now;
    const w = window.innerWidth;
    for (const p of pets) {
      if (now > p.until) {
        // walk → (idle | sleep) → walk …
        const r = Math.random();
        if (p.mode === 'walk') {
          if (r < 0.72) setMode(p, 'idle', rand(1500, 4000));
          else setMode(p, 'sleep', rand(5000, 10000));
        } else {
          if (r < 0.5) p.dir *= -1;
          setMode(p, 'walk', rand(3500, 9000));
        }
      }
      if (p.mode === 'walk') {
        p.x += p.dir * p.info.speed * dt * 0.05;
        if (p.x < 4) { p.x = 4; p.dir = 1; }
        if (p.x > w - 66) { p.x = w - 66; p.dir = -1; }
      }
      p.node.style.transform = `translateX(${p.x}px)`;
      p.body.style.setProperty('--flip', p.dir > 0 ? 1 : -1); // the drawings face right
    }
    raf = requestAnimationFrame(step);
  }

  function render() {
    cancelAnimationFrame(raf);
    pets.forEach((p) => p.node.remove());
    pets = [];
    if (paused) return;
    pets = chosen().map((id, i) => make(CATALOG.find((c) => c.id === id), i));
    if (pets.length) {
      last = 0;
      raf = requestAnimationFrame(step);
    }
  }

  window.Pets = {
    CATALOG,
    MAX,
    chosen,
    set(ids) { save(ids); render(); },
    // Hide during exams.
    pause(on) {
      if (paused === !!on) return;
      paused = !!on;
      render();
    },
    // kind: 'win' when every test passes, 'try' otherwise
    react(kind) {
      pets.forEach((p, i) => setTimeout(() => {
        jump(p);
        say(p, pick(kind === 'win' ? WIN : TRY), 2600);
        setMode(p, 'idle', 2200);
      }, i * 180));
    },
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render);
  else render();
})();
