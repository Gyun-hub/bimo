// --- 파일 서랍: 세션·프로젝트 폴더의 트리, git 상태, 찾기, 미리보기, 세션으로 끌어 놓기 ---
const fx = { root: null, top: null, changes: {}, open: new Set(), cache: new Map(), active: null };
const sepOf = (p) => (p.includes('\\') ? '\\' : '/');
const joinPath = (dir, name) => `${dir.replace(/[\\/]+$/, '')}${sepOf(dir)}${name}`;
// base 아래면 base 기준 상대 경로('/' 구분), 아니면 null
function relTo(base, p) {
  const norm = (s) => s.replace(/\\/g, '/').replace(/\/+$/, '');
  const b = norm(base), q = norm(p);
  const same = isMac ? q.startsWith(`${b}/`) : q.toLowerCase().startsWith(`${b.toLowerCase()}/`);
  return same ? q.slice(b.length + 1) : null;
}
const changeOf = (abs) => (fx.top ? fx.changes[relTo(fx.top, abs)] : undefined);
const dirChanged = (abs) => {
  const r = fx.top && relTo(fx.top, abs);
  return !!r && Object.keys(fx.changes).some((k) => k.startsWith(`${r}/`));
};

// 오른쪽 파일 패널에 그 폴더의 트리를 연다. 이미 열린 폴더면 패널만 보여 준다.
async function openFiles(dir) {
  if (!dir) return toast(tr('ui.files.homeNo'), true);
  const same = !!fx.root && samePath(fx.root, dir);
  // root 를 패널 열기보다 먼저 정한다. 비어 있으면 setFilesPanel 이 다시 openFiles 를 불러 끝없이 돈다(스택 넘침 + git 호출 수천 번).
  if (!same) Object.assign(fx, { root: dir, top: null, changes: {}, open: new Set(), cache: new Map(), active: null });
  if ($('files-panel').hidden) setFilesPanel(true);
  if (same) return;
  $('files-title').textContent = basename(dir);
  $('files-meta').textContent = dir;
  $('files-search').value = '';
  $('files-only-changed').checked = false;
  $('files-tree').replaceChildren();
  const st = await api.gitChanges(dir).catch(() => ({})); // git 조회가 실패해도 트리는 그린다
  if (fx.root !== dir) return;
  Object.assign(fx, { top: st.top ?? null, changes: st.changes ?? {} });
  $('files-only-changed').disabled = !st.top;
  renderFiles();
}
// 오른쪽 파일 패널 여닫기(머리줄 오른쪽 끝 버튼). 처음 열 때 고른 세션이 있으면 그 프로젝트 트리를 연다.
function setFilesPanel(open) {
  $('files-panel').hidden = !open;
  document.body.classList.toggle('files-open', open);
  $('files-toggle').setAttribute('aria-expanded', open);
  pref.set('filesPanel', open ? '1' : '0');
  nodes.forEach((n) => n.fit.fit());
  if (open && !fx.root && focused?.data.cwd) openFiles(focused.data.cwd);
}
$('files-toggle').addEventListener('click', () => setFilesPanel($('files-panel').hidden));
// 파일 패널 폭: 왼쪽 가장자리를 끌어 바꾼다(220~520px, 사이드바와 같음). 이 PC 설정으로 기억.
const setFilesW = (w) => document.documentElement.style.setProperty('--files-w', `${w}px`);
let filesW = Number(pref.get('filesW', '300')) || 300;
setFilesW(filesW);
document.querySelector('.files-resize').addEventListener('pointerdown', (e) => {
  const grip = e.currentTarget;
  grip.classList.add('on');
  drag(e, (dx) => {
    filesW = Math.max(220, Math.min(520, filesW - dx)); // 왼쪽으로 끌면 넓어진다
    setFilesW(filesW);
  }, () => {
    grip.classList.remove('on');
    pref.set('filesW', String(filesW));
    nodes.forEach((n) => n.fit.fit());
  });
});


