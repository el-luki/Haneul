import { todayISO } from "./dates.js";
import { getSat, gradeSat } from "./daily.js";
import { flipHabit, getHabits, habitDue, habitStreak } from "./habits.js";
import { getWorkout, KIND_TEXT, logWorkout, workoutStreak } from "./workout.js";

// ---------- The app's Daily tab ----------
// Today's SAT question, space-tech read, workout and habits in one place (instead of the chat).
// The scheduled jobs store their content (sat.current, space_today, workout.plan.routine); this only reads it.

export async function dailyState(env) {
  const today = todayISO();
  const [s, article, w, h] = await Promise.all([getSat(env), env.DB.get("space_today", "json"), getWorkout(env), getHabits(env)]);
  const c = s.current?.date === today ? s.current : null;
  const last10 = s.recent.slice(-10);
  const sat = c && {
    n: c.n, math: c.math, skill: c.skill, difficulty: c.difficulty, passage: c.passage || "", question: c.question, options: c.options,
    answered: !!c.answered,
    // the answer stays on the server until he picks one
    ...(c.answered ? { answer: c.answer, picked: c.picked ?? null, explanation: c.explanation } : {}),
    score: { last: last10.filter(Boolean).length, of: last10.length, correct: s.correct, total: s.total },
  };
  const p = w.plan?.date === today ? w.plan : null;
  const workout = {
    on: w.on !== false,
    rest: !!p?.rest,
    planned: !!p && !p.rest,
    ...(p && !p.rest ? { start: p.start, minutes: p.minutes, kind: p.kind, label: KIND_TEXT[p.kind] || p.kind, routine: p.routine || [] } : {}),
    status: w.log[today]?.status || null,
    streak: workoutStreak(w.log),
  };
  const done = h.log[today] || [];
  const habits = h.list.filter((x) => habitDue(x, today)).map((x) => ({ id: x.id, name: x.name, done: done.includes(x.id), streak: habitStreak(x, h.log) }));
  return { date: today, sat, article: article?.date === today ? article : null, workout, habits };
}

// POST daily/sat {n, i}, daily/habit {id}, daily/workout {status: "done" | "skip"}: all return the new state.
export async function dailyAction(env, route, body) {
  if (route === "daily/sat") {
    const g = await gradeSat(env, Number(body.n), Number(body.i));
    return { ...(await dailyState(env)), ...(g.error ? { error: g.error } : { right: g.right, streak: g.streak }) };
  }
  if (route === "daily/habit") {
    const id = Number(body.id);
    if (!(await getHabits(env)).list.some((x) => x.id === id)) return { error: "no such habit" };
    await flipHabit(env, todayISO(), id);
    return dailyState(env);
  }
  if (route === "daily/workout") {
    if (body.status !== "done" && body.status !== "skip") return { error: "status must be done or skip" };
    await logWorkout(env, body.status);
    return dailyState(env);
  }
  if (route === "daily/space") {
    const { runSpaceArticle } = await import("./space.js");
    const err = await runSpaceArticle(env, { quiet: true }).then(() => null, (e) => e.message);
    return { ...(await dailyState(env)), ...(err ? { error: err } : {}) };
  }
  return { error: "unknown daily route" };
}
