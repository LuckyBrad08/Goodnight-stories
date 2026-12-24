/* Goodnight Stories: shows the pages, plays the recorded narrator, and follows the choices. */
(async () => {
const $ = id => document.getElementById(id);
const ico = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  home: ico('<path d="M4 11.500L12 4.500L20 11.500V19.500H4Z"/>'), back: ico('<path d="M15 5L8 12L15 19"/>'), next: ico('<path d="M9 5L16 12L9 19"/>'),
  pause: ico('<path d="M8.500 6V18M15.500 6V18" stroke-width="4"/>'), play: ico('<path d="M8 5.500L18.500 12L8 18.500Z" fill="currentColor"/>'),
  on: ico('<path d="M4 9.500V14.500H8L13 18.500V5.500L8 9.500ZM16.500 9.500Q18.500 12 16.500 14.500M19 7Q22.500 12 19 17"/>'), off: ico('<path d="M4 9.500V14.500H8L13 18.500V5.500L8 9.500ZM17 9.500L22 14.500M22 9.500L17 14.500"/>')
};
const PAGE_REST = 1.6, CHOICE_WAIT = 14, BETWEEN = 8, MOST = 3;   // seconds: quiet after a page; how long a choice waits before the story picks; between two stories. Most stories in a row

const load = f => fetch(f).then(r => { if (!r.ok) throw new Error(f); return r.json(); });
const [book, voice] = await Promise.all([load("stories.json"), load("voice.json")]);

// ---- remembered setting ----
let narrated = true;
try { narrated = localStorage.getItem("goodnight-narrator") !== "off"; } catch (e) {}
function showNarrator() { $("narrator").innerHTML = (narrated ? ICON.on : ICON.off) + (narrated ? "Narrator on" : "You read"); $("narrator").setAttribute("aria-pressed", narrated); }
$("narrator").onclick = () => { narrated = !narrated; try { localStorage.setItem("goodnight-narrator", narrated ? "on" : "off"); } catch (e) {} showNarrator(); };

// ---- the chapter story remembers how far you are, and what was chosen ----
let progress = {};   // { night: { done: 2, picks: { night1: "ab", night2: "ba" } } }
try { progress = JSON.parse(localStorage.getItem("goodnight-chapters")) || {}; } catch (e) {}
const keep = () => { try { localStorage.setItem("goodnight-chapters", JSON.stringify(progress)); } catch (e) {} };
const far = s => progress[s.id] || (progress[s.id] = { done: 0, picks: {} });
let serial = null;   // the chapter story that is open, if any
// the chapter to read next: the first unread one or, once all are read, round again from the first
const upNext = s => { const f = far(s); return f.done < s.chapters.length ? f.done : f.again || 0; };

// ---- a few stories in a row ----
let picking = null;   // the stories tapped so far, while choosing
let row = null;       // { items: [{ s: story or chapter, serial }], at: 0 } while playing them
let nextAt = 0;       // when the next story starts by itself
const more = () => row && row.items[row.at + 1];

// ---- sound ----
let ac = null;
const clips = new Map();
const clipUrl = k => `audio/${k}.mp3?v=${voice[k].h}`;
function wakeSound() { if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === "suspended") ac.resume(); }
function clip(k) {
  if (!clips.has(k)) {
    if (clips.size > 8) clips.delete(clips.keys().next().value);
    const p = fetch(clipUrl(k)).then(r => { if (!r.ok) throw new Error(k); return r.arrayBuffer(); }).then(b => ac.decodeAudioData(b));
    p.catch(() => clips.delete(k)); clips.set(k, p);
  }
  return clips.get(k);
}
const NOTES = [392, 440, 523.25, 587.33, 659.25, 783.99];
function chime(n) {   // one soft music-box note
  if (!ac || ac.state !== "running") return;
  const t = ac.currentTime, g = ac.createGain(); g.connect(ac.destination);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.05, t + .02); g.gain.exponentialRampToValueAtTime(.0005, t + 1.800);
  for (const [m, v] of [[1, 1], [2, .25]]) { const o = ac.createOscillator(), q = ac.createGain(); q.gain.value = v; o.frequency.value = NOTES[n % 6] * m; o.connect(q).connect(g); o.start(t); o.stop(t + 1.900); }
}