function fileRow(abs, name, depth, isDir, sub) {
  const row = el('div', `f-row${isDir ? ' is-dir' : ''}${fx.open.has(abs) ? ' open' : ''}${fx.active === abs ? ' active' : ''}`);
  row.style.paddingLeft = `${8 + depth * 14}px`;
  row.setAttribute('role', 'treeitem');
  Object.assign(row.dataset, { abs, depth });
  row.addEventListener('contextmenu', (e) => openFileMenu(e, abs, isDir));
  const chev = el('span', 'chev');
  if (isDir) chev.innerHTML = '<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M3 2l3.5 3L3 8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  row.append(chev, el('span', 'f-name', name));
  if (sub) row.append(el('span', 'f-sub', sub));
  const c = isDir ? (dirChanged(abs) ? 'dot' : null) : changeOf(abs);
  if (c) {
    const b = el('span', `f-badge ${c === '?' ? 'U' : c}`, c === 'dot' ? '•' : c === '?' ? 'U' : c);
    b.title = { M: tr('ui.git.M'), A: tr('ui.git.A'), D: tr('ui.git.D'), R: tr('ui.git.R'), '?': tr('ui.git.new'), dot: tr('ui.git.dot') }[c] ?? c;
    row.append(b);
  }
  if (isDir) {
    row.addEventListener('click', () => {
      fx.open.has(abs) ? fx.open.delete(abs) : fx.open.add(abs);
      renderFiles();
    });
  } else {
    row.addEventListener('click', () => {
      fx.active = abs;
      renderFiles();
      openViewer({ data: { cwd: fx.root } }, abs, 0);
    });
    row.draggable = true;
    row.addEventListener('dragstart', (e) => {
      fileDrag = abs;
      e.dataTransfer.setData('text/plain', abs);
      e.dataTransfer.effectAllowed = 'copy';
    });
    row.addEventListener('dragend', () => { fileDrag = null; document.querySelector('.node.file-drop')?.classList.remove('file-drop'); });
  }
  return row;
}

async function treeRows(dir, depth) {
  if (!fx.cache.has(dir)) fx.cache.set(dir, await api.listDir(dir).catch((e) => ({ error: e.message })));
  const ents = fx.cache.get(dir);
  if (ents.error) return [el('div', 'f-none', tr('ui.files.readFail', { error: ents.error }))];
  const rows = [];
  for (const d of ents) {
    const abs = joinPath(dir, d.name);
    const row = fileRow(abs, d.name, depth, d.dir);
    if (d.ignored) row.classList.add('ignored'); // .gitignore 에 걸린 것
    rows.push(row);
    if (d.dir && fx.open.has(abs)) rows.push(...await treeRows(abs, depth + 1));
  }
  return rows;
}

