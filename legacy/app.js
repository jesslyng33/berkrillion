// ---- Config ----
const GAME_NAME = "BerKrillion";
const ROUNDS = 7; // prompts per day
const SECONDS = 25; // seconds per prompt
const START_DATE = new Date(2026, 11, 1); // day #1 (local time, month is 0-based)

// ---- Date ----
const now = new Date();
const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
const todayKey = `${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()}`;
const dayIndex = Math.round((today - START_DATE) / 86400000);
const dayNumber = dayIndex + 1;
const STORAGE_KEY = `berkrillion-${todayKey}`;

// ---- Pick today's prompts (seeded shuffle, same for everyone) ----
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(dayIndex * 7919 + 17);
// Only prompts that have answers are playable (others are still being filled in).
const PLAYABLE = PROMPTS.filter((p) => p.answers.length > 0);
const order = PLAYABLE.map((_, i) => i);
for (let i = order.length - 1; i > 0; i--) {
  const j = Math.floor(rand() * (i + 1));
  [order[i], order[j]] = [order[j], order[i]];
}

// ---- Matching ----
const SUFFIXES = ["hall", "library", "building", "center", "street", "st", "avenue", "ave", "way", "road", "rd"];

function normalize(s) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\bthe\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function keysFor(answer) {
  const keys = new Set();
  for (const raw of [answer.name, ...(answer.aliases || [])]) {
    const n = normalize(raw);
    keys.add(n);
    const words = n.split(" ");
    if (words.length > 1 && SUFFIXES.includes(words[words.length - 1])) {
      keys.add(words.slice(0, -1).join(" "));
    }
  }
  return keys;
}

const rounds = order.slice(0, Math.min(ROUNDS, PLAYABLE.length)).map((i) => {
  const p = PLAYABLE[i];
  return {
    prompt: p.prompt,
    answers: p.answers,
    keys: p.answers.map(keysFor),
    maxRarity: Math.max(...p.answers.map((a) => a.rarity)),
  };
});

function editDistance(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}

// Returns the index of the matching answer in `round`, or -1.
function findAnswer(round, input) {
  const n = normalize(input);
  if (!n) return -1;
  const exact = round.keys.findIndex((keys) => keys.has(n));
  if (exact !== -1) return exact;
  // Typo tolerance: 1 edit (2 for long strings), only if exactly one answer is that close.
  if (n.length < 6) return -1;
  const allowed = n.length >= 12 ? 2 : 1;
  const close = [];
  round.keys.forEach((keys, i) => {
    for (const k of keys) {
      if (k.length >= 6 && editDistance(n, k) <= allowed) { close.push(i); break; }
    }
  });
  return close.length === 1 ? close[0] : -1;
}

// ---- State ----
// phase: intro → playing → reveal → playing → … → done
let state = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null") || {
  phase: "intro",
  round: 0,
  deadline: null,
  results: [], // { idx: answer index or -1, input }
};
const save = () => localStorage.setItem(STORAGE_KEY, JSON.stringify(state));

function pointsFor(r, i) {
  const res = state.results[i];
  return res && res.idx >= 0 ? r.answers[res.idx].rarity : 0;
}
const totalScore = () => rounds.reduce((s, r, i) => s + pointsFor(r, i), 0);

function tierOf(rarity, maxRarity) {
  if (rarity === maxRarity) return { label: "Deep cut!", cls: "tier-deep", emoji: "⭐" };
  if (rarity >= 60) return { label: "Rare", cls: "tier-rare", emoji: "🟨" };
  if (rarity >= 30) return { label: "Uncommon", cls: "tier-uncommon", emoji: "🟦" };
  return { label: "Common", cls: "tier-common", emoji: "⬜" };
}

// ---- DOM ----
const $ = (id) => document.getElementById(id);
const screens = ["intro", "game", "done"];
function showScreen(name) {
  screens.forEach((s) => ($(s).hidden = s !== name));
}

function answerCard(answer, maxRarity, extra = "") {
  const tier = tierOf(answer.rarity, maxRarity);
  const div = document.createElement("div");
  div.className = `answer ${tier.cls} ${extra}`;
  div.innerHTML = `
    <div class="answer-top"><span class="answer-name"></span><span class="answer-points">+${answer.rarity}</span></div>
    <div class="bar"><div class="fill" style="width:${answer.rarity}%"></div></div>
    <span class="tier-label">${tier.label}</span>`;
  div.querySelector(".answer-name").textContent = answer.name;
  return div;
}

function renderTopbar() {
  $("round-label").textContent = `${Math.min(state.round + 1, rounds.length)} / ${rounds.length}`;
  $("running-score").textContent = `${totalScore()} pts`;
  const pips = $("pips");
  pips.innerHTML = "";
  rounds.forEach((r, i) => {
    const li = document.createElement("li");
    const res = state.results[i];
    if (res) li.className = res.idx >= 0 ? tierOf(r.answers[res.idx].rarity, r.maxRarity).cls : "miss";
    else if (i === state.round) li.className = "current";
    pips.appendChild(li);
  });
}

// ---- Rounds ----
let rafId = null;

function startRound() {
  state.phase = "playing";
  state.deadline = Date.now() + SECONDS * 1000;
  save();
  renderPlaying();
}

