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
