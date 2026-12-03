import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

// Supabase-Bibliothek liegt lokal in js/vendor/supabase.js (wird in index.html geladen)
const { createClient } = window.supabase;

/* =====================================================================
   Konstanten – müssen zu supabase/schema.sql passen
   ===================================================================== */
const Q_TIME = 15;          // Sekunden pro Duell-Frage
const Q_COUNT = 10;
const CHALLENGE_SECS = 45;
const BLITZ_SECS = 60;
const MASTER = 3;           // so oft richtig ⇒ "stabil"

// Rangstufen = Elemente
const LEVELS = [
  { min: 0,    sym: 'H',  z: 1,  name: 'Wasserstoff', c: ['#e4def5', '#9b8bcc'] },
  { min: 50,   sym: 'He', z: 2,  name: 'Helium',      c: ['#d6e8ef', '#86aebf'] },
  { min: 130,  sym: 'Li', z: 3,  name: 'Lithium',     c: ['#f3d6dc', '#c98a98'] },
  { min: 250,  sym: 'C',  z: 6,  name: 'Kohlenstoff', c: ['#bdb9c9', '#5c586e'] },
  { min: 400,  sym: 'N',  z: 7,  name: 'Stickstoff',  c: ['#c3dbe5', '#5d8ea4'] },
  { min: 600,  sym: 'O',  z: 8,  name: 'Sauerstoff',  c: ['#f4c3ca', '#c4677b'] },
  { min: 850,  sym: 'Fe', z: 26, name: 'Eisen',       c: ['#e2c2ad', '#97603f'] },
  { min: 1150, sym: 'Cu', z: 29, name: 'Kupfer',      c: ['#f3c29c', '#bd6630'] },
  { min: 1500, sym: 'Ag', z: 47, name: 'Silber',      c: ['#fbfbfd', '#9fa2b5'] },
  { min: 2000, sym: 'Au', z: 79, name: 'Gold',        c: ['#fff0b3', '#cf9a12'] },
];
const levelOf = (p) => { let l = 0; LEVELS.forEach((L, i) => { if (p >= L.min) l = i; }); return l; };

function pointsDelta(my, opp, outcome) {
  const d = opp - my;
  if (outcome === 'win') return d > 0 ? 20 + 10 * d : Math.max(5, 20 + 5 * d);
  if (outcome === 'loss') return d < 0 ? -(10 + 8 * -d) : -Math.max(2, 10 - 4 * d);
  return 4 * d;
}

// Erfolge – werden aus den Zählern in der Datenbank berechnet
const ACH = [
  { id: 'first',  icon: '🧪', name: 'Erste Reaktion',        desc: 'Dein erstes Duell',                     val: (m) => m.duels, goal: 1 },
  { id: 'blitz1', icon: '⚡', name: 'Funkenflug',            desc: 'Deine erste Blitz-Runde',               val: (m) => m.blitz_runs, goal: 1 },
  { id: 'chain',  icon: '⛓️', name: 'Kettenreaktion',        desc: '3 Siege in Folge',                      val: (m) => m.best_streak, goal: 3 },
  { id: 'noble',  icon: '✨', name: 'Edelgaskonfiguration',  desc: 'Ein Duell mit 10 von 10',               val: (m) => m.perfect, goal: 1 },
  { id: 'giant',  icon: '⛰️', name: 'Aktivierungsenergie',   desc: 'Sieg gegen ein höheres Element',        val: (m) => m.giant_wins, goal: 1 },
  { id: 'day3',   icon: '🔗', name: 'Stabile Bindung',       desc: '3 Tage hintereinander gespielt',        val: (m) => m.best_day_streak, goal: 3 },
  { id: 'fast',   icon: '🏎️', name: 'Blitzmerker',           desc: '15 richtige in einer Blitz-Runde',      val: (m) => m.blitz_best_correct, goal: 15 },
  { id: 'cat',    icon: '⚗️', name: 'Katalysator',           desc: '50 Begriffe stabil',                    val: (m) => m.mastered, goal: 50 },
  { id: 'uv',     icon: '🎯', name: 'Vollständig umgesetzt', desc: 'Ein ganzes Unterrichtsvorhaben stabil', val: () => S.uvDone, goal: 1 },
  { id: 'battle', icon: '👑', name: 'Laborleitung',          desc: 'Einen Blitz-Battle gewonnen',           val: (m) => m.battle_wins, goal: 1 },
  { id: 'lab',    icon: '🥼', name: 'Laborratte',            desc: '25 Duelle gespielt',                    val: (m) => m.duels, goal: 25 },
  { id: 'boom',   icon: '💥', name: 'Explosion',             desc: '7 Siege in Folge',                      val: (m) => m.best_streak, goal: 7 },
  { id: 'volt',   icon: '🔋', name: 'Hochspannung',          desc: '500 Punkte in einer Blitz-Runde',       val: (m) => m.blitz_best, goal: 500 },
  { id: 'day7',   icon: '🔥', name: 'Dauerbrenner',          desc: '7 Tage hintereinander gespielt',        val: (m) => m.best_day_streak, goal: 7 },
  { id: 'pse',    icon: '🧬', name: 'Wandelndes Lexikon',    desc: '150 Begriffe stabil',                   val: (m) => m.mastered, goal: 150 },
  { id: 'gold',   icon: '🥇', name: 'Goldstandard',          desc: 'Element Gold erreicht',                 val: (m) => m.points, goal: 2000 },
];

const ERR = {
  BAD_CODE: 'Der Stufen-Code stimmt nicht.',
  NAME_TAKEN: 'Diesen Namen gibt es in deiner Stufe schon. Bist du das? Dann tippe auf „Ich war schon dabei“.',
  BAD_NAME: 'Dein Name muss 2–24 Zeichen lang sein.',
  BAD_PIN: 'Die PIN muss aus genau 4 Ziffern bestehen.',
  LEVEL_NOT_FOUND: 'Diese Stufe gibt es nicht.',
  NO_PLAYER: 'Diesen Namen gibt es in der Stufe nicht.',
  WRONG_PIN: 'Die PIN ist falsch.',
  LOCKED: 'Zu viele falsche Versuche – warte 10 Minuten.',
  IN_DUEL: 'Du bist gerade schon in einem Duell.',
  OPP_IN_DUEL: 'Dein Gegner kämpft gerade in einem anderen Duell.',
  CHALLENGE_GONE: 'Diese Herausforderung ist nicht mehr gültig.',
  NO_CHALLENGE: 'Diese Herausforderung gibt es nicht mehr.',
  DUEL_OVER: 'Das Duell ist schon vorbei.',
  MODE_MISMATCH: 'Ihr übt gerade nicht dasselbe – Duelle gibt es nur, wenn beide dieselben Begriffe üben.',
  BAD_MODE: 'Diese Auswahl geht nicht (zu wenige Begriffe oder höhere Stufe).',
  RUN_OVER: 'Die Blitz-Runde ist schon vorbei.',
  BATTLE_GONE: 'Diesen Raum gibt es nicht mehr (schon gestartet oder geschlossen).',
  BATTLE_FULL: 'Der Raum ist voll (8 Leute).',
  TOO_FEW: 'Für einen Battle braucht ihr mindestens 2 Leute.',
  NOT_HOST: 'Nur wer den Raum eröffnet hat, kann starten.',
  NO_BATTLE: 'Dieser Battle wurde nicht gefunden.',
  NOT_AUTH: 'Du bist nicht angemeldet. Lade die Seite neu.',
  'Could not find the function': 'Lehrkraft: Bitte die neue schema.sql in Supabase ausführen (siehe ANLEITUNG.md).',
  'Anonymous sign-ins are disabled': 'Lehrkraft: Bitte in Supabase „Allow anonymous sign-ins“ aktivieren.',
  'Failed to fetch': 'Keine Verbindung zum Server. Prüfe dein Internet.',
};
const errText = (e) => {
  const m = e?.message || String(e);
  const k = Object.keys(ERR).find((key) => m.includes(key));
  return k ? ERR[k] : `Hoppla, da ging etwas schief. (${m})`;
};

/* =====================================================================
   Helfer
   ===================================================================== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '±0');
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

const S = {
  me: null, levels: [], uvs: [], players: new Map(), online: new Map(), coll: null, uvDone: 0,
  arenaScope: 'level', blitzScope: 'level', board: 'level', tab: 'arena',
  out: null, incoming: null, duel: null, run: null, room: null, battles: [], lobbyChan: null, dbChan: null,
};
const busy = () => !!(S.duel || S.run || S.out || S.room);

const sb = (SUPABASE_URL.includes('DEIN-PROJEKT') ? null : createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'chemie-hf-auth' },
  realtime: { params: { eventsPerSecond: 20 } },
}));

async function rpc(fn, args = {}) {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw error;
  return data;
}

function show(view) {
  document.body.dataset.view = view;
  $$('.view').forEach((v) => v.classList.toggle('is-active', v.id === `v-${view}`));
  window.scrollTo({ top: 0 });
}

function toast(msg, ms = 3200) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  $('#toast-root').append(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 320); }, ms);
}

function initials(name) {
  const parts = String(name).trim().split(/\s+/);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || parts[0]?.[1] || '')).toUpperCase();
}
function avatar(p, dot = null) {
  const h = p?.hue ?? 260;
  const d = dot ? `<i class="dot ${dot}"></i>` : '';
  return `<span class="avatar" style="background:linear-gradient(135deg,hsl(${h} 45% 74%),hsl(${(h + 40) % 360} 35% 56%))">${esc(initials(p?.name || '?'))}${d}</span>`;
}

// Element-Kachel als Rangabzeichen
function tile(lvl, size = 56, glow = false) {
  const L = LEVELS[lvl];
  return `<span class="etile ${glow ? 'glow-on' : ''} ${size >= 72 ? 'big' : ''}" style="--s:${size}px;--c1:${L.c[0]};--c2:${L.c[1]}" title="${L.name} (Rang ${lvl + 1})">
    ${size >= 40 ? `<i class="z">${L.z}</i>` : ''}<b>${L.sym}</b>${size >= 72 ? `<small>${L.name}</small>` : ''}</span>`;
}

/* ---------- Stufen, Unterrichtsvorhaben, Modus ---------- */
const levelInfo = (key) => S.levels.find((l) => l.key === key) || { key, label: key, rank: 1, lk: false };
const levelShort = (key) => (/^\d+$/.test(key) ? `Kl. ${key}` : key.replace('-', ' '));
const stufeName = (s) => (/^\d+$/.test(s) ? `Kl. ${s}` : s);
const uvById = (id) => S.uvs.find((u) => u.id === id);
const uvLabel = (id) => { const u = uvById(id); return u ? `${stufeName(u.stufe)} · ${u.title}` : 'Unterrichtsvorhaben'; };
const modeKey = (p) => (p.mode === 'stufe' ? `stufe:${p.level_key}` : p.mode === 'uv' ? `uv:${p.mode_uv}` : 'all');
const sameMode = (a, b) => modeKey(a) === modeKey(b);
function modeLabel(mode, uv, levelKey) {
  if (mode === 'uv') return `📝 ${uvLabel(uv)}`;
  if (mode === 'all') return `🔁 Alles wiederholen (bis ${levelShort(levelKey)})`;
  return `🎯 Begriffe der Stufe ${levelShort(levelKey)}`;
}
function poolCount(mode, uv, me = S.me) {
  const L = levelInfo(me.level_key);
  const n = (u) => Number(u.gk) + (L.lk ? Number(u.lk) : 0);
  if (mode === 'uv') { const u = uvById(uv); return u ? n(u) : 0; }
  return S.uvs.filter((u) => (mode === 'all' ? u.rank <= L.rank : u.rank === L.rank)).reduce((s, u) => s + n(u), 0);
}

// Wochenwertung (Montag, lokale Zeit)
function mondayISO() {
  const d = new Date(); const wd = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - wd);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const weekPts = (p) => (p.week_start === mondayISO() ? p.week_points || 0 : 0);
