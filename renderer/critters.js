// --- 세션 창 위 픽셀 캐릭터(모든 세션, 귀여움용) ---
// 여덟 캐릭터(프롬프트 박스·말랑 슬라임·병아리·꼬마 유령·고양이·꼬마 로봇·선인장 화분·금붕어) 중 하나가 세션마다 나온다. 기분(세션 상태)마다 고유한 동작:
//   일하는 중 = 산책, 나를 기다림(권한 요청) = 부르기, 응답 끝 = 기뻐하기, 대기 = 졸기, 종료 = 회색으로 졸기.
// 그림은 글자 지도(한 글자 = 한 칸, '.' = 빈칸)로 그리고 0.45초마다 장면을 바꾼다. 가로 위치는 wander 가 정한다.
const CR_PX = 5;
const crSvg = (rows, pal) => {
  let r = '';
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (pal[ch]) r += `<rect x="${x}" y="${y}" width="1" height="1" fill="${pal[ch]}"/>`; }));
  return `<svg width="${rows[0].length * CR_PX}" height="${rows.length * CR_PX}" viewBox="0 0 ${rows[0].length} ${rows.length}" shape-rendering="crispEdges">${r}</svg>`;
};
const critterMood = (n) => {
  if (n.exited) return 'exited';
  const s = effectiveState(n);
  if (s === 'waiting') return n.waitKind === 'permission' ? 'waiting' : 'done';
  return s === 'working' ? 'working' : 'idle';
};

// 프롬프트 박스: 화면 속 글자가 얼굴. >_  ?_?  !_!  ^_^  o_o  -_-
const BOX_GLYPH = {
  '>': ['g..', '.g.', 'g..', '...', '...'],
  '?': ['gg.', '..g', '.g.', '...', '.g.'],
  '!': ['.g.', '.g.', '.g.', '...', '.g.'],
  '^': ['...', '.g.', 'g.g', '...', '...'],
  'o': ['...', 'ggg', 'g.g', 'ggg', '...'],
  '-': ['...', '...', 'ggg', '...', '...'],
  ' ': ['...', '...', '...', '...', '...'],
};
const boxRows = (l, r, cursor, step) => [
  'BBBBBBBBBBBBBB',
  ...[0, 1, 2, 3, 4].map((y) => `B.${BOX_GLYPH[l][y]}.${y === 4 && cursor ? 'gg' : '..'}.${BOX_GLYPH[r][y]}.B`.replace(/\./g, 'K')),
  'BBBBBBBBBBBBBB',
  ...(step ? ['.L..........L.', '...L......L...'] : ['..L........L..', '..L........L..']),
];
const boxPal = (g) => ({ B: '#8fb8de', K: '#1e2a3d', g, L: '#8fb8de' });

const SLIME_PAL = { X: '#4fd1c5', h: '#c8fff7', e: '#0f2b2b', m: '#2c7a7b', D: '#2c7a7b' };
const SLIME = {
  normal: ['....XXXX....', '..XXXXXXXX..', '.XhXXXXXXXX.', '.XhXeXXXeXX.', 'XXXXeXXXeXXX', 'XXXXXXmXXXXX', 'XXXXXXXXXXXX', '.DDDDDDDDDD.', '............'],
  happy: ['....XXXX....', '..XXXXXXXX..', '.XhXXXXXXXX.', '.XhXeXXXeXX.', 'XXXeXeXeXeXX', 'XXXXXmmXXXXX', 'XXXXXXXXXXXX', '.DDDDDDDDDD.', '............'],
  droop: ['............', '............', '............', '....XXXX....', '.XXXXXXXXXX.', 'XhXeeXXXeeXX', 'XXXXXXmXXXXX', 'DDDDDDDDDDDD', '.DDDDDDDDDD.'],
};

const CHICK_PAL = { Y: '#f6d365', e: '#1b1b1b', b: '#f08c2e', w: '#d9b04a', l: '#f08c2e' };
const chickRows = (eyes, step) => [
  '....YYYY....', eyes === 'happy' ? '...YYeYYY...' : '...YYYYYY...',
  eyes === 'happy' ? '..YYeYeYYY..' : eyes === 'sleep' ? '..YYeeYYYY..' : '..YYYeYYYY..',
  '..YYYYYYYbb.', '.YYYYYYYYY..', '.YwwYYYYYY..', '.YYwYYYYYY..', '..YYYYYYY...',
  ...(step ? ['...l....l...', '..ll....ll..'] : ['....l..l....', '...ll..ll...']),
];

