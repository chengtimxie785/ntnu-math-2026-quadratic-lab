// 展示模式：不連伺服器，在瀏覽器裡模擬後端（Supabase RPC）的回應
//
// 啟用方式：網址加上 ?demo（見 config.js）。
// 用途：讓沒有帳號的人（例如授課老師）免登入看到老師端與學生端兩種視角。
//   * 所有資料存在這台電腦的 localStorage，不會影響別人，也不會動到正式資料庫。
//   * 視角存在 sessionStorage（每個分頁各自獨立）：可以開兩個分頁，一個老師、一個學生。
//     兩個分頁讀寫同一份 localStorage，靠原本的 4 秒輪詢互相同步。
//   * 第一次開啟時放入 8 位虛構的示範學生與作答紀錄，讓看板一開始就有內容。
//
// 函式名稱、參數、回傳格式都和 supabase/*.sql 的同名函式一致，前端其他程式不用分辨是不是展示模式。

import { makeLevel } from './quiz/gen.js';
import { PAGE_NAMES } from './settings.js';

const DATA_KEY = 'qlab-demo-v1';
const ROLE_KEY = 'qlab-demo-role';
export const DEMO_EMAIL = 'demo-teacher@example.com';
export const ME_SID = 'S00';            // 學生視角使用的帳號
const ME_TOKEN = 'demo-student-token';

// ---------- 視角（老師／學生），每個分頁各自記住 ----------
export function getRole() {
  try {
    const q = new URLSearchParams(location.search).get('as');
    if (q === 'student' || q === 'teacher') sessionStorage.setItem(ROLE_KEY, q);
    return sessionStorage.getItem(ROLE_KEY) === 'student' ? 'student' : 'teacher';
  } catch (_) { return 'teacher'; }
}
export function setRole(role) {
  try { sessionStorage.setItem(ROLE_KEY, role); } catch (_) { /* 私密模式 */ }
}
export const demoToken = () => (getRole() === 'student' ? ME_TOKEN : null);

// ---------- 資料 ----------
const SEED_STUDENTS = [
  ['S01', '頂點王'], ['S02', '拋物線'], ['S03', '對稱軸'], ['S04', '開口向上'],
  ['S05', 'a 大師'], ['S06', '小k'], ['S07', '描點達人'], ['S08', '函數迷'],
];
// 示範學生目前所在的頁面（學生動態用）
const SEED_PAGES = ['plot', 'plot', 'axis', 'quiz2', 'quiz1', 'quizhub', 'plot', 'home'];

const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pts = (ok, ms) => (ok ? 20 + Math.max(0, 10 - Math.floor((Math.max(1, Math.ceil(ms / 1000)) - 1) / 2)) : 0);

// 示範作答：同一關全班做同一組題目，答對機率依每個人的程度不同，答錯時選一個錯誤選項
function seedEvents() {
  const events = [];
  const skill = [0.92, 0.85, 0.8, 0.72, 0.65, 0.58, 0.5, 0.42];
  const levelsDone = [[1, 2, 3, 4, 5], [1, 2, 3, 4], [1, 2, 3], [1, 2, 3, 5], [1, 2], [1, 2, 4], [1, 3], [1]];
  const sets = {};
  for (let lv = 1; lv <= 5; lv++) sets[lv] = makeLevel(lv, new Set());
  SEED_STUDENTS.forEach(([sid], i) => {
    for (const lv of levelsDone[i]) {
      sets[lv].forEach((q, slot) => {
        const ok = Math.random() < skill[i];
        const wrongs = q.choices.map((_, j) => j).filter((j) => j !== q.answer);
        const picked = ok ? q.answer : wrongs[rand(0, wrongs.length - 1)];
        const ms = rand(1500, 16000);
        events.push({
          sid, demo: false, page: `quiz${lv}`, correct: ok, t: Date.now() - rand(60, 900) * 1000,
          p: {
            sig: q.sig, slot, level: lv, src: q.src ?? lv, type: q.type, prompt: q.promptText, promptHtml: q.prompt, graph: q.graph,
            choices: q.choices.map((c) => ({ text: c.text, html: c.html, mis: c.mis })),
            answer: q.answer, picked, pickedText: q.choices[picked].text,
            mis: ok ? null : (q.choices[picked].mis || 'other'), explain: q.explain, ms, pts: pts(ok, ms),
          },
        });
      });
    }
  });
  return events;
}