// ---- screen stays on during a story, and may switch off after it ----
let lock = null, wantLock = false;
async function keepAwake(on) {
  if (window.Phone) { window.Phone.awake(on); return; }   // inside the Android app (android/)
  wantLock = on;
  try {
    if (on && !lock && navigator.wakeLock) { const l = await navigator.wakeLock.request("screen"); l.addEventListener("release", () => { if (lock === l) lock = null; }); lock = l; if (!wantLock) l.release(); }
    if (!on && lock) { lock.release(); lock = null; }
  } catch (e) {}
}

// ---- the story: a trail of places visited, so that Back always works ----
let story, trail = [], picks = {}, run = 0, src = null, paused = false, now = null;
const at = () => trail[trail.length - 1];
const asks = () => story.flow.map((s, i) => s.ask ? i : -1).filter(i => i >= 0);
function page(p) {   // -> what to show and which recording to play (narrate.py makes the same names)
  const s = story.flow[p.i], k = `${story.id}-${p.i}`;
  if (p.side) { const q = s[p.side].p[p.j]; return { key: k + p.side + p.j, text: q.t, scene: q.s }; }
  if (s.ask) return { key: k, text: s.ask, ask: s };
  if (Array.isArray(s.t)) { const c = chosen(s.on), n = c === "b" ? 1 : 0; return { key: k + c, text: s.t[n], scene: s.s[n] }; }
  return { key: k, text: s.t, scene: s.s };
}
function chosen(on) {   // which side was picked: 0 = the first choice of this story, "night1.0" = the first choice of that chapter
  const [ch, n] = typeof on === "string" ? on.split(".") : [story.id, on];
  return (ch === story.id ? picks[asks()[n]] : (far(serial).picks[ch] || "")[n]) || "a";
}
function after(p) {
  const s = story.flow[p.i];
  if (s.ask && !p.side) return picks[p.i] ? { i: p.i, side: picks[p.i], j: 0 } : null;
  if (p.side && p.j + 1 < s[p.side].p.length) return { i: p.i, side: p.side, j: p.j + 1 };
  return p.i + 1 < story.flow.length ? { i: p.i + 1 } : null;
}

function drawScene(s) {
  const old = [...$("stage").querySelectorAll(".scene")], d = document.createElement("div");
  d.className = "scene"; d.innerHTML = Art.scene(s, story.sky); $("stage").prepend(d);
  for (const o of old) $("stage").prepend(o);        // the new picture fades in on top of the old one
  setTimeout(() => old.forEach(o => o.remove()), 950);
}
function setWords(text) {
  const box = $("words"), p = document.createElement("p");
  text.split(/\s+/).forEach(w => { const i = document.createElement("i"); i.textContent = w; p.append(i, " "); });
  box.replaceChildren(p); box.classList.toggle("quiet", !narrated); box.scrollTop = 0;
  let size = 24; do box.style.fontSize = --size + "px"; while (size > 17 && box.scrollHeight > box.clientHeight + 1);
  return [...p.children];
}

