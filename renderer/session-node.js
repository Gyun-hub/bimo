async function addNode(data) {
  if (nodes.has(data.id)) return; // 같은 id 로 두 번 만들면 pty 가 덮어써져 종료 때 정리되지 않는다
  // claude 는 앱이 세션 id 를 정해 두고 다음 실행 때 그 id 로 이어한다
  if (data.command === 'claude') data.sessionId ??= crypto.randomUUID();
  // 예약 실행 권한은 처음 띄울 때만 쓴다(저장하지 않아 다시 실행하면 기본 권한)
  let perm = data.perm;
  delete data.perm;
  data.name ??= uniqueName(basename(data.cwd));
  const node = el('div', 'node');
  node.innerHTML = `<div class="head"><span class="agent"></span><span class="where"></span><span class="tokens"></span><span class="ended">${tr('ui.node.ended')}</span><button class="restart">${tr('ui.node.restart')}</button><button class="files-btn icon-btn" title="${tr('ui.node.filesTitle')}" aria-label="${tr('ui.node.files')}"><svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h3l1.5 1.5h4.5A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg></button><button class="critter-btn icon-btn" title="${tr('ui.critter.pickTitle')}" aria-label="${tr('ui.critter.pick')}"><svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6V3.5L6 5h4l2-1.5V6a5 5 0 0 1 1 3c0 2.5-2.2 4-5 4s-5-1.5-5-4a5 5 0 0 1 1-3z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><circle cx="6.3" cy="8.6" r=".9" fill="currentColor"/><circle cx="9.7" cy="8.6" r=".9" fill="currentColor"/></svg></button><button class="close" aria-label="${tr('ui.node.close')}">×</button><button class="link-state"><span class="link-label"></span><span class="link-list"></span></button></div><div class="body"></div>${['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].map((d) => `<div class="rz rz-${d}" data-dir="${d}"></div>`).join('')}<div class="port" title="${tr('ui.node.port')}"></div>${critterHtml(Object.hasOwn(CRITTERS, data.critter) ? data.critter : pickCritter())}`;
  node.querySelector('.agent').textContent = LABELS[data.command] ?? data.command;
  node.querySelector('.agent').title = tr('ui.node.switchAgent');
  // 카드 안에서 다른 CLI 를 직접 치면 Bimo 가 모른다(훅·세션 id 없음) → 이름을 눌러 그 AI 로 다시 실행 (2026-10-31 사용자 버그)
  node.querySelector('.agent').addEventListener('click', (e) => {
    if (n.dragMoved) return;
    const key = `agent:${data.id}`;
    if (groupMenuFor === key) return closeGroupMenu();
    showMenu(key, [el('div', 'gm-label', tr('ui.node.switchAgent')), ...agentItems((c) => switchAgent(n, c), true)], e.currentTarget);
  });
  node.querySelector('.where').textContent = data.name;
  node.querySelector('.where').title = `${data.cwd || tr('ui.home')}\n${tr('ui.node.renameHint')}`;
  node.querySelector('.where').addEventListener('dblclick', () => renameSession(n));
  boardEl.appendChild(node);

  const term = new Term({
    fontFamily: 'Cascadia Mono, Consolas, Menlo, monospace',
    fontSize: fontSize(),
    // ConPTY 뒤라는 걸 알려야 크기를 바꿀 때 xterm 이 ConPTY 와 다르게 줄을 다시 감지 않는다(글자 어긋남·선택 위치 틀어짐 방지)
    ...(isMac ? { macOptionClickForcesSelection: true } : { windowsPty: { backend: 'conpty', buildNumber: winBuild } }),
    theme: { background: '#1b1d23', foreground: '#e6e8ec', cursor: '#f0c94a', selectionBackground: '#ffffff26' },
    // AI 가 OSC 8 로 건 링크(Claude 의 "여기에 만들었어" 링크 등). 보이는 글자가 경로가 아니어도 주소로 연다.
    linkHandler: { allowNonHttpProtocols: true, activate: (e, uri) => { if (mod(e)) openLink(uri); }, hover: () => { n.overLink = true; }, leave: () => { n.overLink = false; } },
  });
  const openLink = async (uri) => {
    if (/^https?:/i.test(uri)) return api.openUpdate(uri);
    let p = uri, line = 0;
    if (/^file:/i.test(uri)) {
      const u = new URL(uri);
      p = decodeURIComponent(u.pathname);
      if (/^\/[A-Za-z]:/.test(p)) p = p.slice(1);
      line = Number(u.hash.match(/\d+/)?.[0]) || 0;
    }
    const m = p.match(/^(.*?):(\d+)(?::\d+)?$/);
    if (m && !/^[A-Za-z]$/.test(m[1])) [p, line] = [m[1], Number(m[2])];
    const [abs] = await api.resolveFiles(data.cwd, [p]);
    if (abs) openViewer(n, abs, line);
  };
  const fit = new FitAddon.FitAddon();
  term.loadAddon(fit);
  term.open(node.querySelector('.body'));
  const n = { data, el: node, term, fit };
  nodes.set(data.id, n);
  nodeOfEl.set(node, n);
  place(n);
  fit.fit(); // pty 를 처음부터 맞는 크기로 띄우도록 바로 한 번
  save();

  // 직접 누르면 이미 고른 세션이어도 트리를 이 세션 폴더로 되돌린다 (2026-10-31 사용자 요청, 10-28 "B" 보완)
  node.addEventListener('pointerdown', () => { syncFilesTo(n); setFocused(n); });
  node.querySelector('.cr-move').addEventListener('pointerdown', (e) => grabCritter(e, n));
  setFocused(n);
  paintLinkStates();
  node.querySelector('.head').addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    // 마그넷: 끌던 위치(raw)는 따로 쌓고, 다른 세션 가장자리 근처면 거기에 붙인다. Alt 를 누르면 끈다.
    let rx = data.x, ry = data.y;
    n.dragMoved = false; // 끈 뒤의 click 은 AI 이름 메뉴를 열지 않는다
    drag(e, (dx, dy, ev) => {
      if (dx || dy) n.dragMoved = true;
      rx += dx / view.scale;
      ry += dy / view.scale;
      const s = ev.altKey ? { x: rx, y: ry } : snapTo(n, rx, ry);
      data.x = s.x;
      data.y = s.y;
      place(n);
    });
  });
  node.querySelector('.port').addEventListener('pointerdown', (e) => startLink(e, n));
  node.querySelector('.link-state').addEventListener('click', () => {
    if (linkFrom === n) return endLinkMode();
    collabFor === n ? closeCollab() : openCollab(n);
  });
  node.querySelector('.files-btn').addEventListener('click', () => openFiles(data.cwd));
  node.querySelector('.critter-btn').addEventListener('click', (e) => (groupMenuFor === `critter:${data.id}` ? closeGroupMenu() : openCritterMenu(n, e.currentTarget)));
  // 테두리·모서리 어디서든 크기 조절
  const MIN_W = 320, MIN_H = 200;
  for (const h of node.querySelectorAll('.rz')) h.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    const d = h.dataset.dir;
    drag(e, (dx, dy) => {
      resizeBy(data, d, dx / view.scale, dy / view.scale, MIN_W, MIN_H);
      place(n);
    });
  });
  node.querySelector('.close').addEventListener('click', () => {
    if (focused === n) focused = null;
    selection.delete(data.id);
    links = links.filter((l) => l.a !== data.id && l.b !== data.id);
    queueMicrotask(renderLinks); // 노드를 지운 뒤 남은 세션들의 연결 표시를 고친다
    stopWander(n);
    clearTimeout(n.switchTimer);
    n.rack?.querySelectorAll('.agent-card').forEach((card) => cardResize.unobserve(card));
    api.kill(data.id);
    term.dispose();
    node.remove();
    nodes.delete(data.id);
    renderInbox();
    save();
  });

  // Windows: Ctrl+V(·Ctrl+Shift+V) 로 붙여넣기. 클립보드에 글자가 없으면(이미지 등) Ctrl+V 를 그대로 앱에 넘긴다.
  // Mac 은 Cmd+V 가 메뉴로 이미 된다.
  // 터미널 글자 속 파일 경로 → Ctrl(Mac ⌘)+클릭으로 파일 서랍에서 열기. 실제로 있는 파일만 링크가 된다.
  term.registerLinkProvider({
    provideLinks(y, done) {
      // 한 줄의 글자와 글자마다의 화면 칸. 한글 같은 두 칸 글자 때문에 글자 순서 ≠ 화면 칸.
      const lineAt = (yy) => {
        const row = term.buffer.active.getLine(yy - 1);
        if (!row) return null;
        let text = '';
        const at = [];
        for (let c = 0; c < row.length; c++) {
          const cell = row.getCell(c);
          if (!cell || cell.getWidth() === 0) continue;
          const ch = cell.getChars() || ' ';
          for (const _ of ch) at.push({ x: c + 1, y: yy });
          text += ch;
        }
        return { text, at };
      };
      // 오른쪽 끝까지 찬 줄은 다음 줄로 이어진다고 본다(긴 경로가 창 폭에서 꺾인 것). 이어 붙여서 찾는다.
      const full = (l) => { const k = l?.text.trimEnd().length; return !!k && l.at[k - 1].x >= term.cols - 1; };
      let top = y, bottom = y;
      while (top > 1 && y - top < 4 && full(lineAt(top - 1))) top--;
      while (bottom - y < 4 && full(lineAt(bottom)) && lineAt(bottom + 1)) bottom++;
      let line = '';
      const at = [];
      for (let yy = top; yy <= bottom; yy++) {
        const l = lineAt(yy);
        const skip = yy === top ? 0 : l.text.length - l.text.trimStart().length; // 이어진 줄의 앞 들여쓰기는 뺀다
        line += (yy === bottom ? l.text : l.text.trimEnd()).slice(skip);
        at.push(...l.at.slice(skip, yy === bottom ? undefined : l.text.trimEnd().length));
      }
      const found = [...line.matchAll(PATH_RE)]
        .map((m) => ({ text: m[0], file: m[1], line: Number(m[2]) || 0, a: at[m.index], b: at[m.index + m[0].length - 1] }))
        .filter((f) => f.a.y <= y && f.b.y >= y);
      if (!found.length) return done(undefined);
      api.resolveFiles(data.cwd, found.map((f) => f.file)).then((abs) => done(found.flatMap((f, i) => (abs[i] ? [{
        text: f.text,
        range: { start: f.a, end: f.b },
        decorations: { underline: true, pointerCursor: true },
        activate: (e) => { if (mod(e)) openViewer(n, abs[i], f.line); },
        hover: () => { n.overLink = true; },
        leave: () => { n.overLink = false; },
      }] : []))));
    },
  });
  // 캡처 이미지 붙여넣기: 임시 PNG 로 저장해 그 경로를 넣는다. Claude 는 경로를 [Image #N] 으로 바꾸고 다른 AI 는 경로로 읽는다.
  // Claude 의 Alt+V 는 클립보드를 PowerShell 로 읽어 느리다(실측 0.8초 vs 경로 0.2초).
  const pasteImage = async (png) => {
    const f = await api.saveImage(await png.arrayBuffer());
    term.paste(/\s/.test(f) ? `"${f}" ` : `${f} `);
  };
  const pasteInto = async () => {
    const t = await api.readClipboard();
    if (t) return term.paste(t);
    const png = await clipboardPng();
    if (png) return pasteImage(png);
    api.write(data.id, '\x16');
  };
  // 입력한 프롬프트 통째로 지우기: Windows Alt+Backspace, Mac Cmd+Backspace
  // AI 화면(Claude·Codex·Cursor)은 Ctrl+U 가 커서 줄만 지우므로 "줄 끝 → 줄 지우기 → 윗줄과 합치기" 를 여러 번 보낸다.
  // 한 번에 몰아 보내면 붙여넣기로 읽혀 무시되므로 한 키씩 띄워 보낸다. 셸은 Windows Esc(PSReadLine 줄 되돌리기), Mac Ctrl+U.
  const clearPrompt = () => {
    if (!IMPORT_AGENTS.includes(data.command)) return api.write(data.id, isMac ? '\x15' : '\x1b');
    api.writeKeys(data.id, [...'\x05\x15\x7f'.repeat(20)], 6);
  };
  // 한글 IME 는 Space 를 누르면 compositionend 뒤에 Space keydown 이 온다. xterm 은 조합 글자를 setTimeout(0) 으로 늦게 보내므로
  // 그 사이 공백은 같은 큐 뒤로 미뤄야 "안녕 " 순서가 된다. 그 밖에는 즉시 보내 다른 키와 순서가 섞이지 않게 한다.
  let imeEnd = false;
  term.textarea?.addEventListener('compositionend', () => { imeEnd = true; setTimeout(() => { imeEnd = false; }, 0); });
  // xterm 은 Enter·붙여넣기·blur 때만 숨은 입력칸(textarea)을 비워 Shift+Enter 로 여러 줄 쓰면 글이 계속 쌓인다.
  // 한글 IME 가 조합 이벤트 없이 글자를 바꾸면(화면 캡처·한/영 전환 뒤) xterm 이 이전 값과 비교에 실패해 쌓인 글 전체를 다시 보낸다.
  // → 조합 중이 아닐 때 키를 뗄 때마다 비워 둔다. xterm 이 보내기를 끝낸 뒤(setTimeout 0)에 비운다 — 위 imeEnd 공백보다도 뒤라 "안녕 " 순서는 그대로다.
  // 단, keyup 이 건 타이머가 돌기 전에 keydown·조합 이벤트가 끼면 비우지 않는다. 바쁠 때 "ㅗ keyup → compositionend → 타이머" 순서가 되면
  // xterm 이 compositionend 뒤 setTimeout(0) 에서 읽을 확정 글자("고")를 먼저 지워 버린다(1.3.0 "다니 있는" 버그). 비우기는 다음 keyup 에 맡긴다.
  const ta = term.textarea;
  let composing = false, taGen = 0;
  ta.addEventListener('compositionstart', () => { composing = true; taGen++; });
  ta.addEventListener('compositionend', () => { composing = false; taGen++; });
  ta.addEventListener('keydown', () => { taGen++; });
  ta.addEventListener('blur', () => { composing = false; });
  // 한글 조합 중에 보드를 누르면 마지막 글자가 사라졌다: 조합 끝 글자는 xterm 이 setTimeout 뒤에 입력칸에서 읽어 보내는데,
  // xterm 의 blur 가 그 전에 입력칸을 비운다. → 비우기 전에(캡처라 xterm blur 보다 먼저 돈다) 그 글자를 바로 보낸다.
  // 보낸 뒤 xterm 의 대기 중 보내기는 빈 입력칸을 읽어 아무것도 안 보내므로 두 번 들어가지 않는다.
  // xterm 내부 값(6.0.0 CompositionHelper)이다 — xterm 을 올리면 다시 확인. 없으면 조용히 건너뛴다.
  const ime = term._core?._compositionHelper;
  // 조합을 막 시작해 끝 위치가 아직 지난 조합 값일 때(end < start) Enter 등이 오면 xterm 은 substring(start, end) 로
  // 앞뒤가 뒤집힌 구간 = 앞서 친 글을 다시 보낸다(빠르게 쳐서 위 keyup 비우기가 밀렸을 때). → 그때는 끝 위치를 지금 입력칸 끝으로 맞춘다.
  const fin = ime?._finalizeComposition;
  if (typeof fin === 'function' && ime._compositionPosition && ime._textarea) ime._finalizeComposition = function (wait) {
    if (this._compositionPosition.end < this._compositionPosition.start) this._compositionPosition.end = this._textarea.value.length;
    return fin.call(this, wait);
  };
  const flushIme = () => {
    if (!ime?._compositionPosition || !ime._coreService || (!ime.isComposing && !ime._isSendingComposition)) return;
    const s = ta.value.substring(ime._compositionPosition.start + (ime._dataAlreadySent?.length ?? 0));
    ime._isSendingComposition = false;
    // blur 뒤엔 compositionend 가 안 올 수 있다 → 조합 상태와 조합 미리보기 글자를 직접 끈다(안 끄면 "지금금" 처럼 겹쳐 보인다)
    ime._isComposing = false;
    ime._compositionView?.classList.remove('active');
    if (s) ime._coreService.triggerDataEvent(s, true);
  };
  let aeBlur = false; // Alt+Enter 가 일부러 놓는 blur 는 IME 확정을 xterm 에 맡긴다(여기서도 보내면 두 번)
  ta.addEventListener('blur', () => { if (!aeBlur) flushIme(); }, true);
  ta.addEventListener('keyup', () => { const g = taGen; setTimeout(() => { if (!composing && g === taGen) ta.value = ''; }, 0); });
  term.attachCustomKeyEventHandler((e) => {
    // Space: 공백은 누르는 즉시 보내고, 꾹 누르면(반복 keydown) 이동 모드. 실제로 끌기 시작하면 그 공백을 지운다(viewport pointerdown). 한글 조합 중(229)은 건드리지 않는다.
    if (e.code === 'Space' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
      if (e.type !== 'keydown') return false;
      // 한글을 빠르게 치면 compositionend 바로 뒤 Space keydown 이 repeat=true 로 온다(2026-11-03 실측) — 그때도 새 누름이다.
      if (!e.repeat || imeEnd) { spaceClean = true; if (imeEnd) setTimeout(() => term.input(' '), 0); else term.input(' '); }
      else if (spaceClean) { spaceClean = false; if (tool !== 'hand') { spaceHand = true; spaceFrom = data.id; setTool('hand', true); } }
      else if (!spaceHand) return true; // 이미 공백을 보낸 뒤의 반복(다른 키가 끼었을 때)은 예전처럼 공백
      e.preventDefault(); // keypress·input 으로 공백이 새지 않게
      return false;
    }
    if (e.type === 'keydown') { spaceClean = false; spaceFrom = null; } // 다른 키가 끼면 끌 때 지울 공백도 없다(방금 친 글자를 지우지 않게)
    if (e.key === 'Backspace' && (isMac ? e.metaKey && !e.ctrlKey : e.altKey && !e.ctrlKey && !e.metaKey)) {
      if (e.type === 'keydown') {
        e.preventDefault();
        if (composing || ime?.isComposing || ime?._isSendingComposition) {
          // 조합 중엔 keyup 비우기가 안 돌아 입력칸에 친 글이 쌓여 있다 → 지운 뒤 조합이 끝나면 xterm 이 그 글을 다시 보냈다.
          // 조합을 버린다: 상태를 먼저 꺼야 blur 의 flushIme 가 (어차피 지울) 조합 글자를 보내지 않고, 읽을 위치를 밀어야 뒤늦은 compositionend 가 다시 읽지 않는다.
          if (ime) {
            ime._isComposing = false;
            ime._isSendingComposition = false;
            ime._compositionView?.classList.remove('active');
            ime._compositionPosition = { start: 1e9, end: 1e9 };
          }
          ta.value = '';
          ta.blur(); // IME 조합도 끊는다
          setTimeout(() => ta.focus(), 0); // 같은 순간에 다시 잡으면 IME 가 조합을 놓지 않는다
        }
        clearPrompt();
      }
      return false;
    }
    if (isMac) return true;
    // Alt+Enter(Claude 줄바꿈): 한글을 치다 바로 누르면 IME 가 229 keydown 을 내고, xterm(_handleAnyTextareaChanges)이 입력칸 전과 후가 다르다며
    // 입력칸에 쌓인 글 전체(공백은 위에서 따로 보내 빠진 "다입력하고나서")를 다시 보냈다. → 조합 글자만 마저 보내고 입력칸을 비운 뒤 줄바꿈을 직접 보낸다.
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.code === 'Enter' || e.code === 'NumpadEnter' || e.key === 'Enter')) {
      // 한글 조합 중엔 IME 가 229 keydown 을 먼저 내고 진짜 Enter keydown(13)을 한 번 더 낸다 → 229 는 xterm 에도 안 넘기고(쌓인 글 다시 보내기 방지) 13 에서만 처리
      if (e.type === 'keydown' && e.keyCode !== 229) {
        e.preventDefault();
        flushIme(); // 조합 중인 마지막 글자는 직접 보낸다
        ta.value = '';
        if (composing && ime?._compositionPosition) {
          // IME 는 Alt+Enter 로는 조합을 끝내지 않아 마지막 글자("데")를 쥐고 있다가 다음 자음에 "뎅"→"데"+"오" 로 한 번 더 확정했다(2026-11-28 실측).
          // 입력칸을 잠깐 놓으면(blur) IME 가 조합을 버린다. 그때 xterm 이 compositionend 로 다시 읽어 보내지 않게 읽을 위치를 입력칸 밖으로 민다(다음 compositionstart 가 다시 정한다).
          ime._compositionPosition = { start: 1e9, end: 1e9 };
          aeBlur = true;
          ta.blur();
          aeBlur = false;
          setTimeout(() => ta.focus(), 0); // 같은 순간에 다시 잡으면 IME 가 조합을 놓지 않는다
        }
        term.input('\x1b\r');
      }
      return false;
    }
    // code 만 보지 않는다: Win+V 기록창이 넣는 Ctrl+V 는 스캔코드가 없어 code 가 비어 올 수 있고, 한글 IME 에서는 key 가 'ㅍ' 다 → keyCode 도 본다
    const ctrlV = (e.code === 'KeyV' || e.key === 'v' || e.key === 'V' || e.keyCode === 86) && e.ctrlKey && !e.altKey && !e.metaKey;
    const shiftIns = (e.code === 'Insert' || e.key === 'Insert' || e.keyCode === 45) && e.shiftKey && !e.ctrlKey && !e.altKey;
    if (!ctrlV && !shiftIns) return true;
    if (e.type === 'keydown') {
      e.preventDefault();
      pasteInto();
    }
    return false;
  });
  // Mac 의 Cmd+V 는 메뉴가 처리해 paste 이벤트로 온다. 글자 없이 이미지만 있으면 가로챈다.
  if (isMac) node.querySelector('.body').addEventListener('paste', (e) => {
    const types = [...(e.clipboardData?.types ?? [])];
    if (types.includes('text/plain') || !types.includes('Files')) return;
    const file = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'));
    if (!file) return;
    e.preventDefault();
    e.stopPropagation();
    pasteImage(file);
  }, true);
  // 오른쪽 클릭: 고른 글자가 있으면 복사, 없으면 붙여넣기 (Windows 터미널과 같은 방식)
  if (!isMac) node.querySelector('.body').addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (term.hasSelection()) {
      copySelection(n, true);
      term.clearSelection();
    } else {
      pasteInto();
    }
  });
  // mouseup 을 놓쳐도(드래그 중 Alt+Tab 등) 복사되게 선택이 멈추면 한 번 더 복사한다. 드래그 중에는 기다린다.
  term.onSelectionChange(() => {
    // 손을 뗀 바로 그 순간(xterm 이 선택을 확정하는 mouseup 안)에 복사한다. Claude 는 뗀 뒤 10~20ms 안에 다시 그리며 선택을 풀기도 한다.
    if (n.justUp && term.hasSelection()) { n.justUp = false; copySelection(n, true); }
    clearTimeout(n.selTimer);
    if (!term.hasSelection()) return void (n.copied = ''); // 지웠다가 같은 글자를 다시 고르면 다시 복사
    // 끄는 중에도 멈추면 알림 없이 미리 복사해 둔다(mouseup 을 못 받아도 마지막 선택이 남게)
    n.selTimer = setTimeout(() => copySelection(n, false, mouseTerm === n), mouseTerm === n ? 250 : 120);
  });
  term.onData((d) => {
    api.write(data.id, d);
    // shortcut: Esc 로 응답을 끊으면 Stop 훅이 오지 않는다. Esc 단독 입력을 중단으로 보고 대기로 돌린다.
    if (d === '\x1b' && n.state === 'working') setState(n, 'idle');
  });
  // pty 크기는 조절이 멈춘 뒤 한 번만 바꾼다. 연달아 바꾸면 ConPTY 가 화면을 다시 그리다 꼬인다.
  term.onResize(({ cols, rows }) => {
    clearTimeout(n.resizeTimer);
    clearTimeout(n.resyncTimer);
    n.resizeTimer = setTimeout(() => api.resize(data.id, cols, rows), 80);
    // 번들 ConPTY 가 연달아 온 크기 변경을 가끔 놓쳐 pty 와 화면 칸 수가 어긋난다 → 잠시 뒤 지금 크기를 한 번 더(같은 값이면 무해)
    n.resyncTimer = setTimeout(() => api.resize(data.id, term.cols, term.rows), 400);
  });
  const start = async () => {
    const warn = await api.spawn({ id: data.id, command: data.command, cwd: data.cwd, cols: term.cols, rows: term.rows, sessionId: data.sessionId, perm });
    perm = undefined;
    if (warn) term.write(`\x1b[33m${warn.error ?? warn}\x1b[0m\r\n`);
    // 실행 실패({ error })면 pty 가 없다 → 끝난 카드로 둔다(AI 바꾸기·다시 시작이 exit 를 기다리지 않게)
    if (warn?.error) { n.exited = true; node.classList.add('exited'); paintState(n); }
  };
  n.restart = () => {
    if (n.switching) return; // AI 바꾸는 중엔 onExit 가 띄운다
    n.exited = false;
    node.classList.remove('exited');
    term.write(`\r\n\x1b[90m[${tr('ui.node.restart')}]\x1b[0m\r\n`);
    setState(n, null);
    start();
  };
  node.querySelector('.restart').addEventListener('click', n.restart);
  renderTokens(n);
  await start();
}

