import { MODELS_SMART } from "./config.js";
import { addDaysISO, todayISO } from "./dates.js";
import { getCourse } from "./course.js";
import { gemini } from "./gemini.js";

// ---------- Canvas (online school) → the AP Physics 1A plan ----------
// Every 30 minutes Haneul reads Alex's Canvas course with his personal access token (secret CANVAS_TOKEN):
// - module progress: a plan task is ticked off once every Canvas item in it that has a requirement
//   (view / submit / min score) is completed, so he never has to mark lessons by hand;
// - every module item (status + link) and every score, shown in the app's AP Physics tab;
// - lab drafts: for the next labs he hasn't done, a write-up SCAFFOLD from the lab's own page (5 sections,
//   empty data table, what to graph). Never invented data or results: he runs the lab and fills it in.
// - the token lasts 30 days: she warns him 3 days before it runs out.
// Read-only: nothing is ever submitted to Canvas.
// KV "canvas": { synced, matched, scores, items, tokenFp, tokenSince, warnedFp, expired? } · KV "lab_drafts": { [itemId]: draft }

const BASE = "https://your-school.instructure.com/api/v1";
const COURSE = 12345; // your course's id, from its Canvas URL
const TOKEN_DAYS = 30; // shortcut: assumes every token is made with a 30-day expiry; read it from Canvas if he ever makes a different one
const LAB = /lab activity|experimental design/i;

const norm = (s) => String(s).toLowerCase().replace(/[–—]/g, "-").replace(/\s+/g, " ").trim();
const text = (html) => String(html || "").replace(/<(script|style)[\s\S]*?<\/\1>/gi, "").replace(/<br\s*\/?>|<\/(p|li|h\d|tr|div)>/gi, "\n").replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();

async function canvasGet(env, url) {
  const r = await fetch(url.startsWith("http") ? url : `${BASE}${url}`, { headers: { Authorization: `Bearer ${env.CANVAS_TOKEN}`, Accept: "application/json", "User-Agent": "Haneul/1.0 (personal Canvas sync)" } }); // the firewall in front of Canvas rejects requests with no User-Agent
  if (r.status === 401) throw Object.assign(new Error("Canvas token rejected"), { signedOut: true });
  if (!r.ok) throw new Error(`Canvas ${r.status} on ${url.split("?")[0]}: ${(await r.text()).slice(0, 200)}`);
  return r;
}
async function canvasAll(env, path) {
  const out = [];
  let url = `${path}${path.includes("?") ? "&" : "?"}per_page=100`;
  while (url) {
    const r = await canvasGet(env, url);
    out.push(...(await r.json()));
    url = /<([^>]+)>;\s*rel="next"/.exec(r.headers.get("link") || "")?.[1] || null;
  }
  return out;
}

// Pure: which not-done tasks are fully completed on Canvas. items: [{ title, completion_requirement }]
export function canvasDone(tasks, items) {
  const byTitle = new Map();
  for (const it of items) if (it.completion_requirement) {
    const k = norm(it.title);
    byTitle.set(k, [...(byTitle.get(k) || []), !!it.completion_requirement.completed]);
  }
  let matched = 0;
  const ids = [];
  for (const t of tasks) {
    const states = t.items.flatMap((x) => byTitle.get(norm(x)) || []);
    if (!states.length) continue; // nothing trackable on Canvas: stays manual
    matched++;
    if (!t.done && states.every(Boolean)) ids.push(t.id);
  }
  return { ids, matched };
}

