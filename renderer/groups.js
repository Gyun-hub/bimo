// --- 같은 프로젝트(같은 저장소, 워크트리 포함) 세션이 둘 이상이면 테두리로 묶는다 ---

const groupsEl = el('div');
groupsEl.id = 'groups';
boardEl.prepend(groupsEl);

// 세션이 속한 프로젝트 = 워크트리면 원래 저장소, 아니면 그 폴더
function projectOf(n) {
  if (!n.data.cwd) return { key: '', name: tr('ui.home'), base: tr('ui.home') };
  const root = folders.find((x) => samePath(x.path, n.data.cwd))?.worktreeOf || n.data.cwd;
  const key = root.replace(/[\\/]+$/, '').toLowerCase();
  // name = 사이드바에서 바꾼 표시 이름(projNames), base = 폴더 이름(기본색 계산용 — 이름을 바꿔도 색이 안 바뀌게)
  return { key, name: projNames[key] || basename(root), base: basename(root) };
}

// 프로젝트 색: 사용자가 고른 색(groupColors) > 이름으로 정한 기본색(상태색과 안 겹치는 파랑~보라~청록)
let groupColors = {}; // 프로젝트 key -> hue
const DEFAULT_HUES = [205, 250, 280, 185, 225, 310];
const PALETTE = [
  [210, tr('ui.color.blue')], [235, tr('ui.color.navy')], [265, tr('ui.color.violet')], [295, tr('ui.color.purple')], [325, tr('ui.color.pink')],
  [185, tr('ui.color.teal')], [160, tr('ui.color.mint')], [95, tr('ui.color.lime')], [40, tr('ui.color.orange')], [0, tr('ui.color.red')],
];
// 색상 막대를 끄는 동안의 미리보기 { key, h } (프로젝트 key 또는 `alias:{그룹}`). 저장값(groupColors·aliasColors)은 놓을 때만 바꾼다.
let previewHue = null;
function groupHue(key, name) {
  if (previewHue?.key === key) return previewHue.h;
  if (groupColors[key] != null) return groupColors[key];
  const hash = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  return DEFAULT_HUES[hash % DEFAULT_HUES.length];
}

// 보드 이름표 색 고르기: 사이드바 ⋯ 색 하위 목록과 같은 swatchBox(견본 + 색상 막대)
function openColorPicker(key, anchor, base) {
  const pop = $('color-pop');
  const r = anchor.getBoundingClientRect();
  const vr = viewport.getBoundingClientRect();
  Object.assign(pop.style, { left: `${r.left - vr.left}px`, top: `${r.bottom - vr.top + 6}px` });
  pop.replaceChildren(swatchBox(groupHue(key, base), (h) => setProjColor(key, h), groupColors[key] != null && (() => setProjColor(key, null)),
    (h) => { previewHue = { key, h }; renderGroups(); renderSidebar(); drawMinimap(); }));
  pop.hidden = false;
}
function closeColorPicker() { $('color-pop').hidden = true; clearPreview(); }
addEventListener('pointerdown', (e) => { if (!$('color-pop').hidden && !e.target.closest('#color-pop, .group-label')) closeColorPicker(); }, true);

// 프로젝트 세션 전체를 끌어 옮긴다. 움직이지 않고 놓으면 onClick. 놓을 때 drag() 가 저장한다.
function dragGroup(e, list, onClick) {
  let moved = false;
  drag(e, (dx, dy) => {
    moved = true;
    for (const n of list) { n.data.x += dx / view.scale; n.data.y += dy / view.scale; place(n); }
  }, () => { if (!moved) onClick?.(); });
}

