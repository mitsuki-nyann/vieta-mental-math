import { defineAction, z, type ActionsModule } from "@hatch/space-sdk";
import { asc, desc, eq, lte } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import * as schema from "./schema";

// ---------- fraction helpers (integers only, per design §9.3) ----------
type Frac = { n: number; d: number };
function gcd(a: number, b: number): number {
  a = Math.abs(a); b = Math.abs(b);
  while (b) { const t = a % b; a = b; b = t; }
  return a || 1;
}
function frac(n: number, d = 1): Frac {
  if (d < 0) { n = -n; d = -d; }
  const g = gcd(n, d);
  return { n: n / g, d: d / g };
}
function fAdd(a: Frac, b: Frac): Frac { return frac(a.n * b.d + b.n * a.d, a.d * b.d); }
function fMul(a: Frac, b: Frac): Frac { return frac(a.n * b.n, a.d * b.d); }
function fStr(f: Frac): string { return f.d === 1 ? String(f.n) : `${f.n}/${f.d}`; }
function fSigned(f: Frac): string {
  const s = fStr(f);
  return f.n >= 0 ? `+ ${s}` : `− ${s.slice(1)}`;
}
function lcm(a: number, b: number): number { return (a / gcd(a, b)) * b; }
function randInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}
function pick<T>(arr: readonly T[]): T {
  const v = arr[Math.floor(Math.random() * arr.length)];
  if (v === undefined) throw new Error("pick from empty");
  return v;
}

// equation string for monic / general quadratic from S,P and leading a
function quadEq(a: number, S: Frac, P: Frac): string {
  // a x^2 - aS x + aP = 0 with integer coeffs when a chosen as lcm
  const b = -a * S.n / S.d;
  const c = a * P.n / P.d;
  const bStr = b === 0 ? "" : b > 0 ? ` + ${b}x` : ` − ${-b}x`;
  const cStr = c === 0 ? "" : c > 0 ? ` + ${c}` : ` − ${-c}`;
  const aStr = a === 1 ? "" : String(a);
  return `${aStr}x²${bStr}${cStr} = 0`;
}
function monicEq(S: Frac, P: Frac): string {
  const p = frac(-S.n, S.d);
  const pTerm = p.n === 0 ? "" : ` ${fSigned(p)}x`.replace("+ ", "+ ").replace("− ", "− ");
  const pTxt = p.n === 0 ? "" : (p.n > 0 ? ` + ${fStr(p)}x` : ` − ${fStr(frac(-p.n, p.d))}x`);
  void pTerm;
  const qTxt = P.n === 0 ? "" : (P.n > 0 ? ` + ${fStr(P)}` : ` − ${fStr(frac(-P.n, P.d))}`);
  return `x²${pTxt}${qTxt} = 0`;
}

type QInternal = {
  pattern: string;
  kind: string;
  prompt: string;
  promptSub: string;
  equation: string;
  fields: { key: string; label: string }[];
  correct: Record<string, string>;
  correctDisplay: string;
  explanation: string[];
  alpha: string;
  beta: string;
  sumVal: string;
  prodVal: string;
  timeLimitSec: number;
};

function stepsFor(alpha: Frac, beta: Frac, S: Frac, P: Frac): string[] {
  const signStep = P.n > 0
    ? `積が ${fStr(P)}（正）なので、2つの解は同符号です。和が ${fStr(S)} なので、符号は${S.n >= 0 ? "両方とも正" : "両方とも負"}と分かります。`
    : P.n < 0
      ? `積が ${fStr(P)}（負）なので、2つの解は異符号です。和 ${fStr(S)} の符号が、絶対値の大きい方の解の符号になります。`
      : `積が 0 のケースです。`;
  const candStep = `かけて ${fStr(P)}、足して ${fStr(S)} になるペアを探します → (${fStr(alpha)}, ${fStr(beta)}) が候補です。積の約数ペアを小さい順に試すのがコツです。`;
  const checkStep = `${fStr(alpha)} + ${fStr(beta)} = ${fStr(S)}、${fStr(alpha)} × ${fStr(beta)} = ${fStr(P)}。和と積の両方が合えば確定です。`;
  return [signStep, candStep, checkStep];
}

