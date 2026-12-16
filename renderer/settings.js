// --- 설정 창: [일반 | 사용량 | 단축키] 탭. 언어·캐릭터·글꼴 크기·업데이트 / 사용량 / 단축키 ---
// 탭은 칸의 hidden·aria-selected 만 바꾼다 — 스위치 등 요소를 다시 만들지 않는다(깜빡임·상태 유실 없음)
const settingsTabs = [...$('settings-pop').querySelectorAll('[role=tab]')];
function setSettingsTab(tab) {
  for (const b of settingsTabs) {
    const on = b.dataset.tab === tab;
    b.setAttribute('aria-selected', String(on));
    $('settings-pop').querySelector(`[data-pane="${b.dataset.tab}"]`).hidden = !on;
  }
}
function openSettings(tab = 'general') {
  setSettingsTab(tab);
  $('settings-pop').hidden = false;
  settingsTabs.find((b) => b.dataset.tab === tab)?.focus();
}
function closeSettings() {
  $('settings-pop').hidden = true;
}
settingsTabs.forEach((b) => b.addEventListener('click', () => setSettingsTab(b.dataset.tab)));
// 단축키 탭 = 보드 위 #keys-list 복제(문구·Mac ⌘ 바꾸기가 끝난 뒤라 그대로 쓴다)
$('settings-keys').append(Object.assign($('keys-list').cloneNode(true), { id: '', className: 'keys-grid', hidden: false }));
$('settings-close').addEventListener('click', closeSettings);
$('settings-pop').addEventListener('pointerdown', (e) => { if (e.target === $('settings-pop')) closeSettings(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('settings-pop').hidden) closeSettings(); });
// 언어는 저장하고 main 에도 바로 알린다(알림·오류 문구). 화면은 다시 시작할 때 적용한다.
// [다시 시작] 은 종료 확인 창을 거친다. relaunch 가 없는 main 이면 버튼을 숨기고 안내만 둔다.
$('set-lang').value = lang;
$('set-lang').addEventListener('change', (e) => {
  pref.set('lang', e.target.value);
  api.setLang?.(e.target.value);
  $('set-lang-note').hidden = $('set-restart').hidden = e.target.value === lang;
  if (typeof api.relaunch !== 'function') $('set-restart').hidden = true;
});
$('set-restart').addEventListener('click', async () => {
  const running = [...nodes.values()].filter((n) => !n.exited).length;
  const unsaved = docs.filter((d) => d.dirty).length;
  const ok = await confirmBox(tr('ui.restart.title'), `${tr('ui.restart.text', { n: running })}${unsaved ? `\n${tr('ui.quit.unsaved', { n: unsaved })}` : ''}`, tr('ui.update.restart'));
  if (!ok) return;
  flushSave();
  api.relaunch();
});
// 글꼴 크기: 새 터미널은 fontSize() 로 열고, 열린 터미널은 바로 바꿔 fit(→ onResize → pty resize) 한다
$('set-font').value = fontSize();
$('set-font').addEventListener('change', (e) => {
  const v = fontSize(e.target.value);
  e.target.value = v;
  pref.set('fontSize', v);
  nodes.forEach((n) => { n.term.options.fontSize = v; n.fit.fit(); });
});
$('set-update').addEventListener('click', async (e) => {
  const b = e.currentTarget, msg = $('set-update-msg');
  b.disabled = true;
  msg.textContent = tr('ui.settings.checking');
  try { msg.textContent = await updateMessage(); } catch (err) { msg.textContent = tr('ui.settings.updateFail', { error: err.message }); }
  b.disabled = false;
});

// 터미널에 입력 중이어도 열리게 캡처 단계에서 받는다
addEventListener('keydown', (e) => {
  if (!mod(e) || e.shiftKey || e.altKey || e.code !== 'KeyN') return;
  e.preventDefault();
  e.stopPropagation();
  $('new-pop').hidden ? openNew() : closeNew();
}, true);