async function show() {
  const me = ++run, p = page(at()), v = voice[p.key];
  stop(); setPaused(false);
  // "friend" in a scene is whoever joined at the first choice
  if (p.scene) drawScene(p.scene.replace(/friend/g, (story.friend || [])[picks[asks()[0]] === "b" ? 1 : 0]));
  else if (!$("stage").querySelector(".scene")) drawScene(story.cover);
  $("cards").hidden = !p.ask;
  if (p.ask) $("cards").replaceChildren(...["a", "b"].map((c, n) => {
    const b = document.createElement("button"); b.innerHTML = Art.icon(p.ask[c].i); b.append(p.ask[c].l);
    b.style.setProperty("--sky", story.sky[1]); b.onclick = () => choose(c, n); return b;
  }));
  $("back").disabled = trail.length < 2; $("next").disabled = !!p.ask; $("pause").disabled = !narrated;
  const spans = setWords(p.text);
  now = null;
  if (!narrated) return;
  let sound = null;
  try { sound = await clip(p.key); } catch (e) {}    // no recording to hand (first use without internet): the words still light up
  if (me !== run) return;
  const from = ac.currentTime + .5;
  if (sound) { src = ac.createBufferSource(); src.buffer = sound; src.connect(ac.destination); src.start(from); }
  // the two cards light up as the narrator names them: the last two questions in the line
  const marks = p.ask ? spans.map((s, i) => /\?/.test(s.textContent) ? i : -1).filter(i => i >= 0).slice(-3) : [];
  now = { me, from, v, spans, ask: p.ask, marks, said: -1 };
  ahead();
}
function ahead() {   // fetch what may come next, so pages turn without a wait
  const p = at(), s = story.flow[p.i];
  const nexts = s.ask && !p.side ? ["a", "b"].map(side => ({ i: p.i, side, j: 0 })) : [after(p)].filter(Boolean);
  nexts.forEach(n => clip(page(n).key).catch(() => {}));
  if (!nexts.length) clip(more() ? more().s.id + "-0" : "goodnight").catch(() => {});
}
function tick() {
  requestAnimationFrame(tick);
  if (nextAt && performance.now() > nextAt) playRow(row.at + 1);
  if (!now || paused || now.me !== run || !ac) return;
  const t = ac.currentTime - now.from, { v, spans } = now;
  let w = -1; while (w + 1 < v.t.length && v.t[w + 1] <= t) w++;
  if (w !== now.said) {
    spans.forEach((s, i) => { s.className = i < w ? "said" : i === w ? "now" : ""; }); now.said = w;
    if (spans[w]) { const b = $("words"), y = spans[w].offsetTop - b.offsetTop; if (y > b.scrollTop + b.clientHeight - 60) b.scrollTop = y - 40; }
  }
  if (t > v.d) spans.forEach(s => { s.className = "said"; });
  if (now.ask) {
    const [q, a] = now.marks, n = t > v.d ? -1 : w > a ? 1 : w > q ? 0 : -1;
    [...$("cards").children].forEach((c, i) => c.classList.toggle("named", i === n));
    if (t > v.d + CHOICE_WAIT) { const n = Math.random() < .5 ? 0 : 1; choose("ab"[n], n); }
  } else if (t > v.d + PAGE_REST) forward();
}
function stop() { if (src) { try { src.stop(); } catch (e) {} src = null; } now = null; }
function choose(c, n) { if (!page(at()).ask) return; chime(n + 2); picks[at().i] = c; if (serial) { far(serial).picks[story.id] = asks().map(i => picks[i] || "a").join(""); keep(); } forward(); }
function forward() { const n = after(at()); if (n) { trail.push(n); show(); } else if (!page(at()).ask) finish(); }
function backward() { if (trail.length < 2) return; trail.pop(); if (page(at()).ask) delete picks[at().i]; show(); }
function setPaused(on) {
  paused = on; $("pause").innerHTML = on ? ICON.play : ICON.pause; $("pause").setAttribute("aria-label", on ? "Carry on" : "Pause");
  $("resume").hidden = !on; $("stage").classList.toggle("paused", on);
  if (ac) on ? ac.suspend() : ac.resume();
}
function finish() {
  if (serial) { const n = serial.chapters.indexOf(story) + 1, f = far(serial); f.done = Math.max(f.done, n); f.again = n % serial.chapters.length; keep(); }
  if (more()) between(); else goodNight();
}
function between() {   // a quiet moment, then the next story of the row
  run++; stop(); chime(2);
  const { s, serial: whole } = more();
  $("nextCover").innerHTML = Art.scene(s.cover, s.sky, true); $("nextCount").textContent = `Story ${row.at + 2} of ${row.items.length}`;
  $("nextTitle").textContent = whole ? `${whole.title}: ${s.title}` : s.title;
  $("between").hidden = false; nextAt = narrated ? performance.now() + BETWEEN * 1000 : 0;   // when you read, it waits for you
}
async function goodNight() {
  const me = ++run; stop(); keepAwake(false); nextAt = 0; $("between").hidden = true; $("night").hidden = false;
  const read = row ? row.items.slice(0, row.at + 1).find(x => x.serial) : serial && { s: story, serial }, next = read && read.serial.chapters[read.serial.chapters.indexOf(read.s) + 1];
  $("tomorrow").textContent = next ? "Tomorrow night: " + next.title : "";
  $("again").textContent = row ? "Same stories again" : serial ? "Read it again" : "Same story again"; $("others").textContent = serial && !row ? "All chapters" : "All stories";
  if (!narrated) return;
  try { const b = await clip("goodnight"); if (me !== run) return; src = ac.createBufferSource(); src.buffer = b; src.connect(ac.destination); src.start(ac.currentTime + 2); } catch (e) {}
}

