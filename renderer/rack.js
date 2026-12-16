// --- 서브 에이전트 랙 (Claude Code 훅 이벤트) ---

const sameAgent = (a, b) => String(a).replace(/^agent-/, '') === String(b).replace(/^agent-/, '');

function elapsed(a) {
  const s = Math.floor(((a.end ?? Date.now()) - a.start) / 1000);
  return s < 60 ? tr('ui.time.sec', { s }) : tr('ui.time.minSec', { m: Math.floor(s / 60), s: s % 60 });
}

function finish(a, status, result, stats) {
  if (a.status === 'running') {
    a.status = status;
    a.end = Date.now();
  }
  a.result ??= result;
  if (stats?.totalToolUseCount != null) a.tools = stats.totalToolUseCount;
}

// 서브 에이전트 transcript 위치 = 부모 transcript 이름의 폴더/subagents/agent-{id}.jsonl
function transcriptOf(e) {
  if (!e.transcript_path || !e.agent_id) return undefined;
  if (/[\\/]subagents[\\/]/.test(e.transcript_path)) return e.transcript_path;
  const sep = e.transcript_path.includes('\\') ? '\\' : '/'; // Windows \, 맥·리눅스 /
  return `${e.transcript_path.replace(/\.jsonl$/, '')}${sep}subagents${sep}agent-${String(e.agent_id).replace(/^agent-/, '')}.jsonl`;
}

// X = 상태와 관계없이 카드를 바로 지운다. 살아 있으면 멈추게도 한다(main 은 다음 도구 호출에서 막는다 — 이미 죽었으면 그 호출이 영영 안 와 카드가 남던 문제).
// 지운 카드는 세션 수명 동안 기억해 늦게 오는 훅 이벤트가 다시 만들지 않게 한다.
function stopOrRemove(n, a) {
  if (a.status === 'running' && a.agentId) api.stopAgent(a.agentId);
  const d = (n.dismissed ??= { keys: new Set(), ids: new Set(), unlinked: [] });
  d.keys.add(a.key);
  if (a.agentId) d.ids.add(a.agentId);
  else if (a.status === 'running') d.unlinked.push({ key: a.key, type: a.type, start: a.start }); // 나중에 올 SubagentStart 를 이 카드 몫으로 먹는다
  n.agents.delete(a.key);
  a.card = null; // 읽던 기록(2초 주기·진행 중 읽기)이 이 카드에 더 손대지 않게
  renderRack(n);
}

// 서브 에이전트 카드: 세션 창 바로 아래에 가로로 늘어선다. 카드 하나 = 그 서브 에이전트의 대화 기록(읽기 전용).
// 서브 에이전트는 부모 claude 안에서 돌아 붙을 터미널이 없어, 기록 파일을 일하는 동안 2초마다 다시 읽어 이어 보여 준다.
// 도구 호출·결과는 눌러서 전체를 펼친다. 카드가 많으면 줄 안에서 가로로 스크롤.
// 카드 크기는 세션 창처럼 테두리·모서리 어디서든 끌어서 바꾼다. 마지막으로 바꾼 크기를 새 카드의 기본 크기로 기억한다.
const cardSize = { w: Number(pref.get('cardW', '460')) || 460, h: Number(pref.get('cardH', '470')) || 470 };
const CARD_MIN_W = 300, CARD_MIN_H = 160;
const cardResize = new ResizeObserver(() => renderGroups()); // 카드 줄 높이가 바뀌면 프로젝트 테두리도 따라간다
function resizableCard(box) {
  box.insertAdjacentHTML('beforeend', ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].map((d) => `<div class="crz crz-${d}" data-dir="${d}"></div>`).join(''));
  for (const h of box.querySelectorAll('.crz')) h.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    const d = h.dataset.dir;
    let w = box.offsetWidth - 2, hh = box.offsetHeight - 2; // 테두리 1px 씩 뺀 내용 크기
    drag(e, (dx, dy) => {
      dx /= view.scale;
      dy /= view.scale;
      // 카드는 줄 안에 차례로 놓여 위치가 없다 → 왼쪽·위 가장자리도 크기만 바꾼다
      if (d.includes('e')) w += dx;
      if (d.includes('w')) w -= dx;
      if (d.includes('s')) hh += dy;
      if (d.includes('n')) hh -= dy;
      cardSize.w = Math.max(CARD_MIN_W, Math.round(w));
      cardSize.h = Math.max(CARD_MIN_H, Math.round(hh));
      Object.assign(box.style, { width: `${cardSize.w}px`, height: `${cardSize.h}px` });
    }, () => {
      pref.set('cardW', String(cardSize.w));
      pref.set('cardH', String(cardSize.h));
    });
  });
}
// 보기 모드: 자세히(카드마다 대화 기록) / 간략히(한 줄씩 이름·상태·시간만). 모든 세션에 같이 적용.
let rackBrief = pref.get('rackBrief', '0') === '1';
document.body.classList.toggle('rack-brief', rackBrief);
function setRackBrief(on) {
  rackBrief = on;
  pref.set('rackBrief', on ? '1' : '0');
  document.body.classList.toggle('rack-brief', on);
  for (const n of nodes.values()) {
    if (!n.rack) continue;
    renderRack(n);
    if (!on) for (const a of n.agents.values()) if (a.card) { a.card.loaded = false; a.card.final = false; loadCard(a.card); }
  }
  renderGroups();
}

