// --- 사이드바 ⋯ 메뉴(= 오른쪽 클릭). 줄의 동작은 모두 여기 모으고, 줄에는 [+] 만 남긴다. #group-menu 를 같이 쓴다. ---
const atMouse = (e) => ({ getBoundingClientRect: () => ({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }) });
function sideItem(label, fn, cls = '') {
  const b = el('button', `gm-item ${cls}`, label);
  b.addEventListener('click', () => { closeGroupMenu(); fn(); });
  return b;
}
// ▸ 항목: 올리거나 누르면 옆에 하위 목록(세션 가져오기 하위 목록과 같은 방식). onShow 는 처음 열 때 채우기용.
function sideSub(label, box, onShow) {
  const b = el('button', 'gm-item gm-has-sub', label);
  box.classList.add('gm-sub', 'side-sub');
  box.hidden = true;
  const show = () => {
    const first = box.hidden;
    $('group-menu').querySelectorAll('.side-sub').forEach((s) => { s.hidden = s !== box; });
    if (first) onShow?.();
    const r = b.getBoundingClientRect(), w = box.offsetWidth;
    const top = Math.max(8, Math.min(r.top - 6, innerHeight - box.offsetHeight - 8));
    Object.assign(box.style, { top: `${top}px`, left: innerWidth - r.right > w + 10 ? `${r.right + 4}px` : `${Math.max(8, r.left - w - 4)}px` });
  };
  b.addEventListener('pointerenter', show);
  b.addEventListener('click', show);
  return [b, box];
}
// 색 고르기 하나(⋯ 색 하위 목록·그룹 색 점·보드 이름표 공통). cur = 지금 보이는 색(기본색 포함) — 같은 견본에 선택 표시.
// 견본·기본색을 누르면 색 창을 닫고, 막대는 놓아도 창을 그대로 둔다(이어서 고르게).
const closeColorPops = () => { closeGroupMenu(); closeColorPicker(); closeAliasPop(); };
// 견본은 한 줄 5칸: 기본은 서로 잘 구분되는 5색(파랑·보라·분홍·민트·주황). 막대를 끄면 그 색상(h) 이웃(h-40 … h+40, 20도 간격)으로 바뀐다
// — 저장 형식이 hue 하나라 채도·밝기 대신 이웃 색상.
const SWATCH_HUES = [210, 265, 325, 160, 40];
const NEAR_OFFSETS = [-40, -20, 0, 20, 40];
function swatchBox(cur, pick, reset, preview) {
  const box = el('div', 'gm-swatches');
  const set = (b, hue, label, on) => {
    b.dataset.hue = hue;
    b.style.setProperty('--hue', hue);
    b.title = label;
    b.setAttribute('aria-label', label);
    if (on) b.setAttribute('aria-pressed', 'true'); else b.removeAttribute('aria-pressed');
  };
  const swatches = PALETTE.filter(([h]) => SWATCH_HUES.includes(h)).sort((a, b) => SWATCH_HUES.indexOf(a[0]) - SWATCH_HUES.indexOf(b[0])).map(([hue, label]) => {
    const b = el('button', 'swatch');
    set(b, hue, label, cur === hue);
    // 견본 누르기 = 그 색 바로 저장(기본 견본·이웃 견본 같다)
    b.addEventListener('click', () => { const h = Number(b.dataset.hue); range.value = h; closeColorPops(); pick(h); });
    return b;
  });
  box.append(...swatches);
  // 견본 아래 색상 막대(hue 0~359): 끄는 동안 preview 로 실시간 미리보기, 놓을 때(change, ←→ 키 포함) pick 으로 저장
  const range = el('input', 'hue-range');
  Object.assign(range, { type: 'range', min: 0, max: 359, step: 1, value: cur ?? 0, title: tr('ui.color.hue') });
  range.setAttribute('aria-label', tr('ui.color.hue'));
  const follow = (h) => {
    const near = NEAR_OFFSETS.map((d) => (((h + d) % 360) + 360) % 360);
    const best = near.reduce((bi, x, i) => (Math.abs(NEAR_OFFSETS[i]) < Math.abs(NEAR_OFFSETS[bi]) ? i : bi), 0);
    swatches.forEach((b, i) => set(b, near[i], `${near[i]}°`, i === best));
  };
  range.addEventListener('input', () => { const h = Number(range.value); follow(h); preview(h); });
  range.addEventListener('change', () => { previewHue = null; pick(Number(range.value)); });
  box.append(range);
  if (reset) {
    const r = el('button', 'swatch-reset', tr('ui.color.reset'));
    r.addEventListener('click', () => { closeColorPops(); reset(); });
    box.append(r);
  }
  return box;
}
// o = { f, kind: root|wt|other, key, label, repo, row, rename } — row 메뉴. 같은 줄 ⋯ 를 다시 누르면 닫는다.
function openSideMenu(o, anchor) {
  const { f } = o, mkey = `row:${f.path}`, parts = [], subs = [];
  const sub = (label, box, onShow) => { const [b, s] = sideSub(label, box, onShow); subs.push(s); return b; };
  const sep = () => parts.push(el('div', 'gm-sep'));
  // 메뉴는 세 묶음: 실행(새 세션·했던 세션·예약) / 정리(이름·색·그룹·고정·숨김) / 폴더(파일·워크트리·경로·탐색기·빼기)
  // 목록에 없는 폴더는 '사이드바에 추가' 가 맨 위
  if (o.kind === 'other' && f.path) { parts.push(sideItem(tr('ui.pm.add'), () => addDir(f.path))); sep(); }
  // 고를 AI 가 하나(PowerShell 만)면 하위 목록 없이 바로 연다 — 고른 줄 Enter 와 같다(흐린 'Enter' 표기)
  const newItem = availAgents().length === 1 ? sideItem(tr('ui.menu.newLabel'), () => launch(f.path, undefined, cmd)) : (() => {
    const box = el('div', 'gm-agents');
    box.append(...agentItems((c) => launch(f.path, undefined, c)));
    return sub(tr('ui.menu.newLabel'), box);
  })();
  newItem.append(el('span', 'gm-hint', 'Enter'));
  parts.push(newItem);
  if (f.path) {
    const ul = el('ul', 'gm-list'), pk = projectKeyOfPath(f.path);
    let shown = null; // 그린 목록(id 들). 새로 읽은 게 같으면 다시 그리지 않는다
    const fill = (mine) => {
      const ids = mine.map((s) => `${s.agent}:${s.id}:${s.at}`).join();
      if (groupMenuFor !== mkey || ids === shown) return;
      shown = ids;
      ul.replaceChildren(...(mine.length ? mine.map((s) => sessRow(s)) : [el('li', 'gm-none', tr('ui.menu.noHistory', { name: o.label }))]));
    };
    ul.append(el('li', 'gm-none', tr('ui.loading')));
    // 캐시가 있으면 바로 보이고, 뒤에서 새로 읽어 바뀌었으면 갈아 끼운다
    parts.push(sub(tr('ui.pm.history'), ul, () => { if (sessCache) fill(sessionsOf(sessCache, pk)); projectSessions(pk).then(fill); }));
  }
  parts.push(sideItem(tr('ui.sched.groupItem'), () => openSched({ cwd: f.path, fromMenu: true })));
  if (o.kind === 'root') {
    const k = o.key, group = aliases[k];
    sep();
    parts.push(sideItem(tr('ui.pm.rename'), o.rename, 'gm-key-f2'));
    const colorBox = swatchBox(groupHue(k, basename(f.path)), (h) => setProjColor(k, h), groupColors[k] != null && (() => setProjColor(k, null)),
      (h) => { previewHue = { key: k, h }; renderSidebar(); renderGroups(); drawMinimap(); }); // 미리보기는 저장하지 않는다(놓을 때 setProjColor)
    colorBox.prepend(el('div', 'gm-swatch-hint', tr('ui.color.boardHint'))); // 사이드바엔 색 막대가 없어 어디에 쓰이는지 알린다
    parts.push(sub(tr('ui.pm.color'), colorBox));
    parts.push(sideItem(tr('ui.pm.group'), () => openAliasPop(f.path, o.row.isConnected ? o.row : $('side-list'))));
    if (group) parts.push(sideItem(tr('ui.alias.out', { name: group }), () => setAlias(f.path, '')));
    else parts.push(sideItem(tr(projPinned.includes(k) ? 'ui.pm.unpin' : 'ui.pm.pin'), () => toggleIn(projPinned, k, 'projPinned'))); // 그룹 안 프로젝트는 그룹째 고정한다
    parts.push(sideItem(tr(projHidden.includes(k) ? 'ui.pm.unhide' : 'ui.pm.hide'), () => toggleIn(projHidden, k, 'projHidden')));
  }
  if (f.path) {
    sep();
    parts.push(sideItem(tr('ui.node.files'), () => openFiles(f.path)));
    if (o.repo) parts.push(sideItem(tr('ui.side.addWt'), () => openWorktreeForm(o.repo)));
    parts.push(sideItem(tr('ui.fm.copyPath'), () => { api.copy(f.path); toast(tr('ui.fm.copiedPath')); }));
    parts.push(sideItem(tr(isMac ? 'ui.fm.revealMac' : 'ui.fm.reveal'), () => api.fileOp('reveal', dirOf(f.path), f.path, null)
      .then((r) => r?.error && toast(r.error, true), (err) => toast(err.message, true))));
    if (f.custom) parts.push(sideItem(tr('ui.pm.remove'), () => removeCustomDir(f.path), 'gm-danger'));
  }
  showMenu(mkey, [...parts, ...subs], anchor);
  o.row.classList.add('menu-on'); // 메뉴가 열린 동안 그 줄의 ⋯ 를 보이게(closeGroupMenu 가 걷는다)
}
// 그룹 머리 메뉴: 이름 바꾸기·색·그룹 풀기·고정·숨기기
function openGroupHeadMenu(name, rename, anchor) {
  const key = `alias:${name}`, subs = [];
  const [cb, cs] = sideSub(tr('ui.pm.color'), swatchBox(aliasHue(name), (h) => { aliasColors[name] = h; pref.set('aliasColors', JSON.stringify(aliasColors)); renderSidebar(); }, null,
    (h) => { previewHue = { key: `alias:${name}`, h }; renderSidebar(); }));
  subs.push(cs);
  showMenu(`grp:${name}`, [
    sideItem(tr('ui.pm.rename'), rename), cb, sideItem(tr('ui.pm.ungroup'), () => ungroup(name)), el('div', 'gm-sep'),
    sideItem(tr(projPinned.includes(key) ? 'ui.pm.unpin' : 'ui.pm.pin'), () => toggleIn(projPinned, key, 'projPinned')),
    sideItem(tr(projHidden.includes(key) ? 'ui.pm.unhide' : 'ui.pm.hide'), () => toggleIn(projHidden, key, 'projHidden')),
    ...subs,
  ], anchor);
}
// 줄 안에서 이름 고치기. Enter·바깥 누르기 = 저장, Esc = 취소. 빈 값이면 commit 쪽이 원래 이름으로 돌린다.
function inlineEdit(span, value, commit) {
  if (sideEditing || !span?.isConnected) return;
  const input = el('input', 'side-rename');
  Object.assign(input, { value, maxLength: NAME_MAX, spellcheck: false });
  sideEditing = true;
  span.replaceWith(input);
  input.focus();
  input.select();
  let done = false;
  const end = (ok) => {
    if (done) return;
    done = true;
    sideEditing = false;
    if (ok) commit(input.value);
    renderSidebar();
  };
  input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') end(true); else if (e.key === 'Escape') end(false); });
  input.addEventListener('blur', () => end(true));
  for (const t of ['click', 'dblclick', 'pointerdown', 'contextmenu']) input.addEventListener(t, (e) => e.stopPropagation());
}
const moreButton = (title, open) => {
  const b = el('button', 'icon-btn wt-more');
  b.innerHTML = MORE_ICON;
  b.title = title;
  b.setAttribute('aria-label', title);
  b.setAttribute('aria-haspopup', 'menu');
  b.addEventListener('click', (e) => { e.stopPropagation(); open(b); });
  return b;
};