const weekBlitz = (p) => (p.week_start === mondayISO() ? p.week_blitz || 0 : 0);
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function animateNumber(el, from, to, dur = 900, fmt = (n) => n) {
  if (!el) return;
  if (reduceMotion || from === to) { el.textContent = fmt(to); return; }
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / dur);
    const e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmt(Math.round(from + (to - from) * e));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function countdown(seconds, onTick, onEnd) {
  const end = performance.now() + seconds * 1000;
  let raf, stopped = false;
  const loop = (t) => {
    if (stopped) return;
    const left = Math.max(0, (end - t) / 1000);
    onTick(left / seconds, left);
    if (left <= 0) { onEnd?.(); return; }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return () => { stopped = true; cancelAnimationFrame(raf); };
}

/* =====================================================================
   Sound
   ===================================================================== */
const Sound = {
  ctx: null,
  on: localStorage.getItem('chf-sound') !== 'off',
  tone(f, dur = 0.12, type = 'sine', vol = 0.1, when = 0) {
    try {
      this.ctx ||= new (window.AudioContext || window.webkitAudioContext)();
      const t = this.ctx.currentTime + when;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(this.ctx.destination);
      o.start(t); o.stop(t + dur + 0.02);
    } catch { /* kein Audio */ }
  },
  play(name, arg = 0) {
    if (!this.on) return;
    if (name === 'combo') { const f = 520 * Math.pow(2, Math.min(arg, 14) / 12); this.tone(f, 0.09, 'triangle', 0.09); this.tone(f * 1.5, 0.14, 'triangle', 0.07, 0.06); return; }
    const seq = {
      tap: [[520, 0.05, 'triangle', 0.05]],
      right: [[660, 0.1, 'triangle'], [990, 0.18, 'triangle', 0.1, 0.08]],
      wrong: [[180, 0.22, 'sawtooth', 0.06], [140, 0.25, 'sawtooth', 0.05, 0.1]],
      ping: [[880, 0.15, 'sine', 0.12], [1320, 0.25, 'sine', 0.12, 0.12], [880, 0.15, 'sine', 0.1, 0.45], [1320, 0.3, 'sine', 0.1, 0.57]],
      tick: [[700, 0.08, 'square', 0.04]],
      go: [[523, 0.12, 'square', 0.05], [784, 0.3, 'square', 0.06, 0.1]],
      win: [[523, 0.14, 'triangle'], [659, 0.14, 'triangle', 0.1, 0.12], [784, 0.14, 'triangle', 0.1, 0.24], [1047, 0.4, 'triangle', 0.12, 0.36]],
      lose: [[392, 0.2, 'triangle'], [330, 0.2, 'triangle', 0.1, 0.18], [262, 0.4, 'triangle', 0.1, 0.36]],
      level: [[523, 0.1, 'square', 0.05], [659, 0.1, 'square', 0.05, 0.08], [784, 0.1, 'square', 0.05, 0.16], [1047, 0.1, 'square', 0.05, 0.24], [1319, 0.5, 'triangle', 0.12, 0.32]],
      mult: [[784, 0.1, 'square', 0.06], [1047, 0.1, 'square', 0.06, 0.07], [1568, 0.3, 'triangle', 0.1, 0.14]],
    }[name] || [];
    seq.forEach(([f, d, ty, v, w]) => this.tone(f, d, ty, v ?? 0.1, w ?? 0));
  },
  toggle() {
    this.on = !this.on;
    localStorage.setItem('chf-sound', this.on ? 'on' : 'off');
    setSoundBtn();
    if (this.on) this.play('tap');
  },
};
function setSoundBtn() { const b = $('#btn-sound'); if (b) b.textContent = Sound.on ? '🔊' : '🔇'; }

/* =====================================================================
   Hintergrund: schwebende Formeln und Teilchen
   ===================================================================== */
function startBackground() {
  const cv = $('#bg');
  const ctx = cv.getContext('2d');
  const words = ['H₂O', 'CO₂', 'NaCl', 'pH 7', 'O₂', 'H⁺', 'OH⁻', 'e⁻', 'CH₄', 'Fe', 'Cu²⁺', 'NH₃', 'C₂H₅OH', 'Mg', 'Cl₂', 'H₂', 'ΔH', 'K꜀', 'SO₄²⁻', 'Au'];
  const cols = [[142, 124, 195], [169, 198, 211], [216, 165, 176], [230, 201, 160]];
  let W, H, items;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const resize = () => {
    W = cv.width = innerWidth * dpr; H = cv.height = innerHeight * dpr;
    items = Array.from({ length: Math.round(Math.min(28, innerWidth / 45)) }, (_, i) => ({
      w: i % 3 === 0 ? null : words[Math.floor(Math.random() * words.length)],
      x: Math.random() * W, y: Math.random() * H,
      s: (14 + Math.random() * 22) * dpr,
      v: (0.07 + Math.random() * 0.2) * dpr,
      a: 0.07 + Math.random() * 0.08,
      c: cols[Math.floor(Math.random() * cols.length)],
    }));
  };
  const draw = () => {
    ctx.clearRect(0, 0, W, H);
    for (const it of items) {
      const [r, g, b] = it.c;
      if (it.w) {
        ctx.font = `${it.s}px 'Lilita One', 'Nunito', sans-serif`;
        ctx.fillStyle = `rgba(${r},${g},${b},${it.a * 1.4})`;
        ctx.fillText(it.w, it.x, it.y);
      } else {
        const grd = ctx.createRadialGradient(it.x - it.s * 0.3, it.y - it.s * 0.3, it.s * 0.1, it.x, it.y, it.s);
        grd.addColorStop(0, `rgba(255,255,255,${it.a * 3})`);
        grd.addColorStop(1, `rgba(${r},${g},${b},${it.a * 2.2})`);
        ctx.fillStyle = grd;
        ctx.beginPath(); ctx.arc(it.x, it.y, it.s * 0.7, 0, Math.PI * 2); ctx.fill();
      }
    }
  };
  const loop = () => {
    if (!document.hidden) {
      for (const it of items) { it.y -= it.v; if (it.y < -40) { it.y = H + 40; it.x = Math.random() * W; } }
      draw();
    }
    requestAnimationFrame(loop);
  };
  resize();
  addEventListener('resize', resize);
  document.fonts?.ready.then(draw);
  if (reduceMotion) draw(); else requestAnimationFrame(loop);
}

/* =====================================================================
   Konfetti
   ===================================================================== */
function confetti(n = 180) {
  if (reduceMotion) return;
  const cv = $('#confetti');
  const ctx = cv.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
  const colors = ['#8e7cc3', '#b9aee0', '#a9c6d3', '#d8a5b0', '#e6c9a0', '#ffffff'];
  const ps = Array.from({ length: n }, () => ({
    x: cv.width / 2 + (Math.random() - 0.5) * cv.width * 0.3, y: cv.height * 0.35,
    vx: (Math.random() - 0.5) * 22 * dpr, vy: (-Math.random() * 18 - 6) * dpr,
    r: (4 + Math.random() * 6) * dpr, c: colors[Math.floor(Math.random() * colors.length)],
    rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, round: Math.random() < 0.4,
  }));
  const t0 = performance.now();
  const loop = (t) => {
    ctx.clearRect(0, 0, cv.width, cv.height);
    for (const p of ps) {
      p.vy += 0.45 * dpr; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.c;
      if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.r / 2, 0, Math.PI * 2); ctx.fill(); } else ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2);
      ctx.restore();
    }
    if (t - t0 < 3800) requestAnimationFrame(loop); else ctx.clearRect(0, 0, cv.width, cv.height);
  };
  requestAnimationFrame(loop);
}

/* =====================================================================
   Modal
   ===================================================================== */
function openModal(html, { onClose, dismissable = true } = {}) {
  closeModal();
  const back = document.createElement('div');
  back.className = 'modal-back';
  back.innerHTML = `<div class="card modal" role="dialog" aria-modal="true">${html}</div>`;
  if (dismissable) back.addEventListener('click', (e) => { if (e.target === back) closeModal(); });
  back._onClose = onClose;
  $('#modal-root').append(back);
  return back.firstElementChild;
}
function closeModal() {
  const m = $('#modal-root .modal-back');
  if (!m) return;
  m._stop?.();
  m._onClose?.();
  m.remove();
}
const ringSVG = () => `
  <svg viewBox="0 0 120 120"><defs><linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d8a5b0"/><stop offset="1" stop-color="#8e7cc3"/></linearGradient></defs>
    <circle class="track" cx="60" cy="60" r="54"/><circle class="bar" cx="60" cy="60" r="54" stroke-dasharray="339.3" stroke-dashoffset="0"/></svg>`;

/* =====================================================================
   Start / Anmeldung
   ===================================================================== */
async function init() {
  startBackground();
  $('#hero-tiles').innerHTML = `<div class="track">${LEVELS.map((_, i) => tile(i, 58)).join('').repeat(2)}</div>`;
  setSoundBtn();
  if (!sb) return show('config');
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) {
      const { error } = await sb.auth.signInAnonymously();
      if (error) throw error;
    }
    const [levels, uvs] = await Promise.all([rpc('ch_list_levels'), rpc('ch_list_uvs')]);
    S.levels = levels || [];
    S.uvs = (uvs || []).map((u) => ({ ...u, gk: Number(u.gk), lk: Number(u.lk) }));
    S.me = await rpc('ch_get_me');
    if (S.me) enterLobby(); else showSetup();
  } catch (e) {
    console.error(e);
    show('setup');
    $('#f-new .form-error').textContent = errText(e);
  }
}

function levelPicker(container, selected = null) {
  let sel = selected;
  container.innerHTML = S.levels.map((l) => `
    <button type="button" class="lvl-chip ${l.lk ? 'lk' : ''}" data-key="${esc(l.key)}">
      <b>${esc(l.key.replace(/-(GK|LK)$/, ''))}</b>${/-(GK|LK)$/.test(l.key) ? `<small>${l.key.slice(-2)}</small>` : ''}
    </button>`).join('');
  const paint = () => $$('.lvl-chip', container).forEach((c) => c.classList.toggle('is-on', c.dataset.key === sel));
  container.onclick = (e) => {
    const c = e.target.closest('.lvl-chip');
    if (!c) return;
    sel = c.dataset.key; paint(); Sound.play('tap');
  };
  paint();
  return () => sel;
}

function showSetup() {
  show('setup');
  if (!S.levels.length) $('#f-new .form-error').textContent = 'Es wurden noch keine Stufen angelegt (Lehrkraft: siehe ANLEITUNG.md).';
  $$('#v-setup .seg-btn').forEach((b) => b.onclick = () => {
    $$('#v-setup .seg-btn').forEach((x) => x.classList.toggle('is-on', x === b));
    $('#f-new').hidden = b.dataset.mode !== 'new';
    $('#f-login').hidden = b.dataset.mode !== 'login';
    Sound.play('tap');
  });
  const getNew = levelPicker($('#f-new .level-picker'));
  const getLog = levelPicker($('#f-login .level-picker'));
  $$('input[name=pin]').forEach((i) => i.addEventListener('input', () => { i.value = i.value.replace(/\D/g, '').slice(0, 4); }));

  const fNew = $('#f-new');
  fNew.onsubmit = async (e) => {
    e.preventDefault();
    const err = $('.form-error', fNew);
    err.textContent = '';
    if (!getNew()) return (err.textContent = 'Bitte wähle deine Stufe.');
    if (!/^\d{4}$/.test(fNew.elements.namedItem('pin').value)) return (err.textContent = ERR.BAD_PIN);
    const btn = $('button[type=submit]', fNew);
    btn.disabled = true;
    try {
      await rpc('ch_register', {
        p_name: fNew.elements.namedItem('name').value, p_level: getNew(),
        p_code: fNew.elements.namedItem('code').value, p_pin: fNew.elements.namedItem('pin').value,
      });
      S.me = await rpc('ch_get_me');
      Sound.play('win');
      confetti(120);
      await enterLobby();
      toast(`Willkommen im Labor, ${S.me.name}! 🧪`);
    } catch (ex) { err.textContent = errText(ex); } finally { btn.disabled = false; }
  };

  const fLog = $('#f-login');
  fLog.onsubmit = async (e) => {
    e.preventDefault();
    const err = $('.form-error', fLog);
    err.textContent = '';
    if (!getLog()) return (err.textContent = 'Bitte wähle deine Stufe.');
    const btn = $('button[type=submit]', fLog);
    btn.disabled = true;
    try {
      const r = await rpc('ch_login', { p_level: getLog(), p_name: fLog.elements.namedItem('name').value, p_pin: fLog.elements.namedItem('pin').value });
      if (!r.ok) {
        err.textContent = errText({ message: r.error }) + (r.error === 'WRONG_PIN' ? ` Noch ${r.left} Versuch(e).` : '');
        return;
      }
      S.me = await rpc('ch_get_me');
      Sound.play('go');
      await enterLobby();
      toast(`Schön, dass du wieder da bist, ${S.me.name}! 👋`);
    } catch (ex) { err.textContent = errText(ex); } finally { btn.disabled = false; }
  };
}

/* =====================================================================
   Lobby
   ===================================================================== */
async function enterLobby() {
  show('lobby');
  renderMe();
  bindLobbyUI();
  await loadPlayers();
  renderLists();
  subscribeLobby();
  checkPendingIncoming();
  loadCollection().then(() => { renderBadges(); checkAchievements(true); });
  loadBattles();
  clearInterval(S.battlePoll);
  S.battlePoll = setInterval(() => { if (!busy()) loadBattles(); }, 20000);
  if (S.me.active_duel) startDuel(S.me.active_duel, { resume: true });
}

async function loadPlayers() {
  const { data, error } = await sb.from('ch_players')
    .select('id,name,level_key,points,wins,losses,draws,streak,best_streak,hue,mode,mode_uv,week_start,week_points,week_blitz,blitz_best,day_streak,last_day')
    .order('points', { ascending: false }).limit(3000);
  if (error) { toast(errText(error)); return; }
  S.players = new Map(data.map((p) => [p.id, p]));
}

async function loadCollection() {
  try {
    S.coll = await rpc('ch_collection');
    const by = new Map();
    for (const t of S.coll) { const g = by.get(t.uv) || { n: 0, m: 0 }; g.n++; if (t.ok >= MASTER) g.m++; by.set(t.uv, g); }
    S.uvDone = [...by.values()].filter((g) => g.n && g.m === g.n).length;
    S.uvProgress = by;
  } catch (e) { console.warn(e); }
}

let lobbyBound = false;
function bindLobbyUI() {
  if (lobbyBound) return;
  lobbyBound = true;
  $$('#v-lobby .tab').forEach((t) => t.onclick = () => switchTab(t.dataset.tab));
  $('#arena-scope').onclick = (e) => {
    const b = e.target.closest('.seg-btn'); if (!b) return;
    S.arenaScope = b.dataset.scope; segOn('#arena-scope', b); renderArena();
  };
  $('#blitz-scope').onclick = (e) => {
    const b = e.target.closest('.seg-btn'); if (!b) return;
    S.blitzScope = b.dataset.scope; segOn('#blitz-scope', b); renderBlitzTab();
  };
  $('#board-seg').onclick = (e) => {
    const b = e.target.closest('.seg-btn'); if (!b) return;
    S.board = b.dataset.board; segOn('#board-seg', b); renderBoard();
  };
  $('#btn-sound').onclick = () => Sound.toggle();
  $('#btn-settings').onclick = openSettings;
  $('#btn-blitz').onclick = startBlitz;
  $('#btn-battle-open').onclick = openBattle;
  $('#battle-list').onclick = (e) => { const b = e.target.closest('[data-battle]'); if (b) joinBattle(+b.dataset.battle); };
  $('#btn-room-leave').onclick = leaveRoom;
  $('#arena-list').onclick = (e) => {
    const b = e.target.closest('[data-challenge]');
    if (b) challenge(b.dataset.challenge);
    const j = e.target.closest('[data-join]');
    if (j) joinAndChallenge(j.dataset.join);
    const bt = e.target.closest('[data-battle]');
    if (bt) joinBattle(+bt.dataset.battle);
    if (e.target.closest('[data-blitz]')) startBlitz();
    if (e.target.closest('[data-mode]')) openModeModal();
  };
  $('#mode-banner').onclick = (e) => { if (e.target.closest('[data-mode]')) openModeModal(); };
  $('#collection').onclick = (e) => {
    const t = e.target.closest('.ctile');
    if (t) openTermModal(+t.dataset.id);
  };
}
function segOn(sel, btn) { $$(`${sel} .seg-btn`).forEach((x) => x.classList.toggle('is-on', x === btn)); Sound.play('tap'); }