// 새 노드는 겹치지 않는 빈 칸에 둔다. 보이는 영역 왼쪽 위부터 격자로 훑고, 서브 에이전트 카드 줄 자리까지 비워 둔다.
function freeSpot(w, h) {
  const gap = 110; // 프로젝트 테두리(24)·이름표(32)가 옆 프로젝트와 겹치지 않게
  const taken = [...nodes.values(), ...cards.values()].map((m) => ({ x: m.data.x, y: m.data.y, r: rightEdge(m), b: bottomEdge(m) }));
  const x0 = -view.x / view.scale + gap;
  const y0 = -view.y / view.scale + gap;
  for (let row = 0; row < 20; row++) {
    for (let col = 0; col < 6; col++) {
      const x = x0 + col * (w + gap);
      const y = y0 + row * (h + gap);
      if (taken.every((t) => x + w + gap <= t.x || x >= t.r + gap || y + h + gap <= t.y || y >= t.b + gap)) return { x, y };
    }
  }
  return { x: x0, y: y0 };
}

// 새 세션 창 크기. Claude Code 입력창·표가 줄바꿈 없이 들어가는 너비(약 110칸)
const NEW_SIZE = [1040, 660];
function launch(dir, spot, agent = cmd) {
  const [w, h] = NEW_SIZE;
  spot ??= freeSpot(w, h);
  const id = crypto.randomUUID();
  addNode({ id, command: agent, cwd: dir, ...spot, w, h }).then(() => nodes.has(id) && focusNode(nodes.get(id)));
}
// 보드 빈 곳 오른쪽 클릭 → 새 세션·가져오기·예약. 새 세션 창에서 실행하면 누른 자리에 놓는다
viewport.addEventListener('contextmenu', (e) => {
  if (!e.target.closest('#board, #empty') && e.target !== viewport) return;
  if (e.target.closest('.node, .pin, .group-cover, button, input, textarea, select, a, [contenteditable]')) return;
  e.preventDefault();
  // 터미널에 포커스가 남아 있으면 메뉴 중 친 글자·Esc 가 pty 로 간다
  document.activeElement?.blur();
  const r = viewport.getBoundingClientRect();
  const at ={ x: (e.clientX - r.left - view.x) / view.scale, y: (e.clientY - r.top - view.y) / view.scale };
  showMenu('board', [
    sideItem(tr('ui.ctx.new', { agent: LABELS[cmd] ?? cmd }), () => openNew(at)),
    sideItem(tr('ui.mb.import'), openImport),
    sideItem(tr('ui.ctx.sched'), () => openSched()),
  ], atMouse(e));
});

// 프로젝트 바로 옆(오른쪽, 안 되면 아래) 빈자리. 둘 다 막혀 있으면 undefined → 아무 빈 칸.
function groupSpot(list) {
  const [w, h] = NEW_SIZE, g = SNAP_GAP;
  const free = (x, y) => [...nodes.values(), ...cards.values()].every((m) =>
    x + w + g <= m.data.x || x >= rightEdge(m) + g || y + h + g <= m.data.y || y >= bottomEdge(m) + g);
  const right = Math.max(...list.map(rightEdge)) + g, top = Math.min(...list.map((n) => n.data.y));
  const left = Math.min(...list.map((n) => n.data.x)), bottom = Math.max(...list.map(bottomEdge)) + g;
  return free(right, top) ? { x: right, y: top } : free(left, bottom) ? { x: left, y: bottom } : undefined;
}

