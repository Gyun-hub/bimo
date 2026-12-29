// --- 런처: 에이전트 · 폴더 선택 ---

let cmd = pref.get('cmd', 'claude');
let cwd = pref.get('cwd', '');
let folders = [];
let shown = [];
let active = 0;

let installed = []; // 감지된 AI CLI 명령어

function renderAgentPick() {
  const avail = [...AGENTS.filter(([c]) => installed.includes(c)).map(([c]) => c), ''];
  if (!avail.includes(cmd)) cmd = avail[0]; // 고른 CLI 가 사라졌으면 첫 번째로
  renderNewAgents();
  document.querySelector('.agents-pick').replaceChildren(...avail.map((c) => {
    const b = el('button');
    b.dataset.agent = c;
    const bars = el('span', 'u-bars'), ring = el('span', 'u-ring');
    bars.append(el('i'), el('i', 'u-wk'));
    ring.append(el('i'));
    b.append(el('span', 'water'), el('span', 'week'), ring, el('span', 'u-bat'), el('span', 'agent-name', LABELS[c]), el('span', 'u-num'), bars);
    paintFill(b);
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', c === cmd);
    b.addEventListener('click', () => {
      cmd = c;
      pref.set('cmd', cmd);
      renderAgentPick();
    });
    if (c) {
      b.addEventListener('pointerenter', () => showUsage(b, c));
      b.addEventListener('pointerleave', hideUsage);
      b.addEventListener('focus', () => showUsage(b, c));
      // Tab 으로 창 안 버튼에 들어가면 닫지 않는다(창에서 나갈 때는 아래 focusout)
      b.addEventListener('blur', (e) => { if (!$('usage-pop').contains(e.relatedTarget)) hideUsage(); });
    }
    return b;
  }));
}

// 사용량 표시 모양(설정 > 사용량). body.usage-<모양> 으로 CSS 만 바꾼다.
// pref 가 없으면 water — 1.3.x 까지 보이던 모양이 갑자기 바뀌지 않게.
const USAGE_STYLES = ['bars', 'water', 'num', 'ring', 'battery'];
function setUsageStyle(v) {
  if (!USAGE_STYLES.includes(v)) v = 'water';
  pref.set('usageStyle', v);
  document.body.classList.remove(...USAGE_STYLES.map((k) => `usage-${k}`));
  document.body.classList.add(`usage-${v}`);
  $('opt-usage-style').querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', x.dataset.style === v));
}
$('opt-usage-style').replaceChildren(...USAGE_STYLES.map((k) => {
  const b = el('button', 'st-seg', tr(`ui.usageStyle.${k}`));
  b.type = 'button';
  b.dataset.style = k;
  b.setAttribute('role', 'radio');
  b.addEventListener('click', () => setUsageStyle(k));
  return b;
}));
setUsageStyle(pref.get('usageStyle', 'water'));