function agentCard(n, a) {
  const box = el('section', 'agent-card');
  Object.assign(box.style, { width: `${cardSize.w}px`, height: `${cardSize.h}px` });
  box.innerHTML = '<div class="ac-head"><i class="led"></i><div class="ac-titles"><span class="ac-title"></span><span class="ac-meta"></span></div><span class="sub-time"></span><button class="sub-x">×</button></div><div class="ac-list"></div>';
  const c = { el: box, list: box.querySelector('.ac-list'), a, n, open: new Set() };
  a.timeEl = box.querySelector('.sub-time');
  // 본문에서 끌어 고른 글자는 터미널처럼 바로 클립보드로
  c.list.addEventListener('mouseup', () => setTimeout(() => {
    const sel = getSelection(), text = sel.toString();
    if (!text || !c.list.contains(sel.anchorNode) || !c.list.contains(sel.focusNode)) return;
    api.copy(text);
    toast(tr('ui.toast.copied'), 'copy');
  }));
  box.querySelector('.sub-x').addEventListener('click', () => stopOrRemove(n, a));
  // 간략히 보기에서 카드를 누르면 자세히 보기로
  box.querySelector('.ac-head').addEventListener('click', (e) => { if (rackBrief && !e.target.closest('button')) setRackBrief(false); });
  resizableCard(box);
  cardResize.observe(box);
  return c;
}

function renderCardHead(c) {
  const { a, el: box } = c;
  box.className = `agent-card ${a.status}`;
  box.querySelector('.ac-title').textContent = a.description;
  box.querySelector('.ac-meta').textContent = `${a.type}, ${a.status === 'running'
    ? (a.lastTool ? tr('ui.agent.toolsNow', { n: a.tools, tool: a.lastTool }) : tr('ui.agent.tools', { n: a.tools }))
    : `${STATUS[a.status]}, ${tr('ui.agent.tools', { n: a.tools })}`}`;
  a.timeEl.textContent = elapsed(a);
  const x = box.querySelector('.sub-x');
  x.title = tr(a.status === 'running' && a.agentId ? 'ui.agent.stop' : 'ui.agent.clear');
  x.setAttribute('aria-label', x.title);
}

// 사용자가 중단(Esc·도구 권한 거부)하면 SubagentStop·PostToolUse 가 안 온다 → 기록 마지막 줄로 끝을 판정한다
// 판정은 await 뒤에 하므로 그 사이 카드가 지워졌거나 이미 끝났으면 건너뛴다
const lastIsInterrupt = (msgs) => { const m = msgs?.at(-1); return m?.role === 'user' && !!m.text?.startsWith('[Request interrupted by user'); };
function stopIfInterrupted(c, hit) {
  if (!hit || nodes.get(c.n.data.id) !== c.n || c.a.card !== c || c.a.status !== 'running') return;
  finish(c.a, 'stopped');
  renderRack(c.n);
}

// 2초 주기와 보기 전환이 겹쳐도 카드마다 한 번에 하나만 읽는다(큰 기록을 겹쳐 받지 않게)
async function loadCard(c) {
  if (c.busy) return;
  c.busy = true;
  try { await drawCard(c); } finally { c.busy = false; }
}

