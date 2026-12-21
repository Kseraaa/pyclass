// PyClass — Google Apps Script backend (สร้างอัตโนมัติจาก js/core.js + apps-script/adapter.js)
// คัดลอกทั้งไฟล์นี้ไปวางใน Apps Script แทนโค้ดเดิม

/* PyClass backend core.
   The same file runs in two places:
   - Google Apps Script (copied into apps-script/Code.gs by .claude/build-gs.js), backed by Google Sheets
   - the browser in demo mode (js/api.js), backed by localStorage
   Keep it plain ES2017 without optional chaining or modules so Apps Script can run it as-is.

   env = { db, now(), stamp(ms), uuid(), signToken(payload), verifyToken(token),
           verifyGoogle(idToken), sheetUrl, demo,
           classroom?: { courses() -> [{id, name, section}], students(courseId) -> [{email, name}] } }
   db  = { all(sheet) -> [{...row, _row}], append(sheet, obj), update(sheet, _row, patch) } */

var PyClassCore = (function () {
  var HEADERS = {
    Config: ['key', 'value', 'note'],
    Students: ['email', 'name', 'class', 'number', 'course_id'],
    Tasks: ['id', 'type', 'title', 'description', 'status', 'open_at', 'close_at', 'time_limit_min', 'order', 'classes', 'show_solution', 'opened_at', 'game'],
    Questions: ['task_id', 'q', 'title', 'prompt', 'starter', 'solution', 'points', 'group', 'choices', 'answer'],
    Tests: ['task_id', 'q', 'input', 'expected', 'hidden'],
    Submissions: ['id', 'time', 'email', 'name', 'task_id', 'q', 'code', 'passed', 'total', 'auto_score', 'teacher_score', 'class', 'number'],
    ExamSessions: ['task_id', 'email', 'name', 'started_at', 'deadline', 'submitted_at', 'tab_switches', 'class', 'number'],
    Prefs: ['email', 'key', 'value', 'updated'],
    Lessons: ['id', 'content', 'updated', 'updated_by'],
    Notebooks: ['id', 'owner', 'owner_name', 'title', 'content', 'created', 'updated', 'shared', 'deleted'],
    // Story games (a Tasks row with a game name): one progress row per student and game, plus every attempt.
    GameProgress: ['email', 'name', 'game', 'state', 'done', 'attempts', 'started', 'updated'],
    GameLog: ['time', 'email', 'name', 'class', 'number', 'game', 'level', 'event', 'ok', 'detail', 'code'],
  };
  // Columns whose cells must stay plain text (code and test data)
  var TEXT_COLUMNS = ['prompt', 'starter', 'solution', 'input', 'expected', 'code', 'description', 'id', 'task_id', 'class', 'classes', 'course_id', 'group', 'content', 'value', 'title', 'owner', 'choices', 'answer', 'game', 'state', 'done', 'event', 'detail'];
  // Notebook content is stored compressed by the notebook page; a cell holds at most 50,000 characters.
  var MAX_NOTEBOOK = 45000;
  var MAX_LESSON = 45000;
  var PREF_KEYS = { pets: 200 };
  // Levels of each story game: which level must be passed before it opens. Levels that are not
  // listed in main are extras (a secret level) and do not count toward finishing the game.
  var GAMES = {
    adventure: { levels: { 1: 0, 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6 }, main: [1, 2, 3, 4, 5, 6] },
  };
  var MAX_GAME_STATE = 30000;
  var MAX_GAME_EVENTS = 20;

  var STATUS = {
    open: 'open', 'เปิด': 'open',
    closed: 'closed', close: 'closed', 'ปิด': 'closed', 'ปิดรับ': 'closed',
  }; // anything else (blank, "locked", "ล็อก") means locked
  var EXAM_GRACE_MS = 2 * 60 * 1000; // time to run tests and send after the deadline
  var TOKEN_MS = 7 * 24 * 3600 * 1000;
  var MAX_CODE = 40000;
  // Bump when the API gains features the web page should switch on (see me / login).
  var FEATURES = { classes: true, numbers: true, lessonEdit: true, choices: true, examClock: true, history: true, games: true };

  function str(v) { return v === null || v === undefined ? '' : String(v); }
  function lower(v) { return str(v).trim().toLowerCase(); }
  function toNum(v, d) { var n = Number(v); return str(v).trim() === '' || isNaN(n) ? d : n; }
  function toBool(v) {
    if (v === true) return true;
    var s = lower(v);
    return s === 'true' || s === '1' || s === 'x' || s === 'yes' || s === 'ใช่' || s === 'ซ่อน';
  }
  function toTime(v) {
    if (v === '' || v === null || v === undefined) return 0;
    if (v instanceof Date || (v && typeof v.getTime === 'function')) return v.getTime();
    if (typeof v === 'number') return v;
    var t = new Date(str(v).trim().replace(' ', 'T')).getTime();
    return isNaN(t) ? 0 : t;
  }
  // Output comparison ignores trailing spaces on each line and trailing blank lines
  function norm(s) {
    return str(s).replace(/\r\n?/g, '\n').split('\n')
      .map(function (l) { return l.replace(/\s+$/, ''); })
      .join('\n').replace(/\n+$/, '');
  }
  // Fingerprint of an expected output, so Run can count matching test cases without showing them.
  // Same normalising as grading. Salted with the task, question and case so equal answers differ.
  function outputCheck(taskId, q, i, out) {
    var text = str(taskId) + '|' + str(q) + '|' + i + '|' + norm(out);
    var h1 = 2166136261, h2 = 0x9747b28c;
    for (var k = 0; k < text.length; k++) {
      var c = text.charCodeAt(k);
      h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
      h2 = Math.imul(h2 ^ c, 2246822507) >>> 0;
      h2 = (h2 ^ (h2 >>> 13)) >>> 0;
    }
    return ('0000000' + h1.toString(16)).slice(-8) + ('0000000' + h2.toString(16)).slice(-8);
  }
  function fail(msg, code) {
    var e = new Error(msg);
    e.code = code || 'error';
    throw e;
  }
  // "ม.4/1, ม.4/2" -> ['ม.4/1', 'ม.4/2']
  function splitList(v) {
    return str(v).split(/[,\n]/).map(function (x) { return x.trim(); }).filter(function (x) { return x; });
  }
  // Multiple choice: the "choices" cell holds one choice per line; "answer" is a letter (a, b…),
  // a number (1, 2…) or the choice's text. No answer = any choice gets full points (e.g. a survey).
  function choicesOf(q) {
    return str(q.choices).replace(/\r/g, '').split('\n').map(function (x) { return x.trim(); }).filter(function (x) { return x; });
  }
  function choiceLabel(i) { return String.fromCharCode(97 + i); }
  function answerIndex(q) {
    var list = choicesOf(q);
    var a = str(q.answer).trim();
    if (!a) return -1;
    var m = a.match(/^([a-zA-Z])\)?$/);
    if (m) return m[1].toLowerCase().charCodeAt(0) - 97;
    if (/^\d+$/.test(a)) return Number(a) - 1;
    for (var i = 0; i < list.length; i++) if (lower(list[i]) === lower(a)) return i;
    return -1;
  }
  function byNum(key) {
    return function (a, b) { return toNum(a[key], 0) - toNum(b[key], 0); };
  }

  function create(env) {
    var db = env.db;
    var now = function () { return env.now(); };
    var stamp = function (ms) { return env.stamp ? env.stamp(ms) : ms; };

    /* ------------------------------------------------------------ data */

    function config() {
      var c = { CLIENT_ID: '', TEACHERS: '', ALLOWED_DOMAIN: '' };
      db.all('Config').forEach(function (r) { c[str(r.key).trim()] = str(r.value).trim(); });
      return c;
    }
    function isTeacher(email, cfg) {
      return cfg.TEACHERS.toLowerCase().split(/[,\s]+/).indexOf(lower(email)) >= 0;
    }
    function roster() {
      return db.all('Students').filter(function (r) { return lower(r.email); });
    }
    function findStudent(email) {
      return roster().filter(function (r) { return lower(r.email) === lower(email); })[0] || null;
    }
    // Everything the roster knows about one student (they may be in several classes).
    function profileOf(email) {
      var rows = roster().filter(function (r) { return lower(r.email) === lower(email); });
      var classes = [];
      var number = '';
      var name = '';
      rows.forEach(function (r) {
        var c = str(r['class']).trim();
        if (c && classes.indexOf(c) < 0) classes.push(c);
        if (!number && str(r.number).trim()) number = str(r.number).trim();
        if (!name && str(r.name).trim()) name = str(r.name).trim();
      });
      return { inRoster: rows.length > 0, classes: classes, number: number, name: name, rows: rows };
    }
    function allClasses() {
      var out = [];
      roster().forEach(function (r) {
        var c = str(r['class']).trim();
        if (c && out.indexOf(c) < 0) out.push(c);
      });
      return out.sort(function (a, b) { return a.localeCompare(b, 'th'); });
    }
    // A task with no classes is for everyone; otherwise only for students in one of them.
    function visibleTo(t, user) {
      if (user.role === 'teacher') return true;
      var cls = splitList(t.classes);
      if (!cls.length) return true;
      var mine = profileOf(user.email).classes;
      return cls.some(function (c) { return mine.indexOf(c) >= 0; });
    }
    function userInfo(email, name, teacher) {
      var u = { email: lower(email), name: name, role: teacher ? 'teacher' : 'student', features: FEATURES };
      if (!teacher) {
        var p = profileOf(email);
        u.classes = p.classes;
        u.number = p.number;
        u.needsNumber = p.inRoster && !p.number;
      }
      u.prefs = prefsOf(email);
      return u;
    }

    /* ------------------------------------------- per-account settings */

    // db.find (Apps Script) reads only the matching rows; the demo db reads everything.
    function rowsWhere(name, col, value) {
      if (db.find) return db.find(name, col, value);
      return db.all(name).filter(function (r) { return lower(r[col]) === lower(value); });
    }
    function prefRows(email) {
      return rowsWhere('Prefs', 'email', email);
    }
    function prefsOf(email) {
      var out = {};
      prefRows(email).forEach(function (r) {
        var k = str(r.key).trim();
        if (PREF_KEYS[k]) out[k] = str(r.value);
      });
      return out;
    }
    function setPref(user, req) {
      var key = str(req.key).trim();
      if (!PREF_KEYS[key]) fail('ไม่รู้จักการตั้งค่า ' + key);
      var value = str(req.value).slice(0, PREF_KEYS[key]);
      var row = prefRows(user.email).filter(function (r) { return str(r.key).trim() === key; })[0];
      if (row) {
        if (str(row.value) !== value) db.update('Prefs', row._row, { value: value, updated: stamp(now()) });
      } else {
        db.append('Prefs', { email: user.email, key: key, value: value, updated: stamp(now()) });
      }
      return prefsOf(user.email);
    }

    /* ------------------------------------------------------ notebooks */

    // Notebooks belong to one account. Shared ones can be opened (read-only) by anyone signed in
    // who has the link; they can save their own copy. Deleting only hides the row.
    function nbRow(id) {
      id = str(id).trim();
      if (!id) return null;
      return rowsWhere('Notebooks', 'id', id).filter(function (r) { return str(r.id) === id && !toBool(r.deleted); })[0] || null;
    }
    function nbOwned(user, id) {
      var r = nbRow(id);
      if (!r || lower(r.owner) !== lower(user.email)) fail('ไม่พบโน้ตบุ๊กนี้ในบัญชีของคุณ', 'notfound');
      return r;
    }
    function nbInfo(r, user) {
      return {
        id: str(r.id), title: str(r.title) || 'โน้ตบุ๊กไม่มีชื่อ', owner_name: str(r.owner_name),
        mine: lower(r.owner) === lower(user.email), shared: toBool(r.shared),
        created: toTime(r.created), updated: toTime(r.updated),
      };
    }
    function nbList(user) {
      return rowsWhere('Notebooks', 'owner', user.email)
        .filter(function (r) { return lower(r.owner) === lower(user.email) && !toBool(r.deleted); })
        .map(function (r) { return nbInfo(r, user); })
        .sort(function (a, b) { return b.updated - a.updated; });
    }
    function nbGet(user, req) {
      var r = nbRow(req.id);
      if (!r || (lower(r.owner) !== lower(user.email) && !toBool(r.shared))) {
        fail('เปิดโน้ตบุ๊กนี้ไม่ได้ (ถูกลบ หรือเจ้าของยังไม่ได้แชร์)', 'notfound');
      }
      var out = nbInfo(r, user);
      out.content = str(r.content);
      return out;
    }
    function nbSave(user, req) {
      var content = str(req.content);
      if (content.length > MAX_NOTEBOOK) fail('โน้ตบุ๊กใหญ่เกินไป ลองลบผลลัพธ์หรือแบ่งเป็นหลายโน้ตบุ๊ก', 'toolarge');
      var title = str(req.title).trim().slice(0, 120) || 'โน้ตบุ๊กไม่มีชื่อ';
      var t = stamp(now());
      if (req.id) {
        var r = nbOwned(user, req.id);
        db.update('Notebooks', r._row, { title: title, content: content, updated: t });
        r.title = title;
        r.updated = t;
        return nbInfo(r, user);
      }
      var id = str(env.uuid()).replace(/-/g, '').slice(0, 12);
      db.append('Notebooks', {
        id: id, owner: user.email, owner_name: user.name, title: title, content: content,
        created: t, updated: t, shared: false, deleted: false,
      });
      return nbInfo(nbRow(id), user);
    }
    function nbShare(user, req) {
      var r = nbOwned(user, req.id);
      db.update('Notebooks', r._row, { shared: !!req.shared });
      return nbInfo(nbRow(req.id), user);
    }
    function nbDelete(user, req) {
      var r = nbOwned(user, req.id);
      db.update('Notebooks', r._row, { deleted: true, updated: stamp(now()) });
      return true;
    }
    function tasks() {
      return db.all('Tasks').filter(function (t) { return str(t.id).trim(); }).sort(byNum('order'));
    }
    function getTask(id, user) {
      var t = tasks().filter(function (x) { return str(x.id).trim() === str(id).trim(); })[0];
      if (!t || (user && !visibleTo(t, user))) fail('ไม่พบงานนี้', 'notfound');
      return t;
    }
    function questionsOf(id) {
      return db.all('Questions').filter(function (q) { return str(q.task_id).trim() === str(id).trim(); }).sort(byNum('q'));
    }
    /* Random questions: questions of a task that share a `group` form a pool, and each student
       gets one question from every pool. The pick comes from a hash of the email, so it is the
       same on every visit; a question the student already sent to stays theirs even if the
       teacher later adds more questions to the pool. Questions without a group are for everyone. */
    function slotsOf(id) {
      var slots = [];
      var byGroup = {};
      questionsOf(id).forEach(function (q) {
        var g = str(q.group).trim();
        if (g && byGroup[g]) { byGroup[g].pool.push(q); return; }
        var slot = { no: slots.length + 1, group: g, pool: [q] };
        if (g) byGroup[g] = slot;
        slots.push(slot);
      });
      return slots;
    }
    function hashStr(text) {
      var h = 2166136261;
      for (var i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 16777619) >>> 0;
      }
      return h;
    }
    function pickFor(slot, id, email, mySubs) {
      if (slot.pool.length === 1) return slot.pool[0];
      var sent = (mySubs || []).filter(function (s) {
        return slot.pool.some(function (q) { return toNum(q.q, 1) === toNum(s.q, 0); });
      }).sort(function (a, b) { return toTime(b.time) - toTime(a.time); })[0];
      if (sent) return slot.pool.filter(function (q) { return toNum(q.q, 1) === toNum(sent.q, 0); })[0];
      return slot.pool[hashStr(lower(email) + '|' + str(id).trim() + '|' + slot.group) % slot.pool.length];
    }
    // The questions one student sees, in order, each with its display number `no`.
    function questionsFor(id, email) {
      var mine = subsOf(id, email);
      return slotsOf(id).map(function (slot) {
        return { q: pickFor(slot, id, email, mine), no: slot.no };
      });
    }
    function testsOf(id, q) {
      return db.all('Tests').filter(function (t) {
        return str(t.task_id).trim() === str(id).trim() && toNum(t.q, 1) === toNum(q, 1);
      });
    }
    function subsOf(id, email) {
      return db.all('Submissions').filter(function (s) {
        return str(s.task_id).trim() === str(id).trim() && (!email || lower(s.email) === lower(email));
      });
    }
    function sessionOf(id, email) {
      return db.all('ExamSessions').filter(function (s) {
        return str(s.task_id).trim() === str(id).trim() && lower(s.email) === lower(email);
      })[0] || null;
    }

    function stateOf(t) {
      var st = STATUS[lower(t.status)];
      if (st === 'closed') return 'closed';
      if (st !== 'open') return 'locked';
      var o = toTime(t.open_at);
      var c = toTime(t.close_at);
      if (o && now() < o) return 'scheduled';
      if (c && now() >= c) return 'closed';
      return 'open';
    }
    function meta(t) {
      var qs = slotsOf(t.id).map(function (slot) { return slot.pool[0]; });
      return {
        id: str(t.id).trim(),
        type: lower(t.type) === 'exam' || lower(t.type) === 'สอบ' ? 'exam' : 'exercise',
        title: str(t.title),
        description: str(t.description),
        status: STATUS[lower(t.status)] || 'locked',
        state: stateOf(t),
        open_at: toTime(t.open_at),
        close_at: toTime(t.close_at),
        time_limit_min: toNum(t.time_limit_min, 0),
        points: qs.reduce(function (sum, q) { return sum + toNum(q.points, 10); }, 0),
        questions: qs.length,
        random: slotsOf(t.id).some(function (slot) { return slot.pool.length > 1; }),
        classes: splitList(t.classes),
        show_solution: toBool(t.show_solution), // exercises: the teacher turns solutions on/off
        ends_at: lower(t.type) === 'exam' || lower(t.type) === 'สอบ' ? examEnd(t) : 0,
        game: GAMES[lower(t.game)] ? lower(t.game) : '',
        levels: GAMES[lower(t.game)] ? GAMES[lower(t.game)].main.length : 0,
      };
    }
    /* Exam clock: the time limit counts from when the teacher opened the exam (or its scheduled
       opening time), so everyone ends at the same moment however late they press start.
       Exams opened before this existed (no opened_at) keep the old per-student clock. */
    function examStart(t) {
      var o = toTime(t.opened_at);
      if (!o) return 0;
      return Math.max(o, toTime(t.open_at));
    }
    function examEnd(t) {
      var start = examStart(t);
      var limit = toNum(t.time_limit_min, 0);
      var end = start && limit ? start + limit * 60000 : 0;
      var c = toTime(t.close_at);
      if (start && c && (!end || c < end)) end = c;
      return end;
    }
    function effScore(s) {
      return str(s.teacher_score).trim() !== '' ? toNum(s.teacher_score, 0) : toNum(s.auto_score, 0);
    }
    // Best submission per question: highest auto score, the later one on ties
    function bestByQ(subs) {
      var best = {};
      subs.forEach(function (s) {
        var q = toNum(s.q, 1);
        if (!best[q] || toNum(s.auto_score, 0) >= toNum(best[q].auto_score, 0)) best[q] = s;
      });
      return best;
    }
    function sumBest(subs) {
      var best = bestByQ(subs);
      return Object.keys(best).reduce(function (sum, q) { return sum + effScore(best[q]); }, 0);
    }
    function sessionInfo(s) {
      return {
        started_at: toTime(s.started_at),
        deadline: toTime(s.deadline),
        submitted_at: toTime(s.submitted_at),
        tab_switches: toNum(s.tab_switches, 0),
      };
    }

    /* ------------------------------------------------------------ auth */

    function auth(req) {
      var p = req.token ? env.verifyToken(req.token) : null;
      if (!p || !p.email || p.exp < now()) fail('กรุณาเข้าสู่ระบบใหม่', 'auth');
      return { email: lower(p.email), name: p.name, role: isTeacher(p.email, config()) ? 'teacher' : 'student' };
    }
    function requireTeacher(user) {
      if (user.role !== 'teacher') fail('สำหรับครูเท่านั้น', 'forbidden');
    }

    function login(req) {
      var cfg = config();
      var info;
      if (env.demo && req.demo) {
        info = req.demo === 'teacher'
          ? { email: 'teacher@demo.local', name: 'คุณครู (ทดลอง)' }
          : { email: 'student1@demo.local', name: 'นักเรียนทดลอง' };
      } else {
        if (!req.idToken) fail('ไม่มีข้อมูลการเข้าสู่ระบบ');
        var g = env.verifyGoogle(req.idToken);
        if (!cfg.CLIENT_ID) fail('ครูยังไม่ได้ใส่ CLIENT_ID ในชีต Config');
        if (!g || str(g.aud) !== cfg.CLIENT_ID) fail('เข้าสู่ระบบไม่สำเร็จ (Client ID ไม่ตรงกับชีต Config)');
        if (str(g.email_verified) !== 'true') fail('อีเมลนี้ยังไม่ได้ยืนยันกับ Google');
        info = { email: lower(g.email), name: str(g.name) || str(g.email) };
      }
      var teacher = isTeacher(info.email, cfg);
      if (!teacher) {
        var dom = lower(cfg.ALLOWED_DOMAIN).replace(/^@/, '');
        if (dom && info.email.slice(-(dom.length + 1)) !== '@' + dom) fail('ต้องใช้อีเมล @' + dom + ' เท่านั้น');
        if (roster().length) {
          var s = findStudent(info.email);
          if (!s) fail('ไม่พบอีเมล ' + info.email + ' ในรายชื่อนักเรียน — แจ้งครู');
          if (str(s.name).trim()) info.name = str(s.name).trim();
        }
      }
      return {
        token: env.signToken({ email: info.email, name: info.name, exp: now() + TOKEN_MS }),
        user: userInfo(info.email, info.name, teacher),
      };
    }

    /* ---------------------------------------------------- student side */

    function listTasks(user) {
      return tasks().filter(function (t) { return visibleTo(t, user); }).map(function (t) {
        var m = meta(t);
        delete m.description;
        var subs = subsOf(t.id, user.email);
        if (m.type === 'exam') {
          var ses = sessionOf(t.id, user.email);
          m.my = {
            started: !!ses,
            submitted: !!(ses && toTime(ses.submitted_at)),
            score: m.state === 'closed' && subs.length ? sumBest(subs) : null,
          };
        } else if (m.game) {
          var gp = gameRow(user.email, m.game);
          var done = gp ? doneOf(gp) : {};
          m.my = { attempted: !!gp, score: null, levels: GAMES[m.game].main.filter(function (k) { return done[k]; }).length, secret: Object.keys(done).length > GAMES[m.game].main.filter(function (k) { return done[k]; }).length };
        } else {
          m.my = { attempted: subs.length > 0, score: subs.length ? sumBest(subs) : null };
        }
        return m;
      });
    }

    function taskDetail(user, id) {
      var t = getTask(id, user);
      var m = meta(t);
      var teacher = user.role === 'teacher';
      if (!teacher && (m.state === 'locked' || m.state === 'scheduled')) fail('งานนี้ยังล็อกอยู่', 'locked');
      var out = { task: m, server_now: now(), questions: null, session: null, preview: teacher };
      var closed = m.state === 'closed';

      if (m.type === 'exam' && !teacher) {
        var ses = sessionOf(id, user.email);
        out.session = ses ? sessionInfo(ses) : null;
        var inProgress = ses && !out.session.submitted_at;
        if (!closed && !inProgress) return out; // not started yet, or submitted and waiting for results
      }

      var best = bestByQ(subsOf(id, user.email));
      var hideScore = m.type === 'exam' && !closed && !teacher;
      var list;
      if (teacher) {
        // the teacher sees every question of every pool
        list = [];
        slotsOf(id).forEach(function (slot) {
          slot.pool.forEach(function (q) { list.push({ q: q, no: slot.no, pool: slot.pool.length > 1 ? slot.group : '' }); });
        });
      } else {
        list = questionsFor(id, user.email);
      }
      out.questions = list.map(function (item) {
        var q = item.q;
        var b = best[toNum(q.q, 1)];
        var choices = choicesOf(q);
        if (choices.length) {
          var showAns = teacher || (m.type === 'exam' ? closed : m.show_solution);
          return {
            q: toNum(q.q, 1), no: item.no, pool: item.pool || '', title: str(q.title), prompt: str(q.prompt),
            points: toNum(q.points, 10), choices: choices, tests: [],
            answer: showAns ? answerIndex(q) : null, // -1 = every choice is right
            my: b ? {
              choice: choices.map(function (c, i) { return choiceLabel(i) + ') ' + c; }).indexOf(str(b.code)),
              score: hideScore ? null : effScore(b),
            } : null,
          };
        }
        return {
          q: toNum(q.q, 1),
          no: item.no,
          pool: item.pool || '',
          title: str(q.title),
          prompt: str(q.prompt),
          starter: str(q.starter),
          points: toNum(q.points, 10),
          solution: teacher || (m.type === 'exam' ? closed : m.show_solution) ? str(q.solution) : '',
          tests: testsOf(id, q.q).map(function (x, i) {
            var hidden = toBool(x.hidden);
            return {
              input: str(x.input), expected: hidden && !closed && !teacher ? null : str(x.expected), hidden: hidden,
              check: m.type === 'exercise' ? outputCheck(m.id, toNum(q.q, 1), i, x.expected) : undefined,
            };
          }),
          my: b ? {
            code: str(b.code),
            passed: hideScore ? null : toNum(b.passed, 0),
            total: hideScore ? null : toNum(b.total, 0),
            score: hideScore ? null : effScore(b),
          } : null,
        };
      });
      return out;
    }

    function startExam(user, id) {
      var t = getTask(id, user);
      var m = meta(t);
      if (m.type !== 'exam') fail('งานนี้ไม่ใช่การสอบ');
      if (user.role === 'teacher') return taskDetail(user, id);
      if (m.state !== 'open') fail('การสอบนี้ยังไม่เปิดหรือปิดไปแล้ว');
      if (!sessionOf(id, user.email)) {
        var start = now();
        var deadline;
        if (examStart(t)) {
          deadline = examEnd(t);
          if (deadline && start >= deadline) fail('หมดเวลาสอบแล้ว');
        } else {
          deadline = m.time_limit_min ? start + m.time_limit_min * 60000 : 0;
          if (m.close_at && (!deadline || m.close_at < deadline)) deadline = m.close_at;
        }
        var pe = profileOf(user.email);
        db.append('ExamSessions', {
          task_id: m.id, email: user.email, name: user.name,
          started_at: stamp(start), deadline: deadline ? stamp(deadline) : '', submitted_at: '', tab_switches: 0,
          'class': pe.classes.join(', '), number: pe.number,
        });
      }
      return taskDetail(user, id);
    }

    function gradeChoice(q, choice) {
      var list = choicesOf(q);
      var i = str(choice).trim() === '' ? -1 : toNum(choice, -1);
      var valid = i >= 0 && i < list.length;
      var ans = answerIndex(q);
      var ok = valid && (ans < 0 || ans === i);
      var pts = toNum(q.points, 10);
      return {
        q: toNum(q.q, 1), passed: ok ? 1 : 0, total: 1, score: ok ? pts : 0, points: pts, details: [{ ok: ok, hidden: false }],
        code: valid ? choiceLabel(i) + ') ' + list[i] : '',
      };
    }

    function grade(taskId, q, code, outputs) {
      var tests = testsOf(taskId, q.q);
      var details = tests.map(function (t, i) {
        var o = outputs[i] || {};
        return { ok: !o.err && norm(o.out) === norm(t.expected), hidden: toBool(t.hidden) };
      });
      var passed = details.filter(function (d) { return d.ok; }).length;
      var pts = toNum(q.points, 10);
      var score = tests.length ? Math.round((pts * passed / tests.length) * 100) / 100 : 0;
      return { q: toNum(q.q, 1), passed: passed, total: tests.length, score: score, points: pts, details: details };
    }

    function submit(user, req) {
      var t = getTask(req.id, user);
      var m = meta(t);
      var teacher = user.role === 'teacher';
      var ses = null;
      if (!teacher) {
        if (m.type === 'exercise') {
          if (m.state !== 'open') fail('งานนี้ไม่เปิดรับคำตอบแล้ว');
        } else {
          ses = sessionOf(m.id, user.email);
          if (!ses) fail('ยังไม่ได้เริ่มสอบ');
          if (toTime(ses.submitted_at)) fail('ส่งข้อสอบไปแล้ว ส่งซ้ำไม่ได้');
          var dl = toTime(ses.deadline);
          if (dl && now() > dl + EXAM_GRACE_MS) fail('หมดเวลาสอบแล้ว');
          if (m.state === 'locked' || m.state === 'scheduled') fail('การสอบนี้ถูกล็อกแล้ว');
        }
      }
      var qs = teacher ? questionsOf(m.id) : questionsFor(m.id, user.email).map(function (x) { return x.q; });
      var results = [];
      var ps = teacher ? null : profileOf(user.email);
      var at = stamp(now()); // one time for the whole submit, so history can group it
      (req.answers || []).forEach(function (a) {
        var q = qs.filter(function (x) { return toNum(x.q, 1) === toNum(a.q, 0); })[0];
        if (!q) return;
        var code = str(a.code).slice(0, MAX_CODE);
        var g = choicesOf(q).length ? gradeChoice(q, a.choice) : grade(m.id, q, code, a.outputs || []);
        if (g.code !== undefined) { code = g.code; delete g.code; }
        results.push(g);
        if (teacher) return; // teacher previews are graded but not recorded
        db.append('Submissions', {
          id: env.uuid(), time: at, email: user.email, name: user.name, task_id: m.id, q: g.q,
          code: code, passed: g.passed, total: g.total, auto_score: g.score, teacher_score: '',
          'class': ps.classes.join(', '), number: ps.number,
        });
      });
      if (ses) {
        db.update('ExamSessions', ses._row, {
          submitted_at: stamp(now()),
          tab_switches: Math.max(toNum(ses.tab_switches, 0), toNum(req.tabSwitches, 0)),
        });
        return { submitted: true, results: null };
      }
      return { submitted: true, results: results };
    }

    function examEvent(user, req) {
      var ses = sessionOf(req.id, user.email);
      if (ses && !toTime(ses.submitted_at)) {
        db.update('ExamSessions', ses._row, {
          tab_switches: Math.max(toNum(ses.tab_switches, 0), toNum(req.tabSwitches, 0)),
        });
      }
      return true;
    }

    // A student's own submissions, newest first: one entry per Submit (rows that share a time).
    // Exam scores stay hidden until the exam closes, like everywhere else.
    function history(user) {
      var out = [];
      tasks().filter(function (t) { return visibleTo(t, user); }).forEach(function (t) {
        var m = meta(t);
        var titles = {};
        questionsOf(m.id).forEach(function (q) { titles[toNum(q.q, 0)] = str(q.title); });
        var groups = {};
        var last = null;
        // rows of one submit share a time (older rows may differ by a few ms)
        subsOf(m.id, user.email).map(function (s) { return [toTime(s.time), s]; })
          .sort(function (a, b) { return a[0] - b[0]; }).forEach(function (p) {
          var tm = p[0];
          var s = p[1];
          if (last === null || tm - last > 3000) groups[tm] = { task_id: m.id, title: m.title, type: m.type, points: m.points, time: tm, answers: [] };
          else tm = last;
          last = tm;
          var g = groups[tm];
          g.answers.push({ q: toNum(s.q, 0), title: titles[toNum(s.q, 0)] || '', passed: toNum(s.passed, 0), total: toNum(s.total, 0), score: effScore(s) });
        });
        var showScore = m.type !== 'exam' || m.state === 'closed';
        Object.keys(groups).forEach(function (k) {
          var g = groups[k];
          g.answers.sort(function (a, b) { return a.q - b.q; });
          g.score = g.answers.reduce(function (n, a) { return n + a.score; }, 0);
          if (!showScore) {
            g.score = null;
            g.answers.forEach(function (a) { a.score = null; a.passed = null; });
          }
          out.push(g);
        });
        if (m.type === 'exam') {
          var ses = sessionOf(m.id, user.email);
          if (ses && !toTime(ses.submitted_at) && !out.some(function (g) { return g.task_id === m.id; })) {
            out.push({ task_id: m.id, title: m.title, type: m.type, points: m.points, time: toTime(ses.started_at), answers: [], score: null, inProgress: true });
          }
        }
      });
      return out.sort(function (a, b) { return b.time - a.time; });
    }

    /* ---------------------------------------------------- teacher side */

    // One entry per student; cls = only students in that class ('' = everyone).
    function students(cls) {
      var cfg = config();
      var map = {};
      roster().forEach(function (r) {
        var e = lower(r.email);
        var m = map[e] || (map[e] = { email: e, name: '', classes: [], number: '' });
        if (!m.name && str(r.name).trim()) m.name = str(r.name).trim();
        if (!m.number && str(r.number).trim()) m.number = str(r.number).trim();
        var c = str(r['class']).trim();
        if (c && m.classes.indexOf(c) < 0) m.classes.push(c);
      });
      db.all('Submissions').concat(db.all('ExamSessions'), db.all('GameProgress')).forEach(function (s) {
        var e = lower(s.email);
        if (e && !map[e] && !isTeacher(e, cfg)) map[e] = { email: e, name: str(s.name), classes: [], number: '' };
      });
      var list = Object.keys(map).map(function (k) {
        var m = map[k];
        m['class'] = m.classes.join(', ');
        return m;
      });
      if (cls) list = list.filter(function (m) { return m.classes.indexOf(cls) >= 0; });
      var pad = function (n) { return n ? ('0000' + n).slice(-4) : '9999'; }; // no number yet = last
      return list.sort(function (a, b) {
        return (a['class'] + pad(a.number) + a.name).localeCompare(b['class'] + pad(b.number) + b.name, 'th');
      });
    }

    function adminTasks(req) {
      var cls = str(req && req['class']).trim();
      var inClass = null;
      if (cls) {
        inClass = {};
        students(cls).forEach(function (st) { inClass[st.email] = 1; });
      }
      return {
        sheetUrl: env.sheetUrl || '',
        classes: allClasses(),
        classroom: !!env.classroom,
        tasks: tasks().map(function (t) {
          var m = meta(t);
          var who = {};
          if (m.game) {
            db.all('GameProgress').forEach(function (r) {
              var e = lower(r.email);
              if (lower(r.game) === m.game && (!inClass || inClass[e])) who[e] = 1;
            });
          }
          subsOf(t.id).forEach(function (s) {
            var e = lower(s.email);
            if (!inClass || inClass[e]) who[e] = 1;
          });
          m.submitted = Object.keys(who).length;
          return m;
        }),
      };
    }

    function setClasses(req) {
      var t = getTask(req.id);
      var known = allClasses();
      var list = (req.classes || []).map(function (c) { return str(c).trim(); }).filter(function (c) { return c; });
      list.forEach(function (c) { if (known.indexOf(c) < 0) fail('ไม่รู้จักห้อง ' + c); });
      db.update('Tasks', t._row, { classes: list.join(', ') });
      return meta(getTask(req.id));
    }

    function rosterList(req) {
      return { classes: allClasses(), students: students(str(req && req['class']).trim()), classroom: !!env.classroom };
    }

    /* ---------------------------------------------- Google Classroom */

    function needClassroom() {
      if (!env.classroom) fail('ยังไม่ได้เปิด Google Classroom API ใน Apps Script (ดู README)', 'classroom');
      return env.classroom;
    }
    function courseLabel(c) {
      var n = str(c.name).trim();
      var sec = str(c.section).trim();
      return sec && n.indexOf(sec) < 0 ? n + ' ' + sec : n;
    }
    function classroomCourses() {
      var synced = {};
      roster().forEach(function (r) { if (str(r.course_id)) synced[str(r.course_id)] = 1; });
      return needClassroom().courses().map(function (c) {
        return { id: str(c.id), name: str(c.name), section: str(c.section), label: courseLabel(c), synced: !!synced[str(c.id)] };
      });
    }
    // Copies the students of the chosen courses into the Students sheet.
    // Existing rows are updated (numbers are kept); nobody is removed.
    function syncClassroom(req) {
      var cr = needClassroom();
      var ids = (req.courseIds || []).map(str);
      if (!ids.length) fail('เลือกอย่างน้อย 1 วิชา');
      var courses = cr.courses().filter(function (c) { return ids.indexOf(str(c.id)) >= 0; });
      var report = { courses: [], added: 0, updated: 0 };
      var pending = []; // new rows, written together at the end
      courses.forEach(function (c) {
        var label = courseLabel(c);
        var list = cr.students(str(c.id)) || [];
        var count = 0;
        list.forEach(function (st) {
          var email = lower(st.email);
          if (!email) return;
          count++;
          var rows = roster().filter(function (r) { return lower(r.email) === email; });
          if (pending.some(function (p) { return p.email === email && p.course_id === str(c.id); })) return;
          var same = rows.filter(function (r) { return str(r.course_id) === str(c.id); })[0] ||
            rows.filter(function (r) { return !str(r.course_id); })[0]; // a row the teacher typed in by hand
          var number = '';
          rows.forEach(function (r) { if (!number && str(r.number).trim()) number = str(r.number).trim(); });
          if (same) {
            var patch = { name: str(same.name).trim() || str(st.name), 'class': label, course_id: str(c.id) };
            var changed = Object.keys(patch).some(function (k) { return str(same[k]) !== patch[k]; });
            if (changed) db.update('Students', same._row, patch);
            report.updated++;
          } else {
            pending.push({ email: email, name: str(st.name), 'class': label, number: number, course_id: str(c.id) });
            report.added++;
          }
        });
        report.courses.push({ id: str(c.id), label: label, students: count });
      });
      if (db.appendMany) db.appendMany('Students', pending);
      else pending.forEach(function (r) { db.append('Students', r); });
      report.classes = allClasses();
      return report;
    }

    function setNumber(user, req) {
      if (user.role === 'teacher') fail('สำหรับนักเรียนเท่านั้น');
      var n = str(req.number).trim();
      if (!/^\d{1,3}$/.test(n) || Number(n) < 1) fail('เลขที่ต้องเป็นตัวเลข 1–999');
      var p = profileOf(user.email);
      if (!p.inRoster) fail('ไม่พบชื่อในรายชื่อนักเรียน — แจ้งครู');
      if (p.number) fail('บันทึกเลขที่ไปแล้ว ถ้าต้องการแก้ให้แจ้งครู');
      p.rows.forEach(function (r) { db.update('Students', r._row, { number: Number(n) }); });
      return userInfo(user.email, user.name, false);
    }

    function setStatus(req) {
      var t = getTask(req.id);
      var patch = {};
      if (req.status !== undefined) {
        patch.status = req.status;
        if (STATUS[lower(req.status)] === 'open' && STATUS[lower(t.status)] !== 'open') patch.opened_at = stamp(now());
      }
      if (req.open_at !== undefined) patch.open_at = req.open_at ? stamp(toTime(req.open_at)) : '';
      if (req.close_at !== undefined) patch.close_at = req.close_at ? stamp(toTime(req.close_at)) : '';
      if (req.show_solution !== undefined) patch.show_solution = req.show_solution ? 'TRUE' : 'FALSE';
      db.update('Tasks', t._row, patch);
      return meta(getTask(req.id));
    }

    function taskSubmissions(req) {
      var t = getTask(req.id);
      var m = meta(t);
      var slots = slotsOf(m.id);
      var qs = slots.map(function (slot) {
        var q = slot.pool[0];
        return {
          q: slot.no,
          title: slot.pool.length > 1 ? 'สุ่ม 1 จาก ' + slot.pool.length + ' โจทย์' : str(q.title),
          points: toNum(q.points, 10),
        };
      });
      var all = subsOf(m.id);
      var cls = str(req['class']).trim();
      var list = students(cls);
      if (!cls && m.classes.length) {
        // only the classes the task is for (plus anyone who already sent something)
        list = list.filter(function (st) {
          return !st.classes.length || st.classes.some(function (c) { return m.classes.indexOf(c) >= 0; }) ||
            all.some(function (s) { return lower(s.email) === st.email; });
        });
      }
      var rows = list.map(function (st) {
        var mine = all.filter(function (s) { return lower(s.email) === st.email; });
        var best = bestByQ(mine);
        var ses = sessionOf(m.id, st.email);
        return {
          student: st,
          attempts: mine.length,
          session: ses ? sessionInfo(ses) : null,
          total: mine.length ? sumBest(mine) : null,
          answers: slots.map(function (slot) {
            var picked = pickFor(slot, m.id, st.email, mine);
            var b = best[toNum(picked.q, 1)];
            return b ? {
              title: str(picked.title),
              id: str(b.id), code: str(b.code), passed: toNum(b.passed, 0), total: toNum(b.total, 0),
              auto_score: toNum(b.auto_score, 0), teacher_score: str(b.teacher_score).trim() === '' ? null : toNum(b.teacher_score, 0),
              time: toTime(b.time),
            } : null;
          }),
        };
      });
      return { task: m, questions: qs, rows: rows, classes: allClasses() };
    }

    function setScore(req) {
      var s = db.all('Submissions').filter(function (x) { return str(x.id) === str(req.subId); })[0];
      if (!s) fail('ไม่พบงานที่ส่ง');
      var v = str(req.score).trim();
      if (v !== '' && isNaN(Number(v))) fail('คะแนนต้องเป็นตัวเลข');
      db.update('Submissions', s._row, { teacher_score: v === '' ? '' : Number(v) });
      return true;
    }

    function gradebook(req) {
      var cls = str(req && req['class']).trim();
      var list = tasks().map(meta).filter(function (m) { return !m.game; });
      if (cls) list = list.filter(function (m) { return !m.classes.length || m.classes.indexOf(cls) >= 0; });
      var subs = db.all('Submissions');
      var rows = students(cls).map(function (st) {
        var scores = {};
        list.forEach(function (m) {
          var mine = subs.filter(function (s) { return lower(s.email) === st.email && str(s.task_id).trim() === m.id; });
          scores[m.id] = mine.length ? sumBest(mine) : null;
        });
        return { student: st, scores: scores };
      });
      return { tasks: list, rows: rows, classes: allClasses() };
    }

    /* ------------------------------------------------------ story games */

    // The Tasks row of a game decides who may play it (open / locked / classes), like any exercise.
    function gameTask(user, game) {
      game = lower(game);
      if (!GAMES[game]) fail('ไม่รู้จักเกม ' + game, 'notfound');
      var t = tasks().filter(function (x) { return lower(x.game) === game && visibleTo(x, user); })[0];
      if (!t) fail('เกมนี้ยังไม่เปิด', 'locked');
      var m = meta(t);
      if (user.role !== 'teacher' && (m.state === 'locked' || m.state === 'scheduled')) fail('เกมนี้ยังล็อกอยู่ รอครูเปิดก่อนนะ', 'locked');
      return m;
    }
    function gameRow(email, game) {
      return rowsWhere('GameProgress', 'email', email).filter(function (r) { return lower(r.game) === game; })[0] || null;
    }
    function doneOf(row) {
      var out = {};
      str(row && row.done).split(',').forEach(function (k) { if (k.trim()) out[k.trim()] = true; });
      return out;
    }
    function parseState(row) {
      try {
        var v = JSON.parse(str(row && row.state) || '{}');
        return v && typeof v === 'object' ? v : {};
      } catch (e) {
        return {};
      }
    }
    // A level opens once the level before it is passed (teachers may open any level).
    function levelOpen(game, done, level, teacher) {
      var need = GAMES[game].levels[level];
      if (need === undefined) return false;
      return teacher || !need || !!done[need];
    }
    function gameLoad(user, req) {
      var m = gameTask(user, req.game);
      var row = gameRow(user.email, m.game);
      return { task: m, state: parseState(row), done: doneOf(row), started: !!row };
    }
    /* req: { game, state?: { hero, name, drafts }, events?: [{ level, event: 'submit'|'answer'|'win', ok, detail, code }] }
       Passed levels are worked out here from 'win' events, in order, so a student cannot skip ahead. */
    function gameSave(user, req) {
      var m = gameTask(user, req.game);
      var teacher = user.role === 'teacher';
      if (!teacher && m.state === 'closed') fail('เกมนี้ปิดรับแล้ว', 'closed');
      var row = gameRow(user.email, m.game);
      var done = doneOf(row);
      var state = parseState(row);
      if (req.state && typeof req.state === 'object') {
        var next = {
          hero: str(req.state.hero).slice(0, 20),
          name: str(req.state.name).replace(/[\[\]|<>"]/g, '').slice(0, 20),
          drafts: {},
        };
        var drafts = req.state.drafts && typeof req.state.drafts === 'object' ? req.state.drafts : {};
        Object.keys(drafts).forEach(function (k) {
          if (GAMES[m.game].levels[k] !== undefined) next.drafts[k] = str(drafts[k]).slice(0, MAX_CODE);
        });
        state = next;
      }
      var text = JSON.stringify(state);
      if (text.length > MAX_GAME_STATE) fail('ข้อมูลเกมใหญ่เกินไป', 'toolarge');
      var p = profileOf(user.email);
      var events = (req.events || []).slice(0, MAX_GAME_EVENTS);
      var attempts = toNum(row && row.attempts, 0);
      var refused = [];
      events.forEach(function (ev) {
        var level = toNum(ev.level, 0);
        var kind = lower(ev.event);
        if (GAMES[m.game].levels[level] === undefined || ['submit', 'answer', 'win'].indexOf(kind) < 0) return;
        if (!levelOpen(m.game, done, level, teacher)) { refused.push(level); return; }
        if (kind === 'win') done[level] = true;
        else attempts++;
        db.append('GameLog', {
          time: stamp(now()), email: user.email, name: user.name, 'class': p.classes.join(', '), number: p.number,
          game: m.game, level: level, event: kind, ok: kind === 'win' || !!ev.ok,
          detail: str(ev.detail).slice(0, 500), code: str(ev.code).slice(0, MAX_CODE),
        });
      });
      var doneText = Object.keys(done).sort(function (a, b) { return a - b; }).join(',');
      var patch = { name: user.name, state: text, done: doneText, attempts: attempts, updated: stamp(now()) };
      if (row) db.update('GameProgress', row._row, patch);
      else db.append('GameProgress', Object.assign({ email: user.email, game: m.game, started: stamp(now()) }, patch));
      return { done: done, refused: refused };
    }

    // Teacher: everyone's progress in one game (students who never played are listed too).
    function gameHistory(req) {
      var game = lower(req.game);
      if (!GAMES[game]) fail('ไม่รู้จักเกม ' + game, 'notfound');
      var cfg = config();
      var cls = str(req['class']).trim();
      var rows = {};
      db.all('GameProgress').forEach(function (r) {
        if (lower(r.game) === game && lower(r.email) && !isTeacher(r.email, cfg)) rows[lower(r.email)] = r;
      });
      var list = students(cls);
      var known = {};
      list.forEach(function (st) { known[st.email] = 1; });
      if (!cls) {
        Object.keys(rows).forEach(function (e) {
          if (!known[e]) list.push({ email: e, name: str(rows[e].name), classes: [], number: '', 'class': '' });
        });
      }
      var g = GAMES[game];
      var task = tasks().filter(function (t) { return lower(t.game) === game; })[0];
      return {
        task: task ? meta(task) : null,
        classes: allClasses(),
        levels: Object.keys(g.levels).map(Number),
        main: g.main,
        students: list.map(function (st) {
          var r = rows[st.email];
          var done = doneOf(r);
          var state = parseState(r);
          var next = Object.keys(g.levels).map(Number).filter(function (k) { return g.main.indexOf(k) >= 0 && !done[k]; })[0] || 0;
          return {
            email: st.email, name: st.name || str(r && r.name), 'class': st['class'], number: st.number,
            hero: str(state.name), done: Object.keys(done).map(Number).sort(function (a, b) { return a - b; }),
            passed: g.main.filter(function (k) { return done[k]; }).length,
            current: r ? next : 0, attempts: toNum(r && r.attempts, 0),
            started: r ? toTime(r.started) : 0, updated: r ? toTime(r.updated) : 0,
          };
        }),
      };
    }
    // Teacher: one student's attempts, newest first.
    function gameLog(req) {
      var game = lower(req.game);
      var email = lower(req.email);
      var r = gameRow(email, game);
      return {
        email: email, state: parseState(r), done: doneOf(r),
        events: rowsWhere('GameLog', 'email', email).filter(function (x) { return lower(x.game) === game; }).map(function (x) {
          return { time: toTime(x.time), level: toNum(x.level, 0), event: str(x.event), ok: toBool(x.ok), detail: str(x.detail), code: str(x.code) };
        }).sort(function (a, b) { return b.time - a.time; }),
      };
    }

    /* ------------------------------------------------- lesson edits */

    // The lessons ship as files on the website; the teacher's edits are kept in the Lessons sheet
    // (one row per lesson) and shown instead. An empty content means "use the original file".
    function lessonEdits() {
      var out = {};
      db.all('Lessons').forEach(function (r) {
        var id = str(r.id).trim();
        if (id && str(r.content)) out[id] = { content: str(r.content), updated: toTime(r.updated) };
      });
      return out;
    }
    function lessonSave(user, req) {
      var id = str(req.id).trim();
      if (!/^[a-z0-9][a-z0-9_-]{0,60}$/i.test(id)) fail('รหัสบทเรียนไม่ถูกต้อง');
      var content = str(req.content).replace(/\r\n?/g, '\n');
      if (content.length > MAX_LESSON) fail('บทเรียนยาวเกินไป (สูงสุด ' + MAX_LESSON + ' ตัวอักษร)', 'toolarge');
      var row = db.all('Lessons').filter(function (r) { return str(r.id).trim() === id; })[0];
      var patch = { content: content, updated: stamp(now()), updated_by: user.email };
      if (row) db.update('Lessons', row._row, patch);
      else db.append('Lessons', Object.assign({ id: id }, patch));
      return lessonEdits()[id] || null;
    }

    /* -------------------------------------------------------- dispatch */

    function handle(req) {
      try {
        req = req || {};
        var a = req.action;
        if (a === 'login') return { ok: true, data: login(req) };
        if (a === 'lessons') return { ok: true, data: lessonEdits() }; // public, like the lesson files
        var user = auth(req);
        var data;
        if (a === 'me') data = userInfo(user.email, user.name, user.role === 'teacher');
        else if (a === 'setNumber') data = setNumber(user, req);
        else if (a === 'tasks') data = listTasks(user);
        else if (a === 'task') data = taskDetail(user, req.id);
        else if (a === 'startExam') data = startExam(user, req.id);
        else if (a === 'submit') data = submit(user, req);
        else if (a === 'examEvent') data = examEvent(user, req);
        else if (a === 'history') data = history(user);
        else if (a === 'setPref') data = setPref(user, req);
        else if (a === 'nbList') data = nbList(user);
        else if (a === 'nbGet') data = nbGet(user, req);
        else if (a === 'nbSave') data = nbSave(user, req);
        else if (a === 'nbShare') data = nbShare(user, req);
        else if (a === 'nbDelete') data = nbDelete(user, req);
        else if (a === 'gameLoad') data = gameLoad(user, req);
        else if (a === 'gameSave') data = gameSave(user, req);
        else {
          requireTeacher(user);
          if (a === 'adminTasks') data = adminTasks(req);
          else if (a === 'setClasses') data = setClasses(req);
          else if (a === 'roster') data = rosterList(req);
          else if (a === 'classroomCourses') data = classroomCourses();
          else if (a === 'syncClassroom') data = syncClassroom(req);
          else if (a === 'setStatus') data = setStatus(req);
          else if (a === 'taskSubmissions') data = taskSubmissions(req);
          else if (a === 'setScore') data = setScore(req);
          else if (a === 'gradebook') data = gradebook(req);
          else if (a === 'lessonSave') data = lessonSave(user, req);
          else if (a === 'gameHistory') data = gameHistory(req);
          else if (a === 'gameLog') data = gameLog(req);
          else fail('ไม่รู้จักคำสั่ง ' + a);
        }
        return { ok: true, data: data };
      } catch (e) {
        return { ok: false, error: str(e && e.message ? e.message : e), code: (e && e.code) || 'error' };
      }
    }

    return { handle: handle };
  }

  /* ------------------------------------------------------ sample data */

  var SAMPLE = {
    Tasks: [
      { id: 'ADV', type: 'exercise', game: 'adventure', title: 'Adventure Function', description: 'เกมผจญภัย 6 ด่าน (และด่านลับ) ฝึกเขียนฟังก์ชัน ต้องผ่านทีละด่าน ระบบบันทึกความคืบหน้าไว้ กลับมาเล่นต่อได้', status: 'open', order: 0 },
      {"id": "F1", "type": "exercise", "title": "แบบฝึกหัด: ฟังก์ชัน (def / return)", "description": "ได้โจทย์ 2 ข้อ (ง่าย 1 ข้อ · ยาก 1 ข้อ) **สุ่มเฉพาะคน** ไม่เหมือนเพื่อน · **เก็บ 5 คะแนน**\n\nเขียนโค้ดในฟังก์ชันให้ `return` ค่าที่ถูกต้อง โดย **ไม่ต้องแก้ส่วนล่าง** ที่เรียกใช้ฟังก์ชัน ส่งซ้ำได้ ระบบเก็บคะแนนที่ดีที่สุด", "status": "locked", "order": 5},
      { id: 'E1', type: 'exercise', title: 'แบบฝึกหัด 1: print และ input', description: 'ฝึกแสดงผลและรับข้อมูล', status: 'locked', order: 1 },
      { id: 'E2', type: 'exercise', title: 'แบบฝึกหัด 2: if / else', description: 'ฝึกเขียนเงื่อนไข', status: 'locked', order: 2 },
      { id: 'X1', type: 'exam', title: 'สอบย่อย 1: พื้นฐาน', description: 'มี 2 ข้อ เวลา 20 นาที ส่งได้ครั้งเดียว', status: 'open', time_limit_min: 20, order: 3 },
      { id: 'X2', type: 'exam', title: 'สอบย่อย 2: ลูป', description: 'ยังไม่เปิดสอบ', status: 'locked', time_limit_min: 30, order: 4 },
    ],
    Questions: [
      {"task_id": "F1", "q": 1, "title": "ยกกำลังสาม", "prompt": "เขียนฟังก์ชัน `cube(n)` ที่ **return** ค่า n ยกกำลัง 3\n\n**ตัวอย่าง** ป้อน `3` → แสดง `27`", "starter": "def cube(n):\n    # เขียนโค้ดตรงนี้\n    return 0\n\n\nn = int(input())\nprint(cube(n))\n", "solution": "def cube(n):\n    return n ** 3\n\n\nn = int(input())\nprint(cube(n))\n", "points": 2, "group": "A"},
      {"task_id": "F1", "q": 2, "title": "พื้นที่สี่เหลี่ยมผืนผ้า", "prompt": "เขียนฟังก์ชัน `rect_area(w, h)` ที่ **return** พื้นที่สี่เหลี่ยมผืนผ้า กว้าง w ยาว h\n\n**ตัวอย่าง** ป้อน `4` และ `5` → แสดง `20`", "starter": "def rect_area(w, h):\n    # เขียนโค้ดตรงนี้\n    return 0\n\n\nw = int(input())\nh = int(input())\nprint(rect_area(w, h))\n", "solution": "def rect_area(w, h):\n    return w * h\n\n\nw = int(input())\nh = int(input())\nprint(rect_area(w, h))\n", "points": 2, "group": "A"},
      {"task_id": "F1", "q": 3, "title": "เลขคู่หรือไม่", "prompt": "เขียนฟังก์ชัน `is_even(n)` ที่ **return** `True` ถ้า n เป็นเลขคู่ และ `False` ถ้าเป็นเลขคี่\n\n**ตัวอย่าง** ป้อน `4` → แสดง `True`", "starter": "def is_even(n):\n    # เขียนโค้ดตรงนี้\n    return False\n\n\nn = int(input())\nprint(is_even(n))\n", "solution": "def is_even(n):\n    return n % 2 == 0\n\n\nn = int(input())\nprint(is_even(n))\n", "points": 2, "group": "A"},
      {"task_id": "F1", "q": 4, "title": "ค่าที่มากกว่า", "prompt": "เขียนฟังก์ชัน `bigger(a, b)` ที่ **return** ค่าที่มากกว่าระหว่าง a กับ b (ถ้าเท่ากันให้ return ค่านั้น) **ห้ามใช้ `max()`**\n\n**ตัวอย่าง** ป้อน `3` และ `9` → แสดง `9`", "starter": "def bigger(a, b):\n    # เขียนโค้ดตรงนี้ (ห้ามใช้ max)\n    return 0\n\n\na = int(input())\nb = int(input())\nprint(bigger(a, b))\n", "solution": "def bigger(a, b):\n    if a > b:\n        return a\n    return b\n\n\na = int(input())\nb = int(input())\nprint(bigger(a, b))\n", "points": 2, "group": "A"},
      {"task_id": "F1", "q": 5, "title": "ราคารวม", "prompt": "เขียนฟังก์ชัน `total_price(price, qty)` ที่ **return** ราคารวม = ราคาต่อชิ้น × จำนวน\n\n**ตัวอย่าง** ป้อน `25` และ `4` → แสดง `100`", "starter": "def total_price(price, qty):\n    # เขียนโค้ดตรงนี้\n    return 0\n\n\nprice = int(input())\nqty = int(input())\nprint(total_price(price, qty))\n", "solution": "def total_price(price, qty):\n    return price * qty\n\n\nprice = int(input())\nqty = int(input())\nprint(total_price(price, qty))\n", "points": 2, "group": "A"},
      {"task_id": "F1", "q": 6, "title": "แฟกทอเรียล", "prompt": "เขียนฟังก์ชัน `factorial(n)` ที่ **return** n! = 1 × 2 × … × n (กำหนดให้ 0! = 1) ใช้ลูป **ห้าม import math**\n\n**ตัวอย่าง** ป้อน `5` → แสดง `120`", "starter": "def factorial(n):\n    # เขียนโค้ดตรงนี้\n    return 0\n\n\nn = int(input())\nprint(factorial(n))\n", "solution": "def factorial(n):\n    result = 1\n    for i in range(1, n + 1):\n        result = result * i\n    return result\n\n\nn = int(input())\nprint(factorial(n))\n", "points": 3, "group": "B"},
      {"task_id": "F1", "q": 7, "title": "ผลรวมของหลัก", "prompt": "เขียนฟังก์ชัน `sum_digits(n)` ที่ **return** ผลรวมของแต่ละหลักของจำนวนเต็มบวก n\n\n**ตัวอย่าง** ป้อน `1234` → แสดง `10` (1+2+3+4)", "starter": "def sum_digits(n):\n    # เขียนโค้ดตรงนี้\n    return 0\n\n\nn = int(input())\nprint(sum_digits(n))\n", "solution": "def sum_digits(n):\n    total = 0\n    while n > 0:\n        total = total + n % 10\n        n = n // 10\n    return total\n\n\nn = int(input())\nprint(sum_digits(n))\n", "points": 3, "group": "B"},
      {"task_id": "F1", "q": 8, "title": "ตัดเกรด", "prompt": "เขียนฟังก์ชัน `grade(score)` ที่ **return** เกรดเป็นข้อความ\n\n- 80 ขึ้นไป → `A`\n- 70–79 → `B`\n- 60–69 → `C`\n- 50–59 → `D`\n- ต่ำกว่า 50 → `F`\n\n**ตัวอย่าง** ป้อน `75` → แสดง `B`", "starter": "def grade(score):\n    # เขียนโค้ดตรงนี้\n    return \"\"\n\n\nscore = int(input())\nprint(grade(score))\n", "solution": "def grade(score):\n    if score >= 80:\n        return \"A\"\n    elif score >= 70:\n        return \"B\"\n    elif score >= 60:\n        return \"C\"\n    elif score >= 50:\n        return \"D\"\n    return \"F\"\n\n\nscore = int(input())\nprint(grade(score))\n", "points": 3, "group": "B"},
      {"task_id": "F1", "q": 9, "title": "นับสระ", "prompt": "เขียนฟังก์ชัน `count_vowels(text)` ที่ **return** จำนวนสระภาษาอังกฤษ (a e i o u ทั้งตัวเล็กและตัวใหญ่) ในข้อความ\n\n**ตัวอย่าง** ป้อน `Hello World` → แสดง `3`", "starter": "def count_vowels(text):\n    # เขียนโค้ดตรงนี้\n    return 0\n\n\ntext = input()\nprint(count_vowels(text))\n", "solution": "def count_vowels(text):\n    count = 0\n    for ch in text.lower():\n        if ch in \"aeiou\":\n            count = count + 1\n    return count\n\n\ntext = input()\nprint(count_vowels(text))\n", "points": 3, "group": "B"},
      {"task_id": "F1", "q": 10, "title": "นับเลขคู่", "prompt": "เขียนฟังก์ชัน `count_even(n)` ที่ **return** จำนวนเลขคู่ตั้งแต่ 1 ถึง n\n\n**ตัวอย่าง** ป้อน `10` → แสดง `5` (2, 4, 6, 8, 10)", "starter": "def count_even(n):\n    # เขียนโค้ดตรงนี้\n    return 0\n\n\nn = int(input())\nprint(count_even(n))\n", "solution": "def count_even(n):\n    count = 0\n    for i in range(1, n + 1):\n        if i % 2 == 0:\n            count = count + 1\n    return count\n\n\nn = int(input())\nprint(count_even(n))\n", "points": 3, "group": "B"},
      { task_id: 'E1', q: 1, title: 'สวัสดีชาวโลก', prompt: 'แสดงข้อความ `Hello, World!` ออกทางหน้าจอ', starter: '', solution: 'print("Hello, World!")', points: 5 },
      { task_id: 'E1', q: 2, title: 'บวกเลขสองจำนวน', prompt: 'รับจำนวนเต็ม 2 บรรทัด แล้วแสดงผลบวก\n\n**ตัวอย่าง** ป้อน `3` และ `5` → แสดง `8`', starter: 'a = int(input())\n', solution: 'a = int(input())\nb = int(input())\nprint(a + b)', points: 10 },
      { task_id: 'E2', q: 1, title: 'เลขคู่หรือเลขคี่', prompt: 'รับจำนวนเต็ม 1 จำนวน ถ้าเป็นเลขคู่ให้แสดง `คู่` ถ้าเป็นเลขคี่ให้แสดง `คี่`', starter: 'n = int(input())\n', solution: 'n = int(input())\nif n % 2 == 0:\n    print("คู่")\nelse:\n    print("คี่")', points: 10 },
      { task_id: 'X1', q: 1, title: 'ค่าที่มากที่สุด', prompt: 'รับจำนวนเต็ม 3 บรรทัด แล้วแสดงค่าที่มากที่สุด', starter: '', solution: 'a = int(input())\nb = int(input())\nc = int(input())\nprint(max(a, b, c))', points: 10 },
      { task_id: 'X1', q: 2, title: 'ตัดเกรด', prompt: 'รับคะแนน (0–100) แล้วแสดงเกรด\n\n- 80 ขึ้นไป → `A`\n- 70–79 → `B`\n- 60–69 → `C`\n- 50–59 → `D`\n- ต่ำกว่า 50 → `F`', starter: 'score = int(input())\n', solution: 'score = int(input())\nif score >= 80:\n    print("A")\nelif score >= 70:\n    print("B")\nelif score >= 60:\n    print("C")\nelif score >= 50:\n    print("D")\nelse:\n    print("F")', points: 10 },
      { task_id: 'X2', q: 1, title: 'ผลรวม 1 ถึง n', prompt: 'รับจำนวนเต็ม n แล้วแสดงผลรวม 1 + 2 + … + n', starter: '', solution: 'n = int(input())\nprint(sum(range(1, n + 1)))', points: 10 },
    ],
    Tests: [
      {"task_id": "F1", "q": 1, "input": "3", "expected": "27", "hidden": false},
      {"task_id": "F1", "q": 1, "input": "-2", "expected": "-8", "hidden": false},
      {"task_id": "F1", "q": 1, "input": "10", "expected": "1000", "hidden": true},
      {"task_id": "F1", "q": 1, "input": "0", "expected": "0", "hidden": true},
      {"task_id": "F1", "q": 2, "input": "4\n5", "expected": "20", "hidden": false},
      {"task_id": "F1", "q": 2, "input": "7\n3", "expected": "21", "hidden": false},
      {"task_id": "F1", "q": 2, "input": "12\n12", "expected": "144", "hidden": true},
      {"task_id": "F1", "q": 2, "input": "1\n0", "expected": "0", "hidden": true},
      {"task_id": "F1", "q": 3, "input": "4", "expected": "True", "hidden": false},
      {"task_id": "F1", "q": 3, "input": "7", "expected": "False", "hidden": false},
      {"task_id": "F1", "q": 3, "input": "0", "expected": "True", "hidden": true},
      {"task_id": "F1", "q": 3, "input": "-3", "expected": "False", "hidden": true},
      {"task_id": "F1", "q": 4, "input": "3\n9", "expected": "9", "hidden": false},
      {"task_id": "F1", "q": 4, "input": "8\n2", "expected": "8", "hidden": false},
      {"task_id": "F1", "q": 4, "input": "5\n5", "expected": "5", "hidden": true},
      {"task_id": "F1", "q": 4, "input": "-4\n-7", "expected": "-4", "hidden": true},
      {"task_id": "F1", "q": 5, "input": "25\n4", "expected": "100", "hidden": false},
      {"task_id": "F1", "q": 5, "input": "15\n3", "expected": "45", "hidden": false},
      {"task_id": "F1", "q": 5, "input": "199\n0", "expected": "0", "hidden": true},
      {"task_id": "F1", "q": 5, "input": "7\n13", "expected": "91", "hidden": true},
      {"task_id": "F1", "q": 6, "input": "5", "expected": "120", "hidden": false},
      {"task_id": "F1", "q": 6, "input": "1", "expected": "1", "hidden": false},
      {"task_id": "F1", "q": 6, "input": "0", "expected": "1", "hidden": true},
      {"task_id": "F1", "q": 6, "input": "10", "expected": "3628800", "hidden": true},
      {"task_id": "F1", "q": 7, "input": "1234", "expected": "10", "hidden": false},
      {"task_id": "F1", "q": 7, "input": "9", "expected": "9", "hidden": false},
      {"task_id": "F1", "q": 7, "input": "1005", "expected": "6", "hidden": true},
      {"task_id": "F1", "q": 7, "input": "99999", "expected": "45", "hidden": true},
      {"task_id": "F1", "q": 8, "input": "75", "expected": "B", "hidden": false},
      {"task_id": "F1", "q": 8, "input": "92", "expected": "A", "hidden": false},
      {"task_id": "F1", "q": 8, "input": "50", "expected": "D", "hidden": true},
      {"task_id": "F1", "q": 8, "input": "69", "expected": "C", "hidden": true},
      {"task_id": "F1", "q": 8, "input": "12", "expected": "F", "hidden": true},
      {"task_id": "F1", "q": 9, "input": "Hello World", "expected": "3", "hidden": false},
      {"task_id": "F1", "q": 9, "input": "Python", "expected": "1", "hidden": false},
      {"task_id": "F1", "q": 9, "input": "AEIOU aeiou", "expected": "10", "hidden": true},
      {"task_id": "F1", "q": 9, "input": "xyz", "expected": "0", "hidden": true},
      {"task_id": "F1", "q": 10, "input": "10", "expected": "5", "hidden": false},
      {"task_id": "F1", "q": 10, "input": "7", "expected": "3", "hidden": false},
      {"task_id": "F1", "q": 10, "input": "1", "expected": "0", "hidden": true},
      {"task_id": "F1", "q": 10, "input": "100", "expected": "50", "hidden": true},
      { task_id: 'E1', q: 1, input: '', expected: 'Hello, World!', hidden: false },
      { task_id: 'E1', q: 2, input: '3\n5', expected: '8', hidden: false },
      { task_id: 'E1', q: 2, input: '10\n-4', expected: '6', hidden: false },
      { task_id: 'E1', q: 2, input: '123\n877', expected: '1000', hidden: true },
      { task_id: 'E2', q: 1, input: '4', expected: 'คู่', hidden: false },
      { task_id: 'E2', q: 1, input: '7', expected: 'คี่', hidden: false },
      { task_id: 'E2', q: 1, input: '0', expected: 'คู่', hidden: true },
      { task_id: 'X1', q: 1, input: '1\n2\n3', expected: '3', hidden: false },
      { task_id: 'X1', q: 1, input: '9\n4\n7', expected: '9', hidden: true },
      { task_id: 'X1', q: 1, input: '-5\n-2\n-9', expected: '-2', hidden: true },
      { task_id: 'X1', q: 2, input: '85', expected: 'A', hidden: false },
      { task_id: 'X1', q: 2, input: '70', expected: 'B', hidden: true },
      { task_id: 'X1', q: 2, input: '59', expected: 'D', hidden: true },
      { task_id: 'X1', q: 2, input: '12', expected: 'F', hidden: true },
      { task_id: 'X2', q: 1, input: '10', expected: '55', hidden: false },
      { task_id: 'X2', q: 1, input: '1', expected: '1', hidden: true },
    ],
  };

  // Fills empty sheets with headers' sample rows. cfg: values for the Config sheet.
  function seed(db, cfg) {
    if (!db.all('Config').length) {
      db.append('Config', { key: 'CLIENT_ID', value: cfg.CLIENT_ID || '', note: 'OAuth Client ID จาก Google Cloud (ต้องตรงกับ config.js)' });
      db.append('Config', { key: 'TEACHERS', value: cfg.TEACHERS || '', note: 'อีเมลครู คั่นด้วยจุลภาค' });
      db.append('Config', { key: 'ALLOWED_DOMAIN', value: cfg.ALLOWED_DOMAIN || '', note: 'เช่น school.ac.th (เว้นว่าง = อีเมลอะไรก็ได้)' });
    }
    if (!db.all('Tasks').length) {
      ['Tasks', 'Questions', 'Tests'].forEach(function (name) {
        SAMPLE[name].forEach(function (row) { db.append(name, row); });
      });
    }
  }

  return { HEADERS: HEADERS, TEXT_COLUMNS: TEXT_COLUMNS, FEATURES: FEATURES, create: create, seed: seed, norm: norm, outputCheck: outputCheck };
})();