// 프로젝트 이름표 옆 [+] 메뉴: 새 세션(깔린 AI 중 고르기) / 세션 가져오기(이 프로젝트에서 했던 대화, 7개 높이로 스크롤)
// 사이드바 줄의 [+]·[⋯](오른쪽 클릭) 도 같은 #group-menu 를 쓴다.
const projectKeyOfPath = (p) => (p ? (folders.find((x) => samePath(x.path, p))?.worktreeOf || p).replace(/[\\/]+$/, '').toLowerCase() : '');
let groupMenuFor = null;
const availAgents = () => [...AGENTS.filter(([c]) => installed.includes(c)).map(([c]) => c), ''];
// 깔린 AI + PowerShell. 고르면 그 AI 로 실행하고 다음 기본값(헤더 cmd)도 그걸로 바꾼다(keepCmd 면 그대로 — 카드 AI 바꾸기).
function agentItems(run, keepCmd) {
  return availAgents().map((c) => {
    const b = el('button', 'gm-item gm-agent');
    b.dataset.agent = c;
    b.innerHTML = `<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">${glyphOf(c)}</svg>`; // 고정 아이콘만
    b.append(el('span', null, LABELS[c]));
    b.addEventListener('click', () => {
      closeGroupMenu();
      if (!keepCmd) { cmd = c; pref.set('cmd', cmd); renderAgentPick(); }
      run(c);
    });
    return b;
  });
}
// 버튼 아래에 두되 화면 밖으로 나가면 오른쪽·위로 당긴다. r 은 연 순간의 버튼 자리(사이드바 버튼은 마우스가 떠나면 숨는다).
function placeMenu(r) {
  const menu = $('group-menu');
  // 창보다 길면 창 높이로 자르고 안에서 스크롤
  menu.style.maxHeight = '';
  const tall = menu.offsetHeight > innerHeight - 16;
  Object.assign(menu.style, { maxHeight: tall ? `${innerHeight - 16}px` : '', overflowY: tall ? 'auto' : '' });
  const h = menu.offsetHeight;
  // 아래가 모자라면 위로 뒤집되, 위도 모자라면 화면 안에서 연 줄을 덜 가리는 자리(아래쪽 끝에 붙임)
  const top = r.bottom + 6 + h <= innerHeight - 8 ? r.bottom + 6 : r.top - h - 6 >= 8 ? r.top - h - 6 : Math.max(8, Math.min(r.bottom + 6, innerHeight - h - 8));
  Object.assign(menu.style, { left: `${Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8))}px`, top: `${top}px` });
}
function showMenu(key, parts, anchor) {
  closeGroupMenu();
  groupMenuFor = key;
  $('group-menu').classList.toggle('mb-menu', String(key).startsWith('mb:'));
  $('group-menu').replaceChildren(...parts);
  $('group-menu').hidden = false;
  const r = anchor.getBoundingClientRect();
  placeMenu(r);
  return r;
}
// 했던 세션 목록 캐시: main 이 기록 파일을 수백 개 읽어 느리다 → 시작·사이드바 열기·창 포커스 때 미리 받아 두고,
// 진행 중이면 그 Promise 를 같이 쓰고 30초 안에는 다시 부르지 않는다. 실패하면 이전 캐시를 그대로 쓴다.
let sessCache = null, sessAt = 0, sessLoading = null;
let sessBoot = false; // 시작 직후엔 미리 받지 않는다(보드·폴더 목록을 먼저 띄우게 디스크 읽기를 미룬다) — 초기화 3초 뒤부터
function loadSessions() {
  if (sessLoading) return sessLoading;
  if (sessCache && Date.now() - sessAt < 30000) return Promise.resolve(sessCache);
  return (sessLoading = api.listSessions().catch(() => null).then((all) => {
    sessLoading = null;
    if (Array.isArray(all)) { sessCache = all; sessAt = Date.now(); }
    return sessCache ?? [];
  }));
}
const sessionsOf = (all, key) => (all ?? []).filter((s) => projectKeyOfPath(s.cwd) === key).sort((a, b) => b.at - a.at);
const projectSessions = (key) => loadSessions().then((all) => sessionsOf(all, key));
// at: 누를 때 자리를 정하는 함수(없으면 아무 빈 칸)
function sessRow(s, at) {
  const li = el('li', 'gm-sess');
  li.append(el('span', 'gm-title', nameOfSession(s.agent, s.id) ?? s.title), el('span', 'gm-meta', `${LABELS[s.agent] ?? s.agent}, ${openOnBoard(s) ? tr('ui.onBoard') : ago(s.at)}`));
  li.addEventListener('click', () => { closeGroupMenu(); openImported(s, at?.()); });
  return li;
}
function openGroupMenu(key, name, list, anchor) {
  const imp = el('button', 'gm-item gm-has-sub', tr('ui.import'));
  const sub = el('ul', 'gm-sub');
  sub.hidden = true;
  sub.append(el('li', 'gm-none', tr('ui.loading')));
  const showSub = () => {
    sub.hidden = false;
    const r = imp.getBoundingClientRect();
    const room = innerWidth - r.right > 330;
    Object.assign(sub.style, { top: `${r.top - 6}px`, left: room ? `${r.right + 4}px` : `${r.left - 324}px` });
  };
  imp.addEventListener('pointerenter', showSub);
  imp.addEventListener('click', showSub);
  const sch = el('button', 'gm-item', tr('ui.sched.groupItem'));
  sch.addEventListener('click', () => { closeGroupMenu(); openSched({ cwd: list[0].data.cwd, fromMenu: true }); });
  showMenu(key, [el('div', 'gm-label', tr('ui.menu.newLabel')), ...agentItems((c) => launch(list[0].data.cwd, groupSpot(list), c)), el('div', 'gm-sep'), imp, sch, sub], anchor);
  projectSessions(key).then((mine) => {
    if (groupMenuFor !== key) return;
    if (!mine.length) return sub.replaceChildren(el('li', 'gm-none', tr('ui.menu.noHistory', { name })));
    sub.replaceChildren(...mine.map((s) => sessRow(s, () => groupSpot(list))));
  });
}
// 사이드바 폴더 줄 [+]: 고를 AI 가 하나(PowerShell 만)면 메뉴 없이 바로 연다
function openSideNew(f, anchor) {
  const avail = availAgents();
  if (avail.length === 1) return launch(f.path, undefined, cmd); // AI 감지 전(installed=[])이면 저장된 기본 AI 유지
  showMenu(`new:${f.path}`, [el('div', 'gm-label', tr('ui.menu.newLabel')), ...agentItems((c) => launch(f.path, undefined, c))], anchor);
}
function closeGroupMenu() {
  groupMenuFor = null;
  $('group-menu').hidden = true;
  document.querySelectorAll('#side-list .menu-on, #menubar .on').forEach((x) => x.classList.remove('menu-on', 'on'));
  document.querySelectorAll('#menubar .mb-item').forEach((b) => b.setAttribute('aria-expanded', 'false'));
  clearPreview();
}
// 놓지 않고 닫으면(Esc·resize·바깥) 색 미리보기만 걷는다
function clearPreview() { if (previewHue) { previewHue = null; renderSidebar(); renderGroups(); drawMinimap(); } }
addEventListener('pointerdown', (e) => { if (groupMenuFor != null && !e.target.closest('#group-menu, .group-add, .wt-more, .node .agent, .critter-btn, .mb-item')) closeGroupMenu(); }, true);
// ⋯ 메뉴의 ▸ 하위 목록: 다른 항목에 올리면 닫는다
$('group-menu').addEventListener('pointerover', (e) => {
  const it = e.target.closest('.gm-item');
  if (it && !it.classList.contains('gm-has-sub') && !it.closest('.gm-sub')) $('group-menu').querySelectorAll('.side-sub').forEach((s) => { s.hidden = true; });
});
// 캡처 단계에서 먼저 받아 멈춘다: 메뉴만 닫고 xterm(\x1b → pty)·파일 화면 닫기·선택 해제로 안 넘긴다.
// 메뉴 막대 메뉴면 그 막대 버튼으로 포커스를 돌린다.
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || groupMenuFor == null) return;
  e.stopPropagation();
  const bar = String(groupMenuFor).startsWith('mb:') && document.querySelector(`#menubar [data-menu="${groupMenuFor.slice(3)}"]`);
  closeGroupMenu();
  if (bar) bar.focus();
}, true);
// 메뉴 위치는 열 때 버튼 기준으로 고정한다(position: fixed). 창 크기가 바뀌면 버튼과 어긋나므로 닫는다.
addEventListener('resize', closeGroupMenu);