function begin(s) {
  wakeSound(); story = s; trail = [{ i: 0 }]; picks = {};
  $("home").hidden = $("chapters").hidden = true; $("player").hidden = false; $("night").hidden = $("between").hidden = true; nextAt = 0;
  $("stage").querySelectorAll(".scene").forEach(x => x.remove());
  keepAwake(true); show();
}
function open(s) { try { history.pushState({ story: 1 }, ""); } catch (e) {} begin(s); }
function playRow(n) { row.at = n; serial = row.items[n].serial; begin(row.items[n].s); }
function openSerial(s) { try { history.pushState({ serial: s.id }, ""); } catch (e) {} showChapters(s); }
function showChapters(s) {
  serial = s; const done = far(s).done;
  $("home").hidden = $("player").hidden = true; $("chapters").hidden = false; $("chaptersTitle").textContent = s.title;
  $("list").replaceChildren(...s.chapters.map((c, i) => {
    const b = document.createElement("button"), t = document.createElement("span"), a = document.createElement("small"), h = document.createElement("b");
    b.innerHTML = Art.scene(c.cover, c.sky, true); b.className = i < done ? "read" : i === done ? "next" : "later"; b.disabled = i > done;
    a.textContent = `Chapter ${i + 1}` + (i < done ? ", read" : i === done ? ", next" : ""); h.textContent = i > done ? "Not yet" : c.title; t.append(a, h); b.append(t); b.onclick = () => open(c); return b;
  }));
  const n = $("list").querySelector(".next"); if (n) n.scrollIntoView({ block: "center" });
}
function goHome() { serial = row = picking = null; drawShelf(); $("player").hidden = $("chapters").hidden = true; $("home").hidden = false; }
// goes back to the page before: the chapters, or all the stories
function goBack() { run++; stop(); nextAt = 0; if (ac) ac.resume(); paused = false; keepAwake(false); const s = history.state && book.stories.find(x => x.id === history.state.serial); s ? showChapters(s) : goHome(); }
const leave = () => { if (history.state && (history.state.story || history.state.serial || history.state.pick)) history.back(); else goHome(); };
addEventListener("popstate", goBack);   // the phone's own Back button