function switchTab(tab) {
  S.tab = tab;
  $$('#v-lobby .tab').forEach((x) => x.classList.toggle('is-on', x.dataset.tab === tab));
  $$('#v-lobby .tab-panel').forEach((p) => p.classList.toggle('is-on', p.dataset.panel === tab));
  if (tab === 'history') renderHistory();
  if (tab === 'collection') { renderCollection(); loadCollection().then(renderCollection); }
  if (tab === 'badges') renderBadges();
  if (tab === 'blitz') renderBlitzTab();
  Sound.play('tap');
}

function renderMe() {
  const me = S.me;
  if (!me) return;
  const lvl = levelOf(me.points);
  const L = LEVELS[lvl];
  const next = LEVELS[lvl + 1];
  const frac = next ? (me.points - L.min) / (next.min - L.min) : 1;
  const dayStreak = me.streak_alive ? me.day_streak : 0;
  const playedToday = me.last_day === todayISO();
  const el = $('#me-card');
  el.style.setProperty('--lvl-c', `${L.c[1]}55`);
  el.innerHTML = `
    ${tile(lvl, 108, true)}
    <div class="me-name">${esc(me.name)}</div>
    <div class="me-sub">${esc(me.level_label || levelInfo(me.level_key).label)}</div>
    <div class="big-points"><span id="me-pts">${me.points}</span> <small>Punkte</small></div>
    <div class="progress"><i style="transform:scaleX(${Math.max(0.02, frac)})"></i></div>
    <div class="next-lvl">${next ? `Noch <b>${next.min - me.points}</b> Punkte bis <span class="mini-sym">${next.sym}</span> ${next.name}` : 'Du hast Gold erreicht! 🥇'}</div>
    ${dayStreak && !playedToday ? `<div class="streak-warn">🔥 ${dayStreak}-Tage-Serie! Spiel heute eine Runde, sonst reißt sie.</div>` : ''}
    <div class="stats">
      <div class="stat"><b>${me.wins}</b><span>Siege</span></div>
      <div class="stat"><b>${me.streak}${me.streak >= 3 ? '🔥' : ''}</b><span>Serie</span></div>
      <div class="stat"><b>${dayStreak}${dayStreak >= 3 ? '📅' : ''}</b><span>Tage</span></div>
      <div class="stat"><b>${me.mastered ?? 0}</b><span>stabil</span></div>
    </div>
    <div class="mode-card">
      <div class="mode-card-head">Du übst gerade</div>
      <div class="mode-card-what">${esc(modeLabel(me.mode, me.mode_uv, me.level_key))}</div>
      <div class="mode-card-sub">${plural(poolCount(me.mode, me.mode_uv), 'Begriff', 'Begriffe')} · <button class="link-btn" id="btn-mode">ändern</button></div>
    </div>
    <button class="btn btn-blitz quick-blitz" id="btn-quick-blitz">⚡ Blitz-Runde · 60 s</button>`;
  $('#btn-mode').onclick = openModeModal;
  $('#btn-quick-blitz').onclick = startBlitz;
}

let renderTimer;
function renderListsSoon() { clearTimeout(renderTimer); renderTimer = setTimeout(renderLists, 120); }
function renderLists() {
  renderArena(); renderBoard(); renderLadder();
  if (S.tab === 'blitz') renderBlitzTab();
}

function stakesFor(opp) {
  const my = levelOf(S.me.points), ol = levelOf(opp.points);
  return { win: pointsDelta(my, ol, 'win'), loss: pointsDelta(my, ol, 'loss') };
}

function renderArena() {
  const me = S.me;
  const others = [...S.players.values()].filter((p) => p.id !== me.id && (S.arenaScope === 'all' || p.level_key === me.level_key));
  const list = others.filter((p) => sameMode(p, me));
  $('#arena-title').textContent = me.mode === 'uv' ? 'Wer übt dasselbe Thema?' : 'Wen forderst du heraus?';
  $('#arena-scope').hidden = me.mode === 'stufe';
  $('#mode-banner').innerHTML = `<span>${esc(modeLabel(me.mode, me.mode_uv, me.level_key))}</span>
    <span class="muted small">Du triffst nur auf Leute, die dasselbe üben.</span> <button class="link-btn" data-mode>ändern</button>`;
  const status = (p) => S.online.get(p.id);
  list.sort((a, b) => {
    const sa = status(a) ? (status(a) === 'idle' ? 0 : 1) : 2;
    const sb2 = status(b) ? (status(b) === 'idle' ? 0 : 1) : 2;
    return sa - sb2 || b.points - a.points;
  });
  const onlineCount = list.filter((p) => status(p)).length;
  const rows = list.map((p, i) => {
    const st = status(p);
    const lvl = levelOf(p.points);
    const k = stakesFor(p);
    const dot = st === 'idle' ? 'on' : st ? 'busy' : '';
    const higher = lvl > levelOf(me.points);
    return `<div class="p-row ${st === 'idle' ? 'is-online' : ''}" style="animation-delay:${Math.min(i, 12) * 30}ms">
      ${avatar(p, dot)}
      <div class="p-info">
        <div class="p-name">${esc(p.name)}</div>
        <div class="p-meta">${tile(lvl, 22)} ${LEVELS[lvl].name} · ${p.points} P.
          ${p.level_key !== me.level_key ? `· ${esc(levelShort(p.level_key))}` : ''}
          ${p.streak >= 3 ? `<span class="hot">🔥 ${p.streak} Siege in Folge</span>` : ''}
          ${higher ? '<span class="hot">⭐ Bonus-Gegner</span>' : ''}</div>
      </div>
      <div class="stakes"><span class="pill good" title="bei Sieg">${signed(k.win)}</span><span class="pill bad" title="bei Niederlage">${signed(k.loss)}</span></div>
      <button class="btn-challenge" data-challenge="${p.id}" ${st === 'idle' ? '' : 'disabled'}>${st === 'idle' ? '⚔️ Duell' : st ? 'beschäftigt' : 'offline'}</button>
    </div>`;
  }).join('');
  const emptyMsg = `Gerade übt niemand online dasselbe wie du.<br>Sag Bescheid, wählt dasselbe Thema – oder trainier allein:
    <div class="empty-actions"><button class="btn btn-blitz" data-blitz>⚡ Blitz-Runde</button><button class="btn btn-ghost" data-mode>Thema wechseln</button></div>`;
  // Niemand online im eigenen Thema? Dann Vorschläge ganz oben, sonst unter der Liste.
  $('#arena-list').innerHTML = onlineCount ? rows + suggestions() : `<div class="empty">${emptyMsg}</div>` + suggestions() + rows;
}

// Wer ist online und übt etwas anderes, bei dem ich mitmachen könnte?
function suggestions() {
  const me = S.me;
  const myRank = levelInfo(me.level_key).rank;
  const joinable = (p) => (p.mode === 'stufe' ? p.level_key === me.level_key
    : p.mode === 'uv' ? (uvById(p.mode_uv)?.rank ?? 99) <= myRank : p.mode === 'all');
  const groups = new Map();
  for (const p of S.players.values()) {
    if (p.id === me.id || sameMode(p, me) || S.online.get(p.id) !== 'idle' || !joinable(p)) continue;
    const k = modeKey(p);
    if (!groups.has(k)) groups.set(k, { mode: p.mode, uv: p.mode_uv, lk: p.level_key, people: [] });
    groups.get(k).people.push(p);
  }
  const list = [...groups.values()].sort((a, b) => b.people.length - a.people.length).slice(0, 3);
  const rooms = joinableBattles();
  const roomHtml = rooms.map((b) => `
    <div class="sg-row battle">
      <span class="sg-icon">👥</span>
      <div class="sg-txt"><b>${esc(b.host_name)}</b> hat einen <b>Blitz-Battle</b> eröffnet <span class="sg-topic">${esc(modeLabel(b.mode, b.mode_uv, b.level_key))}</span>
        <div class="muted small">${plural(b.members.length, 'Person ist', 'Leute sind')} schon im Raum${b.mkey !== modeKey(me) ? ' · dein Thema wird dafür umgestellt' : ''}.</div>
        <div class="sg-btns"><button class="btn btn-blitz btn-sm" data-battle="${b.id}">⚡ Mitmachen</button></div>
      </div>
    </div>`).join('');
  if (!list.length) return roomHtml ? `<div class="suggest">${roomHtml}</div>` : '';
  const names = (ps) => ps.length === 1 ? `<b>${esc(ps[0].name)}</b> übt` : ps.length === 2 ? `<b>${esc(ps[0].name)}</b> und <b>${esc(ps[1].name)}</b> üben` : `<b>${esc(ps[0].name)}</b> und ${ps.length - 1} weitere üben`;
  return `<div class="suggest">${roomHtml}${list.map((g) => `
    <div class="sg-row">
      <span class="sg-icon">💡</span>
      <div class="sg-txt">Gerade ${names(g.people)} <span class="sg-topic">${esc(modeLabel(g.mode, g.uv, g.lk))}</span>
        <div class="muted small">Wechsle auf dieses Thema und fordere heraus:</div>
        <div class="sg-btns">${g.people.slice(0, 3).map((p) => `<button class="btn-challenge" data-join="${p.id}">⚔️ ${esc(p.name)}</button>`).join('')}</div>
      </div>
    </div>`).join('')}</div>`;
}

async function joinAndChallenge(pid) {
  const p = S.players.get(pid);
  if (!p || busy()) return;
  if (await saveMode(p.mode, p.mode === 'uv' ? p.mode_uv : null)) challenge(pid);
}

function boardRow(p, i, value, meta) {
  return `<li class="${p.id === S.me.id ? 'me' : ''}">
    <span class="rank">${i}</span>
    ${tile(levelOf(p.points), 34)}
    <span class="p-info"><span class="p-name">${esc(p.name)}</span><span class="p-meta">${meta}</span></span>
    <span class="pts">${value}</span>
  </li>`;
}

function renderBoard() {
  const me = S.me;
  const all = [...S.players.values()];
  const wrap = $('#board-wrap');
  if (S.board === 'cup') return renderCup();
  wrap.classList.remove('cup');
  let list, val, title;
  if (S.board === 'week') {
    list = all.filter((p) => weekPts(p) > 0).sort((a, b) => weekPts(b) - weekPts(a));
    val = weekPts; title = 'Punkte diese Woche';
  } else {
    list = all.filter((p) => S.board === 'all' || p.level_key === me.level_key).sort((a, b) => b.points - a.points || b.wins - a.wins);
    val = (p) => p.points; title = S.board === 'all' ? 'Ganze Schule' : `Stufe ${levelShort(me.level_key)}`;
  }
  $('#board-title').textContent = title;
  const top = list.slice(0, 3);
  const order = [top[1], top[0], top[2]];
  const cls = ['r2', 'r1', 'r3'];
  const rank = [2, 1, 3];
  $('#podium').innerHTML = list.length ? order.map((p, i) => p ? `
    <div class="podium-slot ${cls[i]}">
      ${tile(levelOf(p.points), i === 1 ? 64 : 50, i === 1)}
      <div class="p-name">${esc(p.name)}</div>
      <div class="podium-pts">${val(p)} P.</div>
      <div class="podium-block">${rank[i]}</div>
    </div>` : '<div></div>').join('') : '';
  const meta = (p) => `${LEVELS[levelOf(p.points)].name}${S.board !== 'level' ? ` · ${esc(levelShort(p.level_key))}` : ''} · ${p.wins} Siege`;
  $('#board').innerHTML = list.length
    ? list.slice(3, 60).map((p, i) => boardRow(p, i + 4, val(p), meta(p))).join('')
    : '<div class="empty">Diese Woche hat noch niemand gepunktet – sei die/der Erste! ⚡</div>';
}

function renderCup() {
  const all = [...S.players.values()];
  const rows = S.levels.map((l) => {
    const ps = all.filter((p) => p.level_key === l.key);
    const sum = ps.reduce((s, p) => s + weekPts(p), 0);
    const active = ps.filter((p) => weekPts(p) > 0).length;
    return { l, n: ps.length, sum, active, avg: ps.length ? sum / ps.length : 0 };
  }).filter((r) => r.n > 0).sort((a, b) => b.avg - a.avg);
  const max = Math.max(1, ...rows.map((r) => r.avg));
  $('#board-title').textContent = 'Stufen-Cup dieser Woche';
  $('#board-wrap').classList.add('cup');
  $('#podium').innerHTML = `<p class="muted small cup-note">Gezählt wird der <b>Durchschnitt</b> pro angemeldeter Person – jede Runde von jedem zählt für eure Stufe! Neustart jeden Montag.</p>`;
  $('#board').innerHTML = rows.length ? rows.map((r, i) => `
    <li class="cup-row ${r.l.key === S.me.level_key ? 'me' : ''}">
      <span class="rank">${['🥇', '🥈', '🥉'][i] || i + 1}</span>
      <span class="cup-name">${esc(levelShort(r.l.key))}</span>
      <span class="cup-bar"><i style="transform:scaleX(${Math.max(0.02, r.avg / max)})"></i><em>${r.active} von ${r.n} aktiv</em></span>
      <span class="pts">${r.avg.toFixed(1)}</span>
    </li>`).join('') : '<div class="empty">Noch keine Daten.</div>';
}