// --- 메뉴 막대: [Bimo ▾] [세션] [보기]. 메뉴는 #group-menu(showMenu) 를 같이 쓴다 ---
// 한 줄 = 왼쪽 체크(켜짐) · 이름 · 오른쪽 단축키
const MOD_LABEL = isMac ? '⌘' : 'Ctrl+';
const mbItem = (label, fn, { key = '', on } = {}) => {
  const b = el('button', 'gm-item mb-entry');
  b.setAttribute('role', 'menuitem');
  b.append(el('span', 'mb-check', on ? '✓' : ''), el('span', 'mb-label', label), el('span', 'mb-key', key));
  b.addEventListener('click', () => { closeGroupMenu(); fn(); });
  return b;
};
const mbSep = () => el('div', 'gm-sep');
const MENUS = {
  app: () => [
    mbItem(tr('ui.mb.settings'), () => openSettings()),
    mbItem(tr('ui.keys.title'), () => openSettings('keys')),
    mbSep(),
    mbItem(tr('ui.mb.news'), () => api.appVersion().then(openNews).catch(() => {})),
    mbItem(tr('ui.settings.checkUpdate'), () => withSpin($('app-version'), updateMessage, tr('ui.update.fail'))),
    mbItem(tr('ui.mb.agents'), () => $('agents-refresh').click()),
    mbSep(),
    mbItem(tr('ui.quit.ok'), () => window.close()), // main 의 close → 종료 확인 창
  ],
  session: () => [
    mbItem(tr('ui.mb.new'), openNew, { key: `${MOD_LABEL}N` }),
    mbItem(tr('ui.mb.import'), openImport),
    mbItem(tr('ui.sched.menu'), () => openSched()),
    mbSep(),
    mbItem(tr('ui.mb.cast'), openCast, { key: `${MOD_LABEL}K` }),
  ],
  view: () => [
    mbItem(tr('ui.mb.sidebar'), () => setSidebar($('sidebar').hidden), { key: `${MOD_LABEL}B`, on: !$('sidebar').hidden }),
    mbItem(tr('ui.h.filesToggle'), () => setFilesPanel($('files-panel').hidden), { on: !$('files-panel').hidden }),
    mbItem(tr('ui.mb.keysHint'), () => setKeysOpen($('keys-list').hidden), { on: !$('keys-list').hidden }),
    mbSep(),
    mbItem(tr('ui.k.select'), () => setTool('select'), { key: 'V', on: tool === 'select' }),
    mbItem(tr('ui.mb.hand'), () => setTool('hand'), { key: 'H', on: tool === 'hand' }),
    mbSep(),
    mbItem(tr('ui.h.tidyTitle'), tidy),
    mbItem(tr('ui.h.quickOpen'), () => openQuick(), { key: `${MOD_LABEL}P` }),
  ],
};
const mbBtns = [...document.querySelectorAll('#menubar .mb-item')];
const mbIsOpen = () => String(groupMenuFor).startsWith('mb:');
const mbNext = (b, d) => mbBtns[(mbBtns.indexOf(b) + d + mbBtns.length) % mbBtns.length];
// focus: 키보드로 열면 첫 항목에 포커스
function mbOpen(b, focus) {
  showMenu(`mb:${b.dataset.menu}`, MENUS[b.dataset.menu](), b);
  b.classList.add('on');
  b.setAttribute('aria-expanded', 'true');
  if (focus) $('group-menu').querySelector('.mb-entry')?.focus();
}
for (const b of mbBtns) {
  const key = `mb:${b.dataset.menu}`;
  // detail 0 = 키보드(Enter/Space) 로 누름
  b.addEventListener('click', (e) => (groupMenuFor === key ? closeGroupMenu() : mbOpen(b, e.detail === 0)));
  // 하나가 열려 있으면 옆 메뉴에 올리기만 해도 바꿔 연다(보통 메뉴 막대처럼)
  b.addEventListener('pointerenter', () => { if (mbIsOpen() && groupMenuFor !== key) mbOpen(b); });
  b.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (e.key === 'ArrowDown') mbOpen(b, true);
    else if (d) { const n = mbNext(b, d); n.focus(); if (mbIsOpen()) mbOpen(n); }
    else return;
    e.preventDefault();
  });
}
// 메뉴 막대 메뉴 안: ↑↓ 항목 이동, ←→ 옆 메뉴(Esc 는 위 캡처 리스너)
$('group-menu').addEventListener('keydown', (e) => {
  if (!mbIsOpen()) return;
  const items = [...$('group-menu').querySelectorAll('.mb-entry')];
  const i = items.indexOf(document.activeElement);
  const d = { ArrowUp: -1, ArrowDown: 1 }[e.key], side = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (d) items[i < 0 ? (d > 0 ? 0 : items.length - 1) : (i + d + items.length) % items.length]?.focus();
  else if (side) mbOpen(mbNext(document.querySelector(`#menubar [data-menu="${groupMenuFor.slice(3)}"]`), side), true);
  else return;
  e.preventDefault();
});

