// --- 파일 탭 화면: 트리·경로 링크로 연 파일이 헤더 아래 탭으로 쌓이고 보드 자리를 덮는다 ---
// [보드] 탭 = 터미널 화면. 파일 탭은 × 를 누르기 전까지 남는다(앱이 켜져 있는 동안). .md 는 왼쪽 원문 / 오른쪽 해석.
const docs = []; // { abs, line }
let docActive = null; // 지금 보는 파일 경로, null = 보드
const isMd = (abs) => /\.(md|markdown)$/i.test(abs);
const sameFile = (a, b) => (isMac ? a === b : a.toLowerCase() === b.toLowerCase());
// 닫히거나 지워지거나 경로가 바뀐 보기 탭(PDF·이미지)의 img/iframe 을 비운다. p = 그 파일 또는 그 파일이 든 폴더.
const dropDocView = (p) => { const b = $('doc-view'); if (b.dataset.abs && under(b.dataset.abs, p)) { b.replaceChildren(); delete b.dataset.abs; } };

// asTab: PDF·이미지를 카드 대신 파일 탭에 보기 전용으로 (파일 메뉴에서 고른 경우만)
function openViewer(n, abs, line, asTab = false) {
  if (isCardFile(abs) && !asTab) return openCard(abs); // PDF·이미지는 글자 탭 대신 보드 위 카드로
  const d = docs.find((x) => sameFile(x.abs, abs));
  if (d) d.line = line;
  else docs.push({ abs, line, view: isCardFile(abs) });
  showDoc(abs);
}
function renderDocTabs() {
  const bar = $('doc-tabs');
  bar.hidden = !docs.length;
  document.body.classList.toggle('has-docs', !!docs.length);
  const board = el('button', `doc-tab board${docActive ? '' : ' on'}`, tr('ui.doc.board'));
  board.addEventListener('click', () => showDoc(null));
  bar.replaceChildren(board, ...docs.map((d) => {
    const t = el('div', `doc-tab${docActive && sameFile(d.abs, docActive) ? ' on' : ''}`);
    t.title = d.abs;
    t.classList.toggle('dirty', !!d.dirty);
    t.append(el('span', 'doc-name', basename(d.abs)));
    const x = el('button', 'doc-x', '×');
    x.setAttribute('aria-label', tr('ui.doc.close', { name: basename(d.abs) }));
    x.addEventListener('click', (e) => { e.stopPropagation(); closeDoc(d.abs); });
    t.append(x);
    t.addEventListener('click', () => showDoc(d.abs));
    t.addEventListener('auxclick', (e) => { if (e.button === 1) closeDoc(d.abs); }); // 휠 버튼 클릭으로도 닫기
    t.addEventListener('contextmenu', (e) => openTabMenu(e, d.abs));
    return t;
  }));
  bar.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
// 파일 탭 오른쪽 클릭: 닫기 묶음 + 경로 복사·파일 서랍에서 보기·탐색기에서 보기. 닫기는 탭마다 closeDoc(고친 탭은 확인, 취소하면 남는다).
function openTabMenu(e, abs) {
  e.preventDefault();
  e.stopPropagation();
  closeGroupMenu();
  const item = (label, fn) => {
    const b = el('button', 'gm-item', label);
    b.addEventListener('click', () => { closeFileMenu(); fn(); });
    return b;
  };
  const closeEach = async (list) => { for (const d of list) await closeDoc(d.abs); };
  const i = docs.findIndex((x) => sameFile(x.abs, abs));
  showFileMenu(e, [
    item(tr('ui.fm.openCard'), () => openCard(abs)), el('div', 'gm-sep'),
    item(tr('ui.tab.close'), () => closeDoc(abs)),
    item(tr('ui.tab.closeOthers'), () => closeEach(docs.filter((d) => !sameFile(d.abs, abs)))),
    item(tr('ui.tab.closeRight'), () => closeEach(docs.slice(i + 1))),
    item(tr('ui.tab.closeAll'), () => closeEach([...docs])),
    el('div', 'gm-sep'),
    item(tr('ui.fm.copyPath'), () => { api.copy(abs); toast(tr('ui.fm.copiedPath')); }),
    item(tr('ui.tab.showInFiles'), () => showInFiles(abs)),
    item(tr(isMac ? 'ui.fm.revealMac' : 'ui.fm.reveal'), () => api.fileOp('reveal', dirOf(abs), abs, null)),
  ]);
  e.currentTarget?.classList.add('menu-on'); // 어느 탭의 메뉴인지 보이게(메뉴를 닫으면 closeFileMenu 가 걷는다)
}
// 파일 서랍에서 보기: 그 파일이 든 프로젝트 폴더(지금 서랍 폴더 → 사이드바 폴더 중 가장 깊은 것 → 파일의 폴더)를 열고 그 줄까지 펼쳐 고른다
async function showInFiles(abs) {
  const base = fx.root && under(abs, fx.root) ? fx.root
    : folders.map((f) => f.path).filter((p) => p && under(abs, p)).sort((a, b) => b.length - a.length)[0] ?? dirOf(abs);
  await openFiles(base);
  if (!fx.root || !samePath(fx.root, base)) return;
  $('files-search').value = '';
  $('files-only-changed').checked = false;
  let p = base;
  for (const part of (relTo(base, abs) ?? '').split('/').slice(0, -1)) fx.open.add(p = joinPath(p, part));
  const row = joinPath(p, basename(abs)); // 트리 줄과 같은 형식(구분자)으로 맞춰야 강조·스크롤이 된다
  fx.active = row;
  await renderFiles();
  rowOf(row)?.scrollIntoView({ block: 'center' });
}

// --- 빠른 파일 열기 (Ctrl+P / ⌘P): 고른 세션 폴더 → 사이드바에서 고른 폴더 기준으로 파일 이름 찾기 ---
// 터미널 포커스 중엔 가로채지 않는다(셸·CLI 의 Ctrl+P = 이전 명령). 파일 서랍 머리 버튼으로도 연다.
const qo = { root: null, q: null, items: [], sel: 0, timer: 0, ticket: 0 };
function openQuick(root = focused?.data.cwd || cwd) {
  if (!root) return toast(tr('ui.qo.noRoot'), true);
  closeFileMenu();
  Object.assign(qo, { root, q: null, items: [] });
  $('qo-input').value = '';
  $('quick-open').hidden = false;
  $('qo-input').focus();
  renderQuick();
}
function closeQuick() {
  clearTimeout(qo.timer);
  qo.ticket++;
  $('quick-open').hidden = true;
}
async function renderQuick() {
  clearTimeout(qo.timer);
  const q = $('qo-input').value.trim(), root = qo.root, ticket = ++qo.ticket;
  let items;
  if (q) {
    const found = await api.searchFiles(root, q).catch(() => []); // 찾기가 실패해도 창은 그대로
    items = (Array.isArray(found) ? found : []).slice(0, 50).map((r) => ({ abs: joinPath(root, r.replace(/\//g, sepOf(root))), name: r.split('/').pop(), sub: r.includes('/') ? r.slice(0, r.lastIndexOf('/')) : '' }));
  } else items = docs.map((d) => ({ abs: d.abs, name: basename(d.abs), sub: relTo(root, d.abs)?.split('/').slice(0, -1).join('/') ?? dirOf(d.abs) }));
  if (ticket !== qo.ticket || $('quick-open').hidden) return;
  Object.assign(qo, { q, items });
  $('qo-list').replaceChildren(...(items.length ? items.map((it, i) => {
    const li = el('li', 'qo-item');
    li.setAttribute('role', 'option');
    li.title = it.abs;
    const sub = el('span', 'qo-sub');
    sub.append(el('bdi', null, it.sub)); // rtl(앞부분 생략) 안에서도 '.github/x' 의 글자 순서가 뒤집히지 않게
    li.append(el('span', 'qo-name', it.name), sub);
    li.addEventListener('pointerdown', (e) => e.preventDefault()); // 입력칸 포커스를 잃지 않게
    li.addEventListener('click', () => pickQuick(i));
    return li;
  }) : [el('li', 'qo-none', tr(q ? 'ui.files.noMatch' : 'ui.qo.empty'))]));
  selQuick(0);
}
function selQuick(i) {
  qo.sel = i;
  [...$('qo-list').querySelectorAll('.qo-item')].forEach((li, j) => li.setAttribute('aria-selected', j === i));
  $('qo-list').querySelectorAll('.qo-item')[i]?.scrollIntoView({ block: 'nearest' });
}
async function pickQuick(i = qo.sel) {
  if (qo.q !== $('qo-input').value.trim()) { await renderQuick(); i = 0; } // 입력 직후 Enter: 결과를 먼저 받는다
  if (qo.q !== $('qo-input').value.trim()) return; // 그 사이 더 친 글자·Enter 연타: 낡은 결과를 열지 않는다
  const it = qo.items[i];
  if (!it || $('quick-open').hidden) return;
  closeQuick();
  openViewer({ data: { cwd: qo.root } }, it.abs, 0);
}
$('qo-input').addEventListener('input', () => { clearTimeout(qo.timer); qo.timer = setTimeout(renderQuick, 120); });
$('qo-input').addEventListener('keydown', (e) => {
  const n = qo.items.length;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (n) selQuick((qo.sel + (e.key === 'ArrowDown' ? 1 : n - 1)) % n); }
  else if (e.key === 'Enter') { e.preventDefault(); pickQuick(); }
  else if (e.key === 'Escape') { e.stopPropagation(); closeQuick(); }
});
addEventListener('pointerdown', (e) => { if (!$('quick-open').hidden && !e.target.closest('#quick-open, #files-quick')) closeQuick(); });
addEventListener('keydown', (e) => {
  if (!mod(e) || e.shiftKey || e.altKey || e.code !== 'KeyP' || e.target.closest?.('.xterm')) return;
  e.preventDefault();
  $('quick-open').hidden ? openQuick() : closeQuick();
});
$('files-quick').addEventListener('click', () => ($('quick-open').hidden ? openQuick(fx.root || undefined) : closeQuick()));
async function showDoc(abs) {
  // 떠나는 탭의 오른쪽 해석 스크롤을 기억해 두었다가 돌아오면 그 자리로(편집기 쪽은 Doc 이 기억한다)
  const prev = docActive && docs.find((x) => sameFile(x.abs, docActive));
  if (prev && !$('docs').hidden) prev.mdTop = $('doc-md').scrollTop;
  docActive = abs;
  renderDocTabs();
  $('docs').hidden = !abs;
  nodes.forEach((n) => n.fit.fit()); // 탭 줄이 생기거나 없어지면 보드 높이가 바뀐다
  if (!abs) return;
  const d = docs.find((x) => sameFile(x.abs, abs));
  const md = isMd(abs);
  $('docs').classList.toggle('split', md);
  paintDocTools(md);
  setPathText($('doc-path'), abs);
  $('doc-ext').hidden = true;
  $('docs').classList.toggle('view', !!d.view);
  if (d.view) return showDocView(d);
  // 고치지 않은 탭은 열 때마다 다시 읽어 AI 가 고친 내용이 바로 보이게. 고치던 탭은 그대로 둔다.
  if (!d.cm || !docDirty(d)) {
    const r = await api.readFile(abs);
    if (docActive !== abs) return;
    if (r.error) {
      d.cm = null;
      $('doc-ext').hidden = false; // 미리보기 못 하는 파일(큼·바이너리)은 OS 앱으로
      editor.swapDoc(CodeMirror.Doc(r.error));
      editor.setOption('readOnly', true);
      $('doc-md').replaceChildren();
      return;
    }
    const eol = r.text.includes('\r\n') ? '\r\n' : '\n';
    if (!d.cm) {
      d.cm = CodeMirror.Doc(r.text, modeOf(abs));
      d.clean = d.cm.changeGeneration();
    } else if (r.mtime !== d.mtime && d.cm.getValue(eol) !== r.text) {
      const { left, top } = editor.getScrollInfo();
      const cur = d.cm.getCursor();
      d.cm.setValue(r.text);
      d.cm.setCursor(cur);
      d.clean = d.cm.changeGeneration();
      requestAnimationFrame(() => editor.scrollTo(left, top));
    }
    d.mtime = r.mtime;
    d.eol = eol;
  }
  editor.setOption('readOnly', false);
  if (editor.getDoc() !== d.cm) editor.swapDoc(d.cm);
  editor.refresh();
  if (md) renderMd(d.cm.getValue()); else $('doc-md').replaceChildren();
  if (d.line > 0) {
    const line = Math.min(d.line, d.cm.lineCount()) - 1;
    d.cm.setCursor({ line, ch: 0 });
    mdLead = 'ed'; // setMdMode('both') 가 해석을 이끌게 둔 것을 되돌린다: 편집기 줄에 해석이 따라온다
    editor.scrollIntoView({ line, ch: 0 }, editor.getScrollInfo().clientHeight / 2);
    if (md) syncMdFromEditor();
    const h = d.cm.addLineClass(line, 'background', 'cm-jump'); // 줄 핸들로 걷는다(위에 줄이 들어와도)
    setTimeout(() => d.cm.removeLineClass(h, 'background', 'cm-jump'), 1600);
    d.line = 0; // 줄 이동은 처음 한 번만. 다음부터는 보던 자리로
  } else if (md) $('doc-md').scrollTop = d.mdTop || 0;
  editor.focus();
}
// PDF·이미지 탭: 카드와 같은 api.openDoc 주소를 img/iframe 으로. 읽기 전용이라 저장·고침 표시 없음.
async function showDocView(d) {
  const r = d.doc ?? await api.openDoc(d.abs).catch((err) => ({ error: err.message }));
  if (!sameFile(docActive ?? '', d.abs)) return;
  const box = $('doc-view');
  if (r?.error || !r?.url) {
    $('doc-ext').hidden = false;
    delete box.dataset.abs;
    return box.replaceChildren(el('p', 'doc-msg', r?.error || tr('ui.doc.openFail')));
  }
  d.doc = r;
  if (box.dataset.abs === d.abs && box.firstElementChild?.src) return; // 같은 탭으로 돌아오면 PDF 페이지 자리를 그대로
  const v = r.type === 'application/pdf' ? el('iframe') : el('img');
  v.src = v.tagName === 'IFRAME' ? `${r.url}#navpanes=0` : r.url;
  if (v.tagName === 'IMG') v.alt = basename(d.abs); else v.title = basename(d.abs);
  box.dataset.abs = d.abs;
  box.replaceChildren(v);
}
async function closeDoc(abs) {
  const i = docs.findIndex((x) => sameFile(x.abs, abs));
  if (i < 0) return;
  if (docs[i].dirty && !await confirmBox(tr('ui.doc.unsavedTitle'), tr('ui.doc.unsavedText', { name: basename(abs) }), tr('ui.close'))) return;
  docs.splice(i, 1);
  dropDocView(abs);
  if (docActive && sameFile(docActive, abs)) showDoc(docs[Math.min(i, docs.length - 1)]?.abs ?? null);
  else renderDocTabs();
  if (!docs.length) nodes.forEach((n) => n.fit.fit());
}
// 해석된 마크다운 속 링크: 웹 주소는 브라우저로, 상대 경로 파일은 탭으로. 앱 창이 다른 페이지로 넘어가지 않게 막는다.
$('doc-md').addEventListener('click', async (e) => {
  const a = e.target.closest('a[href]');
  if (!a) return;
  e.preventDefault();
  const href = a.getAttribute('href');
  if (/^https?:/i.test(href)) return api.openUpdate(href);
  if (href.startsWith('#')) return;
  const dir = docActive.replace(/[\\/][^\\/]+$/, '');
  const [abs] = await api.resolveFiles(dir, [decodeURIComponent(href.split('#')[0])]);
  if (abs) openViewer(null, abs, 0);
});
// .md 원문/해석 경계 끌기. 비율은 이 PC 에서 기억한다(20~80%).
let docLeft = Number(pref.get('docLeft', '50')) || 50;
$('docs').style.setProperty('--doc-left', `${docLeft}%`);
document.querySelector('.doc-split').addEventListener('pointerdown', (e) => {
  const grip = e.currentTarget, w = grip.parentElement.clientWidth;
  grip.classList.add('on');
  drag(e, (dx) => {
    docLeft = Math.max(20, Math.min(80, docLeft + (dx / w) * 100));
    $('docs').style.setProperty('--doc-left', `${docLeft}%`);
  }, () => { grip.classList.remove('on'); pref.set('docLeft', String(Math.round(docLeft))); });
});
// Esc: 파일 화면에서 보드로 (탭은 남는다)
addEventListener('keydown', (e) => { if (e.key === 'Escape' && docActive && !e.target.closest?.('input, textarea, .xterm')) showDoc(null); });

// 파일을 세션 창에 끌어 놓으면 입력칸에 @경로. 세션 폴더 안이면 상대 경로, 밖이면 전체 경로.
let fileDrag = null;
boardEl.addEventListener('dragover', (e) => {
  if (!fileDrag) return;
  const n = nodeOfEl.get(e.target.closest?.('.node'));
  document.querySelectorAll('.node.file-drop').forEach((x) => x !== n?.el && x.classList.remove('file-drop'));
  if (!n) return;
  e.preventDefault();
  e.stopPropagation();
  e.dataTransfer.dropEffect = 'copy';
  n.el.classList.add('file-drop');
}, true);
boardEl.addEventListener('drop', (e) => {
  if (!fileDrag) return;
  const n = nodeOfEl.get(e.target.closest?.('.node'));
  if (!n) return;
  e.preventDefault();
  e.stopPropagation();
  n.el.classList.remove('file-drop');
  insertPaths(n, [fileDrag]);
  fileDrag = null;
}, true);
function insertPaths(n, files) {
  api.write(n.data.id, files.map((f) => {
    const p = (n.data.cwd && relTo(n.data.cwd, f)) || f.replace(/\\/g, '/'); // || : 홈 폴더 세션(cwd '')이면 '' 가 아니라 전체 경로
    return /\s/.test(p) ? `@"${p}" ` : `@${p} `;
  }).join(''));
  n.term.focus();
  setFocused(n);
}

// 탐색기(Finder)에서 끌어온 파일: 세션 창 위에 놓으면 입력칸에 @경로, 빈 곳에 놓으면 큰 창으로 보기
const osFiles = (e) => !fileDrag && !importDrag && e.dataTransfer?.types.includes('Files');
viewport.addEventListener('dragover', (e) => {
  if (!osFiles(e)) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
  const n = nodeOfEl.get(e.target.closest?.('.node'));
  document.querySelectorAll('.node.file-drop').forEach((x) => x !== n?.el && x.classList.remove('file-drop'));
  n?.el.classList.add('file-drop');
}, true);
viewport.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.querySelectorAll('.node.file-drop').forEach((x) => x.classList.remove('file-drop')); });
viewport.addEventListener('drop', (e) => {
  if (!osFiles(e)) return;
  e.preventDefault();
  e.stopPropagation();
  document.querySelectorAll('.node.file-drop').forEach((x) => x.classList.remove('file-drop'));
  const files = [...e.dataTransfer.files].map((f) => api.pathOfFile(f)).filter(Boolean);
  if (!files.length) return;
  const n = nodeOfEl.get(e.target.closest?.('.node'));
  if (n) insertPaths(n, files);
  else dropMenu(e, files[0]);
}, true);
// 파일 패널에서 끌어 온 파일을 보드 빈 곳에 놓으면(세션 창 위는 위 boardEl 처리가 먼저 @경로로 받는다) 카드/탭 메뉴. 폴더 줄은 끌 수 없다.
const emptyDrop = (e) => !e.target.closest?.('.node, #corner, #cast, #keys, #inbox, #color-pop');
viewport.addEventListener('dragover', (e) => { if (fileDrag && emptyDrop(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
viewport.addEventListener('drop', (e) => {
  if (!fileDrag || !emptyDrop(e)) return;
  e.preventDefault();
  const abs = fileDrag;
  fileDrag = null;
  dropMenu(e, abs);
});
// 놓은 자리에 "보드 위 카드로 / 새 탭으로". 카드는 놓은 보드 좌표(왼쪽 위)에 만든다.
function dropMenu(e, abs) {
  const r = viewport.getBoundingClientRect();
  const at = { x: Math.round((e.clientX - r.left - view.x) / view.scale), y: Math.round((e.clientY - r.top - view.y) / view.scale) };
  const item = (label, fn) => { const b = el('button', 'gm-item', label); b.addEventListener('click', () => { closeFileMenu(); fn(); }); return b; };
  closeGroupMenu();
  showFileMenu(e, [item(tr('ui.fm.openCard'), () => openCard(abs, at)), item(tr('ui.fm.openTab'), () => openViewer({ data: {} }, abs, 0, true))]);
}
// 창 밖(헤더·사이드바)에 떨어뜨려도 앱이 그 파일로 넘어가 버리지 않게
addEventListener('dragover', (e) => { if (osFiles(e)) e.preventDefault(); });
addEventListener('drop', (e) => { if (osFiles(e)) e.preventDefault(); });