// 보드를 transform: scale 로 줌하면 xterm 이 마우스 좌표를 배율만큼 어긋나게 계산한다(선택 영역이 드래그 위치와 다름).
// 터미널 마우스 이벤트의 좌표를 배율로 되돌려 넘긴다. 드래그가 터미널 밖으로 나가도 이어지게 캡처 단계에서 처리한다.
const nodeOfEl = new WeakMap(); // .node 요소 -> 노드
let mouseTerm = null; // 마우스 버튼을 누른 터미널
let mouseBtn = 0; // 그 끌기를 시작한 버튼(e.button)
const BTN_BIT = [1, 4, 2]; // e.button -> e.buttons 비트 (왼·가운데·오른)
function unscale(e, n) {
  if (view.scale === 1) return;
  const r = n.el.querySelector('.xterm-screen')?.getBoundingClientRect();
  if (!r) return;
  Object.defineProperty(e, 'clientX', { value: r.left + (e.clientX - r.left) / view.scale });
  Object.defineProperty(e, 'clientY', { value: r.top + (e.clientY - r.top) / view.scale });
}
for (const type of ['mousedown', 'mousemove', 'mouseup', 'click', 'dblclick', 'contextmenu']) {
  addEventListener(type, (e) => {
    if (e.bimoSynthetic) return; // Bimo 가 만든 이벤트(아래 뗀 자리 이동은 이미 좌표를 되돌렸다, releaseMouse 의 mouseup 은 xterm 몫)
    if (type === 'mousedown') mouseTerm = null; // 놓친 mouseup 이 남긴 값이 새 클릭을 엉뚱한 터미널로 보내지 않게
    // 끌기를 시작한 버튼을 뗀 채 움직이는데 아직 끄는 중이면 창 밖에서 뗀 것이다. 여기서 끝내고 복사한다
    if (type === 'mousemove' && mouseTerm && !(e.buttons & (BTN_BIT[mouseBtn] ?? 1))) releaseMouse();
    const n = mouseTerm ?? nodeOfEl.get(e.target.closest?.('.xterm')?.closest('.node'));
    if (!n) return;
    // Windows 오른쪽 클릭은 Bimo 가 붙여넣는다(contextmenu). 마우스 모드 앱(Claude 등)에도 넘기면 앱도 붙여 두 번 들어간다 → 앱에 안 넘긴다
    if (!isMac && e.button === 2 && (type === 'mousedown' || type === 'mouseup') && n.term.modes.mouseTrackingMode !== 'none') return e.stopPropagation();
    if (type === 'mousedown') { mouseTerm = n; mouseBtn = e.button; }
    unscale(e, n);
    // 앱이 마우스 모드를 켜면(claude 전체 화면 등) xterm 은 Shift 드래그만 선택으로 받는다 → 그냥 드래그도 선택이 되게 Shift 로 바꿔 준다.
    // Alt+드래그는 그대로 앱에 넘긴다. 휠은 손대지 않아 앱 스크롤이 된다.
    // Mac 의 xterm 은 Shift 대신 Option(Alt) 드래그를 선택으로 받으므로 Alt 로 바꾸고, 앱에 넘기는 키는 Shift 가 된다.
    if (n.term.modes.mouseTrackingMode !== 'none' && e.button === 0 && !e.altKey && !e.shiftKey) {
      if (type === 'mousedown') n.term.clearSelection(); // Shift 클릭은 선택 늘리기라, 새 드래그가 이전 선택을 늘리지 않게
      Object.defineProperty(e, isMac ? 'altKey' : 'shiftKey', { value: true });
    }
    if (type === 'mouseup') {
      // xterm 은 마지막 mousemove 자리까지만 고른다. 휙 끌고 바로 떼면 이동이 안 와 선택이 비므로, 뗀 자리로 한 번 옮겨 준다
      if (e.button === 0) {
        const mv = new MouseEvent('mousemove', { bubbles: true, clientX: e.clientX, clientY: e.clientY, buttons: 1, shiftKey: e.shiftKey, altKey: e.altKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, view: window });
        mv.bimoSynthetic = true;
        e.target.dispatchEvent(mv);
      }
      mouseTerm = null;
      n.justUp = true; // 이어지는 xterm mouseup 에서 선택이 확정되면 onSelectionChange 가 바로 복사한다
      // 선택이 안 바뀐 경우(같은 선택) 대비. 직접 뗀 드래그는 같은 글자여도 다시 복사(그사이 클립보드가 바뀌었을 수 있다)
      setTimeout(() => { if (n.justUp) { n.justUp = false; copySelection(n, true); } });
    }
  }, true);
}
// 창이 포커스를 잃거나 포인터가 취소되면 mouseup 이 오지 않는다 → 드래그를 끝난 것으로 보고 복사한다
const releaseMouse = () => {
  const n = mouseTerm;
  mouseTerm = null;
  if (!n) return;
  // xterm 도 mouseup 을 못 받아 아직 끄는 중이다(다시 들어온 포인터를 따라 선택이 늘어난다) → 끌기를 끝내는 mouseup 을 대신 보낸다
  const up = new MouseEvent('mouseup', { bubbles: true, button: mouseBtn, view: window });
  up.bimoSynthetic = true;
  document.dispatchEvent(up);
  setTimeout(() => copySelection(n));
};
addEventListener('blur', releaseMouse);
addEventListener('pointercancel', releaseMouse, true);