// 그룹(별칭 묶음)·등록 안 된 폴더 머리. menu 면 ⋯·오른쪽 클릭 메뉴를 붙인다(머리 클릭은 접기라 더블클릭은 쓰지 않는다).
function projectGroup(key, name, rows, sessions, menu) {
  const proj = el('section', 'proj');
  const open = !!sideQuery || !collapsed.has(key); // 찾는 중엔 접힌 것도 펼쳐 보인다(collapsed 는 그대로)
  const head = el('div', 'proj-head');
  const toggle = el('button', 'proj-name');
  toggle.setAttribute('aria-expanded', open);
  toggle.innerHTML = CHEV_ICON;
  const label = el('span', 'proj-label', name);
  toggle.append(label);
  if (!open && sessions.length) {
    const sum = el('span', 'sessions');
    sum.append(...sessions.map(sessionIcon));
    toggle.append(sum);
  }
  toggle.addEventListener('click', () => toggleProject(key));
  head.append(toggle);
  if (menu) {
    const live = () => (label.isConnected ? label : [...$('side-list').querySelectorAll('.alias-group')].find((g) => g.dataset.alias === name)?.querySelector('.proj-label'));
    const rename = () => inlineEdit(live(), name, (v) => renameGroup(name, v));
    const open = (a) => { openGroupHeadMenu(name, rename, a); head.classList.add('menu-on'); };
    const more = moreButton(tr('ui.side.more'), (b) => (groupMenuFor === `grp:${name}` ? closeGroupMenu() : open(b)));
    head.append(more);
    head.addEventListener('contextmenu', (e) => { e.preventDefault(); open(atMouse(e)); });
  }
  proj.append(head);
  if (open) proj.append(...rows);
  return proj;
}