// AI 버튼 배경 = 사용량. 물 높이(왼쪽→오른쪽) = 5시간, 바닥 줄 = 주간. 70%↑ 노랑, 90%↑ 빨강.
// 5분마다 다시 묻는다(메인이 1분 캐시, 너무 자주 물으면 사용량 서버가 막는다).
const usageFill = new Map(); // agent -> { five, week } 사용 %
function paintFill(b) {
  const u = usageFill.get(b.dataset.agent);
  b.classList.toggle('metered', !!u);
  if (!u) return;
  const five = u.five ?? 0, week = u.week ?? 0;
  const worst = Math.max(five, week);
  b.classList.toggle('warm', worst >= 70 && worst < 90);
  b.classList.toggle('hot', worst >= 90);
  b.style.setProperty('--fill', `${Math.min(100, five)}%`);
  b.style.setProperty('--week', `${Math.min(100, week)}%`);
  // 막대는 5시간·주간을 따로 칠한다(사용 70%↑ 노랑, 90%↑ 빨강)
  const tone = (v) => (v >= 90 ? 'var(--fail)' : v >= 70 ? 'var(--signal)' : 'var(--muted)');
  b.style.setProperty('--c5', tone(five));
  b.style.setProperty('--cw', tone(week));
  b.querySelector('.u-num').textContent = tr('ui.usage.numText', { five: Math.round(five), week: Math.round(week) });
  // 링·배터리는 남은 양: 40%↑ 초록, 10~40% 노랑, 10% 미만 빨강. 링 바깥 = 5시간, 안 = 주간
  const lvl = (v) => (v >= 40 ? 'var(--done)' : v >= 10 ? 'var(--signal)' : 'var(--fail)');
  const left = Math.max(0, 100 - five), leftW = Math.max(0, 100 - week);
  b.style.setProperty('--left', `${left}%`);
  b.style.setProperty('--leftw', `${leftW}%`);
  b.style.setProperty('--cb', lvl(left));
  b.style.setProperty('--cbw', lvl(leftW));
}
function setFill(agent, u) {
  const pick = (label) => u.limits?.find((l) => l.label === label)?.used;
  if (u.error) return; // 조회 오류(429·네트워크)면 이전 값 그대로 — 표시가 사라지지 않게
  if (u.limits?.length) usageFill.set(agent, { five: pick('5시간'), week: pick('주간') });
  else usageFill.delete(agent);
}
async function refreshFill(only = ['claude', 'codex']) {
  for (const agent of only.filter((a) => installed.includes(a))) {
    setFill(agent, agent === 'claude' && !claudeUsageOn ? {} : await api.getUsage(agent));
  }
  document.querySelectorAll('.agents-pick button').forEach(paintFill);
}
setInterval(refreshFill, 5 * 60 * 1000);
// Codex 는 이 PC 기록 파일만 읽어 가볍다 → 1분마다 따로 새로 본다(답이 끝난 뒤 바로 반영되게)
setInterval(() => installed.includes('codex') && refreshFill(['codex']), 60 * 1000);