function renderGroups() {
  const byProject = new Map();
  for (const n of nodes.values()) {
    const { key, name, base } = projectOf(n);
    const g = byProject.get(key) ?? { name, base, list: [] };
    g.list.push(n);
    byProject.set(key, g);
  }
  const frames = [];
  const covers = [];
  for (const [key, { name, base, list }] of byProject) {
    const pad = 24;
    const x = Math.min(...list.map((n) => n.data.x)) - pad;
    const y = Math.min(...list.map((n) => n.data.y)) - pad - 32; // 이름 배지 자리
    const r = Math.max(...list.map(rightEdge)) + pad;
    const b = Math.max(...list.map(bottomEdge)) + pad;
    const hue = groupHue(key, base);
    // 멀리서 볼 때(배율이 낮을 때) 덮는 반투명 판 + 프로젝트 이름. 세션 하나짜리 프로젝트도 덮는다.
    const cover = el('div', 'group-cover');
    Object.assign(cover.style, { left: `${x}px`, top: `${y}px`, width: `${r - x}px`, height: `${b - y}px` });
    cover.style.setProperty('--hue', hue);
    cover.append(el('span', 'cover-name', name));
    // 덮개 끌기 = 프로젝트 세션 전체 이동. 이동(H) 모드도 같다 (viewport 캡처가 덮개는 넘겨 준다).
    cover.addEventListener('pointerdown', (e) => { if (e.button === 0) dragGroup(e, list); });
    covers.push(cover);
    const frame = el('div', 'group-frame');
    Object.assign(frame.style, { left: `${x}px`, top: `${y}px`, width: `${r - x}px`, height: `${b - y}px` });
    frame.style.setProperty('--hue', hue);
    const label = el('button', 'group-label', tr('ui.group.label', { name, n: list.length }));
    label.title = `${name}\n${tr('ui.group.labelTitle')}`; // 긴 이름은 말줄임되므로 전체 이름을 툴팁에
    // 끌기 = 프로젝트 세션 전체 이동, 그냥 누르기 = 색 고르기
    label.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.stopPropagation(); // 보드 이동으로 가지 않게
      raiseGroup(key);
      dragGroup(e, list, () => openColorPicker(key, label, base));
    });
    const add = el('button', 'group-add', '+');
    add.title = tr('ui.group.addTitle', { name });
    add.setAttribute('aria-label', add.title);
    add.setAttribute('aria-haspopup', 'menu');
    add.addEventListener('pointerdown', (e) => e.stopPropagation());
    add.addEventListener('click', () => (groupMenuFor === key ? closeGroupMenu() : openGroupMenu(key, name, list, add)));
    const tag = el('div', 'group-tag');
    tag.append(label, add);
    const kill = el('button', 'group-close', tr('ui.group.closeAll'));
    kill.title = tr('ui.group.closeAllTitle', { name, n: list.length });
    kill.addEventListener('pointerdown', (e) => e.stopPropagation());
    kill.addEventListener('click', () => closeGroup(name, list));
    // 처음 보는 프로젝트는 지금 세션들 위(예전처럼 캐릭터에 안 가리게). 이후엔 raiseGroup 이 정한 층
    if (!groupZ.has(key)) groupZ.set(key, ++topZ);
    tag.style.zIndex = kill.style.zIndex = groupZ.get(key);
    tagsOf.set(key, [tag, kill]);
    frame.append(tag, kill);
    frames.push(frame);
  }
  for (const k of [...tagsOf.keys()]) if (!byProject.has(k)) { tagsOf.delete(k); groupZ.delete(k); }
  groupsEl.replaceChildren(...frames);
  coversEl.replaceChildren(...covers);
}

// 덮개 층은 세션들 위(노드 z-index 보다 높게). 층 자체는 클릭을 통과시키고, 멀리 보기의 덮개만 받는다.
const coversEl = el('div');
coversEl.id = 'covers';
boardEl.append(coversEl);
const FAR_SCALE = 0.45; // 이 배율 이하면 멀리 보기: 프로젝트 이름으로 덮는다

