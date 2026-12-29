// --- 예약: 정한 시간에 Claude 세션을 열고 프롬프트를 넣거나(세션 열기), 화면 없이 돌려 결과만 받는다(결과만 받기) ---
// Patchbay 예약을 옮겨 왔다. board.json(boardData.schedules)에 두고 Bimo 가 켜져 있어야 돈다. 앱이 꺼져 있던(PC 잠자기 포함) 동안 지난 예약은 켤 때 물어본다.
// { id, prompt, cwd, repeat: once|daily|weekdays|weekly|hours, start(ms, once·hours), time 'HH:MM', days [0-6], hours, out: session|result, perm: ask|read|edit, on, next, last }
// 전부 허용(--dangerously-skip-permissions)은 무인 실행 위험 때문에 두지 않는다 (main 도 ask·read·edit 만 받는다).
const SCHED_LATE = 2 * 60 * 1000; // 이만큼 넘게 늦으면 "놓친 예약"
const WEEK = tr('ui.sched.week').split(',');
const PERM_KEY = { ask: 'Ask', read: 'Read', edit: 'Edit' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pad2 = (v) => String(v).padStart(2, '0');
const localIso = (t) => new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const fmtDay = (d) => `${d.getMonth() + 1}/${d.getDate()}(${WEEK[d.getDay()]})`;
const fmtWhen = (t) => { const d = new Date(t); return `${fmtDay(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
const schedTitle = (s) => firstLine(s.prompt).slice(0, 40) || tr('ui.sched.untitled');
// 터미널 화면 끝 40줄 글자
const tailLines = (n) => {
  const b = n?.term.buffer.active, lines = [];
  if (b) for (let i = Math.max(0, b.length - 40); i < b.length; i++) lines.push(b.getLine(i)?.translateToString(true) ?? '');
  return lines;
};
const askingTrust = (lines) => lines.some((l) => /trust this folder|trust the files/i.test(l));

const { nextRun } = window.SCHED_TIME; // lib/sched-time.js (node:test 로 검사)
function repeatLabel(s) {
  if (s.repeat === 'once') return tr('ui.sched.once');
  if (s.repeat === 'hours') return tr('ui.sched.everyHours', { n: s.hours });
  if (s.repeat === 'weekly') return tr('ui.sched.weeklyAt', { days: s.days.map((d) => WEEK[d]).join('·'), time: s.time });
  return tr(s.repeat === 'daily' ? 'ui.sched.dailyAt' : 'ui.sched.weekdaysAt', { time: s.time });
}

// board.json 에서 읽은 예약 검사(손으로 고친 파일 대비). 못 쓰면 null, 고칠 수 있는 값은 기본값으로.
function cleanSched(s) {
  if (typeof s?.prompt !== 'string' || !s.id || !['once', 'daily', 'weekdays', 'weekly', 'hours'].includes(s.repeat)) return null;
  if (['once', 'hours'].includes(s.repeat) && !Number.isFinite(s.start)) return null;
  if (s.repeat === 'hours' && !(Number.isInteger(s.hours) && s.hours >= 1 && s.hours <= 168)) return null; // nextRun 0 나누기 방지
  if (['daily', 'weekdays', 'weekly'].includes(s.repeat) && !/^\d\d:\d\d$/.test(s.time ?? '')) return null;
  if (s.repeat === 'weekly' && !(Array.isArray(s.days) && s.days.length && s.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6))) return null;
  if (typeof s.cwd !== 'string') s.cwd = '';
  if (!['session', 'result', 'node'].includes(s.out) || (s.out === 'node' && typeof s.node !== 'string')) s.out = 'session';
  if (!Object.hasOwn(PERM_KEY, s.perm)) s.perm = 'ask';
  if (s.last?.state === 'run') s.last = { ...s.last, state: 'fail', msg: tr('ui.sched.interrupted') }; // 도는 중에 앱이 꺼졌다
  return s;
}
let schedMissed = []; // 다른 확인 창이 열려 있어 아직 못 물어본 놓친 예약
function schedTick() {
  const now = Date.now();
  let changed = false;
  for (const s of schedules) {
    if (!s.on || s.next == null || s.next > now) continue;
    // 아직 도는 중이면 겹쳐 돌리지 않고 다음 시각만 넘긴다
    if (s.last?.state !== 'run') {
      if (now - s.next > SCHED_LATE) { if (!schedMissed.includes(s)) schedMissed.push(s); } else runSched(s);
    }
    s.next = nextRun(s, now);
    if (s.next == null) s.on = false;
    changed = true;
  }
  if (changed) { save(); renderSched(); }
  // confirmBox 는 하나뿐이라 열린 창(종료 확인·삭제 등)을 취소시키지 않게 닫힌 뒤 틱에 모아 묻는다
  const missed = schedMissed.filter((s) => schedules.includes(s));
  if (!missed.length || confirmDone) return;
  schedMissed = [];
  confirmBox(tr('ui.sched.missedTitle'), tr('ui.sched.missedText', { n: missed.length, list: missed.map((s) => `· ${schedTitle(s)}`).join('\n') }), tr('ui.sched.run'))
    .then((ok) => ok && missed.forEach((s) => s.last?.state !== 'run' && runSched(s)));
}

// 여러 줄이 중간에 실행되지 않게 붙여넣기(bracketed paste)로 넣고 Enter 는 따로 (main mcpRoute 와 같은 방식)
// ESC 를 빼야 프롬프트 안의 \x1b[201~ 등으로 붙여넣기를 빠져나가 키 입력이 되지 않는다
function pastePrompt(id, prompt) {
  api.write(id, `\x1b[200~${prompt.replace(/\x1b/g, '').trim().replace(/\r?\n/g, '\r')}\x1b[201~`);
  setTimeout(() => api.write(id, '\r'), 300);
}
// 예약에 넣을 수 있는 열린 세션(셸 노드는 뺀다)
const schedNodes = () => [...nodes.values()].filter((n) => ['claude', 'codex'].includes(n.data.command) && !n.exited);

async function runSched(s) {
  const title = schedTitle(s);
  const at = Date.now();
  s.last = { at, state: 'run' };
  renderSched();
  if (s.out === 'node') {
    // 열린 세션에 이어 넣기: 일하는 중·권한 요청 중이면 넣지 않는다(넣으면 다음 턴 입력·권한 답으로 섞인다)
    const n = nodes.get(s.node);
    const busy = n && (effectiveState(n) === 'working' || (n.state === 'waiting' && n.waitKind === 'permission'));
    if (n && !n.exited && !busy) {
      pastePrompt(n.data.id, s.prompt);
      s.last = { at, state: 'ok', msg: tr('ui.sched.ranIn', { name: n.data.name }) };
    } else {
      s.last = { at, state: 'fail', msg: !n || n.exited ? tr('ui.sched.nodeGone') : tr('ui.sched.nodeBusy', { name: n.data.name }) };
      toast(tr('ui.sched.failToast', { title, msg: s.last.msg }), true);
    }
  } else if (s.out === 'result') {
    toast(tr('ui.sched.resultRunning', { title }));
    const r = await api.schedRun({ cwd: s.cwd, prompt: s.prompt, perm: s.perm, title }).catch((e) => ({ ok: false, error: e.message }));
    s.last = { at, state: r?.ok ? 'ok' : 'fail', msg: r?.error ?? '', file: r?.file };
    toast(r?.ok ? tr('ui.sched.resultDone', { title }) : tr('ui.sched.resultFail', { title, error: r?.error }), !r?.ok);
  } else {
    const [w, h] = NEW_SIZE;
    const id = crypto.randomUUID();
    await addNode({ id, command: 'claude', cwd: s.cwd, ...freeSpot(w, h), w, h, perm: s.perm, name: uniqueName(tr('ui.sched.sessName', { name: basename(s.cwd) })) }).catch(() => {});
    const n = nodes.get(id);
    // Claude 입력창(❯ 줄)이 뜰 때까지 기다렸다가 넣는다. 처음 띄울 땐 SessionStart 훅이 오지 않아 화면 글자로 본다.
    // 폴더 신뢰 확인 창(❯ No, exit 등)에서 멈추면 넣지 않는다 — 넣으면 Enter 가 "아니오" 를 고른다.
    const ready = () => { const lines = tailLines(n); return !askingTrust(lines) && lines.some((l) => /^\s*❯/.test(l)); };
    const t0 = Date.now();
    let ok = false;
    while (n && !n.exited && Date.now() - t0 < 90 * 1000) {
      if (n.state || ready()) { await sleep(1500); if (n.state || ready()) { ok = true; break; } }
      await sleep(500);
    }
    if (ok && !n.exited) {
      pastePrompt(id, s.prompt);
      s.last = { at, state: 'ok', msg: tr('ui.sched.ranIn', { name: n.data.name }) };
    } else {
      // screen: 실패 원인 확인용으로 그때 본 화면 끝 줄을 board.json 에 남긴다
      s.last = { at, state: 'fail', msg: tr(askingTrust(tailLines(n)) ? 'ui.sched.needTrust' : 'ui.sched.notReady'), screen: tailLines(n).filter((l) => l.trim()).slice(-15), exited: !!n?.exited, waited: Date.now() - t0 };
      toast(tr('ui.sched.failToast', { title, msg: s.last.msg }), true);
      if (n && !n.exited) focusNode(n);
    }
  }
  save();
  renderSched();
}

// 신뢰 확인용 세션: 그 폴더에서 Claude 를 한 번 열어 사용자가 직접 신뢰를 누르게 한다(대신 눌러 주지 않는다)
async function trustSession(cwd) {
  const [w, h] = NEW_SIZE;
  const id = crypto.randomUUID();
  await addNode({ id, command: 'claude', cwd, ...freeSpot(w, h), w, h }).catch(() => {});
  const n = nodes.get(id);
  if (n) focusNode(n);
  toast(tr('ui.sched.trustToast'));
}

// 예약 창(index.html #sched-pop): 목록 ↔ 만들기·고치기. 폼은 하나를 다시 쓰고 열 때만 값을 채운다(돌던 예약이 목록을 다시 그려도 입력이 지워지지 않게).
const schedPop = $('sched-pop');
const sf = schedPop.querySelector('.sched-form');
const sq = (name) => sf.elements[name];
let schedForm = null; // 고치는 중인 예약(새것이면 { cwd }), null = 목록
let schedDirs = []; // 폼 폴더 select 의 목록
sf.querySelector('.sched-days').append(...WEEK.map((d, i) => {
  const c = Object.assign(el('input'), { type: 'checkbox', name: 'day', value: String(i) });
  const l = el('label');
  l.append(c, el('span', null, d));
  return l;
}));
const closeSched = () => { schedPop.hidden = true; schedForm = null; };
function openSched(form = null) {
  schedForm = form;
  schedPop.hidden = false;
  if (form) fillSchedForm(form);
  renderSched();
  (form ? sq('prompt') : schedPop.querySelector('.sched-add')).focus();
}
schedPop.querySelector('.sched-x').addEventListener('click', closeSched);
schedPop.querySelector('.sched-add').addEventListener('click', () => openSched({ cwd: focused?.data.cwd ?? '' }));
schedPop.addEventListener('pointerdown', (e) => { if (e.target === schedPop) closeSched(); });
schedPop.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); schedForm && !schedForm.fromMenu ? openSched() : closeSched(); } });

const SCHED_ICON = {
  run: '<svg width="14" height="14" viewBox="0 0 16 16"><path d="M4.5 3v10l8.5-5z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
  // 목록 태그용 12px 단색 아이콘(폴더·반복·세션·결과)
  folder: '<svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h3l1.5 1.5h4.5A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
  repeat: '<svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.6-3.7M13 2.5v3h-3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  session: '<svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 3.5h11v9h-11zM5 7l2 1.5L5 10M8.5 10.5H11" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  result: '<svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5h5l3 3v8H4zM9 2.5v3h3M6 9h4M6 11h3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  edit: '<svg width="14" height="14" viewBox="0 0 16 16"><path d="M10.5 2.5l3 3-8 8H2.5v-3z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
  del: '<svg width="14" height="14" viewBox="0 0 16 16"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 9h5.6l.7-9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
};
function renderSched() {
  if (schedPop.hidden) return;
  const list = schedPop.querySelector('.sched-list');
  schedPop.querySelector('.sched-add').hidden = !!schedForm;
  schedPop.querySelector('.sched-box').classList.toggle('wide', !!schedForm);
  list.hidden = !!schedForm;
  sf.hidden = !schedForm;
  if (schedForm) return;
  if (!schedules.length) return list.replaceChildren(el('p', 'sched-none', tr('ui.sched.none')));
  list.replaceChildren(...schedules.map((s) => {
    const row = el('div', `sched-row${s.on ? '' : ' off'}`);
    // 왼쪽: 다음 실행 날짜·시각(크게)과 남은 시간
    const when = el('div', 'sched-when-box');
    if (s.on && s.next) {
      const d = new Date(s.next), left = s.next - Date.now();
      const rel = left < 3600e3 ? tr('ui.sched.inMin', { n: Math.max(1, Math.round(left / 60e3)) }) : left < 86400e3 ? tr('ui.sched.inHour', { n: Math.round(left / 3600e3) }) : tr('ui.sched.inDay', { n: Math.round(left / 86400e3) });
      when.append(el('span', 'sched-day', fmtDay(d)), el('span', 'sched-clock', `${pad2(d.getHours())}:${pad2(d.getMinutes())}`), el('span', 'sched-rel', rel));
    } else when.append(el('span', 'sched-clock off', tr('ui.sched.off')));
    // 가운데: 제목, 설정 태그, 지난 실행
    const mid = el('div', 'sched-mid');
    const title = el('div', 'sched-title', schedTitle(s));
    title.title = s.prompt;
    const tags = el('div', 'sched-tags');
    // 태그: 아이콘은 고정 SVG 만 innerHTML, 글자(폴더 이름 등)는 textContent. 길면 말줄임이라 전체를 툴팁에.
    const tag = (t, svg) => {
      const sp = el('span', 'sched-tag');
      if (svg) sp.innerHTML = svg;
      sp.append(el('span', null, t));
      sp.title = t;
      tags.append(sp);
    };
    tag(basename(s.cwd), SCHED_ICON.folder);
    tag(repeatLabel(s), SCHED_ICON.repeat);
    if (s.out === 'node') tag(nodes.get(s.node)?.data.name ?? tr('ui.sched.nodeGone'), SCHED_ICON.session);
    else {
      tag(tr(s.out === 'result' ? 'ui.sched.tagResult' : 'ui.sched.tagSession'), SCHED_ICON[s.out === 'result' ? 'result' : 'session']);
      tag(tr(`ui.sched.perm${PERM_KEY[s.perm] ?? 'Ask'}`));
    }
    mid.append(title, tags);
    if (s.last) {
      const L = { run: tr('ui.sched.lastRun'), ok: tr('ui.sched.lastOk'), fail: tr('ui.sched.lastFail') };
      const last = el('div', `sched-last ${s.last.state}`);
      last.append(el('i', 'sched-dot'), el('span', '', `${fmtWhen(s.last.at)} ${L[s.last.state] ?? ''}${s.last.msg ? ` · ${s.last.msg}` : ''}`));
      if (s.last.file) {
        const file = s.last.file;
        const open = el('button', 'sched-link', tr('ui.sched.openResult'));
        open.addEventListener('click', () => { closeSched(); openViewer(null, file, 0); });
        const where = el('button', 'sched-link', tr('ui.sched.reveal'));
        where.title = file;
        where.addEventListener('click', () => api.fileOp('reveal', dirOf(file), file, null).then((r) => r?.error && toast(r.error, true), (err) => toast(err.message, true)));
        last.append(open, where);
      }
      mid.append(last);
    }
    // 오른쪽: 켜기 스위치, 아이콘 버튼
    const side = el('div', 'sched-side-acts');
    const sw = el('button', 'sched-switch');
    sw.setAttribute('role', 'switch');
    sw.setAttribute('aria-checked', String(!!s.on));
    sw.title = tr(s.on ? 'ui.sched.turnOff' : 'ui.sched.turnOn');
    sw.append(el('i'));
    sw.addEventListener('click', () => {
      s.on = !s.on;
      if (s.on) s.next = nextRun(s, Date.now());
      if (s.on && s.next == null) { s.on = false; toast(tr('ui.sched.pastCantOn'), true); }
      save();
      renderSched();
    });
    const icon = (svg, label, fn, cls = '') => {
      const b = el('button', `sched-icon ${cls}`);
      b.innerHTML = svg; // 고정 아이콘만
      b.title = label;
      b.setAttribute('aria-label', label);
      b.addEventListener('click', fn);
      return b;
    };
    const run = icon(SCHED_ICON.run, tr('ui.sched.runNow'), () => runSched(s));
    run.disabled = s.last?.state === 'run';
    const ed = icon(SCHED_ICON.edit, tr('ui.sched.edit'), () => openSched(s));
    const del = icon(SCHED_ICON.del, tr('ui.sched.del'), async () => {
      if (!(await confirmBox(tr('ui.sched.delTitle'), tr('ui.sched.delText', { title: schedTitle(s) }), tr('ui.sched.del')))) return;
      schedules.splice(schedules.indexOf(s), 1);
      save();
      renderSched();
    }, 'del');
    side.append(sw, run, ed, del);
    row.append(when, mid, side);
    return row;
  }));
}

function fillSchedForm(src) {
  const soon = Math.ceil((Date.now() + 3600 * 1000) / 600000) * 600000;
  const v = { repeat: 'once', start: soon, time: '09:00', days: [1], hours: 1, out: 'session', perm: 'ask', prompt: '', ...src };
  schedDirs = orderedFolders();
  if (!schedDirs.some((x) => samePath(x.path, v.cwd ?? ''))) schedDirs.unshift({ path: v.cwd ?? '', name: basename(v.cwd) });
  sq('cwd').replaceChildren(...schedDirs.map((x, i) => Object.assign(el('option', null, x.name), { value: String(i) })));
  sq('cwd').value = String(schedDirs.findIndex((x) => samePath(x.path, v.cwd ?? '')));
  sq('prompt').value = v.prompt;
  sq('repeat').value = v.repeat;
  sq('start').value = localIso(Number.isFinite(v.start) ? v.start : soon);
  sq('hours').value = v.hours;
  sq('time').value = v.time;
  sf.querySelectorAll('[name=day]').forEach((c) => { c.checked = v.days.includes(Number(c.value)); });
  sf.querySelector(`[name=out][value=${['result', 'node'].includes(v.out) ? v.out : 'session'}]`).checked = true;
  const list = schedNodes();
  const none = Object.assign(el('option', null, tr('ui.sched.noNode')), { value: '' });
  sq('node').replaceChildren(...(list.length ? list.map((n) => Object.assign(el('option', null, `${n.data.name} · ${basename(n.data.cwd)}`), { value: n.data.id })) : [none]));
  sq('node').value = list.some((n) => n.data.id === v.node) ? v.node : list.includes(focused) ? focused.data.id : (list[0]?.data.id ?? '');
  sq('perm').value = Object.hasOwn(PERM_KEY, v.perm) ? v.perm : 'ask';
  sf.querySelector('.sched-err').textContent = '';
  delete sf.dataset.trust;
  syncSchedForm();
}
const schedDir = () => schedDirs[Number(sq('cwd').value)]?.path ?? '';
function syncSchedForm() {
  setPathText(sf.querySelector('.sched-path'), schedDir() || tr('ui.home'));
  sf.querySelectorAll('[data-for]').forEach((x) => { x.hidden = !x.dataset.for.split(' ').includes(sq('repeat').value); });
  // 열린 세션에 넣기는 그 세션의 폴더·권한을 그대로 쓴다
  const toNode = sf.querySelector('[name=out]:checked')?.value === 'node';
  sf.querySelector('.sched-node').hidden = !toNode;
  [sq('cwd').closest('label'), sf.querySelector('.sched-perm'), sf.querySelector('.sched-note')].forEach((x) => { x.hidden = toNode; });
  checkTrust();
}
// 세션 열기 + 아직 신뢰 안 한 폴더면 경고(결과만 받기는 신뢰 확인 없이 돈다)
let trustAsk = 0;
async function checkTrust() {
  const box = sf.querySelector('.sched-trust'), dir = schedDir(), my = ++trustAsk;
  if (sf.querySelector('[name=out]:checked')?.value !== 'session') return (box.hidden = true);
  const t = await api.claudeTrusted(dir).catch(() => null);
  if (my === trustAsk) box.hidden = t !== false;
}
sf.querySelector('.sched-trust-go').addEventListener('click', () => { sf.dataset.trust = '1'; sf.requestSubmit(); });
sf.addEventListener('change', syncSchedForm);
sf.querySelector('.sched-cancel').addEventListener('click', () => (schedForm?.fromMenu ? closeSched() : openSched()));
sf.addEventListener('submit', (e) => {
  e.preventDefault();
  const src = schedForm;
  if (!src) return;
  const err = (t) => { sf.querySelector('.sched-err').textContent = t; };
  const s = {
    cwd: schedDir(),
    prompt: sq('prompt').value.trim(),
    repeat: sq('repeat').value,
    start: new Date(sq('start').value).getTime(),
    time: sq('time').value,
    days: [...sf.querySelectorAll('[name=day]:checked')].map((c) => Number(c.value)),
    hours: Math.round(Number(sq('hours').value)),
    out: sf.querySelector('[name=out]:checked').value,
    perm: sq('perm').value,
    node: sq('node').value,
  };
  if (s.out === 'node') {
    const n = nodes.get(s.node);
    if (!n) return err(tr('ui.sched.errNode'));
    s.cwd = n.data.cwd; // 목록의 폴더 태그·제목용
  } else delete s.node;
  const goTrust = sf.dataset.trust === '1';
  delete sf.dataset.trust;
  if (!s.prompt) return err(tr('ui.sched.errPrompt'));
  if (['once', 'hours'].includes(s.repeat) && !Number.isFinite(s.start)) return err(tr('ui.sched.errStart'));
  if (s.repeat === 'once' && s.start <= Date.now()) return err(tr('ui.sched.errPast'));
  if (s.repeat === 'hours' && !(s.hours >= 1 && s.hours <= 168)) return err(tr('ui.sched.errHours'));
  if (['daily', 'weekdays', 'weekly'].includes(s.repeat) && !/^\d\d:\d\d$/.test(s.time)) return err(tr('ui.sched.errTime'));
  if (s.repeat === 'weekly' && !s.days.length) return err(tr('ui.sched.errDays'));
  const target = schedules.includes(src) ? src : { id: crypto.randomUUID() };
  Object.assign(target, s, { on: true, next: nextRun(s, Date.now()) });
  if (!schedules.includes(target)) schedules.push(target);
  save();
  toast(tr('ui.sched.saved', { when: fmtWhen(target.next) }));
  if (goTrust) { closeSched(); trustSession(s.cwd); } else openSched();
});
setInterval(schedTick, 20 * 1000);

(async () => {
  document.body.classList.add(`os-${api.platform}`); // 제목 표시줄 버튼 자리(Windows 오른쪽, Mac 왼쪽)
  // 준비 단계가 던져도 loadBoard·boardReady 까지는 가야 한다. 안 그러면 그 실행 동안 저장이 전혀 안 된다.
  try {
    winBuild = (await api.sysInfo()).build;
    await detectAgents();
    // 폴더 목록(git status 포함)은 큰 저장소에서 몇 초 걸려 보드를 먼저 띄우고 뒤에서 받는다. 오면 사이드바·프로젝트 묶음만 다시 그린다.
    refreshFolders();
    setSidebar(pref.get('sidebar', '1') === '1');
    setFilesPanel(pref.get('filesPanel', pref.get('sideTab', '') === 'files' ? '1' : '0') === '1'); // 예전 [파일] 탭을 보던 사람은 패널을 연 채로
  } catch (e) { console.error('boot prep failed', e); }
  // 읽기 실패로 초기화가 멈추면 빈 화면이 된다. 새 보드로 계속 간다.
  const saved = await api.loadBoard().catch(() => (toast(tr('ui.board.loadFail'), true), null));
  if (saved) {
    view = saved.view;
    links = saved.links ?? [];
    groupColors = saved.groupColors ?? {};
    saved.nodes.forEach(addNode);
    // 옛 보드엔 cards 가 없다. 손으로 고친 파일 대비로 경로가 글자인 것만.
    // 좌표·크기가 빠졌으면 버리지 않고 기본 크기와 빈 칸을 준다 (NaN 이면 bounds·미니맵이 깨진다)
    (Array.isArray(saved.cards) ? saved.cards : []).filter((d) => typeof d?.path === 'string' && d.id).forEach((d) => {
      if (!Number.isFinite(d.w) || !Number.isFinite(d.h)) [d.w, d.h] = docSize(d.path);
      if (!Number.isFinite(d.x) || !Number.isFinite(d.y)) Object.assign(d, freeSpot(d.w, d.h));
      addCard(d);
    });
    schedules = (Array.isArray(saved.schedules) ? saved.schedules : []).map(cleanSched).filter(Boolean);
    renderLinks();
  }
  $('empty').classList.remove('loading'); // 불러오기 끝 → save() 의 비어 있음 판정으로
  boardReady = true; // 불러오기 끝(성공·null·실패) — 이제부터 저장. 바로 아래 save() 가 최종 상태를 쓴다.
  applyView();
  save();
  schedTick();
  setTimeout(() => { sessBoot = true; loadSessions(); }, 3000);
  if (smoke) {
    if (!nodes.has('smoke')) await addNode({ id: 'smoke', command: '', cwd: '', x: 40, y: 40, w: 660, h: 420 });
    setTimeout(() => api.write('smoke', `${smoke}\r`), 2000);
  }
})().finally(() => $('empty').classList.remove('loading')); // 위에서 멈춰도(감지·읽기 실패) "불러오는 중" 에 남지 않게