// AI 버튼에 마우스를 올리면 남은 사용량 박스. 잠깐 머물러야 뜨고(지나가는 마우스에 안 뜨게), 결과는 메인이 1분 캐시.
let usageTimer = null;
let usageFor = null;
const untilText = (iso) => {
  if (!iso) return '';
  const min = Math.max(0, Math.round((new Date(iso) - Date.now()) / 60000));
  const d = Math.floor(min / 1440), h = Math.floor((min % 1440) / 60), m = min % 60;
  return tr('ui.time.resetIn', { t: [d && tr('ui.time.days', { n: d }), h && tr('ui.time.hours', { n: h }), !d && tr('ui.time.mins', { n: m })].filter(Boolean).join(' ') });
};
// getUsage 의 label 은 한국어 키('5시간'·'주간'·'주간 Opus' 등)라 비교는 그대로 하고 보여 줄 때만 번역한다
const limitLabel = (s) => {
  let m;
  if ((m = /^(\d+)시간$/.exec(s))) return tr('ui.usage.hours', { n: m[1] });
  if (s === '주간') return tr('ui.usage.week');
  if ((m = /^주간 (.+)$/.exec(s))) return tr('ui.usage.weekModel', { model: m[1] });
  return s;
};
function showUsage(btn, agent) {
  clearTimeout(usageTimer);
  usageTimer = setTimeout(() => {
    usageFor = agent;
    const box = $('usage-pop');
    const r = btn.getBoundingClientRect();
    Object.assign(box.style, { left: `${r.left}px`, top: `${r.bottom + 8}px` });
    box.replaceChildren(el('div', 'u-title', LABELS[agent]), el('p', 'u-note', tr('ui.loading')));
    box.hidden = false;
    fillUsage(agent, false);
  }, 250);
}
// force = [다시 조회]: 메인이 60초 캐시를 건너뛴다(10초 안 재조회는 캐시). 결과로 버튼 채움도 같이 바꾼다.
async function fillUsage(agent, force) {
  const box = $('usage-pop');
  const off = agent === 'claude' && !claudeUsageOn;
  const u = off ? { error: tr('ui.settings.usageOff') } : await api.getUsage(agent, force).catch((e) => ({ error: String(e?.message ?? e) }));
  if (usageFor !== agent || box.hidden) return;
  if (!off) { setFill(agent, u); document.querySelectorAll('.agents-pick button').forEach(paintFill); }
  const parts = [el('div', 'u-title', `${LABELS[agent]}${u.plan ? ` (${tr('ui.usage.plan', { plan: u.plan })})` : ''}`)];
  if (u.error) parts.push(el('p', 'u-note', u.error));
  for (const l of u.limits ?? []) {
    const left = Math.max(0, 100 - l.used);
    const row = el('div', `u-row${l.used >= 90 ? ' hot' : l.used >= 70 ? ' warm' : ''}`);
    const bar = el('div', 'u-bar');
    bar.append(el('i'));
    bar.firstChild.style.width = `${Math.min(100, l.used)}%`;
    row.append(el('span', 'u-label', limitLabel(l.label)), el('span', 'u-left', tr('ui.usage.left', { n: Math.round(left) })), bar, el('span', 'u-reset', untilText(l.resetsAt)));
    parts.push(row);
  }
  if (u.note) parts.push(el('p', 'u-note', u.note));
  const act = el('button', 'u-act', tr(off ? 'ui.usage.turnOn' : 'ui.usage.refresh'));
  act.type = 'button';
  act.addEventListener('click', () => {
    if (off) { closeUsage(); openSettings('usage'); $('opt-claude-usage').focus(); return; }
    act.disabled = true;
    act.textContent = tr('ui.loading');
    fillUsage(agent, true);
  });
  const acts = el('div', 'u-acts');
  acts.append(act);
  parts.push(acts);
  const hadFocus = box.contains(document.activeElement);
  box.replaceChildren(...parts);
  if (hadFocus) act.focus(); // 키보드로 [다시 조회] 했으면 새 버튼으로 포커스를 이어 준다
}
// 버튼에서 창으로 마우스를 옮길 틈을 준다. 창 위에 마우스가 있으면 닫지 않는다([다시 조회]·[설정에서 켜기]를 누를 수 있게).
function hideUsage() {
  clearTimeout(usageTimer);
  usageTimer = setTimeout(() => { if (!$('usage-pop').matches(':hover')) closeUsage(); }, 200);
}
function closeUsage() {
  clearTimeout(usageTimer);
  usageFor = null;
  $('usage-pop').hidden = true;
}
$('usage-pop').addEventListener('pointerenter', () => clearTimeout(usageTimer));
$('usage-pop').addEventListener('pointerleave', hideUsage);
// 키보드 포커스가 창 밖으로 나가면 닫는다. AI 버튼으로 돌아가거나 relatedTarget 이 없으면(버튼이 다시 그려짐·빈 곳 클릭) 그대로
$('usage-pop').addEventListener('focusout', (e) => {
  const to = e.relatedTarget;
  if (to && !$('usage-pop').contains(to) && !to.closest('.agents-pick')) closeUsage();
});

let lastDetect = 0;
async function detectAgents() {
  lastDetect = Date.now();
  installed = await api.detectAgents();
  renderAgentPick();
  refreshFill();
}
$('agents-refresh').addEventListener('click', (e) => withSpin(e.currentTarget, async () => {
  await detectAgents();
  const names = AGENTS.filter(([c]) => installed.includes(c)).map(([, label]) => label);
  return tr('ui.agents.refreshed', { list: names.length ? names.join(', ') : tr('ui.agents.none') });
}));

// 새로고침 버튼: 도는 동안 잠그고, 끝나면 입력창 위에 짧은 알림. 너무 빨리 끝나도 도는 게 보이게 최소 0.5초.
async function withSpin(btn, work, failPrefix = tr('ui.refreshFail')) {
  if (btn.classList.contains('spinning')) return;
  btn.classList.add('spinning');
  btn.disabled = true;
  try {
    const [msg] = await Promise.all([work(), new Promise((r) => setTimeout(r, 500))]);
    toast(msg);
  } catch (err) {
    toast(`${failPrefix}: ${err.message}`, true);
  } finally {
    btn.classList.remove('spinning');
    btn.disabled = false;
  }
}

