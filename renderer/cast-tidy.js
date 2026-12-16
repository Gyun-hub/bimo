// --- 여러 세션에 같은 말 보내기 ---

function castGroups() {
  const live = [...nodes.values()].filter((n) => !n.exited);
  const out = [
    ...(selection.size ? [{ key: 'sel', label: tr('ui.cast.selected'), list: live.filter((n) => selection.has(n.data.id)) }] : []),
    { key: 'claude', label: tr('ui.cast.claude'), list: live.filter((n) => n.data.command === 'claude') },
    { key: 'all', label: tr('ui.cast.all'), list: live },
  ];
  for (const root of folders.filter((f) => !f.worktreeOf)) {
    const paths = [root.path, ...folders.filter((f) => f.worktreeOf && samePath(f.worktreeOf, root.path)).map((f) => f.path)];
    const list = live.filter((n) => n.data.cwd && paths.some((p) => samePath(p, n.data.cwd)));
    if (list.length) out.push({ key: `p:${root.path}`, label: basename(root.path), list });
  }
  return out;
}

function renderCastTargets() {
  const sel = $('cast-to');
  const keep = sel.value || 'claude';
  sel.replaceChildren(...castGroups().map((g) => Object.assign(el('option', null, `${g.label} (${g.list.length})`), { value: g.key })));
  sel.value = [...sel.options].some((o) => o.value === keep) ? keep : 'claude';
}

// "@API @프론트 할 일" → 앞쪽 @이름들을 대상 세션으로. 이름에 공백이 있을 수 있어 긴 이름부터 맞춘다.
function parseMentions(text) {
  const live = [...nodes.values()].filter((n) => !n.exited);
  const names = live.map((n) => n.data.name).sort((a, b) => b.length - a.length);
  const targets = [];
  let rest = text.trimStart();
  while (rest.startsWith('@')) {
    const body = rest.slice(1);
    const name = names.find((nm) => body.toLowerCase().startsWith(nm.toLowerCase()) && (body.length === nm.length || /\s/.test(body[nm.length])));
    if (!name) break;
    const n = live.find((x) => x.data.name === name);
    if (!targets.includes(n)) targets.push(n);
    rest = body.slice(name.length).trimStart();
  }
  return { targets, rest };
}

$('cast').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!$('mention-list').hidden) return; // 자동완성이 열려 있으면 Enter 는 고르기
  let text = $('cast-text').value;
  let list;
  if (text.trimStart().startsWith('@')) {
    const m = parseMentions(text);
    if (!m.targets.length) {
      $('cast-text').classList.add('bad');
      $('cast-text').title = tr('ui.cast.noSession', { name: text.trim().split(/\s/)[0] });
      return;
    }
    list = m.targets;
    text = m.rest;
  } else {
    list = castGroups().find((g) => g.key === $('cast-to').value)?.list;
  }
  if (!text.trim() || !list?.length) return;
  const group = { list };
  for (const n of group.list) {
    api.write(n.data.id, text);
    // 글자와 Enter 를 한 번에 보내면 붙여넣기로 인식돼 줄바꿈만 될 수 있어 Enter 는 따로 보낸다
    setTimeout(() => api.write(n.data.id, '\r'), 80);
  }
  $('cast-text').value = '';
  $('cast-text').placeholder = tr('ui.cast.sent', { names: group.list.map((n) => n.data.name).join(', ') });
});