async function drawCard(c) {
  const { a, list } = c;
  if (!list.clientHeight) { // 간략히 보기(기록 숨김)에선 그리지 않고 파일 끝만 읽어 중단만 판정한다. 자세히로 돌아오면 다시 읽는다
    if (a.status === 'running' && a.transcript) stopIfInterrupted(c, await api.agentInterrupted(a.transcript).catch(() => false));
    return;
  }
  const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
  const src = a.transcript;
  // 기록 파일 위치를 모르거나 못 읽으면(~/.claude/projects 밖 등) 프롬프트(와 결과)만.
  // 이미 기록을 그렸으면 그대로 두고 다음 주기에 다시 읽는다
  let msgs = src ? await api.readTranscript(src).catch(() => null) : null;
  if (a.card !== c) return;
  const real = !!msgs;
  if (!real && src && c.shownSrc) return;
  if (!real) msgs = [{ role: 'user', text: a.prompt }, ...(a.result ? [{ role: 'assistant', text: a.result }] : [])];
  if (real) stopIfInterrupted(c, lastIsInterrupt(msgs));
  if (a.status !== 'running') c.final = true; // 끝난 뒤 한 번 더 읽고 멈춘다(기록 위치가 바뀌면 다시 읽는다). 대체 표시도 멈춘다 — 못 읽는 경로를 2초마다 부르지 않게
  c.src = src;
  const key = real ? src : null; // 대체 표시는 null → 나중에 기록이 읽히면 덧붙이지 않고 새로 그린다
  // 기록은 뒤에만 붙는다 → 늘어난 항목만 덧붙여 읽던 자리·선택을 지킨다. 줄었거나(앞이 잘림) 출처가 바뀌면 새로 그린다.
  // 300개 상한(main slice(-300))에 닿으면 길이가 같아도 앞이 밀린다 → 마지막 항목까지 같아야 그대로 둔다
  const last = JSON.stringify(msgs.at(-1));
  if (c.shownSrc === key && c.shown === msgs.length && c.last === last) return;
  const same = c.shown && c.shownSrc === key && msgs.length > c.shown && msgs.length < 300;
  const from = same ? c.shown : 0;
  const items = msgs.slice(from).map((m, k) => {
    const i = from + k;
    const item = el('div', `msg ${m.role}${m.error ? ' error' : ''}${c.open.has(i) ? ' open' : ''}`);
    if (m.role === 'tool') item.append(el('span', 'msg-tool', m.name));
    item.append(el('div', 'msg-text', m.text));
    if (m.role === 'tool' || m.role === 'result') {
      item.title = tr('ui.agent.expand');
      item.addEventListener('click', () => getSelection().isCollapsed && (item.classList.toggle('open') ? c.open.add(i) : c.open.delete(i)));
    }
    return item;
  });
  if (same) list.append(...items);
  else list.replaceChildren(...items);
  c.shown = msgs.length;
  c.shownSrc = key;
  c.last = last;
  if (atBottom || !c.loaded) list.scrollTop = list.scrollHeight;
  c.loaded = true;
}
const dropCard = (card) => { cardResize.unobserve(card); card.remove(); };
const KEEP_DONE = 10; // 세션마다 남길 끝난 카드 수. 기록 DOM 이 끝없이 쌓이지 않게 오래된(end 기준) 것부터 지운다

function renderRack(n) {
  [...n.agents.values()].filter((a) => a.status !== 'running').sort((x, y) => (y.end ?? 0) - (x.end ?? 0) || y.start - x.start).slice(KEEP_DONE).forEach((a) => n.agents.delete(a.key));
  const list = [...n.agents.values()];
  if (!list.length) { // 카드를 다 지우면 카드 줄과 케이블도 걷는다
    n.el.querySelector('.wire')?.remove();
    n.rack?.querySelectorAll('.agent-card').forEach((card) => cardResize.unobserve(card));
    n.rack?.remove();
    n.rack = null;
    n.el.classList.remove('busy');
    place(n);
    paintState(n);
    return;
  }
  if (!n.rack) {
    n.el.insertAdjacentHTML('beforeend',
      '<svg class="wire"><path class="cable"/><path class="pulse"/><circle class="plug plug-a" r="5"/><circle class="plug plug-b" r="5"/></svg>'
      + `<section class="rack"><div class="rack-head"><span class="rack-title">${tr('ui.rack.title')}</span><span class="rack-count"></span><button class="rack-mode" role="switch">${tr('ui.rack.brief')}<i></i></button><button class="rack-clear">${tr('ui.rack.clear')}</button></div><div class="rack-list"></div></section>`);
    n.rack = n.el.querySelector('.rack');
    n.rack.querySelector('.rack-mode').addEventListener('click', () => setRackBrief(!rackBrief));
    n.rack.querySelector('.rack-clear').addEventListener('click', () => {
      for (const [key, a] of n.agents) if (a.status !== 'running') n.agents.delete(key);
      renderRack(n);
    });
    place(n);
  }
  const running = list.filter((a) => a.status === 'running').length;
  n.rack.querySelector('.rack-count').textContent = running ? tr('ui.rack.running', { n: running }) : tr('ui.rack.done', { n: list.length });
  n.rack.querySelector('.rack-mode').setAttribute('aria-checked', rackBrief);
  n.el.classList.toggle('busy', running > 0);
  const row = n.rack.querySelector('.rack-list');
  for (const a of list) {
    if (a.card) continue;
    a.card = agentCard(n, a);
    row.append(a.card.el);
    loadCard(a.card);
  }
  const keep = new Set(list.map((a) => a.card.el));
  for (const card of [...row.children]) if (!keep.has(card)) dropCard(card);
  for (const a of list) renderCardHead(a.card);
  paintState(n);
}