function seed() {
  return {
    settings: { unlocked: Object.keys(PAGE_NAMES), flags: {}, login_mode: 'normal' },
    roster: [
      { student_id: ME_SID, name: '你（學生視角）', email: null, role: 'student', nickname: '我', active: true, is_temp: true, has_pin: false },
      ...SEED_STUDENTS.map(([sid, nick], i) => ({
        student_id: sid, name: `示範學生 ${String(i + 1).padStart(2, '0')}`, email: null, role: 'student',
        nickname: nick, active: true, is_temp: false, has_pin: true, seed: true,
      })),
    ],
    admins: [{ email: DEMO_EMAIL, note: '展示用老師帳號' }],
    presence: {},          // 只記學生視角分頁的回報：{ S00: { page, t } }
    events: seedEvents(),
  };
}

function load() {
  try {
    const d = JSON.parse(localStorage.getItem(DATA_KEY) || 'null');
    if (d && d.settings && Array.isArray(d.roster)) return d;
  } catch (_) { /* 資料壞掉就重建 */ }
  const d = seed();
  save(d);
  return d;
}
function save(d) {
  try { localStorage.setItem(DATA_KEY, JSON.stringify(d)); } catch (_) { /* 私密模式：只在這次有效 */ }
}
export function resetDemo() {
  try { localStorage.removeItem(DATA_KEY); } catch (_) { /* 忽略 */ }
  // 學生視角看過的題目紀錄也一併清掉
  try { Object.keys(localStorage).filter((k) => k.startsWith(`qlab-seen-${ME_SID}-`)).forEach((k) => localStorage.removeItem(k)); } catch (_) { /* 忽略 */ }
}

// ---------- 共用計算 ----------
const sidOf = (tok) => (tok === ME_TOKEN ? ME_SID : null);
const isTeacher = () => getRole() === 'teacher';
const person = (d, sid) => d.roster.find((r) => r.student_id === sid);
function fail(msg) { throw new Error(msg); }
function requireAdmin() { if (!isTeacher()) fail('需要管理員權限（請切換到老師視角）。'); }

function state(d, tok) {
  const sid = sidOf(tok);
  const r = sid && person(d, sid);
  const me = r && r.active ? { student_id: r.student_id, role: r.role, nickname: r.nickname || null } : null;
  return {
    me, admin: isTeacher(),
    unlocked: d.settings.unlocked, flags: d.settings.flags, login_mode: d.settings.login_mode,
  };
}

// 每人每關的分數（加總每一題最新的分數）
function levelScores(d) {
  const m = new Map();
  for (const e of d.events) {
    if (e.p?.pts == null) continue;
    const key = `${e.sid}|${e.demo}|${e.p.level}`;
    const s = m.get(key) || { sid: e.sid, demo: e.demo, level: e.p.level, score: 0, ms: 0 };
    s.score += e.p.pts; s.ms += e.p.ms;
    m.set(key, s);
  }
  return [...m.values()];
}
// 依分數排名（同分比時間），rank 與 SQL 的 rank() 相同：同分同名次
function ranked(list) {
  const s = [...list].sort((x, y) => y.total - x.total || x.ms - y.ms);
  let rank = 0;
  return s.map((x, i) => {
    if (!i || s[i - 1].total !== x.total || s[i - 1].ms !== x.ms) rank = i + 1;
    return { ...x, rank };
  });
}
function boards(d, tok) {
  const sid = sidOf(tok);
  const active = (s) => { const r = person(d, s); return r && r.active; };
  const ls = levelScores(d).filter((s) => !s.demo && s.sid && active(s.sid));
  const nick = (s) => person(d, s)?.nickname || '（未取暱稱）';
  const tot = new Map();
  for (const s of ls) {
    const t = tot.get(s.sid) || { sid: s.sid, total: 0, levels: 0, ms: 0 };
    t.total += s.score; t.levels += 1; t.ms += s.ms;
    tot.set(s.sid, t);
  }
  const all = ranked([...tot.values()]);
  const levels = {}, mine = {};
  for (let lv = 1; lv <= 6; lv++) {
    const rows = ranked(ls.filter((s) => s.level === lv).map((s) => ({ sid: s.sid, total: s.score, ms: s.ms })));
    if (rows.length) levels[lv] = rows.filter((r) => r.rank <= 10).map((r) => ({ rank: r.rank, nickname: nick(r.sid), total: r.total, me: r.sid === sid }));
    const m = rows.find((r) => r.sid === sid);
    if (m) mine[lv] = { rank: m.rank, total: m.total };
  }
  const me = all.find((r) => r.sid === sid);
  return {
    all: all.filter((r) => r.rank <= 10).map((r) => ({ rank: r.rank, nickname: nick(r.sid), total: r.total, levels: r.levels, me: r.sid === sid })),
    me: me ? { rank: me.rank, total: me.total, levels: me.levels } : null,
    levels, mine,
  };
}

