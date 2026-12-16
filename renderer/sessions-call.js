// --- 세션끼리 호출: 사용자가 케이블로 이은 세션만 서로 부를 수 있다 ---

let links = []; // { a, b } 노드 id, 방향 없음
const activeCalls = new Map(); // callId -> { from, to, wait }
const linksSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
linksSvg.id = 'links';
boardEl.prepend(linksSvg);

const portOf = (n) => ({ x: n.data.x, y: n.data.y + n.data.h / 2 });
// 서브 에이전트 카드 줄은 세션 창 아래에 붙는다(케이블 자리 RACK_GAP + 줄 높이). 줄 높이는 카드 크기·보기 모드를 따른다.
const RACK_GAP = 56;
const rackH = (n) => (n.rack ? RACK_GAP + n.rack.offsetHeight : 0);
const rightEdge = (n) => n.data.x + n.data.w;
const bottomEdge = (n) => n.data.y + n.data.h + rackH(n);
function cablePath(p, q, sides = 'll') {
  const bend = Math.max(80, Math.abs(q.x - p.x) * 0.4, Math.hypot(q.x - p.x, q.y - p.y) * 0.3);
  const c1 = sides === 'rl' ? p.x + bend : p.x - bend;
  return `M${p.x} ${p.y} C${c1} ${p.y} ${q.x - bend} ${q.y} ${q.x} ${q.y}`;
}
// 좌우로 떨어져 있으면 왼쪽 노드(랙 포함) 오른쪽 끝 -> 오른쪽 노드 플러그, 겹쳐 있으면 둘 다 왼쪽 플러그에서 바깥으로 돌린다
function linkPath(a, b) {
  const [l, r] = a.data.x <= b.data.x ? [a, b] : [b, a];
  if (r.data.x > rightEdge(l) + 40) return cablePath({ x: rightEdge(l), y: l.data.y + l.data.h * 0.7 }, portOf(r), 'rl');
  return cablePath(portOf(a), portOf(b));
}

function renderLinks(temp) {
  const ns = 'http://www.w3.org/2000/svg';
  const parts = [];
  // 복원 중엔 아직 안 만든 노드가 있으니 지우지 말고 그리기만 건너뛴다
  for (const l of links.filter((x) => nodes.has(x.a) && nodes.has(x.b))) {
    const d = linkPath(nodes.get(l.a), nodes.get(l.b));
    const live = [...activeCalls.values()].some((c) => (c.from === l.a && c.to === l.b) || (c.from === l.b && c.to === l.a));
    const g = document.createElementNS(ns, 'g');
    g.setAttribute('class', `link${live ? ' live' : ''}`);
    g.innerHTML = `<path class="hit" d="${d}"/><path class="cable" d="${d}"/><path class="pulse" d="${d}"/>`;
    const hit = g.querySelector('.hit');
    hit.innerHTML = `<title>${tr('ui.link.cut')}</title>`;
    hit.addEventListener('click', () => {
      links = links.filter((x) => x !== l);
      renderLinks();
      save();
    });
    parts.push(g);
  }
  if (temp) {
    const g = document.createElementNS(ns, 'g');
    g.setAttribute('class', 'link temp');
    g.innerHTML = `<path class="cable" d="${cablePath(temp.from, temp.to)}"/>`;
    parts.push(g);
  }
  linksSvg.replaceChildren(...parts);
  paintLinkStates();
}

// 세션 헤더의 [협업] 버튼: 없으면 빨강, 있으면 초록 + 마우스를 올리면 협업 중인 세션 이름
function paintLinkStates() {
  if (collabFor) renderCollab();
  for (const n of nodes.values()) {
    const peers = links
      .filter((l) => l.a === n.data.id || l.b === n.data.id)
      .map((l) => nodes.get(l.a === n.data.id ? l.b : l.a))
      .filter(Boolean);
    const b = n.el.querySelector('.link-state');
    b.classList.toggle('on', peers.length > 0);
    b.querySelector('.link-label').textContent = peers.length ? tr('ui.collab.count', { n: peers.length }) : tr('ui.collab.add');
    b.querySelector('.link-list').textContent = peers.length
      ? `${peers.map((p) => `@${p.data.name}`).join('\n')}\n\n${tr('ui.collab.listHint')}`
      : tr('ui.collab.none');
  }
}