function renderLadder() {
  const my = levelOf(S.me.points);
  const all = [...S.players.values()];
  $('#ladder').innerHTML = LEVELS.map((L, i) => ({ L, i })).reverse().map(({ L, i }) => {
    const count = all.filter((p) => levelOf(p.points) === i).length;
    return `<li class="${i <= my ? 'reached' : ''} ${i === my ? 'current' : ''}">
      ${tile(i, 46, i === my)}
      <div><div class="l-name">${L.name}${i === my ? '<span class="you">DU</span>' : ''}</div>
        <div class="muted small">${plural(count, 'Person', 'Personen')} an der Schule</div></div>
      <div class="l-min">${L.min} P.</div>
    </li>`;
  }).join('');
}

function renderBlitzTab() {
  const me = S.me;
  const rooms = joinableBattles();
  $('#battle-list').innerHTML = rooms.length ? rooms.map((b) => `
    <div class="br-row">
      <span class="br-who"><b>${esc(b.host_name)}</b>s Raum<small>${esc(modeLabel(b.mode, b.mode_uv, b.level_key))} · ${b.members.length} dabei</small></span>
      <button class="btn btn-blitz btn-sm" data-battle="${b.id}">Mitmachen</button>
    </div>`).join('') : '<p class="muted small">Gerade ist kein Raum offen – eröffne einen und sag deinen Leuten Bescheid!</p>';
  const all = [...S.players.values()].filter((p) => S.blitzScope === 'all' || p.level_key === me.level_key);
  const list = all.filter((p) => weekBlitz(p) > 0).sort((a, b) => weekBlitz(b) - weekBlitz(a));
  const myRank = list.findIndex((p) => p.id === me.id) + 1;
  $('#blitz-stats').innerHTML = `
    <div class="stat"><b>${me.blitz_best || 0}</b><span>Rekord</span></div>
    <div class="stat"><b>${weekBlitz(S.players.get(me.id) || me)}</b><span>Diese Woche</span></div>
    <div class="stat"><b>${myRank ? `#${myRank}` : '–'}</b><span>Wochenplatz</span></div>`;
  $('#blitz-mode-note').innerHTML = `Es kommen Begriffe aus: <b>${esc(modeLabel(me.mode, me.mode_uv, me.level_key))}</b>. Begriffe, die du noch nicht sicher kannst, kommen öfter.`;
  $('#blitz-board').innerHTML = list.length
    ? list.slice(0, 50).map((p, i) => boardRow(p, i + 1, weekBlitz(p), `${esc(levelShort(p.level_key))} · Rekord ${p.blitz_best}`)).join('')
    : '<div class="empty">Diese Woche gibt es noch keinen Highscore. Hol ihn dir! ⚡</div>';
}

async function renderHistory() {
  const box = $('#history');
  box.innerHTML = '<p class="muted">Lade…</p>';
  try {
    const h = await rpc('ch_my_history');
    const when = (t) => new Date(t).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
    box.innerHTML = h.length ? h.slice(0, 30).map((r) => r.kind === 'battle' ? `
      <div class="h-row">
        <span class="h-res blitz">${['🥇', '🥈', '🥉'][r.place - 1] || '👥'}</span>
        <div><b>Blitz-Battle · Platz ${r.place} von ${r.n}</b><div class="muted small">${when(r.at)} · ${r.correct} richtig</div></div>
        <span class="h-score">${r.score} P.</span>
        <span class="pill ${r.delta > 0 ? 'good' : 'soft'}">${signed(r.delta ?? 0)}</span>
      </div>` : r.kind === 'blitz' ? `
      <div class="h-row">
        <span class="h-res blitz">⚡</span>
        <div><b>Blitz-Runde · ${r.correct} richtig</b><div class="muted small">${when(r.at)} · beste Combo ${r.best}</div></div>
        <span class="h-score">${r.score} P.</span>
        <span class="pill ${r.delta > 0 ? 'good' : 'soft'}">${signed(r.delta ?? 0)}</span>
      </div>` : `
      <div class="h-row">
        <span class="h-res ${r.result}">${r.result === 'win' ? 'S' : r.result === 'loss' ? 'N' : 'U'}</span>
        <div><b>gegen ${esc(r.opp_name)}</b><div class="muted small">${when(r.at)} · ${esc(modeLabel(r.mode, r.mode_uv, S.me.level_key))}</div></div>
        <span class="h-score">${r.my_score} : ${r.opp_score}</span>
        <span class="pill ${r.delta > 0 ? 'good' : r.delta < 0 ? 'bad' : 'soft'}">${signed(r.delta ?? 0)}</span>
      </div>`).join('') : '<div class="empty">Noch nichts gespielt. Ab in die Arena oder in die Blitz-Runde! ⚔️⚡</div>';
  } catch (e) { box.innerHTML = `<p class="muted">${esc(errText(e))}</p>`; }
}

/* ---------- Sammlung ---------- */
const symOf = (term) => {
  const w = term.replace(/[^A-Za-zÄÖÜäöüß]/g, '');
  const rest = w.slice(1).toLowerCase().replace(/[aeiouäöü]/g, '');
  return (w[0] || '?').toUpperCase() + (rest[0] || w[1] || '').toLowerCase();
};
function renderCollection() {
  const box = $('#collection');
  if (!S.coll) { box.innerHTML = '<p class="muted">Lade…</p>'; return; }
  const me = S.me;
  const groups = S.uvs.filter((u) => u.rank <= levelInfo(me.level_key).rank).slice().reverse();
  let nr = 0;
  const num = new Map(S.coll.map((t) => [t.id, ++nr]));
  const total = S.coll.length, stable = S.coll.filter((t) => t.ok >= MASTER).length;
  box.innerHTML = `
    <div class="coll-sum">
      <div class="coll-ring" style="--p:${total ? stable / total : 0}"><b>${total ? Math.round((100 * stable) / total) : 0}%</b></div>
      <div><b>${stable} von ${total}</b> Begriffen stabil<div class="muted small">${S.uvDone ? `🎯 ${plural(S.uvDone, 'Unterrichtsvorhaben', 'Unterrichtsvorhaben')} komplett!` : 'Mach ein ganzes Unterrichtsvorhaben stabil – dafür gibt es einen Erfolg.'}</div></div>
    </div>` + groups.map((u) => {
    const ts = S.coll.filter((t) => t.uv === u.id);
    if (!ts.length) return '';
    const m = ts.filter((t) => t.ok >= MASTER).length;
    const isMode = (me.mode === 'uv' && me.mode_uv === u.id) || (me.mode === 'stufe' && u.rank === levelInfo(me.level_key).rank);
    return `<section class="coll-group ${isMode ? 'is-mode' : ''}">
      <header><div><span class="coll-stufe">${esc(stufeName(u.stufe))}</span> <b>${esc(u.title)}</b>${isMode ? ' <span class="pill lav">übst du gerade</span>' : ''}</div>
        <span class="coll-prog"><i style="transform:scaleX(${ts.length ? m / ts.length : 0})"></i></span><span class="muted small">${m}/${ts.length}</span></header>
      <div class="coll-grid">${ts.map((t) => {
        const s = t.ok >= MASTER ? 's3' : t.ok > 0 ? 's1' : t.ko > 0 ? 's0 tried' : 's0';
        return `<button class="ctile ${s} ${t.lk ? 'lk' : ''}" data-id="${t.id}" title="${esc(t.term)}">
          <i>${num.get(t.id)}</i><b>${esc(symOf(t.term))}</b><small>${esc(t.term)}</small>
          ${t.ok > 0 && t.ok < MASTER ? `<span class="pips">${'●'.repeat(t.ok)}${'○'.repeat(MASTER - t.ok)}</span>` : ''}</button>`;
      }).join('')}</div>
    </section>`;
  }).join('');
}

function openTermModal(id) {
  const t = S.coll?.find((x) => x.id === id);
  if (!t) return;
  const state = t.ok >= MASTER ? '✅ stabil' : t.ok > 0 ? `noch ${MASTER - t.ok}× richtig bis stabil` : t.ko > 0 ? 'bisher nur falsch – dranbleiben!' : 'noch nicht geübt';
  const m = openModal(`
    <div class="term-modal">
      <p class="wiz-kicker">${esc(uvLabel(t.uv))}${t.lk ? ' · LK' : ''}</p>
      <h2>${esc(t.term)}</h2>
      <p class="term-def">${esc(t.definition)}</p>
      <div class="term-stats"><span class="pill good">${t.ok}× richtig</span><span class="pill bad">${t.ko}× falsch</span></div>
      <p class="muted small">${state}</p>
      <div class="actions single"><button class="btn btn-ghost" data-x>Schließen</button></div>
    </div>`);
  $('[data-x]', m).onclick = closeModal;
}

/* ---------- Erfolge ---------- */
const achStats = () => S.me;
function renderBadges() {
  const m = achStats();
  const done = ACH.filter((a) => (a.val(m) || 0) >= a.goal).length;
  $('#badge-count').textContent = `${done} / ${ACH.length}`;
  $('#ach-grid').innerHTML = ACH.map((a) => {
    const v = Math.min(a.goal, a.val(m) || 0);
    const ok = v >= a.goal;
    return `<div class="ach ${ok ? 'done' : ''}">
      <div class="ach-icon">${a.icon}</div>
      <div class="ach-txt"><b>${a.name}</b><span>${a.desc}</span>
        ${ok ? '<em>✓ geschafft</em>' : `<div class="ach-bar"><i style="transform:scaleX(${Math.max(0.03, v / a.goal)})"></i></div><em>${v} / ${a.goal}</em>`}</div>
    </div>`;
  }).join('');
}
function checkAchievements(silentFirst = false) {
  if (!S.me) return;
  const key = `chf-ach-${S.me.id}`;
  const m = achStats();
  const now = ACH.filter((a) => (a.val(m) || 0) >= a.goal).map((a) => a.id);
  const seenRaw = localStorage.getItem(key);
  localStorage.setItem(key, JSON.stringify(now));
  if (seenRaw == null && silentFirst) return [];
  const seen = new Set(JSON.parse(seenRaw || '[]'));
  return ACH.filter((a) => now.includes(a.id) && !seen.has(a.id));
}
function showAchievements(list) {
  if (!list?.length) return;
  const m = openModal(`
    <div class="levelup">
      <div class="ach-pop">${list.map((a) => `<span>${a.icon}</span>`).join('')}</div>
      <p class="kicker">${list.length === 1 ? 'Neuer Erfolg!' : `${list.length} neue Erfolge!`}</p>
      ${list.map((a) => `<h2>${a.name}</h2><p class="muted">${a.desc}</p>`).join('')}
      <div class="actions single"><button class="btn btn-gold" data-x>Stark! 💪</button></div>
    </div>`);
  $('[data-x]', m).onclick = closeModal;
  Sound.play('level');
  confetti(160);
}

/* ---------- Was übe ich? ---------- */
async function saveMode(mode, uv) {
  try {
    await rpc('ch_set_mode', { p_mode: mode, p_uv: uv });
    S.me = { ...S.me, mode, mode_uv: uv };
    S.players.set(S.me.id, { ...S.players.get(S.me.id), mode, mode_uv: uv });
    closeModal();
    renderMe();
    renderLists();
    if (S.tab === 'collection') renderCollection();
    Sound.play('go');
    toast(`${modeLabel(mode, uv, S.me.level_key)} – los geht's!`);
    return true;
  } catch (e) { toast(errText(e)); return false; }
}