let toastTimer;
function toast(text, kind) { // kind: true = 실패, 'copy' = 복사 알림(노란 굵은 글자)
  const t = $('toast');
  t.textContent = text;
  t.classList.toggle('bad', kind === true);
  t.classList.toggle('copy', kind === 'copy');
  t.hidden = false;
  t.classList.remove('show');
  void t.offsetWidth; // 연달아 떠도 애니메이션이 다시 돌게
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, kind === 'copy' ? 1300 : 2600); // 복사 알림만 짧게 (css #toast.copy.show 와 맞춘다)
}
// 앱 창으로 돌아오면 다시 찾는다(새로 설치한 CLI). 너무 자주 돌지 않게 10초 간격.
addEventListener('focus', () => { if (Date.now() - lastDetect > 10000) detectAgents(); });

// 저장소 아래에 그 워크트리를 붙여 계층으로 보여준다.
function orderedFolders() {
  const roots = folders.filter((f) => !f.worktreeOf);
  const out = [{ path: '', name: tr('ui.home'), tag: '' }];
  const add = (f, child) => out.push({
    path: f.path,
    name: basename(f.path),
    tag: [f.branch, child ? tr('ui.folder.worktree') : (f.trusted ? null : tr('ui.folder.untrusted'))].filter(Boolean).join(', '),
    untrusted: !child && !f.trusted,
    child,
  });
  for (const r of roots) {
    add(r, false);
    folders.filter((f) => f.worktreeOf === r.path).forEach((f) => add(f, true));
  }
  folders.filter((f) => f.worktreeOf && !roots.some((r) => r.path === f.worktreeOf)).forEach((f) => add(f, true));
  return out;
}

function renderFolderList() {
  const q = $('folder-search').value.trim();
  const ql = q.toLowerCase();
  shown = orderedFolders().filter((f) => !q || f.name.toLowerCase().includes(ql) || f.path.toLowerCase().includes(ql));
  if (/^([a-z]:)?[\\/]/i.test(q) && !shown.some((f) => f.path.toLowerCase() === ql)) shown.unshift({ path: q, name: tr('ui.folder.usePath'), tag: '' });
  active = Math.min(active, Math.max(0, shown.length - 1));
  const list = $('folder-list');
  if (!shown.length) return list.replaceChildren(el('li', 'none', tr('ui.folder.none')));
  list.replaceChildren(...shown.map((f, i) => {
    const li = el('li', f.child ? 'child' : '');
    li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', i === active);
    li.append(el('span', 'name', f.name), el('span', 'tag', f.tag), el('span', 'path', f.path || tr('ui.folder.homeDir')));
    li.addEventListener('pointerdown', (e) => { e.preventDefault(); launchFrom(f); });
    li.addEventListener('pointerenter', () => { active = i; renderFolderList(); });
    return li;
  }));
  list.children[active]?.scrollIntoView({ block: 'nearest' });
}

// --- 새 세션 창: 보드 오른쪽 클릭·[세션] 메뉴·Ctrl+N(⌘N) → 가운데 창. 위에서 AI, 아래 폴더를 고르면 바로 실행 ---
// newAt: 보드 오른쪽 클릭으로 열었을 때 누른 보드 좌표(그 자리에 놓는다). 다른 경로는 null → 빈 칸
let newAt = null;
function openNew(at) {
  newAt = at?.x != null ? at : null;
  $('new-pop').hidden = false;
  $('folder-search').value = '';
  renderNewAgents();
  const list = orderedFolders();
  active = Math.max(0, list.findIndex((f) => samePath(f.path, cwd))); // 마지막에 쓴 폴더에서 시작
  renderFolderList();
  $('folder-search').focus();
  api.listPaths(customDirs).then((items) => { folders = items; renderFolderList(); });
}
function closeNew() { $('new-pop').hidden = true; }
function renderNewAgents() {
  if ($('new-pop').hidden) return;
  const avail = [...AGENTS.filter(([c]) => installed.includes(c)).map(([c]) => c), ''];
  document.querySelector('.new-agents').replaceChildren(...avail.map((c) => {
    const b = el('button', null, LABELS[c]);
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', c === cmd);
    b.addEventListener('pointerdown', (e) => e.preventDefault()); // 검색칸 포커스 유지
    b.addEventListener('click', () => { cmd = c; pref.set('cmd', cmd); renderAgentPick(); });
    return b;
  }));
}
// 사이드바에서 폴더 줄을 누르면 그 폴더가 '마지막 폴더'가 된다(새 세션 창이 거기서 시작)
function choose(f) {
  cwd = f.path;
  pref.set('cwd', cwd);
  renderSidebar();
}
function launchFrom(f, at = newAt) {
  closeNew();
  choose(f);
  launch(f.path, at);
}