// 피그마식 도구: V = 선택, H = 이동(손). 이동 모드에선 세션 위에서 끌어도 보드가 움직인다.
let tool = 'select';
// 모드가 바뀌면 화면 가운데에 잠깐 띄웠다가 사라지게 한다(맥 볼륨 표시처럼). Space 로 잠깐 이동할 때는 띄우지 않는다.
let modeHudT = 0;
function setTool(t, quiet) {
  const changed = tool !== t;
  tool = t;
  document.body.classList.toggle('hand', t === 'hand');
  $('tool-select').setAttribute('aria-pressed', t === 'select');
  $('tool-hand').setAttribute('aria-pressed', t === 'hand');
  if (!changed || quiet) return;
  const hud = $('mode-hud');
  hud.querySelector('kbd').textContent = t === 'hand' ? 'H' : 'V';
  hud.querySelector('span').textContent = tr(t === 'hand' ? 'ui.mode.hand' : 'ui.mode.select');
  hud.classList.remove('show');
  void hud.offsetWidth; // 연달아 바꿔도 처음부터 다시 보이게
  hud.classList.add('show');
  clearTimeout(modeHudT);
  modeHudT = setTimeout(() => hud.classList.remove('show'), 400);
}
viewport.addEventListener('pointerdown', (e) => {
  if (tool !== 'hand' || e.target.closest('#corner, #cast, #keys')) return;
  if (boardEl.classList.contains('far') && e.target.closest('.group-cover')) return; // 멀리 보기 덮개 끌기는 V 와 같이 dragGroup 이 맡는다
  e.stopImmediatePropagation(); // 같은 viewport 의 선택(사각형) 리스너까지 막는다
  if (!spaceHand || !document.activeElement?.closest?.('.xterm')) document.activeElement?.blur(); // 터미널 Space 이동은 포커스를 남겨 떼자마자 이어 친다(가운데 버튼 이동처럼)
  drag(e, pan); // pointerdown 기본 동작을 막아 xterm 의 mousedown(텍스트 선택)도 생기지 않는다
}, true);
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey || e.target.closest?.('input, textarea, select, .xterm')) return;
  // 한/영과 상관없이 키 자리로 본다. 바뀌면 가운데 표시(mode-hud)로 알려서 눌린 걸 바로 안다.
  if (e.code === 'KeyH') setTool('hand');
  else if (e.code === 'KeyV') setTool('select');
});
// Space 를 누르고 있는 동안만 이동 모드 (피그마처럼). 입력칸에선 그대로 공백. 터미널은 termSpaceKey(짧게 = 공백, 꾹 = 이동).
let spaceHand = false;
addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || e.ctrlKey || e.altKey || e.metaKey || e.target.closest?.('input, textarea, select, .xterm')) return;
  e.preventDefault(); // 포커스 남은 버튼이 눌리지 않게
  if (e.repeat || tool === 'hand') return;
  spaceHand = true;
  setTool('hand', true);
});
const endSpaceHand = () => { if (spaceHand) { spaceHand = false; setTool('select', true); } };
addEventListener('keyup', (e) => { if (e.code === 'Space') endSpaceHand(); });
addEventListener('blur', endSpaceHand);

