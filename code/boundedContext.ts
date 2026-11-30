// 온라인 서점의 '책'을 컨텍스트마다 다른 모델로 두고, 번역층과 애그리거트 루트로 경계와 업무 규칙을 지키는 실험. 외부 라이브러리 없음.
// 실행: node boundedContext.ts [주문 수]   (Node 22.18 이상 또는 23.6 이상: 타입 표기만 지우고 실행한다)
//   1) 같은 ISBN의 책을 카탈로그, 주문, 배송 컨텍스트가 각자 어떻게 보는지, 카탈로그 가격이 바뀌면 주문 총액이 어떻게 되는지 본다.
//   2) 같은 무작위 작업(시드 고정)을 '필드가 열린 주문'과 '애그리거트 루트로 감싼 주문'에 적용하고,
//      작업이 끝날 때마다 업무 규칙을 검사해 한 번이라도 규칙을 어긴 주문을 센다. 두 모델의 차이는 캡슐화 여부 하나다.
//   3) 주문 확정 이벤트를 배송 컨텍스트가 나중에 처리하는 흐름을 흉내 내, 두 애그리거트의 상태가 언제 맞춰지는지 본다.

// ---- 카탈로그 컨텍스트: 책 = 진열하고 파는 상품
type CatalogBook = { isbn: string; title: string; author: string; summary: string; price: number };
const catalog = new Map<string, CatalogBook>([
  ["isbn-1", { isbn: "isbn-1", title: "아키텍처 입문", author: "가", summary: "스타일별 장단점", price: 38000 }],
  ["isbn-2", { isbn: "isbn-2", title: "분산 시스템 노트", author: "나", summary: "지연과 장애", price: 27000 }],
  ["isbn-3", { isbn: "isbn-3", title: "도메인 모델링 연습", author: "다", summary: "경계 긋기", price: 32000 }],
]);

// ---- 배송 컨텍스트: 책 = 무게가 있는 물건. 무게는 배송 컨텍스트가 직접 관리한다
type ShippingItem = { isbn: string; weightGrams: number };
const shippingItems = new Map<string, ShippingItem>([
  ["isbn-1", { isbn: "isbn-1", weightGrams: 620 }],
  ["isbn-2", { isbn: "isbn-2", weightGrams: 410 }],
  ["isbn-3", { isbn: "isbn-3", weightGrams: 530 }],
]);
type Shipment = { orderId: string; totalWeightGrams: number };
const shipments = new Map<string, Shipment>();

// ---- 주문 컨텍스트: 책 = 주문에 담은 순간의 이름과 가격(스냅숏)
type ProductSnapshot = { readonly isbn: string; readonly title: string; readonly unitPrice: number };
type OrderConfirmed = { type: "OrderConfirmed"; orderId: string; lines: { isbn: string; qty: number }[] };

// ---- 번역층(안티 커럽션 레이어): 다른 컨텍스트의 모델을 우리 컨텍스트의 말로 옮긴다
const translate = {
  toProduct: (b: CatalogBook): ProductSnapshot => ({ isbn: b.isbn, title: b.title, unitPrice: b.price }),
  toShipment: (e: OrderConfirmed): Shipment => ({
    orderId: e.orderId,
    totalWeightGrams: e.lines.reduce((sum, l) => sum + (shippingItems.get(l.isbn)?.weightGrams ?? 0) * l.qty, 0),
  }),
};

// 업무 규칙(불변식). 총액은 두 모델 모두 항목에서 계산하므로 비교 대상에서 뺐다
const MAX_QTY = 10;
const RULES = {
  qty: "책마다 수량은 1~10권",
  frozen: "확정한 주문은 바꿀 수 없다",
  empty: "빈 주문은 확정할 수 없다",
} as const;
type Rule = keyof typeof RULES;
class RuleError extends Error {
  rule: Rule;
  constructor(rule: Rule) { super(RULES[rule]); this.rule = rule; }
}
type Line = { isbn: string; unitPrice: number; qty: number };
type OrderState = { status: "draft" | "confirmed"; lines: Line[] };