// [협업] 버튼 → 다른 세션 목록. 체크 = 협업(케이블 연결), 풀기 = 끊기.
let collabFor = null;
const linked = (a, b) => links.some((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a));
function openCollab(n) {
  closeCollab();
  collabFor = n;
  n.el.querySelector('.link-state').classList.add('open'); // 목록이 떠 있는 동안 호버 목록은 숨긴다
  renderCollab();
  const pop = $('collab-pop');
  pop.hidden = false;
  const r = n.el.querySelector('.link-state').getBoundingClientRect();
  pop.style.top = `${r.bottom + 6}px`;
  pop.style.left = `${Math.max(8, Math.min(r.right - pop.offsetWidth, innerWidth - pop.offsetWidth - 8))}px`;
}
function closeCollab() {
  collabFor?.el.querySelector('.link-state').classList.remove('open');
  collabFor = null;
  $('collab-pop').hidden = true;
}
function renderCollab() {
  const n = collabFor;
  if (!nodes.has(n.data.id)) return closeCollab();
  const others = [...nodes.values()].filter((m) => m !== n);
  const list = others.map((m) => {
    const row = el('label', 'collab-row');
    const box = el('input');
    box.type = 'checkbox';
    box.checked = linked(n.data.id, m.data.id);
    box.addEventListener('change', () => {
      if (box.checked) addLink(n, m);
      else {
        links = links.filter((l) => !((l.a === n.data.id && l.b === m.data.id) || (l.a === m.data.id && l.b === n.data.id)));
        renderLinks();
        save();
      }
    });
    row.append(box, el('span', 'collab-name', `@${m.data.name}`), el('span', 'collab-meta', `${LABELS[m.data.command] ?? m.data.command}, ${basename(m.data.cwd)}`));
    return row;
  });
  const pick = el('button', 'collab-pick', tr('ui.collab.pick'));
  pick.addEventListener('click', () => { closeCollab(); startLinkMode(n); });
  $('collab-pop').replaceChildren(
    el('div', 'collab-title', tr('ui.collab.title', { name: n.data.name })),
    ...(list.length ? list : [el('p', 'collab-none', tr('ui.collab.empty'))]),
    pick,
  );
}
addEventListener('pointerdown', (e) => { if (collabFor && !e.target.closest('#collab-pop, .link-state')) closeCollab(); }, true);
addEventListener('keydown', (e) => { if (e.key === 'Escape' && collabFor) closeCollab(); });

function startLink(e, n) {
  e.stopPropagation();
  const r = viewport.getBoundingClientRect();
  const toBoard = (ev) => ({ x: (ev.clientX - r.left - view.x) / view.scale, y: (ev.clientY - r.top - view.y) / view.scale });
  let last = { clientX: e.clientX, clientY: e.clientY };
  drag(e, (dx, dy) => {
    last = { clientX: last.clientX + dx, clientY: last.clientY + dy };
    renderLinks({ from: portOf(n), to: toBoard(last) });
  }, () => {
    addLink(n, nodeOfEl.get(document.elementFromPoint(last.clientX, last.clientY)?.closest('.node')));
    renderLinks();
  });
}

function addLink(a, b) {
  if (!a || !b || a === b) return;
  if (links.some((l) => (l.a === a.data.id && l.b === b.data.id) || (l.b === a.data.id && l.a === b.data.id))) return;
  links.push({ a: a.data.id, b: b.data.id });
  renderLinks();
  save();
}