// 터미널의 Space (Patchbay 방식): 누르는 순간엔 보내지 않고 기다린다. 0.15초 안에 떼면 공백 한 칸, 넘게 누르면 뗄 때까지 이동 모드(공백 없음).
// 기다리는 중에 다른 키·한글 조합이 오면 공백부터 보내 글자 순서를 지킨다. 한글 조합 중·Shift+Space 는 손대지 않는다.
const SPACE_HOLD_MS = 150;
let termSpace = null; // { send, timer, hold }
// 한글을 빠르게 치면 compositionend 바로 뒤 Space keydown 이 repeat=true 로 온다(2026-11-03 실측) — 그때도 새 누름이다.
// Patchbay 는 이 keydown 을 버리지만 Bimo(Electron 45)에선 IME 가 입력칸에 공백을 넣지 않아 이 keydown 이 유일한 공백이다(2026-12-16 실기 로그).
let composeEnd = -1e9;
addEventListener('compositionend', () => { composeEnd = performance.now(); }, true);
addEventListener('compositionstart', () => { if (termSpace) flushTermSpace(); }, true);
// send = 그 터미널에 공백 한 칸 보내는 함수. false 를 돌려주면 xterm 에 넘기지 않는다.
function termSpaceKey(e, send) {
  if (e.code === 'Space' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
    if (e.type === 'keydown') {
      e.preventDefault(); // keypress·input 으로 공백이 새지 않게
      if (!termSpace && (!e.repeat || performance.now() - composeEnd < 100)) {
        const s = { send, hold: false };
        // 이미 이동 모드(H)면 꾹 눌러도 공백만 막고 모드는 건드리지 않는다(떼면 선택 모드로 돌아가 버리므로)
        s.timer = setTimeout(() => { s.hold = true; if (tool !== 'hand') { spaceHand = true; setTool('hand', true); } }, SPACE_HOLD_MS);
        termSpace = s;
      }
    }
    return false; // keydown(반복 포함)·keypress·keyup 모두 xterm 에 넘기지 않는다
  }
  if (termSpace && e.type === 'keydown') flushTermSpace();
  return true;
}
function flushTermSpace() {
  const s = termSpace;
  termSpace = null;
  clearTimeout(s.timer);
  if (!s.hold) s.send();
}
// 이동 모드로 끌면 터미널 포커스가 빠지므로 떼는 건 창에서 받는다
addEventListener('keyup', (e) => { if (e.code === 'Space' && termSpace) flushTermSpace(); }, true);
addEventListener('blur', () => { if (termSpace) { clearTimeout(termSpace.timer); termSpace = null; } });
$('tool-select').addEventListener('click', () => setTool('select'));
// 단축키 안내: 접힘 상태만 기억한다
const setKeysOpen = (open) => {
  $('keys-list').hidden = !open;
  $('keys-toggle').setAttribute('aria-expanded', open);
  $('keys-toggle').textContent = tr(open ? 'ui.keys.collapse' : 'ui.keys.title');
  try { localStorage.setItem('keysOpen', open ? '1' : '0'); } catch {}
};
try { setKeysOpen(localStorage.getItem('keysOpen') !== '0'); } catch { setKeysOpen(true); }
$('keys-toggle').addEventListener('click', () => setKeysOpen($('keys-list').hidden));
// Claude 사용량은 공개되지 않은 API 를 로그인 토큰으로 부른다 — 사용자가 켰을 때만 묻는다.
let claudeUsageOn = pref.get('claudeUsage', '0') === '1';
$('opt-claude-usage').checked = claudeUsageOn;
// 설명 괄호는 둘째 줄로 내린다 (키 하나를 첫 ' (' 에서 나눈다 — ko·en 같은 꼴)
{ const s = $('opt-claude-usage').nextElementSibling, t = s.textContent, i = t.indexOf(' ('); if (i > 0) s.replaceChildren(t.slice(0, i), el('span', 'opt-sub', t.slice(i + 1))); }
$('opt-claude-usage').addEventListener('change', (e) => {
  claudeUsageOn = e.target.checked;
  pref.set('claudeUsage', claudeUsageOn ? '1' : '0');
  refreshFill();
});
$('opt-critters').checked = crittersOn;
$('opt-critters').addEventListener('change', (e) => {
  crittersOn = e.target.checked;
  pref.set('critters', crittersOn ? '1' : '0');
  document.body.classList.toggle('no-critters', !crittersOn);
});
// 캐릭터 고르기: 무작위(세션마다) 또는 하나로 고정. 바꾸면 지금 떠 있는 캐릭터도 바로 바꾼다.
$('opt-critter-kind').replaceChildren(el('option', null, tr('ui.critter.random')), ...CRITTER_KINDS.map((k) => Object.assign(el('option', null, CRITTERS[k].name), { value: k })));
$('opt-critter-kind').firstChild.value = 'random';
$('opt-critter-kind').value = critterKind;
$('opt-critter-kind').addEventListener('change', (e) => {
  critterKind = e.target.value;
  pref.set('critterKind', critterKind);
  // 전역 선택이 세션별 선택(data.critter)을 이긴다
  for (const n of nodes.values()) {
    delete n.data.critter;
    setCritter(n, pickCritter());
  }
  save();
});
if (isMac) {
  for (const k of document.querySelectorAll('#keys kbd')) if (k.textContent === 'Ctrl' || k.textContent === 'Alt') k.textContent = '⌘';
  $('cast-text').placeholder = $('cast-text').placeholder.replace('Ctrl+K', '⌘K');
}
$('tool-hand').addEventListener('click', () => setTool('hand'));
addEventListener('keydown', (e) => {
  if (e.key === MOD_KEY) document.body.classList.add('ctrl');
  if (e.key === 'Escape' && linkFrom) return $('quit-pop').hidden ? endLinkMode() : answerConfirm(false); // 끊기 확인 창이 떠 있으면 창만 닫는다(포커스가 창 밖일 때)
  if (e.key === 'Escape' && !$('color-pop').hidden) return closeColorPicker();
  if (e.key === 'Escape' && selection.size && !e.target.closest?.('.node')) setSelection([]);
});
addEventListener('keyup', (e) => { if (e.key === MOD_KEY) document.body.classList.remove('ctrl'); });
addEventListener('blur', () => document.body.classList.remove('ctrl'));
// 휠 버튼(가운데) 드래그 = 어디서든 보드 이동. 터미널 포커스는 그대로 둬서 이동 후 바로 이어서 입력할 수 있다.
viewport.addEventListener('pointerdown', (e) => {
  if (e.button !== 1) return;
  e.preventDefault(); // 브라우저 자동 스크롤 막기
  e.stopImmediatePropagation();
  const focusedEl = document.activeElement;
  drag(e, pan, () => focusedEl?.focus?.());
}, true);
viewport.addEventListener('auxclick', (e) => { if (e.button === 1) e.preventDefault(); });

