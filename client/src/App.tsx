import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { api, type ApiResponse } from "./api";

type Question = ApiResponse<typeof api, "generateSet">["questions"][number];
type Mode = "learn" | "timeattack" | "review";
type View = "home" | "setup" | "quiz" | "result" | "records" | "reference";

const LEVELS = [
  { lv: 1, name: "入門", desc: "1〜5の正の整数・和と積のみ", time: "制限なし" },
  { lv: 2, name: "基礎", desc: "−5〜5・異符号と重解・解も答える", time: "制限なし" },
  { lv: 3, name: "標準", desc: "−9〜9・紛らわしいペア・式作り", time: "20秒／問" },
  { lv: 4, name: "一般形", desc: "分数解（分母2〜5）・a≠1 の式", time: "25秒／問" },
  { lv: 5, name: "対称式", desc: "α²+β²・1/α+1/β・(α−β)²", time: "30秒／問" },
  { lv: 6, name: "発展", desc: "無理数解 1±√3 型・3次方程式", time: "40秒／問" },
] as const;

const PATTERN_LABEL: Record<string, string> = {
  A: "係数 → 和・積",
  B: "式 → 解",
  C: "解 → 式",
  D: "対称式",
};

// ---------- fraction parsing / judging (client mirror of server rules) ----------
type Frac = { n: number; d: number };
function gcd(a: number, b: number): number {
  a = Math.abs(a); b = Math.abs(b);
  while (b) { const t = a % b; a = b; b = t; }
  return a || 1;
}
function reduce(n: number, d: number): Frac {
  if (d < 0) { n = -n; d = -d; }
  const g = gcd(n, d);
  return { n: n / g, d: d / g };
}
function parseFrac(s: string): Frac | null {
  const t = s.trim();
  if (!t || t === "-" || t === "/") return null;
  const parts = t.split("/");
  if (parts.length === 1) {
    const v = Number(parts[0]);
    return Number.isInteger(v) ? { n: v, d: 1 } : null;
  }
  if (parts.length === 2) {
    const n = Number(parts[0]); const d = Number(parts[1]);
    if (!Number.isInteger(n) || !Number.isInteger(d) || d === 0) return null;
    return reduce(n, d);
  }
  return null;
}
function fracEq(a: Frac | null, b: Frac | null): boolean {
  return !!a && !!b && a.n === b.n && a.d === b.d;
}
function fmtVal(s: string): string {
  return s.replace(/-/g, "−");
}

type Judgement = { isCorrect: boolean; errorTag: string | null; userDisplay: string };

function judge(q: Question, answers: Record<string, string>): Judgement {
  const userDisplay = q.fields.map((f) => `${f.label}: ${answers[f.key]?.trim() ? fmtVal(answers[f.key] ?? "") : "（未入力）"}`).join("、");
  const get = (k: string) => parseFrac(answers[k] ?? "");
  const cor = (k: string) => parseFrac(q.correct[k] ?? "");
  const signOnly = (u: Frac | null, c: Frac | null) =>
    !!u && !!c && Math.abs(u.n) === Math.abs(c.n) && u.d === c.d && u.n !== c.n;

  if (q.kind === "sumProd") {
    const us = get("sum"); const up = get("prod");
    const cs = cor("sum"); const cp = cor("prod");
    const ok = fracEq(us, cs) && fracEq(up, cp);
    if (ok) return { isCorrect: true, errorTag: null, userDisplay };
    if (fracEq(us, cp) && fracEq(up, cs)) return { isCorrect: false, errorTag: "和・積の取り違え", userDisplay };
    if (signOnly(us, cs) || signOnly(up, cp)) return { isCorrect: false, errorTag: "符号ミス", userDisplay };
    if (fracEq(up, cp)) return { isCorrect: false, errorTag: "ペア探しミス", userDisplay };
    return { isCorrect: false, errorTag: "計算ミス", userDisplay };
  }
  if (q.kind === "roots") {
    const u1 = get("r1"); const u2 = get("r2");
    const c1 = cor("r1"); const c2 = cor("r2");
    const ok = (fracEq(u1, c1) && fracEq(u2, c2)) || (fracEq(u1, c2) && fracEq(u2, c1));
    if (ok) return { isCorrect: true, errorTag: null, userDisplay };
    const absOk = (a: Frac | null, b: Frac | null) => !!a && !!b && Math.abs(a.n) === Math.abs(b.n) && a.d === b.d;
    if ((absOk(u1, c1) && absOk(u2, c2)) || (absOk(u1, c2) && absOk(u2, c1))) {
      return { isCorrect: false, errorTag: "符号ミス", userDisplay };
    }
    if (u1 && u2) {
      const prod = reduce(u1.n * u2.n, u1.d * u2.d);
      const cp = parseFrac(q.prodVal);
      if (fracEq(prod, cp)) return { isCorrect: false, errorTag: "ペア探しミス", userDisplay };
    }
    return { isCorrect: false, errorTag: "計算ミス", userDisplay };
  }
  if (q.kind === "coeffs") {
    const up = get("p"); const uq = get("q");
    const cp = cor("p"); const cq = cor("q");
    const ok = fracEq(up, cp) && fracEq(uq, cq);
    if (ok) return { isCorrect: true, errorTag: null, userDisplay };
    if (signOnly(up, cp)) return { isCorrect: false, errorTag: "符号ミス", userDisplay };
    return { isCorrect: false, errorTag: "計算ミス", userDisplay };
  }
  if (q.kind === "cubicSums") {
    const vals = ["s1", "s2", "s3"].map(get);
    const cors = ["s1", "s2", "s3"].map(cor);
    const ok = vals.every((v, i) => fracEq(v, cors[i] ?? null));
    if (ok) return { isCorrect: true, errorTag: null, userDisplay };
    if (vals.some((v, i) => signOnly(v, cors[i] ?? null))) return { isCorrect: false, errorTag: "符号ミス", userDisplay };
    return { isCorrect: false, errorTag: "計算ミス", userDisplay };
  }
  // single / surdRoots
  const keys = q.fields.map((f) => f.key);
  const ok = keys.every((k) => fracEq(get(k), cor(k)));
  if (ok) return { isCorrect: true, errorTag: null, userDisplay };
  if (keys.some((k) => signOnly(get(k), cor(k)))) return { isCorrect: false, errorTag: "符号ミス", userDisplay };
  return { isCorrect: false, errorTag: "計算ミス", userDisplay };
}