// --- 세션 가져오기: 다른 터미널에서 했던 Claude·Codex·Cursor 대화를 보드에서 이어 열기 ---
const IMPORT_AGENTS = ['claude', 'codex', 'cursor-agent'];
let importAgent = pref.get('importAgent', 'claude');
let importable = [];
const ago = (ms) => {
  const min = Math.round((Date.now() - ms) / 60000);
  return min < 1 ? tr('main.ago.now') : min < 60 ? tr('main.ago.min', { n: min }) : min < 1440 ? tr('main.ago.hour', { n: Math.round(min / 60) }) : tr('main.ago.day', { n: Math.round(min / 1440) });
};
const openOnBoard = (s) => [...nodes.values()].find((n) => n.data.command === s.agent && n.data.sessionId === s.id);

async function openImport() {
  $('import-pop').hidden = false; // #import 의 aria-expanded 는 [세션] 메뉴 상태만 따른다(closeGroupMenu·mbOpen)
  $('import-search').value = '';
  $('import-list').replaceChildren(el('li', 'none', tr('ui.loading')));
  $('import-search').focus();
  // 실패하면 "불러오는 중" 에 멈추지 않게 오류 글을 보인다(검색칸 입력은 빈 목록으로 그린다)
  try {
    const all = await api.listSessions();
    if (!Array.isArray(all)) throw new Error(all?.error ?? '');
    importable = all;
  } catch (err) {
    importable = [];
    return $('import-list').replaceChildren(el('li', 'none', tr('ui.import.fail', { error: err?.message ?? String(err) })));
  }
  renderImport();
}
function closeImport() {
  $('import-pop').hidden = true;
}

