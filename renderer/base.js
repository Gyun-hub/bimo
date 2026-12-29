// 감지할 AI CLI. 설치된 것만 런처에 버튼으로 나온다. PowerShell 은 항상.
const AGENTS = [
  ['claude', 'Claude Code'], ['codex', 'Codex (GPT)'], ['gemini', 'Gemini'], ['qwen', 'Qwen Code'], ['opencode', 'OpenCode'],
  ['aider', 'Aider'], ['cursor-agent', 'Cursor'], ['copilot', 'Copilot'], ['amp', 'Amp'],
];
const LABELS = { '': 'PowerShell', ...Object.fromEntries(AGENTS) };
const smoke = new URLSearchParams(location.search).get('smoke');
const $ = (id) => document.getElementById(id);
const viewport = $('viewport');
const boardEl = $('board');
const Term = window.Terminal.Terminal || window.Terminal;
const nodes = new Map(); // id -> { data, el, term, fit, agents?, rack? }
const cards = new Map(); // 문서 카드 id -> { data: { id, path, x, y, w, h }, el, body } (아래 '문서 카드' 절)
let view = { x: 0, y: 0, scale: 1 };
let winBuild = 0; // Windows 빌드 번호, xterm windowsPty 옵션용
// Mac 에선 Ctrl 대신 Cmd (Ctrl+클릭은 Mac 에서 우클릭이다)
const isMac = api.platform === 'darwin';
const mod = (e) => (isMac ? e.metaKey : e.ctrlKey);
const MOD_KEY = isMac ? 'Meta' : 'Control';
const ZOOM_MIN = 0.1;
const ZOOM_MAX = 4;
let topZ = 1;
let saveTimer;
// 시작 때 board.json 을 불러오기 전에는 저장하지 않는다. 그 사이 휠·Ctrl+휠 등의 save() 가 빈 보드로 덮어 세션·협업이 사라졌다.
let boardReady = false;
let schedules = []; // 예약 (아래 '예약' 절)

const basename = (p) => (p ? p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() : tr('ui.home'));
// 경로 한 줄: rtl 말줄임(앞부분 생략, 파일·폴더 이름은 보임) 안에서 글자 순서가 뒤집히지 않게 <bdi> 로 감싼다(style.css .path-rtl)
const setPathText = (node, text) => { node.classList.add('path-rtl'); node.replaceChildren(Object.assign(document.createElement('bdi'), { textContent: text })); node.title = text; };
const el = (tag, cls, text) => Object.assign(document.createElement(tag), cls ? { className: cls } : {}, text != null ? { textContent: text } : {});

// 선택값은 이 PC 에서만 기억하는 편의 기능이라 localStorage 로 충분하다.
const pref = {
  get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
};
// 아무것도 기억된 게 없으면 처음 설치한 것(업데이트 안내를 띄우지 않는다)
const firstRun = (() => { try { return localStorage.length === 0; } catch { return false; } })();
// 화면 언어: 설정값 → OS 언어(ko 면 한국어, 그 밖은 영어). 바꾸면 다시 시작해야 적용된다(동적 화면이 많아 실시간으로 다시 그리지 않는다).
const lang = ['ko', 'en'].includes(pref.get('lang')) ? pref.get('lang') : /^ko/i.test(navigator.language) ? 'ko' : 'en';
const tr = (k, v) => LOCALES.t(lang, k, v);
api.setLang?.(lang);
const STATUS = { running: tr('ui.status.running'), done: tr('ui.status.done'), error: tr('ui.status.error'), stopped: tr('ui.status.stopped') };
// index.html 고정 문구를 현재 언어로 덮어쓴다. 코드가 나중에 바꾸는 글자(접기 버튼 등)는 그 코드가 다시 쓴다.
document.documentElement.lang = lang;
document.querySelectorAll('[data-i18n]').forEach((e) => { e.textContent = tr(e.dataset.i18n); });
document.querySelectorAll('[data-i18n-title]').forEach((e) => { e.title = tr(e.dataset.i18nTitle); });
document.querySelectorAll('[data-i18n-aria]').forEach((e) => e.setAttribute('aria-label', tr(e.dataset.i18nAria)));
document.querySelectorAll('[data-i18n-ph]').forEach((e) => { e.placeholder = tr(e.dataset.i18nPh); });
// CSS ::before/::after 글자는 변수로 넘긴다
document.documentElement.style.setProperty('--t-drop-cancel', JSON.stringify(tr('ui.import.dropCancel')));
document.documentElement.style.setProperty('--t-perm', JSON.stringify(`${tr('ui.inbox.perm')} · `));
// 터미널 글꼴 크기 10~20, 이상한 값은 기본 13
const fontSize = (v = pref.get('fontSize')) => Math.min(20, Math.max(10, Math.round(Number(v)) || 13));

// --- 보드 ---

let zsTimer;
function applyView() {
  const { x, y, scale: s } = view;
  boardEl.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
  viewport.style.backgroundSize = `${24 * s}px ${24 * s}px`;
  viewport.style.backgroundPosition = `${x}px ${y}px`;
  // 목록에 없는 배율(Ctrl+휠로 73% 등)은 숨긴 첫 항목에 적어 보인다
  const z = $('zoom'), pct = Math.round(s * 100);
  z.value = String(pct / 100);
  if (z.selectedIndex < 1) { $('zoom-now').textContent = `${pct}%`; z.selectedIndex = 0; }
  // 멀리 보기 덮개: 이름 글자는 배율을 거꾸로 곱해 화면에서 늘 비슷한 크기로
  boardEl.classList.toggle('far', s <= FAR_SCALE);
  boardEl.style.setProperty('--inv', 1 / s);
  // PDF 카드 역보정 배율(style.css .doc-card iframe). 확대일 때만 — 축소 때도 하면 뷰어 도구 막대가 화면 실제 크기로 그려져 세션보다 커 보인다.
  // 휠마다 바꾸면 PDF 가 매번 다시 그려져 버벅여 멈춘 뒤에 반영한다.
  clearTimeout(zsTimer);
  zsTimer = setTimeout(() => boardEl.style.setProperty('--zs', Math.max(1, view.scale)), 180);
  drawMinimap();
}

function save() {
  $('empty').hidden = nodes.size + cards.size > 0;
  renderSidebar();
  renderGroups();
  drawMinimap();
  syncRoster();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => boardReady && api.saveBoard(boardData()), 300);
}
// 창을 닫기 직전용. 300ms 디바운스를 기다리면 마지막 변경(훅이 바꾼 sessionId 등)이 저장되지 않는다.
function flushSave() {
  save();
  clearTimeout(saveTimer);
  if (boardReady) api.saveBoard(boardData());
}

// board.json 에 저장하는 내용. 프로젝트 색(groupColors)도 여기 들어가 재실행해도 유지된다.
const boardData = () => ({ view, nodes: [...nodes.values()].map((n) => n.data), cards: [...cards.values()].map((c) => c.data), links, groupColors, schedules });