function openModeModal() {
  const me = S.me;
  const L = levelInfo(me.level_key);
  const others = [...S.players.values()].filter((p) => p.id !== me.id);
  const peopleFor = (mode, uv) => others.filter((p) => p.mode === mode && (mode !== 'uv' || p.mode_uv === uv) && (mode !== 'stufe' || p.level_key === me.level_key));
  const ppl = (arr) => { const on = arr.filter((p) => S.online.get(p.id)).length; return arr.length ? `👥 ${arr.length}${on ? ` · <span class="on">${on} online</span>` : ''}` : ''; };
  let step = 1, dir = 1;
  const m = openModal(`
    <div class="wiz-head">
      <button type="button" class="wiz-back" data-back aria-label="Zurück">←</button>
      <div class="wiz-dots"><i></i><i></i></div>
      <button type="button" class="wiz-close" data-x aria-label="Schließen">✕</button>
    </div>
    <div class="wiz-body"></div>`);
  m.classList.add('wide-modal');
  const body = $('.wiz-body', m);
  const render = () => {
    $$('.wiz-dots i', m).forEach((d, i) => { d.classList.toggle('is-on', i + 1 === step); d.classList.toggle('is-done', i + 1 < step); });
    $('[data-back]', m).style.visibility = step > 1 ? 'visible' : 'hidden';
    let html;
    if (step === 1) {
      const opt = (mode, icon, title, sub, extra) => `
        <button type="button" class="mode-opt ${me.mode === mode ? 'is-on' : ''}" data-pick="${mode}">
          <span class="mo-icon">${icon}</span>
          <span class="mo-txt"><b>${title}</b><small>${sub}</small>${extra ? `<small class="mo-ppl">${extra}</small>` : ''}</span>
          <span class="mo-go">›</span>
        </button>`;
      html = `
        <p class="wiz-kicker">${esc(L.label)}</p>
        <h2>Was möchtest du üben?</h2>
        <p class="muted small">Duelle gibt es nur gegen Leute, die gerade <b>dasselbe</b> üben.</p>
        <div class="mode-opts">
          ${opt('stufe', '🎯', `Begriffe meiner Stufe`, `${poolCount('stufe', null)} Begriffe aus ${esc(levelShort(me.level_key))}`, ppl(peopleFor('stufe')))}
          ${opt('all', '🔁', 'Alles wiederholen', `${poolCount('all', null)} Begriffe von Kl. 7 bis ${esc(levelShort(me.level_key))}`, ppl(peopleFor('all')))}
          ${opt('uv', '📝', 'Ein Unterrichtsvorhaben', 'gezielt für Test oder Klausur', '')}
        </div>`;
    } else {
      const ranks = [...new Set(S.uvs.filter((u) => u.rank <= L.rank).map((u) => u.rank))].sort((a, b) => b - a);
      html = `
        <p class="wiz-kicker">Unterrichtsvorhaben</p>
        <h2>Welches Thema?</h2>
        <div class="uv-list">${ranks.map((r) => {
          const us = S.uvs.filter((u) => u.rank === r);
          return `<div class="uv-group"><div class="unit-band-title">${esc(stufeName(us[0].stufe))}</div>${us.map((u) => {
            const pr = S.uvProgress?.get(u.id);
            const pct = pr?.n ? Math.round((100 * pr.m) / pr.n) : 0;
            return `<button type="button" class="uv-chip ${me.mode === 'uv' && me.mode_uv === u.id ? 'is-on' : ''}" data-uv="${u.id}">
              <b>${esc(u.title)}</b>
              <small>${poolCount('uv', u.id)} Begriffe${pr ? ` · ${pct}% stabil` : ''} ${ppl(peopleFor('uv', u.id)) ? `· ${ppl(peopleFor('uv', u.id))}` : ''}</small>
              <span class="uv-prog"><i style="transform:scaleX(${pct / 100})"></i></span>
            </button>`;
          }).join('')}</div>`;
        }).join('')}</div>`;
    }
    body.innerHTML = `<div class="wiz-page ${dir > 0 ? 'from-right' : 'from-left'}">${html}</div>`;
  };
  const go = (n) => { dir = n > step ? 1 : -1; step = n; Sound.play('tap'); render(); };
  m.addEventListener('click', (e) => {
    const t = (sel) => e.target.closest(sel);
    if (t('[data-back]')) return go(1);
    if (t('[data-pick]')) {
      const mode = t('[data-pick]').dataset.pick;
      if (mode === 'uv') return go(2);
      return saveMode(mode, null);
    }
    if (t('[data-uv]')) return saveMode('uv', +t('[data-uv]').dataset.uv);
  });
  $('[data-x]', m).onclick = closeModal;
  render();
}

function openLevelModal() {
  const m = openModal(`
    <h2>Stufe wechseln</h2>
    <p class="muted small">Neues Schuljahr? Wähle deine neue Stufe und gib ihren Code ein. Deine Punkte und Erfolge bleiben.</p>
    <div class="level-picker" style="margin-top:14px"></div>
    <label class="field" style="margin-top:12px;text-align:left"><span>Code der neuen Stufe</span><input name="code" autocapitalize="off" spellcheck="false"></label>
    <p class="form-error"></p>
    <div class="actions"><button class="btn btn-ghost" data-x>Abbrechen</button><button class="btn btn-primary" data-ok>Wechseln</button></div>`);
  const get = levelPicker($('.level-picker', m), S.me.level_key);
  $('[data-x]', m).onclick = closeModal;
  $('[data-ok]', m).onclick = async () => {
    try {
      await rpc('ch_set_level', { p_level: get(), p_code: $('input', m).value });
      S.me = await rpc('ch_get_me');
      closeModal();
      await loadPlayers();
      await loadCollection();
      renderMe(); renderLists();
      toast(`Willkommen in ${levelShort(S.me.level_key)}! 🎓`);
    } catch (e) { $('.form-error', m).textContent = errText(e); }
  };
}

function openSettings() {
  const m = openModal(`
    <h2>Einstellungen</h2>
    <div style="display:grid;gap:10px;margin-top:16px">
      <button class="btn btn-ghost" data-mode>🎯 Was übe ich?</button>
      <button class="btn btn-ghost" data-level>🎓 Stufe wechseln (neues Schuljahr)</button>
      <button class="btn btn-ghost" data-sound>${Sound.on ? '🔇 Ton ausschalten' : '🔊 Ton einschalten'}</button>
      <button class="btn btn-ghost" data-logout>🚪 Abmelden</button>
    </div>
    <p class="muted small" style="margin-top:14px">Zum Wieder-Anmelden brauchst du deinen Namen und deine PIN.</p>
    <button class="link-btn danger-link" data-delete>Konto löschen</button>`);
  $('[data-delete]', m).onclick = openDeleteModal;
  $('[data-mode]', m).onclick = openModeModal;
  $('[data-level]', m).onclick = openLevelModal;
  $('[data-sound]', m).onclick = () => { Sound.toggle(); closeModal(); };
  $('[data-logout]', m).onclick = async () => {
    if (!confirm('Wirklich abmelden? Du brauchst danach deinen Namen und deine PIN.')) return;
    await rpc('ch_logout').catch(() => {});
    location.reload();
  };
}

// Konto endgültig löschen (mit PIN-Bestätigung)
function openDeleteModal() {
  const m = openModal(`
    <h2>Konto löschen?</h2>
    <p class="muted">Dein Name, deine Punkte, Erfolge, deine Sammlung und dein Verlauf werden <b>endgültig gelöscht</b>. Das kann nicht rückgängig gemacht werden.</p>
    <label class="field pin" style="max-width:200px;margin:14px auto 0"><span>Deine PIN zur Bestätigung</span>
      <input name="pin" inputmode="numeric" maxlength="4" placeholder="••••" autocomplete="off"></label>
    <p class="form-error" role="alert"></p>
    <div class="actions"><button class="btn btn-ghost" data-x>Abbrechen</button><button class="btn btn-danger" data-ok>Endgültig löschen</button></div>`);
  const pin = $('input[name=pin]', m);
  pin.addEventListener('input', () => { pin.value = pin.value.replace(/\D/g, '').slice(0, 4); });
  $('[data-x]', m).onclick = closeModal;
  $('[data-ok]', m).onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      await rpc('ch_delete_account', { p_pin: pin.value });
      closeModal();
      toast('Dein Konto wurde gelöscht. Tschüss! 👋', 2500);
      setTimeout(() => location.reload(), 2200);
    } catch (ex) { $('.form-error', m).textContent = errText(ex); btn.disabled = false; }
  };
  setTimeout(() => pin.focus(), 300);
}

/* =====================================================================
   Echtzeit
   ===================================================================== */
function subscribeLobby() {
  if (S.lobbyChan) return;
  S.lobbyChan = sb.channel('chemie-lobby', { config: { presence: { key: S.me.id } } });
  S.lobbyChan
    .on('presence', { event: 'sync' }, () => {
      const st = S.lobbyChan.presenceState();
      S.online = new Map(Object.entries(st).map(([k, v]) => [k, v.some((x) => x.status === 'duel') ? 'duel' : 'idle']));
      renderListsSoon();
    })
    .subscribe(async (status) => {
      if (status === 'SUBSCRIBED') await S.lobbyChan.track({ status: S.duel || S.run ? 'duel' : 'idle' });
    });

  S.dbChan = sb.channel(`chemie-db-${S.me.id}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ch_challenges', filter: `to_player=eq.${S.me.id}` }, (p) => onIncoming(p.new))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'ch_challenges', filter: `from_player=eq.${S.me.id}` }, (p) => onOutgoingUpdate(p.new))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ch_players' }, (p) => onPlayerChange(p.new))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ch_battles' }, () => loadBattlesSoon())
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ch_battle_players' }, () => loadBattlesSoon())
    .subscribe();
}
function setPresence(status) { S.lobbyChan?.track({ status }).catch(() => {}); }

function onPlayerChange(row) {
  if (!row?.id) return;
  S.players.set(row.id, { ...S.players.get(row.id), ...row });
  if (row.id === S.me.id && !S.duel && !S.run && !S.room) {
    S.me = { ...S.me, ...row };
    renderMe();
  }
  renderListsSoon();
}

/* ---------- Herausfordern ---------- */
async function challenge(pid) {
  const opp = S.players.get(pid);
  if (!opp || busy()) return;
  Sound.play('tap');
  try {
    const id = await rpc('ch_create_challenge', { p_to: pid });
    S.out = { id, opp };
    const k = stakesFor(opp);
    const m = openModal(`
      <div class="ring">${ringSVG()}<div class="ring-inner">${avatar(opp)}</div></div>
      <h2>Herausforderung gesendet!</h2>
      <p class="muted">Warte auf <b>${esc(opp.name)}</b>…</p>
      <p class="test-tag">${esc(modeLabel(S.me.mode, S.me.mode_uv, S.me.level_key))}</p>
      <div class="stake-big"><span class="pill good">Sieg ${signed(k.win)}</span><span class="pill bad">Niederlage ${signed(k.loss)}</span></div>
      <div class="actions single"><button class="btn btn-ghost" data-x>Zurückziehen</button></div>`,
    { dismissable: false, onClose: () => { if (S.out?.id === id) { rpc('ch_cancel_challenge', { p_id: id }).catch(() => {}); S.out = null; } } });
    const bar = $('.ring .bar', m);
    const stopRing = countdown(CHALLENGE_SECS, (f) => { bar.style.strokeDashoffset = 339.3 * (1 - f); }, () => {
      if (S.out?.id === id) { closeModal(); toast(`${opp.name} hat nicht reagiert. Versuch's nochmal!`); }
    });
    const poll = setInterval(async () => {
      if (S.out?.id !== id) return clearInterval(poll);
      const { data } = await sb.from('ch_challenges').select('*').eq('id', id).maybeSingle();
      if (data) onOutgoingUpdate(data);
    }, 2500);
    m.parentElement._stop = () => { stopRing(); clearInterval(poll); };
    $('[data-x]', m).onclick = closeModal;
  } catch (e) { toast(errText(e)); }
}

function onOutgoingUpdate(row) {
  if (!S.out || row.id !== S.out.id) return;
  const opp = S.out.opp;
  if (row.status === 'accepted' && row.duel_id) {
    S.out = null; closeModal(); startDuel(row.duel_id);
  } else if (row.status === 'declined') {
    S.out = null; closeModal(); toast(`${opp.name} hat abgelehnt 😅 – vielleicht später!`);
  } else if (row.status === 'cancelled') {
    S.out = null; closeModal(); toast(`${opp.name} übt inzwischen etwas anderes.`);
  }
}

async function checkPendingIncoming() {
  const { data } = await sb.from('ch_challenges').select('*')
    .eq('to_player', S.me.id).eq('status', 'pending').order('created_at', { ascending: false }).limit(1);
  if (data?.[0] && new Date(data[0].expires_at) > Date.now() - 5000) onIncoming(data[0]);
}

let titleFlash;
function onIncoming(row) {
  if (!row) return;
  if (row.status !== 'pending') {
    if (S.incoming?.id === row.id) { S.incoming = null; closeModal(); if (row.status === 'cancelled') toast('Die Herausforderung wurde zurückgezogen.'); }
    return;
  }
  if (busy() || S.incoming) return;
  const from = S.players.get(row.from_player);
  if (!from) { loadPlayers().then(() => S.players.get(row.from_player) && onIncoming(row)); return; }
  S.incoming = row;
  const k = stakesFor(from);
  const lvl = levelOf(from.points);
  Sound.play('ping');
  if (navigator.vibrate) navigator.vibrate([80, 60, 80]);
  if (document.hidden) {
    const t = document.title; let on = false;
    clearInterval(titleFlash);
    titleFlash = setInterval(() => { document.title = (on = !on) ? '⚔️ Herausforderung!' : t; if (!document.hidden) { clearInterval(titleFlash); document.title = t; } }, 900);
  }
  const m = openModal(`
    <div class="ring shake-in">${ringSVG()}<div class="ring-inner">${avatar(from)}</div></div>
    <h2>${esc(from.name)} fordert dich heraus!</h2>
    <p class="muted">${tile(lvl, 22)} ${LEVELS[lvl].name} · ${from.points} Punkte</p>
    <p class="test-tag">${esc(modeLabel(S.me.mode, S.me.mode_uv, S.me.level_key))}</p>
    <div class="stake-big"><span class="pill good">Sieg ${signed(k.win)}</span><span class="pill bad">Niederlage ${signed(k.loss)}</span></div>
    <div class="actions"><button class="btn btn-ghost" data-no>Ablehnen</button><button class="btn btn-duel" data-yes>⚔️ Annehmen</button></div>`,
  { dismissable: false, onClose: () => { if (S.incoming?.id === row.id) S.incoming = null; } });
  const bar = $('.ring .bar', m);
  const secs = Math.max(5, Math.min(CHALLENGE_SECS, (new Date(row.expires_at) - Date.now()) / 1000 || CHALLENGE_SECS));
  m.parentElement._stop = countdown(secs, (f) => { bar.style.strokeDashoffset = 339.3 * (1 - f); }, () => { if (S.incoming?.id === row.id) closeModal(); });
  $('[data-no]', m).onclick = () => { rpc('ch_respond_challenge', { p_id: row.id, p_accept: false }).catch(() => {}); closeModal(); };
  $('[data-yes]', m).onclick = async (e) => {
    e.currentTarget.disabled = true;
    try {
      const duelId = await rpc('ch_respond_challenge', { p_id: row.id, p_accept: true });
      S.incoming = null; closeModal(); startDuel(duelId);
    } catch (ex) { closeModal(); toast(errText(ex)); }
  };
}

