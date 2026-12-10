// 포커 수학 시리즈 1~5편의 수치를 한 번에 계산한다. 실행: node pokerMath.ts
// 예시 핸드: 내 손패 T♠9♠, 플랍 K♠6♠2♦, 팟 100달러에 상대가 50달러 베팅.

type Card = { rank: number; suit: number }; // rank 2..14(A), suit 0=♠ 1=♥ 2=♦ 3=♣
const SUITS = "shdc";
const RANKS = "23456789TJQKA";
const card = (s: string): Card => ({ rank: RANKS.indexOf(s[0]) + 2, suit: SUITS.indexOf(s[1]) });
const cards = (s: string): Card[] => s.split(" ").map(card);
const key = (c: Card) => c.rank * 4 + c.suit;
const pct = (x: number, d = 1) => (x * 100).toFixed(d) + "%";

function choose(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return r;
}

// 5장 족보 점수: [족보 등급, 비교용 숫자...]를 한 숫자로 접는다.
function rank5(h: Card[]): number {
  const rs = h.map((c) => c.rank).sort((a, b) => b - a);
  const flush = h.every((c) => c.suit === h[0].suit);
  const uniq = [...new Set(rs)];
  let straightHigh = 0;
  if (uniq.length === 5) {
    if (rs[0] - rs[4] === 4) straightHigh = rs[0];
    else if (rs.join() === "14,5,4,3,2") straightHigh = 5;
  }
  const counts = new Map<number, number>();
  for (const r of rs) counts.set(r, (counts.get(r) ?? 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const shape = groups.map((g) => g[1]).join("");
  const kick = groups.map((g) => g[0]);
  let cat: number;
  let tb: number[] = kick;
  if (straightHigh && flush) { cat = 8; tb = [straightHigh]; }
  else if (shape === "41") cat = 7;
  else if (shape === "32") cat = 6;
  else if (flush) { cat = 5; tb = rs; }
  else if (straightHigh) { cat = 4; tb = [straightHigh]; }
  else if (shape === "311") cat = 3;
  else if (shape === "221") cat = 2;
  else if (shape === "2111") cat = 1;
  else { cat = 0; tb = rs; }
  return tb.reduce((acc, r, i) => acc + r * 15 ** (4 - i), cat * 15 ** 5);
}

function best7(cs: Card[]): number {
  let best = -1;
  for (let a = 0; a < 7; a++)
    for (let b = a + 1; b < 7; b++) {
      const five = cs.filter((_, i) => i !== a && i !== b);
      best = Math.max(best, rank5(five));
    }
  return best;
}

function deckWithout(used: Card[]): Card[] {
  const u = new Set(used.map(key));
  const d: Card[] = [];
  for (let s = 0; s < 4; s++) for (let r = 2; r <= 14; r++) if (!u.has(r * 4 + s)) d.push({ rank: r, suit: s });
  return d;
}

// 남은 카드를 전부 깔아 보는 정확한 에쿼티(무승부는 반으로 나눈다).
function equity(hero: Card[], villain: Card[], board: Card[], cardsToCome: 1 | 2): number {
  const deck = deckWithout([...hero, ...villain, ...board]);
  let win = 0, total = 0;
  const run = (extra: Card[]) => {
    const b = [...board, ...extra];
    const fill = (cs: Card[]) => (b.length === 5 ? best7([...cs, ...b]) : best6(cs, b));
    const h = fill(hero), v = fill(villain);
    win += h > v ? 1 : h === v ? 0.5 : 0;
    total++;
  };
  if (cardsToCome === 1) for (const c of deck) run([c]);
  else for (let i = 0; i < deck.length; i++) for (let j = i + 1; j < deck.length; j++) run([deck[i], deck[j]]);
  return win / total;
}
// 턴까지만 본 6장 중 가장 좋은 5장.
function best6(hole: Card[], board: Card[]): number {
  const cs = [...hole, ...board];
  let best = -1;
  for (let a = 0; a < 6; a++) best = Math.max(best, rank5(cs.filter((_, i) => i !== a)));
  return best;
}

const hero = cards("Ts 9s");
const board = cards("Ks 6s 2d");

console.log("== 1편: 외워둘 확률 ==");
console.log("포켓 페어를 받을 확률      ", pct(3 / 51), "(1/17)");
console.log("수딧을 받을 확률           ", pct(12 / 51));
console.log("AA를 받을 확률             ", pct(1 / 221, 2), "(1/221)");
const flops = choose(50, 3);
console.log("포켓 페어가 플랍에 셋 이상 ", pct(1 - choose(48, 3) / flops));
console.log("수딧이 플랍에 플러시 드로우", pct((choose(11, 2) * 39) / flops));
console.log("수딧이 플랍에 플러시 완성  ", pct(choose(11, 3) / flops));

console.log("\n== 1편: 아웃츠와 2와 4의 법칙 (플랍 뒤 남은 카드 47장) ==");
console.log("아웃츠 | 턴 한 장 정확 | ×2 | 리버까지 정확 | ×4 | ×4-(아웃츠-8)");
for (const n of [2, 4, 6, 8, 9, 12, 15]) {
  const one = n / 47;
  const two = 1 - choose(47 - n, 2) / choose(47, 2);
  const adj = n > 8 ? 4 * n - (n - 8) : 4 * n;
  console.log(`${String(n).padStart(5)} | ${pct(one).padStart(13)} | ${String(2 * n).padStart(2)}% | ${pct(two).padStart(13)} | ${String(4 * n).padStart(2)}% | ${adj}%`);
}

console.log("\n== 1편: 에쿼티 (T♠9♠, 보드 K♠6♠2♦) ==");
const villains: [string, string][] = [
  ["K♥Q♣ (탑 페어)", "Kh Qc"],
  ["6♥6♣ (셋)", "6h 6c"],
  ["A♠Q♠ (더 높은 플러시 드로우)", "As Qs"],
];
for (const [name, v] of villains) {
  const vc = cards(v);
  console.log(`vs ${name}: 턴 한 장 ${pct(equity(hero, vc, board, 1))}, 리버까지 ${pct(equity(hero, vc, board, 2))}`);
}

console.log("\n== 2편: 팟 오즈, EV, 임플라이드 오즈 ==");
const pot = 100, bet = 50, call = 50;
const need = call / (pot + bet + call);
console.log("콜에 필요한 승률", pct(need), `= ${call} / (${pot} + ${bet} + ${call})`);
const pRiver = 1 - choose(38, 2) / choose(47, 2);
const pTurn = 9 / 47;
const ev = (p: number, win: number, lose: number) => p * win - (1 - p) * lose;
console.log("올인이라 리버까지 본다면 EV(콜) =", ev(pRiver, pot + bet, call).toFixed(2), "달러");
console.log("턴 한 장만 본다면 EV(콜)       =", ev(pTurn, pot + bet, call).toFixed(2), "달러");
const implied = ((1 - pTurn) * call) / pTurn - (pot + bet);
console.log("턴 한 장으로 본전이 되려면 맞았을 때 더 받아야 할 돈 =", implied.toFixed(2), "달러");

console.log("\n== 3편: 콤보 ==");
console.log("포켓 페어 한 종류      ", choose(4, 2));
console.log("페어 아닌 한 종류      ", 4 * 4, "(수딧", 4, "+ 오프수트", 12, ")");
console.log("보드에 K가 한 장일 때 KK", choose(3, 2));
console.log("보드에 K가 한 장일 때 AK", 4 * 3);
console.log("내가 A 한 장, 보드에 K 한 장일 때 AK", 3 * 3);
console.log("보드 K♠6♠2♦에서 셋 콤보(KK·66·22)", choose(3, 2) * 3);
console.log("보드 K♠6♠2♦에서 AK 콤보", 4 * 3);

console.log("\n== 4편: 손익분기 %, 블러프 대 밸류 ==");
console.log("베팅 크기(팟 대비) | 블러프 손익분기 폴드율 | 콜러가 필요한 승률 | 블러프 비율 | 블러프:밸류");
for (const f of [1 / 3, 0.5, 0.75, 1, 2]) {
  const be = f / (1 + f);
  const callNeed = f / (1 + 2 * f);
  const ratio = callNeed / (1 - callNeed);
  console.log(`${String(Math.round(f * 100)).padStart(16)}% | ${pct(be).padStart(20)} | ${pct(callNeed).padStart(16)} | ${pct(callNeed).padStart(10)} | 1:${(1 / ratio).toFixed(2)}`);
}

console.log("\n== 5편: SPR, 빅블라인드, 뱅크롤 ==");
for (const n of [1, 2, 3]) console.log(`팟 크기 베팅 ${n}번으로 다 들어가는 SPR =`, (3 ** n - 1) / 2);
const stack = 1000, flopPot = 100;
console.log("유효 스택 1000달러, 플랍 팟 100달러 SPR =", stack / flopPot);
console.log("블라인드 5/10에서 1000달러 =", stack / 10, "BB");
console.log("상대가 600달러라면 유효 스택 =", Math.min(stack, 600), "달러 =", Math.min(stack, 600) / 10, "BB");
// 파산 확률 근사: RoR = exp(-2 * 윈레이트 * 자금 / 분산). 윈레이트·표준편차 단위는 BB/100핸드.
const ror = (wr: number, sd: number, bankrollBB: number) => Math.exp((-2 * wr * bankrollBB) / (sd * sd));
console.log("가정: 윈레이트 5BB/100핸드, 표준편차 100BB/100핸드");
for (const buyins of [10, 20, 30, 50]) {
  console.log(`${String(buyins).padStart(3)} 바이인(${buyins * 100}BB) 파산 확률 ${pct(ror(5, 100, buyins * 100), 2)}`);
}

console.log("\n== 3편: 범위 에쿼티 (셋 9콤보 + AK 12콤보 + KQ 12콤보) ==");
// 범위의 콤보를 하나씩 만들고, 보드나 내 손패와 겹치는 콤보는 뺀 뒤 리버까지 에쿼티를 평균한다.
function combosOf(r1: string, r2: string): Card[][] {
  const out: Card[][] = [];
  const used = new Set([...hero, ...board].map(key));
  for (let s1 = 0; s1 < 4; s1++)
    for (let s2 = 0; s2 < 4; s2++) {
      if (r1 === r2 && s2 <= s1) continue;
      const a = card(r1 + SUITS[s1]), b = card(r2 + SUITS[s2]);
      if (!used.has(key(a)) && !used.has(key(b))) out.push([a, b]);
    }
  return out;
}
const range: [string, Card[][]][] = [
  ["셋(KK·66·22)", [...combosOf("K", "K"), ...combosOf("6", "6"), ...combosOf("2", "2")]],
  ["AK", combosOf("A", "K")],
  ["KQ", combosOf("K", "Q")],
];
let sum = 0, n = 0;
for (const [name, cs] of range) {
  const eqs = cs.map((v) => equity(hero, v, board, 2));
  const avg = eqs.reduce((a, b) => a + b, 0) / eqs.length;
  console.log(`${name}: ${cs.length}콤보, 평균 에쿼티 ${pct(avg)}`);
  sum += eqs.reduce((a, b) => a + b, 0);
  n += cs.length;
}
console.log(`범위 전체 ${n}콤보, 에쿼티 ${pct(sum / n)}`);
console.log("Q♠K♥ 한 콤보: 리버까지", pct(equity(hero, cards("Qs Kh"), board, 2)), "/ Q♥K♥:", pct(equity(hero, cards("Qh Kh"), board, 2)));
let turnSum = 0;
for (const [, cs] of range) for (const v of cs) turnSum += equity(hero, v, board, 1);
console.log(`범위 전체 턴 한 장 에쿼티 ${pct(turnSum / n)}`);

console.log("\n== 5편: 파산 확률 몬테카를로 검증 ==");
// 100핸드마다 평균 5BB, 표준편차 100BB인 정규분포로 결과를 더한다.
// 뱅크롤이 0 이하가 되면 파산, 15,000BB에 닿으면 살아남은 것으로 본다(그 뒤 파산 확률은 e^-15 미만).
let seed = 20261211;
const rand = () => {
  // mulberry32: 시드를 고정해 실행할 때마다 같은 결과가 나온다.
  seed = (seed + 0x6d2b79f5) | 0;
  let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return (((x ^ (x >>> 14)) >>> 0) + 0.5) / 4294967296;
};
const normal = () => Math.sqrt(-2 * Math.log(rand())) * Math.cos(2 * Math.PI * rand());
const TRIALS = 10000;
for (const startBB of [1000, 2000, 3000]) {
  let ruined = 0;
  for (let t = 0; t < TRIALS; t++) {
    let b = startBB;
    while (b > 0 && b < 15000) b += 5 + 100 * normal();
    if (b <= 0) ruined++;
  }
  console.log(`${startBB}BB에서 시작: 시뮬레이션 ${pct(ruined / TRIALS)} (${TRIALS}회), 근사식 ${pct(ror(5, 100, startBB))}`);
}

// ===== 1편 보강: 예제와 심화(아웃츠 20장까지의 오차, 백도어 드로우) =====
// 블록으로 감싸 이름이 앞부분과 겹치지 않게 한다.
{
  const hero0 = cards("Ts 9s");
  const board0 = cards("Ks 6s 2d");
  // ---- 1편 추가분: 예제와 심화 (pokerMath.ts에 합칠 부분) ----
  // 승/무/패 수를 그대로 센다(예제의 손계산용).
  function wtl(hero: Card[], villain: Card[], board: Card[]): { w: number; t: number; l: number; n: number } {
    const deck = deckWithout([...hero, ...villain, ...board]);
    let w = 0, t = 0, l = 0;
    const run = (extra: Card[]) => {
      const b = [...board, ...extra];
      const f = (cs: Card[]) => best7([...cs, ...b]);
      const h = f(hero), v = f(villain);
      if (h > v) w++; else if (h === v) t++; else l++;
    };
    if (board.length === 4) for (const c of deck) run([c]);
    else for (let i = 0; i < deck.length; i++) for (let j = i + 1; j < deck.length; j++) run([deck[i], deck[j]]);
    return { w, t, l, n: w + t + l };
  }

  console.log("== 1편 그림 1: 외워둘 확률");
  console.log("포켓 페어", pct(3 / 51), "수딧", pct(12 / 51), "AA", pct(6 / choose(52, 2), 2));
  console.log("셋 이상", pct(1 - choose(48, 3) / choose(50, 3)), "플러시 드로우", pct((choose(11, 2) * 39) / choose(50, 3)), "플러시", pct(choose(11, 3) / choose(50, 3)));

  console.log("== 1편 예제 1: AK를 받을 확률");
  console.log("AK 조합", 4 * 4, "전체", choose(52, 2), "확률", pct(16 / choose(52, 2), 2), "AKs", 4, pct(4 / choose(52, 2), 2));

  console.log("== 1편 그림 2: 990가지 런아웃 승/무/패");
  for (const v of ["Kh Qc", "6h 6c", "As Qs"]) {
    const r = wtl(hero0, cards(v), board0);
    console.log(v, r, "에쿼티", pct((r.w + r.t / 2) / r.n));
  }

  console.log("== 1편 예제 2: 무승부가 섞인 에쿼티 (K♣Q♣ 대 K♦Q♥, 플랍 J♣T♠2♥)");
  {
    const r = wtl(cards("Kc Qc"), cards("Kd Qh"), cards("Jc Ts 2h"));
    console.log(r, "에쿼티", pct((r.w + r.t / 2) / r.n), "상대", pct((r.l + r.t / 2) / r.n));
  }

  console.log("== 1편 예제 3: 클린 아웃츠 (8♥7♥ 대 Q♦Q♣, 보드 9♣6♦2♦K♦)");
  {
    const h = cards("8h 7h"), v = cards("Qd Qc"), b = cards("9c 6d 2d Kd");
    const deck = deckWithout([...h, ...v, ...b]);
    const wins: string[] = [];
    for (const c of deck) {
      const bb = [...b, c];
      if (best7([...h, ...bb]) > best7([...v, ...bb])) wins.push(RANKS[c.rank - 2] + SUITS[c.suit]);
    }
    console.log("남은", deck.length, "이기는 카드", wins.length, wins.join(" "), pct(wins.length / deck.length));
  }

  console.log("== 1편 예제 4: 플러시 드로우 + 거트샷 (J♥T♥, 플랍 Q♥8♣3♥: 플러시 9장 + 거트샷 9 세 장)");
  {
    // 손패 J♥T♥, 플랍 Q♥8♣3♥: 플러시 아웃츠 9장, 거트샷(9) 4장 중 9♥는 이미 셈 -> 3장, 합 12
    const h = cards("Jh Th"), b = cards("Qh 8c 3h");
    const deck = deckWithout([...h, ...b]);
    const outs = deck.filter((c) => c.suit === 1 || c.rank === 9);
    console.log("아웃츠", outs.length, "한 장", pct(outs.length / 47), "리버까지", pct(1 - choose(47 - outs.length, 2) / choose(47, 2)));
  }

  console.log("== 1편 심화: 아웃츠 1~20, 정확값 대 x2, x4, 보정");
  for (let o = 1; o <= 20; o++) {
    const one = o / 47, two = 1 - choose(47 - o, 2) / choose(47, 2);
    const x4 = 4 * o, adj = o > 8 ? 4 * o - (o - 8) : 4 * o;
    console.log(o, pct(one), 2 * o + "%", pct(two), x4 + "%", adj + "%", "x4오차", (x4 - two * 100).toFixed(1), "보정오차", (adj - two * 100).toFixed(1));
  }

  console.log("== 1편 심화: 백도어(런너러너) 드로우");
  {
    // 백도어 플러시: 손패 A♥5♥, 플랍 K♥8♣2♠ -> 하트 3장, 남은 하트 10장 중 턴·리버 둘 다
    const bf = choose(10, 2) / choose(47, 2);
    console.log("백도어 플러시", choose(10, 2), "/", choose(47, 2), pct(bf));
    // 백도어 스트레이트: 손패 9♦8♣, 플랍 K♠7♥2♣ -> (T,J) (6,T) (5,6) 조합
    const h = cards("9d 8c"), b = cards("Ks 7h 2c");
    const deck = deckWithout([...h, ...b]);
    let st = 0;
    for (let i = 0; i < deck.length; i++) for (let j = i + 1; j < deck.length; j++) {
      const r = Math.floor(best7([...h, ...b, deck[i], deck[j]]) / 15 ** 5);
      if (r === 4) st++;
    }
    console.log("백도어 스트레이트(스트레이트 완성 조합)", st, "/", choose(47, 2), pct(st / choose(47, 2)));
    console.log("아웃츠 1장의 리버까지 확률", pct(1 - choose(46, 2) / choose(47, 2)), "2장", pct(1 - choose(45, 2) / choose(47, 2)));
  }
}

// ===== 2편 보강: 예제, 그림, 아웃츠별 본전 임플라이드 오즈 =====
// 블록으로 감싸 이름이 앞부분과 겹치지 않게 한다.
{
  const hero = cards("Ts 9s");
  const board = cards("Ks 6s 2d");

  // ===== 2편 보강: 예제, 그림, 더 깊게 (pokerMath.ts의 "2편" 절 뒤에 합칠 코드) =====
  const evCall = (p: number, win: number, lose: number) => p * win - (1 - p) * lose;
  const pTwo = (outs: number) => 1 - choose(47 - outs, 2) / choose(47, 2);
  const needPct = (pot: number, bet: number) => bet / (pot + bet + bet);

  console.log("\n== 2편 예제: 규칙 5, 팟 60달러에 상대 20달러 올인, 오픈엔드 8아웃 ==");
  console.log("필요 승률", pct(needPct(60, 20)), "= 20 / (60 + 20 + 20)");
  console.log("리버까지 맞출 확률", pct(pTwo(8)), `= 1 - C(39,2)/C(47,2) = ${choose(47, 2) - choose(39, 2)} / ${choose(47, 2)}`);

  console.log("\n== 2편 예제: 규칙 6, 팟 100달러에 상대 100달러 올인, 거트샷 4아웃 ==");
  console.log("필요 승률", pct(needPct(100, 100)));
  console.log("리버까지 맞출 확률", pct(pTwo(4)), `= ${choose(47, 2) - choose(43, 2)} / ${choose(47, 2)}`);
  console.log("EV(콜) =", evCall(pTwo(4), 200, 100).toFixed(2), "달러");

  console.log("\n== 2편 예제: 규칙 7, 팟 60달러에 상대 20달러(칩 더 있음), 오픈엔드 8아웃, 턴 한 장 ==");
  console.log("턴 한 장 확률", pct(8 / 47), "필요 승률", pct(needPct(60, 20)));
  console.log("EV(콜, 턴 한 장) =", evCall(8 / 47, 80, 20).toFixed(2), "달러");
  console.log("본전에 필요한 추가 금액 X =", ((39 / 8) * 20 - 80).toFixed(2), "달러 (8 × (80 + X) ≥ 39 × 20)");

  console.log("\n== 2편 리버스 임플라이드 오즈: T♠9♠ vs A♠Q♠, 리버까지 990가지 ==");
  {
    const v = cards("As Qs");
    const deck = deckWithout([...hero, ...v, ...board]);
    let spadeWin = 0, spadeLose = 0, noSpadeWin = 0, noSpadeLose = 0, ties = 0;
    for (let i = 0; i < deck.length; i++) for (let j = i + 1; j < deck.length; j++) {
      const run = [deck[i], deck[j]];
      const b = [...board, ...run];
      const h = best7([...hero, ...b]), w = best7([...v, ...b]);
      const spade = run.some((c) => c.suit === 0);
      if (h === w) { ties++; continue; }
      if (spade) h > w ? spadeWin++ : spadeLose++; else h > w ? noSpadeWin++ : noSpadeLose++;
    }
    console.log("스페이드가 한 장 이상 나와 내가 이김:", spadeWin);
    console.log("스페이드가 한 장 이상 나와 내가 짐  :", spadeLose);
    console.log("스페이드 없이 내가 이김            :", noSpadeWin);
    console.log("스페이드 없이 내가 짐              :", noSpadeLose);
    console.log("무승부                             :", ties);
    console.log("합계", spadeWin + spadeLose + noSpadeWin + noSpadeLose + ties);
  }

  console.log("\n== 2편 더 깊게: 아웃츠별 턴 한 장 기준 본전 임플라이드 오즈 (팟 100, 베팅 50) ==");
  console.log("아웃츠 | 턴 한 장 확률 | 턴 한 장 EV | 맞았을 때 더 받아야 할 돈 | 베팅 대비 배수 | 리버까지 확률");
  for (const o of [4, 6, 8, 9, 12, 15]) {
    const p = o / 47;
    const x = ((47 - o) * 50) / o - 150;
    console.log(`${String(o).padStart(5)} | ${pct(p).padStart(12)} | ${evCall(p, 150, 50).toFixed(2).padStart(10)} | ${x.toFixed(2).padStart(22)} | ${(x / 50).toFixed(2).padStart(12)} | ${pct(pTwo(o)).padStart(10)}`);
  }
  console.log("턴 한 장으로 바로 본전이 되는 최소 아웃츠: 47 × 25% =", 47 * 0.25, "장 이상");
}

// ===== 3편 보강: 콤보 격자, 예제, 블로커, 상위 x% 범위 =====
// 블록으로 감싸 이름이 앞부분과 겹치지 않게 한다.
{
  // 보이는 카드(dead)와 겹치지 않는 r1r2 콤보. suited: true=수딧만, false=오프수트만, undefined=둘 다.
  function combos(r1: string, r2: string, dead: Card[], suited?: boolean): Card[][] {
    const used = new Set(dead.map(key));
    const out: Card[][] = [];
    for (let s1 = 0; s1 < 4; s1++)
      for (let s2 = 0; s2 < 4; s2++) {
        if (r1 === r2 && s2 <= s1) continue;
        if (r1 !== r2 && suited === true && s1 !== s2) continue;
        if (r1 !== r2 && suited === false && s1 === s2) continue;
        const a = card(r1 + SUITS[s1]), b = card(r2 + SUITS[s2]);
        if (!used.has(key(a)) && !used.has(key(b))) out.push([a, b]);
      }
    return out;
  }
  const n = (r1: string, r2: string, dead: Card[] = [], suited?: boolean) => combos(r1, r2, dead, suited).length;

  console.log("== 13x13 격자와 전체 콤보 ==");
  let pairs = 0, suitedCnt = 0, offCnt = 0, types = 0;
  for (let i = 0; i < 13; i++)
    for (let j = 0; j < 13; j++) {
      types++;
      const a = RANKS[12 - i], b = RANKS[12 - j];
      if (i === j) pairs += n(a, a);
      else if (i < j) suitedCnt += n(a, b, [], true); // 위쪽 삼각형 = 수딧
      else offCnt += n(b, a, [], false); // 아래쪽 = 오프수트
    }
  console.log(`핸드 종류 ${types}개: 페어 13종 ${pairs}콤보, 수딧 78종 ${suitedCnt}콤보, 오프수트 78종 ${offCnt}콤보, 합계 ${pairs + suitedCnt + offCnt} = C(52,2) ${choose(52, 2)}`);

  console.log("\n== 예제 1: 범위 {QQ, AKs} ==");
  const qq = n("Q", "Q"), aks = n("A", "K", [], true);
  console.log(`QQ ${qq}, AKs ${aks}, 합 ${qq + aks}, QQ 비율 ${pct(qq / (qq + aks))}`);

  console.log("\n== 예제 2: 보드 A♥7♣2♦ ==");
  const b2 = cards("Ah 7c 2d");
  console.log(`보드만: AA ${n("A", "A", b2)}, 77 ${n("7", "7", b2)}, AK ${n("A", "K", b2)}`);
  const b2h = [...b2, ...cards("As Qc")];
  console.log(`내 손 A♠Q♣까지: AA ${n("A", "A", b2h)}, 77 ${n("7", "7", b2h)}, AK ${n("A", "K", b2h)}`);

  console.log("\n== 예제 3: 예시 보드에서 KQ를 뺀 범위(셋 + AK) ==");
  const hero = cards("Ts 9s"), board = cards("Ks 6s 2d");
  const dead = [...hero, ...board];
  const sets = [...combos("K", "K", dead), ...combos("6", "6", dead), ...combos("2", "2", dead)];
  const ak = combos("A", "K", dead);
  const eqSum = (cs: Card[][]) => cs.reduce((s, v) => s + equity(hero, v, board, 2), 0);
  const sSet = eqSum(sets), sAk = eqSum(ak);
  console.log(`셋 ${sets.length}콤보 평균 ${pct(sSet / sets.length)}, AK ${ak.length}콤보 평균 ${pct(sAk / ak.length)}`);
  console.log(`셋+AK ${sets.length + ak.length}콤보, 셋 비율 ${pct(sets.length / (sets.length + ak.length))}, 범위 에쿼티 ${pct((sSet + sAk) / (sets.length + ak.length))}`);

  console.log("\n== 더 깊게: 상위 범위 콤보 수와 블로커 ==");
  const total = choose(52, 2);
  const r1 = n("Q", "Q") + n("K", "K") + n("A", "A") + n("A", "K");
  console.log(`QQ+ AK: ${r1}콤보 = 전체의 ${pct(r1 / total)}`);
  const r2 = ["T", "J", "Q", "K", "A"].reduce((s, r) => s + n(r, r), 0) + n("A", "K") + n("A", "Q");
  console.log(`TT+ AQ+: ${r2}콤보 = 전체의 ${pct(r2 / total)}`);
  const mine = cards("As Ah");
  const aa = n("A", "A", mine), kk = n("K", "K", mine), qq2 = n("Q", "Q", mine), ak2 = n("A", "K", mine);
  const r1b = aa + kk + qq2 + ak2;
  console.log(`내가 A♠A♥: AA ${aa}, KK ${kk}, QQ ${qq2}, AK ${ak2}, 합 ${r1b}`);
  console.log(`AK 비율: 블로커 없음 ${pct(n("A", "K") / r1)} -> A♠A♥ 쥠 ${pct(ak2 / r1b)}`);

  console.log("\n== 더 깊게 예제: 내가 K♠K♥ ==");
  const kkHand = cards("Ks Kh");
  const aa3 = n("A", "A", kkHand), kk3 = n("K", "K", kkHand), qq3 = n("Q", "Q", kkHand), ak3 = n("A", "K", kkHand);
  console.log(`AA ${aa3}, KK ${kk3}, QQ ${qq3}, AK ${ak3}, 합 ${aa3 + kk3 + qq3 + ak3}, AA 비율 ${pct(aa3 / (aa3 + kk3 + qq3 + ak3))}`);

  console.log("\n== 점검 문항: JJ+ AK ==");
  const r3 = ["J", "Q", "K", "A"].reduce((s, r) => s + n(r, r), 0) + n("A", "K");
  console.log(`JJ+ AK: ${r3}콤보 = 전체의 ${pct(r3 / total)}`);
}

// ===== 4편 보강: 곡선, 예제, MDF와 세미 블러프 =====
// 블록으로 감싸 이름이 앞부분과 겹치지 않게 한다.
{

  // ---- 4편 보강: 그림, 예제, 더 깊게 (pokerMath.ts 끝에 붙여 쓴다) ----
  console.log("\n== 4편 보강: 곡선 (베팅 크기 s = B/P) ==");
  console.log("s | 손익분기 폴드율 s/(1+s) | 블러프 비율 s/(1+2s) | MDF 1/(1+s)");
  for (const s of [0.25, 0.5, 0.75, 1, 1.5, 2, 2.5, 3]) {
    console.log(`${s} | ${pct(s / (1 + s))} | ${pct(s / (1 + 2 * s))} | ${pct(1 / (1 + s))}`);
  }
  console.log("\n== 4편 보강: 예제 ==");
  console.log("팟 80, 블러프 60의 손익분기 폴드율 =", pct(60 / (80 + 60)));
  console.log("팟 80, 블러프 60, 폴드율 50%의 EV =", (0.5 * 80 - 0.5 * 60).toFixed(2), "달러");
  console.log("1/2 팟 벳, 밸류 9콤보에 섞을 블러프 =", 9 * (0.5 / (1 + 2 * 0.5)) / (1 - 0.5 / (1 + 2 * 0.5)), "콤보");
  console.log("3/4 팟 벳, 밸류 14콤보에 섞을 블러프 =", (14 * (0.75 / 2.5) / (1 - 0.75 / 2.5)).toFixed(2), "콤보");
  console.log("팟 200 베팅 100에 상대가 콜하는 최소 비율(MDF) =", pct(200 / (200 + 100)));

  console.log("\n== 4편 보강: 턴 세미 블러프 vs 리버 블러프 ==");
  // 턴: 보드 K♠6♠2♦4♣, 팟 200, 상대 K♥Q♣(탑 페어). 내가 100(1/2 팟)을 벳한다.
  // 상대가 콜하면 팟 400이 되고 리버를 한 장 본다. 리버에서는 더 베팅하지 않는다고 가정한다.
  const turnBoard = cards("Ks 6s 2d 4c");
  const villainTP = cards("Kh Qc");
  const eqTurn = equity(hero, villainTP, turnBoard, 1);
  console.log("턴에서 리버 한 장 남은 에쿼티 vs K♥Q♣ =", pct(eqTurn), `(${Math.round(eqTurn * 44)}/44)`);
  const P = 200, B = 100;
  const calledEV = eqTurn * (P + 2 * B) - B;
  console.log("콜을 받았을 때의 EV(베팅 전 기준) =", calledEV.toFixed(2), "달러");
  const semiBE = -calledEV / (P - calledEV);
  console.log("세미 블러프의 손익분기 폴드율 =", pct(semiBE), " (리버 블러프는", pct(B / (P + B)) + ")");
  const checkEV = eqTurn * P;
  console.log("턴에서 체크하고 리버를 공짜로 볼 때의 EV =", checkEV.toFixed(2), "달러");
  const beatCheck = (checkEV - calledEV) / (P - calledEV);
  console.log("세미 블러프가 체크보다 나아지는 폴드율 =", pct(beatCheck));
  console.log("폴드율 | 턴 세미 블러프 EV | 턴 체크 EV | 리버 블러프 EV");
  for (const F of [0, 0.1, 0.2, 0.3, 0.4, 0.5]) {
    const semi = F * P + (1 - F) * calledEV;
    const river = F * P - (1 - F) * B;
    console.log(`${pct(F, 0)} | ${semi.toFixed(2)} | ${checkEV.toFixed(2)} | ${river.toFixed(2)}`);
  }
}

// ===== 5편 보강: 예제, 그림 데이터, 다운스윙과 윈레이트 신뢰구간 =====
// 블록으로 감싸 이름이 앞부분과 겹치지 않게 한다.
{
  // 5편 추가 계산: 예제, 그림 데이터, 더 깊게(다운스윙과 윈레이트 신뢰구간).
  // 그림용 데이터는 fig에 모으고, 블록 끝의 주석을 풀면 JSON으로 출력한다.
  const pct = (x: number, d = 1) => (x * 100).toFixed(d) + "%";
  const ror = (wr: number, sd: number, bankrollBB: number) => Math.exp((-2 * wr * bankrollBB) / (sd * sd));

  // 표준정규분포 누적분포: Abramowitz-Stegun 7.1.26 근사(오차 1.5e-7 이하)로 erf를 계산한다.
  function phi(z: number): number {
    const x = Math.abs(z) / Math.SQRT2;
    const t = 1 / (1 + 0.3275911 * x);
    const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
  }

  function makeRand(s: number) {
    let seed = s;
    const rand = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
      return (((x ^ (x >>> 14)) >>> 0) + 0.5) / 4294967296;
    };
    const normal = () => Math.sqrt(-2 * Math.log(rand())) * Math.cos(2 * Math.PI * rand());
    return normal;
  }

  const fig: Record<string, unknown> = {};

  console.log("== 예제 ==");
  // 규칙 11 예제: 플랍 팟 30달러, 유효 스택 120달러.
  {
    const pot = 30, stack = 120;
    console.log("SPR =", stack / pot);
    const bet1 = pot; // 플랍 팟 크기 베팅과 콜
    const pot2 = pot + 2 * bet1, left2 = stack - bet1;
    console.log(`플랍 팟 베팅 ${bet1} 콜 뒤: 팟 ${pot2}, 남은 스택 ${left2}`);
    console.log(`턴 팟 크기 베팅 ${pot2} >= 남은 스택 ${left2}:`, pot2 >= left2);
    const spr = [1, 4, 13].map((s) => ({ spr: s, bets: Math.round(Math.log(2 * s + 1) / Math.log(3)) }));
    fig.spr = spr;
  }
  // 규칙 12 예제: 블라인드 1/2, 내 스택 150달러, 상대 스택 400달러.
  {
    const bb = 2, me = 150, opp = 400;
    console.log(`내 스택 ${me / bb}BB, 상대 ${opp / bb}BB, 유효 스택 ${Math.min(me, opp) / bb}BB`);
    console.log("블라인드 1/2의 200달러 =", 200 / 2, "BB, 블라인드 5/10의 1000달러 =", 1000 / 10, "BB");
  }
  // 규칙 13 예제: 윈레이트 3BB, 표준편차 90BB, 파산 확률 5% 이하가 되는 뱅크롤.
  {
    const wr = 3, sd = 90, target = 0.05;
    const need = (-Math.log(target) * sd * sd) / (2 * wr);
    console.log(`-ln(0.05) = ${(-Math.log(target)).toFixed(4)}, 분산 ${sd * sd}`);
    console.log(`필요 뱅크롤 = ${need.toFixed(1)}BB = ${(need / 100).toFixed(1)} 바이인`);
    console.log(`검산: 4,100BB에서 파산 확률 ${pct(ror(wr, sd, 4100), 2)}, 4,000BB에서 ${pct(ror(wr, sd, 4000), 2)}`);
    console.log(`같은 뱅크롤 3,000BB(30 바이인)에서 이 플레이어의 파산 확률 ${pct(ror(wr, sd, 3000), 1)}`);
  }

  console.log("\n== 그림: 파산 확률 곡선과 시뮬레이션 점 ==");
  {
    // 위 5편 시뮬레이션과 같은 시드와 순서로 돌려 1,000/2,000/3,000BB 점을 그대로 재현하고, 4,000/5,000BB 점을 이어서 더한다.
    const normal = makeRand(20261211);
    const TRIALS = 10000;
    const pts: { bi: number; sim: number; approx: number }[] = [];
    for (const startBB of [1000, 2000, 3000, 4000, 5000]) {
      let ruined = 0;
      for (let t = 0; t < TRIALS; t++) {
        let b = startBB;
        while (b > 0 && b < 15000) b += 5 + 100 * normal();
        if (b <= 0) ruined++;
      }
      pts.push({ bi: startBB / 100, sim: ruined / TRIALS, approx: ror(5, 100, startBB) });
      console.log(`${startBB / 100} 바이인: 시뮬레이션 ${pct(ruined / TRIALS)}, 근사식 ${pct(ror(5, 100, startBB))}`);
    }
    fig.rorPoints = pts;
    fig.rorCurve = Array.from({ length: 61 }, (_, i) => ({ bi: i, p: ror(5, 100, i * 100) }));
  }

  console.log("\n== 더 깊게 1: N핸드 뒤 손해일 확률(정규 근사) ==");
  {
    const wr = 5, sd = 100;
    const rows = [];
    for (const hands of [1000, 10000, 50000, 100000, 200000]) {
      const k = hands / 100;
      const mean = wr * k, s = sd * Math.sqrt(k);
      const pLoss = phi(-mean / s);
      rows.push({ hands, mean, s, pLoss });
      console.log(`${hands}핸드: 기대 수익 ${mean}BB, 표준편차 ${s.toFixed(0)}BB, 손해일 확률 ${pct(pLoss, 2)}`);
    }
    fig.lossRows = rows;
  }

  console.log("\n== 더 깊게 2: 최대 하락폭(다운스윙) 시뮬레이션 ==");
  {
    // 누적 수익의 최고점에서 이후 가장 많이 떨어진 폭을 최대 하락폭으로 본다. 100핸드 단위, 10,000회.
    const normal = makeRand(20261212);
    const TRIALS = 10000;
    for (const hands of [10000, 50000]) {
      const steps = hands / 100;
      const dds: number[] = [];
      let endLoss = 0;
      for (let t = 0; t < TRIALS; t++) {
        let x = 0, peak = 0, dd = 0;
        for (let i = 0; i < steps; i++) {
          x += 5 + 100 * normal();
          if (x > peak) peak = x;
          if (peak - x > dd) dd = peak - x;
        }
        if (x < 0) endLoss++;
        dds.push(dd);
      }
      dds.sort((a, b) => a - b);
      const q = (p: number) => dds[Math.floor(p * TRIALS)];
      const ge = (v: number) => dds.filter((d) => d >= v).length / TRIALS;
      console.log(`${hands}핸드: 끝에 손해 ${pct(endLoss / TRIALS)}, 최대 하락폭 중앙값 ${q(0.5).toFixed(0)}BB, 상위 10% ${q(0.9).toFixed(0)}BB`);
      console.log(`  최대 하락폭 5 바이인(500BB) 이상 ${pct(ge(500), 2)}(${dds.filter((d) => d >= 500).length}/${TRIALS}회), 10 바이인 이상 ${pct(ge(1000))}, 20 바이인 이상 ${pct(ge(2000))}`);
    }
  }

  console.log("\n== 그림: 잔고 경로 20개(5만 핸드) ==");
  {
    const normal = makeRand(20261213);
    const paths: number[][] = [];
    let neg = 0;
    for (let p = 0; p < 20; p++) {
      let x = 0;
      const path = [0];
      for (let i = 0; i < 500; i++) {
        x += 5 + 100 * normal();
        if ((i + 1) % 5 === 0) path.push(Math.round(x));
      }
      paths.push(path);
      let peak = -Infinity, dd = 0, cur = 0;
      // 그림 설명용: 500핸드 간격 점 기준의 끝값.
      for (const v of path) { cur = v; if (v > peak) peak = v; if (peak - v > dd) dd = peak - v; }
      if (cur < 0) neg++;
      console.log(`경로 ${p + 1}: 끝 ${cur}BB, 최저 ${Math.min(...path)}BB, 점 기준 최대 하락폭 ${dd}BB`);
    }
    console.log(`20개 중 끝에 손해인 경로 ${neg}개`);
    fig.paths = paths;
  }

  console.log("\n== 더 깊게 3: 잰 윈레이트의 95% 신뢰구간 폭 ==");
  {
    const sd = 100;
    for (const hands of [10000, 50000, 100000, 400000]) {
      const se = sd / Math.sqrt(hands / 100);
      console.log(`${hands}핸드: 표준오차 ${se.toFixed(2)}BB/100, 95% 구간 ±${(1.96 * se).toFixed(1)}BB/100`);
    }
    const need = (1.96 * sd / 5) ** 2 * 100;
    console.log(`±5BB/100까지 좁히려면 ${need.toFixed(0)}핸드`);
  }

  // 그림용 데이터(SPR 막대, 파산 확률 곡선, 잔고 경로)를 보려면 다음 줄의 주석을 푼다.
  // console.log("\nFIGJSON " + JSON.stringify(fig));
}