// 협업 목록의 [보드에서 눌러 고르기] → 상대 세션을 누르면 연결. Esc·빈 곳 클릭으로 취소.
let linkFrom = null;
function startLinkMode(n) {
  endLinkMode();
  linkFrom = n;
  n.el.classList.add('link-source');
  document.body.classList.add('linking');
  $('link-hint').hidden = false;
}
function endLinkMode() {
  linkFrom?.el.classList.remove('link-source');
  linkFrom = null;
  document.body.classList.remove('linking');
  $('link-hint').hidden = true;
}

// 메인 프로세스(MCP 요청 처리)가 쓸 세션 목록. 권한을 묻는 중인 세션은 입력창이 아니라 권한 창이 떠 있으니 일하는 중으로 알린다.
// 보내기 바의 대상 목록도 같은 시점에 갱신한다(사이드바가 닫혀 있어도).
function syncRoster() {
  renderCastTargets();
  const roster = [...nodes.values()].map((n) => ({
    id: n.data.id,
    name: n.data.name,
    agent: LABELS[n.data.command] ?? n.data.command,
    command: n.data.command,
    folder: n.data.cwd || '홈 폴더',
    state: n.exited ? 'exited' : n.state === 'waiting' && n.waitKind === 'permission' ? 'working' : effectiveState(n) ?? 'idle',
  }));
  api.setRoster(roster, links);
}

api.onCallStart((c) => { activeCalls.set(c.callId, c); renderLinks(); critterMeet(c); });
api.onCallEnd((id) => { const c = activeCalls.get(id); activeCalls.delete(id); renderLinks(); if (c) critterMeet(c, true); });

// 세션 이름 바꾸기: 헤더 이름 더블클릭 → 입력칸. Enter 저장, Esc 취소. 다른 세션과 같은 이름은 안 된다.
function renameSession(n) {
  const span = n.el.querySelector('.where');
  const input = el('input', 'rename');
  input.value = n.data.name;
  input.maxLength = 50;
  input.spellcheck = false;
  span.replaceWith(input);
  input.focus();
  input.select();
  let done = false;
  const finish = (keep) => {
    if (done) return;
    const v = input.value.trim().replace(/^@+/, '').replace(/\s+/g, ' ');
    const dup = [...nodes.values()].some((m) => m !== n && m.data.name.toLowerCase() === v.toLowerCase());
    if (keep && v && dup) {
      input.classList.add('bad');
      input.title = tr('ui.rename.dup');
      return false;
    }
    done = true;
    if (keep && v && v !== n.data.name) {
      n.data.name = v;
      rememberName(n);
      save();
    }
    span.textContent = n.data.name;
    input.replaceWith(span);
    paintLinkStates();
    return true;
  };
  input.addEventListener('pointerdown', (e) => e.stopPropagation()); // 헤더 끌기로 가지 않게
  input.addEventListener('input', () => input.classList.remove('bad'));
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') finish(true);
    if (e.key === 'Escape') finish(false);
  });
  input.addEventListener('blur', () => { if (finish(true) === false) finish(false); });
}

// 바꾼 세션 이름을 대화 id 로 기억한다. 세션 가져오기 목록에서 그 이름으로 보이고 찾아진다.
let sessNames = {};
try { sessNames = JSON.parse(pref.get('sessNames', '{}')); } catch {}
const nameOfSession = (agent, id) => sessNames[`${agent}:${id}`];
function rememberName(n) {
  if (!n.data.sessionId) return;
  sessNames[`${n.data.command}:${n.data.sessionId}`] = n.data.name;
  pref.set('sessNames', JSON.stringify(sessNames));
}