function renderImport() {
  if ($('import-pop').hidden) return;
  $('import-pop').querySelector('.import-tabs').replaceChildren(...IMPORT_AGENTS.map((a) => {
    const b = el('button', null, `${LABELS[a]} ${importable.filter((s) => s.agent === a).length}`);
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', a === importAgent);
    b.addEventListener('click', () => { importAgent = a; pref.set('importAgent', a); renderImport(); $('import-search').focus(); });
    return b;
  }));
  const q = $('import-search').value.trim().toLowerCase();
  const list = importable.filter((s) => s.agent === importAgent && (!q || [s.title, s.cwd, nameOfSession(s.agent, s.id) ?? ''].some((t) => t.toLowerCase().includes(q))));
  if (!list.length) {
    const why = q ? tr('ui.import.noMatch')
      : !installed.includes(importAgent) ? tr('ui.import.notInstalled', { agent: LABELS[importAgent] })
      : tr('ui.import.noHistory', { agent: LABELS[importAgent] });
    return $('import-list').replaceChildren(el('li', 'none', why));
  }
  $('import-list').replaceChildren(...list.map((s) => {
    const open = openOnBoard(s);
    const li = el('li');
    // 2분 안에 기록된 대화는 다른 터미널에서 아직 쓰는 중일 수 있다(같이 열면 기록이 엉킬 수 있다)
    const busy = !open && Date.now() - s.at < 120000;
    const named = nameOfSession(s.agent, s.id);
    li.append(el('span', 'name', named ?? s.title), el('span', `tag${open ? ' open' : ''}`, open ? tr('ui.onBoard') : busy ? tr('ui.import.busy') : ago(s.at)),
      ...(named ? [el('span', 'path', s.title)] : []),
      el('span', 'path', s.cwd || tr('ui.import.noCwd')));
    li.addEventListener('click', () => openImported(s));
    // 보드로 끌어다 놓으면 놓은 자리에 연다. 끄는 동안 목록은 비켜 준다(지우면 끌기가 끊긴다).
    li.draggable = true;
    li.addEventListener('dragstart', (e) => {
      importDrag = s;
      e.dataTransfer.setData('text/plain', s.title);
      e.dataTransfer.effectAllowed = 'copy';
      requestAnimationFrame(() => $('import-pop').classList.add('dragging'));
    });
    li.addEventListener('dragend', () => {
      importDrag = null;
      $('import-pop').classList.remove('dragging', 'cancel');
    });
    return li;
  }));
}