// ---- buttons and taps ----
function drawShelf() {
  $("shelf").replaceChildren(...book.stories.map(s => {
    const b = document.createElement("button"), t = document.createElement("span"); b.innerHTML = Art.scene(s.cover, s.sky, true); t.textContent = s.title; b.append(t); b.onclick = () => picking ? pick(s) : s.chapters ? openSerial(s) : open(s);
    if (s.chapters) { const n = far(s).done, a = document.createElement("small"); b.className = "serial"; a.textContent = n < s.chapters.length ? `Chapter ${n + 1} of ${s.chapters.length} is next` : picking ? `Chapter ${upNext(s) + 1} of ${n}, again` : `All ${n} chapters read`; t.append(a); }
    return b;
  }));
  showPicks();
}
// choosing a few: each tap adds a story to the end of the row, a second tap takes it out
const toItem = s => s.chapters ? { s: s.chapters[upNext(s)], serial: s } : { s, serial: null };
const seconds = s => Object.keys(voice).filter(k => k.startsWith(s.id + "-") && !/b\d*$/.test(k)).reduce((n, k) => n + voice[k].d + PAGE_REST, 10);
function pick(s) { const i = picking.indexOf(s); if (i >= 0) picking.splice(i, 1); else if (picking.length < MOST) picking.push(s); showPicks(); }
function showPicks() {
  const on = !!picking, n = on ? picking.length : 0;
  $("home").classList.toggle("picking", on); $("few").textContent = on ? "Cancel" : "Play a few in a row"; $("startBar").hidden = !on;
  [...$("shelf").children].forEach((b, k) => {
    const i = on ? picking.indexOf(book.stories[k]) : -1; b.disabled = on && i < 0 && n === MOST; b.classList.toggle("picked", i >= 0);
    if (on) { b.dataset.n = i < 0 ? "" : i + 1; b.setAttribute("aria-pressed", i >= 0); } else { delete b.dataset.n; b.removeAttribute("aria-pressed"); }
  });
  $("start").disabled = !n;
  $("start").textContent = n ? `Start ${n === 1 ? "1 story" : n + " stories"}, about ${Math.round(picking.reduce((t, s) => t + seconds(toItem(s).s), 0) / 60)} minutes` : `Tap up to ${MOST} stories`;
}
$("few").onclick = () => { if (picking) return leave(); try { history.pushState({ pick: 1 }, ""); } catch (e) {} picking = []; drawShelf(); };
$("start").onclick = () => { row = { items: picking.map(toItem), at: 0 }; picking = null; try { history.replaceState({ story: 1 }, ""); } catch (e) {} playRow(0); };
$("startNext").onclick = () => playRow(row.at + 1); $("stopHere").onclick = () => goodNight();
drawShelf();
$("toHome").innerHTML = ICON.home; $("chaptersBack").innerHTML = ICON.back; $("chaptersBack").onclick = leave; $("back").innerHTML = ICON.back; $("next").innerHTML = ICON.next; $("resume").innerHTML = ICON.play;
$("night").querySelector("svg").innerHTML = Art.things.moon("z");
$("toHome").onclick = $("others").onclick = leave; $("again").onclick = () => row ? playRow(0) : begin(story);
$("back").onclick = backward; $("next").onclick = forward;
$("pause").onclick = () => setPaused(!paused); $("resume").onclick = () => setPaused(false);
$("stage").addEventListener("pointerdown", e => {
  if (e.target.closest("button,#cards")) return;
  wakeSound();
  const thing = e.target.closest(".thing"), box = $("stage").getBoundingClientRect(), s = document.createElement("div");
  chime(thing ? thing.dataset.name.length + +thing.dataset.n : Math.floor((1 - (e.clientY - box.top) / box.height) * 6));
  if (thing && !thing.classList.contains("hop")) { thing.classList.add("hop"); setTimeout(() => thing.classList.remove("hop"), 900); }
  s.className = "spark"; s.style.left = e.clientX - box.left + "px"; s.style.top = e.clientY - box.top + "px";
  s.innerHTML = '<svg viewBox="-12 -12 24 24"><path d="M0 -11Q1.500 -1.500 11 0Q1.500 1.500 0 11Q-1.500 1.500 -11 0Q-1.500 -1.500 0 -11Z" fill="#f8e3a4"/></svg>';
  $("stage").append(s); setTimeout(() => s.remove(), 1300);
});
document.addEventListener("visibilitychange", () => {
  if ($("player").hidden || !$("night").hidden) return;
  if (document.hidden) { if (narrated && $("between").hidden) setPaused(true); } else keepAwake(true);
});
addEventListener("contextmenu", e => e.preventDefault());
try { history.replaceState(null, ""); } catch (e) {}   // always starts at the shelf
showNarrator(); requestAnimationFrame(tick);

// ---- works without internet: keep every recording on the phone ----
if (window.Phone) return;   // the Android app carries every file inside it
if (!("serviceWorker" in navigator) || !("caches" in window)) return;
try {
  const had = !!(await navigator.serviceWorker.getRegistration())?.active;
  await navigator.serviceWorker.register("sw.js", { scope: "./" });
  let fresh = false;   // a new version arrived: show it, but never in the middle of a story
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (had && !fresh && $("player").hidden) { fresh = true; location.reload(); } });
  if (navigator.storage?.persist) navigator.storage.persist();
  const box = await caches.open("goodnight-voice"), want = Object.keys(voice).map(k => new URL(clipUrl(k), location).href);
  const have = new Set((await box.keys()).map(r => r.url)), missing = want.filter(u => !have.has(u));
  let left = missing.length;
  const say = () => { $("saved").textContent = left ? `Saving stories to this phone: ${want.length - left} of ${want.length}` : "All stories saved. They work without internet."; };
  say();
  await Promise.all([0, 1, 2].map(async () => { for (let u; u = missing.shift();) { await box.add(u); left--; say(); } }));
  for (const r of await box.keys()) if (!want.includes(r.url)) await box.delete(r);
} catch (e) { if ($("saved").textContent.startsWith("Saving")) $("saved").textContent = "Some stories aren't saved yet. Open this again with internet."; }
})();