$('folder-search').addEventListener('input', () => { active = 0; renderFolderList(); });
$('folder-search').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') active = Math.min(active + 1, shown.length - 1);
  else if (e.key === 'ArrowUp') active = Math.max(active - 1, 0);
  else if (e.key === 'Enter') return shown[active] && launchFrom(shown[active]);
  else if (e.key === 'Escape') return closeNew();
  else return;
  e.preventDefault();
  renderFolderList();
});
$('new-pop').addEventListener('pointerdown', (e) => { if (e.target === $('new-pop')) closeNew(); }); // 바깥 누르면 닫기
// 목록에 없는 폴더: 탐색기(Finder)에서 고른다
$('folder-browse').addEventListener('click', async () => {
  const at = newAt;
  closeNew();
  const dir = await api.pickFolder(cwd);
  if (dir) launchFrom({ path: dir }, at);
});
// --- 확인 창 (앱 안): 앱 종료, 프로젝트 세션 전체 종료 등 되돌릴 수 없는 동작 앞에 띄운다 ---
let confirmDone = null;
// focusCancel: Enter 한 번에 실행되지 않게 [취소] 에 포커스 (협업 끊기처럼 되돌리기 번거로운 동작)
function confirmBox(title, text, okLabel = tr('ui.quit.ok'), focusCancel = false) {
  confirmDone?.(false);
  $('quit-title').textContent = title;
  $('quit-text').textContent = text;
  $('quit-ok').textContent = okLabel;
  $('quit-pop').hidden = false;
  $(focusCancel ? 'quit-cancel' : 'quit-ok').focus();
  return new Promise((resolve) => { confirmDone = resolve; });
}
function answerConfirm(ok) {
  $('quit-pop').hidden = true;
  const done = confirmDone;
  confirmDone = null;
  done?.(ok);
}
$('quit-ok').addEventListener('click', () => answerConfirm(true));
$('quit-cancel').addEventListener('click', () => answerConfirm(false));
$('quit-pop').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); answerConfirm(false); } });
$('quit-pop').addEventListener('pointerdown', (e) => { if (e.target === $('quit-pop')) answerConfirm(false); });

// X·Cmd+Q 를 누르면 메인이 묻는다
api.onConfirmClose(async (running) => {
  const unsaved = docs.filter((d) => d.dirty).length;
  const runs = schedules.filter((s) => s.last?.state === 'run').length; // 닫으면 main 이 claude -p 를 끈다
  const ok = await confirmBox(tr('ui.quit.title'), `${tr('ui.quit.text')}${unsaved ? `\n${tr('ui.quit.unsaved', { n: unsaved })}` : ''}${runs ? `\n${tr('ui.quit.sched', { n: runs })}` : ''}`);
  if (!ok) return;
  flushSave();
  api.closeApp();
});

// 프로젝트 테두리 오른쪽 위 [전체 종료]
async function closeGroup(name, list) {
  const ok = await confirmBox(tr('ui.group.closeTitle'), tr('ui.group.closeText', { name, n: list.length }), tr('ui.group.closeAll'));
  if (ok) list.forEach((n) => nodes.has(n.data.id) && n.el.querySelector('.close').click());
}