const GHOST_PAL = { G: '#e8ecf3', e: '#2a2f3a', p: '#f4a7b9' };
const GHOST = {
  normal: ['...GGGGGG...', '..GGGGGGGG..', '.GGGGGGGGGG.', '.GGeGGGGeGG.', '.GGeGGGGeGG.', '.GpGGGGGGpG.', '.GGGGGGGGGG.', '.GGGGGGGGGG.', '.G.GG.GG.GG.', '............'],
  wave: ['...GGGGGG...', '..GGGGGGGG..', '.GGGGGGGGGG.', '.GGeGGGGeGG.', '.GGeGGGGeGG.', '.GpGGGGGGpG.', '.GGGGGGGGGG.', '.GGGGGGGGGG.', '.GG.GG.GG.G.', '............'],
  boo: ['...GGGGGG...', 'G.GGGGGGGG.G', 'GGGGGGGGGGGG', '.GeeGGGGeeG.', '.GeeGGGGeeG.', '.GGGeeeeGGG.', '.GGGeeeeGGG.', '.GGGGGGGGGG.', '.G.GG.GG.GG.', '............'],
  happy: ['...GGGGGG...', '..GGGGGGGG..', '.GGGGGGGGGG.', '.GGGeGGeGGG.', '.GGeGeeGeGG.', '.GpGGGGGGpG.', '.GGGGeeGGGG.', '.GGGGGGGGGG.', '.G.GG.GG.GG.', '............'],
  sleep: ['...GGGGGG...', '..GGGGGGGG..', '.GGGGGGGGGG.', '.GGGGGGGGGG.', '.GeeGGGGeeG.', '.GpGGGGGGpG.', '.GGGGGGGGGG.', '.GGGGGGGGGG.', '.G.GG.GG.GG.', '............'],
};
const ghostBoo = (t) => t % 12 >= 8;

// 고양이(오른쪽을 본다): 꼬리를 흔들며 걷고, 끝나면 기지개, 대기면 웅크린다
const CAT_PAL = { O: '#f0a35e', d: '#c97a3a', e: '#1b1b1b', p: '#f4a7b9', w: '#fbe3c8' };
const catRows = (eyes, wag, step) => {
  const tail = wag === 'up' ? ['.O.', '.O.', '.O.'] : wag ? ['..O', '.O.', '.O.'] : ['O..', 'O..', '.O.']; // up = 꼬리 세움(눌렀을 때)
  return [
    wag === 'up' ? '.O.....O...O.' : '.......O...O.',
    `${tail[0]}....O${eyes === 'happy' ? 'eOe' : 'OOO'}O.`, // 웃는 눈 = 한 칸 위로
    `${tail[1]}....O${eyes === 'happy' ? 'OOO' : eyes === 'sleep' ? 'dOd' : 'eOe'}O.`,
    `${tail[2]}....OOpOO.`,
    '.OOOOOOOOOO..',
    '.OdOdOdOOOO..',
    '.OOOwwwwOOO..',
    step ? '..O.O..O.O...' : '.O.O....O.O..',
  ];
};
const CAT = {
  curl: ['.............', '.............', '.............', '.......O...O.', '.......OOOOO.', '.OOOOOOOdOdO.', 'OOdOdOOOOpOO.', 'OOOOOOOOOOOO.'],
  stretch: ['.............', 'O............', 'O............', '.OOOO........', '.OdOdOO.O...O', '.OOOOOOOOOOOO', '.O..OOOOOeOeO', '.O.OOOOOOOpOO'],
};

// 꼬마 로봇: 안테나 불빛·화면 글자 색 = 상태, 바퀴살이 돌며 굴러간다
const ROBOT_FACE = {
  eyes: ['SSSSSS', 'SgSSgS', 'SSSSSS'],
  wow: ['SgSSgS', 'SgSSgS', 'SSSSSS'],
  check: ['SSSSgS', 'gSSgSS', 'SggSSS'],
  sleep: ['SSSSSS', 'ggSSgg', 'SSSSSS'],
};
const robotRows = (face, roll) => {
  const f = ROBOT_FACE[face];
  return ['.....aa.....', '.....DD.....', '..MMMMMMMM..', `..M${f[0]}M..`, `DDM${f[1]}MDD`, `..M${f[2]}M..`, '..MMMMMMMM..',
    ...(roll ? ['..WWw..WWw..', '..wWW..wWW..'] : ['..wWW..wWW..', '..WWw..WWw..'])];
};
const ROBOT_LIGHT = { working: '#7ee787', waiting: '#67e8f9', done: '#f2c94c', idle: '#7c8696', exited: '#7c8696' };
const robotPal = (a, g) => ({ a, g, D: '#5b6577', M: '#b8c4d6', S: '#1e2a3d', W: '#3a4150', w: '#8a94a6' });