setInterval(() => {
  for (const n of nodes.values()) {
    for (const a of n.agents?.values() ?? []) if (a.card && (a.status === 'running' || !a.card.final || a.card.src !== a.transcript)) loadCard(a.card);
  }
}, 2000);

function onAgentEvent(n, e) {
  const agents = (n.agents ??= new Map());
  const byAgentId = (id) => [...agents.values()].find((a) => a.agentId && sameAgent(a.agentId, id));
  // X 로 지운 카드: 같은 tool_use_id·agent_id 의 늦은 이벤트는 버린다(카드를 되살리지 않게)
  const d = n.dismissed;
  // 지운 카드의 Agent 도구가 끝났으면(권한 거부 등으로 SubagentStart 없이 끝나는 경우 포함) 그 카드 몫 SubagentStart 는 더 안 온다
  if (d && e.tool_use_id && d.keys.has(e.tool_use_id) && /^PostToolUse(Failure)?$/.test(e.hook_event_name)) {
    d.unlinked = d.unlinked.filter((u) => u.key !== e.tool_use_id);
    if (e.tool_response?.agentId) d.ids.add(e.tool_response.agentId);
  }
  if (d && ((e.tool_use_id && d.keys.has(e.tool_use_id)) || (e.agent_id && [...d.ids].some((id) => sameAgent(id, e.agent_id))))) return;
  switch (e.hook_event_name) {
    case 'PreToolUse': {
      if (e.tool_name === 'Agent') {
        const input = e.tool_input || {};
        agents.set(e.tool_use_id, {
          key: e.tool_use_id,
          description: input.description || tr('ui.agent.noDesc'),
          type: input.subagent_type || 'general-purpose',
          prompt: input.prompt || '',
          status: 'running',
          start: Date.now(),
          tools: 0,
          bg: !!input.run_in_background,
        });
      } else if (e.agent_id && e.tool_name !== 'SubagentHandback') {
        const a = byAgentId(e.agent_id);
        if (!a) return;
        a.tools++;
        a.lastTool = e.tool_name;
        a.transcript ??= transcriptOf(e);
      } else return;
      break;
    }
    case 'SubagentStart': {
      if (byAgentId(e.agent_id)) return;
      // shortcut: SubagentStart 엔 tool_use_id 가 없어 같은 타입의 가장 오래된 미연결 카드에 붙인다. 같은 타입을 병렬로 띄우면 카드가 뒤바뀔 수 있다.
      const a = [...agents.values()].find((x) => x.status === 'running' && !x.agentId && x.type === e.agent_type);
      // 연결 전에 지운 같은 타입 카드가 이 카드보다 먼저 떴으면 이 SubagentStart 는 그 카드 몫 — 지운 것으로 기억하고 버린다
      const gone = d?.unlinked.findIndex((u) => u.type === e.agent_type && (!a || u.start <= a.start)) ?? -1;
      if (gone >= 0) { d.unlinked.splice(gone, 1); d.ids.add(e.agent_id); return; }
      if (!a) return;
      a.agentId = e.agent_id;
      a.transcript ??= transcriptOf(e);
      break;
    }
    case 'SubagentStop': {
      const a = byAgentId(e.agent_id);
      if (!a) return;
      a.transcript = e.agent_transcript_path || a.transcript;
      finish(a, 'done', e.last_assistant_message);
      break;
    }
    case 'PostToolUse': {
      const a = agents.get(e.tool_use_id);
      if (!a) return;
      const r = e.tool_response || {};
      a.agentId ??= r.agentId;
      // 백그라운드 실행은 async_launched 로 바로 돌아온다 — 완료는 SubagentStop 이 알려준다.
      if (r.status === 'completed') finish(a, 'done', (r.content || []).map((c) => c.text).join('\n'), r);
      break;
    }
    case 'PostToolUseFailure': {
      const a = agents.get(e.tool_use_id);
      if (!a) return;
      finish(a, 'error', e.error);
      break;
    }
    // 중단(Esc·Request interrupted)되면 포그라운드 서브 에이전트는 PostToolUse·SubagentStop 없이 끝난다.
    // 포그라운드는 부모 턴보다 오래 못 사니 부모 턴이 끝나거나 새 프롬프트가 오면 남은 카드를 닫는다.
    case 'Stop':
    case 'UserPromptSubmit': {
      if (e.agent_id) return;
      if (d) d.unlinked.length = 0; // 턴이 끝났으면 연결 못 한 채 지운 카드의 SubagentStart 는 더 안 온다 — 새 카드 몫을 먹지 않게 비운다
      const left = [...agents.values()].filter((a) => a.status === 'running' && !a.bg);
      if (!left.length) return;
      for (const a of left) finish(a, 'stopped');
      break;
    }
    default:
      return;
  }
  renderRack(n);
}


