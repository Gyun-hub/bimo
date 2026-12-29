// --- 버전·업데이트: 헤더 버전 글자를 누르면 바로 확인. 새 버전이 오면 위쪽 막대로 알린다 ---
api.appVersion().then((v) => {
  $('app-version').textContent = `v${v}`;
  $('set-version').textContent = `v${v}`;
  if (firstRun) pref.set('newsSeen', v);
  if (pref.get('newsSeen', '') !== v && CHANGES.some((c) => c.v === v)) openNews(v);
});

// 업데이트 뒤 처음 켜면 바뀐 점 목록. "닫기" 는 다음에 켤 때 또 뜨고, "다시 보지 않기" 는 이 버전에서 다시 안 뜬다.
// 버전을 올릴 때 맨 위에 한 덩어리 추가한다.
const CHANGES = [
  { v: '1.4.1', items: [
    { ko: '업데이트하거나 다시 켠 직후, 보드를 다 불러오기 전에 휠·확대·끌기 등을 하면 세션과 협업 연결이 사라지던 문제를 고쳤습니다. 이제 보드를 불러오기 전에는 저장하지 않고, 백업 파일에는 앱을 켤 때의 상태가 남습니다.', en: 'Fixed sessions and collaboration links disappearing when you scrolled, zoomed or dragged right after updating or restarting, before the board finished loading. The board is no longer saved until it has loaded, and the backup file keeps the state from app start.' },
    { ko: '세션 머리 [협업] 버튼을 누르면 목록 없이 바로 보드에서 협업할 세션을 고릅니다. 여러 개를 이어서 고를 수 있고, 이미 이은 세션을 누르면 끊습니다. Esc 또는 빈 곳을 누르면 끝납니다.', en: 'The [Collab] button in a session header now lets you pick sessions straight from the board, without a list. Pick several in a row; clicking a session that is already linked unlinks it. Press Esc or click an empty spot to finish.' },
    { ko: '협업 연결을 끊을 때(연결선 누르기, 이은 세션 누르기) 확인 창을 띄웁니다.', en: 'Unlinking a collaboration (clicking a cable or a linked session) now asks for confirmation.' },
    { ko: '터미널에서 Space 를 짧게 누르면 공백, 꾹 누르면 공백 없이 이동 모드가 됩니다(전에는 공백이 먼저 들어간 뒤 이동 모드가 됐습니다).', en: 'In the terminal, a short Space press types a space and holding it enters move mode without typing one (before, a space was typed first).' },
  ] },
  { v: '1.4.0', items: [
    { ko: '머리줄이 메뉴 막대로 바뀌었습니다. [Bimo ▾] 는 설정·단축키·바뀐 점·업데이트 확인·종료, [세션] 은 새 세션·가져오기·예약·여러 세션에 보내기, [보기] 는 사이드바·파일 패널·단축키 안내·정렬 등입니다. 키보드 ←→↑↓ 로도 움직입니다.', en: 'The header is now a menu bar: [Bimo ▾] for settings, shortcuts, what\'s new, update check and quit; [Session] for new session, import, schedules and send to multiple sessions; [View] for the sidebar, file panel, shortcut hints, tidy and more. Arrow keys move through the menus too.' },
    { ko: '새 세션은 보드 빈 곳을 오른쪽 클릭하거나 Ctrl+N(⌘N), [세션] > 새 세션… 으로 엽니다. 오른쪽 클릭한 자리에 세션이 놓입니다. 오른쪽 위 [+ 새 세션] 버튼은 없어졌습니다.', en: 'Open a new session by right-clicking an empty spot on the board, pressing Ctrl+N (⌘N), or choosing [Session] > New session…. A right-click places the session where you clicked. The [+ New session] button at the top right has been removed.' },
    { ko: '설정 창이 [일반 | 사용량 | 단축키] 탭으로 나뉘었습니다.', en: 'Settings are now split into [General | Usage | Shortcuts] tabs.' },
    { ko: '사용량 표시 모양을 고를 수 있습니다(설정 > 사용량): 물 채움·두 줄 막대·숫자·이중 링·배터리. 사용량 창에 [다시 조회] 버튼이 생겼습니다.', en: 'Choose how usage is shown (Settings > Usage): water fill, two bars, numbers, double ring or battery. The usage box now has a [Refresh] button.' },
    { ko: 'Markdown 파일 탭: 원문과 해석의 스크롤이 맞춰지고, 해석에서 Ctrl+F 로 찾고, 목차를 볼 수 있습니다. [원문 | 둘 다 | 미리보기] 를 고르고, 코드 블록은 [복사] 로 복사하며, 해석을 더블클릭하면 원문의 그 줄로 갑니다.', en: 'Markdown file tabs: source and preview scroll together, Ctrl+F searches the preview, and a table of contents is available. Switch between [Source | Both | Preview], copy code blocks with [Copy], and double-click the preview to jump to that line in the source.' },
    { ko: '연결선이 더 잘 보이고 보드를 줄여도 가늘어지지 않습니다. 시작할 때 보드를 불러오는 동안 "불러오는 중" 을 보여 줍니다.', en: 'Cables are easier to see and no longer get thinner when you zoom out. "Loading" is shown while the board loads at startup.' },
    { ko: '한글 입력: 조합 중 Alt+Backspace 로 지운 글이 다시 나타나던 문제를 고쳤습니다.', en: 'Korean input: fixed text deleted with Alt+Backspace during composition coming back.' },
  ] },
  { v: '1.3.5', items: [
    { ko: '한글을 치다 바로 Alt+Enter 로 줄을 바꾸면 앞 문장이나 마지막 글자가 한 번 더 들어가던 문제를 고쳤습니다.', en: 'Fixed the previous sentence or last character being typed again when pressing Alt+Enter right after typing Korean.' },
  ] },
  { v: '1.3.4', items: [
    { ko: '예약 출력에 "열린 세션에 넣기"가 생겼습니다. 새 세션을 열지 않고 보드에 열린 세션에 프롬프트를 이어서 넣습니다. 그 세션이 일하는 중이면 넣지 않습니다.', en: 'Schedules can now send the prompt "Into open session": it continues a session already open on the board instead of starting a new one. Skipped while that session is busy.' },
    { ko: 'Bimo 창이 최소화되거나 가려져 있으면 "세션 열기" 예약이 "90초 안에 준비되지 않아" 실패하던 문제를 고쳤습니다.', en: 'Fixed "Open session" schedules failing with "not ready within 90 seconds" while the Bimo window was minimized or hidden.' },
  ] },
  { v: '1.3.3', items: [
    { ko: '파일 서랍이 오른쪽 패널로 옮겨졌습니다. 오른쪽 위 버튼으로 열고 닫고, 왼쪽 가장자리를 끌어 폭을 바꿉니다.', en: 'The file drawer is now a right-side panel. Open or close it with the button at the top right, and drag its left edge to resize.' },
    { ko: '파일을 보드에 끌어 놓으면 카드로 볼지 탭으로 볼지 고릅니다. Markdown·코드 파일도 보드 카드로 열립니다.', en: 'Drop a file on the board to choose between a card and a tab. Markdown and code files can now open as board cards too.' },
    { ko: '오른쪽 아래 배율을 50~105% 중에서 고릅니다. 트랙패드 핀치·두 손가락 이동이 더 부드러워졌습니다.', en: 'Pick a zoom level from 50–105% at the bottom right. Trackpad pinch and two-finger panning are smoother.' },
    { ko: '한글 입력: 조합 중 다른 곳을 누르면 글자가 사라지거나 겹쳐 보이던 문제, 빠르게 칠 때 앞 글이 다시 들어가던 문제를 고쳤습니다.', en: 'Korean input: fixed characters vanishing or doubling when clicking elsewhere mid-composition, and earlier text being re-entered when typing fast.' },
    { ko: 'Alt+Backspace 로 지운 직후 친 글이 지워지던 문제를 고쳤습니다.', en: 'Fixed text typed right after Alt+Backspace being erased.' },
    { ko: 'Windows 클립보드 기록(Win+V)으로 붙여넣기가 안 되던 문제를 고쳤습니다.', en: 'Fixed pasting from Windows clipboard history (Win+V).' },
  ] },
  { v: '1.3.2', items: [
    { ko: '파일 탭에서 아래 보내기 줄이 문서 마지막 줄을 가리던 문제를 고쳤습니다.', en: 'Fixed the send bar at the bottom covering the last lines of a document in file tabs.' },
  ] },
  { v: '1.3.1', items: [
    { ko: '한글을 칠 때 단어 끝 글자가 빠지던 문제를 고쳤습니다(예: \'다니고 있는\' 이 \'다니 있는\' 으로 들어감).', en: 'Fixed the last syllable of a Korean word being dropped while typing (e.g. \'다니고 있는\' came out as \'다니 있는\').' },
  ] },
  { v: '1.3.0', items: [
    { ko: '사이드바를 새로 디자인했습니다. 프로젝트 이름만 한 줄로 보이고, "고정" 과 "전체 프로젝트" 칸, 보드에 세션이 열린 것만 보는 [열린 것만] 필터가 생겼습니다. 줄을 누르면 보드가 그 프로젝트로 이동합니다.', en: 'Redesigned sidebar: one line per project name, "Pinned" and "All projects" sections, and an [Open only] filter for projects with sessions on the board. Click a row to move the board to that project.' },
    { ko: '줄의 ⋯ 메뉴(오른쪽 클릭과 같음)에 모았습니다. 이름 바꾸기(F2)·색 바꾸기·그룹에 넣기(노션처럼 고르거나 새로 만들기)·맨 위에 고정·숨기기, 그리고 새 세션(Enter)·했던 세션·예약…도 여기서 합니다.', en: 'Everything is in the row\'s ⋯ menu (same as right-click): Rename (F2), Change color, Add to group… (pick or create, Notion-style), Pin to top, Hide, plus New session (Enter), Past sessions, and Schedule….' },
    { ko: '워크트리는 저장소 아래 트리 선으로 이어 보입니다. Ctrl+B(⌘B) 로 사이드바를 열고 닫습니다.', en: 'Worktrees hang under their repository with tree lines. Press Ctrl+B (⌘B) to show or hide the sidebar.' },
    { ko: '새 응답 목록에 [이동]·[취소] 버튼이 생겼습니다. [이동] 에 마우스를 올리면 그 세션을 잠깐 미리 봅니다.', en: 'The new-replies list now has [Go] and [Dismiss]. Hover [Go] to peek at that session.' },
    { ko: '서브 에이전트 카드의 X 를 누르면 바로 사라집니다(오래 남던 카드 해결). Esc 로 중단해도 카드가 정리됩니다.', en: 'Clicking X on a subagent card removes it right away (no more stuck cards), and cards are cleaned up when you stop with Esc.' },
    { ko: '겹쳐 있는 프로젝트를 누르면 그 프로젝트의 세션 전체가 앞으로 나옵니다.', en: 'Clicking an overlapped project brings all of its sessions to the front.' },
    { ko: '한글이 여러 번 입력되던 문제, 터미널에서 끌어 복사·오른쪽 클릭 붙여넣기 문제를 고쳤습니다.', en: 'Fixed Korean input being typed more than once, and drag-to-copy / right-click paste in terminals.' },
    { ko: '했던 세션 목록이 빨라졌고, 미니맵 이름과 화면 전반을 다듬었습니다.', en: 'Past sessions load faster, and the minimap labels and overall look are polished.' },
  ] },
  { v: '1.2.6', items: [
    { ko: 'Claude 예약이 생겼습니다. 상단 [+ 새 세션] 옆 ▾ 메뉴나 프로젝트 [+] 메뉴의 "예약…" 에서 한 번·매일·평일·요일·N시간마다로 정합니다. 세션을 열어 프롬프트를 넣거나, 결과만 md 파일로 받을 수 있습니다. 앱이 꺼져 있어 놓친 예약은 켤 때 물어봅니다.', en: 'New: scheduled Claude runs. Use "Schedule…" in the ▾ menu next to [+ New session] or in a project\'s [+] menu, and pick once, daily, weekdays, chosen days, or every N hours. Open a session with your prompt, or just get the result as an md file. Runs missed while the app was closed are offered when you start it.' },
    { ko: 'PDF·이미지를 파일 서랍에서 오른쪽 클릭해 "보드 위 카드" 나 "새 탭" 으로 골라 엽니다.', en: 'Right-click a PDF or image in the file drawer to open it as a card on the board or in a new tab.' },
    { ko: 'Ctrl+P(⌘P) 로 파일을 빠르게 엽니다. 파일 탭을 오른쪽 클릭하면 다른 탭 닫기, 파일 서랍에서 보기 등이 있습니다.', en: 'Press Ctrl+P (⌘P) to quickly open a file. Right-click a file tab for Close others, Show in file drawer, and more.' },
    { ko: '사이드바에서 프로젝트·브랜치·별칭을 찾을 수 있습니다. 손잡이를 잡아 끌어 순서를 바꾸거나 별칭 묶음에 넣습니다.', en: 'Search the sidebar by project, branch, or alias. Drag the handle to reorder or drop into an alias group.' },
    { ko: 'git 이 아닌 큰 폴더(홈 폴더 등)에서 파일을 찾아도 앱이 멈추지 않습니다.', en: 'Searching files in a large non-git folder (like your home folder) no longer freezes the app.' },
  ] },
  { v: '1.2.5', items: [
    { ko: '새 캐릭터 넷이 생겼습니다: 고양이, 꼬마 로봇, 선인장 화분, 금붕어.', en: 'Four new characters: a cat, a little robot, a potted cactus, and a goldfish.' },
    { ko: '세션 머리의 캐릭터 버튼으로 세션마다 캐릭터를 바꿉니다. 새 캐릭터는 위에서 철푸덕 떨어집니다.', en: 'Use the character button on a session header to pick a character per session. New characters drop in from above with a plop.' },
    { ko: '캐릭터를 잡아 끌어 옮길 수 있습니다. 놓으면 떨어지며 한마디 하고, 누르면 캐릭터마다 다른 반응을 합니다.', en: 'Drag characters to move them. Let go and they fall with a remark; click them and each one reacts in its own way.' },
    { ko: '케이블로 말을 주고받으면 두 캐릭터가 서로를 보며 말풍선을 띄웁니다. 일이 끝날 때 축하 동작도 매번 달라집니다.', en: 'When sessions talk over a cable, their characters face each other with speech bubbles. The celebration when work finishes changes every time.' },
    { ko: '오른쪽 아래 미니맵에 프로젝트 이름이 보입니다.', en: 'The minimap (bottom right) now shows project names.' },
  ] },
  { v: '1.2.3', items: [
    { ko: '한글을 빠르게 치고 Space 를 누르면 띄어쓰기가 씹히던 문제를 고쳤습니다.', en: 'Fixed spaces being dropped when pressing Space right after fast Korean typing.' },
    { ko: 'Space 를 꾹 눌러 보드를 옮긴 뒤에도 터미널에서 바로 이어 칠 수 있습니다.', en: 'After holding Space to pan the board, you can keep typing in the terminal right away.' },
    { ko: '업데이트 뒤 "바뀐 점" 창이 엉뚱한 버전(v1.0.0)을 보여 주던 문제를 고쳤습니다.', en: 'Fixed the "What\'s new" window showing the wrong version (v1.0.0) after an update.' },
    { ko: '파일이 아주 많은 폴더를 열 때 오류 창이 뜨던 문제를 고쳤습니다.', en: 'Fixed an error window appearing when opening a folder with a huge number of files.' },
    { ko: '케이블로 말을 건 세션을 닫으면 받는 세션이 한동안 막히던 문제를 고쳤습니다.', en: 'Fixed the receiving session getting stuck for a while when the session that messaged it over a cable was closed.' },
  ] },
  { v: '1.2.2', items: [
    { ko: '터미널에서 Space 가 누르는 즉시 입력됩니다. 꾹 누른 채 끌면 보드가 움직이고, 그때 찍힌 공백은 지워집니다.', en: 'Space now types instantly in the terminal. Hold and drag to pan the board; the space typed then is removed.' },
    { ko: 'Windows "입력하는 동안 포인터 숨기기" 를 켜 둬도 Space 꾹 이동 중 커서가 사라지지 않습니다.', en: 'The pointer no longer disappears while holding Space to pan, even with Windows "Hide pointer while typing" on.' },
    { ko: '서브 에이전트를 Esc·권한 거부로 멈추면 카드가 "실행 중"으로 남던 문제를 고쳤습니다.', en: 'Fixed sub-agent cards staying "running" after stopping them with Esc or a denied permission.' },
    { ko: '끝난 서브 에이전트 카드는 세션마다 최근 10개만 남겨 오래 켜 둬도 가볍습니다.', en: 'Only the last 10 finished sub-agent cards are kept per session, so long sessions stay light.' },
  ] },
  { v: '1.2.1', items: [
    { ko: '+ 를 누르면 깔린 AI(Claude Code·Codex·PowerShell 등) 중에서 골라 실행합니다.', en: 'Clicking + now lets you pick which installed AI (Claude Code, Codex, PowerShell, …) to start.' },
    { ko: '사이드바 프로젝트에 [세션 목록] 버튼이 생겼습니다. 그 프로젝트에서 했던 대화를 골라 이어 엽니다.', en: 'Sidebar projects have a new [Sessions] button to reopen past conversations from that project.' },
    { ko: 'Codex (GPT) 세션도 앱을 다시 켜면 하던 대화로 이어 열립니다.', en: 'Codex (GPT) sessions now resume the same conversation after restarting the app.' },
    { ko: '세션 머리의 AI 이름을 누르면 그 세션을 다른 AI 로 바꿔 다시 실행합니다.', en: 'Click the AI name on a session header to restart it with a different AI.' },
    { ko: '파일 트리가 멈추던 문제와, 세션을 눌러도 그 폴더로 돌아오지 않던 문제를 고쳤습니다.', en: 'Fixed the file tree freezing and not returning to the session folder when you click a session.' },
    { ko: 'Space 를 꾹 눌러 이동할 때 커서가 깜빡이던 문제를 고쳤습니다.', en: 'Fixed the cursor flickering while holding Space to pan.' },
  ] },
  { v: '1.2.0', items: [
    { ko: 'PDF·이미지(png·jpg·gif·webp)를 보드 위 카드로 엽니다. 세션 창처럼 끌고 크기를 바꿀 수 있고, 다시 켜도 남습니다. 확대해도 PDF 글자가 선명합니다.', en: 'PDFs and images (png, jpg, gif, webp) now open as cards on the board. Drag and resize them like session windows; they stay after restart, and PDF text stays sharp when zoomed in.' },
    { ko: '미리보기 못 하는 큰 파일·바이너리는 [OS 앱으로 열기]로 엽니다. 실행 파일은 열지 않습니다.', en: 'Files too large or not text to preview can be opened with [Open in default app]. Executables are never opened.' },
    { ko: '서브 에이전트 카드의 글자도 드래그하면 바로 복사됩니다.', en: 'Text in sub-agent cards is now copied as soon as you select it.' },
    { ko: '복사하면 보내기 바 위에 "복사 완료"가 잠깐 뜹니다. 드래그를 놓치는 경우에도 복사가 빠지지 않습니다.', en: 'Copying shows a short "Copied" notice above the send bar, and copies are no longer missed when a drag ends unexpectedly.' },
    { ko: '멀리 보기(프로젝트 이름으로 덮기)가 45% 이하에서 켜집니다.', en: 'The zoomed-out project view now turns on at 45% or less.' },
  ] },
  { v: '1.1.0', items: [
    { ko: '영어를 지원합니다. 처음엔 OS 언어를 따르고, 설정에서 한국어/영어를 고를 수 있습니다.', en: 'English is now supported. Bimo follows your OS language at first, and you can switch between Korean and English in Settings.' },
    { ko: '오른쪽 위 톱니에 설정 창이 생겼습니다: 언어, 캐릭터, 사용량 보기, 터미널 글꼴 크기, 업데이트 확인.', en: 'New Settings window (gear, top right): language, characters, usage display, terminal font size, and update check.' },
    { ko: '보드 저장이 더 안전해졌습니다. 저장 파일이 깨져도 자동으로 복구합니다.', en: 'Saving the board is safer. A broken save file is repaired automatically.' },
    { ko: '파일 트리가 지금 고른 세션의 폴더를 따라갑니다.', en: 'The file tree now follows the folder of the selected session.' },
    { ko: '멀리 볼 때(30% 이하) 프로젝트 판을 끌면 그 프로젝트 세션이 통째로 옮겨집니다.', en: 'When zoomed out (30% or less), drag a project panel to move all of its sessions at once.' },
    { ko: 'Codex 세션도 케이블 협업을 합니다: 다른 세션에 말을 걸 수 있고, 받은 요청의 답도 돌려줍니다.', en: 'Codex sessions now join cable collaboration: they can message linked sessions and send replies back.' },
  ] },
  { v: '1.0.0', items: [
    '이름이 Bimo 로 바뀌고 새 아이콘(B + 커서)이 생겼습니다.',
    'GitHub 에 공개했습니다. 업데이트도 GitHub Releases 에서 받습니다.',
  ] },
];
// 버전 하나가 한 장. 좌우 버튼·점·←/→ 키로 넘긴다. 첫 장 = 지금 버전.
let newsShown = [], newsAt = 0;
function openNews(v) {
  const at = CHANGES.findIndex((c) => c.v === v);
  if (at < 0) return; // 목록에 없는 버전이면 slice(-1) 로 1.0.0 이 뜬다
  newsShown = CHANGES.slice(at);
  $('news-track').replaceChildren(...newsShown.map((c) => {
    const ul = el('ul');
    ul.append(...c.items.map((t) => el('li', null, typeof t === 'string' ? t : t[lang] ?? t.ko))); // 1.1.0 부터 { ko, en }, 이전 기록은 원문
    const sec = el('section');
    sec.append(ul);
    return sec;
  }));
  $('news-dots').replaceChildren(...newsShown.map((c, i) => {
    const d = el('button', 'news-dot');
    d.setAttribute('aria-label', `v${c.v}`);
    d.addEventListener('click', () => showNews(i));
    return d;
  }));
  $('news').hidden = false;
  showNews(0);
  $('news-close').focus();
}
function showNews(i) {
  newsAt = Math.max(0, Math.min(newsShown.length - 1, i));
  const c = newsShown[newsAt];
  $('news-title').textContent = tr('ui.news.title', { v: c.v });
  $('news-track').style.transform = `translateX(${-100 * newsAt}%)`;
  $('news-prev').disabled = newsAt === 0;
  $('news-next').disabled = newsAt === newsShown.length - 1;
  [...$('news-dots').children].forEach((d, k) => d.classList.toggle('on', k === newsAt));
}
$('news-prev').addEventListener('click', () => showNews(newsAt - 1));
$('news-next').addEventListener('click', () => showNews(newsAt + 1));
addEventListener('keydown', (e) => {
  if ($('news').hidden) return;
  if (e.key === 'ArrowLeft') showNews(newsAt - 1);
  if (e.key === 'ArrowRight') showNews(newsAt + 1);
});
$('news-close').addEventListener('click', () => { $('news').hidden = true; });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('news').hidden) $('news').hidden = true; });
$('news-never').addEventListener('click', () => {
  api.appVersion().then((v) => pref.set('newsSeen', v));
  $('news').hidden = true;
});
let updateAction = null;
function showUpdateBar(text, label, action) {
  $('update-text').textContent = text;
  $('update-go').textContent = label;
  updateAction = action;
  $('update-bar').hidden = false;
}
api.onUpdateReady((v) => showUpdateBar(tr('ui.update.ready', { v }), tr('ui.update.restart'), () => { flushSave(); api.installUpdate(); }));
api.onUpdateManual(({ version, url }) => showUpdateBar(tr('ui.update.manual', { v: version }), tr('ui.update.get'), () => api.openUpdate(url)));
$('update-go').addEventListener('click', () => updateAction?.());
$('update-later').addEventListener('click', () => { $('update-bar').hidden = true; });
// 버전 글자: 바뀐 점 창을 열고, 같이 업데이트도 확인해 결과를 알린다(0.2.3 에서 빠졌던 확인을 되살림)
// 업데이트 확인 결과 문구. 버전 글자와 설정 창이 같이 쓴다. 확인 못 하면 throw.
async function updateMessage() {
  const r = await api.checkUpdate();
  if (r.status === 'latest') return tr('ui.update.latest', { v: r.version });
  if (r.status === 'downloading') return tr('ui.update.downloading', { v: r.version });
  if (r.status === 'ready' || r.status === 'manual') return tr('ui.update.available', { v: r.version });
  throw new Error(r.message || tr('ui.update.unknownErr'));
}
$('app-version').addEventListener('click', (e) => {
  api.appVersion().then(openNews);
  withSpin(e.currentTarget, updateMessage, tr('ui.update.fail'));
});