type AttemptPayload = {
  pattern: string; prompt: string; alpha: string; beta: string;
  sumVal: string; prodVal: string; userAnswer: string; correctAnswer: string;
  isCorrect: boolean; errorTag: string | null; elapsedSec: number; hintUsed: boolean;
};

function Tenkey({ onKey }: { onKey: (k: string) => void }) {
  // 電卓式レイアウト：上段 7-8-9、右端に操作キー（⌫ / C / ± /）
  const rows: string[][] = [
    ["7", "8", "9", "⌫"],
    ["4", "5", "6", "C"],
    ["1", "2", "3", "±"],
    ["0", "/", "", ""],
  ];
  const label = (k: string) =>
    k === "⌫" ? "1文字消す" : k === "C" ? "入力をクリア" : k === "±" ? "符号を切り替える" : k === "/" ? "分数のスラッシュ" : `数字 ${k}`;
  const isOp = (k: string) => k === "⌫" || k === "C" || k === "±" || k === "/";
  return (
    <div role="group" aria-label="テンキー">
      <div className="grid grid-cols-4 gap-2">
        {rows.flatMap((row, ri) =>
          row.map((k, ci) => {
            if (k === "") return <div key={`${ri}-${ci}`} aria-hidden="true" />;
            return (
              <button
                key={`${ri}-${ci}`}
                type="button"
                aria-label={label(k)}
                onClick={() => onKey(k)}
                className={`h-14 rounded-[var(--radius)] border text-xl font-semibold active:bg-[var(--border)] ${
                  isOp(k)
                    ? "border-[var(--border)] bg-[var(--bg)] text-[var(--accent)]"
                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                }`}
              >
                {k}
              </button>
            );
          }),
        )}
      </div>
      <p className="mt-2 text-center text-xs text-[var(--dim)]">分数は 3/2 の形で入力（例：−5/3 は ± → 5 → / → 3）</p>
    </div>
  );
}