// 터미널에서 드래그·더블클릭으로 고른 글자는 바로 클립보드로. mouseup 과 선택 변경이 겹쳐도 같은 글자는 한 번만 (force = 오른쪽 클릭·mouseup)
// quiet = 끄는 중 미리 복사: 클립보드만 채우고 알림·n.copied 는 뗄 때 한 번만
function copySelection(n, force, quiet) {
  const s = n.term.hasSelection() ? n.term.getSelection() : '';
  if (!s || (!force && s === n.copied)) return;
  if (quiet) return void api.copy(s);
  n.copied = s;
  api.copy(s);
  toast(tr('ui.toast.copied'), 'copy');
}

// 여러 세션 고르기: Ctrl+세션 클릭으로 넣고 빼기. 고른 세션은 보내기 바의 대상이 된다.
const selection = new Set(); // node id
function setSelection(ids) {
  selection.clear();
  ids.forEach((id) => selection.add(id));
  for (const n of nodes.values()) n.el.classList.toggle('selected', selection.has(n.data.id));
  renderCastTargets();
  if (selection.size) {
    $('cast-to').value = 'sel';
    $('cast-text').focus();
  }
}

const pan = (dx, dy) => {
  document.body.classList.add('panning'); // 끄는 동안 쥔 손 커서
  view.x += dx;
  view.y += dy;
  applyView();
};
addEventListener('pointerup', () => document.body.classList.remove('panning'));