/* =====================================================================
   Fragen anzeigen (Duell + Blitz)
   ===================================================================== */
function renderQuestion(q, { card, prompt, options, dir }) {
  $(dir).textContent = q.direction === 'def_term' ? '📖 Welcher Fachbegriff ist gemeint?' : '🔬 Was bedeutet dieser Begriff?';
  const c = $(card);
  c.classList.toggle('long', q.direction === 'def_term');
  c.classList.remove('enter'); void c.offsetWidth; c.classList.add('enter');
  $(prompt).textContent = q.prompt;
  const o = $(options);
  o.classList.toggle('long', q.direction === 'term_def');
  o.innerHTML = q.options.map((x, i) => `<button class="opt" data-i="${i}"><span class="k">${i + 1}</span>${esc(x)}</button>`).join('');
}
function markOptions(sel, correctIdx, choice) {
  $$(`${sel} .opt`).forEach((b, i) => {
    b.disabled = true;
    if (i === correctIdx) b.classList.add('right');
    else if (i === choice) b.classList.add('wrong');
    else b.classList.add('dim');
  });
}
function floatPts(card, text, miss) {
  const fp = document.createElement('div');
  fp.className = `float-pts ${miss ? 'miss' : ''}`;
  fp.textContent = text;
  $(card).append(fp);
  setTimeout(() => fp.remove(), 1100);
}

/* =====================================================================
   Duell
   ===================================================================== */
async function startDuel(duelId, { resume = false } = {}) {
  if (S.duel?.id === duelId) return;
  closeModal();
  S.out = null; S.incoming = null;
  const { data: d, error } = await sb.from('ch_duels').select('*').eq('id', duelId).single();
  if (error) { toast(errText(error)); return; }
  const iAmP1 = d.p1 === S.me.id;
  const oppId = iAmP1 ? d.p2 : d.p1;
  if (!S.players.get(oppId)) await loadPlayers();
  const opp = S.players.get(oppId) || { id: oppId, name: '???', points: 0, hue: 0 };
  S.duel = {
    id: duelId, d, iAmP1, opp, q: null, locked: false, done: false, ended: false,
    myScore: iAmP1 ? d.p1_score : d.p2_score, oppScore: iAmP1 ? d.p2_score : d.p1_score,
    stopTimer: null, poll: null, waitPoll: null, chan: null,
  };
  setPresence('duel');
  S.duel.chan = sb.channel(`chemie-duel-${duelId}`)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'ch_duels', filter: `id=eq.${duelId}` }, (p) => onDuelRow(p.new))
    .subscribe();
  S.duel.poll = setInterval(async () => {
    if (!S.duel || S.duel.id !== duelId) return;
    const { data } = await sb.from('ch_duels').select('*').eq('id', duelId).maybeSingle();
    if (data) onDuelRow(data);
  }, 3000);

  show('duel');
  $('#duel-tag').textContent = modeLabel(d.mode, d.mode_uv, S.me.level_key);
  $('#q-stage').hidden = false;
  $('#wait-stage').hidden = true;
  renderFighters();
  if (d.status === 'finished') return endDuel();
  if (!resume) await playIntro();
  nextQuestion();
}

function renderFighters() {
  const D = S.duel;
  $('#d-me').innerHTML = `<div class="f-top">${avatar(S.me)}<span class="f-name">${esc(S.me.name)}</span><span class="f-score" id="f-score-me">${D.myScore}</span></div><div class="lane" id="lane-me">${'<i></i>'.repeat(Q_COUNT)}</div>`;
  $('#d-opp').innerHTML = `<div class="f-top">${avatar(D.opp)}<span class="f-name">${esc(D.opp.name)}</span><span class="f-score" id="f-score-opp">${D.oppScore}</span></div><div class="lane" id="lane-opp">${'<i></i>'.repeat(Q_COUNT)}</div>`;
  paintLanes();
}

function paintLanes() {
  const D = S.duel;
  const mine = D.iAmP1 ? D.d.p1_answers : D.d.p2_answers;
  const theirs = D.iAmP1 ? D.d.p2_answers : D.d.p1_answers;
  const paint = (lane, arr, cur) => $$('i', lane).forEach((el, i) => {
    el.className = i < arr.length ? (arr[i].c ? 'ok' : 'ko') : i === cur ? 'now' : '';
  });
  paint($('#lane-me'), mine, D.q && !D.done ? D.q.idx : -1);
  paint($('#lane-opp'), theirs, theirs.length < Q_COUNT ? theirs.length : -1);
}

function onDuelRow(row) {
  const D = S.duel;
  if (!D || row.id !== D.id) return;
  const mineKey = D.iAmP1 ? 'p1_answers' : 'p2_answers';
  if ((row[mineKey]?.length || 0) < (D.d[mineKey]?.length || 0)) row = { ...row, [mineKey]: D.d[mineKey] };
  D.d = row;
  const oppScore = D.iAmP1 ? row.p2_score : row.p1_score;
  if (oppScore !== D.oppScore) { animateNumber($('#f-score-opp'), D.oppScore, oppScore, 500); D.oppScore = oppScore; }
  paintLanes();
  if (D.done) updateWaitText();
  if (row.status === 'finished') endDuel();
}

async function playIntro() {
  const D = S.duel;
  const intro = $('#intro');
  const side = (p) => {
    const l = levelOf(p.points);
    return `${avatar(p)}<div class="intro-name">${esc(p.name)}</div><div class="intro-lvl">${LEVELS[l].sym} · ${LEVELS[l].name} · ${p.points} P.</div>`;
  };
  $('#intro-me').innerHTML = side(S.me);
  $('#intro-opp').innerHTML = side(D.opp);
  $('#intro-count').innerHTML = '';
  intro.hidden = false;
  $$('.intro-side, .intro-vs span', intro).forEach((el) => { el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; });
  Sound.play('go');
  await sleep(1300);
  for (const t of ['3', '2', '1']) {
    $('#intro-count').innerHTML = `<span>${t}</span>`;
    Sound.play('tick');
    await sleep(620);
  }
  $('#intro-count').innerHTML = '<span>Los!</span>';
  Sound.play('go');
  await sleep(500);
  intro.hidden = true;
}

async function nextQuestion() {
  const D = S.duel;
  if (!D || D.ended) return;
  let q;
  for (let attempt = 0; ; attempt++) {
    try { q = await rpc('ch_next_question', { p_duel: D.id }); break; } catch (e) {
      if (attempt >= 3) { toast(errText(e)); return; }
      await sleep(1200);
    }
  }
  if (!S.duel || S.duel !== D) return;
  if (q.done) return showWaiting();
  D.q = q;
  D.locked = false;
  $('#q-count').innerHTML = `${q.idx + 1} / ${Q_COUNT}` + (q.bonus > 1 ? ` <span class="pill gold q-bonus">${'⭐'.repeat(q.bonus - 1)} Bonus +${q.bonus}</span>` : '');
  renderQuestion(q, { card: '#q-card', prompt: '#q-prompt', options: '#options', dir: '#q-dir' });
  paintLanes();
  const fill = $('#timer-fill');
  const left = Math.max(1, Q_TIME - (q.elapsed || 0));
  let warned = false;
  D.stopTimer = countdown(left, (f, secs) => {
    fill.style.transform = `scaleX(${(secs / Q_TIME).toFixed(4)})`;
    if (!warned && secs < 3.2) { warned = true; Sound.play('tick'); }
  }, () => answer(-1));
}

async function answer(choice) {
  const D = S.duel;
  if (!D || D.locked || !D.q) return;
  D.locked = true;
  D.stopTimer?.();
  $$('#options .opt').forEach((b) => { b.disabled = true; });
  if (choice >= 0) Sound.play('tap');
  let r;
  try {
    r = await rpc('ch_submit_answer', { p_duel: D.id, p_idx: D.q.idx, p_choice: choice });
  } catch (e) {
    if (String(e.message).includes('DUEL_OVER')) return endDuel();
    toast(errText(e));
    D.locked = false;
    return nextQuestion();
  }
  markOptions('#options', r.correct_index, choice);
  floatPts('#q-card', r.correct ? `+${r.points}` : choice < 0 ? 'Zeit um!' : 'Daneben!', !r.correct);
  Sound.play(r.correct ? 'right' : 'wrong');
  if (!r.correct && navigator.vibrate) navigator.vibrate(120);
  const key = D.iAmP1 ? 'p1_answers' : 'p2_answers';
  D.d = { ...D.d, [key]: [...D.d[key], { c: r.correct, s: r.points }] };
  animateNumber($('#f-score-me'), D.myScore, D.myScore + r.points, 500);
  D.myScore += r.points;
  D.q = r.finished ? null : D.q;
  paintLanes();
  await sleep(r.correct ? 900 : 2200);    // bei Fehlern länger: richtige Antwort lesen
  if (S.duel !== D || D.ended) return;
  if (r.finished) showWaiting(); else nextQuestion();
}

function showWaiting() {
  const D = S.duel;
  if (!D || D.ended) return;
  D.done = true;
  D.stopTimer?.();
  $('#q-stage').hidden = true;
  $('#wait-stage').hidden = false;
  paintLanes();
  updateWaitText();
  clearInterval(D.waitPoll);
  D.waitPoll = setInterval(async () => {
    if (S.duel !== D || D.ended) return clearInterval(D.waitPoll);
    try { if (await rpc('ch_claim_timeout', { p_duel: D.id })) endDuel(); } catch { /* weiter warten */ }
  }, 5000);
}

function updateWaitText() {
  const D = S.duel;
  const theirs = D.iAmP1 ? D.d.p2_answers : D.d.p1_answers;
  $('#wait-text').textContent = theirs.length >= Q_COUNT ? 'Wird ausgewertet…' : `Warte auf ${D.opp.name}… (${theirs.length} / ${Q_COUNT} beantwortet)`;
}

async function endDuel() {
  const D = S.duel;
  if (!D || D.ended) return;
  D.ended = true;
  D.stopTimer?.();
  clearInterval(D.poll);
  clearInterval(D.waitPoll);
  if (D.chan) sb.removeChannel(D.chan);
  $('#intro').hidden = true;
  let d = D.d;
  if (d.status !== 'finished') {
    for (let i = 0; i < 6; i++) {
      const { data } = await sb.from('ch_duels').select('*').eq('id', D.id).single();
      d = data;
      if (d?.status === 'finished') break;
      await sleep(800);
    }
  }
  const review = await rpc('ch_get_duel_review', { p_duel: D.id }).catch(() => []);
  const before = { ...S.me };
  S.me = await rpc('ch_get_me');
  S.duel = null;
  setPresence('idle');
  await loadPlayers();
  renderLists();
  renderMe();
  showDuelResult(d, D, before, review || []);
}

function pointsCard(before, delta, notes) {
  const lvlBefore = levelOf(before.points), lvlAfter = levelOf(S.me.points);
  const L = LEVELS[lvlAfter], next = LEVELS[lvlAfter + 1];
  const fracOf = (p) => { const l = levelOf(p); const n = LEVELS[l + 1]; return n ? (p - LEVELS[l].min) / (n.min - LEVELS[l].min) : 1; };
  $('#result-points').innerHTML = `
    <div class="kicker">Deine Punkte</div>
    <div class="delta ${delta > 0 ? 'up' : delta < 0 ? 'down' : ''}" id="delta-num">±0</div>
    <div class="delta-note">${notes.join(' · ')}</div>
    <div class="lvl-change">${tile(lvlAfter, 48, true)} <div style="text-align:left"><div>${L.name}</div><div class="muted small"><span id="res-pts">${before.points}</span> Punkte</div></div></div>
    <div class="progress"><i id="res-bar" style="transform:scaleX(${lvlAfter === lvlBefore ? Math.max(0.02, fracOf(before.points)) : 0.02})"></i></div>
    <div class="next-lvl">${next ? `Noch <b>${next.min - S.me.points}</b> Punkte bis <span class="mini-sym">${next.sym}</span> ${next.name}` : 'Gold erreicht! 🥇'}</div>
    ${lvlAfter < lvlBefore ? `<p class="muted small">Element verloren: ${LEVELS[lvlBefore].name} → ${L.name}. Hol es dir zurück!</p>` : ''}`;
  setTimeout(() => {
    animateNumber($('#delta-num'), 0, delta, 1200, signed);
    animateNumber($('#res-pts'), before.points, S.me.points, 1200);
    $('#res-bar').style.transform = `scaleX(${Math.max(0.02, fracOf(S.me.points))})`;
  }, 350);
  const extra = [];
  if (lvlAfter > lvlBefore) extra.push(() => levelUp(lvlAfter));
  return extra;
}

function afterResult(queue) {
  loadCollection().then(() => {
    const fresh = checkAchievements();
    const q = [...queue];
    if (fresh?.length) q.push(() => showAchievements(fresh));
    let delay = 1900;
    const runNext = () => {
      const f = q.shift(); if (!f) return;
      f();
      const back = $('#modal-root .modal-back');
      if (back && q.length) { const prev = back._onClose; back._onClose = () => { prev?.(); setTimeout(runNext, 250); }; }
    };
    setTimeout(runNext, delay);
  });
}