let importDrag = null;
function openImported(s, at) {
  closeImport();
  const open = openOnBoard(s);
  if (open) return focusNode(open);
  if (!installed.includes(s.agent)) return toast(tr('ui.import.cantOpen', { agent: LABELS[s.agent] }), true);
  const [w, h] = NEW_SIZE;
  const id = crypto.randomUUID();
  const named = nameOfSession(s.agent, s.id);
  addNode({ id, command: s.agent, cwd: s.cwd || cwd, ...(at ?? freeSpot(w, h)), w, h, sessionId: s.id, ...(named && { name: uniqueName(named) }) })
    .then(() => nodes.has(id) && (at ? setFocused(nodes.get(id)) : focusNode(nodes.get(id))));
}
// 끄는 동안 목록 창은 마우스를 통과시키므로, 목록 창 위인지는 좌표로 본다. 거기 놓으면 취소.
const overImportPop = (e) => {
  const r = $('import-pop').getBoundingClientRect();
  return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
};
viewport.addEventListener('dragover', (e) => {
  if (!importDrag) return;
  e.preventDefault();
  const cancel = overImportPop(e);
  e.dataTransfer.dropEffect = cancel ? 'none' : 'copy';
  $('import-pop').classList.toggle('cancel', cancel);
});
viewport.addEventListener('drop', (e) => {
  if (!importDrag) return;
  e.preventDefault();
  if (overImportPop(e)) return; // dragend 가 목록 창을 되살린다
  const r = viewport.getBoundingClientRect();
  // 놓은 점이 창의 머리(왼쪽 위 근처)가 되게
  const x = (e.clientX - r.left - view.x) / view.scale - 40, y = (e.clientY - r.top - view.y) / view.scale - 18;
  const s = importDrag;
  importDrag = null;
  $('import-pop').classList.remove('dragging');
  openImported(s, { x, y });
});
$('import-search').addEventListener('input', renderImport);
$('import-pop').addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeImport(); $('import').focus(); } });
addEventListener('pointerdown', (e) => { if (!$('import-pop').hidden && !e.target.closest('.importer')) closeImport(); });