// @ 자동완성: 커서 앞이 "@글자" 면 이름 목록을 띄운다. ↑↓ 이동, Tab·Enter 넣기, Esc 닫기.
let mentionActive = 0;
let mentionItems = [];
function mentionQuery() {
  const inp = $('cast-text');
  return inp.value.slice(0, inp.selectionStart).match(/(^|\s)@([^@\s]*)$/)?.[2];
}
function renderMentions() {
  const q = mentionQuery();
  const box = $('mention-list');
  mentionItems = q == null ? [] : [...nodes.values()].filter((n) => !n.exited && n.data.name.toLowerCase().includes(q.toLowerCase()));
  box.hidden = !mentionItems.length;
  mentionActive = Math.min(mentionActive, Math.max(0, mentionItems.length - 1));
  box.replaceChildren(...mentionItems.map((n, i) => {
    const li = el('li');
    li.setAttribute('aria-selected', i === mentionActive);
    li.append(el('span', 'm-name', `@${n.data.name}`), el('span', 'm-meta', `${LABELS[n.data.command] ?? n.data.command}, ${basename(n.data.cwd)}`));
    li.addEventListener('pointerdown', (e) => { e.preventDefault(); pickMention(n); });
    return li;
  }));
}
function pickMention(n) {
  const inp = $('cast-text');
  const before = inp.value.slice(0, inp.selectionStart).replace(/@[^@\s]*$/, `@${n.data.name} `);
  inp.value = before + inp.value.slice(inp.selectionStart);
  inp.setSelectionRange(before.length, before.length);
  $('mention-list').hidden = true;
  inp.focus();
}
$('cast-text').addEventListener('input', () => {
  $('cast-text').classList.remove('bad');
  $('cast-text').title = '';
  mentionActive = 0;
  renderMentions();
});
$('cast-text').addEventListener('keydown', (e) => {
  if ($('mention-list').hidden) return;
  if (e.key === 'ArrowDown') mentionActive = (mentionActive + 1) % mentionItems.length;
  else if (e.key === 'ArrowUp') mentionActive = (mentionActive - 1 + mentionItems.length) % mentionItems.length;
  else if (e.key === 'Tab' || e.key === 'Enter') { e.preventDefault(); return pickMention(mentionItems[mentionActive]); }
  else if (e.key === 'Escape') { e.stopPropagation(); return ($('mention-list').hidden = true); }
  else return;
  e.preventDefault();
  renderMentions();
});
$('cast-text').addEventListener('blur', () => setTimeout(() => ($('mention-list').hidden = true), 100));

// Ctrl+K: 어디서든(터미널 입력 중에도) 보내기 바로. 비어 있으면 @ 를 넣고 이름 목록을 연다.
addEventListener('keydown', (e) => {
  if (!mod(e) || e.shiftKey || e.altKey || e.code !== 'KeyK') return;
  e.preventDefault();
  e.stopPropagation();
  openCast();
}, true);
// 메뉴 막대 [세션] > 여러 세션에 보내기 도 같이 쓴다
function openCast() {
  const inp = $('cast-text');
  inp.focus();
  if (!inp.value) {
    inp.value = '@';
    inp.setSelectionRange(1, 1);
    renderMentions();
  } else inp.select();
}

// --- 보드 정리: 자동 정렬, 미니맵, Ctrl+1~9 ---

// Ctrl+1~9 는 보이는 순서(위에서 아래, 왼쪽에서 오른쪽), 자동 정렬은 폴더별로 모은다
const ordered = () => [...nodes.values()].sort((a, b) => Math.round(a.data.y / 200) - Math.round(b.data.y / 200) || a.data.x - b.data.x);

function tidy() {
  // 같은 프로젝트끼리는 40, 프로젝트가 바뀌면 테두리·이름표 자리만큼 더 띄운다
  const gap = 40, projGap = 110, rowGap = 120;
  let x = gap, y = gap + 56, rowH = 0, prev = null;
  const maxW = Math.max(1200, (viewport.clientWidth / view.scale) * 1.5);
  // 문서 카드는 옮기지 않고 세션 창이 피해 간다
  const hit = (x, y, w, h) => [...cards.values()].find((c) => x < rightEdge(c) + gap && x + w + gap > c.data.x && y < bottomEdge(c) + gap && y + h + gap > c.data.y);
  for (const n of [...nodes.values()].sort((a, b) => projectOf(a).key.localeCompare(projectOf(b).key) || (a.data.cwd || '').localeCompare(b.data.cwd || ''))) {
    const { w } = n.data;
    const key = projectOf(n).key;
    if (prev !== null && key !== prev) x += projGap - gap;
    prev = key;
    for (let c; ; x = rightEdge(c) + gap) {
      if (x > gap && x + w > maxW) { x = gap; y += rowH + rowGap; rowH = 0; }
      if (!(c = hit(x, y, w, n.data.h + rackH(n)))) break;
    }
    n.data.x = x;
    n.data.y = y;
    place(n);
    x += w + gap;
    rowH = Math.max(rowH, n.data.h + rackH(n));
  }
  fitAll();
}