function showDuelResult(d, D, before, review) {
  const iAmP1 = D.iAmP1;
  const myScore = iAmP1 ? d.p1_score : d.p2_score;
  const oppScore = iAmP1 ? d.p2_score : d.p1_score;
  const myCorrect = iAmP1 ? d.p1_correct : d.p2_correct;
  const oppCorrect = iAmP1 ? d.p2_correct : d.p1_correct;
  const delta = (iAmP1 ? d.p1_delta : d.p2_delta) ?? 0;
  const oppBefore = iAmP1 ? d.p2_points_before : d.p1_points_before;
  const outcome = d.winner == null ? 'draw' : d.winner === S.me.id ? 'win' : 'loss';
  const beatHigher = outcome === 'win' && levelOf(oppBefore ?? 0) > levelOf(before.points);
  const opp = D.opp;
  const hero = {
    win: ['🏆', 'Sieg!', beatHigher ? `Wahnsinn! ${esc(opp.name)} steht im Periodensystem über dir – Bonuspunkte! 🚀` : `Stark! Du hast ${esc(opp.name)} besiegt.`],
    loss: ['💪', 'Knapp vorbei…', `${esc(opp.name)} war diesmal besser. Revanche?`],
    draw: ['🤝', 'Gleichstand!', 'Punktgleich – das war knapp!'],
  }[outcome];
  if (myCorrect >= Q_COUNT) hero[2] += ' ✨ 10 von 10 – Edelgaskonfiguration!';
  $('#result-hero').className = `result-hero ${outcome}`;
  $('#result-hero').innerHTML = `<div class="emblem">${hero[0]}</div><h1>${hero[1]}</h1><p>${hero[2]}</p>`;
  $('#result-score').className = 'card result-score';
  $('#result-score').innerHTML = `
    <div class="rs-side ${outcome === 'win' ? 'winner' : ''}">${avatar(S.me)}<b>${esc(S.me.name)}</b><span class="num">${myScore}</span><span class="sub">${myCorrect} / ${Q_COUNT} richtig</span></div>
    <div class="rs-mid">VS</div>
    <div class="rs-side ${outcome === 'loss' ? 'winner' : ''}">${avatar(opp)}<b>${esc(opp.name)}</b><span class="num">${oppScore}</span><span class="sub">${oppCorrect} / ${Q_COUNT} richtig</span></div>`;
  const notes = [];
  const myBonus = (iAmP1 ? d.p1_bonus : d.p2_bonus) ?? 0;
  if (myBonus) notes.push(`inkl. +${myBonus} Begriffs-Bonus`);
  if (d.counted === false) notes.push(`Heute schon 3× gegen ${esc(opp.name)} – nur der Begriffs-Bonus zählt. Fordere jemand anderen heraus!`);
  const queue = pointsCard(before, delta, notes);
  $('#review').innerHTML = review.map((r) => `
    <li>
      <span class="mark ${r.mine ? 'ok' : 'ko'}">${r.mine ? '✓' : '✗'}</span>
      <div><div class="q">${esc(r.term)}</div><div class="a">${esc(r.definition)}</div></div>
      <span class="oppm" title="${esc(opp.name)}">${esc(initials(opp.name))} ${r.opp ? '✓' : '✗'}</span>
    </li>`).join('');
  $('#result-actions').innerHTML = '<button class="btn btn-duel" id="btn-rematch">⚔️ Revanche</button><button class="btn btn-ghost" id="btn-back">Zur Lobby</button>';
  $('#btn-back').onclick = () => { show('lobby'); Sound.play('tap'); };
  $('#btn-rematch').onclick = () => {
    show('lobby');
    if (S.online.get(opp.id) === 'idle') challenge(opp.id); else toast(`${opp.name} ist gerade nicht verfügbar.`);
  };
  show('result');
  Sound.play(outcome === 'win' ? 'win' : outcome === 'loss' ? 'lose' : 'tap');
  if (outcome === 'win') confetti();
  afterResult(queue);
}

function levelUp(lvl) {
  const L = LEVELS[lvl];
  const m = openModal(`
    <div class="levelup">
      ${tile(lvl, 150, true)}
      <p class="kicker" style="margin-top:16px">Neues Element!</p>
      <h2>${L.name}</h2>
      <p class="muted">Ordnungszahl ${L.z} – Rang ${lvl + 1} von ${LEVELS.length}. Weiter so! 🎉</p>
      <div class="actions single"><button class="btn btn-gold" data-x>Weiter!</button></div>
    </div>`);
  $('[data-x]', m).onclick = closeModal;
  Sound.play('level');
  confetti(240);
}

/* =====================================================================
   Blitz-Runde
   ===================================================================== */
const newRun = (kind) => ({ kind, id: null, score: 0, combo: 0, mult: 1, n: 0, end: 0, locked: true, over: false, q: null, raf: 0, live: new Map() });
const rpcNext = (R) => (R.kind === 'battle' ? rpc('ch_battle_next', { p_battle: R.id }) : rpc('ch_run_next', { p_run: R.id }));
const rpcAnswer = (R, idx, choice) => (R.kind === 'battle'
  ? rpc('ch_battle_answer', { p_battle: R.id, p_idx: idx, p_choice: choice })
  : rpc('ch_run_answer', { p_run: R.id, p_idx: idx, p_choice: choice }));

function prepRunView(label, battle) {
  show('blitz');
  $('#blitz-tag').textContent = (battle ? '👥 Blitz-Battle · ' : '') + label;
  $('#b-score').textContent = '0';
  updateCombo(0, 1);
  $('#b-secs').textContent = BLITZ_SECS;
  $('#b-ring').style.strokeDashoffset = 0;
  $('#b-prompt').textContent = '';
  $('#b-options').innerHTML = '';
  $('#b-live').hidden = !battle;
  $('#b-live').innerHTML = '';
  $('#btn-blitz-stop').textContent = battle ? 'Battle verlassen' : 'Abbrechen';
}

function beginRun(R) {
  R.end = performance.now() + BLITZ_SECS * 1000;
  const tick = () => {
    if (S.run !== R || R.over) return;
    const left = Math.max(0, (R.end - performance.now()) / 1000);
    $('#b-secs').textContent = Math.ceil(left);
    $('#b-ring').style.strokeDashoffset = 326.7 * (1 - left / BLITZ_SECS);
    $('#v-blitz').classList.toggle('hurry', left < 10);
    if (left <= 0) { endBlitz(); return; }
    R.raf = requestAnimationFrame(tick);
  };
  R.raf = requestAnimationFrame(tick);
  nextBlitz();
}

async function startBlitz() {
  if (busy()) return;
  closeModal();
  const R = newRun('solo');
  S.run = R;
  setPresence('duel');
  prepRunView(modeLabel(S.me.mode, S.me.mode_uv, S.me.level_key), false);
  const go = $('#blitz-go');
  go.hidden = false;
  for (const t of ['3', '2', '1', 'Los!']) {
    go.innerHTML = `<span>${t}</span>`;
    Sound.play(t === 'Los!' ? 'go' : 'tick');
    await sleep(t === 'Los!' ? 380 : 560);
  }
  go.hidden = true;
  if (S.run !== R || R.over) return;
  try {
    R.id = await rpc('ch_run_start');
  } catch (e) { toast(errText(e)); S.run = null; setPresence('idle'); show('lobby'); return; }
  beginRun(R);
}

/* =====================================================================
   Blitz-Battle: Räume
   ===================================================================== */
let battlesTimer, knownBattles = null;
function loadBattlesSoon() { clearTimeout(battlesTimer); battlesTimer = setTimeout(loadBattles, 300); }
async function loadBattles() {
  if (!S.me) return;
  try { S.battles = (await rpc('ch_battle_list')) || []; } catch { S.battles = []; }
  // neuer Raum, bei dem ich mitmachen kann? → kurz Bescheid geben
  const ids = new Set(S.battles.map((b) => b.id));
  if (knownBattles && !busy()) {
    const fresh = joinableBattles().find((b) => !knownBattles.has(b.id));
    if (fresh && $('#v-lobby').classList.contains('is-active')) {
      Sound.play('ping');
      toast(`👥 ${fresh.host_name} hat einen Blitz-Battle eröffnet – mach mit!`, 4500);
    }
  }
  knownBattles = ids;
  renderArena();
  if (S.tab === 'blitz') renderBlitzTab();
}
function joinableBattles() {
  const me = S.me;
  if (!me) return [];
  const myRank = levelInfo(me.level_key).rank;
  return (S.battles || []).filter((b) => !(b.members || []).includes(me.id)
    && (b.mode === 'stufe' ? b.level_key === me.level_key : b.mode === 'uv' ? (uvById(b.mode_uv)?.rank ?? 99) <= myRank : true));
}