setInterval(() => {
  for (const n of nodes.values()) {
    for (const a of n.agents?.values() ?? []) if (a.status === 'running' && a.timeEl) a.timeEl.textContent = elapsed(a);
  }
}, 1000);

api.onData((id, d) => nodes.get(id)?.term.write(d));
api.onExit((id, code) => {
  const n = nodes.get(id);
  if (!n) return;
  n.term.write(`\r\n\x1b[90m[${tr('ui.node.exitedCode', { code })}]\x1b[0m\r\n`);
  n.el.classList.add('exited');
  n.exited = true;
  paintState(n);
  if (n.agents) {
    for (const a of n.agents.values()) finish(a, 'stopped');
    renderRack(n);
  }
  // AI 바꾸기: 옛 pty 가 끝난 뒤에 띄운다(먼저 띄우면 옛 onExit 가 같은 id 의 새 pty 를 지운다)
  const after = n.afterExit;
  n.afterExit = null;
  clearTimeout(n.switchTimer);
  n.switching = false;
  after?.();
});
// main 이 알아낸 대화 id(Codex 등). 다음 실행 때 이어 연다. 형식 검사·중복 방지는 main 이 한다.
api.onAgentSession((id, sessionId) => {
  const n = nodes.get(id);
  // 바꾸는 중·이미 다른 AI 로 바꾼 카드에 늦게 온 옛 Codex id 를 붙이지 않는다
  if (!n || n.switching || n.data.command !== 'codex') return;
  n.data.sessionId = sessionId;
  save();
});
// 카드 머리 AI 이름 메뉴: 같은 카드·같은 자리에서 다른 AI 로 다시 실행한다. 지금 대화는 끝나고 새 대화로 시작한다.
async function switchAgent(n, c) {
  if (n.switching || c === n.data.command) return; // 바꾸는 중(kill~exit) 겹치면 이중 spawn
  if (effectiveState(n) === 'working' && !await confirmBox(tr('ui.node.switchTitle'), tr('ui.node.switchText', { name: n.data.name, agent: LABELS[c] }), tr('ui.node.switchOk'))) return;
  if (!nodes.has(n.data.id) || n.switching) return; // 확인하는 사이 닫혔거나 다른 바꾸기가 시작됐으면
  const prev = { command: n.data.command, sessionId: n.data.sessionId };
  n.data.command = c;
  delete n.data.sessionId;
  if (c === 'claude') n.data.sessionId = crypto.randomUUID(); // addNode 와 같은 규칙
  n.el.querySelector('.agent').textContent = LABELS[c] ?? c;
  save();
  if (n.exited) return n.restart();
  n.switching = true;
  n.afterExit = n.restart;
  // exit 가 안 오면 영영 못 띄운다 → 포기하고 되돌린다. 강제 spawn 은 안 한다(늦게 온 옛 onExit 가 새 pty 를 지운다)
  n.switchTimer = setTimeout(() => {
    if (!nodes.has(n.data.id)) return; // 기다리는 사이 닫힌 카드
    n.switching = false;
    n.afterExit = null;
    Object.assign(n.data, prev);
    if (prev.sessionId === undefined) delete n.data.sessionId;
    n.el.querySelector('.agent').textContent = LABELS[prev.command] ?? prev.command;
    save();
    toast(tr('ui.node.switchFail'), true);
  }, 3000);
  api.kill(n.data.id);
}
api.onAgentEvent((id, e) => {
  const n = nodes.get(id);
  if (n) onHook(n, e);
});
api.onFocusNode((id) => nodes.has(id) && focusNode(nodes.get(id)));