export function App() {
  const queryClient = useQueryClient();
  const [view, setView] = useState<View>("home");
  const [level, setLevel] = useState(1);
  const [mode, setMode] = useState<Mode>("learn");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [idx, setIdx] = useState(0);
  const [phase, setPhase] = useState<"question" | "feedback">("question");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [activeField, setActiveField] = useState(0);
  const [results, setResults] = useState<AttemptPayload[]>([]);
  const [lastJudge, setLastJudge] = useState<Judgement | null>(null);
  const [hintUsed, setHintUsed] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [taLeft, setTaLeft] = useState(60);
  const [taDone, setTaDone] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [startError, setStartError] = useState("");
  const qStartRef = useRef<number>(Date.now());
  const taEndRef = useRef<number>(0);
  const savedRef = useRef(false);

  const dashboard = useQuery({ queryKey: ["dashboard"], queryFn: () => api.getDashboard({}) });
  const stats = useQuery({ queryKey: ["stats"], queryFn: () => api.getStats({}), enabled: view === "records" || view === "setup" });

  const genMutation = useMutation({
    mutationFn: async (args: { level: number; mode: Mode }) =>
      await api.generateSet({ level: args.level, mode: args.mode, count: args.mode === "timeattack" ? 20 : 10 }),
    onError: (e) => setStartError(e instanceof Error ? e.message : "問題の生成に失敗しました"),
  });
  const saveMutation = useMutation({
    mutationFn: async (args: { level: number; mode: Mode; attempts: AttemptPayload[]; timeAttackCorrect?: number }) =>
      await api.saveSession({ level: args.level, mode: args.mode, attempts: args.attempts, timeAttackCorrect: args.timeAttackCorrect }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["stats"] });
    },
  });
  const clearMutation = useMutation({
    mutationFn: async () => await api.clearAllData({}),
    onSuccess: () => {
      setConfirmClear(false);
      void queryClient.invalidateQueries();
    },
  });

  const current = questions[idx];

  // per-question timer
  useEffect(() => {
    if (view !== "quiz" || phase !== "question" || !current) return;
    qStartRef.current = Date.now();
    setElapsed(0);
    const t = setInterval(() => {
      const e = (Date.now() - qStartRef.current) / 1000;
      setElapsed(e);
      if (current.timeLimitSec > 0 && e >= current.timeLimitSec && mode !== "timeattack") {
        submitAnswer(true);
      }
      if (mode === "timeattack") {
        const left = Math.max(0, (taEndRef.current - Date.now()) / 1000);
        setTaLeft(left);
        if (left <= 0) finishTimeAttack();
      }
    }, 200);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, idx, phase, current?.id]);

  const summary = useMemo(() => {
    const total = results.length;
    const correct = results.filter((r) => r.isCorrect).length;
    const avg = total ? results.reduce((s, r) => s + r.elapsedSec, 0) / total : 0;
    const tags = new Map<string, number>();
    for (const r of results) if (!r.isCorrect && r.errorTag) tags.set(r.errorTag, (tags.get(r.errorTag) ?? 0) + 1);
    const topTag = [...tags.entries()].sort((a, b) => b[1] - a[1])[0];
    return { total, correct, avg, topTag };
  }, [results]);

  function startSet(lv: number, md: Mode) {
    setStartError("");
    genMutation.mutate({ level: lv, mode: md }, {
      onSuccess: (data) => {
        if (data.questions.length === 0) { setStartError("出題できる問題がありませんでした"); return; }
        setQuestions(data.questions);
        setLevel(lv); setMode(md);
        setIdx(0); setResults([]); setPhase("question");
        setAnswers({}); setActiveField(0); setHintUsed(false); setShowHint(false);
        setTaDone(false); savedRef.current = false;
        if (md === "timeattack") { taEndRef.current = Date.now() + 60_000; setTaLeft(60); }
        setView("quiz");
      },
    });
  }

  function handleKey(k: string) {
    if (!current) return;
    const field = current.fields[activeField];
    if (!field) return;
    const key = field.key;
    setAnswers((prev) => {
      const cur = prev[key] ?? "";
      let next = cur;
      if (k === "⌫") next = cur.slice(0, -1);
      else if (k === "C") next = "";
      else if (k === "±") next = cur.startsWith("-") ? cur.slice(1) : cur ? `-${cur}` : "-";
      else if (k === "/") { if (!cur.includes("/") && cur !== "" && cur !== "-") next = `${cur}/`; }
      else if (/^[0-9]$/.test(k)) { if (cur.replace("-", "").replace("/", "").length < 7) next = cur + k; }
      return { ...prev, [key]: next };
    });
  }

  function submitAnswer(timeout = false) {
    if (!current || phase !== "question") return;
    const e = Math.round(((Date.now() - qStartRef.current) / 1000) * 10) / 10;
    const j: Judgement = timeout
      ? { isCorrect: false, errorTag: "時間切れ", userDisplay: "（時間切れ）" }
      : judge(current, answers);
    const payload: AttemptPayload = {
      pattern: current.pattern, prompt: current.prompt,
      alpha: current.alpha, beta: current.beta,
      sumVal: current.sumVal, prodVal: current.prodVal,
      userAnswer: j.userDisplay, correctAnswer: current.correctDisplay,
      isCorrect: j.isCorrect, errorTag: j.errorTag,
      elapsedSec: mode === "timeattack" ? Math.min(e, 60) : e, hintUsed,
    };
    setResults((r) => [...r, payload]);
    setLastJudge(j);
    setPhase("feedback");
  }

  function nextQuestion() {
    if (!current) return;
    if (mode === "timeattack") {
      if (taDone) return;
      if (idx + 1 >= questions.length) {
        // fetch another batch and continue
        genMutation.mutate({ level, mode }, {
          onSuccess: (data) => {
            setQuestions((qs) => [...qs, ...data.questions]);
            setIdx(idx + 1);
          },
        });
      } else setIdx(idx + 1);
      setPhase("question"); setAnswers({}); setActiveField(0); setHintUsed(false); setShowHint(false);
      return;
    }
    if (idx + 1 >= questions.length) {
      finishSet([...results]);
      return;
    }
    setIdx(idx + 1);
    setPhase("question"); setAnswers({}); setActiveField(0); setHintUsed(false); setShowHint(false);
  }

  function finishSet(finalResults: AttemptPayload[]) {
    if (!savedRef.current && finalResults.length > 0) {
      savedRef.current = true;
      saveMutation.mutate({ level, mode, attempts: finalResults });
    }
    setView("result");
  }

  function finishTimeAttack() {
    if (taDone) return;
    setTaDone(true);
    setResults((r) => {
      if (!savedRef.current && r.length > 0) {
        savedRef.current = true;
        const corr = r.filter((x) => x.isCorrect).length;
        saveMutation.mutate({ level, mode: "timeattack", attempts: r, timeAttackCorrect: corr });
      }
      return r;
    });
    setView("result");
  }

  const allFilled = current ? current.fields.every((f) => parseFrac(answers[f.key] ?? "") !== null) : false;
  const dueCount = dashboard.data?.dueReviewCount ?? 0;

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="mx-auto w-full max-w-xl px-4 pb-10">
        {view === "home" && (
          <HomeView
            dash={dashboard.data}
            loading={dashboard.isPending}
            onContinue={() => startSet(dashboard.data?.lastLevel ?? 1, "learn")}
            onSetup={() => setView("setup")}
            onReview={() => startSet(level, "review")}
            onRecords={() => setView("records")}
            onReference={() => setView("reference")}
            starting={genMutation.isPending}
          />
        )}

        {view === "setup" && (
          <section className="pt-5">
            <button type="button" onClick={() => setView("home")} className="text-sm text-[var(--dim)]" aria-label="ホームに戻る">← ホーム</button>
            <h2 className="font-mincho mt-3 text-2xl font-bold">レベルを選ぶ</h2>
            <p className="mt-1 text-sm text-[var(--dim)]">1セット10問・約3分。前レベルの正答率80%以上が次への目安です（いつでも自由に選べます）。</p>
            <div className="mt-4 space-y-3">
              {LEVELS.map((L) => {
                const st = stats.data?.byLevel.find((b) => b.level === L.lv);
                const best = dashboard.data?.bests.find((b) => b.level === L.lv);
                return (
                  <div key={L.lv} className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
                    <div className="flex items-baseline justify-between">
                      <p className="font-mincho text-lg font-bold">Lv{L.lv} {L.name}</p>
                      <p className="text-xs text-[var(--dim)]">{L.time}</p>
                    </div>
                    <p className="mt-1 text-sm text-[var(--dim)]">{L.desc}</p>
                    <p className="mt-1 text-xs text-[var(--dim)]">
                      {st ? `自分の正答率 ${st.accuracy}%（${st.total}問）` : "まだ記録なし"}
                      {best && best.timeAttackBest > 0 ? ` ・ タイムアタック自己ベスト ${best.timeAttackBest}問` : ""}
                    </p>
                    <div className="mt-3 flex gap-2">
                      <button type="button" aria-label={`Lv${L.lv}を通常モードで開始`} onClick={() => startSet(L.lv, "learn")} className="flex-1 rounded-[var(--radius)] bg-[var(--accent)] px-3 py-2 text-sm font-bold text-[var(--accent-ink)]">通常で開始</button>
                      <button type="button" aria-label={`Lv${L.lv}をタイムアタックで開始`} onClick={() => startSet(L.lv, "timeattack")} className="flex-1 rounded-[var(--radius)] border border-[var(--accent)] px-3 py-2 text-sm font-bold text-[var(--accent)]">60秒タイムアタック</button>
                    </div>
                  </div>
                );
              })}
            </div>
            {dueCount > 0 && (
              <button type="button" onClick={() => startSet(level, "review")} className="mt-4 w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-left text-sm font-bold">
                まちがい復習（期限が来た問題 {dueCount} 件）→
              </button>
            )}
            {startError && <p className="mt-3 text-sm text-[var(--accent)]">{startError}</p>}
          </section>
        )}

        {view === "quiz" && current && (
          <section className="pt-5">
            <div className="flex items-center justify-between text-sm text-[var(--dim)]">
              <span>Lv{level} ・ {mode === "timeattack" ? "タイムアタック" : mode === "review" ? "まちがい復習" : PATTERN_LABEL[current.pattern] ?? ""}</span>
              <span>{mode === "timeattack" ? `残り ${Math.ceil(taLeft)}秒 ・ 正解 ${results.filter((r) => r.isCorrect).length}` : `${idx + 1} / ${questions.length} 問目`}</span>
            </div>
            {/* timer bar */}
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--border)]" aria-hidden="true">
              <div
                className="h-full rounded-full"
                style={{
                  width: mode === "timeattack"
                    ? `${(taLeft / 60) * 100}%`
                    : current.timeLimitSec > 0
                      ? `${Math.max(0, 100 - (elapsed / current.timeLimitSec) * 100)}%`
                      : `${Math.min(100, (elapsed / 30) * 100)}%`,
                  background: current.timeLimitSec > 0 && mode !== "timeattack" && current.timeLimitSec - elapsed <= 5 ? "var(--accent)" : "var(--good)",
                  transition: "width 0.2s linear",
                }}
              />
            </div>
            <p className="mt-1 text-right text-xs text-[var(--dim)]">
              {mode === "timeattack" ? "" : current.timeLimitSec > 0 ? `残り ${Math.max(0, Math.ceil(current.timeLimitSec - elapsed))}秒` : `経過 ${elapsed.toFixed(0)}秒`}
            </p>

            <div className="mt-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-6 text-center">
              <p className="eq text-3xl font-bold leading-snug sm:text-4xl">{current.prompt}</p>
              <p className="mt-3 text-sm text-[var(--dim)]">{current.promptSub}</p>
            </div>

            {phase === "question" && (
              <>
                <div className="mt-4 flex flex-wrap gap-3">
                  {current.fields.map((f, i) => (
                    <button
                      key={f.key}
                      type="button"
                      aria-label={`${f.label}の入力欄`}
                      onClick={() => setActiveField(i)}
                      className={`min-w-28 flex-1 rounded-[var(--radius)] border-2 px-3 py-2 text-left ${i === activeField ? "border-[var(--accent)] bg-[var(--surface)]" : "border-[var(--border)] bg-[var(--surface)]"}`}
                    >
                      <span className="block text-xs text-[var(--dim)]">{f.label}</span>
                      <span className="eq block min-h-8 text-2xl font-bold">{answers[f.key] ? fmtVal(answers[f.key] ?? "") : ""}</span>
                    </button>
                  ))}
                </div>
                <div className="mt-4">
                  <Tenkey onKey={handleKey} />
                </div>
                <button
                  type="button"
                  aria-label="こたえる"
                  disabled={!allFilled}
                  onClick={() => submitAnswer(false)}
                  className="mt-4 w-full rounded-[var(--radius)] bg-[var(--accent)] px-4 py-3 text-base font-bold text-[var(--accent-ink)] disabled:opacity-40"
                >
                  こたえる
                </button>
                <button
                  type="button"
                  aria-label="公式ヒントを見る"
                  onClick={() => { setShowHint((s) => !s); setHintUsed(true); }}
                  className="mt-2 w-full px-4 py-2 text-sm text-[var(--dim)] underline"
                >
                  公式ヒントを見る（使うと記録に残ります）
                </button>
                {showHint && (
                  <div className="mt-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4 text-sm leading-relaxed">
                    <p className="eq">ax² + bx + c = 0 の2解 α, β について<br />α + β = −b/a、αβ = c/a</p>
                    <p className="mt-2">a = 1 のとき： x² + px + q = 0 ⇒ 和 = −p、積 = q。まず積の符号 → 約数ペア → 和で検算、の順で。</p>
                  </div>
                )}
              </>
            )}

            {phase === "feedback" && lastJudge && (
              <div className={`mt-4 rounded-[var(--radius)] border p-4 ${lastJudge.isCorrect ? "border-[var(--good)]" : "border-[var(--accent)]"}`} style={{ background: lastJudge.isCorrect ? "var(--good-bg)" : "var(--bad-bg)" }}>
                <p className="font-mincho text-2xl font-bold">
                  {lastJudge.isCorrect ? "◯ 正解" : "✕ 不正解"}
                  {!lastJudge.isCorrect && lastJudge.errorTag && <span className="ml-2 align-middle text-sm font-bold text-[var(--accent)]">{lastJudge.errorTag}</span>}
                </p>
                <p className="mt-2 text-sm">あなたの答え： {lastJudge.userDisplay}</p>
                <p className="mt-1 text-sm font-bold">正解： {current.correctDisplay}</p>
                <div className="mt-3 space-y-2 text-sm leading-relaxed">
                  {current.explanation.map((s, i) => (
                    <p key={i}><span className="font-bold">{["① 符号", "② 候補", "③ 検算"][i] ?? `手順${i + 1}`}：</span>{s}</p>
                  ))}
                </div>
                <button type="button" aria-label={idx + 1 >= questions.length && mode !== "timeattack" ? "結果を見る" : "次の問題へ"} onClick={nextQuestion} className="mt-4 w-full rounded-[var(--radius)] bg-[var(--accent)] px-4 py-3 text-base font-bold text-[var(--accent-ink)]">
                  {mode !== "timeattack" && idx + 1 >= questions.length ? "結果を見る" : "つぎへ →"}
                </button>
              </div>
            )}
          </section>
        )}

        {view === "result" && (
          <section className="pt-6">
            <h2 className="font-mincho text-2xl font-bold">{mode === "timeattack" ? "タイムアタック結果" : "セット結果"}</h2>
            <div className="mt-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-5 text-center">
              <p className="eq text-5xl font-bold">{summary.correct}<span className="text-2xl text-[var(--dim)]"> / {summary.total} 問</span></p>
              <p className="mt-2 text-sm text-[var(--dim)]">
                正答率 {summary.total ? Math.round((summary.correct / summary.total) * 100) : 0}% ・ 平均 {summary.avg.toFixed(1)}秒／問
                {saveMutation.isPending ? " ・ 保存中…" : saveMutation.isSuccess ? " ・ 記録しました" : ""}
              </p>
              {summary.topTag && (
                <p className="mt-3 text-sm">今回の弱点は <span className="font-bold text-[var(--accent)]">{summary.topTag[0]}</span>（{summary.topTag[1]}件）。間違えた問題は復習キューに入り、翌日から再出題されます。</p>
              )}
              {!summary.topTag && summary.total > 0 && <p className="mt-3 text-sm">全問正解ペースです。次のレベルに進んでみましょう。</p>}
            </div>
            <div className="mt-4 space-y-2">
              {results.map((r, i) => (
                <div key={i} className="flex items-start gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm">
                  <span className={`font-mincho text-lg font-bold ${r.isCorrect ? "text-[var(--good)]" : "text-[var(--accent)]"}`}>{r.isCorrect ? "◯" : "✕"}</span>
                  <div className="min-w-0">
                    <p className="eq truncate">{r.prompt}</p>
                    <p className="text-xs text-[var(--dim)]">{r.isCorrect ? `正解 ${r.correctAnswer}` : `正解 ${r.correctAnswer} ／ あなた ${r.userAnswer}${r.errorTag ? ` ・ ${r.errorTag}` : ""}`} ・ {r.elapsedSec.toFixed(1)}秒{r.hintUsed ? " ・ ヒント使用" : ""}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-5 flex gap-2">
              <button type="button" onClick={() => startSet(level, mode === "review" ? "learn" : mode)} className="flex-1 rounded-[var(--radius)] bg-[var(--accent)] px-4 py-3 font-bold text-[var(--accent-ink)]">もう1セット</button>
              <button type="button" onClick={() => setView("home")} className="flex-1 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 font-bold">ホームへ</button>
            </div>
          </section>
        )}

        {view === "records" && (
          <RecordsView
            stats={stats.data}
            loading={stats.isPending}
            onBack={() => setView("home")}
            confirmClear={confirmClear}
            setConfirmClear={setConfirmClear}
            onClear={() => clearMutation.mutate()}
            clearing={clearMutation.isPending}
          />
        )}

        {view === "reference" && <ReferenceView onBack={() => setView("home")} />}
      </main>
    </div>
  );
}

function HomeView(props: {
  dash: ApiResponse<typeof api, "getDashboard"> | undefined;
  loading: boolean;
  onContinue: () => void;
  onSetup: () => void;
  onReview: () => void;
  onRecords: () => void;
  onReference: () => void;
  starting: boolean;
}) {
  const d = props.dash;
  return (
    <section className="pt-6">
      <p className="eq text-center text-lg text-[var(--dim)]">x² + px + q = 0 ⇒ α + β = −p,　αβ = q</p>
      <h2 className="font-mincho mt-2 text-center text-3xl font-bold leading-snug">見た瞬間に、<br />和と積から解を言い当てる。</h2>
      <p className="mt-3 text-center text-sm leading-relaxed text-[var(--dim)]">
        解を先に決めて係数を逆算する「逆生成」の問題を、暗算で往復するドリルです。1セット10問・約3分。
      </p>

      <div className="mt-6 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 py-3">
          <p className="font-mincho text-2xl font-bold">{props.loading ? "―" : d?.streak ?? 0}</p>
          <p className="text-xs text-[var(--dim)]">連続学習日数</p>
        </div>
        <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 py-3">
          <p className="font-mincho text-2xl font-bold">{props.loading ? "―" : d?.dueReviewCount ?? 0}</p>
          <p className="text-xs text-[var(--dim)]">今日の復習</p>
        </div>
        <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 py-3">
          <p className="font-mincho text-2xl font-bold">{props.loading ? "―" : d?.totalAttempts ?? 0}</p>
          <p className="text-xs text-[var(--dim)]">解いた問題数</p>
        </div>
      </div>

      <button type="button" onClick={props.onContinue} disabled={props.starting} className="mt-5 w-full rounded-[var(--radius)] bg-[var(--accent)] px-4 py-4 text-lg font-bold text-[var(--accent-ink)] disabled:opacity-50">
        {props.starting ? "問題を生成中…" : d?.lastLevel ? `つづきから（Lv${d.lastLevel}）` : "はじめる（Lv1）"}
      </button>
      {(d?.dueReviewCount ?? 0) > 0 && (
        <button type="button" onClick={props.onReview} className="mt-3 w-full rounded-[var(--radius)] border-2 border-[var(--accent)] bg-[var(--surface)] px-4 py-3 font-bold text-[var(--accent)]">
          まちがい復習（{d?.dueReviewCount}件が期限です）→
        </button>
      )}
      <button type="button" onClick={props.onSetup} className="mt-3 w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 font-bold">
        レベル・モードを選ぶ
      </button>

      {d && d.recentSessions.length > 0 && (
        <div className="mt-6">
          <h3 className="font-mincho text-base font-bold">最近の記録</h3>
          <div className="mt-2 space-y-2">
            {d.recentSessions.map((s) => (
              <div key={s.id} className="flex items-center justify-between rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm">
                <span>Lv{s.level} ・ {s.mode === "timeattack" ? "タイムアタック" : s.mode === "review" ? "復習" : "通常"}</span>
                <span className="text-[var(--dim)]">{s.correct}/{s.total}問 ・ {new Date(s.createdAt).toLocaleDateString("ja-JP", { month: "numeric", day: "numeric" })}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mt-6 grid grid-cols-2 gap-2">
        <button type="button" onClick={props.onRecords} className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 font-bold">学習記録</button>
        <button type="button" onClick={props.onReference} className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 font-bold">公式とコツ</button>
      </div>

      <div className="mt-6 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4 text-sm leading-relaxed">
        <p className="font-mincho font-bold">暗算の3ステップ</p>
        <p className="mt-1 text-[var(--dim)]">① 符号を決める（積の符号で同符号／異符号）→ ② 候補を絞る（積の約数ペアから和が合うもの）→ ③ 検算する（和と積をもう一度）。解説は毎回この順で出ます。</p>
      </div>
    </section>
  );
}

function RecordsView(props: {
  stats: ApiResponse<typeof api, "getStats"> | undefined;
  loading: boolean;
  onBack: () => void;
  confirmClear: boolean;
  setConfirmClear: (v: boolean) => void;
  onClear: () => void;
  clearing: boolean;
}) {
  const s = props.stats;
  return (
    <section className="pt-5">
      <button type="button" onClick={props.onBack} className="text-sm text-[var(--dim)]" aria-label="ホームに戻る">← ホーム</button>
      <h2 className="font-mincho mt-3 text-2xl font-bold">学習記録</h2>
      {props.loading && <p className="mt-4 text-sm text-[var(--dim)]">読み込み中…</p>}
      {s && s.byLevel.length === 0 && (
        <p className="mt-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4 text-sm text-[var(--dim)]">まだ記録がありません。最初の1セットを解くと、ここにレベル別の正答率やミスの傾向が残ります。</p>
      )}
      {s && s.byLevel.length > 0 && (
        <>
          <h3 className="font-mincho mt-5 font-bold">レベル別</h3>
          <div className="mt-2 space-y-2">
            {s.byLevel.map((b) => (
              <div key={b.level} className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-3">
                <div className="flex justify-between text-sm"><span className="font-bold">Lv{b.level}</span><span>正答率 {b.accuracy}% ・ 平均 {b.avgSec}秒（{b.total}問）</span></div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--border)]">
                  <div className="h-full bg-[var(--good)]" style={{ width: `${b.accuracy}%` }} />
                </div>
              </div>
            ))}
          </div>
          <h3 className="font-mincho mt-5 font-bold">ミスの傾向</h3>
          {s.byTag.length === 0
            ? <p className="mt-2 text-sm text-[var(--dim)]">ミスの記録はまだありません。</p>
            : (
              <div className="mt-2 space-y-1">
                {s.byTag.map((t) => (
                  <div key={t.tag} className="flex justify-between rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm"><span>{t.tag}</span><span className="font-bold">{t.count}件</span></div>
                ))}
              </div>
            )}
          <h3 className="font-mincho mt-5 font-bold">復習キュー（間隔反復）</h3>
          <p className="mt-1 text-xs text-[var(--dim)]">Stage1＝翌日、Stage2＝3日後、Stage3＝7日後。正解で次へ進み、Stage3正解で卒業します。</p>
          <div className="mt-2 grid grid-cols-3 gap-2 text-center">
            {s.reviewStages.map((r) => (
              <div key={r.stage} className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2 py-3">
                <p className="font-mincho text-xl font-bold">{r.count}</p>
                <p className="text-xs text-[var(--dim)]">Stage{r.stage}{r.due > 0 ? `（期限 ${r.due}）` : ""}</p>
              </div>
            ))}
          </div>
          <h3 className="font-mincho mt-5 font-bold">履歴</h3>
          <div className="mt-2 space-y-2">
            {s.sessions.map((x) => (
              <div key={x.id} className="flex items-center justify-between rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm">
                <span>Lv{x.level} ・ {x.mode === "timeattack" ? "タイムアタック" : x.mode === "review" ? "復習" : "通常"}</span>
                <span className="text-[var(--dim)]">{x.correct}/{x.total}問 ・ 平均{x.avgSec}秒 ・ {new Date(x.createdAt).toLocaleDateString("ja-JP", { month: "numeric", day: "numeric" })}</span>
              </div>
            ))}
          </div>
        </>
      )}
      <div className="mt-8 border-t border-[var(--border)] pt-4">
        {!props.confirmClear ? (
          <button type="button" onClick={() => props.setConfirmClear(true)} className="text-sm text-[var(--accent)] underline">すべての記録を削除</button>
        ) : (
          <div className="rounded-[var(--radius)] border border-[var(--accent)] bg-[var(--surface)] p-4 text-sm">
            <p>本当にすべての学習記録（セッション・復習キュー・自己ベスト）を削除しますか？取り消せません。</p>
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={props.onClear} disabled={props.clearing} className="flex-1 rounded-[var(--radius)] bg-[var(--accent)] px-3 py-2 font-bold text-[var(--accent-ink)]">削除する</button>
              <button type="button" onClick={() => props.setConfirmClear(false)} className="flex-1 rounded-[var(--radius)] border border-[var(--border)] px-3 py-2 font-bold">やめる</button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function ReferenceView({ onBack }: { onBack: () => void }) {
  return (
    <section className="pt-5">
      <button type="button" onClick={onBack} className="text-sm text-[var(--dim)]" aria-label="ホームに戻る">← ホーム</button>
      <h2 className="font-mincho mt-3 text-2xl font-bold">公式リファレンス</h2>
      <div className="mt-4 space-y-3 text-sm leading-relaxed">
        <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="font-mincho font-bold">2次方程式</p>
          <p className="eq mt-1 text-base">ax² + bx + c = 0 の2解 α, β について<br />α + β = −b/a、　αβ = c/a</p>
          <p className="mt-2 text-[var(--dim)]">成り立つ理由： ax²+bx+c = a(x−α)(x−β) と因数分解でき、右辺を展開して係数を比べると得られます。この「展開して比べる」見方が、解から式を作る逆向きの根拠です。</p>
        </div>
        <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="font-mincho font-bold">解から式を作る・対称式</p>
          <p className="eq mt-1 text-base">和 S・積 P の2数を解とする式： x² − Sx + P = 0<br />α² + β² = (α+β)² − 2αβ<br />1/α + 1/β = (α+β) / αβ<br />(α−β)² = (α+β)² − 4αβ</p>
        </div>
        <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="font-mincho font-bold">3次方程式（発展）</p>
          <p className="eq mt-1 text-base">ax³ + bx² + cx + d = 0 の3解 α, β, γ について<br />α+β+γ = −b/a、　αβ+βγ+γα = c/a、　αβγ = −d/a</p>
          <p className="mt-2 text-[var(--dim)]">符号が + − + − と交互になる点が2次との違いで、最も間違いやすいポイントです。</p>
        </div>
        <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="font-mincho font-bold">暗算のコツ集</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[var(--dim)]">
            <li>積の符号を先に見る：積が負なら解は異符号で、和の符号は絶対値の大きい方の解の符号になる。</li>
            <li>積の約数を小さい順に：積=12 なら (1,12)(2,6)(3,4) と順に和を確かめる。闇雲に探さない。</li>
            <li>和が0のペアに注意：和が0なら解は ±k の形（例： x²−9=0）。見落としやすい。</li>
            <li>係数のマイナスを声に出す：「和は −p」— 式の符号と和の符号は逆になる場面が多く、最大のミス源。</li>
            <li>対称式は解を出さない：α²+β² は和と積だけで計算できる。解そのものを求めに行かない。</li>
          </ul>
        </div>
      </div>
    </section>
  );
}