async function openBattle() {
  if (busy()) return;
  try { const id = await rpc('ch_battle_open'); Sound.play('go'); enterRoom(id); } catch (e) { toast(errText(e)); }
}
async function joinBattle(id) {
  if (busy()) return;
  const b = S.battles.find((x) => x.id === id);
  if (b && b.mkey !== modeKey(S.me) && !(await saveMode(b.mode, b.mode === 'uv' ? b.mode_uv : null))) return;
  try { await rpc('ch_battle_join', { p_battle: id }); Sound.play('go'); enterRoom(id); } catch (e) { toast(errText(e)); loadBattles(); }
}
function enterRoom(id) {
  closeModal();
  const R = { id, chan: null, poll: null, started: false, count: 0 };
  S.room = R;
  setPresence('duel');
  $('#room-players').innerHTML = '';
  $('#room-actions').innerHTML = '';
  show('room');
  R.chan = sb.channel(`chemie-room-${id}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ch_battles', filter: `id=eq.${id}` }, () => refreshRoom())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ch_battle_players', filter: `battle_id=eq.${id}` }, () => refreshRoom())
    .subscribe();
  R.poll = setInterval(refreshRoom, 2500);
  refreshRoom();
}
function closeRoom() {
  const R = S.room;
  if (!R) return;
  clearInterval(R.poll);
  if (R.chan) sb.removeChannel(R.chan);
  S.room = null;
}
async function leaveRoom() {
  const R = S.room;
  if (!R) return;
  closeRoom();
  await rpc('ch_battle_leave', { p_battle: R.id }).catch(() => {});
  setPresence('idle');
  show('lobby');
  loadBattles();
}
async function refreshRoom() {
  const R = S.room;
  if (!R) return;
  const [{ data: b }, { data: ps }] = await Promise.all([
    sb.from('ch_battles').select('*').eq('id', R.id).maybeSingle(),
    sb.from('ch_battle_players').select('player_id,name,hue,joined_at').eq('battle_id', R.id).order('joined_at'),
  ]);
  if (S.room !== R) return;
  if (!b || b.status === 'cancelled') {
    closeRoom(); setPresence('idle'); show('lobby'); loadBattles();
    toast('Der Raum wurde geschlossen.');
    return;
  }
  if (b.status !== 'open') {
    if (!R.started) { R.started = true; closeRoom(); startBattleRun(b); }
    return;
  }
  if ((ps || []).length > R.count && R.count) Sound.play('tap');
  R.count = (ps || []).length;
  renderRoom(b, ps || []);
}
function renderRoom(b, ps) {
  const isHost = b.host === S.me.id;
  const host = ps.find((p) => p.player_id === b.host);
  $('#room-mode').textContent = modeLabel(b.mode, b.mode_uv, b.level_key);
  $('#room-players').innerHTML = ps.map((p) => `
    <div class="rp ${p.player_id === S.me.id ? 'me' : ''}">${avatar({ name: p.name, hue: p.hue })}<b>${esc(p.name)}</b>
      ${p.player_id === b.host ? '<span class="crown" title="hat den Raum eröffnet">👑</span>' : ''}</div>`).join('')
    + Array.from({ length: Math.max(0, 4 - ps.length) }, () => '<div class="rp free"><span class="avatar ghost">?</span><b>frei</b></div>').join('');
  $('#room-count').textContent = `${ps.length} von max. 8 dabei`;
  $('#room-actions').innerHTML = isHost
    ? `<button class="btn btn-blitz btn-xl" id="room-start" ${ps.length < 2 ? 'disabled' : ''}>⚡ Battle starten${ps.length >= 2 ? ` (${ps.length})` : ''}</button>`
    : `<div class="room-wait"><div class="flask"></div><span>Warte, bis <b>${esc(host?.name || 'die Gastgeberin / der Gastgeber')}</b> startet…</span></div>`;
  $('#room-hint').innerHTML = isHost
    ? (ps.length < 2 ? 'Ihr braucht mindestens 2 Leute. Dein Raum erscheint bei allen, die dasselbe üben, in der <b>Arena</b> und im <b>Blitz-Tab</b> – sag Bescheid!'
      : 'Alle da? Dann los! Bis zum Start können noch weitere dazukommen.')
    : 'Gleich geht\'s los – alle bekommen <b>dieselben Fragen</b>, 60 Sekunden lang.';
  const st = $('#room-start');
  if (st) st.onclick = async () => {
    st.disabled = true;
    try { await rpc('ch_battle_start', { p_battle: b.id }); refreshRoom(); } catch (e) { toast(errText(e)); st.disabled = false; }
  };
}

/* ---------- Battle spielen ---------- */
async function startBattleRun(b) {
  const R = newRun('battle');
  R.id = b.id;
  S.run = R;
  setPresence('duel');
  prepRunView(modeLabel(b.mode, b.mode_uv, b.level_key), true);
  R.chan = sb.channel(`chemie-live-${b.id}`)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'ch_battle_players', filter: `battle_id=eq.${b.id}` }, (p) => onLive(R, p.new))
    .subscribe();
  R.poll = setInterval(() => loadLive(R), 2500);
  loadLive(R);
  let q;
  try { q = await rpc('ch_battle_next', { p_battle: b.id }); } catch (e) { toast(errText(e)); return endBlitz(true); }
  if (q.done) return endBlitz(q.cancelled);
  // Countdown nach der Startzeit des Servers – alle beginnen gleichzeitig
  const go = $('#blitz-go');
  go.hidden = false;
  const target = performance.now() + (q.wait || 0) * 1000;
  let last = null;
  for (;;) {
    const left = target - performance.now();
    if (left <= 0) break;
    const n = Math.ceil(left / 1000);
    if (n !== last) { go.innerHTML = `<span>${n}</span>`; Sound.play('tick'); last = n; }
    await sleep(Math.min(left, (left % 1000) || 1000));
  }
  go.innerHTML = '<span>Los!</span>';
  Sound.play('go');
  await sleep(350);
  go.hidden = true;
  if (S.run !== R || R.over) return;
  beginRun(R);
}

async function loadLive(R) {
  const { data } = await sb.from('ch_battle_players').select('player_id,name,hue,score,correct').eq('battle_id', R.id);
  if (S.run !== R || !data) return;
  data.forEach((row) => R.live.set(row.player_id, row));
  renderLive(R);
}
function onLive(R, row) {
  if (S.run !== R || !row?.player_id) return;
  R.live.set(row.player_id, { ...R.live.get(row.player_id), ...row });
  renderLive(R);
}
function renderLive(R) {
  const mine = R.live.get(S.me.id);
  if (mine) mine.score = Math.max(mine.score, R.score);
  const list = [...R.live.values()].sort((a, b) => b.score - a.score || b.correct - a.correct);
  $('#b-live').innerHTML = list.map((p, i) => `
    <li class="${p.player_id === S.me.id ? 'me' : ''} ${i === 0 && p.score > 0 ? 'lead' : ''}">
      <span class="lr">${i === 0 && p.score > 0 ? '👑' : i + 1}</span><b>${esc(p.name)}</b><span class="ls">${p.score}</span></li>`).join('');
}

function updateCombo(combo, mult) {
  $('#b-combo-n').textContent = combo;
  $('#b-mult').textContent = mult > 1 ? `×${mult}` : '';
  $('#b-combo').className = `b-combo m${mult}`;
  const toNext = combo >= 10 ? 1 : combo >= 5 ? (combo - 5) / 5 : combo / 5;
  $('#b-combo-bar').style.transform = `scaleX(${Math.max(0.02, toNext)})`;
}

async function nextBlitz() {
  const R = S.run;
  if (!R || R.over) return;
  let q;
  try { q = await rpcNext(R); } catch (e) { toast(errText(e)); return endBlitz(); }
  if (S.run !== R || R.over) return;
  if (q.done) return endBlitz();
  if (q.wait) { await sleep(q.wait * 1000); return nextBlitz(); }
  R.end = Math.min(R.end, performance.now() + q.left * 1000 + 300);
  R.q = q; R.locked = false; R.n = q.idx + 1;
  $('#b-count').innerHTML = `#${R.n}` + (q.bonus > 1 ? ` <span class="pill gold q-bonus">${'⭐'.repeat(q.bonus - 1)} ×${q.bonus}</span>` : '');
  renderQuestion(q, { card: '#b-card', prompt: '#b-prompt', options: '#b-options', dir: '#b-dir' });
}

async function blitzAnswer(choice) {
  const R = S.run;
  if (!R || R.locked || !R.q || R.over) return;
  R.locked = true;
  $$('#b-options .opt').forEach((b) => { b.disabled = true; });
  let r;
  try { r = await rpcAnswer(R, R.q.idx, choice); } catch (e) {
    if (String(e.message).includes('RUN_OVER')) return endBlitz();
    toast(errText(e)); R.locked = false; return nextBlitz();
  }
  if (S.run !== R) return;
  markOptions('#b-options', r.correct_index, choice);
  if (r.correct) {
    floatPts('#b-card', `+${r.points}`, false);
    Sound.play(r.mult > R.mult ? 'mult' : 'combo', r.combo);
  } else {
    floatPts('#b-card', R.combo >= 3 ? 'Combo weg!' : 'Daneben!', true);
    Sound.play('wrong');
    if (navigator.vibrate) navigator.vibrate(100);
  }
  if (r.mult > R.mult) { const c = $('#b-combo'); c.classList.add('boost'); setTimeout(() => c.classList.remove('boost'), 700); }
  animateNumber($('#b-score'), R.score, r.score, 400);
  R.score = r.score; R.combo = r.combo; R.mult = r.mult;
  updateCombo(r.combo, r.mult);
  if (R.kind === 'battle') renderLive(R);
  await sleep(r.correct ? 380 : 1400);
  if (S.run !== R || R.over) return;
  if (performance.now() >= R.end) return endBlitz();
  nextBlitz();
}

async function endBlitz(aborted = false) {
  const R = S.run;
  if (!R || R.over) return;
  R.over = true;
  cancelAnimationFrame(R.raf);
  clearInterval(R.poll);
  if (R.chan) sb.removeChannel(R.chan);
  $('#v-blitz').classList.remove('hurry');
  $$('#b-options .opt').forEach((b) => { b.disabled = true; });
  if (aborted || !R.id) { S.run = null; setPresence('idle'); show('lobby'); return; }
  $('#b-secs').textContent = '0';
  $('#blitz-go').hidden = false;
  $('#blitz-go').innerHTML = '<span>Zeit!</span>';
  Sound.play('tick');
  let res = null;
  for (let i = 0; i < 10 && !res; i++) {
    try {
      res = await (R.kind === 'battle' ? rpc('ch_battle_result', { p_battle: R.id }) : rpc('ch_run_result', { p_run: R.id }));
    } catch (e) {
      if (!String(e.message).includes('NOT_FINISHED')) { toast(errText(e)); break; }
      await sleep(800);
    }
  }
  $('#blitz-go').hidden = true;
  const before = { ...S.me };
  S.me = await rpc('ch_get_me');
  S.run = null;
  setPresence('idle');
  await loadPlayers();
  renderLists(); renderMe();
  if (!res) { show('lobby'); return; }
  if (R.kind === 'battle') showBattleResult(res, before); else showBlitzResult(res, before);
}

function showBlitzResult(r, before) {
  const all = [...S.players.values()].filter((p) => p.level_key === S.me.level_key && weekBlitz(p) > 0).sort((a, b) => weekBlitz(b) - weekBlitz(a));
  const place = all.findIndex((p) => p.id === S.me.id) + 1;
  const hero = r.new_best ? ['🚀', 'Neuer Rekord!', `${r.score} Punkte – so gut warst du noch nie!`]
    : r.score >= (before.blitz_best || 0) * 0.8 && r.score > 0 ? ['⚡', 'Starke Runde!', `Fast an deinem Rekord (${before.blitz_best}).`]
      : ['🧪', 'Runde vorbei!', before.blitz_best ? `Dein Rekord: ${before.blitz_best}. Da geht noch was!` : 'Gleich nochmal?'];
  $('#result-hero').className = `result-hero ${r.new_best ? 'win' : 'blitz'}`;
  $('#result-hero').innerHTML = `<div class="emblem">${hero[0]}</div><h1>${hero[1]}</h1><p>${hero[2]}</p>`;
  $('#result-score').className = 'card result-score blitz-sum';
  $('#result-score').innerHTML = `
    <div class="bs"><b id="bs-score">0</b><span>Punkte</span></div>
    <div class="bs"><b>${r.correct}</b><span>richtig</span></div>
    <div class="bs"><b>${r.best_combo}</b><span>beste Combo</span></div>
    <div class="bs"><b>${place ? `#${place}` : '–'}</b><span>Woche (Stufe)</span></div>`;
  const notes = [`+1…3 pro richtiger Antwort`];
  if (r.counted === false) notes.push('Heute schon 5 Blitz-Runden – diese zählt nur noch für den Highscore.');
  const queue = pointsCard(before, r.gained ?? 0, notes);
  const wrong = r.review.filter((x) => !x.ok);
  $('#review').innerHTML = (wrong.length ? wrong : r.review).map((x) => `
    <li><span class="mark ${x.ok ? 'ok' : 'ko'}">${x.ok ? '✓' : '✗'}</span>
      <div><div class="q">${esc(x.term)}</div><div class="a">${esc(x.definition)}</div></div><span></span></li>`).join('')
    || '<li><span></span><div class="muted">Keine Fragen beantwortet.</div><span></span></li>';
  $('.review h3').textContent = wrong.length ? 'Das übst du nochmal:' : 'Alles richtig – stark!';
  $('#result-actions').innerHTML = '<button class="btn btn-blitz" id="btn-again">⚡ Nochmal!</button><button class="btn btn-ghost" id="btn-back">Zur Lobby</button>';
  $('#btn-back').onclick = () => { show('lobby'); $('.review h3').textContent = 'Nochmal anschauen'; Sound.play('tap'); };
  $('#btn-again').onclick = () => { $('.review h3').textContent = 'Nochmal anschauen'; startBlitz(); };
  show('result');
  setTimeout(() => animateNumber($('#bs-score'), 0, r.score, 1100), 200);
  Sound.play(r.new_best ? 'win' : 'tap');
  if (r.new_best) confetti();
  afterResult(queue);
}

function showBattleResult(r, before) {
  const ps = r.players || [];
  const mine = ps.find((p) => p.id === S.me.id) || { place: ps.length, score: 0, correct: 0, bonus: 0, gained: 0 };
  const n = ps.length;
  const others = n - 1;
  const hero = mine.place === 1 && mine.score > 0
    ? ['👑', '1. Platz!', `Du hast den Blitz-Battle gegen ${plural(others, 'Person', 'Leute')} gewonnen!`]
    : mine.place === 2 ? ['🥈', '2. Platz!', 'Ganz knapp – beim nächsten Mal holst du dir die Krone.']
      : mine.place === 3 ? ['🥉', '3. Platz!', 'Auf dem Treppchen – stark!']
        : ['🧪', `Platz ${mine.place}`, 'Dranbleiben – jede Runde macht dich schneller!'];
  $('#result-hero').className = `result-hero ${mine.place === 1 ? 'win' : 'blitz'}`;
  $('#result-hero').innerHTML = `<div class="emblem">${hero[0]}</div><h1>${hero[1]}</h1><p>${hero[2]}</p>`;
  $('#result-score').className = 'card result-score battle-rank';
  $('#result-score').innerHTML = `<ol>${ps.map((p, i) => `
    <li class="${p.id === S.me.id ? 'me' : ''}" style="animation-delay:${i * 90}ms">
      <span class="medal">${['🥇', '🥈', '🥉'][p.place - 1] || p.place}</span>${avatar(p)}
      <span class="bn"><b>${esc(p.name)}</b><small>${p.correct} richtig · beste Combo ${p.best_combo}</small></span>
      <span class="num">${p.score}</span></li>`).join('')}</ol>`;
  const notes = [];
  if (mine.bonus) notes.push(`+${mine.bonus} Begriffs-Bonus`);
  const placeBonus = mine.score > 0 ? 5 * (n - mine.place) : 0;
  if (placeBonus && mine.counted !== false) notes.push(`+${placeBonus} Platz-Bonus`);
  if (mine.counted === false) notes.push('Heute schon 5 Battles – dieser zählt nur noch zum Spaß.');
  const queue = pointsCard(before, mine.gained ?? 0, notes);
  const wrong = (r.review || []).filter((x) => !x.ok);
  $('#review').innerHTML = (wrong.length ? wrong : r.review || []).map((x) => `
    <li><span class="mark ${x.ok ? 'ok' : 'ko'}">${x.ok ? '✓' : '✗'}</span>
      <div><div class="q">${esc(x.term)}</div><div class="a">${esc(x.definition)}</div></div><span></span></li>`).join('')
    || '<li><span></span><div class="muted">Keine Fragen beantwortet.</div><span></span></li>';
  $('.review h3').textContent = wrong.length ? 'Das übst du nochmal:' : 'Alles richtig – stark!';
  $('#result-actions').innerHTML = '<button class="btn btn-blitz" id="btn-again">👥 Neuer Battle</button><button class="btn btn-ghost" id="btn-back">Zur Lobby</button>';
  $('#btn-back').onclick = () => { show('lobby'); $('.review h3').textContent = 'Nochmal anschauen'; Sound.play('tap'); };
  $('#btn-again').onclick = () => { $('.review h3').textContent = 'Nochmal anschauen'; show('lobby'); openBattle(); };
  show('result');
  Sound.play(mine.place === 1 ? 'win' : mine.place <= 3 ? 'right' : 'tap');
  if (mine.place === 1 && mine.score > 0) confetti();
  afterResult(queue);
  loadBattles();
}

/* ---------- Tastatur & Klicks ---------- */
$('#options').addEventListener('click', (e) => { const b = e.target.closest('.opt'); if (b && !b.disabled) answer(+b.dataset.i); });
$('#b-options').addEventListener('click', (e) => { const b = e.target.closest('.opt'); if (b && !b.disabled) blitzAnswer(+b.dataset.i); });
document.addEventListener('keydown', (e) => {
  const n = parseInt(e.key, 10);
  if (!(n >= 1 && n <= 4)) return;
  if (S.duel && !S.duel.locked && $('#v-duel').classList.contains('is-active')) answer(n - 1);
  else if (S.run && !S.run.locked && $('#v-blitz').classList.contains('is-active')) blitzAnswer(n - 1);
});
$('#btn-forfeit').addEventListener('click', () => {
  const D = S.duel;
  if (!D) return;
  const m = openModal(`
    <h2>Wirklich aufgeben?</h2>
    <p class="muted">Alle restlichen Fragen zählen dann als falsch.</p>
    <div class="actions"><button class="btn btn-ghost" data-x>Weiterkämpfen</button><button class="btn btn-duel" data-ok>Aufgeben</button></div>`);
  $('[data-x]', m).onclick = closeModal;
  $('[data-ok]', m).onclick = async () => {
    closeModal();
    D.stopTimer?.();
    D.locked = true;
    await rpc('ch_forfeit_duel', { p_duel: D.id }).catch(() => {});
    showWaiting();
  };
});
$('#btn-blitz-stop').addEventListener('click', () => {
  if (S.run?.kind === 'battle' && !confirm('Battle wirklich verlassen? Deine Punkte bis jetzt bleiben stehen.')) return;
  endBlitz(true);
});

init();
