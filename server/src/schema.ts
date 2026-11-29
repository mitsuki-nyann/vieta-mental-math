import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const sessions = sqliteTable("sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  level: integer("level").notNull(),
  mode: text("mode").notNull(),
  total: integer("total").notNull(),
  correct: integer("correct").notNull(),
  avgSec: real("avg_sec").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const attempts = sqliteTable("attempts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sessionId: integer("session_id").notNull(),
  level: integer("level").notNull(),
  pattern: text("pattern").notNull(),
  prompt: text("prompt").notNull(),
  alpha: text("alpha").notNull(),
  beta: text("beta").notNull(),
  sumVal: text("sum_val").notNull(),
  prodVal: text("prod_val").notNull(),
  userAnswer: text("user_answer").notNull(),
  correctAnswer: text("correct_answer").notNull(),
  isCorrect: integer("is_correct").notNull(),
  errorTag: text("error_tag"),
  elapsedSec: real("elapsed_sec").notNull(),
  hintUsed: integer("hint_used").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const reviewQueue = sqliteTable("review_queue", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  alpha: text("alpha").notNull(),
  beta: text("beta").notNull(),
  sumVal: text("sum_val").notNull(),
  prodVal: text("prod_val").notNull(),
  level: integer("level").notNull(),
  stage: integer("stage").notNull(),
  dueDate: text("due_date").notNull(),
  lastResult: text("last_result").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const bests = sqliteTable("bests", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  level: integer("level").notNull().unique(),
  bestAccuracy: real("best_accuracy").notNull(),
  bestAvgSec: real("best_avg_sec").notNull(),
  timeAttackBest: integer("time_attack_best").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});