function quizStats(d) {
  const ans = d.events.filter((e) => !e.demo && e.p && e.p.level >= 1 && e.p.level <= 6);
  const byLevel = {};
  for (const e of ans) {
    const s = byLevel[e.p.level] || (byLevel[e.p.level] = { level: e.p.level, players: new Set(), answers: 0, correct: 0 });
    s.players.add(e.sid); s.answers += 1; if (e.correct) s.correct += 1;
  }
  const levels = Object.values(byLevel).sort((x, y) => x.level - y.level)
    .map((s) => ({ level: s.level, players: s.players.size, answers: s.answers, correct: s.correct }));
  const misMap = {};
  for (const e of ans) {
    if (e.correct !== false) continue;
    const k = `${e.p.level}|${e.p.mis}`;
    (misMap[k] || (misMap[k] = { level: e.p.level, mis: e.p.mis, s: new Set() })).s.add(e.sid);
  }
  const mis = Object.values(misMap).map((m) => ({ level: m.level, mis: m.mis, students: m.s.size })).sort((x, y) => y.students - x.students);
  const bySig = {};
  for (const e of ans) (bySig[e.p.sig] || (bySig[e.p.sig] = [])).push(e);
  const wrong = Object.entries(bySig)
    .filter(([, es]) => es.some((e) => !e.correct))
    .map(([sig, es]) => {
      const latest = [...es].sort((x, y) => y.t - x.t)[0];
      const picks = {};
      const pk = {};
      for (const e of es) if (e.p.pickedText != null) (pk[e.p.pickedText] || (pk[e.p.pickedText] = new Set())).add(e.sid);
      for (const [t, s] of Object.entries(pk)) picks[t] = s.size;
      return {
        sig, q: latest.p, picks,
        answers: new Set(es.map((e) => e.sid)).size,
        wrong: new Set(es.filter((e) => !e.correct).map((e) => e.sid)).size,
      };
    })
    .sort((x, y) => y.wrong - x.wrong || y.answers - x.answers).slice(0, 80);
  return { levels, mis, wrong, leaderboard: [] };
}