function buildFromRoots(
  alpha: Frac, beta: Frac, pattern: string, level: number, timeLimitSec: number,
  forceA?: number,
): QInternal {
  const S = fAdd(alpha, beta);
  const P = fMul(alpha, beta);
  const steps = stepsFor(alpha, beta, S, P);
  const base = {
    pattern, explanation: steps,
    alpha: fStr(alpha), beta: fStr(beta), sumVal: fStr(S), prodVal: fStr(P),
    timeLimitSec,
  };
  if (pattern === "A") {
    const a = forceA ?? 1;
    const eq = a === 1 ? monicEq(S, P) : quadEq(a, S, P);
    return {
      ...base, kind: "sumProd", equation: eq,
      prompt: eq, promptSub: "この方程式の2解 α, β について、和 α+β と積 αβ を答えなさい",
      fields: [{ key: "sum", label: "和 α+β" }, { key: "prod", label: "積 αβ" }],
      correct: { sum: fStr(S), prod: fStr(P) },
      correctDisplay: `和 ${fStr(S)}、積 ${fStr(P)}`,
    };
  }
  if (pattern === "B") {
    const eq = monicEq(S, P);
    return {
      ...base, kind: "roots", equation: eq,
      prompt: eq, promptSub: "この方程式の2つの解を答えなさい（順序は問いません）",
      fields: [{ key: "r1", label: "解 1" }, { key: "r2", label: "解 2" }],
      correct: { r1: fStr(alpha), r2: fStr(beta) },
      correctDisplay: `${fStr(alpha)} と ${fStr(beta)}`,
    };
  }
  if (pattern === "C") {
    const pCoeff = frac(-S.n, S.d);
    return {
      ...base, kind: "coeffs", equation: "",
      prompt: `和が ${fStr(S)}、積が ${fStr(P)}`,
      promptSub: "この2数を解とする方程式 x² + px + q = 0 の係数 p, q を答えなさい",
      fields: [{ key: "p", label: "p（x の係数）" }, { key: "q", label: "q（定数項）" }],
      correct: { p: fStr(pCoeff), q: fStr(P) },
      correctDisplay: `p = ${fStr(pCoeff)}、q = ${fStr(P)}（式： ${monicEq(S, P)}）`,
      explanation: [
        `解から式を作るときは x² − (和)x + (積) = 0 が出発点です。和は ${fStr(S)}、積は ${fStr(P)}。`,
        `x の係数は −(和) なので p = ${fStr(pCoeff)}。ここが符号ミスの最頻出ポイントです。`,
        `${monicEq(S, P)} の解の和は ${fStr(S)}、積は ${fStr(P)} で一致します。`,
      ],
    };
  }
  // D: symmetric
  const dtype = pick(["sq", "recip", "diff"] as const);
  if (dtype === "sq") {
    const val = frac(S.n * S.n * P.d * P.d - 2 * P.n * S.d * S.d, S.d * S.d * P.d * P.d);
    const v2 = fAdd(fMul(alpha, alpha), fMul(beta, beta));
    void val;
    return {
      ...base, kind: "single", equation: "",
      prompt: `α + β = ${fStr(S)}、αβ = ${fStr(P)}`,
      promptSub: "α² + β² の値を答えなさい（解そのものを求めずに計算しましょう）",
      fields: [{ key: "v", label: "α² + β²" }],
      correct: { v: fStr(v2) },
      correctDisplay: `${fStr(v2)}`,
      explanation: [
        `対称式は解を出さずに、和と積だけで計算できます。α² + β² = (α+β)² − 2αβ を使います。`,
        `代入すると (${fStr(S)})² − 2×(${fStr(P)}) = ${fStr(frac(S.n * S.n, S.d * S.d))} − ${fStr(frac(2 * P.n, P.d))}。`,
        `よって α² + β² = ${fStr(v2)} です。`,
      ],
    };
  }
  if (dtype === "recip") {
    const v = frac(S.n * P.d, S.d * P.n);
    return {
      ...base, kind: "single", equation: "",
      prompt: `α + β = ${fStr(S)}、αβ = ${fStr(P)}`,
      promptSub: "1/α + 1/β の値を答えなさい（分数は / で入力）",
      fields: [{ key: "v", label: "1/α + 1/β" }],
      correct: { v: fStr(v) },
      correctDisplay: `${fStr(v)}`,
      explanation: [
        `通分すると 1/α + 1/β = (α+β) / αβ になります。`,
        `代入すると (${fStr(S)}) ÷ (${fStr(P)}) = ${fStr(v)}。`,
        `解そのもの（${fStr(alpha)}, ${fStr(beta)}）を求めに行かないのが速さのコツです。`,
      ],
    };
  }
  const diffVal = fAdd(fMul(fAdd(alpha, frac(-beta.n, beta.d)), fAdd(alpha, frac(-beta.n, beta.d))), frac(0));
  const dv = frac((S.n * S.n * P.d - 4 * P.n * S.d * S.d) * 1, S.d * S.d * P.d);
  void diffVal;
  return {
    ...base, kind: "single", equation: "",
    prompt: `α + β = ${fStr(S)}、αβ = ${fStr(P)}`,
    promptSub: "(α − β)² の値を答えなさい",
    fields: [{ key: "v", label: "(α − β)²" }],
    correct: { v: fStr(dv) },
    correctDisplay: `${fStr(dv)}`,
    explanation: [
      `(α−β)² = (α+β)² − 4αβ で、和と積だけから計算できます。`,
      `代入すると (${fStr(S)})² − 4×(${fStr(P)}) = ${fStr(dv)}。`,
      `ちなみに解は ${fStr(alpha)} と ${fStr(beta)} で、差の2乗とも一致します。`,
    ],
  };
}