/* ===================== Google Apps Script adapter =====================
   วิธีติดตั้งอยู่ใน README.md — หลังวางโค้ดนี้ ให้รันฟังก์ชัน setup() หนึ่งครั้ง */

var WRITE_ACTIONS = { submit: 1, startExam: 1, examEvent: 1, setStatus: 1, setScore: 1, setClasses: 1, syncClassroom: 1, setNumber: 1, setPref: 1, nbSave: 1, nbShare: 1, nbDelete: 1, lessonSave: 1 };
// Actions that need no lock: they only add rows with appendRow (atomic) or rewrite one existing row
// in place (rows never move or get deleted). Without a lock, 60 students can submit at the same second;
// with one, Apps Script serves them one by one and most time out (seen in a load test: 55 of 60 failed).
// nbSave with an id is the same; nbSave without an id appends a new notebook under the spreadsheet lock.
var LOCK_FREE = { submit: 1, startExam: 1, examEvent: 1, nbShare: 1, nbDelete: 1 };
var OWN_SHEET_ACTIONS = { nbSave: 1, setPref: 1 };

function doGet() {
  return json_({ ok: true, data: 'PyClass API พร้อมใช้งาน' });
}

function doPost(e) {
  var req;
  try {
    req = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: 'คำขอไม่ถูกต้อง' });
  }
  var lock = null;
  if (WRITE_ACTIONS[req.action] && !LOCK_FREE[req.action] && !(req.action === 'nbSave' && req.id)) {
    // Notebook/pref writes touch only their own sheets, so they use the spreadsheet's lock and never
    // queue behind exercise submissions (which use the script lock).
    lock = OWN_SHEET_ACTIONS[req.action] ? (LockService.getDocumentLock() || LockService.getScriptLock()) : LockService.getScriptLock();
    if (!lock.tryLock(20000)) return json_({ ok: false, error: 'ระบบกำลังยุ่ง กำลังลองใหม่…', code: 'busy' });
  }
  try {
    return json_(core_().handle(req));
  } finally {
    if (lock) lock.releaseLock();
  }
}