// 에이전트가 부를 세션 이름. 폴더 이름을 쓰고 겹치면 뒤에 번호를 붙인다.
function uniqueName(base) {
  const taken = new Set([...nodes.values()].map((n) => n.data.name));
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base} ${i}`)) return `${base} ${i}`;
}

// onEnd(done): done = 정상 pointerup 이면 true, 취소(pointercancel·창 blur)면 false. noSave = 저장할 데이터가 없는 끌기.
function drag(e, onMove, onEnd, noSave) {
  e.preventDefault();
  document.body.classList.add('dragging'); // 끄는 동안 문서 카드 iframe 이 포인터를 가로채지 않게
  let lx = e.clientX, ly = e.clientY;
  const move = (ev) => { onMove(ev.clientX - lx, ev.clientY - ly, ev); lx = ev.clientX; ly = ev.clientY; };
  // pointercancel(터치)·창 blur(포커스를 잃으면 pointerup 이 안 온다)로 끝나도 같이 정리해 body.dragging·리스너가 남지 않게
  const up = (ev) => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); removeEventListener('blur', up);
    document.body.classList.remove('dragging');
    onEnd?.(ev?.type === 'pointerup');
    if (!noSave) save();
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
  addEventListener('blur', up);
}

// 크기 조절 한 걸음(보드 좌표). 왼쪽·위로 늘리면 위치도 같이 옮겨 반대편이 제자리에 있게 한다.
function resizeBy(data, d, dx, dy, minW, minH) {
  if (d.includes('e')) data.w = Math.max(minW, data.w + dx);
  if (d.includes('s')) data.h = Math.max(minH, data.h + dy);
  if (d.includes('w')) { const w = Math.max(minW, data.w - dx); data.x += data.w - w; data.w = w; }
  if (d.includes('n')) { const h = Math.max(minH, data.h - dy); data.y += data.h - h; data.h = h; }
}

// 세션 창 마그넷: 다른 창의 가장자리에서 화면 기준 14px 안이면 붙인다.
// 가로: 왼쪽끼리·오른쪽끼리 맞추기, 옆에 SNAP_GAP 띄워 붙이기 / 세로도 같은 방식.
const SNAP_GAP = 16;
function snapTo(n, x, y) {
  const t = 14 / view.scale;
  const { w } = n.data, h = n.data.h + rackH(n); // 끄는 노드의 카드 줄도 다른 창에 겹치지 않게
  let bx = null, by = null;
  for (const m of [...nodes.values(), ...cards.values()]) {
    if (m === n) continue;
    const o = m.data, oR = o.x + o.w, oB = bottomEdge(m);
    // 세로로 겹치거나 가까운 창만 가로로 붙이고, 가로로 겹치거나 가까운 창만 세로로 붙인다
    const nearY = y < oB + t + SNAP_GAP && y + h > o.y - t - SNAP_GAP;
    const nearX = x < oR + t + SNAP_GAP && x + w > o.x - t - SNAP_GAP;
    if (nearY) for (const cx of [oR + SNAP_GAP, o.x - w - SNAP_GAP, o.x, oR - w]) {
      if (Math.abs(cx - x) < t && (bx == null || Math.abs(cx - x) < Math.abs(bx - x))) bx = cx;
    }
    if (nearX) for (const cy of [oB + SNAP_GAP, o.y - h - SNAP_GAP, o.y, oB - h]) {
      if (Math.abs(cy - y) < t && (by == null || Math.abs(cy - y) < Math.abs(by - y))) by = cy;
    }
  }
  return { x: bx ?? x, y: by ?? y };
}

function place(n) {
  const { x, y, w, h } = n.data;
  Object.assign(n.el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
  // 크기 조절 중 마우스 이동마다 맞추지 않고 한 프레임에 한 번만
  if (!n.fitPending) {
    n.fitPending = true;
    requestAnimationFrame(() => { n.fitPending = false; n.fit.fit(); });
  }
  if (n.rack) {
    const cx = w / 2, d = `M${cx} 4 L${cx} ${RACK_GAP - 4}`;
    n.el.querySelectorAll('.wire path').forEach((p) => p.setAttribute('d', d));
    for (const [cls, cy] of [['.plug-a', 4], ['.plug-b', RACK_GAP - 4]]) {
      const plug = n.el.querySelector(cls);
      plug.setAttribute('cx', cx);
      plug.setAttribute('cy', cy);
    }
  }
  if (links.some((l) => l.a === n.data.id || l.b === n.data.id)) renderLinks();
  renderGroups();
}

let focused = null;
// 겹친 프로젝트: 세션(또는 이름표)을 누르면 그 프로젝트 세션 전체를 맨 위로, 이름표·모두 닫기는 그 바로 위로.
// 자기 세션 캐릭터에는 안 가리고, 더 앞에 올라온 프로젝트 세션에는 가려진다(엉뚱한 프로젝트를 닫지 않게).
const groupZ = new Map(); // 프로젝트 key -> 이름표·모두 닫기 z-index
const tagsOf = new Map(); // 프로젝트 key -> [이름표, 모두 닫기] (renderGroups 가 채움)
function raiseGroup(key, top) {
  // 프로젝트 안 쌓임 순서는 지금 순서 그대로 올린다(nodes 순서로 다시 매기면 1·2·3 이 섞인다)
  const zOf = (m) => Number(m.el.style.zIndex) || 0;
  const mine = [...nodes.values()].filter((m) => m !== top && projectOf(m).key === key).sort((a, b) => zOf(a) - zOf(b));
  for (const m of mine) m.el.style.zIndex = ++topZ;
  if (top) top.el.style.zIndex = ++topZ;
  groupZ.set(key, ++topZ);
  for (const t of tagsOf.get(key) ?? []) t.style.zIndex = topZ;
}
function setFocused(n) {
  raiseGroup(projectOf(n).key, n);
  // 나를 기다리던 세션을 열어 보면 확인한 것으로 친다
  if (n.state === 'waiting') setState(n, n.waitKind === 'permission' ? 'working' : 'idle');
  // 트리 맞추기는 여기서 하지 않는다 — insertPaths 등이 부르면 사이드바에서 펴 둔 다른 프로젝트 트리가 바뀐다.
  // 사용자가 카드를 직접 누를 때(addNode pointerdown)와 enterSession·focusNode 에서만 syncFilesTo 를 부른다.
  if (focused === n) return;
  focused?.el.classList.remove('focused');
  focused = n;
  n.el.classList.add('focused');
}
// 파일 패널이 열려 있으면 그 세션의 프로젝트 트리로 바꾼다
function syncFilesTo(n) {
  if (!$('files-panel').hidden && n.data.cwd && !(fx.root && samePath(n.data.cwd, fx.root))) openFiles(n.data.cwd);
}

// --- 세션 상태: 빨강 = 일하는 중, 노랑 = 나를 기다림(답 옴·권한 요청), 초록 = 대기 ---

function effectiveState(n) {
  if (n.exited || (!n.state && !isBusy(n))) return null;
  if (n.state === 'waiting') return 'waiting';
  if (n.state === 'working' || isBusy(n)) return 'working';
  return 'idle';
}

function paintState(n) {
  const s = effectiveState(n);
  n.el.classList.remove('st-working', 'st-waiting', 'st-idle');
  if (s) n.el.classList.add(`st-${s}`);
  s === 'working' ? wander(n) : stopWander(n);
  paintCritter(n);
  renderInbox();
  renderSidebar();
  drawMinimap();
  syncRoster();
}

// --- 새 응답 미니 창: 나를 기다리는(노랑) 세션 목록. 누르면 그 세션으로 가고 목록에서 빠진다 ---
// 답변 미리보기 한 줄: 제목(#) 줄은 건너뛰고 본문 첫 줄. 본문이 없으면 제목이라도.
const firstLine = (t) => {
  const lines = (t || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const pick = lines.find((l) => !l.startsWith('#')) ?? lines[0] ?? '';
  return pick.replace(/[#*`>|]/g, '').replace(/^[-\d.]+\s+/, '').trim();
};
// 한 줄 = [AI 로고 타일] 세션 이름 · 시간. 최신이 위. 올리면 잠깐 이동, 누르면 이동.
function inboxItem(n) {
  const li = el('li', n.waitKind === 'permission' ? 'perm' : null);
  const tile = el('span', 'sess st-waiting');
  tile.innerHTML = `<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">${glyphOf(n.data.command)}</svg><i></i>`;
  li.append(tile, el('span', 'ib-name', n.data.name), el('span', 'ib-time', n.waitAt ? ago(n.waitAt) : ''));
  // 줄 툴팁은 응답 내용만. 미리보기(peek)는 [이동] 버튼에 올렸을 때만(사용자 요청 — 줄 호버로 보드가 움직이지 않게)
  li.title = `${tr(n.waitKind === 'permission' ? 'ui.inbox.perm' : 'ui.inbox.reply')}${n.waitText ? `: ${n.waitText}` : ''}`;
  li.addEventListener('click', () => enterSession(n));
  // [이동] = 줄 클릭과 같다. [취소] = 가지 않고 확인한 것으로만 친다(목록·테두리·카운트가 같이 정리, 새 응답이 오면 다시 뜬다)
  const acts = el('span', 'ib-acts');
  const btn = (cls, label, fn) => { const b = el('button', cls, label); b.addEventListener('click', (e) => { e.stopPropagation(); fn(); }); return b; };
  const go = btn('ib-go', tr('ui.inbox.go'), () => enterSession(n));
  go.title = tr('ui.inbox.goTitle');
  go.addEventListener('pointerenter', () => peekAt(n));
  go.addEventListener('pointerleave', endPeek);
  acts.append(go, btn('ib-dismiss', tr('ui.inbox.dismiss'), () => dismissWait(n)));
  li.append(acts);
  return li;
}
// 확인 처리만(setFocused 의 확인과 같은 상태 변화) — 보드 이동·포커스는 하지 않는다
function dismissWait(n) {
  endPeek();
  if (n.state === 'waiting') setState(n, n.waitKind === 'permission' ? 'working' : 'idle');
}
// 칩에 마우스만 올리면 보드 화면을 그 세션 입력칸 줄이 화면 2/3 높이에 오게 100% 로 옮긴다(위로 답변이 보이게).
// 확인 처리·포커스는 하지 않는다. 칩 줄을 벗어나면 원래 보던 화면으로 돌아간다.
let peekFrom = null;
// 입력칸 줄의 보드 y 좌표: 커서가 입력칸 표시(Claude ❯ / Codex ›) 줄에 있으면 그 줄,
// 아니면 화면에 보이는 줄 중 아래에서부터 그 표시로 시작하는 줄, 없으면 커서 줄.
// Claude 는 › 를 보지 않는다 — "› Message from @서브에이전트" 같은 대화 줄을 입력칸으로 잘못 잡는다.
function promptY(n) {
  const t = n.term, b = t.buffer.active;
  t.scrollToBottom(); // 위로 스크롤해 둔 터미널이면 입력칸이 화면 밖에 있다
  const mark = n.data.command === 'claude' ? /^\s*❯/ : /^\s*[❯›]/;
  const isPrompt = (i) => mark.test(b.getLine(b.viewportY + i)?.translateToString(true) ?? '');
  let row = b.cursorY;
  if (!isPrompt(row)) for (let i = t.rows - 1; i >= 0; i--) if (isPrompt(i)) { row = i; break; }
  const cell = t._core._renderService.dimensions.css.cell.height;
  const top = (t.element.getBoundingClientRect().top - n.el.getBoundingClientRect().top) / view.scale;
  return n.data.y + top + (row + 0.5) * cell;
}
function peekAt(n) {
  peekFrom ??= { ...view };
  if (docActive) $('docs').hidden = true; // 파일 화면을 보는 중이면 잠깐 보드를 보여 준다
  const py = promptY(n); // 배율을 바꾸기 전에 잰다
  const vw = viewport.clientWidth, vh = viewport.clientHeight;
  view.scale = 1;
  view.x = vw / 2 - (n.data.x + n.data.w / 2);
  view.y = vh * 0.66 - py;
  applyView();
}
// 그 세션으로 들어간다: 입력칸이 보이게 옮기고(peekAt 과 같은 자리) 확인 처리 + 입력 포커스
function enterSession(n) {
  if (docActive) showDoc(null);
  peekAt(n);
  peekFrom = null;
  save();
  syncFilesTo(n); // 이미 고른 세션이어도 트리가 다른 폴더로 바뀌어 있을 수 있어 직접 맞춘다
  setFocused(n);
  n.term.focus();
}
function endPeek() {
  if (!peekFrom) return;
  if (docActive) $('docs').hidden = false;
  Object.assign(view, peekFrom);
  peekFrom = null;
  applyView();
}
function renderInbox() {
  const list = [...nodes.values()].filter((n) => effectiveState(n) === 'waiting').sort((a, b) => (b.waitAt || 0) - (a.waitAt || 0));
  $('inbox').hidden = !list.length;
  $('inbox-count').textContent = list.length;
  $('inbox-list').replaceChildren(...list.map(inboxItem));
}
$('inbox').addEventListener('pointerleave', endPeek);
// 사이드바: 로고 타일 밖으로 나가면 원래 화면으로 (목록이 다시 그려져도 되게 위임으로 본다)
$('side-list').addEventListener('pointerover', (e) => { if (!e.target.closest('.sess')) endPeek(); });
$('side-list').addEventListener('pointerleave', endPeek);
setInterval(() => { if (!$('inbox').hidden) renderInbox(); }, 60000); // "n분 전" 갱신