// ---- 애그리거트 루트: 바깥에서는 메서드로만 바꾸고, 바꿀 때마다 규칙을 검사한다
class Order {
  readonly id: string;
  #lines = new Map<string, { product: ProductSnapshot; qty: number }>();
  #status: "draft" | "confirmed" = "draft";
  constructor(id: string) { this.id = id; }
  add(product: ProductSnapshot, qty: number): void {
    this.#mustBeDraft();
    const line = this.#lines.get(product.isbn);
    const next = (line?.qty ?? 0) + qty;
    if (!Number.isInteger(qty) || qty < 1 || next > MAX_QTY) throw new RuleError("qty");
    // 받은 객체를 복사해 고정한다. 같은 책을 다시 담으면 처음 담은 단가를 유지한다(실험의 단순화)
    this.#lines.set(product.isbn, { product: line?.product ?? Object.freeze({ ...product }), qty: next });
  }
  changeQty(isbn: string, qty: number): void {
    this.#mustBeDraft();
    const line = this.#lines.get(isbn);
    if (!line) return;
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) throw new RuleError("qty");
    line.qty = qty;
  }
  confirm(): OrderConfirmed {
    this.#mustBeDraft();
    if (this.#lines.size === 0) throw new RuleError("empty");
    this.#status = "confirmed";
    return { type: "OrderConfirmed", orderId: this.id, lines: [...this.#lines.values()].map((l) => ({ isbn: l.product.isbn, qty: l.qty })) };
  }
  get total(): number { return [...this.#lines.values()].reduce((s, l) => s + l.product.unitPrice * l.qty, 0); }
  state(): OrderState {  // 읽기 전용 사본. 바깥에서 바꿔도 애그리거트에는 영향이 없다
    return { status: this.#status, lines: [...this.#lines.values()].map((l) => ({ isbn: l.product.isbn, unitPrice: l.product.unitPrice, qty: l.qty })) };
  }
  #mustBeDraft(): void { if (this.#status === "confirmed") throw new RuleError("frozen"); }
}

// ---- 비교 대상: 필드가 모두 열린 주문. 규칙은 서비스 함수에 있지만, 다른 코드가 필드를 직접 바꿀 수 있다
type OpenOrder = { id: string } & OrderState;
const openTotal = (o: OpenOrder) => o.lines.reduce((s, l) => s + l.unitPrice * l.qty, 0);
const orderService = {  // 규칙을 지키는 경로. 애그리거트와 같은 검사를 한다
  add(o: OpenOrder, p: ProductSnapshot, qty: number): void {
    if (o.status === "confirmed") throw new RuleError("frozen");
    const line = o.lines.find((l) => l.isbn === p.isbn);
    const next = (line?.qty ?? 0) + qty;
    if (!Number.isInteger(qty) || qty < 1 || next > MAX_QTY) throw new RuleError("qty");
    if (line) line.qty = next; else o.lines.push({ isbn: p.isbn, unitPrice: p.unitPrice, qty });
  },
  changeQty(o: OpenOrder, isbn: string, qty: number): void {
    if (o.status === "confirmed") throw new RuleError("frozen");
    const line = o.lines.find((l) => l.isbn === isbn);
    if (!line) return;
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) throw new RuleError("qty");
    line.qty = qty;
  },
  confirm(o: OpenOrder): void {
    if (o.status === "confirmed") throw new RuleError("frozen");
    if (o.lines.length === 0) throw new RuleError("empty");
    o.status = "confirmed";
  },
};
const directEdit = {  // 규칙을 모르는 경로(예: 관리 도구, 일괄 보정 스크립트). 같은 상태 변경을 검사 없이 한다
  add(o: OpenOrder, p: ProductSnapshot, qty: number): void {
    const line = o.lines.find((l) => l.isbn === p.isbn);
    if (line) line.qty += qty; else o.lines.push({ isbn: p.isbn, unitPrice: p.unitPrice, qty });
  },
  changeQty(o: OpenOrder, isbn: string, qty: number): void {
    const line = o.lines.find((l) => l.isbn === isbn);
    if (line) line.qty = qty;
  },
  confirm(o: OpenOrder): void { o.status = "confirmed"; },
};

// 작업 하나가 끝날 때마다 부른다. before는 작업 직전 상태다
function broken(before: OrderState, after: OrderState): Rule[] {
  const found: Rule[] = [];
  if (after.lines.some((l) => !Number.isInteger(l.qty) || l.qty < 1 || l.qty > MAX_QTY)) found.push("qty");
  if (before.status === "confirmed" && JSON.stringify(before.lines) !== JSON.stringify(after.lines)) found.push("frozen");
  if (after.status === "confirmed" && after.lines.length === 0) found.push("empty");
  return found;
}
const copy = (s: OrderState): OrderState => ({ status: s.status, lines: s.lines.map((l) => ({ ...l })) });

// ---- 무작위 작업 만들기 (시드 고정, mulberry32)
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type Op = { kind: "add" | "changeQty" | "confirm"; isbn: string; qty: number; direct: boolean };
const DIRECT_SHARE = 0.2;  // 작업 5개 중 1개꼴로 규칙을 모르는 경로가 실행한다(실험 가정)
const OPS_PER_ORDER = 6;
function makeOps(next: () => number): Op[] {
  const isbns = [...catalog.keys()];
  return Array.from({ length: OPS_PER_ORDER }, () => {
    const r = next();
    const kind = r < 0.55 ? "add" : r < 0.85 ? "changeQty" : "confirm";
    // 수량은 -1~11. 일부러 규칙을 어기는 요청을 섞는다
    return { kind, isbn: isbns[Math.floor(next() * isbns.length)], qty: Math.floor(next() * 13) - 1, direct: next() < DIRECT_SHARE };
  });
}

function main() {
  const orders = Number(process.argv[2] ?? 1000);

  console.log("1) 같은 책, 컨텍스트마다 다른 모델");
  const book = catalog.get("isbn-1")!;
  console.log(`  카탈로그: ${JSON.stringify(book)}`);
  console.log(`  주문:     ${JSON.stringify(translate.toProduct(book))}`);
  console.log(`  배송:     ${JSON.stringify(shippingItems.get("isbn-1"))}`);
  const shared = { lines: [{ book, qty: 2 }] };  // 카탈로그 객체를 그대로 들고 있는 주문
  const order = new Order("demo");
  order.add(translate.toProduct(book), 2);      // 번역층으로 주문 시점 가격을 옮겨 둔 주문
  const before = [shared.lines[0].book.price * 2, order.total];
  book.price = 42000;                            // 주문한 뒤 카탈로그가 가격을 올린다
  const after = [shared.lines[0].book.price * 2, order.total];
  console.log(`  카탈로그 가격 38000 -> 42000 뒤 총액: 공유 모델 ${before[0]} -> ${after[0]}, 번역층 ${before[1]} -> ${after[1]}`);
  book.price = 38000;

  console.log(`\n2) 같은 무작위 작업 ${OPS_PER_ORDER}개씩, 주문 ${orders}건 (규칙을 모르는 경로 ${DIRECT_SHARE * 100}%), 작업마다 규칙 검사`);
  const next = rng(42);
  const zero = (): Record<Rule, number> => ({ qty: 0, frozen: 0, empty: 0 });
  const openBroken = zero(), rootBroken = zero(), rejected = zero();
  let openOrders = 0, rootOrders = 0, openRejected = 0, directOps = 0;
  const events: OrderConfirmed[] = [];
  for (let i = 0; i < orders; i++) {
    const open: OpenOrder = { id: `o${i}`, status: "draft", lines: [] };
    const root = new Order(`o${i}`);
    const openSeen = new Set<Rule>(), rootSeen = new Set<Rule>();
    for (const op of makeOps(next)) {
      const p = translate.toProduct(catalog.get(op.isbn)!);
      if (op.direct) directOps++;
      const path = op.direct ? directEdit : orderService;
      const openBefore = copy(open);
      try {
        if (op.kind === "add") path.add(open, p, op.qty);
        else if (op.kind === "changeQty") path.changeQty(open, op.isbn, op.qty);
        else path.confirm(open);
      } catch { openRejected++; }
      for (const r of broken(openBefore, open)) openSeen.add(r);

      const rootBefore = root.state();
      try {  // 애그리거트에는 필드를 직접 고칠 방법이 없으므로, 어느 경로든 메서드를 부른다
        if (op.kind === "add") root.add(p, op.qty);
        else if (op.kind === "changeQty") root.changeQty(op.isbn, op.qty);
        else events.push(root.confirm());
      } catch (e) { rejected[(e as RuleError).rule]++; }
      for (const r of broken(rootBefore, root.state())) rootSeen.add(r);
    }
    if (openSeen.size) openOrders++;
    if (rootSeen.size) rootOrders++;
    for (const r of openSeen) openBroken[r]++;
    for (const r of rootSeen) rootBroken[r]++;
  }
  const rules = Object.keys(RULES) as Rule[];
  const byRule = (c: Record<Rule, number>) => rules.map((r) => `${RULES[r]} ${c[r]}`).join(", ");
  const pct = (n: number) => `${((n / orders) * 100).toFixed(1)}%`;
  console.log(`  규칙을 모르는 경로가 실행한 작업 ${directOps}건 / 전체 ${orders * OPS_PER_ORDER}건`);
  console.log(`  열린 주문: 한 번이라도 규칙을 어긴 주문 ${openOrders}건(${pct(openOrders)}), 서비스 함수가 거부한 작업 ${openRejected}건`);
  console.log(`    규칙별 주문 수: ${byRule(openBroken)}`);
  console.log(`  애그리거트: 한 번이라도 규칙을 어긴 주문 ${rootOrders}건(${pct(rootOrders)}), 거부한 작업 ${Object.values(rejected).reduce((a, b) => a + b, 0)}건`);
  console.log(`    거부 사유별 작업 수: ${byRule(rejected)}`);

  console.log(`\n3) 주문 확정 이벤트 ${events.length}건을 배송 컨텍스트가 나중에 처리(흉내)`);
  console.log(`  확정 직후 배송 준비 ${shipments.size}건`);
  for (const e of events) shipments.set(e.orderId, translate.toShipment(e));  // 실제 큐, 저장, 재시도 없이 루프가 끝난 뒤 한 번에 처리한다
  const weights = [...shipments.values()].map((s) => s.totalWeightGrams);
  console.log(`  처리 후 배송 준비 ${shipments.size}건, 평균 무게 ${Math.round(weights.reduce((a, b) => a + b, 0) / weights.length)}g`);
}

main();