/* รันครั้งแรกครั้งเดียว: สร้างชีตทั้งหมด ใส่หัวตาราง และใส่งานตัวอย่าง */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(PyClassCore.HEADERS).forEach(function (name) {
    var sh = ss.getSheetByName(name);
    var head = PyClassCore.HEADERS[name];
    if (sh && sh.getLastColumn() > 0) {
      sheetDb_(ss).columns(name); // existing sheet: only add the new columns at the end
      return;
    }
    sh = sh || ss.insertSheet(name);
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#e8f0fe');
    sh.setFrozenRows(1);
    head.forEach(function (col, j) {
      if (PyClassCore.TEXT_COLUMNS.indexOf(col) >= 0) {
        sh.getRange(2, j + 1, sh.getMaxRows() - 1, 1).setNumberFormat('@').setWrap(true);
      }
    });
  });
  var blank = ss.getSheetByName('Sheet1') || ss.getSheetByName('ชีต1');
  if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);
  PyClassCore.seed(sheetDb_(ss), { TEACHERS: Session.getActiveUser().getEmail() });
  getSecret_();
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function core_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  return PyClassCore.create({
    db: sheetDb_(ss),
    now: function () { return Date.now(); },
    stamp: function (ms) { return new Date(ms); },
    uuid: function () { return Utilities.getUuid(); },
    signToken: signToken_,
    verifyToken: verifyToken_,
    verifyGoogle: verifyGoogle_,
    sheetUrl: ss.getUrl(),
    classroom: classroom_(),
  });
}