function renderPlaying() {
  showScreen("game");
  renderTopbar();
  const r = rounds[state.round];
  $("prompt").textContent = r.prompt;
  $("play-area").hidden = false;
  $("reveal").hidden = true;
  $("message").textContent = "";
  $("message").className = "";
  const input = $("guess-input");
  input.value = "";
  input.focus();
  cancelAnimationFrame(rafId);
  tick();
}

function tick() {
  if (state.phase !== "playing") return;
  const remaining = Math.max(0, state.deadline - Date.now());
  $("timer-fill").style.width = `${(remaining / (SECONDS * 1000)) * 100}%`;
  $("timer-num").textContent = Math.ceil(remaining / 1000);
  $("game").classList.toggle("urgent", remaining <= 5000);
  if (remaining <= 0) return finishRound(-1, null);
  rafId = requestAnimationFrame(tick);
}

function finishRound(idx, input) {
  cancelAnimationFrame(rafId);
  state.results[state.round] = { idx, input };
  state.phase = "reveal";
  save();
  renderReveal();
}

function renderReveal() {
  showScreen("game");
  $("game").classList.remove("urgent");
  renderTopbar();
  const r = rounds[state.round];
  const res = state.results[state.round];
  $("prompt").textContent = r.prompt;
  $("play-area").hidden = true;
  $("reveal").hidden = false;

  const card = $("reveal-card");
  card.innerHTML = "";
  if (res.idx >= 0) {
    card.appendChild(answerCard(r.answers[res.idx], r.maxRarity));
  } else {
    const p = document.createElement("p");
    p.className = "timeout";
    p.textContent = "Time's up! +0";
    card.appendChild(p);
  }

  const deep = r.answers.find((a) => a.rarity === r.maxRarity);
  $("reveal-deep").textContent =
    res.idx >= 0 && r.answers[res.idx].rarity === r.maxRarity ? "You found the deep cut!" : `Deep cut: ${deep.name} (+${deep.rarity})`;

  const last = state.round >= rounds.length - 1;
  $("next-btn").textContent = last ? "See results" : "Next prompt";
  $("next-btn").focus();
}

function nextRound() {
  if (state.round >= rounds.length - 1) {
    state.phase = "done";
    save();
    renderDone();
  } else {
    state.round++;
    startRound();
  }
}

function shareText() {
  const grid = rounds
    .map((r, i) => {
      const res = state.results[i];
      return res && res.idx >= 0 ? tierOf(r.answers[res.idx].rarity, r.maxRarity).emoji : "⬛";
    })
    .join("");
  return { grid, text: `${GAME_NAME} #${dayNumber}\n${grid}\n${totalScore()} pts` };
}

function renderDone() {
  showScreen("done");
  $("done-day").textContent = `${GAME_NAME} #${dayNumber}`;
  $("final-score").textContent = totalScore();
  $("share-grid").textContent = shareText().grid;

  const list = $("summary");
  list.innerHTML = "";
  rounds.forEach((r, i) => {
    const res = state.results[i];
    const li = document.createElement("li");
    const q = document.createElement("p");
    q.className = "summary-prompt";
    q.textContent = `${i + 1}. ${r.prompt}`;
    li.appendChild(q);
    if (res && res.idx >= 0) li.appendChild(answerCard(r.answers[res.idx], r.maxRarity));
    else {
      const p = document.createElement("p");
      p.className = "timeout small";
      p.textContent = "No answer · +0";
      li.appendChild(p);
    }
    const deep = r.answers.find((a) => a.rarity === r.maxRarity);
    const d = document.createElement("p");
    d.className = "summary-deep";
    d.textContent = `Deep cut: ${deep.name}`;
    li.appendChild(d);
    list.appendChild(li);
  });

  const update = () => {
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const ms = Math.max(0, tomorrow - new Date());
    const h = Math.floor(ms / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    $("next-puzzle").textContent = `New prompts in ${h}h ${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
  };
  update();
  setInterval(update, 1000);
}

// ---- Events ----
$("start-btn").addEventListener("click", startRound);
$("next-btn").addEventListener("click", nextRound);

$("guess-form").addEventListener("submit", (e) => {
  e.preventDefault();
  if (state.phase !== "playing") return;
  const input = $("guess-input");
  const guess = input.value.trim();
  if (!guess) return;
  const r = rounds[state.round];
  const idx = findAnswer(r, guess);
  if (idx === -1) {
    input.value = "";
    $("message").textContent = `"${guess}" isn't on the list. Keep trying!`;
    $("message").className = "bad";
    input.classList.remove("shake");
    void input.offsetWidth; // restart animation
    input.classList.add("shake");
    return;
  }
  finishRound(idx, guess);
});

$("share-btn").addEventListener("click", async () => {
  const { text } = shareText();
  try {
    await navigator.clipboard.writeText(text);
    $("share-msg").textContent = "Copied!";
  } catch {
    $("share-msg").textContent = text;
  }
});

// ---- Init ----
document.title = `${GAME_NAME} · Berkeley`;
$("game-name").textContent = GAME_NAME;
$("rule-rounds").textContent = rounds.length;
$("rule-seconds").textContent = SECONDS;
$("day-label").textContent = `#${dayNumber} · ${today.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}`;

if (state.phase === "intro") showScreen("intro");
else if (state.phase === "playing") renderPlaying(); // resumes with whatever time was left
else if (state.phase === "reveal") renderReveal();
else renderDone();