let filesRender = 0;
async function renderFiles() {
  const root = fx.root;
  if (!root) return;
  const ticket = ++filesRender; // 빨리 타자 칠 때 늦게 온 결과가 덮어쓰지 않게
  const q = $('files-search').value.trim();
  let rows;
  if (q) {
    const found = await api.searchFiles(root, q);
    rows = found.map((r) => fileRow(joinPath(root, r.replace(/\//g, sepOf(root))), r.split('/').pop(), 0, false, r.includes('/') ? r.slice(0, r.lastIndexOf('/')) : ''));
    if (!rows.length) rows = [el('div', 'f-none', tr('ui.files.noMatch'))];
  } else if ($('files-only-changed').checked) {
    rows = Object.entries(fx.changes)
      .map(([r]) => [joinPath(fx.top, r.replace(/\//g, sepOf(fx.top))), r])
      .filter(([abs]) => relTo(root, abs) != null)
      .map(([abs, r]) => fileRow(abs, r.split('/').pop(), 0, false, relTo(root, abs).split('/').slice(0, -1).join('/')));
    if (!rows.length) rows = [el('div', 'f-none', tr('ui.files.noChanges'))];
  } else {
    rows = await treeRows(root, 0);
    if (!rows.length) rows = [el('div', 'f-none', tr('ui.files.empty'))];
  }
  if (ticket !== filesRender || fx.root !== root) return;
  $('files-tree').replaceChildren(...rows);
}
$('files-search').addEventListener('input', renderFiles);
$('files-only-changed').addEventListener('change', renderFiles);

// --- 파일 트리 오른쪽 클릭 메뉴: 열기·새 파일/폴더·이름 바꾸기(F2)·휴지통·경로 복사·탐색기에서 보기·세션에 보내기 ---
// 실제 파일 작업은 메인이 프로젝트 폴더 안인지 확인하고 한다. 삭제는 휴지통으로만.
const dirOf = (p) => p.replace(/[\\/][^\\/]+$/, '');
const under = (p, base) => sameFile(p, base) || relTo(base, p) != null;
let fileMenuOpen = false;
function closeFileMenu() {
  if (!fileMenuOpen) return;
  fileMenuOpen = false;
  $('group-menu').hidden = true;
  document.querySelectorAll('.doc-tab.menu-on').forEach((t) => t.classList.remove('menu-on'));
}
function openFileMenu(e, abs, isDir) {
  e.preventDefault();
  e.stopPropagation();
  closeGroupMenu();
  const root = fx.root;
  const isRoot = sameFile(abs, root);
  const item = (label, fn, cls = '') => {
    const b = el('button', `gm-item ${cls}`, label);
    b.addEventListener('click', () => { closeFileMenu(); fn(); });
    return b;
  };
  const sep = () => el('div', 'gm-sep');
  const parts = [];
  const pick = (asTab) => () => { fx.active = abs; renderFiles(); openViewer({ data: { cwd: root } }, abs, 0, asTab); };
  // 파일은 보드 카드 / 파일 탭 중 고른다(PDF·이미지·MD·코드 모두. 줄을 그냥 누르면 PDF·이미지=카드, 그 밖=탭)
  if (!isDir) parts.push(item(tr('ui.fm.openCard'), () => { fx.active = abs; renderFiles(); openCard(abs); }), item(tr('ui.fm.openTab'), pick(true)));
  const into = isDir ? abs : dirOf(abs);
  parts.push(item(tr('ui.fm.newFile'), () => newEntry(into, false)), item(tr('ui.fm.newFolder'), () => newEntry(into, true)));
  if (!isRoot) {
    parts.push(sep(), item(tr('ui.fm.rename'), () => renameEntry(abs), 'gm-key-f2'), item(tr('ui.fm.trash'), () => trashEntry(abs, isDir), 'gm-danger'));
  }
  parts.push(sep(), item(tr('ui.fm.copyPath'), () => { api.copy(abs); toast(tr('ui.fm.copiedPath')); }));
  if (!isRoot) parts.push(item(tr('ui.fm.copyRel'), () => { api.copy(relTo(root, abs)); toast(tr('ui.fm.copiedRel')); }));
  parts.push(item(tr(isMac ? 'ui.fm.revealMac' : 'ui.fm.reveal'), () => api.fileOp('reveal', root, abs, null)));
  const sessions = [...nodes.values()];
  if (sessions.length && !isRoot) {
    parts.push(sep(), el('div', 'gm-label', tr('ui.fm.send')));
    // 지금 고른 세션이 맨 위
    sessions.sort((a, b) => (b === focused) - (a === focused));
    for (const n of sessions.slice(0, 8)) parts.push(item(`${LABELS[n.data.command] ?? n.data.command} · ${n.data.name}`, () => insertPaths(n, [abs]), 'gm-sess-item'));
  }
  showFileMenu(e, parts);
}
// 파일 메뉴·파일 탭 메뉴가 같이 쓰는 띄우기
function showFileMenu(e, parts) {
  const menu = $('group-menu');
  menu.replaceChildren(...parts);
  menu.hidden = false;
  fileMenuOpen = true;
  // 화면 밖으로 나가지 않게
  const w = menu.offsetWidth, h = menu.offsetHeight;
  Object.assign(menu.style, { left: `${Math.min(e.clientX, innerWidth - w - 8)}px`, top: `${Math.min(e.clientY, innerHeight - h - 8)}px` });
}
addEventListener('pointerdown', (e) => { if (fileMenuOpen && !e.target.closest('#group-menu')) closeFileMenu(); }, true);
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeFileMenu(); });
$('files-tree').addEventListener('scroll', closeFileMenu);
// 트리 빈 곳 오른쪽 클릭 = 프로젝트 맨 위 폴더에 대한 메뉴
$('files-tree').addEventListener('contextmenu', (e) => { if (fx.root && !e.target.closest('.f-row')) openFileMenu(e, fx.root, true); });

// 트리 다시 읽기(만들기·이름 바꾸기·삭제 뒤). git 상태도 다시 본다.
async function reloadTree() {
  fx.cache.clear();
  const st = await api.gitChanges(fx.root);
  if (st) Object.assign(fx, { top: st.top, changes: st.changes });
  await renderFiles();
}
// 트리 줄 자리에 이름 입력칸. Enter = 확정, Esc·포커스 잃음 = 취소.
function nameInput(row, value, selectTo, done) {
  const input = el('input', 'f-edit');
  input.value = value;
  const name = row.querySelector('.f-name');
  name.replaceWith(input);
  input.focus();
  input.setSelectionRange(0, selectTo ?? value.length);
  let finished = false;
  const finish = (ok) => {
    if (finished) return;
    finished = true;
    done(ok ? input.value.trim() : null);
  };
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') finish(true);
    else if (e.key === 'Escape') finish(false);
  });
  input.addEventListener('blur', () => finish(false));
  input.addEventListener('click', (e) => e.stopPropagation());
}
const rowOf = (abs) => [...$('files-tree').querySelectorAll('.f-row')].find((r) => r.dataset.abs && sameFile(r.dataset.abs, abs));

async function newEntry(dir, isDir) {
  if ($('files-search').value || $('files-only-changed').checked) {
    $('files-search').value = '';
    $('files-only-changed').checked = false;
  }
  if (!sameFile(dir, fx.root)) fx.open.add(dir);
  await renderFiles();
  // 그 폴더 바로 아래(맨 위 폴더면 트리 맨 위)에 임시 줄
  const parent = rowOf(dir);
  const depth = parent ? Number(parent.dataset.depth) + 1 : 0;
  const temp = fileRow(joinPath(dir, ''), '', depth, isDir);
  temp.classList.add('f-new');
  if (parent) parent.after(temp); else $('files-tree').prepend(temp);
  nameInput(temp, '', 0, async (name) => {
    temp.remove();
    if (!name) return;
    const r = await api.fileOp('create', fx.root, dir, { name, isDir });
    if (r.error) return toast(tr('ui.fm.createFail', { error: r.error }), true);
    await reloadTree();
    if (!isDir) { fx.active = r.path; renderFiles(); openViewer({ data: { cwd: fx.root } }, r.path, 0); }
  });
}

async function renameEntry(abs) {
  const row = rowOf(abs);
  if (!row) return;
  const old = basename(abs);
  const dot = old.lastIndexOf('.');
  nameInput(row, old, dot > 0 ? dot : old.length, async (name) => {
    if (!name || name === old) return renderFiles();
    const r = await api.fileOp('rename', fx.root, abs, name);
    if (r.error) { toast(tr('ui.fm.renameFail', { error: r.error }), true); return renderFiles(); }
    // 열린 탭·펼친 폴더·고른 파일도 새 경로를 따라간다
    const moved = (p) => (under(p, abs) ? r.path + p.slice(abs.length) : p);
    for (const d of docs) {
      const p = moved(d.abs);
      if (p === d.abs) continue;
      dropDocView(d.abs);
      d.abs = p;
      delete d.doc; // 옛 bimo-doc 주소는 옛 경로로 등록돼 있다
      // 확장자가 바뀌어 종류(글자 ↔ PDF·이미지)가 달라지면 새 종류로 다시 읽는다
      // 저장 안 한 글자 탭은 내용을 지키려고 글자 탭으로 둔다(닫았다 다시 열면 새 종류로)
      if (isCardFile(p) !== !!d.view && !d.dirty) Object.assign(d, { view: isCardFile(p), cm: null, dirty: false });
    }
    const wasActive = docActive;
    if (docActive) { docActive = moved(docActive); setPathText($('doc-path'), docActive); }
    fx.open = new Set([...fx.open].map(moved));
    if (fx.active) fx.active = moved(fx.active);
    if (wasActive && wasActive !== docActive) showDoc(docActive); else renderDocTabs();
    await reloadTree();
  });
}

async function trashEntry(abs, isDir) {
  const name = basename(abs);
  if (!await confirmBox(tr('ui.fm.trash'), `${tr(isDir ? 'ui.fm.trashFolder' : 'ui.fm.trashFile', { name })}${isDir ? `\n${tr('ui.fm.trashInside')}` : ''}\n${tr('ui.fm.trashRestore')}`, tr('ui.fm.delete'))) return;
  const r = await api.fileOp('trash', fx.root, abs);
  if (r.error) return toast(tr('ui.fm.deleteFail', { error: r.error }), true);
  // 지운 파일·폴더 안의 파일 탭은 닫는다(저장 안 한 내용도 같이 사라짐)
  const gone = docs.filter((d) => under(d.abs, abs));
  for (const d of gone) docs.splice(docs.indexOf(d), 1);
  dropDocView(abs);
  if (docActive && under(docActive, abs)) showDoc(docs[0]?.abs ?? null);
  else renderDocTabs();
  toast(tr('ui.fm.trashed', { name }));
  await reloadTree();
}

// F2: 파일 트리에서 고른 파일 이름 바꾸기 (입력칸·편집기·터미널에 있을 땐 그대로)
addEventListener('keydown', (e) => {
  // 사이드바 줄의 F2(프로젝트 이름 바꾸기)와 겹치지 않게 사이드바 안에서는 건너뛴다
  if (e.key !== 'F2' || $('files-panel').hidden || !fx.active || e.target.closest?.('input, textarea, .xterm, .CodeMirror, #sidebar')) return;
  e.preventDefault();
  renameEntry(fx.active);
});

// 파일 화면 편집기(CodeMirror 5). 탭마다 CodeMirror.Doc 하나 — 되돌리기·커서·스크롤이 탭별로 남는다.
// Ctrl+F 찾기(Enter 다음 / Shift+Enter 이전), Ctrl+S 저장, Esc 보드로. 언어는 파일 이름으로 고른다(모르면 글자만).
const editor = CodeMirror($('doc-code'), {
  theme: 'bimo',
  lineNumbers: true,
  styleActiveLine: true,
  matchBrackets: true,
  indentUnit: 2,
  tabSize: 4,
  extraKeys: {
    'Ctrl-S': () => saveDoc(), 'Cmd-S': () => saveDoc(),
    'Ctrl-F': 'findPersistent', 'Cmd-F': 'findPersistent',
    'Ctrl-H': 'replace', 'Cmd-Alt-F': 'replace',
    Esc: () => showDoc(null),
  },
});
function modeOf(file) {
  const info = CodeMirror.findModeByFileName(file.split(/[\\/]/).pop());
  return info && CodeMirror.modes[info.mode] ? info.mime || info.mode : null;
}
const docDirty = (d) => !!d.cm && !d.cm.isClean(d.clean);
// .md 는 고치는 대로 오른쪽 해석도 따라 바꾼다(잠깐 멈췄을 때)
let mdTimer = 0;
editor.on('change', () => {
  const d = docActive && docs.find((x) => sameFile(x.abs, docActive));
  if (!d) return;
  if (d.dirty !== docDirty(d)) { d.dirty = docDirty(d); renderDocTabs(); }
  if (isMd(d.abs)) { clearTimeout(mdTimer); mdTimer = setTimeout(() => renderMd(editor.getValue()), 250); }
});
// 남의 저장소 .md 를 열 수도 있다 — 입력·폼·내장 창은 지운다(눌렀을 때 앱 창이 다른 곳으로 넘어가지 않게)
// 탭 미리보기와 MD 카드가 같이 쓴다
const MD_PURIFY = { FORBID_TAGS: ['form', 'input', 'button', 'select', 'textarea', 'iframe', 'object', 'embed', 'style'], FORBID_ATTR: ['formaction', 'action'] };
const mdHtml = (text) => DOMPurify.sanitize(marked.parse(text), MD_PURIFY);
// 탭 해석: 맨 위 덩어리(문단·표·코드…)마다 원문 시작 줄(data-line, 0부터)을 달아 스크롤 맞추기·더블클릭 이동에 쓴다
function mdBlocks(text) {
  const toks = marked.lexer(text);
  let line = 0, html = '';
  for (const t of toks) {
    const one = [t];
    one.links = toks.links; // [글][ref] 꼴 링크
    if (t.type !== 'space') html += `<div class="md-blk" data-line="${line}">${marked.parser(one)}</div>`;
    line += (t.raw.match(/\n/g) || []).length;
  }
  return DOMPurify.sanitize(html, MD_PURIFY);
}
function renderMd(text) {
  const pv = $('doc-md'), top = pv.scrollTop;
  pv.innerHTML = mdBlocks(text);
  for (const pre of pv.querySelectorAll('pre')) { // 코드 복사(늘 보임). 글자는 CSS ::after 라 찾기에 안 걸린다
    const b = el('button', 'md-copy');
    b.type = 'button';
    b.dataset.t = tr('ui.md.copy');
    b.title = tr('ui.md.copyTip');
    b.setAttribute('aria-label', tr('ui.md.copyTip'));
    pre.append(b);
  }
  buildToc();
  mdMeasure();
  pv.scrollTop = top;
  if (!mdFind.hidden) mdFindRun(true, true); // 고쳐서 다시 그리면 칠만 다시(스크롤하면 편집기가 끌려간다)
}

// --- MD 보기: 스크롤 맞추기 · 해석 찾기 · 목차 · [원문 | 둘 다 | 미리보기] · 더블클릭 = 원문 그 줄로 ---
// 마지막으로 마우스·키를 쓴 쪽(mdLead)이 이끌고 다른 쪽이 따라간다(서로 되받아 흔들리지 않게)
let mdLead = 'ed', mdPos = []; // mdPos = [[원문 줄, 해석 y]] — 스크롤마다 재지 않게 렌더·크기 바뀔 때만 잰다
const mdModeOf = () => ($('docs').classList.contains('md-only') ? 'md' : $('docs').classList.contains('code-only') ? 'code' : 'both');
const mdBoth = () => !$('docs').hidden && $('docs').classList.contains('split') && mdModeOf() === 'both';
function mdMeasure() {
  mdPos = [...$('doc-md').querySelectorAll('.md-blk')].map((b) => [Number(b.dataset.line), b.offsetTop]);
  for (const b of $('doc-toc').children) b.top = b.h.offsetTop;
  paintTocHere();
}
new ResizeObserver(() => mdMeasure()).observe($('doc-md'));
$('doc-md').addEventListener('load', mdMeasure, true); // 그림이 늦게 뜨면 덩어리 높이가 바뀐다
// 덩어리 k 와 k+1 사이를 선형 보간. 끝까지 내리면 상대도 끝.
function syncMdFromEditor() {
  if (mdLead !== 'ed' || !mdBoth() || !mdPos.length) return;
  const pv = $('doc-md'), info = editor.getScrollInfo();
  if (info.top + info.clientHeight >= info.height - 2) return void (pv.scrollTop = pv.scrollHeight);
  const li = editor.lineAtHeight(info.top, 'local');
  const line = li + (info.top - editor.heightAtLine(li, 'local')) / Math.max(1, editor.defaultTextHeight());
  const k = Math.max(0, mdPos.findLastIndex(([l]) => l <= line));
  const [l0, y0] = mdPos[k], [l1, y1] = mdPos[k + 1] ?? [editor.lineCount(), pv.scrollHeight];
  pv.scrollTop = y0 + (y1 - y0) * Math.min(1, Math.max(0, (line - l0) / Math.max(1, l1 - l0)));
}
function syncEditorFromMd() {
  if (mdLead !== 'md' || !mdBoth() || !mdPos.length) return;
  const pv = $('doc-md'), y = pv.scrollTop;
  if (y + pv.clientHeight >= pv.scrollHeight - 2) return editor.scrollTo(null, editor.getScrollInfo().height);
  const k = Math.max(0, mdPos.findLastIndex(([, by]) => by <= y));
  const [l0, y0] = mdPos[k], [l1, y1] = mdPos[k + 1] ?? [editor.lineCount(), pv.scrollHeight];
  const line = l0 + (l1 - l0) * Math.min(1, Math.max(0, (y - y0) / Math.max(1, y1 - y0)));
  const li = Math.floor(line);
  editor.scrollTo(null, editor.heightAtLine(li, 'local') + (line - li) * editor.defaultTextHeight());
}
editor.on('scroll', () => { syncMdFromEditor(); if (mdModeOf() === 'code') paintTocHere(); });
$('doc-md').addEventListener('scroll', () => { syncEditorFromMd(); paintTocHere(); });
for (const ev of ['pointerdown', 'wheel', 'keydown', 'pointermove']) {
  editor.getWrapperElement().addEventListener(ev, () => { mdLead = 'ed'; }, { passive: true });
  $('doc-md').addEventListener(ev, () => { mdLead = 'md'; }, { passive: true });
}

// 해석 쪽 Ctrl+F(⌘F): CSS Custom Highlight 로 칠해 DOM 을 바꾸지 않는다. 원문 쪽은 CodeMirror 찾기 그대로.
const mdFind = el('div', 'md-find');
mdFind.hidden = true;
const mdFindIn = el('input');
mdFindIn.placeholder = tr('ui.md.findPh');
mdFindIn.spellcheck = false;
const mdFindN = el('span', 'md-find-n');
const mdFindBtn = (t, tip, f) => { const b = el('button', null, t); b.type = 'button'; b.title = tip; b.setAttribute('aria-label', tip); b.addEventListener('click', f); return b; };
let mdHits = [], mdHitAt = 0;
function mdFindRun(keep, still) {
  const q = mdFindIn.value.toLowerCase();
  mdHits = [];
  if (q) {
    const tw = document.createTreeWalker($('doc-md'), NodeFilter.SHOW_TEXT);
    for (let t; (t = tw.nextNode());) {
      const s = t.data.toLowerCase();
      for (let k = s.indexOf(q); k >= 0; k = s.indexOf(q, k + q.length)) { const r = new Range(); r.setStart(t, k); r.setEnd(t, k + q.length); mdHits.push(r); }
    }
  }
  if (!keep) mdHitAt = 0;
  mdHitAt = Math.min(mdHitAt, Math.max(0, mdHits.length - 1));
  mdFindShow(still);
}
function mdFindShow(still) {
  CSS.highlights.set('md-find', new Highlight(...mdHits));
  CSS.highlights.set('md-find-cur', new Highlight(...(mdHits[mdHitAt] ? [mdHits[mdHitAt]] : [])));
  mdFindN.textContent = mdFindIn.value ? `${mdHits.length ? mdHitAt + 1 : 0} / ${mdHits.length}` : '';
  const pv = $('doc-md'), r = mdHits[mdHitAt]?.getBoundingClientRect(), box = pv.getBoundingClientRect();
  if (!still && r && (r.top < box.top + 40 || r.bottom > box.bottom - 20)) { mdLead = 'md'; pv.scrollTop += r.top - box.top - box.height / 3; }
}
const mdFindStep = (d) => { if (!mdHits.length) return; mdHitAt = (mdHitAt + d + mdHits.length) % mdHits.length; mdFindShow(); };
function mdFindClose() { mdFind.hidden = true; mdHits = []; CSS.highlights.delete('md-find'); CSS.highlights.delete('md-find-cur'); }
mdFindIn.addEventListener('input', () => mdFindRun());
mdFindIn.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); mdFindStep(e.shiftKey ? -1 : 1); }
  else if (e.key === 'Escape') { e.stopPropagation(); mdFindClose(); }
});
mdFind.append(mdFindIn, mdFindN, mdFindBtn('↑', tr('ui.md.prev'), () => mdFindStep(-1)), mdFindBtn('↓', tr('ui.md.next'), () => mdFindStep(1)), mdFindBtn('×', tr('ui.md.findClose'), mdFindClose));
$('docs').append(mdFind); // 파일 화면을 닫으면 같이 숨는다
// 편집기·입력칸·터미널에서 누른 Ctrl+F 는 그쪽 것. 미리보기만 볼 때는 편집기에 포커스가 남아 있어도 해석 찾기.
addEventListener('keydown', (e) => {
  if (!mod(e) || e.shiftKey || e.altKey || e.code !== 'KeyF') return;
  const ds = $('docs'), t = e.target, mode = mdModeOf();
  if (ds.hidden || !ds.classList.contains('split') || mode === 'code') return;
  if (t !== mdFindIn && t.closest?.('input, textarea, [contenteditable="true"], .xterm') && !(mode === 'md' && t.closest('.CodeMirror'))) return;
  e.preventDefault();
  e.stopPropagation();
  const b = $('doc-md').getBoundingClientRect();
  Object.assign(mdFind.style, { top: `${b.top + 8}px`, right: `${innerWidth - b.right + 18}px` });
  mdFind.hidden = false;
  mdFindIn.focus();
  mdFindIn.select();
  if (mdFindIn.value) mdFindRun(true);
}, true);