// 선인장 화분: 걷지 않는다(stay). 일하면 꽃봉오리가 자라고, 끝나면 꽃이 피고, 대기면 팔이 처진다
const CACTUS_PAL = { C: '#5fbf6a', c: '#3f8f4a', s: '#e8f5d0', e: '#1b1b1b', P: '#c9774a', p: '#9c5636', b: '#ff9fc4', f: '#ff6fa5', y: '#f6d365' };
const CACTUS_DULL = { ...CACTUS_PAL, C: '#8aa86a', c: '#5f7a4a' };
const CACTUS_TOP = {
  grow: [['............', '............'], ['............', '.....bb.....'], ['.....bb.....', '.....bb.....']],
  bloom: ['.....ff.....', '....fyyf....'],
};
const cactusRows = (top, eyes, droop, cheek = 'CCCC') => [
  ...top,
  '....CsCC....',
  droop ? `....${eyes}....` : `.C..${eyes}..C.`,
  droop ? `....${cheek}....` : `.C..${cheek}..C.`,
  '.CCCCCCCCCC.',
  droop ? '.C..CCsC..C.' : '....CCsC....',
  '..pppppppp..',
  '...PPPPPP...',
  '...PPPPPP...',
];

// 금붕어 어항: 걷지 않는다(stay). 일하면 어항 안을 좌우로 헤엄, 권한 요청이면 유리에 붙어 뻐끔, 끝나면 뛰어오르고, 대기면 바닥에 가라앉는다
const FISH_PAL = { r: '#cde8f7', G: '#8fc3e6', W: '#2f6f9f', s: '#9fd8f5', S: '#d9c08a', F: '#f08c2e', f: '#ffb35c', e: '#1b1b1b', b: '#e8f7ff' };
const BOWL = ['...rrrrrrrr...', '..G........G..', '.GsWWWWWWWWWG.', 'GWWWWWWWWWWWWG', 'GWWWWWWWWWWWWG', 'GWWWWWWWWWWWWG', 'GWWWWWWWWWWWWG', '.GWWWWWWWWWWG.', '.GSSSSSSSSSSG.', '..GGGGGGGGGG..'];
// 물고기(오른쪽을 본다, 5×3)를 어항 위 (x, y) 에 찍는다. wag = 꼬리 흔듦, eye = 눈 칸, bubble = [x, y] 거품 한 칸
const fishRows = (x, y, left, wag, eye = 'e', bubble) => {
  const rows = BOWL.map((r) => [...r]);
  const fish = [wag ? '.fFF.' : 'f.FF.', `fFF${eye}F`, wag ? '.fFF.' : 'f.FF.'];
  fish.forEach((r, dy) => [...r].forEach((ch, dx) => { if (ch !== '.') rows[y + dy][left ? x + 4 - dx : x + dx] = ch; }));
  if (bubble) rows[bubble[1]][bubble[0]] = 'b';
  return rows.map((r) => r.join(''));
};
const FISH_JUMP = [4, 2, 0, 1, 3, 4];