// 사이드바 줄. kind: root = 저장소(워크트리가 있으면 이 줄이 접기 머리), wt = 워크트리, other = 등록 안 된 폴더
// o = { kind, sessions, branch, repo(워크트리 추가할 저장소), hue(프로젝트 색 막대), fold: { key, open }, fit(누르면 보드를 맞출 세션들) }
// 모든 줄은 한 줄(32px): 이름 + 오른쪽 세션 칸. 경로·브랜치·변경은 툴팁.
function folderRow(f, label, o) {
  const { kind, sessions = [], branch, repo, hue, fold, fit = sessions } = o;
  const row = el('div', `wt wt-${kind}`);
  row.tabIndex = 0;
  if (f.path) row.title = f.path; // 경로는 줄 툴팁, 브랜치·변경 정확한 값은 각 칩 툴팁
  const states = sessions.map(effectiveState);
  const s = ['waiting', 'working', 'idle'].find((x) => states.includes(x));
  if (s) row.classList.add(`st-${s}`);
  if (sessions.length) row.classList.add('lit'); // 세션이 열린 줄 = 이름 '켜짐'(상태 훅이 없는 셸 세션도)
  if (samePath(f.path, cwd)) row.classList.add('selected');
  const main = el('div', 'wt-main');
  const line = el('div', 'wt-line');
  if (fold) {
    const c = el('button', 'icon-btn wt-fold');
    c.innerHTML = CHEV_ICON;
    c.title = tr('ui.side.fold');
    c.setAttribute('aria-label', c.title);
    c.setAttribute('aria-expanded', fold.open);
    c.addEventListener('click', (e) => { e.stopPropagation(); toggleProject(fold.key); });
    line.append(c);
  }
  if (kind === 'wt') line.insertAdjacentHTML('beforeend', BRANCH_ICON.replace('<svg ', '<svg class="wt-icon" '));
  line.append(el('i', 'state'));
  const name = el('span', 'wt-branch', label);
  line.append(name);
  // 줄에는 이름만(사용자 요청 3차 추가). 경로·브랜치·변경 수·↑↓ 는 이름 툴팁에. 워크트리 줄은 브랜치가 곧 이름.
  name.title = [f.path || tr('ui.home'), branch, f.changes && tr('ui.side.changes', { n: f.changes }), f.ahead && `↑${f.ahead}`, f.behind && `↓${f.behind}`].filter(Boolean).join('\n');
  main.append(line);
  // 호버 때만 [⋯] 하나(= 오른쪽 클릭). 새 세션은 ⋯ 메뉴 맨 위 또는 고른 줄에서 Enter(사용자 요청: 줄에 시작 버튼 없음)
  const actions = el('div', 'wt-actions');
  // 메뉴를 연 사이 세션 상태로 다시 그려졌으면 지금 보이는 같은 줄에서 고친다
  const liveName = () => (name.isConnected ? name : [...$('side-list').querySelectorAll('.wt-root')].find((r) => r.title === f.path)?.querySelector('.wt-branch'));
  const menu = { f, kind, key: aliasKey(f.path), label, repo, row, rename: () => inlineEdit(liveName(), label, (v) => setProjName(f.path, v)) };
  const more = moreButton(tr('ui.side.more'), (b) => (groupMenuFor === `row:${f.path}` ? closeGroupMenu() : openSideMenu(menu, b)));
  actions.append(more);
  const bar = el('i', 'pbar');
  if (hue != null) bar.style.setProperty('--hue', hue);
  row.append(bar, main, actions);
  // 워크트리 트리 선(├ / └): 펼친 저장소 줄은 chevron 아래부터 세로선, 워크트리 줄은 세로선 + 꺾이는 가로선(style.css .tree)
  if (kind === 'wt' || fold?.open) row.append(el('i', `tree${kind === 'wt' ? '' : ' tree-root'}`));
  const start = () => (groupMenuFor === `new:${f.path}` ? closeGroupMenu() : openSideNew(f, row.isConnected ? row : $('side-list')));
  if (sessions.length) {
    // 오른쪽 고정 칸(72px): 타일 3개까지, 넘으면 3개 + '+N'(나머지 이름은 툴팁)
    const box = el('div', 'sessions');
    box.append(...sessions.slice(0, 3).map(sessionIcon));
    if (sessions.length > 3) {
      const more = el('span', 'sess-more', `+${sessions.length - 3}`);
      more.title = sessions.slice(3).map((n) => n.data.name).join('\n');
      box.append(more);
    }
    row.append(box);
  }
  // 줄 클릭 = 고르기 + 세션이 열린 프로젝트면 보드를 그 세션들에 맞춰 옮긴다
  const pick = () => { choose(f); if (fit.length) fitAll(fit); };
  // 더블클릭의 두 번째 click 은 고르기를 다시 하지 않는다 — 다시 그리면 dblclick 이 떨어져 나간 줄에 온다
  row.addEventListener('click', (e) => { if (e.detail < 2) pick(); });
  row.addEventListener('keydown', (e) => {
    if (e.target !== row) return;
    if (e.key === 'Enter') row.classList.contains('selected') ? start() : pick(); // 고른 줄에서 Enter = 시작
    else if (e.key === 'F2' && kind === 'root') menu.rename();
    else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); openSideMenu(menu, row); }
  });
  row.addEventListener('contextmenu', (e) => { e.preventDefault(); openSideMenu(menu, atMouse(e)); });
  if (kind === 'root') row.addEventListener('dblclick', (e) => { if (!e.target.closest('button')) menu.rename(); });
  return row;
}