/* Google Classroom (Advanced Service "Classroom"). Returns null until the service is turned on,
   so the rest of PyClass keeps working without it. */
function classroom_() {
  if (typeof Classroom === 'undefined') return null;
  return {
    courses: function () {
      var out = [];
      var token;
      do {
        var r = Classroom.Courses.list({ teacherId: 'me', courseStates: ['ACTIVE'], pageSize: 100, pageToken: token });
        (r.courses || []).forEach(function (c) { out.push({ id: c.id, name: c.name, section: c.section || '' }); });
        token = r.nextPageToken;
      } while (token);
      return out;
    },
    students: function (courseId) {
      var out = [];
      var token;
      do {
        var r = Classroom.Courses.Students.list(courseId, { pageSize: 100, pageToken: token });
        (r.students || []).forEach(function (s) {
          var p = s.profile || {};
          out.push({ email: p.emailAddress || '', name: (p.name && p.name.fullName) || '' });
        });
        token = r.nextPageToken;
      } while (token);
      return out;
    },
  };
}

/* Each sheet: header in row 1, one object per row. Rows are read once per request. */
function sheetDb_(ss) {
  var cache = {}; // rows per sheet, kept up to date by every write in this request
  var heads = {}; // header per sheet
  // Sheets added in newer versions (Prefs, Notebooks) are created on first use.
  function sheet(name) {
    var sh = ss.getSheetByName(name);
    if (sh) return sh;
    var head = PyClassCore.HEADERS[name];
    if (!head) throw new Error('ไม่พบชีต ' + name + ' — ให้รันฟังก์ชัน setup() ก่อน');
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#e8f0fe');
    sh.setFrozenRows(1);
    head.forEach(function (c, j) {
      if (PyClassCore.TEXT_COLUMNS.indexOf(c) >= 0) sh.getRange(2, j + 1, sh.getMaxRows() - 1, 1).setNumberFormat('@');
    });
    return sh;
  }
  // Header of a sheet; columns added in newer versions are appended on first write, so old data stays.
  function header(sh, name) {
    if (heads[name]) return heads[name];
    var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); });
    var want = PyClassCore.HEADERS[name] || [];
    var missing = want.filter(function (c) { return head.indexOf(c) < 0; });
    if (missing.length) {
      var start = head.length + 1;
      sh.getRange(1, start, 1, missing.length).setValues([missing]).setFontWeight('bold').setBackground('#e8f0fe');
      missing.forEach(function (c, j) {
        if (PyClassCore.TEXT_COLUMNS.indexOf(c) >= 0) sh.getRange(2, start + j, sh.getMaxRows() - 1, 1).setNumberFormat('@');
      });
      head = head.concat(missing);
    }
    heads[name] = head;
    return head;
  }
  // Keep text that looks like a formula (=, +, -, @) as plain text
  function cell(v) {
    if (v === undefined || v === null) return '';
    if (typeof v === 'string' && /^[=+\-@]/.test(v)) return "'" + v;
    return v;
  }
  return {
    columns: function (name) { return header(sheet(name), name); },
    // Rows whose column `col` equals `value` (case-insensitive), without reading the whole sheet.
    find: function (name, col, value) {
      var want = String(value).toLowerCase();
      if (cache[name]) return cache[name].filter(function (r) { return String(r[col]).toLowerCase() === want; });
      var sh = ss.getSheetByName(name);
      if (!sh) return [];
      var last = sh.getLastRow();
      if (last < 2 || !want) return [];
      var head = header(sh, name);
      var c = head.indexOf(col);
      if (c < 0) return [];
      var hits = sh.getRange(2, c + 1, last - 1, 1).createTextFinder(String(value)).matchEntireCell(true).matchCase(false).findAll();
      return hits.map(function (h) {
        var row = h.getRow();
        var vals = sh.getRange(row, 1, 1, head.length).getValues()[0];
        var obj = { _row: row };
        head.forEach(function (k, j) { if (k) obj[k] = vals[j]; });
        return obj;
      });
    },
    all: function (name) {
      if (cache[name]) return cache[name];
      // a sheet that is made on first write reads as empty until then (no sheet is made on a read)
      if ((name === 'Prefs' || name === 'Notebooks') && !ss.getSheetByName(name)) return (cache[name] = []);
      var sh = sheet(name);
      var values = sh.getDataRange().getValues();
      var head = values[0].map(function (h) { return String(h).trim(); });
      var rows = [];
      for (var i = 1; i < values.length; i++) {
        var row = values[i];
        if (row.every(function (v) { return v === ''; })) continue;
        var obj = { _row: i + 1 };
        head.forEach(function (h, j) { if (h) obj[h] = row[j]; });
        rows.push(obj);
      }
      cache[name] = rows;
      return rows;
    },
    // One row: appendRow is atomic, so concurrent requests never write over each other's row.
    append: function (name, obj) {
      var sh = sheet(name);
      var head = header(sh, name);
      sh.appendRow(head.map(function (h) { return cell(obj[h]); }));
      if (cache[name]) {
        var r = { _row: sh.getLastRow() };
        head.forEach(function (h) { r[h] = obj[h] === undefined || obj[h] === null ? '' : obj[h]; });
        cache[name].push(r);
      }
    },
    // Many rows in one write (much faster than one appendRow per row).
    appendMany: function (name, objs) {
      if (!objs.length) return;
      var sh = sheet(name);
      var head = header(sh, name);
      var start = sh.getLastRow() + 1;
      sh.getRange(start, 1, objs.length, head.length)
        .setValues(objs.map(function (o) { return head.map(function (h) { return cell(o[h]); }); }));
      if (cache[name]) {
        objs.forEach(function (o, i) {
          var r = { _row: start + i };
          head.forEach(function (h) { r[h] = o[h] === undefined || o[h] === null ? '' : o[h]; });
          cache[name].push(r);
        });
      }
    },
    update: function (name, row, patch) {
      var sh = sheet(name);
      var head = header(sh, name);
      var cols = Object.keys(patch).map(function (k) { return [head.indexOf(k), k]; }).filter(function (x) { return x[0] >= 0; });
      if (!cols.length) return;
      cols.sort(function (a, b) { return a[0] - b[0]; });
      var lo = cols[0][0];
      var hi = cols[cols.length - 1][0];
      if (hi - lo + 1 === cols.length) {
        // neighbouring columns: one write
        sh.getRange(row, lo + 1, 1, cols.length).setValues([cols.map(function (x) { return cell(patch[x[1]]); })]);
      } else {
        cols.forEach(function (x) { sh.getRange(row, x[0] + 1).setValue(cell(patch[x[1]])); });
      }
      if (cache[name]) {
        cache[name].forEach(function (r) {
          if (r._row === row) cols.forEach(function (x) { r[x[1]] = patch[x[1]]; });
        });
      }
    },
  };
}

function getSecret_() {
  var props = PropertiesService.getScriptProperties();
  var s = props.getProperty('TOKEN_SECRET');
  if (!s) {
    s = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty('TOKEN_SECRET', s);
  }
  return s;
}

function signToken_(payload) {
  var body = Utilities.base64EncodeWebSafe(JSON.stringify(payload), Utilities.Charset.UTF_8);
  var sig = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(body, getSecret_()));
  return body + '.' + sig;
}

function verifyToken_(token) {
  var parts = String(token).split('.');
  if (parts.length !== 2) return null;
  var sig = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(parts[0], getSecret_()));
  if (sig !== parts[1]) return null;
  return JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString('UTF-8'));
}

function verifyGoogle_(idToken) {
  var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken), {
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) return null;
  return JSON.parse(res.getContentText());
}