function drawIntRoots(level: number): [Frac, Frac] {
  if (level === 1) {
    let a = randInt(1, 5); let b = randInt(1, 5);
    while (b === a) b = randInt(1, 5);
    return [frac(a), frac(b)];
  }
  const max = level === 2 ? 5 : 9;
  let a = 0; let b = 0;
  while (a === 0) a = randInt(-max, max);
  while (b === 0) b = randInt(-max, max);
  if (level >= 3) {
    // prefer composite products with several factor pairs (design §5.5)
    for (let i = 0; i < 6; i++) {
      const p = Math.abs(a * b);
      if ([12, 18, 24, 16, 20, 36].includes(p)) break;
      while (b === 0) b = randInt(-max, max);
      while (a === 0) a = randInt(-max, max);
    }
  }
  return [frac(a), frac(b)];
}

function generateOne(level: number, forcedPattern?: string): QInternal {
  if (level === 6 && Math.random() < 0.45) {
    // surd: roots m ± √q
    const m = randInt(-3, 3);
    const q = pick([2, 3, 5, 6, 7, 10]);
    const S = frac(2 * m);
    const P = frac(m * m - q);
    const pattern = forcedPattern ?? pick(["A", "B", "C"] as const);
    const steps = [
      `共役な無理数解 m ± √q では、和は根号が消えて 2m、積は m² − q になります。`,
      `この問題では和 = ${fStr(S)}、積 = ${fStr(P)} です。`,
      `(m+√q)(m−√q) = m² − q = ${fStr(P)}。符号と根号の中身を確かめましょう。`,
    ];
    const base = {
      pattern, explanation: steps, alpha: `${m}+√${q}`, beta: `${m}−√${q}`,
      sumVal: fStr(S), prodVal: fStr(P), timeLimitSec: 40,
    };
    if (pattern === "A") {
      return {
        ...base, kind: "sumProd", equation: monicEq(S, P),
        prompt: monicEq(S, P), promptSub: "この方程式の2解の和と積を答えなさい",
        fields: [{ key: "sum", label: "和 α+β" }, { key: "prod", label: "積 αβ" }],
        correct: { sum: fStr(S), prod: fStr(P) },
        correctDisplay: `和 ${fStr(S)}、積 ${fStr(P)}`,
      };
    }
    if (pattern === "C") {
      return {
        ...base, kind: "coeffs", equation: "",
        prompt: `解が ${m} ± √${q}`,
        promptSub: "この2数を解とする方程式 x² + px + q₀ = 0 の係数 p, q₀ を答えなさい",
        fields: [{ key: "p", label: "p（x の係数）" }, { key: "q", label: "q₀（定数項）" }],
        correct: { p: String(-2 * m), q: fStr(P) },
        correctDisplay: `p = ${-2 * m}、q₀ = ${fStr(P)}（式： ${monicEq(S, P)}）`,
      };
    }
    return {
      ...base, kind: "surdRoots", equation: monicEq(S, P),
      prompt: monicEq(S, P), promptSub: "解は m ± √q の形です。m と q（根号の中身）を答えなさい",
      fields: [{ key: "center", label: "m（中心）" }, { key: "radicand", label: "q（根号の中身）" }],
      correct: { center: String(m), radicand: String(q) },
      correctDisplay: `${m} + √${q} と ${m} − √${q}`,
    };
  }
  if (level === 6 && Math.random() < 0.3) {
    // cubic with 3 integer roots
    const r = [randInt(-4, 4), randInt(-4, 4), randInt(-4, 4)].map((v) => (v === 0 ? 2 : v));
    const [a1 = 1, a2 = 2, a3 = 3] = r;
    const s1 = a1 + a2 + a3;
    const s2 = a1 * a2 + a2 * a3 + a3 * a1;
    const s3 = a1 * a2 * a3;
    // equation: x^3 - s1 x^2 + s2 x - s3 = 0
    const eq = `x³ ${s1 >= 0 ? "−" : "+"} ${Math.abs(s1)}x² ${s2 >= 0 ? "+" : "−"} ${Math.abs(s2)}x ${s3 >= 0 ? "−" : "+"} ${Math.abs(s3)} = 0`;
    return {
      pattern: "A", kind: "cubicSums", equation: eq,
      prompt: eq, promptSub: "3解 α, β, γ について、3つの基本対称式を答えなさい（符号は交互に + − + − です）",
      fields: [
        { key: "s1", label: "α+β+γ" },
        { key: "s2", label: "αβ+βγ+γα" },
        { key: "s3", label: "αβγ" },
      ],
      correct: { s1: String(s1), s2: String(s2), s3: String(s3) },
      correctDisplay: `和 ${s1}、ペア積の和 ${s2}、積 ${s3}`,
      explanation: [
        `3次では α+β+γ = −(x²の係数)、αβ+βγ+γα = +(xの係数)、αβγ = −(定数項) と符号が交互になります。`,
        `式から読み取ると 和 = ${s1}、ペア積の和 = ${s2}、積 = ${s3}。`,
        `解は ${a1}, ${a2}, ${a3} で、実際に足し合わせても一致します。`,
      ],
      alpha: String(a1), beta: String(a2), sumVal: String(s1), prodVal: String(s3),
      timeLimitSec: 40,
    };
  }
  if (level === 4) {
    const d1 = pick([2, 3, 4, 5]);
    const d2 = pick([2, 3, 4, 5]);
    let n1 = 0; let n2 = 0;
    while (n1 === 0) n1 = randInt(-8, 8);
    while (n2 === 0) n2 = randInt(-8, 8);
    const alpha = frac(n1, d1);
    const beta = frac(n2, d2);
    const S = fAdd(alpha, beta);
    const P = fMul(alpha, beta);
    const a = lcm(S.d, P.d);
    const pattern = forcedPattern ?? pick(["A", "B", "C"] as const);
    if (pattern === "B") {
      // present general form so roots are fractions
      const q = buildFromRoots(alpha, beta, "B", level, 25);
      return { ...q, prompt: quadEq(a, S, P), equation: quadEq(a, S, P), promptSub: "この方程式の2つの解を答えなさい（分数は / で入力、順序は問いません）" };
    }
    return buildFromRoots(alpha, beta, pattern, level, 25, pattern === "A" ? a : undefined);
  }
  const patterns: Record<number, string[]> = {
    1: ["A"],
    2: ["A", "B"],
    3: ["A", "B", "C"],
    5: ["D", "D", "A", "B"],
    6: ["A", "B", "C", "D"],
  };
  const timeLimits: Record<number, number> = { 1: 0, 2: 0, 3: 20, 5: 30, 6: 40 };
  const pattern = forcedPattern ?? pick(patterns[level] ?? ["A", "B"]);
  const [alpha, beta] = drawIntRoots(level);
  return buildFromRoots(alpha, beta, pattern, level, timeLimits[level] ?? 0);
}