function setState(n, state, waitKind) {
  n.state = state;
  n.waitKind = waitKind;
  paintState(n);
}

// 처음 신뢰한 폴더는 그 순간 ~/.claude.json 에 등록된다. 목록에 없는 폴더의 세션이 움직이면 사이드바 목록을 다시 읽는다.
let foldersTimer = 0;
function onHook(n, e) {
  if (!n.foldersChecked && n.data.cwd && !folders.some((f) => samePath(f.path, n.data.cwd))) {
    n.foldersChecked = true; // 목록 읽기는 git 상태까지 보느라 무거워 세션마다 한 번만
    clearTimeout(foldersTimer);
    foldersTimer = setTimeout(refreshFolders, 1500);
  }
  // /clear 등으로 세션이 바뀌면 이어하기 대상도 바꾼다
  if (!e.agent_id && e.session_id && e.session_id !== n.data.sessionId) {
    const named = nameOfSession(n.data.command, n.data.sessionId);
    n.data.sessionId = e.session_id;
    if (named) rememberName(n);
    save();
  }
  switch (e.hook_event_name) {
    case 'SessionStart': setState(n, 'idle'); break;
    case 'UserPromptSubmit': setState(n, 'working'); break;
    case 'PreToolUse': if (!e.agent_id && n.state !== 'working') setState(n, 'working'); break;
    case 'Notification':
      n.waitAt = Date.now();
      n.waitText = e.message || tr('ui.inbox.asking');
      setState(n, 'waiting', 'permission');
      break;
    case 'Stop':
      n.waitAt = Date.now();
      n.waitText = firstLine(e.last_assistant_message);
      setState(n, focused === n && document.hasFocus() ? 'idle' : 'waiting', 'reply');
      if (!n.waitText && e.transcript_path) api.readTranscript(e.transcript_path).then((t) => {
        n.waitText = firstLine(t?.findLast?.((x) => x.role === 'assistant')?.text);
        renderInbox();
      });
      break;
    case 'Usage':
      if (!e.usage) return;
      n.data.usage = e.usage;
      renderTokens(n);
      save();
      return;
  }
  onAgentEvent(n, e);
}

const fmtTokens = (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}k` : String(v));
function renderTokens(n) {
  const u = n.data.usage;
  const t = n.el.querySelector('.tokens');
  if (!u) return (t.textContent = '');
  t.textContent = tr('ui.tokens.total', { n: fmtTokens(u.input + u.output + u.cacheRead + u.cacheWrite) });
  t.title = tr('ui.tokens.detail', { input: fmtTokens(u.input), output: fmtTokens(u.output), cr: fmtTokens(u.cacheRead), cw: fmtTokens(u.cacheWrite) });
}