// Pure: days until the token runs out (it's dated from the first sync that saw it).
export function tokenDaysLeft(since, today = todayISO()) {
  return Math.round((Date.parse(`${addDaysISO(since, TOKEN_DAYS)}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86400000);
}

async function fingerprint(token) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(h)].slice(0, 6).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function canvasSync(env, haneulSays) {
  if (!env.CANVAS_TOKEN) return { skipped: "no token" };
  const c = await getCourse(env);
  if (!c) return { skipped: "no course" };
  const st = (await env.DB.get("canvas", "json")) || {};
  const today = todayISO();
  const fp = await fingerprint(env.CANVAS_TOKEN);
  if (st.tokenFp !== fp) Object.assign(st, { tokenFp: fp, tokenSince: today, expired: null }); // a new token

  let modules, assignments;
  try {
    modules = await canvasAll(env, `/courses/${COURSE}/modules?include[]=items`);
    for (const m of modules) if (!m.items) m.items = await canvasAll(env, `/courses/${COURSE}/modules/${m.id}/items`); // big modules come without items
    assignments = await canvasAll(env, `/courses/${COURSE}/assignments?include[]=submission`);
  } catch (err) {
    if (!err.signedOut) { // Canvas refused or is down: keep it for the app's tab, no Telegram error every 30 min
      await env.DB.put("canvas", JSON.stringify({ ...st, error: { at: new Date().toISOString(), why: err.message } }));
      console.error("canvas:", err.message);
      return { skipped: err.message };
    }
    if (!st.expired) {
      await env.DB.put("canvas", JSON.stringify({ ...st, expired: new Date().toISOString() }));
      await haneulSays(env, "Alex's Canvas access token stopped working (expired or deleted), so she can't see his AP Physics progress. Ask him in one short text to make a new one in Canvas (Account → Settings → New Access Token, 30 days) and run `npx wrangler secret put CANVAS_TOKEN` again.");
    }
    return { skipped: "signed out" };
  }
  const items = modules.flatMap((m) => m.items.map((it) => ({ ...it, module: m.name })));

  const { ids, matched } = canvasDone(c.tasks, items);
  let newly = [];
  if (ids.length) { // fresh copy: a task he ticked while Canvas was loading must not be undone
    const fresh = await getCourse(env);
    newly = fresh.tasks.filter((t) => ids.includes(t.id) && !t.done);
    for (const t of newly) { t.done = true; t.doneOn = today; }
    if (newly.length) await env.DB.put("course", JSON.stringify(fresh));
  }

  const scores = assignments
    .filter((a) => a.submission?.score != null && a.points_possible)
    .map((a) => ({ name: a.name, score: a.submission.score, possible: a.points_possible, at: a.submission.graded_at || a.submission.submitted_at }))
    .sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const before = new Set((st.scores || []).map((s) => `${s.name}|${s.score}`));
  const newScores = st.synced ? scores.filter((s) => !before.has(`${s.name}|${s.score}`)) : [];

  // everything in the course, for the AP Physics tab (subheaders are the module's lesson titles)
  const slim = items.map((it) => ({ id: it.id, module: it.module, title: it.title, type: it.type, url: it.html_url || null,
    req: it.completion_requirement?.type || null, done: !!it.completion_requirement?.completed, lab: it.type !== "SubHeader" && LAB.test(it.title) }));
  const left = tokenDaysLeft(st.tokenSince, today);
  const warn = left <= 3 && st.warnedFp !== fp;
  await env.DB.put("canvas", JSON.stringify({ ...st, error: null, synced: new Date().toISOString(), matched, scores, items: slim, warnedFp: warn ? fp : st.warnedFp }));

  if (newly.length || newScores.length) {
    await haneulSays(env, `Canvas update on Alex's AP Physics 1A course (she checks it herself now, he doesn't have to tell her):
${newly.length ? `Finished on Canvas: ${newly.length > 4 ? `${newly.length} tasks (catching up from before)` : newly.map((t) => `"${t.title}"`).join(", ")}.` : ""}
${newScores.map((s) => `New score: "${s.name}" ${s.score}/${s.possible}.`).join("\n")}
In 1-2 short texts: celebrate real progress; if a score is under 70%, say which lesson to redo before moving on. No lists.`);
  }
  if (warn) {
    await haneulSays(env, `Alex's Canvas access token runs out in ${Math.max(0, left)} day(s) (around ${addDaysISO(st.tokenSince, TOKEN_DAYS)}). After that she can't see his AP Physics progress. In one short text: ask him to make a new one now (Canvas → Account → Settings → New Access Token) and run \`npx wrangler secret put CANVAS_TOKEN\` in the worker folder.`);
  }

  const drafted = await draftNextLab(env, items).catch((err) => (console.error("lab draft:", err.message), null));
  return { matched, newlyDone: newly.length, scores: scores.length, newScores: newScores.length, tokenDaysLeft: left, drafted };
}

// The lab's own instructions, from its Canvas page or assignment.
async function labHandout(env, it) {
  if (it.type === "Page") return text((await (await canvasGet(env, `/courses/${COURSE}/pages/${it.page_url}`)).json()).body);
  if (it.type === "Assignment" || it.type === "Quiz") {
    const path = it.type === "Quiz" ? `/courses/${COURSE}/quizzes/${it.content_id}` : `/courses/${COURSE}/assignments/${it.content_id}`;
    return text((await (await canvasGet(env, path)).json()).description);
  }
  return "";
}

