// 주문과 재고가 데이터를 나눠 가진 뒤, 동기 호출과 비동기 메시지(트랜잭셔널 아웃박스)가 장애와 중복을 어떻게 다루는지 보는 실험.
// 외부 라이브러리 없음. 저장소는 Node.js 내장 node:sqlite(실험 기능이라 실행하면 ExperimentalWarning이 한 줄 나온다).
// 실행: node dataOwnership.ts [주문 수]   (Node 23.6 이상: 타입 표기만 지우고 실행한다. node:sqlite가 필요해 22.13 이상)
//   0) 한 DB 파일을 같이 쓰면 재고 쪽의 긴 쓰기 트랜잭션이 주문 쪽 쓰기를 막는지, 파일을 나누면 어떤지 본다.
//   1) 가용성 99%인 서비스를 동기로 이어 부르면 전체 가용성이 어떻게 되는지 계산과 시뮬레이션으로 본다.
//   2) 같은 주문 흐름(주문 1건 = 1틱, 시드 고정)을 네 방식으로 돌린다. 재고 서비스는 [300, 450) 틱 동안 응답하지 않는다.
//      A 동기 호출 / B 아웃박스 + 멱등 소비자 / C 아웃박스 + 멱등 처리 없음 / D 아웃박스 없이 주문만 커밋하고 메시지는 메모리 큐에 넣어 차례로 보냄
//      B, C, D는 400틱에 주문 서비스가 한 번 재시작한다(메모리는 사라지고 DB 파일은 남는다).
//      재고가 처리한 뒤 응답만 사라지는 경우를 전달 시도마다 5% 확률로 넣는다(B, C, D 공통).
// 네트워크는 흉내다. 서비스 호출은 같은 프로세스의 함수 호출이고, '응답 없음'은 예외로, '응답 유실'은 결과를 버리는 것으로 표현한다.
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ORDERS = Number(process.argv[2] ?? 1000);
const OUTAGE_FROM = 300; // 재고 서비스가 응답하지 않는 구간 [OUTAGE_FROM, OUTAGE_TO)
const OUTAGE_TO = 450;
const RESTART_AT = 400; // 주문 서비스가 재시작하는 틱
const BATCH = 5; // 전달자가 한 틱에 보내는 최대 메시지 수
const ACK_LOSS = 0.05; // 재고가 처리했는데 응답이 사라질 확률(전달 시도마다)
const SKUS = ["book-1", "book-2", "book-3"];
const INITIAL_STOCK = 600; // 책마다 처음 재고