function bounds(list = [...nodes.values(), ...cards.values()]) {
  if (!list.length) return null;
  return {
    x: Math.min(...list.map((n) => n.data.x)),
    y: Math.min(...list.map((n) => n.data.y)),
    r: Math.max(...list.map(rightEdge)),
    b: Math.max(...list.map(bottomEdge)),
  };
}

// list 를 주면 그 세션들만 화면에 맞춘다(사이드바 줄 클릭 = 그 프로젝트로 이동)
function fitAll(list) {
  const bb = bounds(list);
  if (!bb) return;
  const pad = 40;
  view.scale = Math.min(1, Math.max(ZOOM_MIN, Math.min((viewport.clientWidth - pad * 2) / (bb.r - bb.x), (viewport.clientHeight - pad * 2) / (bb.b - bb.y))));
  view.x = pad - bb.x * view.scale + ((viewport.clientWidth - pad * 2) - (bb.r - bb.x) * view.scale) / 2;
  view.y = pad - bb.y * view.scale;
  applyView();
  save();
}

const MINI_COLOR = { working: '#e06c6c', waiting: '#f0c94a', idle: '#6fbf8e' };
let miniMap = null; // 미니맵 좌표 -> 보드 좌표 변환값
function drawMinimap() {
  const c = $('minimap');
  const ctx = c.getContext('2d');
  // 그리는 좌표는 CSS 크기. 숨겨져 0 이면 index.html 원래 속성 크기(dpr 로 키우기 전에 기억). 실제 캔버스는 dpr 배라 글자가 흐리지 않다.
  c.dataset.w ??= c.width; c.dataset.h ??= c.height;
  const W = c.clientWidth || +c.dataset.w, H = c.clientHeight || +c.dataset.h;
  const dpr = devicePixelRatio || 1;
  if (c.width !== Math.round(W * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const bb = bounds();
  $('corner').classList.toggle('no-map', !bb);
  if (!bb) return;
  const vx = -view.x / view.scale, vy = -view.y / view.scale;
  const vw = viewport.clientWidth / view.scale, vh = viewport.clientHeight / view.scale;
  const x0 = Math.min(bb.x, vx), y0 = Math.min(bb.y, vy);
  const s = Math.min((W - 12) / (Math.max(bb.r, vx + vw) - x0), (H - 12) / (Math.max(bb.b, vy + vh) - y0));
  miniMap = { x0, y0, s };
  const m = (x, y) => [6 + (x - x0) * s, 6 + (y - y0) * s];
  for (const n of nodes.values()) {
    const [x, y] = m(n.data.x, n.data.y);
    ctx.fillStyle = n === focused ? '#e6e8ec' : '#ffffff40';
    ctx.fillRect(x, y, n.data.w * s, n.data.h * s);
    const st = effectiveState(n);
    if (st) { ctx.strokeStyle = MINI_COLOR[st]; ctx.lineWidth = 1.5; ctx.strokeRect(x, y, n.data.w * s, n.data.h * s); }
  }
  ctx.fillStyle = '#7aa2f755'; // 문서 카드는 세션과 구분되게 파랗게
  for (const c of cards.values()) {
    const [x, y] = m(c.data.x, c.data.y);
    ctx.fillRect(x, y, c.data.w * s, c.data.h * s);
  }
  const [x, y] = m(vx, vy);
  ctx.strokeStyle = '#f0c94a99';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, vw * s, vh * s);
  drawMiniNames(ctx, m, s, W);
}

// 프로젝트 이름 라벨을 묶음 영역 왼쪽 위에. 큰 묶음부터 놓고, 먼저 놓인 이름과 겹치는 작은 묶음 이름은 건너뛴다.
function drawMiniNames(ctx, m, s, W) {
  const groups = new Map();
  for (const n of nodes.values()) {
    const { key, name, base } = projectOf(n);
    const g = groups.get(key) ?? { key, name, base, x: Infinity, y: Infinity, r: -Infinity, b: -Infinity };
    g.x = Math.min(g.x, n.data.x); g.y = Math.min(g.y, n.data.y);
    g.r = Math.max(g.r, rightEdge(n)); g.b = Math.max(g.b, n.data.y + n.data.h);
    groups.set(key, g);
  }
  // 사이드바와 같은 '계기판' 말투: 고정 10.5px·500(body 의 --ui 글꼴), 외곽선 대신 작은 반투명 라벨 면을 영역 왼쪽 위 안쪽에.
  // 프로젝트 색은 라벨 왼쪽 작은 점에만(글자는 칠하지 않는다). 안 들어가면 말줄임, 그것도 안 되면 생략. 겹치면 작은 묶음 쪽을 생략.
  const fam = getComputedStyle(document.body).fontFamily;
  const SIZE = 10.5, PX = 5, PY = 2, DOT = 4, GAP = 4, LH = SIZE + PY * 2 + 1, INSET = 3;
  const lightRect = focused && nodes.get(focused.data.id) === focused
    ? (([x, y]) => ({ x, y, r: x + focused.data.w * s, b: y + focused.data.h * s }))(m(focused.data.x, focused.data.y)) : null; // drawMinimap 이 흰색으로 칠하는 칸
  ctx.font = `500 ${SIZE}px ${fam}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const placed = [];
  const hit = (a) => placed.some((b) => a.x < b.r && b.x < a.r && a.y < b.b && b.y < a.b);
  for (const g of [...groups.values()].sort((a, b) => (b.r - b.x) * (b.b - b.y) - (a.r - a.x) * (a.b - a.y))) {
    const [gx, gy] = m(g.x, g.y);
    const gw = (g.r - g.x) * s, gh = (g.b - g.y) * s;
    if (gh < 6 || gw < 10) continue; // 거의 안 보이는 영역은 생략
    // 영역이 작으면(미니맵이 많이 줄었을 때) 라벨이 영역 밖으로 조금 넘쳐도 둔다 — 다른 라벨과 겹치면 아래 hit 이 생략한다
    const inset = gh >= LH + INSET * 2 ? INSET : 0;
    const maxW = Math.max(gw - inset * 2, 64) - PX * 2 - DOT - GAP; // 글자에 쓸 수 있는 폭
    let text = g.name;
    if (ctx.measureText(text).width > maxW) {
      while (text.length > 1 && ctx.measureText(`${text}…`).width > maxW) text = text.slice(0, -1);
      text += '…';
    }
    if (text.length < 3 || ctx.measureText(text).width > maxW) continue; // '가…' 처럼 한 글자만 남거나 그래도 넘치면 생략
    const tw = ctx.measureText(text).width, bw = PX * 2 + DOT + GAP + tw;
    const box = { x: Math.min(gx + inset, W - 2 - bw), y: gy + inset };
    Object.assign(box, { r: box.x + bw, b: box.y + LH });
    if (hit(box)) continue;
    placed.push(box);
    // 라벨 자리의 칸이 밝으면(포커스 칸) 밝은 면 + 어두운 글자, 아니면 어두운 반투명 면 + --text-2
    // 미니맵에서 밝은 칸은 포커스 세션 사각형뿐 — 글자 시작 자리(영역 첫 칸)가 그 안이면 밝은 라벨(픽셀을 읽지 않는다)
    const tx = box.x + PX + DOT + GAP, ty = box.y + LH / 2;
    const light = !!lightRect && tx >= lightRect.x && tx <= lightRect.r && ty >= lightRect.y && ty <= lightRect.b;
    ctx.fillStyle = light ? '#ffffffcc' : '#00000066';
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, bw, LH, 3);
    ctx.fill();
    ctx.fillStyle = `hsl(${groupHue(g.key, g.base)} 60% ${light ? 45 : 62}%)`;
    ctx.beginPath();
    ctx.arc(box.x + PX + DOT / 2, box.y + LH / 2, DOT / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = light ? '#1b1d23' : '#b6bac3';
    ctx.fillText(text, box.x + PX + DOT + GAP, box.y + LH / 2 + 0.5);
  }
  ctx.textAlign = 'start';
}

$('minimap').addEventListener('pointerdown', (e) => {
  const go = (ev) => {
    if (!miniMap) return;
    const r = $('minimap').getBoundingClientRect();
    const bx = miniMap.x0 + (ev.clientX - r.left - 6) / miniMap.s;
    const by = miniMap.y0 + (ev.clientY - r.top - 6) / miniMap.s;
    view.x = viewport.clientWidth / 2 - bx * view.scale;
    view.y = viewport.clientHeight / 2 - by * view.scale;
    applyView();
  };
  let px = e.clientX, py = e.clientY;
  go(e);
  drag(e, (dx, dy) => go({ clientX: (px += dx), clientY: (py += dy) }));
});
$('tidy').addEventListener('click', tidy);

// 터미널보다 먼저 받아야 하므로 캡처 단계에서 처리한다
addEventListener('keydown', (e) => {
  if (!mod(e) || e.altKey || e.shiftKey || !/^[1-9]$/.test(e.key)) return;
  const n = ordered()[Number(e.key) - 1];
  if (!n) return;
  e.preventDefault();
  e.stopPropagation();
  focusNode(n);
}, true);

function setSidebar(open) {
  if (!open) $('side-list').querySelector('.side-rename')?.dispatchEvent(new Event('blur')); // 이름 고치던 중이면 저장하고 끝낸다(숨겨진 입력칸에 sideEditing 이 걸린 채 남지 않게). 창 포커스와 상관없이 inlineEdit 의 blur 경로를 탄다
  $('sidebar').hidden = !open;
  document.body.classList.toggle('side-open', open);
  $('side-toggle').setAttribute('aria-expanded', open);
  pref.set('sidebar', open ? '1' : '0');
  nodes.forEach((n) => n.fit.fit());
  if (open) { refreshFolders(); if (sessBoot) loadSessions(); }
}

async function refreshFolders() {
  folders = await api.listPaths(customDirs);
  renderSidebar();
  renderGroups();
}

$('side-toggle').addEventListener('click', () => setSidebar($('sidebar').hidden));
// Ctrl+B(⌘B): 사이드바 여닫기. 터미널 안에선 가로채지 않는다(Ctrl+P 와 같은 규칙).
addEventListener('keydown', (e) => {
  if (!mod(e) || e.shiftKey || e.altKey || e.repeat || e.code !== 'KeyB' || e.target.closest?.('.xterm')) return;
  e.preventDefault();
  setSidebar($('sidebar').hidden);
});
$('side-refresh').addEventListener('click', (e) => withSpin(e.currentTarget, async () => {
  await refreshFolders();
  const roots = folders.filter((f) => !f.worktreeOf).length;
  const wts = folders.length - roots;
  return wts ? tr('ui.side.refreshedWt', { n: roots, w: wts }) : tr('ui.side.refreshed', { n: roots });
}));
addEventListener('focus', () => { if (!$('sidebar').hidden) { refreshFolders(); if (sessBoot) loadSessions(); } });

