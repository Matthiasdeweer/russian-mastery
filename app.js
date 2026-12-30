/* Russian Mastery Studio — Mobile-First Offline PWA Application Logic */
(function () {
  "use strict";

  const STORAGE_KEY = "russian_mastery_pwa_v1";
  const RAW = window.RUSSIAN_DATASET || { a: [], c: [], i: [] };

  let deferredInstallPrompt = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
  });

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }

  function defaultState() {
    return {
      theme: window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
      autoAudio: true,
      activePage: 1,
      idiomIdx: 0,
      srs: {},
      starred: {},
      customCards: [],
      dailyChecks: {},
      weeksDone: {}
    };
  }

  let state = loadState();

  function loadState() {
    try {
      const s = localStorage.getItem(STORAGE_KEY);
      return s ? Object.assign(defaultState(), JSON.parse(s)) : defaultState();
    } catch (e) {
      return defaultState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {}
    updateStats();
  }

  function stripStress(str) {
    return String(str || "").replace(/\u0301/g, "");
  }

  function escapeHtml(s) {
    return String(s || "").replace(/[&<>"']/g, (m) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[m]));
  }

  function escapeJs(s) {
    return String(s || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  }

  // Highlight stressed Russian vowel (char followed by \u0301, or ё/Ё)
  function formatStressedRussian(text) {
    const str = String(text || "");
    let out = "";
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      const next = str[i + 1];
      if (next === "\u0301") {
        out += `<span class="stress-char">${escapeHtml(ch)}\u0301</span>`;
        i++;
      } else if (ch === "ё" || ch === "Ё") {
        out += `<span class="stress-char">${escapeHtml(ch)}</span>`;
      } else {
        out += escapeHtml(ch);
      }
    }
    return out;
  }

  // Highlight ALL-CAPS stressed syllable inside phonetic transcription
  function formatPhonetic(pron) {
    return escapeHtml(pron || "").replace(/\b([A-Z]{1,7}'?)\b/g, '<span class="stress-caps">$1</span>');
  }

  // Build unified cards list
  let ALL_CARDS = [];
  function rebuildCards() {
    ALL_CARDS = [];
    (RAW.a || []).forEach((r, idx) => {
      ALL_CARDS.push({
        id: "a-" + idx, track: "avots_100", page: r[0],
        en: r[1], pos: r[2], ru: r[3], ruClean: stripStress(r[3]),
        pron: r[4], exEn: r[5] || "", exRu: r[6] || ""
      });
    });
    (RAW.c || []).forEach((r, idx) => {
      ALL_CARDS.push({
        id: "c-" + idx, track: "core_fluency", page: r[0],
        en: r[1], pos: r[2], ru: r[3], ruClean: stripStress(r[3]),
        pron: r[4], exEn: r[5] || "", exRu: r[6] || ""
      });
    });
    (RAW.i || []).forEach((r, idx) => {
      ALL_CARDS.push({
        id: "i-" + idx, track: "idioms", page: Math.floor(idx / 5) + 1,
        en: r[3], pos: "Idiom · Lit: " + r[2], ru: r[0], ruClean: stripStress(r[0]),
        pron: r[1], exEn: r[5] || "", exRu: r[4] || ""
      });
    });
    (state.customCards || []).forEach((c, idx) => {
      ALL_CARDS.push({
        id: "u-" + idx, track: "custom", page: Number(c.page) || 1,
        en: c.en, pos: "My Book p." + (c.page || 1), ru: c.ru, ruClean: stripStress(c.ru),
        pron: c.pron || "", exEn: "", exRu: ""
      });
    });
  }

  // Mobile-compatible Web Speech TTS
  let cachedVoices = [];
  if ("speechSynthesis" in window) {
    const loadVoices = () => { cachedVoices = window.speechSynthesis.getVoices() || []; };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }

  window.speakRussian = function (text, rate) {
    if (!("speechSynthesis" in window) || !text) return;
    const clean = stripStress(text).replace(/\([^)]*\)/g, "").split(";")[0].trim();
    if (!clean) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(clean);
      u.lang = "ru-RU";
      u.rate = rate || 0.95;
      const voices = cachedVoices.length ? cachedVoices : window.speechSynthesis.getVoices();
      const ru = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith("ru"));
      if (ru) u.voice = ru;
      window.speechSynthesis.speak(u);
    } catch (e) {}
  };

  // Theme & Auto-Audio
  function applyTheme() {
    document.documentElement.setAttribute("data-theme", state.theme);
    const btn = document.getElementById("btn-theme-toggle");
    if (btn) btn.textContent = state.theme === "dark" ? "☀️" : "🌙";
    const ab = document.getElementById("btn-auto-audio");
    if (ab) ab.textContent = state.autoAudio ? "🔊 Auto" : "🔇 Tap";
  }

  window.toggleTheme = function () {
    state.theme = state.theme === "dark" ? "light" : "dark";
    applyTheme();
    saveState();
  };

  window.toggleAutoAudio = function () {
    state.autoAudio = !state.autoAudio;
    applyTheme();
    saveState();
  };

  // Navigation
  window.switchTab = function (tab) {
    ["today", "flashcards", "quiz", "explorer", "roadmap"].forEach((t) => {
      document.getElementById("view-" + t).classList.toggle("hidden", t !== tab);
      const dt = document.getElementById("dtab-" + t);
      const mt = document.getElementById("mtab-" + t);
      if (dt) dt.classList.toggle("active", t === tab);
      if (mt) mt.classList.toggle("active", t === tab);
    });
    window.scrollTo({ top: 0, behavior: "instant" });
    if (tab === "explorer") window.renderExplorer();
    if (tab === "roadmap") renderRoadmap();
  };

  function updateStats() {
    const now = Date.now();
    let mastered = 0;
    let due = 0;
    const byPage = {};
    ALL_CARDS.forEach((c) => {
      const r = state.srs[c.id];
      if (r) {
        if (r.box >= 3) mastered++;
        if (r.due <= now) due++;
      }
      if (c.track === "avots_100") {
        if (!byPage[c.page]) byPage[c.page] = { t: 0, m: 0 };
        byPage[c.page].t++;
        if (r && r.box >= 2) byPage[c.page].m++;
      }
    });
    let pagesDone = 0;
    Object.values(byPage).forEach((p) => {
      if (p.t > 0 && p.m >= Math.ceil(p.t * 0.8)) pagesDone++;
    });
    document.getElementById("stat-pages").textContent = pagesDone + "/100";
    document.getElementById("stat-mastered").textContent = String(mastered);
    document.getElementById("stat-due").textContent = String(due);
    const fill = document.getElementById("avots-progress-fill");
    if (fill) fill.style.width = Math.max(1, pagesDone) + "%";
  }

  // VIEW 1: TODAY
  const DAILY_BLOCKS = [
    "Morning (15m): Review due flashcards aloud (hit the stressed syllable)",
    "Morning (15m): Learn today's Avots Dictionary Page (~10 words, A → dead)",
    "Morning (10m): Learn 5 Core Spoken Russian (D–Z) words + Today's Idiom",
    "Midday (30m): 3-Pass Russian listening (blind → transcript → eyes closed)",
    "Midday (15m): Say 5 spoken sentences using today's grammar & new words",
    "Evening (35m): 15m native audio shadowing + 20m Daily 15-Question Test"
  ];

  function todayIso() {
    return new Date().toISOString().slice(0, 10);
  }

  function renderToday() {
    const sel = document.getElementById("active-page-select");
    if (!sel.options.length) {
      for (let p = 1; p <= 100; p++) {
        const pc = ALL_CARDS.filter((c) => c.track === "avots_100" && c.page === p);
        const f = pc[0] ? pc[0].en : "";
        const l = pc[pc.length - 1] ? pc[pc.length - 1].en : "";
        const opt = document.createElement("option");
        opt.value = String(p);
        opt.textContent = `Page ${p} (${f} → ${l})`;
        sel.appendChild(opt);
      }
    }
    sel.value = String(state.activePage);

    const pCards = ALL_CARDS.filter((c) => c.track === "avots_100" && c.page === state.activePage);
    const f = pCards[0] ? pCards[0].en : "";
    const l = pCards[pCards.length - 1] ? pCards[pCards.length - 1].en : "";
    document.getElementById("today-page-title").textContent = `Page ${state.activePage} of 100 (${f} → ${l})`;

    document.getElementById("today-word-chips").innerHTML = pCards.map((c) =>
      `<button type="button" class="word-chip" onclick="speakRussian('${escapeJs(c.ru)}', 0.92)">
        <strong>${escapeHtml(c.en)}</strong>
        <span>${formatStressedRussian(c.ru.split(",")[0])}</span>
        <span style="font-family:var(--font-mono);color:var(--ink-muted);font-size:0.74rem;">[${formatPhonetic(c.pron.split(",")[0])}]</span>
      </button>`
    ).join("");

    renderIdiom();
    renderChecklist();
  }

  window.setActivePage = function (p) {
    state.activePage = p;
    saveState();
    renderToday();
  };

  function renderIdiom() {
    const list = RAW.i || [];
    if (!list.length) return;
    const item = list[state.idiomIdx % list.length];
    document.getElementById("idiom-ru").innerHTML = formatStressedRussian(item[0]);
    document.getElementById("idiom-pron").innerHTML = "[" + formatPhonetic(item[1]) + "]";
    document.getElementById("idiom-en").textContent = item[3];
    document.getElementById("idiom-lit").textContent = "Literal: " + item[2];
    document.getElementById("idiom-ex").textContent = item[4] + " — " + item[5];
  }

  window.nextDailyIdiom = function () {
    state.idiomIdx = (state.idiomIdx + 1) % Math.max(1, (RAW.i || []).length);
    saveState();
    renderIdiom();
  };

  window.speakDailyIdiom = function () {
    const list = RAW.i || [];
    if (!list.length) return;
    window.speakRussian(list[state.idiomIdx % list.length][0], 0.9);
  };

  function renderChecklist() {
    const k = todayIso();
    const checks = state.dailyChecks[k] || {};
    let done = 0;
    document.getElementById("daily-checklist").innerHTML = DAILY_BLOCKS.map((txt, idx) => {
      const ok = !!checks[idx];
      if (ok) done++;
      return `<label class="check-row ${ok ? "done" : ""}">
        <input type="checkbox" ${ok ? "checked" : ""} onchange="toggleDailyCheck(${idx}, this.checked)" />
        <span>${escapeHtml(txt)}</span>
      </label>`;
    }).join("");
    document.getElementById("checklist-badge").textContent = `${done}/${DAILY_BLOCKS.length}`;
  }

  window.toggleDailyCheck = function (idx, val) {
    const k = todayIso();
    if (!state.dailyChecks[k]) state.dailyChecks[k] = {};
    state.dailyChecks[k][idx] = val;
    saveState();
    renderChecklist();
  };

  // VIEW 2: FLASHCARDS
  let queue = [];
  let qIdx = 0;
  let flipped = false;

  window.launchPageFlashcards = function () {
    window.switchTab("flashcards");
    document.getElementById("fc-deck-select").value = "avots_page";
    window.onDeckModeChange();
    document.getElementById("fc-sub-select").value = String(state.activePage);
    window.rebuildQueue();
  };

  window.launchCoreFlashcards = function () {
    window.switchTab("flashcards");
    document.getElementById("fc-deck-select").value = "core_fluency";
    window.onDeckModeChange();
  };

  window.onDeckModeChange = function () {
    const mode = document.getElementById("fc-deck-select").value;
    const sub = document.getElementById("fc-sub-select");
    sub.innerHTML = "";
    if (mode === "avots_page") {
      sub.classList.remove("hidden");
      for (let p = 1; p <= 100; p++) {
        const o = document.createElement("option");
        o.value = String(p);
        o.textContent = "Avots Page " + p;
        sub.appendChild(o);
      }
      sub.value = String(state.activePage);
    } else if (mode === "avots_week") {
      sub.classList.remove("hidden");
      for (let w = 1; w <= 25; w++) {
        const o = document.createElement("option");
        o.value = String(w);
        o.textContent = `Week ${w} (Pages ${(w - 1) * 4 + 1}–${w * 4})`;
        sub.appendChild(o);
      }
    } else if (mode === "core_fluency") {
      sub.classList.remove("hidden");
      const maxP = Math.max(1, ...ALL_CARDS.filter((c) => c.track === "core_fluency").map((c) => c.page));
      const allO = document.createElement("option");
      allO.value = "0";
      allO.textContent = "All 287 Core Words";
      sub.appendChild(allO);
      for (let s = 1; s <= maxP; s++) {
        const o = document.createElement("option");
        o.value = String(s);
        o.textContent = `Core Set ${s} (10 words)`;
        sub.appendChild(o);
      }
    } else {
      sub.classList.add("hidden");
    }
    window.rebuildQueue();
  };

  window.rebuildQueue = function () {
    const mode = document.getElementById("fc-deck-select").value;
    const sub = Number(document.getElementById("fc-sub-select").value || 0);
    const now = Date.now();

    if (mode === "avots_page") {
      queue = ALL_CARDS.filter((c) => (c.track === "avots_100" || c.track === "custom") && c.page === sub);
    } else if (mode === "avots_week") {
      const p1 = (sub - 1) * 4 + 1;
      queue = ALL_CARDS.filter((c) => c.track === "avots_100" && c.page >= p1 && c.page <= p1 + 3);
    } else if (mode === "avots_due") {
      queue = ALL_CARDS.filter((c) => c.track === "avots_100" && state.srs[c.id] && state.srs[c.id].due <= now);
      if (!queue.length) queue = ALL_CARDS.filter((c) => c.track === "avots_100" && c.page === state.activePage);
    } else if (mode === "core_fluency") {
      queue = ALL_CARDS.filter((c) => c.track === "core_fluency" && (sub === 0 || c.page === sub));
    } else if (mode === "idioms") {
      queue = ALL_CARDS.filter((c) => c.track === "idioms");
    } else {
      queue = ALL_CARDS.filter((c) => !!state.starred[c.id]);
    }
    qIdx = 0;
    flipped = false;
    window.renderCard();
  };

  window.shuffleQueue = function () {
    for (let i = queue.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [queue[i], queue[j]] = [queue[j], queue[i]];
    }
    qIdx = 0;
    flipped = false;
    window.renderCard();
  };

  window.renderCard = function () {
    const cnt = document.getElementById("fc-counter");
    if (!queue.length) {
      cnt.textContent = "0 / 0";
      document.getElementById("fc-front-word").textContent = "No cards in this filter";
      document.getElementById("fc-front-sub").textContent = "Select another deck above or star words during study.";
      document.getElementById("fc-back-area").classList.add("hidden");
      return;
    }
    if (qIdx >= queue.length) qIdx = 0;
    if (qIdx < 0) qIdx = queue.length - 1;
    const c = queue[qIdx];
    cnt.textContent = `${qIdx + 1} / ${queue.length}`;

    const badge = c.track === "avots_100" ? `Avots p.${c.page}/100`
      : c.track === "core_fluency" ? `Core Set ${c.page}`
      : c.track === "idioms" ? `Russian Idiom` : `Custom p.${c.page}`;
    document.getElementById("fc-badge").textContent = `${badge} · ${c.pos}`;
    document.getElementById("btn-fc-star").textContent = state.starred[c.id] ? "★ Hard" : "☆ Hard";

    const dir = document.getElementById("fc-dir-select").value;
    if (dir === "en_to_ru") {
      document.getElementById("fc-front-hint").textContent = "English → Say Russian & Stress Aloud";
      document.getElementById("fc-front-word").textContent = c.en;
      document.getElementById("fc-front-sub").textContent = c.pos;
      document.getElementById("fc-back-word").innerHTML = formatStressedRussian(c.ru);
      document.getElementById("fc-back-pron").innerHTML = "[" + formatPhonetic(c.pron) + "]";
      document.getElementById("fc-back-pos").textContent = "";
    } else {
      document.getElementById("fc-front-hint").textContent = "Russian → Recall Meaning";
      document.getElementById("fc-front-word").innerHTML = formatStressedRussian(c.ru);
      document.getElementById("fc-front-sub").innerHTML = "[" + formatPhonetic(c.pron) + "]";
      document.getElementById("fc-back-word").textContent = c.en;
      document.getElementById("fc-back-pron").innerHTML = formatStressedRussian(c.ru) + " · [" + formatPhonetic(c.pron) + "]";
      document.getElementById("fc-back-pos").textContent = c.pos;
    }

    const exBox = document.getElementById("fc-ex-box");
    if (c.exRu || c.exEn) {
      exBox.classList.remove("hidden");
      document.getElementById("fc-ex-ru").innerHTML = formatStressedRussian(c.exRu || c.ru);
      document.getElementById("fc-ex-en").textContent = c.exEn || c.en;
    } else {
      exBox.classList.add("hidden");
    }

    document.getElementById("fc-back-area").classList.toggle("hidden", !flipped);
    document.getElementById("fc-tap-prompt").classList.toggle("hidden", flipped);
  };

  window.flipCard = function () {
    if (!queue.length) return;
    flipped = !flipped;
    window.renderCard();
    if (flipped && state.autoAudio) window.speakCurrent(0.95);
  };

  window.speakCurrent = function (rate) {
    if (!queue.length) return;
    window.speakRussian(queue[qIdx].ru, rate);
  };

  window.speakExample = function () {
    if (!queue.length) return;
    const c = queue[qIdx];
    window.speakRussian(c.exRu || c.ru, 0.92);
  };

  window.toggleStarCurrent = function () {
    if (!queue.length) return;
    const id = queue[qIdx].id;
    if (state.starred[id]) delete state.starred[id];
    else state.starred[id] = true;
    saveState();
    window.renderCard();
  };

  window.gradeCard = function (g) {
    if (!queue.length) return;
    const c = queue[qIdx];
    const prev = state.srs[c.id] || { box: 0, due: 0 };
    const DAY = 86400000;
    let box = prev.box;
    let delay = 60000;
    if (g === 0) {
      box = 0;
      state.starred[c.id] = true;
      queue.splice(Math.min(queue.length, qIdx + 4), 0, c);
    } else if (g === 1) {
      box = Math.max(1, prev.box);
      delay = DAY;
    } else if (g === 2) {
      box = Math.min(4, prev.box + 1);
      delay = (box <= 1 ? 1 : box === 2 ? 3 : 7) * DAY;
    } else {
      box = Math.min(4, Math.max(3, prev.box + 2));
      delay = (box >= 4 ? 14 : 7) * DAY;
    }
    state.srs[c.id] = { box, due: Date.now() + delay };
    saveState();
    qIdx = (qIdx + 1) % queue.length;
    flipped = false;
    window.renderCard();
  };

  // Touch swipe support on flashcard stage
  (function attachSwipe() {
    const el = document.getElementById("fc-stage");
    if (!el) return;
    let sx = 0;
    let sy = 0;
    el.addEventListener("touchstart", (e) => {
      if (!e.touches[0]) return;
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
    }, { passive: true });
    el.addEventListener("touchend", (e) => {
      if (!e.changedTouches[0] || !queue.length) return;
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.6) {
        qIdx = dx < 0 ? (qIdx + 1) % queue.length : (qIdx - 1 + queue.length) % queue.length;
        flipped = false;
        window.renderCard();
      }
    }, { passive: true });
  })();

  // VIEW 3: TESTS & ON-SCREEN CYRILLIC KEYBOARD
  let quizList = [];
  let quizPos = 0;
  let quizPts = 0;
  let quizLocked = false;
  let showCyrKb = true;

  function sample(arr, n) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a.slice(0, n);
  }

  window.launchPageQuiz = function () {
    window.switchTab("quiz");
    document.getElementById("quiz-scope").value = "active_page";
    window.startQuiz();
  };

  window.startQuiz = function () {
    const scope = document.getElementById("quiz-scope").value;
    const mode = document.getElementById("quiz-mode").value;
    let pool = [];
    let count = 15;

    if (scope === "active_page") {
      pool = ALL_CARDS.filter((c) => c.track === "avots_100" && c.page === state.activePage);
      count = pool.length;
    } else if (scope === "daily_mix") {
      pool = [
        ...sample(ALL_CARDS.filter((c) => c.track === "avots_100" && c.page <= Math.max(2, state.activePage)), 9),
        ...sample(ALL_CARDS.filter((c) => c.track === "core_fluency"), 4),
        ...sample(ALL_CARDS.filter((c) => c.track === "idioms"), 2)
      ];
      count = pool.length;
    } else if (scope === "weekly_exam") {
      const wStart = Math.max(1, Math.floor((state.activePage - 1) / 4) * 4 + 1);
      pool = ALL_CARDS.filter((c) => c.track === "avots_100" && c.page >= wStart && c.page <= wStart + 3);
      count = Math.min(25, pool.length);
    } else if (scope === "cumulative_100") {
      pool = ALL_CARDS.filter((c) => c.track === "avots_100");
      count = 30;
    } else {
      pool = ALL_CARDS.filter((c) => c.track === "idioms");
      count = 15;
    }

    quizList = sample(pool, count).map((card, i) => {
      const qType = mode === "mcq" ? (i % 2 === 0 ? "mcq_en_ru" : "mcq_ru_en")
        : mode === "typing" ? "typing"
        : (i % 3 === 2 && card.track !== "idioms" ? "typing" : (i % 2 === 0 ? "mcq_en_ru" : "mcq_ru_en"));
      const others = sample(ALL_CARDS.filter((x) => x.track === card.track && x.id !== card.id), 3);
      return { card, qType, options: sample([card, ...others], 4) };
    });

    quizPos = 0;
    quizPts = 0;
    quizLocked = false;
    renderQuizQuestion();
  };

  const CYR_ROWS = [
    ["й", "ц", "у", "к", "е", "н", "г", "ш", "щ", "з", "х", "ъ"],
    ["ф", "ы", "в", "а", "п", "р", "о", "л", "д", "ж", "э"],
    ["я", "ч", "с", "м", "и", "т", "ь", "б", "ю", "ё"]
  ];

  function buildCyrKeyboardHtml() {
    if (!showCyrKb) return "";
    const rows = CYR_ROWS.map((r) =>
      `<div class="cyr-kb-row">${r.map((ch) =>
        `<button type="button" class="cyr-key" onclick="tapCyrKey('${ch}')">${ch}</button>`
      ).join("")}</div>`
    ).join("");
    return `<div class="cyr-kb">
      ${rows}
      <div class="cyr-kb-row">
        <button type="button" class="cyr-key wide" onclick="tapCyrKey('-')">-</button>
        <button type="button" class="cyr-key wide" onclick="tapCyrKey(' ')">Space</button>
        <button type="button" class="cyr-key wide" onclick="tapCyrKey('BACK')">⌫ Del</button>
      </div>
    </div>`;
  }

  window.tapCyrKey = function (k) {
    const inp = document.getElementById("quiz-input");
    if (!inp || quizLocked) return;
    if (k === "BACK") inp.value = inp.value.slice(0, -1);
    else inp.value += k;
  };

  window.toggleCyrKb = function () {
    showCyrKb = !showCyrKb;
    renderQuizQuestion();
  };

  function renderQuizQuestion() {
    const box = document.getElementById("quiz-stage");
    if (!quizList.length) return;
    if (quizPos >= quizList.length) {
      const pct = Math.round((quizPts / quizList.length) * 100);
      box.innerHTML = `
        <div style="text-align:center;padding:16px 6px;">
          <div class="eyebrow">Test Finished</div>
          <div style="font-size:2.2rem;font-weight:800;font-family:var(--font-mono);margin:6px 0;">${quizPts}/${quizList.length} (${pct}%)</div>
          <p style="font-size:0.88rem;color:var(--ink-muted);max-width:420px;margin:0 auto 14px;">
            ${pct >= 85 ? "Target passed (85%+)! Move on to your next Avots page." : "Any missed words were added to ★ Hard Words. Review them once and retry!"}
          </p>
          <div style="display:flex;justify-content:center;gap:8px;">
            <button class="btn btn-primary" onclick="startQuiz()">New Test</button>
            <button class="btn" onclick="switchTab('flashcards')">Study Cards</button>
          </div>
        </div>`;
      return;
    }

    const q = quizList[quizPos];
    const c = q.card;

    if (q.qType === "typing") {
      const hint = c.ruClean.split(/[,;]/)[0].trim().slice(0, 2);
      box.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
          <span class="eyebrow">Q ${quizPos + 1}/${quizList.length} · Type Russian (${escapeHtml(c.pos)})</span>
          <button type="button" class="icon-btn" style="min-height:30px;font-size:0.74rem;" onclick="toggleCyrKb()">⌨️ ${showCyrKb ? "Hide" : "Russian"} Keys</button>
        </div>
        <div style="font-size:1.5rem;font-weight:700;margin-bottom:10px;">${escapeHtml(c.en)}</div>
        <div style="display:flex;gap:8px;">
          <input id="quiz-input" class="input" type="text" autocomplete="off" autocapitalize="none" placeholder="Russian word (starts with '${escapeHtml(hint)}...')" onkeydown="if(event.key==='Enter')submitTyped()" />
          <button class="btn btn-primary" onclick="submitTyped()">Check</button>
        </div>
        ${buildCyrKeyboardHtml()}
        <div id="quiz-fb" class="hidden" style="margin-top:12px;padding-top:12px;border-top:1px solid var(--border);"></div>`;
    } else {
      const enToRu = q.qType === "mcq_en_ru";
      const titleHtml = enToRu
        ? escapeHtml(c.en)
        : `${formatStressedRussian(c.ru)} <span style="font-family:var(--font-mono);font-size:0.95rem;color:var(--ink-muted);font-weight:400;">[${formatPhonetic(c.pron)}]</span>`;
      box.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
          <span class="eyebrow">Q ${quizPos + 1}/${quizList.length} · Score ${quizPts}</span>
          ${!enToRu ? `<button class="icon-btn" style="min-height:30px;" onclick="speakRussian('${escapeJs(c.ru)}',0.92)">🔊 Hear</button>` : ""}
        </div>
        <div style="font-size:1.45rem;font-weight:700;">${titleHtml}</div>
        <div class="quiz-options">
          ${q.options.map((opt, idx) => {
            const label = enToRu
              ? `${formatStressedRussian(opt.ru)} <span style="font-family:var(--font-mono);font-size:0.78rem;color:var(--ink-muted);font-weight:400;">[${formatPhonetic(opt.pron)}]</span>`
              : escapeHtml(opt.en);
            return `<button type="button" class="quiz-opt-btn" onclick="submitMcq(${idx})">${label}</button>`;
          }).join("")}
        </div>
        <div id="quiz-fb" class="hidden" style="margin-top:12px;padding-top:12px;border-top:1px solid var(--border);"></div>`;
    }
  }

  function finishQuestion(ok, card) {
    quizLocked = true;
    if (ok) {
      quizPts++;
      const prev = state.srs[card.id] || { box: 0, due: 0 };
      state.srs[card.id] = { box: Math.min(4, prev.box + 1), due: Date.now() + 3 * 86400000 };
    } else {
      state.starred[card.id] = true;
      state.srs[card.id] = { box: 0, due: Date.now() };
    }
    saveState();
    if (state.autoAudio) window.speakRussian(card.ru, 0.95);

    const fb = document.getElementById("quiz-fb");
    fb.classList.remove("hidden");
    fb.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">
        <div>
          <div style="font-weight:700;color:${ok ? "var(--success)" : "var(--danger)"};">${ok ? "✓ Correct!" : "✗ Saved to ★ Hard Words:"}</div>
          <div style="font-size:1rem;margin-top:2px;"><strong>${escapeHtml(card.en)}</strong> = ${formatStressedRussian(card.ru)} <span style="font-family:var(--font-mono);font-size:0.82rem;color:var(--ink-muted);">[${formatPhonetic(card.pron)}]</span></div>
        </div>
        <button class="btn btn-primary" onclick="nextQuizQ()">Next →</button>
      </div>`;
  }

  window.nextQuizQ = function () {
    quizPos++;
    quizLocked = false;
    renderQuizQuestion();
  };

  window.submitMcq = function (idx) {
    if (quizLocked) return;
    const q = quizList[quizPos];
    finishQuestion(q.options[idx].id === q.card.id, q.card);
  };

  window.submitTyped = function () {
    if (quizLocked) return;
    const q = quizList[quizPos];
    const val = stripStress((document.getElementById("quiz-input").value || "").trim().toLowerCase());
    const targets = q.card.ruClean.toLowerCase().split(/[,;/]+/).map((s) => s.replace(/\([^)]*\)/g, "").trim()).filter(Boolean);
    finishQuestion(val.length > 0 && targets.some((t) => t === val), q.card);
  };

  // VIEW 4: MOBILE CARD-LIST EXPLORER
  function initExpPages() {
    const sel = document.getElementById("exp-page");
    if (sel.options.length > 1) return;
    for (let p = 1; p <= 100; p++) {
      const o = document.createElement("option");
      o.value = String(p);
      o.textContent = "Page " + p;
      sel.appendChild(o);
    }
  }

  window.renderExplorer = function () {
    initExpPages();
    const q = stripStress((document.getElementById("search-box").value || "").trim().toLowerCase());
    const track = document.getElementById("exp-track").value;
    const page = Number(document.getElementById("exp-page").value || 0);

    const matches = ALL_CARDS.filter((c) => {
      if (track !== "all" && c.track !== track) return false;
      if (page > 0 && !(c.track === "avots_100" && c.page === page)) return false;
      if (!q) return true;
      return c.en.toLowerCase().includes(q) || c.ruClean.toLowerCase().includes(q) || c.pron.toLowerCase().includes(q);
    });

    const slice = matches.slice(0, 120);
    document.getElementById("exp-summary").textContent = `Showing ${slice.length} of ${matches.length} words`;
    document.getElementById("exp-list").innerHTML = slice.map((c) => {
      const tag = c.track === "avots_100" ? `p.${c.page}` : c.track === "core_fluency" ? "Core" : c.track === "idioms" ? "Idiom" : `My p.${c.page}`;
      return `<div class="word-item">
        <div class="word-item-main">
          <div class="word-en">${escapeHtml(c.en)} <span style="font-weight:400;font-size:0.76rem;color:var(--ink-muted);">· ${escapeHtml(tag)} · ${escapeHtml(c.pos)}</span></div>
          <div class="word-ru">${formatStressedRussian(c.ru)}</div>
          <div class="word-pron">[${formatPhonetic(c.pron)}]</div>
        </div>
        <button class="icon-btn" onclick="speakRussian('${escapeJs(c.ru)}', 0.92)" aria-label="Pronounce">🔊</button>
      </div>`;
    }).join("");
  };

  window.toggleAddWordForm = function () {
    document.getElementById("add-word-form").classList.toggle("hidden");
  };

  window.saveCustomWord = function () {
    const en = (document.getElementById("cw-en").value || "").trim();
    const ru = (document.getElementById("cw-ru").value || "").trim();
    const pron = (document.getElementById("cw-pron").value || "").trim();
    const page = Number(document.getElementById("cw-page").value || 1);
    if (!en || !ru) return;
    state.customCards.push({ en, ru, pron, page });
    rebuildCards();
    saveState();
    document.getElementById("cw-en").value = "";
    document.getElementById("cw-ru").value = "";
    document.getElementById("cw-pron").value = "";
    window.renderExplorer();
  };

  // VIEW 5: SOUND LAB & 52-WEEK PLAN
  const SOUNDS = [
    { rule: "Unstressed о sounds like 'a'", ru: "молоко́", pron: "ma-la-KO", en: "milk" },
    { rule: "ё is ALWAYS stressed ('YO')", ru: "мёртвый", pron: "MYOR-tviy", en: "dead (Page 100)" },
    { rule: "Pre-stress е/я softens to 'i'", ru: "сестра́", pron: "sis-TRA", en: "sister" },
    { rule: "Final voiced consonants devoice", ru: "го́род", pron: "GO-rat", en: "city (д → t)" },
    { rule: "Soft sign ь softens consonant", ru: "спосо́бность", pron: "spa-SOB-nast'", en: "ability (Page 1)" },
    { rule: "-го → 'vo' & -ться → 'tsa'", ru: "сего́дня учи́ться", pron: "si-VOD-nya oo-CHEE-tsa", en: "to study today" }
  ];

  function renderRoadmap() {
    document.getElementById("sound-lab").innerHTML = SOUNDS.map((s) =>
      `<button type="button" class="word-item" style="text-align:left;cursor:pointer;" onclick="speakRussian('${escapeJs(s.ru)}', 0.85)">
        <div class="word-item-main">
          <div style="font-size:0.74rem;color:var(--ink-muted);">${escapeHtml(s.rule)}</div>
          <div class="word-ru">${formatStressedRussian(s.ru)} <span class="word-pron">[${formatPhonetic(s.pron)}]</span></div>
          <div style="font-size:0.78rem;color:var(--ink-muted);">${escapeHtml(s.en)}</div>
        </div>
        <span>🔊</span>
      </button>`
    ).join("");

    let done = 0;
    const rows = [];
    for (let w = 1; w <= 52; w++) {
      const ok = !!state.weeksDone[w];
      if (ok) done++;
      const desc = w <= 25
        ? `Avots Pages ${(w - 1) * 4 + 1}–${w * 4} + 20 Core Words + Sunday Test`
        : w <= 39
          ? "B1 Podcasts + Verb Aspects + Pages 1–100 SRS"
          : "B2 Native Media + 30m Speaking + 98% Page 1–100 Speed";
      rows.push(`<label class="check-row ${ok ? "done" : ""}">
        <input type="checkbox" ${ok ? "checked" : ""} onchange="toggleWeek(${w}, this.checked)" />
        <span><strong>Week ${w}:</strong> ${escapeHtml(desc)}</span>
      </label>`);
    }
    document.getElementById("weeks-list").innerHTML = rows.join("");
    document.getElementById("weeks-badge").textContent = `${done}/52`;
  }

  window.toggleWeek = function (w, val) {
    state.weeksDone[w] = val;
    saveState();
    renderRoadmap();
  };

  // MODALS: INSTALL & SYNC
  window.openModal = function (id) {
    document.getElementById(id).classList.remove("hidden");
  };

  window.closeModal = function (id) {
    document.getElementById(id).classList.add("hidden");
  };

  window.handleInstallClick = function () {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      deferredInstallPrompt.userChoice.finally(() => { deferredInstallPrompt = null; });
    } else {
      window.openModal("install-modal");
    }
  };

  window.copySyncCode = function () {
    const payload = btoa(unescape(encodeURIComponent(JSON.stringify(state))));
    const box = document.getElementById("sync-code-box");
    box.value = payload;
    box.select();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(payload).catch(() => {});
    }
    document.getElementById("sync-status").textContent = "✓ Progress code copied! Paste it on your other device.";
  };

  window.importSyncCode = function () {
    const raw = (document.getElementById("sync-code-box").value || "").trim();
    const st = document.getElementById("sync-status");
    if (!raw) return;
    try {
      const parsed = JSON.parse(decodeURIComponent(escape(atob(raw))));
      state = Object.assign(defaultState(), parsed);
      rebuildCards();
      applyTheme();
      saveState();
      renderToday();
      window.onDeckModeChange();
      st.style.color = "var(--success)";
      st.textContent = "✓ Progress synced and loaded!";
    } catch (e) {
      st.style.color = "var(--danger)";
      st.textContent = "Invalid sync code — please copy the full code and try again.";
    }
  };

  // Boot
  applyTheme();
  rebuildCards();
  updateStats();
  renderToday();
  window.onDeckModeChange();
})();