function mulberry32(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// 응답 유실 여부는 (메시지, 시도 횟수)로만 정해, 방식이 달라도 같은 전달 시도는 같은 결과를 받는다
const ackLost = (msgId: number, attempt: number) => mulberry32(msgId * 1000 + attempt)() < ACK_LOSS;

type OrderReq = { id: number; sku: string; qty: number };
function makeOrders(n: number): OrderReq[] {
  const random = mulberry32(42);
  return Array.from({ length: n }, (_, i) => ({ id: i + 1, sku: SKUS[Math.floor(random() * SKUS.length)], qty: 1 + Math.floor(random() * 3) }));
}

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), "data-ownership-"));
}
function tx<T>(db: DatabaseSync, fn: () => T): T {
  db.exec("BEGIN");
  try {
    const r = fn();
    db.exec("COMMIT");
    return r;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

// ---- 재고 서비스: stock.db를 혼자 갖는다. 다른 서비스는 reserve()로만 재고를 바꾼다
type Reply = "reserved" | "insufficient";
class StockService {
  readonly db: DatabaseSync;
  down = false;
  received = new Set<number>(); // 측정용: 이미 받은 메시지 번호
  duplicates = 0; // 측정용: 같은 메시지를 다시 받은 횟수
  readonly idempotent: boolean;
  constructor(dir: string, idempotent: boolean) {
    this.idempotent = idempotent;
    this.db = new DatabaseSync(join(dir, "stock.db"));
    this.db.exec("CREATE TABLE stock (sku TEXT PRIMARY KEY, qty INTEGER NOT NULL)");
    this.db.exec("CREATE TABLE processed_messages (msg_id INTEGER PRIMARY KEY, reply TEXT NOT NULL)");
    const ins = this.db.prepare("INSERT INTO stock VALUES (?, ?)");
    for (const sku of SKUS) ins.run(sku, INITIAL_STOCK);
  }
  reserve(msgId: number, sku: string, qty: number): Reply {
    if (this.down) throw new Error("stock-unavailable");
    if (this.received.has(msgId)) this.duplicates++;
    this.received.add(msgId);
    return tx(this.db, () => {
      if (this.idempotent) {
        // 처리한 메시지면 재고를 건드리지 않고 그때의 결과를 다시 돌려준다
        const prev = this.db.prepare("SELECT reply FROM processed_messages WHERE msg_id = ?").get(msgId) as { reply: Reply } | undefined;
        if (prev) return prev.reply;
      }
      const { qty: left } = this.db.prepare("SELECT qty FROM stock WHERE sku = ?").get(sku) as { qty: number };
      const reply: Reply = left >= qty ? "reserved" : "insufficient";
      if (reply === "reserved") this.db.prepare("UPDATE stock SET qty = qty - ? WHERE sku = ?").run(qty, sku);
      // 재고 변경과 처리 기록을 같은 트랜잭션에 넣는다
      if (this.idempotent) this.db.prepare("INSERT INTO processed_messages VALUES (?, ?)").run(msgId, reply);
      return reply;
    });
  }
  used(): number {
    const { left } = this.db.prepare("SELECT SUM(qty) AS left FROM stock").get() as { left: number };
    return INITIAL_STOCK * SKUS.length - left;
  }
}

// ---- 주문 서비스: orders.db를 혼자 갖는다. 아웃박스 테이블도 같은 DB에 있다
type Status = "PENDING" | "CONFIRMED" | "CANCELLED" | "REJECTED";
class OrderService {
  readonly db: DatabaseSync;
  constructor(dir: string, create: boolean) {
    this.db = new DatabaseSync(join(dir, "orders.db"));
    if (!create) return; // 재시작: 같은 파일을 다시 연다
    this.db.exec("CREATE TABLE orders (id INTEGER PRIMARY KEY, sku TEXT, qty INTEGER, status TEXT, created INTEGER, settled INTEGER)");
    this.db.exec("CREATE TABLE outbox (msg_id INTEGER PRIMARY KEY, order_id INTEGER, sku TEXT, qty INTEGER, sent INTEGER DEFAULT 0)");
  }
  insert(o: OrderReq, status: Status, tick: number, outbox: boolean): void {
    tx(this.db, () => {
      this.db.prepare("INSERT INTO orders VALUES (?, ?, ?, ?, ?, ?)").run(o.id, o.sku, o.qty, status, tick, status === "PENDING" ? null : tick);
      // 아웃박스: 주문과 보낼 메시지를 한 트랜잭션으로 저장한다. 메시지 번호는 주문 번호와 같게 둔다
      if (outbox) this.db.prepare("INSERT INTO outbox (msg_id, order_id, sku, qty) VALUES (?, ?, ?, ?)").run(o.id, o.id, o.sku, o.qty);
    });
  }
  // 재고의 응답으로 주문을 확정하거나, 재고가 없으면 주문을 취소한다(보상). 아웃박스 메시지도 같은 트랜잭션에서 보냄 처리한다
  settle(orderId: number, reply: Reply, tick: number, outbox: boolean): void {
    tx(this.db, () => {
      const status: Status = reply === "reserved" ? "CONFIRMED" : "CANCELLED";
      this.db.prepare("UPDATE orders SET status = ?, settled = ? WHERE id = ? AND status = 'PENDING'").run(status, tick, orderId);
      if (outbox) this.db.prepare("UPDATE outbox SET sent = 1 WHERE msg_id = ?").run(orderId);
    });
  }
  pendingOutbox(limit: number): OrderReq[] {
    return (this.db.prepare("SELECT order_id AS id, sku, qty FROM outbox WHERE sent = 0 ORDER BY msg_id LIMIT ?").all(limit) as OrderReq[]);
  }
  count(status: Status): number {
    return (this.db.prepare("SELECT COUNT(*) AS n FROM orders WHERE status = ?").get(status) as { n: number }).n;
  }
  confirmedQty(): number {
    return (this.db.prepare("SELECT COALESCE(SUM(qty), 0) AS q FROM orders WHERE status = 'CONFIRMED'").get() as { q: number }).q;
  }
  lags(): number[] {
    return (this.db.prepare("SELECT settled - created AS lag FROM orders WHERE settled IS NOT NULL").all() as { lag: number }[]).map((r) => r.lag);
  }
}

const inOutage = (t: number) => t >= OUTAGE_FROM && t < OUTAGE_TO;

// ---- A: 동기 호출. 주문을 받을 때 재고를 바로 부르고, 재고가 응답하지 않으면 주문을 받지 못한다
function runSync(orders: OrderReq[]) {
  const dir = tempDir();
  const stock = new StockService(dir, true);
  const svc = new OrderService(dir, true);
  let failed = 0;
  for (const [t, o] of orders.entries()) {
    stock.down = inOutage(t);
    try {
      const reply = stock.reserve(o.id, o.sku, o.qty);
      svc.insert(o, reply === "reserved" ? "CONFIRMED" : "REJECTED", t, false);
    } catch {
      failed++; // 사용자는 오류를 받고, 주문은 저장되지 않는다
    }
  }
  const r = { failed, confirmed: svc.count("CONFIRMED"), rejected: svc.count("REJECTED"), used: stock.used(), confirmedQty: svc.confirmedQty() };
  rmSync(dir, { recursive: true, force: true });
  return r;
}

// ---- B, C: 아웃박스. 주문은 늘 받고(PENDING), 전달자가 아웃박스의 메시지를 재고로 보낸다
// ---- D: 아웃박스 없음. 메시지를 메모리 큐에 넣어 차례로 보내고, 실패하면 큐에 남겨 다음 틱에 다시 보낸다
type AsyncMode = "outbox" | "memory";
function runAsync(orders: OrderReq[], mode: AsyncMode, idempotent: boolean) {
  const dir = tempDir();
  const stock = new StockService(dir, idempotent);
  let svc = new OrderService(dir, true);
  let memoryQueue: OrderReq[] = [];
  const attempts = new Map<number, number>();
  let lostAcks = 0;
  let lostInRestart = 0;
  let maxBacklog = 0;
  let clearedAfterOutage = -1; // 중단이 끝난 뒤 처음으로 쌓인 메시지가 0건이 된 틱

  // 보낼 메시지를 순서대로 보내다가, 재고가 응답하지 않거나 응답이 사라지면 이번 틱은 멈춘다(다음 틱에 같은 메시지부터)
  const deliver = (t: number) => {
    const batch = mode === "outbox" ? svc.pendingOutbox(BATCH) : memoryQueue.slice(0, BATCH);
    for (const m of batch) {
      const attempt = (attempts.get(m.id) ?? 0) + 1;
      attempts.set(m.id, attempt);
      let reply: Reply;
      try {
        reply = stock.reserve(m.id, m.sku, m.qty);
      } catch {
        return;
      }
      if (ackLost(m.id, attempt)) {
        lostAcks++;
        return;
      }
      svc.settle(m.id, reply, t, mode === "outbox");
      if (mode === "memory") memoryQueue.shift();
    }
  };
  const backlog = () => (mode === "outbox" ? svc.pendingOutbox(1e9).length : memoryQueue.length);

  for (let t = 0; t < orders.length || backlog() > 0; t++) {
    stock.down = inOutage(t);
    if (t === RESTART_AT) {
      // 재시작: 메모리 큐는 사라지고, orders.db(아웃박스 포함)는 그대로 남는다
      lostInRestart = memoryQueue.length;
      memoryQueue = [];
      svc.db.close();
      svc = new OrderService(dir, false);
    }
    const o = orders[t];
    if (o) {
      svc.insert(o, "PENDING", t, mode === "outbox");
      if (mode === "memory") memoryQueue.push(o);
    }
    deliver(t);
    maxBacklog = Math.max(maxBacklog, backlog());
    if (t >= OUTAGE_TO && clearedAfterOutage < 0 && backlog() === 0) clearedAfterOutage = t;
    if (t > orders.length * 10) break; // 안전장치
  }
  const lags = svc.lags().sort((a, b) => a - b);
  const r = {
    confirmed: svc.count("CONFIRMED"),
    cancelled: svc.count("CANCELLED"),
    pending: svc.count("PENDING"),
    used: stock.used(),
    confirmedQty: svc.confirmedQty(),
    duplicates: stock.duplicates,
    lostAcks,
    lostInRestart,
    maxBacklog,
    clearedAfterOutage,
    delayed: lags.filter((l) => l > 0).length,
    maxLag: lags.at(-1) ?? 0,
  };
  svc.db.close();
  rmSync(dir, { recursive: true, force: true });
  return r;
}

// ---- 0) 공유 DB와 잠금
function lockDemo() {
  const dir = tempDir();
  const tryOrderInsert = (file: string) => {
    const stockConn = new DatabaseSync(join(dir, file));
    const orderConn = new DatabaseSync(join(dir, file === "shared.db" ? "shared.db" : "orders.db"), { timeout: 0 });
    stockConn.exec("CREATE TABLE IF NOT EXISTS stock (sku TEXT PRIMARY KEY, qty INTEGER)");
    orderConn.exec("CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY, sku TEXT, qty INTEGER)");
    stockConn.exec("BEGIN IMMEDIATE"); // 재고 쪽 일괄 보정 작업이 쓰기 트랜잭션을 연 채로 길게 돈다
    stockConn.exec("INSERT OR REPLACE INTO stock VALUES ('book-1', 600)");
    let result: string;
    try {
      orderConn.exec("INSERT INTO orders (sku, qty) VALUES ('book-1', 1)");
      result = "주문 저장 성공";
    } catch (e) {
      result = `주문 저장 실패 (${(e as Error).message})`;
    }
    stockConn.exec("COMMIT");
    stockConn.close();
    orderConn.close();
    return result;
  };
  console.log("0) 재고 쪽이 쓰기 트랜잭션을 연 동안 주문 쪽이 주문 1건을 저장한다 (잠금 대기 0ms)");
  console.log(`  한 DB 파일(shared.db)을 같이 쓸 때: ${tryOrderInsert("shared.db")}`);
  console.log(`  stock.db와 orders.db로 나눴을 때: ${tryOrderInsert("stock.db")}`);
  rmSync(dir, { recursive: true, force: true });
}

// ---- 1) 동기 호출 사슬의 가용성
function availabilityDemo() {
  const random = mulberry32(7);
  const TRIALS = 1_000_000;
  console.log(`\n1) 가용성 99%인 서비스를 동기로 이어 부를 때, 요청 ${TRIALS.toLocaleString("en-US")}건 중 끝까지 성공한 비율`);
  for (const n of [1, 3, 5, 10]) {
    let ok = 0;
    for (let i = 0; i < TRIALS; i++) {
      let all = true;
      for (let k = 0; k < n; k++) if (random() >= 0.99) all = false;
      if (all) ok++;
    }
    console.log(`  서비스 ${String(n).padStart(2)}개: 시뮬레이션 ${((ok / TRIALS) * 100).toFixed(2)}%, 이론값 0.99^${n} = ${(0.99 ** n * 100).toFixed(2)}%`);
  }
}

// ---- 2) 같은 주문 흐름을 네 방식으로
function flowDemo() {
  const orders = makeOrders(ORDERS);
  const demand = orders.reduce((s, o) => s + o.qty, 0);
  console.log(`\n2) 주문 ${orders.length}건(권수 합 ${demand}, 처음 재고 ${INITIAL_STOCK * SKUS.length}), 재고 서비스 중단 ${OUTAGE_FROM}~${OUTAGE_TO - 1}틱, 주문 서비스 재시작 ${RESTART_AT}틱(B~D), 응답 유실 ${ACK_LOSS * 100}%(B~D)`);
  const a = runSync(orders);
  console.log("  A 동기 호출");
  console.log(`    주문 실패(재고 응답 없음) ${a.failed}건, 확정 ${a.confirmed}건, 재고 부족 거절 ${a.rejected}건`);
  console.log(`    재고 차감 ${a.used}권 = 확정 주문 권수 ${a.confirmedQty}권: ${a.used === a.confirmedQty}`);
  const rows: [string, AsyncMode, boolean][] = [
    ["B 아웃박스 + 멱등 소비자", "outbox", true],
    ["C 아웃박스, 멱등 처리 없음", "outbox", false],
    ["D 아웃박스 없음(메모리 큐)", "memory", true],
  ];
  for (const [name, mode, idem] of rows) {
    const r = runAsync(orders, mode, idem);
    console.log(`  ${name}`);
    console.log(`    주문 접수 ${orders.length}건 -> 확정 ${r.confirmed}건, 취소(보상) ${r.cancelled}건, 끝까지 PENDING ${r.pending}건`);
    console.log(`    재시작 때 사라진 메시지 ${r.lostInRestart}건, 응답 유실 ${r.lostAcks}회, 재고가 같은 메시지를 다시 받은 횟수 ${r.duplicates}회`);
    console.log(`    재고 차감 ${r.used}권 = 확정 주문 권수 ${r.confirmedQty}권: ${r.used === r.confirmedQty}${r.used !== r.confirmedQty ? ` (차이 ${r.used - r.confirmedQty}권)` : ""}`);
    console.log(`    처리가 늦어진 주문 ${r.delayed}건, 가장 늦은 주문 ${r.maxLag}틱, 쌓인 메시지 최대 ${r.maxBacklog}건, 중단 뒤 처음 0건이 된 틱 ${r.clearedAfterOutage}`);
  }
}

lockDemo();
availabilityDemo();
flowDemo();