function jstToday(offsetDays = 0): string {
  const now = new Date(Date.now() + 9 * 3600 * 1000 + offsetDays * 86400 * 1000);
  return now.toISOString().slice(0, 10);
}

const questionSchema = z.object({
  id: z.string(),
  pattern: z.string(),
  kind: z.string(),
  prompt: z.string(),
  promptSub: z.string(),
  equation: z.string(),
  fields: z.array(z.object({ key: z.string(), label: z.string() })),
  correct: z.record(z.string(), z.string()),
  correctDisplay: z.string(),
  explanation: z.array(z.string()),
  alpha: z.string(),
  beta: z.string(),
  sumVal: z.string(),
  prodVal: z.string(),
  timeLimitSec: z.number(),
});

export const Actions = {
  generateSet: defineAction({
    description: "Generates a set of Vieta mental-math questions by reverse generation for a level and mode.",
    request: z.object({
      level: z.number().int().min(1).max(6),
      mode: z.enum(["learn", "timeattack", "review"]),
      count: z.number().int().min(1).max(20).default(10),
    }),
    response: z.object({ questions: z.array(questionSchema) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const questions: z.infer<typeof questionSchema>[] = [];
      if (args.mode === "review") {
        const due = await db.select().from(schema.reviewQueue)
          .where(lte(schema.reviewQueue.dueDate, jstToday()))
          .orderBy(asc(schema.reviewQueue.dueDate)).limit(10);
        const seen = new Set<string>();
        for (const item of due) {
          const key = `${item.sumVal}|${item.prodVal}`;
          if (seen.has(key)) continue;
          seen.add(key);
          // rebuild a question from the stored pair with a (possibly) different pattern
          const aParts = item.alpha.split("/").map(Number);
          const bParts = item.beta.split("/").map(Number);
          const alpha = frac(aParts[0] ?? 0, aParts[1] ?? 1);
          const beta = frac(bParts[0] ?? 0, bParts[1] ?? 1);
          const pat = pick(["A", "B", "C"] as const);
          const q = buildFromRoots(alpha, beta, pat, item.level, item.level >= 3 ? 20 : 0);
          questions.push({ id: `q${questions.length}`, ...q });
        }
        // fill the rest with fresh questions at the chosen level
        while (questions.length < args.count) {
          const q = generateOne(args.level);
          const key = `${q.sumVal}|${q.prodVal}`;
          if (questions.some((x) => `${x.sumVal}|${x.prodVal}` === key)) continue;
          questions.push({ id: `q${questions.length}`, ...q });
        }
        return { questions: questions.slice(0, args.count) };
      }
      const seen = new Set<string>();
      let guard = 0;
      while (questions.length < args.count && guard < 300) {
        guard++;
        const q = generateOne(args.level);
        const key = `${q.sumVal}|${q.prodVal}|${q.pattern}`;
        if (seen.has(key)) continue;
        seen.add(key);
        questions.push({ id: `q${questions.length}`, ...q });
      }
      return { questions };
    },
  }),

  getDashboard: defineAction({
    description: "Returns home data: due review count, streak, last session, bests, and recent sessions.",
    request: z.object({}),
    response: z.object({
      dueReviewCount: z.number(),
      totalSessions: z.number(),
      totalAttempts: z.number(),
      streak: z.number(),
      lastLevel: z.number().nullable(),
      bests: z.array(z.object({ level: z.number(), bestAccuracy: z.number(), bestAvgSec: z.number(), timeAttackBest: z.number() })),
      recentSessions: z.array(z.object({ id: z.number(), level: z.number(), mode: z.string(), total: z.number(), correct: z.number(), avgSec: z.number(), createdAt: z.string() })),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const due = await db.select().from(schema.reviewQueue).where(lte(schema.reviewQueue.dueDate, jstToday()));
      const allSessions = await db.select().from(schema.sessions).orderBy(desc(schema.sessions.id));
      const allAttempts = await db.select().from(schema.attempts);
      const bestRows = await db.select().from(schema.bests);
      // streak: consecutive JST days with a session, ending today or yesterday
      const days = new Set(allSessions.map((s) => {
        const d = new Date(s.createdAt.getTime() + 9 * 3600 * 1000);
        return d.toISOString().slice(0, 10);
      }));
      let streak = 0;
      for (let i = 0; i < 365; i++) {
        const day = jstToday(-i);
        if (days.has(day)) streak++;
        else if (i === 0) continue;
        else break;
      }
      const last = allSessions[0];
      return {
        dueReviewCount: due.length,
        totalSessions: allSessions.length,
        totalAttempts: allAttempts.length,
        streak,
        lastLevel: last ? last.level : null,
        bests: bestRows.map((b) => ({ level: b.level, bestAccuracy: b.bestAccuracy, bestAvgSec: b.bestAvgSec, timeAttackBest: b.timeAttackBest })),
        recentSessions: allSessions.slice(0, 5).map((s) => ({
          id: s.id, level: s.level, mode: s.mode, total: s.total, correct: s.correct,
          avgSec: s.avgSec, createdAt: s.createdAt.toISOString(),
        })),
      };
    },
  }),

  saveSession: defineAction({
    description: "Saves a finished set: session row, per-question attempts, review-queue updates, and bests.",
    request: z.object({
      level: z.number().int().min(1).max(6),
      mode: z.enum(["learn", "timeattack", "review"]),
      timeAttackCorrect: z.number().int().min(0).optional(),
      attempts: z.array(z.object({
        pattern: z.string().max(4),
        prompt: z.string().max(300),
        alpha: z.string().max(40),
        beta: z.string().max(40),
        sumVal: z.string().max(40),
        prodVal: z.string().max(40),
        userAnswer: z.string().max(200),
        correctAnswer: z.string().max(200),
        isCorrect: z.boolean(),
        errorTag: z.string().max(40).nullable(),
        elapsedSec: z.number().min(0).max(3600),
        hintUsed: z.boolean(),
        queueAlpha: z.string().max(40).optional(),
        queueBeta: z.string().max(40).optional(),
      })).min(1).max(100),
    }),
    response: z.object({ sessionId: z.number(), correct: z.number(), total: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const total = args.attempts.length;
      const correct = args.attempts.filter((a) => a.isCorrect).length;
      const avgSec = total ? args.attempts.reduce((s, a) => s + a.elapsedSec, 0) / total : 0;
      const inserted = await db.insert(schema.sessions).values({
        level: args.level, mode: args.mode, total, correct, avgSec,
      }).returning({ id: schema.sessions.id });
      const sessionId = inserted[0]?.id;
      if (sessionId === undefined) throw new Error("saveSession: no session id");
      const stmts: BatchItem<"sqlite">[] = [];
      for (const a of args.attempts) {
        stmts.push(db.insert(schema.attempts).values({
          sessionId, level: args.level, pattern: a.pattern, prompt: a.prompt,
          alpha: a.alpha, beta: a.beta, sumVal: a.sumVal, prodVal: a.prodVal,
          userAnswer: a.userAnswer, correctAnswer: a.correctAnswer,
          isCorrect: a.isCorrect ? 1 : 0, errorTag: a.errorTag,
          elapsedSec: a.elapsedSec, hintUsed: a.hintUsed ? 1 : 0,
        }));
      }
      // review queue maintenance (integer/fraction pairs only; skip surd text pairs)
      const queueRows = await db.select().from(schema.reviewQueue);
      for (const a of args.attempts) {
        const qa = a.queueAlpha ?? a.alpha;
        const qb = a.queueBeta ?? a.beta;
        if (qa.includes("√") || qb.includes("√")) continue;
        const existing = queueRows.find((r) => r.alpha === qa && r.beta === qb)
          ?? queueRows.find((r) => r.alpha === qb && r.beta === qa);
        if (!a.isCorrect) {
          if (existing) {
            stmts.push(db.update(schema.reviewQueue).set({
              stage: 1, dueDate: jstToday(1), lastResult: "wrong", updatedAt: new Date(),
            }).where(eq(schema.reviewQueue.id, existing.id)));
          } else {
            stmts.push(db.insert(schema.reviewQueue).values({
              alpha: qa, beta: qb, sumVal: a.sumVal, prodVal: a.prodVal,
              level: args.level, stage: 1, dueDate: jstToday(1), lastResult: "wrong",
            }));
          }
        } else if (args.mode === "review" && existing) {
          if (existing.stage >= 3) {
            stmts.push(db.delete(schema.reviewQueue).where(eq(schema.reviewQueue.id, existing.id)));
          } else {
            const nextStage = existing.stage + 1;
            const offset = nextStage === 2 ? 3 : 7;
            stmts.push(db.update(schema.reviewQueue).set({
              stage: nextStage, dueDate: jstToday(offset), lastResult: "correct", updatedAt: new Date(),
            }).where(eq(schema.reviewQueue.id, existing.id)));
          }
        }
      }
      // bests
      const accuracy = total ? (correct / total) * 100 : 0;
      const existingBest = await db.select().from(schema.bests).where(eq(schema.bests.level, args.level));
      const eb = existingBest[0];
      const taBest = args.mode === "timeattack" ? Math.max(eb?.timeAttackBest ?? 0, args.timeAttackCorrect ?? correct) : (eb?.timeAttackBest ?? 0);
      if (eb) {
        const better = accuracy > eb.bestAccuracy || (accuracy === eb.bestAccuracy && avgSec < eb.bestAvgSec);
        stmts.push(db.update(schema.bests).set({
          bestAccuracy: better ? accuracy : eb.bestAccuracy,
          bestAvgSec: better ? avgSec : eb.bestAvgSec,
          timeAttackBest: taBest, updatedAt: new Date(),
        }).where(eq(schema.bests.id, eb.id)));
      } else {
        stmts.push(db.insert(schema.bests).values({
          level: args.level, bestAccuracy: accuracy, bestAvgSec: avgSec, timeAttackBest: taBest,
        }));
      }
      const [first, ...rest] = stmts;
      if (first) await db.batch([first, ...rest]);
      ctx.invalidateQueries();
      return { sessionId, correct, total };
    },
  }),

  getStats: defineAction({
    description: "Returns learning records: per-level accuracy, error-tag counts, and recent session history.",
    request: z.object({}),
    response: z.object({
      byLevel: z.array(z.object({ level: z.number(), total: z.number(), correct: z.number(), accuracy: z.number(), avgSec: z.number() })),
      byTag: z.array(z.object({ tag: z.string(), count: z.number() })),
      sessions: z.array(z.object({ id: z.number(), level: z.number(), mode: z.string(), total: z.number(), correct: z.number(), avgSec: z.number(), createdAt: z.string() })),
      reviewStages: z.array(z.object({ stage: z.number(), count: z.number(), due: z.number() })),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const allAttempts = await db.select().from(schema.attempts);
      const allSessions = await db.select().from(schema.sessions).orderBy(desc(schema.sessions.id)).limit(30);
      const queue = await db.select().from(schema.reviewQueue);
      const byLevelMap = new Map<number, { total: number; correct: number; sec: number }>();
      const tagMap = new Map<string, number>();
      for (const a of allAttempts) {
        const cur = byLevelMap.get(a.level) ?? { total: 0, correct: 0, sec: 0 };
        cur.total++; cur.sec += a.elapsedSec;
        if (a.isCorrect) cur.correct++;
        byLevelMap.set(a.level, cur);
        if (!a.isCorrect && a.errorTag) tagMap.set(a.errorTag, (tagMap.get(a.errorTag) ?? 0) + 1);
      }
      const today = jstToday();
      return {
        byLevel: [...byLevelMap.entries()].sort((x, y) => x[0] - y[0]).map(([level, v]) => ({
          level, total: v.total, correct: v.correct,
          accuracy: v.total ? Math.round((v.correct / v.total) * 100) : 0,
          avgSec: v.total ? Math.round((v.sec / v.total) * 10) / 10 : 0,
        })),
        byTag: [...tagMap.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count),
        sessions: allSessions.map((s) => ({
          id: s.id, level: s.level, mode: s.mode, total: s.total, correct: s.correct,
          avgSec: Math.round(s.avgSec * 10) / 10, createdAt: s.createdAt.toISOString(),
        })),
        reviewStages: [1, 2, 3].map((stage) => ({
          stage,
          count: queue.filter((q) => q.stage === stage).length,
          due: queue.filter((q) => q.stage === stage && q.dueDate <= today).length,
        })),
      };
    },
  }),

  clearAllData: defineAction({
    description: "Deletes all learning records (sessions, attempts, review queue, bests).",
    request: z.object({}),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await db.batch([
        db.delete(schema.attempts),
        db.delete(schema.sessions),
        db.delete(schema.reviewQueue),
        db.delete(schema.bests),
      ]);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