// 보기 바꾸기: 전역 pref 하나(md 탭 모두 같은 보기)
const MD_MODES = [['code', 'ui.md.code'], ['both', 'ui.md.both'], ['md', 'ui.md.preview']];
const tocOn = () => pref.get('mdToc', '1') === '1';
function setMdMode(mode) {
  pref.set('mdMode', mode);
  $('docs').classList.toggle('md-only', mode === 'md');
  $('docs').classList.toggle('code-only', mode === 'code');
  $('doc-tools').querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
  if (mode === 'code') mdFindClose();
  editor.refresh();
  mdMeasure();
  if (mode === 'both') { mdLead = 'md'; syncEditorFromMd(); } // 다시 둘 다로: 원문을 해석 자리에 맞춘다
}
// showDoc 이 탭을 열 때마다 부른다. md 가 아니면 도구·목차·찾기를 걷는다.
function paintDocTools(md) {
  const bar = $('doc-tools');
  bar.hidden = !md;
  $('doc-toc').hidden = true; // 앞 탭 목차를 걷는다. md 면 renderMd 가 다시 만든다
  $('doc-toc').replaceChildren();
  if (!md) {
    $('docs').classList.remove('md-only', 'code-only');
    return mdFindClose();
  }
  if (!bar.childElementCount) {
    const toc = el('button', 'doc-toc-btn', tr('ui.md.toc'));
    toc.type = 'button';
    toc.title = tr('ui.md.tocTip');
    toc.addEventListener('click', () => { pref.set('mdToc', tocOn() ? '0' : '1'); buildToc(); mdMeasure(); });
    const seg = el('span', 'doc-seg');
    for (const [k, key] of MD_MODES) { const b = el('button', null, tr(key)); b.type = 'button'; b.dataset.mode = k; b.addEventListener('click', () => setMdMode(k)); seg.append(b); }
    bar.append(toc, seg);
  }
  setMdMode(pref.get('mdMode', 'both'));
}
// 목차: 해석의 h1~h4. 누르면 그 절로(원문만 볼 땐 원문 그 줄로). 지금 보는 절은 강조.
function buildToc() {
  const nav = $('doc-toc'), hs = [...$('doc-md').querySelectorAll('h1, h2, h3, h4')];
  nav.hidden = !tocOn() || !$('docs').classList.contains('split') || hs.length < 2;
  $('doc-tools').querySelector('.doc-toc-btn')?.setAttribute('aria-pressed', String(tocOn()));
  if (nav.hidden) return nav.replaceChildren();
  nav.replaceChildren(...hs.map((h) => {
    const b = el('button', `toc-${h.tagName.toLowerCase()}`, h.textContent);
    b.type = 'button';
    b.title = h.textContent;
    b.h = h;
    b.line = Number(h.closest('.md-blk')?.dataset.line || 0);
    b.addEventListener('click', () => {
      if (mdModeOf() === 'code') { editor.scrollTo(null, editor.heightAtLine(b.line, 'local')); editor.setCursor({ line: b.line, ch: 0 }); return; }
      mdLead = 'md';
      $('doc-md').scrollTop = h.offsetTop - 8;
    });
    return b;
  }));
}
function paintTocHere() {
  const nav = $('doc-toc');
  if (nav.hidden || !nav.childElementCount) return;
  const code = mdModeOf() === 'code';
  const y = code ? editor.lineAtHeight(editor.getScrollInfo().top, 'local') : $('doc-md').scrollTop + 24;
  const bs = [...nav.children], cur = bs.findLast((b) => (code ? b.line : b.top) <= y) ?? bs[0];
  if (cur.classList.contains('here')) return;
  bs.forEach((b) => b.classList.toggle('here', b === cur));
  cur.scrollIntoView({ block: 'nearest' });
}
$('doc-md').addEventListener('click', (e) => {
  const b = e.target.closest('.md-copy');
  if (!b) return;
  const pre = b.closest('pre');
  api.copy((pre.querySelector('code') ?? pre).textContent.replace(/\n$/, ''));
  b.dataset.t = tr('ui.md.copied');
  b.classList.add('done');
  setTimeout(() => { b.dataset.t = tr('ui.md.copy'); b.classList.remove('done'); }, 1200);
});
// 해석 더블클릭 = 원문 그 덩어리 줄로 이동·잠깐 강조(미리보기만 보던 중이면 둘 다로)
$('doc-md').addEventListener('dblclick', (e) => {
  const blk = e.target.closest('.md-blk');
  if (!blk || e.target.closest('a, .md-copy')) return;
  const line = Number(blk.dataset.line);
  if (mdModeOf() === 'md') setMdMode('both');
  mdLead = 'md';
  editor.setCursor({ line, ch: 0 });
  editor.scrollIntoView({ line, ch: 0 }, editor.getScrollInfo().clientHeight / 3);
  const cm = editor.getDoc(); // 1.6초 사이 탭을 바꿔도 그 문서에서 걷는다
  const h = cm.addLineClass(line, 'background', 'cm-jump'); // 줄 핸들로 걷어야 위에 줄이 들어와도 그 줄에서 걷힌다
  setTimeout(() => cm.removeLineClass(h, 'background', 'cm-jump'), 1600);
  editor.focus();
});
// 저장: 연 뒤 다른 곳(AI 등)에서 파일이 바뀌었으면 덮어쓸지 묻는다. 줄바꿈(CRLF/LF)은 원래 파일대로.
async function saveDoc() {
  const d = docActive && docs.find((x) => sameFile(x.abs, docActive));
  if (!d?.cm) return;
  const text = d.cm.getValue(d.eol);
  let res = await api.writeFile(d.abs, text, d.mtime, false);
  if (res.conflict) {
    if (!await confirmBox(tr('ui.doc.changedTitle'), tr('ui.doc.changedText', { name: basename(d.abs) }), tr('ui.doc.overwrite'))) return;
    res = await api.writeFile(d.abs, text, d.mtime, true);
  }
  if (res.error) return toast(tr('ui.doc.saveFail', { error: res.error }), true);
  d.mtime = res.mtime;
  d.clean = d.cm.changeGeneration();
  d.dirty = false;
  renderDocTabs();
  cards.forEach((c) => sameFile(c.data.path, d.abs) && refreshCard(c)); // 같은 파일 카드도 바로 새 내용으로
  toast(tr('ui.doc.saved', { name: basename(d.abs) }));
}

// 클립보드의 캡처 이미지(PNG Blob). 없으면 null.
async function clipboardPng() {
  try {
    for (const it of await navigator.clipboard.read()) if (it.types.includes('image/png')) return await it.getType('image/png');
  } catch {}
  return null;
}

// 터미널 경로 인식: C:\a\b.java, /a/b.ts, src/a.js, ./a.md, main.js 처럼 확장자가 있는 것 + 뒤의 :줄(:칸)
// 1 = 경로, 2 = 줄 번호
const PATH_RE = /((?:[A-Za-z]:[\\/]|\.{1,2}[\\/]|[\\/])?(?:[\w.\-@\[\]]+[\\/])*[\w\-@\[\]]+(?:\.[\w\-]+)*\.[A-Za-z][\w]{0,9})(?::(\d+)(?::\d+)?)?/g;

