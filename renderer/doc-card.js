// --- 프로젝트 사이드바: 저장소 > 브랜치·워크트리 > 열린 세션 ---

const samePath = (a, b) => a.replace(/[\\/]+$/, '').toLowerCase() === b.replace(/[\\/]+$/, '').toLowerCase();

// --- 문서 카드: 보드 위 읽기 전용 창. PDF·이미지 / Markdown(해석) / 코드·글자(CodeMirror 읽기 전용) ---
// 터미널을 가정한 코드(n.term·n.fit·협업·보내기)가 많아 nodes 와 따로 둔다. 미니맵·전체 보기·빈 칸 찾기에만 같이 든다.
// 종류는 확장자로 정한다 — board.json cards 항목 형식은 그대로({ id, path, x, y, w, h }).
const isCardFile = (p) => /\.(pdf|png|jpe?g|gif|webp)$/i.test(p);
const cardKind = (p) => (isCardFile(p) ? 'doc' : isMd(p) ? 'md' : 'text');
const docSize = () => NEW_SIZE; // 새 세션 창과 같은 크기. 저장된 카드는 저장 크기 그대로
const openExt = (abs) => api.openExternal(abs).then((r) => r?.error && toast(r.error, true), (err) => toast(err.message, true));

// at = 보드 좌표(끌어 놓은 자리). 없으면 빈 칸.
async function openCard(abs, at) {
  if (docActive) showDoc(null); // 글자 탭이 보드를 덮고 있으면 카드가 안 보인다
  const old = [...cards.values()].find((c) => sameFile(c.data.path, abs));
  if (old) return focusCard(old);
  // 열기 전에 읽어 보고 못 여는 파일(형식·바이너리·1MB 넘음)은 카드를 만들지 않는다 — 탭과 같은 기준(main files:read)
  const r = cardKind(abs) === 'doc' ? await api.openDoc(abs).catch((err) => ({ error: err.message }))
    : await api.readFile(abs).catch((err) => ({ error: err.message }));
  if (r?.error || (!r?.url && typeof r?.text !== 'string')) return toast(r?.error || tr('ui.doc.openFail'), true);
  const [w, h] = docSize(abs);
  focusCard(addCard({ id: `doc-${crypto.randomUUID()}`, path: abs, ...(at ?? freeSpot(w, h)), w, h }, r));
}