// 사이드바 순서: pref projOrder = 키 배열(저장소 aliasKey(경로), 별칭 묶음 `alias:{이름}`). 목록에 없는 항목은 폴더 목록 순서대로 뒤에 붙는다.
function renderSidebar() {
  if ($('sidebar').hidden) return;
  if (sideDrag || sideEditing) return; // 끄는 중·이름 고치는 중엔 다시 그리지 않는다(끝나면 늘 한 번 그린다)
  sideQuery = $('side-search').value.trim().toLowerCase();
  const hit = (...s) => s.some((x) => x && x.toLowerCase().includes(sideQuery));
  const order = readJson('projOrder', []);
  const rankOf = (k, i) => { const j = order.indexOf(k); return j < 0 ? order.length + i : j; };
  const all = [...nodes.values()];
  const claimed = new Set();
  const sessionsAt = (p) => all.filter((n) => n.data.cwd && samePath(n.data.cwd, p) && claimed.add(n));
  const tops = []; // { key, rank, section } 또는 그룹(별칭 묶음) { key, rank, name, members, sessions }
  const byAlias = new Map(); // 그룹 이름 -> 그룹
  // 숨긴 항목: 평소엔 빼고(세션은 이 저장소 몫으로 잡아 둬 '등록 안 된 폴더'로 새지 않게), 보기를 켜거나 찾는 중엔 흐리게
  let hiddenN = 0;
  const hiddenSkip = (k, sec) => {
    if (!projHidden.includes(k)) return false;
    hiddenN++;
    sec?.classList.add('is-hidden');
    return !showHidden && !sideQuery;
  };
  for (const [i, root] of folders.filter((f) => !f.worktreeOf).entries()) {
    const members = [root, ...folders.filter((f) => f.worktreeOf && samePath(f.worktreeOf, root.path))];
    const key = aliasKey(root.path);
    const hue = groupHue(key, basename(root.path)); // 보드 이름표와 같은 색
    const name = projName(root.path);
    const section = el('section', 'proj');
    let sessions;
    // 워크트리가 없는 저장소는 한 줄. 있으면 저장소 줄이 접기 머리가 되고 워크트리 줄을 아래에 들인다.
    if (members.length === 1) {
      sessions = sessionsAt(root.path);
      section.append(folderRow(root, name, { kind: 'root', sessions, branch: root.branch, repo: root.branch ? root.path : null, hue }));
    } else {
      const open = !!sideQuery || !collapsed.has(root.path); // 접힘 키 = root.path 원문(예전과 같다)
      const lists = members.map((f) => sessionsAt(f.path));
      sessions = lists.flat();
      // 접으면 저장소 줄에 워크트리 세션까지 모아 보인다
      // 저장소 줄을 누르면 워크트리 세션까지 프로젝트 전체에 보드를 맞춘다
      section.append(folderRow(root, name, { kind: 'root', sessions: open ? lists[0] : sessions, fit: sessions, branch: root.branch, repo: root.path, hue, fold: { key: root.path, open } }));
      if (open) members.slice(1).forEach((f, j) => section.append(folderRow(f, f.branch, { kind: 'wt', sessions: lists[j + 1], branch: f.branch, repo: root.path, hue })));
      section.lastElementChild.classList.toggle('wt-last', open); // 마지막 워크트리 줄은 └(세로선이 가운데서 끝남)
    }
    const alias = aliases[key];
    // 찾기: 표시 이름·저장소 이름·경로·브랜치(워크트리 포함)·그룹 이름. 세션은 위에서 이미 이 저장소 몫으로 잡아 둔다(기타로 새지 않게).
    if (sideQuery && !hit(alias, projNames[key], ...members.flatMap((f) => [basename(f.path), f.path, f.branch]))) continue;
    if (hiddenSkip(key, section)) continue;
    section.dataset.key = key;
    const item = { key, rank: rankOf(key, i), section, sessions };
    if (!alias) { tops.push(item); continue; }
    let g = byAlias.get(alias);
    if (!g) {
      byAlias.set(alias, g = { key: `alias:${alias}`, name: alias, members: [], sessions: [] });
      tops.push(g);
    }
    section.dataset.alias = alias;
    g.members.push(item);
    g.sessions.push(...sessions);
  }
  // 그룹 자리: 저장해 둔 그룹 키 자리, 없으면 안의 프로젝트 중 가장 앞 자리
  for (const g of byAlias.values()) g.rank = order.includes(g.key) ? order.indexOf(g.key) : Math.min(...g.members.map((m) => m.rank));
  const byRank = (a, b) => a.rank - b.rank;
  tops.sort(byRank);
  tops.forEach((t) => t.members?.sort(byRank));
  const items = tops.map((t) => {
    if (!t.members) return t.section;
    const g = t.name;
    const box = projectGroup(`\0alias:${g}`, g, t.members.map((m) => m.section), t.sessions, true);
    box.classList.add('alias-group');
    Object.assign(box.dataset, { key: t.key, alias: g });
    box.style.setProperty('--hue', aliasHue(g));
    box.querySelector('.proj-label').append(el('span', 'alias-count', ` ${t.members.length}`));
    const dot = el('button', 'alias-dot');
    dot.title = tr('ui.alias.recolor', { name: g });
    dot.setAttribute('aria-label', dot.title);
    dot.addEventListener('click', (e) => { e.stopPropagation(); openAliasColor(g, dot); });
    box.querySelector('.proj-head').prepend(dot);
    return box;
  });
  // [열린 것만]: 보드에 세션이 열린 항목(그룹은 하나라도)만. 찾기와 같이 걸린다(AND).
  const openOnly = pref.get('sideOpenOnly', '0') === '1';
  $('side-open-only').setAttribute('aria-pressed', openOnly);
  const kept = items.filter((sec, i) => (!openOnly || tops[i].sessions.length) && !hiddenSkip(tops[i].key, sec));
  // 칸은 고정 / 전체 프로젝트 둘. 순서는 projOrder 그대로(세션 유무로 자리가 바뀌지 않는다).
  const pinned = kept.filter((s) => projPinned.includes(s.dataset.key));
  const unpinned = kept.filter((s) => !pinned.includes(s));
  sideOrder = tops.flatMap((t) => [t.key, ...(t.members ?? []).map((m) => m.key)]);
  sideOrder.push(...order.filter((k) => !sideOrder.includes(k))); // 안 보이는(숨긴·걸러진) 항목 자리도 끌기 뒤에 잃지 않게
  const groups = pinned.length ? [el('div', 'side-sec', tr('ui.side.pinned')), ...pinned] : [];
  if (pinned.length && unpinned.length) groups.push(el('div', 'side-sec', tr('ui.side.projects')));
  groups.push(...unpinned);
  const rest = all.filter((n) => !claimed.has(n) && (!sideQuery || hit(basename(n.data.cwd), n.data.cwd)));
  if (rest.length) {
    const byPath = new Map();
    for (const n of rest) byPath.set(n.data.cwd, [...(byPath.get(n.data.cwd) ?? []), n]);
    const rows = [...byPath].map(([p, list]) => folderRow({ path: p }, basename(p), { kind: 'other', sessions: list }));
    const other = projectGroup('\0other', tr('ui.side.other'), rows, rest);
    other.classList.add('other-group');
    groups.push(other);
  }
  if (!groups.length) groups.push(el('p', 'side-empty', tr(sideQuery ? (openOnly ? 'ui.side.noMatchOpen' : 'ui.side.noMatch') : openOnly ? 'ui.side.noOpen' : 'ui.side.empty')));
  if (hiddenN && !sideQuery) {
    const b = el('button', 'side-hidden-toggle', showHidden ? tr('ui.side.hideHidden') : tr('ui.side.showHidden', { n: hiddenN }));
    b.setAttribute('aria-pressed', showHidden);
    b.addEventListener('click', () => { showHidden = !showHidden; renderSidebar(); });
    groups.push(b);
  }
  // 다시 그리면 포커스된 줄이 DOM 에서 빠져 포커스가 body 로 간다(고른 줄 Enter = 새 세션이 안 되던 원인) — 같은 줄·그룹 머리에 되돌린다
  const fa = document.activeElement?.closest?.('#side-list') ? document.activeElement : null;
  const keepRow = fa?.matches('.wt') && fa.title, keepGroup = fa?.matches('.proj-name') && fa.closest('[data-alias]')?.dataset.alias;
  $('side-list').replaceChildren(...groups);
  const back = keepRow ? [...$('side-list').querySelectorAll('.wt')].find((r) => r.title === keepRow)
    : keepGroup ? [...$('side-list').querySelectorAll('.alias-group')].find((g) => g.dataset.alias === keepGroup)?.querySelector(':scope > .proj-head .proj-name') : null;
  back?.focus({ preventScroll: true });
  // 끌기 손잡이: 끌 수 있는 섹션(저장소 줄·그룹 머리·묶음 머리)에만. 찾는 중엔 끌기가 꺼져 있어 안 붙인다.
  if (!sideQuery) $('side-list').querySelectorAll('[data-key]').forEach((s) => {
    const g = el('span', 'side-grip');
    g.innerHTML = GRIP_ICON;
    g.title = tr('ui.side.grip');
    g.setAttribute('aria-label', g.title);
    g.addEventListener('click', (e) => e.stopPropagation()); // 손잡이 클릭은 선택·접기를 일으키지 않는다
    (s.querySelector(':scope > .proj-head') ?? s.querySelector(':scope > .wt'))?.append(g);
  });
}
$('side-search').addEventListener('input', renderSidebar);
$('side-open-only').addEventListener('click', () => { pref.set('sideOpenOnly', pref.get('sideOpenOnly', '0') === '1' ? '0' : '1'); renderSidebar(); });
$('side-search').addEventListener('keydown', (e) => { if (e.key === 'Escape' && e.target.value) { e.target.value = ''; renderSidebar(); } });

