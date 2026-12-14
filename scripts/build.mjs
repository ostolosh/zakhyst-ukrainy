// Збирає індекси, які читає сайт:
//   data/topics/*.json    → data/topics.json    (усі теми, у порядку класу, модуля і номера)
//   data/materials/*.json → data/materials.json (усі матеріали: закріплені, потім новіші)
// Теми й матеріали редагуються в адмін-панелі (/admin/) — по файлу на запис.
// Запускається автоматично (GitHub Actions, .github/workflows/build.yml) після кожного збереження.
// Вручну: node scripts/build.mjs   (потрібен лише Node.js, без залежностей)

import { readFile, writeFile, readdir } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const p = (...a) => path.join(root, ...a);
const str = (x) => String(x ?? "").trim();
const warn = [];

async function readDir(dir) {
  const out = [];
  for (const f of (await readdir(p(dir)).catch(() => [])).sort()) {
    if (!f.endsWith(".json")) continue;
    try { out.push({ file: f, id: f.slice(0, -5), data: JSON.parse(await readFile(p(dir, f), "utf8")) }); }
    catch (e) { warn.push(`${dir}/${f}: не вдалося прочитати (${e.message}) — пропускаю`); }
  }
  return out;
}

async function save(file, obj) {
  const text = JSON.stringify(obj) + "\n";
  const old = await readFile(p(file), "utf8").catch(() => null);
  if (old !== text) { await writeFile(p(file), text); console.log("Оновлено", file); }
  else console.log("Без змін", file);
}

const program = JSON.parse(await readFile(p("data/program.json"), "utf8"));
const modules = new Map();
for (const g of program.grades || []) for (const m of g.modules || []) modules.set(m.id, { ...m, grade: g.grade });

// ---------- теми ----------
const topics = [];
for (const { file, id, data: t } of await readDir("data/topics")) {
  const tid = str(t.id) || id;
  if (!/^\d+-\d+-\d+$/.test(tid)) { warn.push(`${file}: ідентифікатор «${tid}» не у форматі клас-модуль-номер`); continue; }
  const [g, m, n] = tid.split("-").map(Number);
  const mod = str(t.module) || `${g}-${m}`;
  if (!modules.has(mod)) warn.push(`${file}: модуля ${mod} немає в програмі`);
  const quiz = (Array.isArray(t.quiz) ? t.quiz : []).map((q) => ({
    q: str(q.q), a: (Array.isArray(q.a) ? q.a : []).map(str).filter(Boolean), ok: Number(q.ok) || 0, why: str(q.why),
  })).filter((q) => {
    const good = q.q && q.a.length >= 2 && q.ok >= 1 && q.ok <= q.a.length;
    if (!good && q.q) warn.push(`${file}: питання «${q.q.slice(0, 40)}…» без правильної відповіді — пропускаю`);
    return good;
  });
  const pr = t.practice || {};
  topics.push({
    id: tid, grade: Number(t.grade) || g, module: mod, order: Number(t.order) || n,
    title: str(t.title) || tid, hours: Number(t.hours) || 0, zone: str(t.zone), lead: str(t.lead),
    skills: (t.skills || []).map(str).filter(Boolean), theory: str(t.theory),
    practice: { goal: str(pr.goal), equipment: (pr.equipment || []).map(str).filter(Boolean), steps: str(pr.steps), safety: str(pr.safety), check: str(pr.check) },
    terms: (t.terms || []).map((x) => ({ t: str(x.t), d: str(x.d) })).filter((x) => x.t),
    quiz, hide: !!t.hide,
  });
}
topics.sort((a, b) => a.grade - b.grade || Number(a.module.split("-")[1]) - Number(b.module.split("-")[1]) || a.order - b.order || a.id.localeCompare(b.id));

// ---------- матеріали ----------
const topicById = new Map(topics.map((t) => [t.id, t]));
const materials = [];
for (const { file, id, data: m } of await readDir("data/materials")) {
  if (!str(m.title)) { warn.push(`${file}: без назви — пропускаю`); continue; }
  let topic = str(m.topic), module = str(m.module), grade = str(m.grade);
  if (topic && !topicById.has(topic)) { warn.push(`${file}: теми ${topic} немає`); topic = ""; }
  if (topic) { const t = topicById.get(topic); module = t.module; grade = String(t.grade); }
  if (module && !modules.has(module)) { warn.push(`${file}: модуля ${module} немає`); module = ""; }
  if (module && !grade) grade = String(modules.get(module).grade);
  const url = str(m.url), fileUrl = str(m.file);
  if (!url && !fileUrl) warn.push(`${file}: немає ні файлу, ні посилання`);
  materials.push({
    id, title: str(m.title), type: str(m.type) || "Інше", grade, module, topic,
    file: fileUrl.replace(/^\/+/, ""), url, about: str(m.about), source: str(m.source),
    date: str(m.date), pinned: !!m.pinned, hide: !!m.hide,
  });
}
materials.sort((a, b) => (b.pinned - a.pinned) || b.date.localeCompare(a.date) || a.title.localeCompare(b.title, "uk"));

await save("data/topics.json", { items: topics });
await save("data/materials.json", { items: materials });
console.log(`Тем: ${topics.length}, матеріалів: ${materials.length}`);
for (const w of warn) console.log("Увага:", w);