// One draft per sync, for the next two labs he hasn't completed (in course order). force: redo this item.
export async function draftNextLab(env, items, forceId = null) {
  const drafts = (await env.DB.get("lab_drafts", "json")) || {};
  const labs = items.filter((it) => it.type !== "SubHeader" && LAB.test(it.title));
  const todo = forceId ? labs.filter((it) => String(it.id) === String(forceId)) : labs.filter((it) => !it.completion_requirement?.completed).slice(0, 2).filter((it) => !drafts[it.id]);
  const it = todo[0];
  if (!it) return null;
  const handout = (await labHandout(env, it)).slice(0, 12000);
  if (!handout) { // instructions only in a file: remember that, so the next lab still gets its draft
    drafts[it.id] = { title: it.title, url: it.html_url || null, draft: "", empty: true, at: new Date().toISOString() };
    await env.DB.put("lab_drafts", JSON.stringify(drafts));
    return null;
  }
  const draft = await gemini(env, [{ role: "user", parts: [{ text: `Alex (11th grade, AP Physics 1A online course at online school) has this lab next: "${it.title}".
Here is the lab's own page from his course:
"""
${handout}
"""
Write a lab write-up DRAFT he will finish himself after doing the lab. Use exactly these sections:
## Introduction (purpose in one sentence, the physics behind it with the key equation(s), a testable hypothesis with a reason)
## Procedure (numbered steps from the handout, plus what to keep constant and how to reduce error)
## Data (an EMPTY markdown table with the right columns and units, enough rows for the trials the handout asks for; mark cells as ___)
## Analysis (what to calculate and graph: which variables on which axis, what the slope/intercept should mean, how to get percent error)
## Conclusion (fill-in prompts only: "My data [supported/did not support]…", sources of error to discuss)
Rules: NEVER invent measurements, results, numbers from the experiment, or a finished conclusion. This is his work to do and his
school has a scholastic honesty policy, so it's a scaffold, not an answer. If the handout lists specific questions, list them under
Analysis as questions for him to answer. Plain-text math (v = d/t, x^2). Markdown, max 450 words.` }] }], { models: MODELS_SMART });
  drafts[it.id] = { title: it.title, url: it.html_url || null, draft: String(draft).trim(), at: new Date().toISOString() };
  await env.DB.put("lab_drafts", JSON.stringify(drafts));
  return it.title;
}

// Redo one lab's draft (from the app): needs the item list from Canvas again.
export async function redraftLab(env, id) {
  const modules = await canvasAll(env, `/courses/${COURSE}/modules?include[]=items`);
  for (const m of modules) if (!m.items) m.items = await canvasAll(env, `/courses/${COURSE}/modules/${m.id}/items`);
  return draftNextLab(env, modules.flatMap((m) => m.items), id);
}

// For the app's AP Physics tab.
export async function canvasView(env) {
  const st = (await env.DB.get("canvas", "json")) || {};
  const drafts = (await env.DB.get("lab_drafts", "json")) || {};
  return { connected: !!env.CANVAS_TOKEN, synced: st.synced || null, expired: st.expired || null, error: st.error || null,
    tokenDaysLeft: st.tokenSince ? tokenDaysLeft(st.tokenSince) : null, scores: st.scores || [], items: st.items || [], drafts };
}

// For her prompt: recent scores (weak ones flagged), the next Canvas items, lab drafts ready.
export async function canvasContext(env) {
  const st = await env.DB.get("canvas", "json");
  if (!st?.synced) return "";
  const pct = (s) => Math.round((s.score / s.possible) * 100);
  const weak = (st.scores || []).filter((s) => pct(s) < 70).map((s) => `${s.name} (${pct(s)}%)`);
  const next = (st.items || []).filter((i) => i.req && !i.done).slice(0, 5).map((i) => i.title);
  const drafts = Object.values((await env.DB.get("lab_drafts", "json")) || {}).filter((d) => !d.empty).map((d) => d.title);
  return `CANVAS (she reads his course herself, synced ${st.synced.slice(0, 16)}):
${st.scores?.length ? `Scores, newest first: ${st.scores.slice(0, 8).map((s) => `${s.name} ${s.score}/${s.possible}`).join("; ")}.` : "No scores yet."}${weak.length ? ` WEAK (under 70%, worth redoing before exams): ${weak.join("; ")}.` : ""}
Next unfinished Canvas items: ${next.join("; ") || "none"}.${drafts.length ? `\nLab write-up drafts ready in the app's AP Physics tab: ${drafts.join("; ")} (scaffolds: he still runs the lab and fills in data and conclusion).` : ""}`;
}