// frame(기분, 박자, 걷는 중) → [지도, 색], motion = 몸에 붙일 움직임(배열이면 그 기분에 들어올 때 하나를 무작위로),
// fx = 그 박자에 띄울 효과, look = 서서 좌우를 두리번, stay = 산책하지 않음, land = 착지 한마디(locales 키),
// poke = 눌렀을 때 1.4초 반응 { frame(t), anim(몸 클래스), fx: [클래스, 글자, 개수], say(locales 키) }. 없으면 POKE_HAPPY
const CRITTERS = {
  box: {
    name: tr('ui.critter.box'),
    land: 'ui.critter.land.box',
    frame(mood, t, walking) {
      if (mood === 'working') {
        const [l, r] = t % 40 > 32 ? (t % 80 > 40 ? ['o', 'o'] : ['^', '^']) : ['>', ' '];
        return [boxRows(l, r, l !== '>' || t % 4 < 2, walking && t % 2), boxPal('#7ee787')];
      }
      if (mood === 'waiting') return [boxRows('?', '?', true), boxPal('#67e8f9')];
      if (mood === 'done') { const m = t % 8 < 4 ? '!' : '^'; return [boxRows(m, m, true), boxPal('#f2c94c')]; }
      return [boxRows('-', '-', t % 8 < 4), boxPal('#7c8696')];
    },
    motion: { working: 'bob', waiting: 'hop', done: ['bigjump', 'spin', 'clap'], idle: '' },
    fx: { idle: (t) => t % 10 === 0 && ['zz', 'z', 62, 38] },
  },
  slime: {
    name: tr('ui.critter.slime'),
    land: 'ui.critter.land.slime',
    frame: (mood) => [mood === 'done' ? SLIME.happy : mood === 'idle' || mood === 'exited' ? SLIME.droop : SLIME.normal, SLIME_PAL],
    motion: { working: 'hop', waiting: 'bigjump', done: ['wobble', 'spin', 'clap'], idle: '' },
    fx: { idle: (t) => t % 8 === 0 && ['drop', '', 54, 26] },
  },
  chick: {
    name: tr('ui.critter.chick'),
    land: 'ui.critter.land.chick',
    frame: (mood, t, walking) => [chickRows(mood === 'done' ? 'happy' : mood === 'idle' || mood === 'exited' ? 'sleep' : 'open', walking && t % 2), CHICK_PAL],
    motion: { working: '', waiting: 'hop', done: ['hop', 'spin', 'shake'], idle: '' },
    fx: {
      done: (t) => t % 2 === 0 && ['heart', '♥', 10 + Math.random() * 40, 40 + Math.random() * 10],
      idle: (t) => t % 10 === 0 && ['zz', 'z', 56, 42],
    },
    look: { waiting: true },
  },
  ghost: {
    name: tr('ui.critter.ghost'),
    land: 'ui.critter.land.ghost',
    frame(mood, t) {
      if (mood === 'waiting' && ghostBoo(t)) return [GHOST.boo, GHOST_PAL];
      if (mood === 'done') return [GHOST.happy, GHOST_PAL];
      if (mood === 'idle' || mood === 'exited') return [GHOST.sleep, GHOST_PAL];
      return [t % 4 < 2 ? GHOST.normal : GHOST.wave, GHOST_PAL];
    },
    motion: { working: 'float', waiting: (t) => (ghostBoo(t) ? 'boo' : 'float'), done: ['float', 'spin'], idle: 'ghosty' },
    fx: {
      waiting: (t) => t % 12 === 8 && ['bubble', tr('ui.critter.boo'), 52, 52],
      done: (t) => t % 3 === 0 && ['spark', '✦', Math.random() * 60, 30 + Math.random() * 20],
      idle: (t) => t % 10 === 0 && ['zz', 'z', 60, 46],
    },
  },
  cat: {
    name: tr('ui.critter.cat'),
    land: 'ui.critter.land.cat',
    frame(mood, t, walking) {
      if (mood === 'idle' || mood === 'exited') return [CAT.curl, CAT_PAL];
      if (mood === 'done') return [t % 6 < 3 ? CAT.stretch : catRows('happy', t % 2), CAT_PAL];
      return [catRows('open', mood === 'working' && t % 2, walking && t % 2), CAT_PAL];
    },
    motion: { working: '', waiting: '', done: ['', 'clap'], idle: '' },
    fx: {
      waiting: (t) => t % 10 === 4 && ['bubble', tr('ui.critter.meow'), 50, 42],
      done: (t) => t % 4 === 0 && ['heart', '♥', 30 + Math.random() * 30, 34],
      idle: (t) => t % 10 === 0 && ['zz', 'z', 60, 30],
    },
    look: { waiting: true },
    poke: { frame: () => [catRows('happy', 'up'), CAT_PAL], anim: 'pk-bigjump', fx: ['heart', '♥', 3], say: 'ui.critter.poke.cat' },
  },
  robot: {
    name: tr('ui.critter.robot'),
    land: 'ui.critter.land.robot',
    frame(mood, t, walking) {
      const c = ROBOT_LIGHT[mood];
      const face = mood === 'done' ? 'check' : mood === 'waiting' ? 'wow' : mood === 'working' ? (t % 10 === 0 ? 'sleep' : 'eyes') : 'sleep';
      return [robotRows(face, walking && t % 2), robotPal(mood === 'waiting' && t % 2 ? '#2a3140' : c, c)]; // 권한 요청 = 안테나 깜빡
    },
    motion: { working: 'bob', waiting: 'hop', done: ['bigjump', 'spin', 'clap'], idle: '' },
    fx: { idle: (t) => t % 10 === 0 && ['zz', 'z', 56, 44] },
  },
  cactus: {
    name: tr('ui.critter.cactus'),
    land: 'ui.critter.land.cactus',
    stay: true,
    frame(mood, t) {
      if (mood === 'idle' || mood === 'exited') return [cactusRows(CACTUS_TOP.grow[0], 'cCCc', true), CACTUS_DULL];
      if (mood === 'done') return [cactusRows(CACTUS_TOP.bloom, 'eCCe'), CACTUS_PAL];
      return [cactusRows(CACTUS_TOP.grow[mood === 'working' ? Math.floor(t / 6) % 3 : 0], 'eCCe'), CACTUS_PAL];
    },
    motion: { working: '', waiting: 'wobble', done: ['clap', 'bob'], idle: '' },
    fx: {
      done: (t) => t % 3 === 0 && ['spark', '✦', Math.random() * 50, 40 + Math.random() * 10],
      idle: (t) => t % 10 === 0 && ['zz', 'z', 52, 40],
    },
    poke: { frame: () => [cactusRows(CACTUS_TOP.bloom, 'eCCe', false, 'bCCb'), CACTUS_PAL], anim: 'pk-shake', fx: ['petal', '✿', 3], say: 'ui.critter.poke.cactus' }, // 볼 빨개지며 꽃이 핀다
  },
  goldfish: {
    name: tr('ui.critter.goldfish'),
    land: 'ui.critter.land.goldfish',
    stay: true,
    frame(mood, t) {
      if (mood === 'idle' || mood === 'exited') return [fishRows(4, 5, false, false, 'f'), FISH_PAL];
      if (mood === 'waiting') return [fishRows(8, 4, false, t % 2, 'e', t % 4 === 1 ? [12, 3] : t % 4 === 2 ? [11, 2] : null), FISH_PAL]; // 유리에 붙어 뻐끔
      if (mood === 'done') return [fishRows(5, FISH_JUMP[t % 6], false, t % 2), FISH_PAL];
      const p = t % 14; // 1→8→2 왕복
      return [fishRows(p <= 7 ? 1 + p : 15 - p, 3 + (Math.floor(t / 3) % 2), p >= 8, t % 2), FISH_PAL];
    },
    motion: { working: '', waiting: '', done: ['', 'clap'], idle: '' },
    fx: {
      waiting: (t) => t % 10 === 4 && ['bubble', '?', 60, 40],
      done: (t) => t % 3 === 0 && ['blub', '○', 20 + Math.random() * 30, 42],
      idle: (t) => t % 10 === 0 && ['zz', 'z', 58, 36],
    },
    poke: { frame: (t) => [fishRows(t % 2 ? 1 : 8, 4, t % 2 === 0, true), FISH_PAL], anim: 'pk-slosh', fx: ['blub', '○', 4], say: 'ui.critter.poke.goldfish' }, // 놀라 좌우로
  },
};
const POKE_HAPPY = { frame: (t, k) => k.frame('done', t, false), anim: 'pk-hop', fx: ['heart', '♥', 2] };
const CRITTER_KINDS = Object.keys(CRITTERS);
let critterKind = pref.get('critterKind', 'random'); // random 이면 세션 창을 띄울 때마다(앱을 다시 켤 때도) 무작위
const pickCritter = () => (Object.hasOwn(CRITTERS, critterKind) ? critterKind : CRITTER_KINDS[Math.floor(Math.random() * CRITTER_KINDS.length)]);
// 처음 서 있는 자리와 박자는 캐릭터마다 무작위로(여러 마리가 똑같이 움직이지 않게)
const critterHtml = (kind) => `<div class="critter" aria-hidden="true" data-kind="${kind}" data-seed="${Math.floor(Math.random() * 40)}"><div class="cr-move" style="left: ${10 + Math.round(Math.random() * 50)}%"><div class="cr-body"></div></div></div>`;
let crittersOn = pref.get('critters', '1') === '1';
document.body.classList.toggle('no-critters', !crittersOn);
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// 효과는 캐릭터 위치 요소(.cr-move) 안에 붙여 걷기·끌기 때 같이 움직인다. x·y 는 캐릭터 왼쪽 아래 기준.
function critterFx(c, [cls, text, x, y]) {
  if (cls === 'bubble') c.querySelector('.cr-fx.bubble')?.remove(); // 말풍선은 캐릭터마다 하나
  const e = el('div', `cr-fx ${cls}`, text);
  e.style.left = `${x}px`;
  e.style.bottom = `${y}px`;
  e.style.setProperty('--dx', `${(Math.random() - 0.5) * 40}px`);
  c.firstChild.append(e);
  setTimeout(() => e.remove(), 3600);
}
let critterBeat = 0;
function paintCritter(n) {
  const c = n.el.querySelector('.critter');
  if (!c) return;
  const k = CRITTERS[c.dataset.kind], mood = critterMood(n), t = critterBeat + Number(c.dataset.seed);
  const walking = c.classList.contains('walking');
  const body = c.firstChild.firstChild;
  const poke = c.pokeT && (k.poke ?? POKE_HAPPY); // 눌렀을 때 반응(1.4초)이 기분 그림·움직임보다 먼저
  const html = crSvg(...(poke ? poke.frame(t, k) : k.frame(mood, t, walking)));
  if (body.dataset.html !== html) { body.innerHTML = html; body.dataset.html = html; }
  if (poke) { if (body.className !== `cr-body ${poke.anim}`) body.className = `cr-body ${poke.anim}`; return; }
  let m = k.motion[mood];
  if (Array.isArray(m)) {
    if (c.dataset.mood !== mood || !m.includes(c.dataset.pick)) c.dataset.pick = m[Math.floor(Math.random() * m.length)];
    m = c.dataset.pick;
  }
  c.dataset.mood = mood;
  const cls = `cr-body ${mood === 'exited' ? '' : typeof m === 'function' ? m(t) : m ?? ''}`.trim();
  if (body.className !== cls) body.className = cls;
  c.classList.toggle('gone', mood === 'exited');
  if (!walking && k.look?.[mood]) c.classList.toggle('left', t % 12 > 5);
  const f = mood !== 'exited' && !document.hidden && !matchMedia('(prefers-reduced-motion: reduce)').matches && k.fx?.[mood]?.(t);
  if (f) critterFx(c, f);
}
setInterval(() => {
  if (!crittersOn) return;
  critterBeat++;
  for (const n of nodes.values()) paintCritter(n);
}, 450);