function addCard(data, doc) {
  const name = basename(data.path);
  const c = { data, el: el('div', 'node doc-card'), body: el('div', 'body') };
  const head = el('div', 'head');
  const title = el('span', 'where', name);
  title.title = data.path;
  const tab = el('button', 'doc-ext', tr('ui.doc.openTab')); // 고치기는 탭에서
  tab.addEventListener('click', () => openViewer({ data: {} }, data.path, 0, true));
  const ext = el('button', 'doc-ext', tr('ui.doc.openExternal'));
  ext.addEventListener('click', () => openExt(data.path));
  const x = el('button', 'close', '×');
  x.setAttribute('aria-label', tr('ui.doc.close', { name }));
  x.addEventListener('click', () => { c.el.remove(); cards.delete(data.id); save(); });
  head.append(title, tab, ext, x);
  head.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    // 세션 창과 같은 마그넷. Alt 를 누르면 끈다.
    let rx = data.x, ry = data.y;
    drag(e, (dx, dy, ev) => {
      rx += dx / view.scale;
      ry += dy / view.scale;
      const s = ev.altKey ? { x: rx, y: ry } : snapTo(c, rx, ry);
      data.x = s.x;
      data.y = s.y;
      placeCard(c);
    });
  });
  c.el.append(head, c.body);
  for (const d of ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']) {
    const rz = el('div', `rz rz-${d}`);
    rz.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      drag(e, (dx, dy) => { resizeBy(data, d, dx / view.scale, dy / view.scale, 240, 160); placeCard(c); }, () => c.cm?.refresh());
    });
    c.el.append(rz);
  }
  c.el.addEventListener('pointerdown', () => { c.el.style.zIndex = ++topZ; refreshCard(c); }); // 누를 때 바뀐 파일이면 다시 읽는다
  boardEl.appendChild(c.el);
  cards.set(data.id, c);
  placeCard(c);
  fillCard(c, doc);
  save();
  return c;
}
// 앱을 다시 켜면 main 의 등록이 비어 있어 복원 때마다 다시 등록한다(doc 없음). 파일이 없어졌으면 카드 안에 안내만.
async function fillCard(c, doc) {
  if (cardKind(c.data.path) !== 'doc') return fillTextCard(c, doc ?? await api.readFile(c.data.path).catch((err) => ({ error: err.message })));
  const r = doc ?? await api.openDoc(c.data.path).catch((err) => ({ error: err.message }));
  if (r?.error || !r?.url) return c.body.replaceChildren(el('p', 'doc-msg', r?.error || tr('ui.doc.openFail')));
  const v = r.type === 'application/pdf' ? el('iframe') : el('img');
  v.src = v.tagName === 'IFRAME' ? `${r.url}#navpanes=0` : r.url; // 썸네일 칸은 기본으로 접는다
  if (v.tagName === 'IMG') v.alt = basename(c.data.path); else v.title = basename(c.data.path);
  c.body.replaceChildren(v);
}
// MD = 탭 미리보기와 같은 sanitize 경로, 코드·글자 = 탭 편집기와 같은 모드·테마의 읽기 전용 CodeMirror(내용은 innerHTML 을 거치지 않는다)
function fillTextCard(c, r) {
  if (r?.error || typeof r?.text !== 'string') { c.cm = null; c.body.className = 'body'; return c.body.replaceChildren(el('p', 'doc-msg', r?.error || tr('ui.doc.openFail'))); }
  c.mtime = r.mtime;
  if (cardKind(c.data.path) === 'md') {
    c.body.className = 'body card-md md-view';
    const top = c.body.scrollTop;
    c.body.innerHTML = mdHtml(r.text);
    c.body.scrollTop = top;
    return;
  }
  c.body.className = 'body card-code';
  if (c.cm) {
    const { left, top } = c.cm.getScrollInfo();
    c.cm.setValue(r.text);
    c.cm.scrollTo(left, top);
    return;
  }
  c.body.replaceChildren();
  // fixedGutter 끔: 고정 줄 번호 칸은 getBoundingClientRect(보드 배율이 곱해진 값)로 위치를 잡아 배율 ≠ 1 이면 글자를 덮는다
  c.cm = CodeMirror(c.body, { value: r.text, mode: modeOf(c.data.path), theme: 'bimo', lineNumbers: true, readOnly: true, tabSize: 4, fixedGutter: false });
  requestAnimationFrame(() => c.cm?.refresh()); // 붙은 뒤 크기를 다시 잰다
}
// 바뀐 파일이면 다시 읽는다(카드 누를 때·창으로 돌아올 때·탭에서 저장했을 때). 같은 mtime 이면 그대로.
async function refreshCard(c) {
  if (cardKind(c.data.path) === 'doc' || c.reading) return;
  c.reading = true;
  const r = await api.readFile(c.data.path).catch((err) => ({ error: err.message }));
  c.reading = false;
  if (!cards.has(c.data.id) || (r?.mtime && r.mtime === c.mtime)) return;
  fillTextCard(c, r);
}
addEventListener('focus', () => cards.forEach(refreshCard));
function placeCard(c) {
  const { x, y, w, h } = c.data;
  Object.assign(c.el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
}
function focusCard(c) {
  const { x, y, w, h } = c.data;
  view.x = viewport.clientWidth / 2 - (x + w / 2) * view.scale;
  view.y = viewport.clientHeight / 2 - (y + h / 2) * view.scale;
  applyView();
  save();
  c.el.style.zIndex = ++topZ;
  c.el.classList.remove('flash');
  void c.el.offsetWidth;
  c.el.classList.add('flash');
}
$('doc-ext').addEventListener('click', () => docActive && openExt(docActive));

function focusNode(n) {
  const { x, y, h } = n.data;
  const { w } = n.data;
  view.x = viewport.clientWidth / 2 - (x + w / 2) * view.scale;
  view.y = viewport.clientHeight / 2 - (y + h / 2) * view.scale;
  applyView();
  save();
  syncFilesTo(n); // 사용자가 직접 옮겨 가는 길(목록·미니맵·Ctrl+숫자·가져오기)은 트리도 따라간다
  setFocused(n);
  n.el.classList.remove('flash');
  void n.el.offsetWidth; // 같은 노드를 연달아 눌러도 애니메이션이 다시 돌게 리플로우
  n.el.classList.add('flash');
  n.term.focus();
}

// AI 기호(없으면 이름 첫 글자)
const glyphOf = (cmd) => ICONS[cmd] ?? `<text x="8" y="12" text-anchor="middle" font-size="11" font-weight="600" fill="#c9cdd6">${(LABELS[cmd] ?? '?')[0]}</text>`;
// 에이전트 구분용 기호. 공식 로고가 아니라 모양만 다르게 그린 것.
const ICONS = {
  claude: '<path d="M8 1.5v13M1.5 8h13M3.4 3.4l9.2 9.2M12.6 3.4l-9.2 9.2" stroke="#e39a6f" stroke-width="1.8" stroke-linecap="round"/>',
  codex: '<path d="M8 1.8l5.4 3.1v6.2L8 14.2l-5.4-3.1V4.9z" fill="none" stroke="#d8dee9" stroke-width="1.6" stroke-linejoin="round"/>',
  gemini: '<path d="M8 1c.6 3.9 3.1 6.4 7 7-3.9.6-6.4 3.1-7 7-.6-3.9-3.1-6.4-7-7 3.9-.6 6.4-3.1 7-7z" fill="#7fa6f0"/>',
  '': '<path d="M2.5 4l4 4-4 4M8 12.5h5.5" fill="none" stroke="#8fb8de" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
};
const isBusy = (n) => [...(n.agents?.values() ?? [])].some((a) => a.status === 'running');

const STATE_TEXT = { working: tr('ui.state.working'), waiting: tr('ui.state.waiting'), idle: tr('ui.state.idle') };

function sessionIcon(n) {
  const s = effectiveState(n);
  const b = el('button', `sess${s ? ` st-${s}` : ''}${n.exited ? ' exited' : ''}`);
  const label = LABELS[n.data.command] ?? n.data.command;
  const stateText = n.exited ? tr('ui.node.ended') : STATE_TEXT[s] ?? STATUS.running;
  b.title = tr('ui.side.sessTitle', { label, state: stateText });
  b.setAttribute('aria-label', b.title);
  b.innerHTML = `<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">${glyphOf(n.data.command)}</svg><i></i>`;
  b.title = `${n.data.name}, ${label}, ${stateText}
${tr('ui.peekHint')}`;
  b.addEventListener('pointerenter', () => peekAt(n));
  b.addEventListener('click', (e) => { e.stopPropagation(); enterSession(n); });
  return b;
}

let collapsed;
let sideQuery = '', sideDrag = null, sideOrder = []; // 사이드바 찾기어·끄는 섹션·지금 보이는 순서
const GRIP_ICON = '<svg width="10" height="16" viewBox="0 0 10 16" aria-hidden="true"><g fill="currentColor"><circle cx="3" cy="3" r="1.5"/><circle cx="7" cy="3" r="1.5"/><circle cx="3" cy="8" r="1.5"/><circle cx="7" cy="8" r="1.5"/><circle cx="3" cy="13" r="1.5"/><circle cx="7" cy="13" r="1.5"/></g></svg>';
try { collapsed = new Set(JSON.parse(pref.get('collapsed', '[]'))); } catch { collapsed = new Set(); }
// 사이드바에 직접 추가한 폴더, 프로젝트 별칭 묶음(저장소 경로 소문자 -> 묶음 이름). 이 PC 설정으로만 남긴다.
const readJson = (k, d) => { try { return JSON.parse(pref.get(k, JSON.stringify(d))); } catch { return d; } };
let customDirs = readJson('customDirs', []);
let aliases = readJson('aliases', {});
const aliasKey = (p) => p.replace(/[\\/]+$/, '').toLowerCase();
function setAlias(repo, name) {
  name = name?.trim();
  const old = aliases[aliasKey(repo)];
  if (name) aliases[aliasKey(repo)] = name;
  else delete aliases[aliasKey(repo)];
  pref.set('aliases', JSON.stringify(aliases));
  // 마지막 프로젝트가 빠져 그룹이 없어지면 그룹 키(고정·숨김·색·순서·접힘)도 그룹 풀기와 같게 정리한다(끌기 dropSide 도 여기로 온다)
  if (old && old !== name && !Object.values(aliases).includes(old)) return ungroup(old);
  renderSidebar();
}
// 사이드바 커스텀(1.3.0): 표시 이름·고정·숨김. 키는 projOrder 와 같다(저장소 aliasKey(경로), 그룹 `alias:{이름}`).
// 색은 따로 두지 않고 보드 이름표 색(board.json groupColors, 키가 같다)을 그대로 쓴다 — 한 프로젝트 = 한 색.
let projNames = readJson('projNames', {});
let projPinned = readJson('projPinned', []);
let projHidden = readJson('projHidden', []);
let showHidden = false; // 숨긴 프로젝트 보기(이번 실행만)
let sideEditing = false; // 이름 고치는 중엔 다시 그리지 않는다(세션 상태가 바뀔 때마다 다시 그려 입력이 날아가지 않게)
const NAME_MAX = 30;
const projName = (p) => projNames[aliasKey(p)] || basename(p);
function setProjName(p, name) {
  name = name.trim().slice(0, NAME_MAX);
  if (name && name !== basename(p)) projNames[aliasKey(p)] = name;
  else delete projNames[aliasKey(p)];
  pref.set('projNames', JSON.stringify(projNames));
  renderGroups(); // 보드 이름표·미니맵도 같은 이름
  drawMinimap();
}
function setProjColor(key, hue) {
  if (hue == null) delete groupColors[key];
  else groupColors[key] = hue;
  save(); // board.json 에 저장하고 사이드바·보드를 같이 다시 그린다
}
function toggleIn(list, k, prefKey) {
  const i = list.indexOf(k);
  if (i < 0) list.push(k);
  else list.splice(i, 1);
  pref.set(prefKey, JSON.stringify(list));
  renderSidebar();
}
function saveSidePrefs(order) {
  pref.set('aliases', JSON.stringify(aliases));
  pref.set('aliasColors', JSON.stringify(aliasColors));
  pref.set('projOrder', JSON.stringify(order));
  pref.set('collapsed', JSON.stringify([...collapsed]));
  pref.set('projPinned', JSON.stringify(projPinned));
  pref.set('projHidden', JSON.stringify(projHidden));
  renderSidebar();
}
// 그룹 이름 바꾸기: 같은 이름 그룹이 이미 있으면 합친다. 그룹 키를 쓰는 설정(색·순서·접힘·고정·숨김)을 같이 옮긴다.
function renameGroup(from, to) {
  to = to.trim().slice(0, NAME_MAX);
  if (!to || to === from) return;
  const merge = Object.values(aliases).includes(to);
  for (const k in aliases) if (aliases[k] === from) aliases[k] = to;
  if (!merge && aliasColors[from] != null) aliasColors[to] = aliasColors[from];
  delete aliasColors[from];
  const mv = (list, a, b) => { const i = list.indexOf(a); if (i >= 0) { if (list.includes(b)) list.splice(i, 1); else list[i] = b; } return list; };
  const order = mv(readJson('projOrder', []), `alias:${from}`, `alias:${to}`);
  if (collapsed.delete(`\0alias:${from}`) && !merge) collapsed.add(`\0alias:${to}`);
  mv(projPinned, `alias:${from}`, `alias:${to}`);
  mv(projHidden, `alias:${from}`, `alias:${to}`);
  saveSidePrefs(order);
}
// 그룹 풀기: 안의 프로젝트는 그룹 밖 제자리에 남는다
function ungroup(name) {
  const key = `alias:${name}`;
  for (const k in aliases) if (aliases[k] === name) delete aliases[k];
  delete aliasColors[name];
  collapsed.delete(`\0alias:${name}`);
  projPinned = projPinned.filter((k) => k !== key);
  projHidden = projHidden.filter((k) => k !== key);
  saveSidePrefs(readJson('projOrder', []).filter((k) => k !== key));
}
async function addCustomDir() {
  const dir = await api.pickFolder(cwd);
  if (dir) addDir(dir);
}
// 등록 안 된 폴더의 "사이드바에 추가" 도 같은 길
async function addDir(dir) {
  if (!customDirs.some((d) => samePath(d, dir))) customDirs.unshift(dir);
  if (pref.get('sideOpenOnly', '0') === '1') pref.set('sideOpenOnly', '0'); // [열린 것만] 이 켜져 있으면 막 추가한 폴더(세션 없음)가 안 보인다 — 끈다
  pref.set('customDirs', JSON.stringify(customDirs));
  await refreshFolders();
  toast(tr('ui.side.added', { name: basename(dir) }));
}
function removeCustomDir(dir) {
  customDirs = customDirs.filter((d) => !samePath(d, dir));
  pref.set('customDirs', JSON.stringify(customDirs));
  refreshFolders();
}
$('side-add').addEventListener('click', addCustomDir);

// 사이드바 폭: 오른쪽 가장자리를 끌어 바꾼다(220~520px). 이 PC 설정으로 기억.
const setSideW = (w) => document.documentElement.style.setProperty('--side-w', `${w}px`);
let sideW = Number(pref.get('sideW', '300')) || 300;
setSideW(sideW);
document.querySelector('.side-resize').addEventListener('pointerdown', (e) => {
  const grip = e.currentTarget;
  grip.classList.add('on');
  drag(e, (dx) => {
    sideW = Math.max(220, Math.min(520, sideW + dx));
    setSideW(sideW);
  }, () => {
    grip.classList.remove('on');
    pref.set('sideW', String(sideW));
    nodes.forEach((n) => n.fit.fit());
  });
});

// 그룹 고르기(노션 select 처럼): 입력칸 = 찾기 겸 새 이름, 아래 가진 그룹 목록(색 점·이름·지금 그룹 체크).
// 누르면 그 그룹에 넣고, 체크된(지금) 그룹을 누르면 뺀다. 맞는 이름이 없으면 "＋ '입력값' 그룹 만들기". ↑↓·Enter·Esc.
// 프로젝트당 그룹 하나(aliases[경로] = 이름) 그대로.
function openAliasPop(repo, anchor) {
  const pop = $('alias-pop');
  const cur = aliases[aliasKey(repo)];
  const input = el('input');
  input.placeholder = tr('ui.alias.ph');
  input.maxLength = 30;
  input.spellcheck = false;
  const list = el('ul', 'alias-list');
  list.setAttribute('role', 'listbox');
  let opts = [], active = 0;
  const pick = (o) => { setAlias(repo, o.name === cur && !o.create ? '' : o.name); closeAliasPop(); };
  const mark = () => opts.forEach((o, i) => o.li.setAttribute('aria-selected', i === active));
  const draw = () => {
    const q = input.value.trim(), ql = q.toLowerCase();
    const names = [...new Set(Object.values(aliases))].sort((a, b) => a.localeCompare(b)).filter((n) => !ql || n.toLowerCase().includes(ql));
    opts = names.map((n) => ({ name: n }));
    if (q && !names.some((n) => n.toLowerCase() === ql)) opts.push({ name: q, create: true });
    for (const o of opts) {
      o.li = el('li', `alias-opt${o.create ? ' create' : ''}`);
      o.li.setAttribute('role', 'option');
      if (o.create) o.li.append(el('span', 'alias-opt-name', tr('ui.alias.create', { name: o.name })));
      else {
        const dot = el('i', 'alias-opt-dot');
        dot.style.setProperty('--hue', aliasHue(o.name));
        o.li.append(dot, el('span', 'alias-opt-name', o.name));
        if (o.name === cur) { o.li.append(el('span', 'alias-opt-check', '✓')); o.li.title = tr('ui.alias.out', { name: cur }); }
      }
      o.li.addEventListener('pointerdown', (e) => e.preventDefault()); // 입력칸 포커스 유지
      o.li.addEventListener('pointerenter', () => { active = opts.indexOf(o); mark(); });
      o.li.addEventListener('click', () => pick(o));
    }
    active = Math.max(0, Math.min(active, opts.length - 1));
    list.replaceChildren(...(opts.length ? opts.map((o) => o.li) : [el('li', 'alias-none', tr('ui.alias.none'))]));
    mark();
  };
  input.addEventListener('input', () => { active = 0; draw(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (opts.length) { active = (active + (e.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length; mark(); opts[active].li.scrollIntoView({ block: 'nearest' }); }
    } else if (e.key === 'Enter') { e.preventDefault(); if (opts[active]) pick(opts[active]); }
    else if (e.key === 'Escape') closeAliasPop();
  });
  pop.classList.remove('color');
  pop.replaceChildren(el('div', 'alias-title', tr('ui.alias.title', { name: basename(repo) })), input, list);
  draw();
  pop.hidden = false;
  // 줄 아래에 두되 화면 아래로 넘치면 위로 당긴다
  const r = anchor.getBoundingClientRect();
  Object.assign(pop.style, { left: `${r.left}px`, top: `${Math.max(8, Math.min(r.bottom + 6, innerHeight - pop.offsetHeight - 8))}px` });
  input.focus();
}
function closeAliasPop() { $('alias-pop').hidden = true; clearPreview(); }

// 묶음 색: 처음 보는 묶음은 다른 묶음이 안 쓴 팔레트 색을 차례로 받는다. 색 점을 눌러 바꾼다.
let aliasColors = readJson('aliasColors', {});
const ALIAS_ORDER = [210, 40, 160, 295, 0, 95, 265, 185, 325, 235]; // 이웃한 묶음끼리 확 다른 색이 되게 섞은 순서
function aliasHue(name) {
  if (previewHue?.key === `alias:${name}`) return previewHue.h;
  if (aliasColors[name] == null) {
    const used = new Set(Object.values(aliasColors));
    aliasColors[name] = ALIAS_ORDER.find((h) => !used.has(h)) ?? ALIAS_ORDER[Object.keys(aliasColors).length % ALIAS_ORDER.length];
    pref.set('aliasColors', JSON.stringify(aliasColors));
  }
  return aliasColors[name];
}
function openAliasColor(name, anchor) {
  const pop = $('alias-pop');
  // 그룹 색 점: ⋯ 메뉴 색 하위 목록과 같은 swatchBox(견본 + 색상 막대)
  const box = swatchBox(aliasHue(name), (h) => { aliasColors[name] = h; pref.set('aliasColors', JSON.stringify(aliasColors)); renderSidebar(); }, null,
    (h) => { previewHue = { key: `alias:${name}`, h }; renderSidebar(); });
  pop.classList.add('color');
  pop.replaceChildren(el('div', 'alias-title', tr('ui.alias.color', { name })), box);
  const r = anchor.getBoundingClientRect();
  Object.assign(pop.style, { left: `${r.left}px`, top: `${r.bottom + 6}px` });
  pop.hidden = false;
}
addEventListener('pointerdown', (e) => { if (!$('alias-pop').hidden && !e.target.closest('#alias-pop, .alias-btn, .alias-dot')) closeAliasPop(); }, true);
function toggleProject(key) {
  if (!collapsed.delete(key)) collapsed.add(key);
  pref.set('collapsed', JSON.stringify([...collapsed]));
  renderSidebar();
}

const BRANCH_ICON = '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 2.5v11M5 10c0-3 6-2 6-5.5M11 4.5a1.5 1.5 0 1 0 0-.1M5 13.5a1.5 1.5 0 1 0 0-.1" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';

const CHEV_ICON = '<svg class="chev" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M3 2l3.5 3L3 8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const MORE_ICON = '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><g fill="currentColor"><circle cx="3.5" cy="8" r="1.4"/><circle cx="8" cy="8" r="1.4"/><circle cx="12.5" cy="8" r="1.4"/></g></svg>';