// 선택(V) 모드 빈 곳 클릭 = 선택 해제. 보드 이동은 H 모드·휠 버튼 드래그·휠로 한다 (멀리 보기는 빈 곳 끌기도).
viewport.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  if (e.target !== viewport && e.target !== boardEl && !e.target.closest('.group-frame, .group-cover')) return;
  document.activeElement?.blur(); // 터미널 포커스를 풀어야 H/V 단축키가 터미널로 가지 않는다
  if (linkFrom) return endLinkMode();
  if (selection.size) setSelection([]);
  // 멀리 보기에선 빈 곳 끌기도 보드 이동 (덮개 끌기는 dragGroup 이 맡는다)
  if (boardEl.classList.contains('far') && !e.target.closest('.group-cover')) drag(e, pan);
});

// 연결 모드에서 세션 클릭 = 연결 / Ctrl+세션 클릭 = 고르기·빼기. 터미널로 클릭이 가지 않게 캡처 단계에서 막는다.
boardEl.addEventListener('pointerdown', (e) => {
  if (linkFrom) {
    const target = nodeOfEl.get(e.target.closest('.node'));
    if (!target || e.target.closest('.link-state')) return; // 빈 곳은 viewport 쪽에서 취소, 연결 버튼 다시 누르면 버튼이 끈다
    e.preventDefault();
    e.stopPropagation();
    addLink(linkFrom, target);
    endLinkMode();
    return;
  }
  if (!mod(e) || tool === 'hand') return;
  const n = nodeOfEl.get(e.target.closest('.node'));
  if (!n || e.target.closest('button, .port, .rack')) return;
  if (n.overLink) return; // 터미널 속 파일 링크 위면 Ctrl+클릭은 링크 열기
  e.preventDefault();
  e.stopPropagation();
  const ids = new Set(selection);
  if (!ids.delete(n.data.id)) ids.add(n.data.id);
  setSelection([...ids]);
}, true);