// ---------- 模擬的 RPC ----------
const H = {
  get_login_mode: (d) => d.settings.login_mode,
  get_state: (d, { tok }) => state(d, tok),
  ping(d, { tok, pg }) {
    const sid = sidOf(tok);
    if (sid && /^[a-z0-9]{1,20}$/.test(pg || '')) { d.presence[sid] = { page: pg, t: Date.now() }; save(d); }
    return state(d, tok);
  },
  login_pin: () => fail('展示模式不需要登入。'),
  login_google: () => fail('展示模式不需要登入。'),
  logout: () => null,
  set_nickname(d, { tok, nick }) {
    const sid = sidOf(tok);
    if (!sid) fail('請先切換到學生視角。');
    const n = String(nick || '').trim();
    if (n.length < 1 || n.length > 8) fail('暱稱要 1 到 8 個字。');
    if (d.roster.some((r) => r.student_id !== sid && (r.nickname || '').trim().toLowerCase() === n.toLowerCase())) fail('這個暱稱已經有人用了，請換一個。');
    person(d, sid).nickname = n; save(d);
    return n;
  },
  log_event(d, { tok, pg, k, p, ok }) {
    const sid = sidOf(tok);
    if (!sid && !isTeacher()) fail('請重新登入');
    if (!/^quiz[1-6]$/.test(pg) || k !== 'answer' || !p) return null;
    const dm = !sid;
    d.events = d.events.filter((e) => !(e.page === pg && e.sid === sid && e.demo === dm && e.p.slot === p.slot));
    d.events.push({ sid, demo: dm, page: pg, correct: !!ok, t: Date.now(), p: { ...p, pts: pts(!!ok, p.ms) } });
    save(d);
    return null;
  },
  submit_quiz(d, { tok, lv }) {
    const sid = sidOf(tok), dm = !sid;
    return levelScores(d).find((s) => s.level === lv && s.sid === sid && s.demo === dm)?.score || 0;
  },
  my_quiz_best(d, { tok }) {
    const sid = sidOf(tok);
    return Object.fromEntries(levelScores(d).filter((s) => s.sid === sid && sid && !s.demo).map((s) => [String(s.level), s.score]));
  },
  quiz_boards: (d, { tok }) => boards(d, tok),

  // ----- 管理員 -----
  admin_overview(d) {
    requireAdmin();
    const online = (r) => (r.student_id === ME_SID ? true : !!r.seed);
    return {
      unlocked: d.settings.unlocked, flags: d.settings.flags, login_mode: d.settings.login_mode,
      roster: d.roster.map((r) => ({ ...r, online: r.active && online(r) }))
        .sort((x, y) => x.is_temp - y.is_temp || (y.role > x.role) - (y.role < x.role) || (x.student_id > y.student_id) - (x.student_id < y.student_id)),
      admins: d.admins,
    };
  },
  admin_presence(d) {
    requireAdmin();
    return d.roster.filter((r) => r.active && r.role === 'student').map((r) => {
      if (r.student_id === ME_SID) {
        const p = d.presence[ME_SID];
        return { student_id: r.student_id, name: r.name, nickname: r.nickname, is_temp: r.is_temp,
          page: p?.page || null, age: p ? Math.floor((Date.now() - p.t) / 1000) : null, login: true };
      }
      const i = r.seed ? SEED_STUDENTS.findIndex(([s]) => s === r.student_id) : -1;
      return { student_id: r.student_id, name: r.name, nickname: r.nickname, is_temp: r.is_temp,
        page: i >= 0 ? SEED_PAGES[i] : null, age: i >= 0 ? rand(0, 4) : null, login: i >= 0 };
    });
  },
  admin_quiz_stats(d) { requireAdmin(); return quizStats(d); },
  admin_set_setting(d, { k, v }) {
    requireAdmin();
    if (!['unlocked', 'flags', 'login_mode'].includes(k)) fail('未知的設定');
    d.settings[k] = v; save(d);
    return null;
  },
  admin_upsert_person(d, { sid, nm, em, rl, tmp }) {
    requireAdmin();
    const id = String(sid || '').trim().toUpperCase();
    if (!id) fail('請輸入學號或代號');
    const email = String(em || '').trim().toLowerCase() || null;
    if (email && d.roster.some((r) => r.student_id !== id && r.email === email)) fail('這個 email 已經有人用了');
    const r = person(d, id);
    const fields = { name: String(nm || '').trim() || null, email, role: rl === 'teacher' ? 'teacher' : 'student', is_temp: !!tmp };
    if (r) Object.assign(r, fields);
    else d.roster.push({ student_id: id, nickname: null, active: true, has_pin: false, ...fields });
    save(d);
    return null;
  },
  admin_set_active(d, { sid, on_ }) {
    requireAdmin();
    if (sid === ME_SID && !on_) fail('這是學生視角正在使用的展示帳號，不能停用。');
    person(d, sid).active = !!on_; save(d);
    return null;
  },
  admin_new_pin(d, { sid }) {
    requireAdmin();
    person(d, sid).has_pin = true; save(d);
    return String(rand(0, 9999)).padStart(4, '0');
  },
  admin_set_nickname(d, { sid, nick }) {
    requireAdmin();
    person(d, sid).nickname = String(nick || '').trim() || null; save(d);
    return null;
  },
  admin_delete_person(d, { sid }) {
    requireAdmin();
    if (sid === ME_SID) fail('這是學生視角正在使用的展示帳號，不能刪除。');
    d.roster = d.roster.filter((r) => r.student_id !== sid); save(d);
    return null;
  },
  admin_kick(d, { sid }) {
    requireAdmin();
    if (sid === ME_SID) fail('這是學生視角正在使用的展示帳號；展示模式不提供強制登出，以免學生分頁無法再進入。');
    const r = person(d, sid);
    if (r) r.seed = false;
    save(d);
    return null;
  },
  admin_add_admin(d, { em, nt }) {
    requireAdmin();
    const e = String(em || '').trim().toLowerCase();
    if (!e) fail('請輸入 email');
    const a = d.admins.find((x) => x.email === e);
    if (a) a.note = nt; else d.admins.push({ email: e, note: nt });
    save(d);
    return null;
  },
  admin_remove_admin(d, { em }) {
    requireAdmin();
    const e = String(em || '').trim().toLowerCase();
    if (e === DEMO_EMAIL) fail('不能移除自己（避免把自己鎖在外面）');
    d.admins = d.admins.filter((x) => x.email !== e); save(d);
    return null;
  },
  admin_reset_events(d) {
    requireAdmin();
    d.events = []; save(d);
    return null;
  },
};

export async function demoRpc(name, args = {}) {
  const fn = H[name];
  if (!fn) throw new Error(`展示模式不支援 ${name}`);
  // 每次都重新讀取，才能看到另一個分頁剛寫入的資料；回傳深拷貝，避免呼叫端改到內部資料
  const out = fn(load(), args);
  return out == null ? out : JSON.parse(JSON.stringify(out));
}