// 휠: Ctrl+휠 = 어디서든 확대·축소, H 모드 = 어디서든 보드 이동, V 모드 = 빈 곳만 보드 이동(터미널 위는 터미널 스크롤).
// 터미널(xterm)이 휠을 먼저 가져가지 않게 캡처 단계에서 받는다.
viewport.addEventListener('wheel', (e) => {
  if (e.target.closest('#corner, #cast, #color-pop')) return; // 패널 안 스크롤은 그대로
  if (!e.ctrlKey && !e.metaKey) { // Mac 트랙패드 핀치는 ctrlKey 로 온다
    // 트랙패드로 밀다 보면 커서 밑으로 터미널이 들어온다 — 휠이 0.15초 넘게 끊기기 전까지는 계속 보드 이동
    const panning = performance.now() - (viewport.wheelPanAt ?? 0) < 150;
    if (!panning && tool !== 'hand' && e.target !== viewport && e.target !== boardEl && !e.target.closest('.group-frame, .group-cover')) return;
    viewport.wheelPanAt = performance.now();
    e.preventDefault();
    e.stopPropagation();
    if (e.shiftKey) view.x -= e.deltaY || e.deltaX;
    else { view.x -= e.deltaX; view.y -= e.deltaY; }
    applyView();
    clearTimeout(viewport.wheelSave);
    viewport.wheelSave = setTimeout(save, 300);
    return;
  }
  e.preventDefault();
  e.stopPropagation();
  const r = viewport.getBoundingClientRect();
  const mx = e.clientX - r.left, my = e.clientY - r.top;
  // 핀치는 작은 deltaY 가 잇달아 온다 — 크기만큼 확대. 마우스 휠 한 칸(±100)은 ±10 으로 잘려 약 1.1배
  const k = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, view.scale * Math.exp(-Math.max(-10, Math.min(10, e.deltaY)) / 100))) / view.scale;
  view.x = mx - (mx - view.x) * k;
  view.y = my - (my - view.y) * k;
  view.scale *= k;
  applyView();
  save();
}, { passive: false, capture: true });
// 배율 고르기: 화면 가운데를 고정점으로
$('zoom').addEventListener('change', (e) => {
  const r = viewport.getBoundingClientRect(), cx = r.width / 2, cy = r.height / 2;
  const k = Number(e.target.value) / view.scale;
  view = { x: cx - (cx - view.x) * k, y: cy - (cy - view.y) * k, scale: view.scale * k };
  applyView();
  save();
  e.target.blur(); // 포커스가 남으면 V·H·Space 단축키가 select 로 간다
});