// 사이드바 끌기: 저장소 줄/그룹 머리·별칭 묶음 머리를 꾹 누르면(300ms, 5px 안) 끈다. 짧게 누르면 그대로 클릭.
// 다른 항목 위/아래 = 순서 변경, 별칭 묶음 가운데 = 그 묶음으로 합치기, 묶음 안 저장소를 밖에 놓으면 묶음에서 빼기.
// HTML5 draggable 이 아니라 포인터로 한다 — 파일 끌어 놓기(fileDrag)·세션 가져오기(importDrag)와 섞이지 않게.
$('side-list').addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || sideQuery || e.target.closest('.icon-btn, .alias-dot')) return;
  const sec = e.target.closest('[data-key]');
  const grip = sec && (sec.querySelector(':scope > .proj-head') ?? sec.querySelector(':scope > .wt')); // 워크트리 줄은 끌지 않는다
  if (!grip?.contains(e.target)) return;
  // 손잡이(⋮⋮)는 기다리지 않고 3px 움직이면 바로 끈다 — 클릭만으로 끌기 상태가 켜졌다 꺼지지 않게
  const handle = !!e.target.closest('.side-grip');
  if (handle) e.preventDefault(); // 글자 선택·포커스 이동 없이
  let last = e;
  const stop = () => { clearTimeout(timer); removeEventListener('pointermove', move); removeEventListener('pointerup', stop); removeEventListener('pointercancel', stop); };
  // 세션 상태가 바뀌면 사이드바가 그새 다시 그려질 수 있다 — 같은 키의 새 섹션으로 이어 간다
  const go = (x, y) => {
    stop();
    const s = sec.isConnected ? sec : $('side-list').querySelector(`[data-key="${CSS.escape(sec.dataset.key)}"]`);
    if (s && !sideQuery) startSideDrag(e, s, x, y);
  };
  const move = (ev) => {
    last = ev;
    const d = Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY);
    if (handle ? d > 3 : d > 5) handle ? go(ev.clientX, ev.clientY) : stop();
  };
  const timer = handle ? 0 : setTimeout(() => go(last.clientX, last.clientY), 300);
  addEventListener('pointermove', move);
  addEventListener('pointerup', stop);
  addEventListener('pointercancel', stop);
});
// (x, y) 에 놓으면 어떻게 되나: { sec, where: before|after|into, alias } — alias 는 놓은 뒤의 별칭('' = 없음), 묶음을 끌 때는 undefined
function sideDropAt(x, y, src) {
  const t = document.elementFromPoint(x, y);
  if (!t?.closest('#side-list')) return null;
  const isGroup = src.classList.contains('alias-group');
  let sec = t.closest('[data-key]');
  if (sec && isGroup) sec = sec.closest('#side-list > [data-key]'); // 묶음은 최상위 자리끼리만
  let where;
  if (!sec) { // 항목 사이 틈: 커서보다 아래 있는 첫 최상위 항목 앞, 없으면 맨 끝 뒤
    const list = [...$('side-list').querySelectorAll(':scope > [data-key]')].filter((s) => s !== src);
    sec = list.find((s) => s.getBoundingClientRect().top > y);
    where = sec ? 'before' : 'after';
    sec ??= list.at(-1);
  }
  if (!sec || sec === src || src.contains(sec)) return null;
  const r = sec.getBoundingClientRect();
  const group = sec.classList.contains('alias-group');
  if (!where && !isGroup && group) {
    const edge = Math.min(r.height / 4, 8);
    where = y < r.top + edge ? 'before' : y > r.bottom - edge ? 'after' : 'into';
  }
  where ??= y < r.top + r.height / 2 ? 'before' : 'after';
  const alias = isGroup ? undefined : where === 'into' ? sec.dataset.alias : group ? '' : sec.dataset.alias ?? '';
  return { sec, where, alias };
}
function startSideDrag(e, sec, x, y) {
  getSelection()?.removeAllRanges();
  const ghost = el('div', 'side-ghost', sec.dataset.alias && sec.classList.contains('alias-group') ? sec.dataset.alias : sec.querySelector('.proj-label, .wt-branch')?.firstChild?.textContent ?? '');
  document.body.append(ghost);
  sec.classList.add('drag-src');
  document.body.classList.add('side-dragging');
  sideDrag = sec;
  let drop = null, cancel = false;
  const mark = (mx, my) => {
    $('side-list').querySelectorAll('.drop-before, .drop-after, .drop-into').forEach((s) => s.classList.remove('drop-before', 'drop-after', 'drop-into'));
    Object.assign(ghost.style, { left: `${mx + 14}px`, top: `${my + 10}px` });
    drop = cancel ? null : sideDropAt(mx, my, sec);
    drop?.sec.classList.add(`drop-${drop.where}`);
  };
  const esc = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); cancel = true; mark(x, y); } };
  const eatClick = (ev) => { ev.stopPropagation(); ev.preventDefault(); }; // 꾹 누른 뒤 놓을 때 오는 click(선택·접기)을 먹는다
  addEventListener('keydown', esc, true);
  addEventListener('click', eatClick, true);
  mark(x, y);
  drag(e, (dx, dy, ev) => { x = ev.clientX; y = ev.clientY; mark(x, y); }, (done) => {
    removeEventListener('keydown', esc, true);
    setTimeout(() => removeEventListener('click', eatClick, true), 0);
    ghost.remove();
    sec.classList.remove('drag-src');
    document.body.classList.remove('side-dragging');
    sideDrag = null;
    if (done && drop) dropSide(sec.dataset.key, drop.sec.dataset.key, drop.where, drop.alias);
    renderSidebar();
  }, true);
}
// 끌기 끝: 순서를 projOrder 에 저장하고, 놓은 자리에 따라 별칭을 붙이거나 뗀다
function dropSide(key, target, where, alias) {
  const list = sideOrder.filter((k) => k !== key);
  if (where !== 'into' && !list.includes(target)) return renderSidebar(); // 놓은 자리가 그새 없어졌다(목록 새로고침 등)
  if (where === 'into') list.push(key); // 묶음 맨 뒤(묶음 안 순서는 같은 배열의 저장소 키 순서)
  else list.splice(list.indexOf(target) + (where === 'after' ? 1 : 0), 0, key);
  pref.set('projOrder', JSON.stringify(list));
  if (alias !== undefined && alias !== (aliases[key] ?? '')) setAlias(key, alias);
  else renderSidebar();
}

// 워크트리 추가 폼은 사이드바 아래에 고정 — 목록이 자주 다시 그려져도 입력이 날아가지 않게 목록 밖에 둔다.
let wtRepo = null;
function openWorktreeForm(repo) {
  wtRepo = repo;
  $('wt-form').hidden = false;
  $('wt-repo').textContent = tr('ui.wt.title', { name: basename(repo) });
  $('wt-error').textContent = '';
  $('wt-branch').value = '';
  $('wt-branch').focus();
}
function closeWorktreeForm() {
  wtRepo = null;
  $('wt-form').hidden = true;
}
$('wt-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const branch = $('wt-branch').value.trim();
  if (!branch || !wtRepo) return;
  $('wt-submit').disabled = true;
  $('wt-error').textContent = '';
  const res = await api.addWorktree(wtRepo, branch);
  $('wt-submit').disabled = false;
  if (res.error) return ($('wt-error').textContent = res.error);
  closeWorktreeForm();
  await refreshFolders();
  launch(res.path);
});
$('wt-cancel').addEventListener('click', closeWorktreeForm);
$('wt-branch').addEventListener('keydown', (e) => { if (e.key === 'Escape') closeWorktreeForm(); });