// 일하는 중이면 산책: 가까운 곳을 골라 천천히 걸어가고, 도착하면 잠깐 서 있다가 다시 걷는다.
// 상태가 바뀌면 그 자리에서 멈춘다(자기·폴짝도 그 자리에서). 위치는 CSS 가 아니라 여기서 left 로 정한다.
const WALK_SPEED = 22; // 화면 px/초
function wander(n) {
  const c = n.el.querySelector('.critter');
  if (!c || n.wanderT || c.landT || c.held || CRITTERS[c.dataset.kind]?.stay || effectiveState(n) !== 'working' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const step = () => {
    const mv = c.querySelector('.cr-move');
    const max = Math.max(0, c.clientWidth - mv.offsetWidth);
    const cur = mv.offsetLeft;
    const dist = 30 + Math.random() * 90; // 한 번에 몇 걸음만
    let dir = Math.random() < 0.5 ? -1 : 1;
    if (cur + dir * dist < 0 || cur + dir * dist > max) dir = -dir;
    const to = Math.max(0, Math.min(max, cur + dir * dist));
    const dur = Math.abs(to - cur) / WALK_SPEED;
    c.classList.add('walking');
    c.classList.toggle('left', to < cur);
    mv.style.transition = `left ${dur}s linear`;
    mv.style.left = `${to}px`;
    n.wanderT = setTimeout(() => {
      c.classList.remove('walking');
      n.wanderT = setTimeout(step, 900 + Math.random() * 2200); // 잠깐 쉬었다가
    }, dur * 1000);
  };
  step();
}
function stopWander(n) {
  if (!n.wanderT) return;
  clearTimeout(n.wanderT);
  n.wanderT = 0;
  const c = n.el.querySelector('.critter');
  if (!c) return;
  const mv = c.querySelector('.cr-move');
  mv.style.transition = '';
  mv.style.left = `${mv.offsetLeft}px`; // 걷던 도중이면 지금 자리에 멈춘다
  c.classList.remove('walking');
}

// 캐릭터 바꾸기(머리 버튼·설정 둘 다): 새 캐릭터가 위에서 떨어져 철푸덕 납작해졌다가 튕겨 돌아온다. 떨어지는 동안은 산책하지 않는다.
function setCritter(n, kind) {
  const c = n.el.querySelector('.critter');
  if (!c) return;
  stopWander(n);
  c.dataset.kind = kind;
  clearTimeout(c.pokeT);
  c.pokeT = 0;
  delete c.firstChild.firstChild.dataset.html;
  paintCritter(n);
  landCritter(n, 150, true); // 화면 위에서 투명하게 나타나며 떨어진다
}
// 착지(놓았을 때·종류 바꿀 때 같이 씀): h px 위에서 가속 낙하 → 발밑 기준 철푸덕 찌그러짐 → 원래대로, 전체 0.9초.
// 닿는 순간 양옆 먼지 두 덩이 + 종류별 한마디. 떨어지는 동안은 산책하지 않고 끝나면 다시 걷는다(일하는 중·stay 아님일 때만, wander 가 판단).
function landCritter(n, h, fade) {
  const c = n.el.querySelector('.critter');
  const after = () => { if (nodes.get(n.data.id) === n) wander(n); };
  clearTimeout(c.landT);
  clearTimeout(c.dustT);
  c.landT = 0;
  c.classList.remove('landing');
  if (!crittersOn || document.hidden || reducedMotion()) return after();
  c.style.setProperty('--drop', `${-h}px`);
  c.style.setProperty('--fade', fade ? 0 : 1);
  void c.offsetWidth; // 연달아 떨어져도 처음부터 다시
  c.classList.add('landing');
  c.dustT = setTimeout(() => {
    const w = c.firstChild.offsetWidth;
    critterFx(c, ['dust', '', -16, 0]);
    critterFx(c, ['dust', '', w - 20, 0]);
    critterFx(c, ['bubble', tr(CRITTERS[c.dataset.kind].land), w - 10, 46]);
  }, 315); // cr-land 35% = 바닥에 닿는 순간
  c.landT = setTimeout(() => { c.landT = 0; c.classList.remove('landing'); after(); }, 900);
}
function openCritterMenu(n, anchor) {
  const cur = n.el.querySelector('.critter')?.dataset.kind;
  showMenu(`critter:${n.data.id}`, [el('div', 'gm-label', tr('ui.critter.pick')), ...CRITTER_KINDS.map((k) => {
    const b = el('button', 'gm-item gm-critter');
    b.innerHTML = crSvg(...CRITTERS[k].frame('working', 0, false)); // 고정 그림만
    b.append(el('span', null, CRITTERS[k].name));
    if (k === cur) b.setAttribute('aria-current', 'true');
    b.addEventListener('click', () => {
      closeGroupMenu();
      // 무작위로 이미 떠 있는 것과 같아도 고정은 저장한다. 그림이 같으면 떨어지는 애니메이션만 건너뛴다.
      if (n.data.critter === k) return;
      n.data.critter = k;
      if (k !== n.el.querySelector('.critter')?.dataset.kind) setCritter(n, k);
      save();
    });
    return b;
  })], anchor);
}

// 캐릭터 잡아 끌기: 누른 채 4px 넘게 움직이면 잡혀 대롱대롱(위쪽 가운데 축). 가로는 세션 창 폭 안, 위로는 90px 까지(보드 배율로 나눔).
// 놓으면 그 높이에서 떨어진다. 덜 움직이고 놓으면 클릭 반응. 노드 포커스·끌기·보드 이동·선택으로 가지 않게 여기서 멈춘다(Ctrl+클릭 고르기는 그대로 둔다).
// H·Space·가운데 버튼 이동과 연결 모드는 viewport·board 캡처 리스너가 먼저 가져가서 여기까지 오지 않는다.
const CR_LIFT = 90;
function grabCritter(e, n) {
  if (e.button !== 0 || mod(e)) return;
  e.stopPropagation();
  const c = n.el.querySelector('.critter'), mv = c.firstChild;
  const x0 = e.clientX, y0 = e.clientY;
  let left0 = 0;
  drag(e, (dx, dy, ev) => {
    const mx = ev.clientX - x0, my = ev.clientY - y0;
    if (!c.held) {
      if (Math.hypot(mx, my) < 4) return;
      c.held = true;
      stopWander(n);
      clearTimeout(c.landT);
      clearTimeout(c.dustT);
      c.landT = 0;
      c.classList.remove('landing');
      c.querySelector('.cr-fx.bubble')?.remove(); // 옮긴 뒤 예전 자리에 말풍선이 남지 않게
      mv.style.transition = '';
      left0 = mv.offsetLeft;
      document.body.classList.add('cr-grabbing');
      if (!reducedMotion()) c.classList.add('grabbed');
    }
    mv.style.left = `${Math.max(0, Math.min(c.clientWidth - mv.offsetWidth, left0 + mx / view.scale))}px`;
    mv.style.bottom = `${Math.max(0, Math.min(CR_LIFT, -my / view.scale))}px`;
  }, (done) => {
    if (!c.held) return done && pokeCritter(n); // 취소로 끝난 누르기는 클릭이 아니다
    c.held = false;
    document.body.classList.remove('cr-grabbing');
    c.classList.remove('grabbed');
    const h = parseFloat(mv.style.bottom) || 0;
    mv.style.bottom = '';
    landCritter(n, h);
  }, true); // 캐릭터 자리는 저장하지 않는다
}
// 클릭 반응(1.4초): 종류별 그림·몸짓·효과·한마디(CRITTERS.poke), 따로 없으면 기쁜 얼굴로 폴짝 + 하트 둘
function pokeCritter(n) {
  if (reducedMotion()) return;
  const c = n.el.querySelector('.critter');
  const p = CRITTERS[c.dataset.kind].poke ?? POKE_HAPPY;
  clearTimeout(c.pokeT);
  c.pokeT = setTimeout(() => { c.pokeT = 0; paintCritter(n); }, 1400);
  c.firstChild.firstChild.className = 'cr-body';
  void c.offsetWidth; // 연달아 눌러도 처음부터 다시
  paintCritter(n);
  const w = c.firstChild.offsetWidth, [cls, text, count] = p.fx;
  for (let i = 0; i < count; i++) critterFx(c, [cls, text, (w * (i + 0.5)) / count - 5, 34 + (i % 2) * 6]);
  if (p.say) critterFx(c, ['bubble', tr(p.say), w - 10, 46]);
}

// 케이블 호출: 두 캐릭터가 서로 쪽을 보고 보낸 쪽 '…', 받은 쪽 '!'. 끝나면 받은 쪽이 '✓'·하트.
// 방향은 효과가 끝날 때(3.6초)까지만 바꾼다. 그사이 산책·두리번이 방향을 바꿨으면 그쪽을 따른다.
function critterMeet({ from, to }, end) {
  const a = nodes.get(from), b = nodes.get(to);
  const ca = a?.el.querySelector('.critter'), cb = b?.el.querySelector('.critter');
  if (!crittersOn || !ca || !cb || a === b) return;
  const mid = (n) => n.data.x + n.data.w / 2;
  const face = (c, l) => {
    if (!c.faceT) c.faceWas = c.classList.contains('left'); // 연달아 만나도 처음 방향으로 돌아간다
    clearTimeout(c.faceT);
    c.classList.toggle('left', l);
    c.faceT = setTimeout(() => {
      c.faceT = 0;
      if (!c.classList.contains('walking') && c.classList.contains('left') === l) c.classList.toggle('left', c.faceWas);
    }, 3600);
  };
  face(ca, mid(b) < mid(a));
  face(cb, mid(a) < mid(b));
  if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const at = (c) => c.firstChild.offsetWidth - 10;
  if (end) {
    if (critterMood(b) === 'exited') return; // 받은 세션이 끝났으면 대답(✓·하트)이 없다
    critterFx(cb, ['bubble', '✓', at(cb), 46]);
    critterFx(cb, ['heart', '♥', at(cb) - 14, 40]);
  } else {
    critterFx(ca, ['bubble', '…', at(ca), 46]);
    critterFx(cb, ['bubble', '!', at(cb), 46]);
  }
}

