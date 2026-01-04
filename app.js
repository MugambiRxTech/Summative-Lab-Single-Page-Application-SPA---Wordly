// Wordly Dictionary SPA
// Free Dictionary API (no key): https://api.dictionaryapi.dev/api/v2/entries/en/<word>

const API_BASE = "https://api.dictionaryapi.dev/api/v2/entries/en/";

const els = {
  form: document.getElementById("searchForm"),
  input: document.getElementById("wordInput"),
  searchBtn: document.getElementById("searchBtn"),
  clearBtn: document.getElementById("clearBtn"),
  themeBtn: document.getElementById("themeBtn"),
  status: document.getElementById("status"),
  progress: document.getElementById("progress"),
  results: document.getElementById("results"),
  favoritesList: document.getElementById("favoritesList"),
  clearSavedBtn: document.getElementById("clearSavedBtn"),
};

const STORAGE = {
  favorites: "wordly_favorites_v2",
  theme: "wordly_theme_v2",
};

const state = {
  favorites: new Set(),
  cache: new Map(), // word -> API response
  currentWord: null,
};

let activeController = null;

// ---------- Utilities ----------
function normalizeWord(raw) {
  return String(raw || "").trim().toLowerCase();
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function setStatus(msg, type = "info") {
  els.status.textContent = msg || "";
  els.status.className = "status";
  if (type === "ok") els.status.classList.add("ok");
  if (type === "error") els.status.classList.add("error");
}

function setLoading(isLoading) {
  els.searchBtn.disabled = isLoading;
  els.input.disabled = isLoading;
  els.progress.classList.toggle("on", isLoading);
  if (isLoading) setStatus("Searching…", "info");
}

function clearResults() {
  els.results.innerHTML = "";
}

// ---------- Theme ----------
function loadTheme() {
  const mode = localStorage.getItem(STORAGE.theme);
  if (mode === "light") document.body.classList.add("light");
}

function toggleTheme() {
  document.body.classList.toggle("light");
  const mode = document.body.classList.contains("light") ? "light" : "dark";
  localStorage.setItem(STORAGE.theme, mode);
  setStatus(`Theme: ${mode}`, "ok");
}

// ---------- Favorites ----------
function loadFavorites() {
  try {
    const raw = localStorage.getItem(STORAGE.favorites);
    const arr = raw ? JSON.parse(raw) : [];
    state.favorites = new Set(Array.isArray(arr) ? arr : []);
  } catch {
    state.favorites = new Set();
  }
}

function saveFavorites() {
  localStorage.setItem(STORAGE.favorites, JSON.stringify([...state.favorites]));
}

function renderFavorites() {
  els.favoritesList.innerHTML = "";
  const words = [...state.favorites].sort((a, b) => a.localeCompare(b));

  if (words.length === 0) {
    const li = document.createElement("li");
    li.className = "hint";
    li.textContent = "No saved words yet. Search a word and tap Save.";
    els.favoritesList.appendChild(li);
    return;
  }

  for (const w of words) {
    const li = document.createElement("li");
    li.className = "favItem";

    const link = document.createElement("a");
    link.href = "#";
    link.className = "favLink";
    link.textContent = w;
    link.setAttribute("aria-label", `Load saved word ${w}`);
    link.addEventListener("click", (e) => {
      e.preventDefault();
      els.input.value = w;
      fetchAndRender(w);
    });

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "btn btn-secondary btnSmall";
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", `Remove ${w} from saved`);
    remove.addEventListener("click", () => {
      state.favorites.delete(w);
      saveFavorites();
      renderFavorites();

      if (state.currentWord === w) {
        const card = document.querySelector(".cardWord");
        if (card) card.classList.remove("saved");
      }
      setStatus(`Removed "${w}" from saved.`, "ok");
    });

    li.appendChild(link);
    li.appendChild(remove);
    els.favoritesList.appendChild(li);
  }
}

// ---------- API ----------
async function fetchWordData(word) {
  const w = normalizeWord(word);
  if (!w) throw new Error("Please enter a word.");

  if (state.cache.has(w)) return state.cache.get(w);

  // Abort any active request to prevent race conditions
  if (activeController) activeController.abort();
  activeController = new AbortController();

  let res;
  try {
    res = await fetch(API_BASE + encodeURIComponent(w), { signal: activeController.signal });
  } catch (e) {
    if (e.name === "AbortError") throw e;
    throw new Error("Network error. Please check your connection.");
  }

  if (res.status === 404) throw new Error(`No results found for "${w}".`);
  if (!res.ok) throw new Error(`API error (HTTP ${res.status}).`);

  const data = await res.json();
  state.cache.set(w, data);
  return data;
}

// ---------- Parsing ----------
function pickPronunciation(entry) {
  const phonetics = Array.isArray(entry?.phonetics) ? entry.phonetics : [];
  const text = phonetics.find((p) => p?.text)?.text || "";
  const audio = phonetics.find((p) => p?.audio)?.audio || "";
  return { text, audio };
}

function meaningBlocks(entry) {
  const meanings = Array.isArray(entry?.meanings) ? entry.meanings : [];
  return meanings.slice(0, 3).map((m) => {
    const defs = Array.isArray(m?.definitions) ? m.definitions.slice(0, 4) : [];
    const synonyms = Array.isArray(m?.synonyms) ? m.synonyms.slice(0, 12) : [];
    return {
      partOfSpeech: m?.partOfSpeech || "—",
      defs,
      synonyms,
    };
  });
}

// ---------- Rendering ----------
function renderResults(data, searchedWord) {
  clearResults();

  const entry = Array.isArray(data) ? data[0] : null;
  if (!entry) {
    setStatus("No data returned.", "error");
    return;
  }

  const word = entry.word || searchedWord;
  const norm = normalizeWord(word);
  state.currentWord = norm;

  const { text: phoneticText, audio } = pickPronunciation(entry);
  const blocks = meaningBlocks(entry);
  const sources = Array.isArray(entry.sourceUrls) ? entry.sourceUrls.slice(0, 3) : [];

  const saved = state.favorites.has(norm);

  const card = document.createElement("article");
  card.className = "cardWord";
  if (saved) card.classList.add("saved");

  // Header
  card.innerHTML = `
    <div class="wordTop">
      <div>
        <h3 class="wordTitle">${escapeHtml(word)}</h3>
        <div class="meta">
          <span class="pill">Pronunciation: ${escapeHtml(phoneticText || "Not available")}</span>
          <span class="pill">Audio: ${audio ? "Available" : "Not available"}</span>
          <span class="pill">Saved: ${saved ? "Yes" : "No"}</span>
        </div>
      </div>
      <span class="badge">Free Dictionary API</span>
    </div>
  `;

  // Actions
  const actions = document.createElement("div");
  actions.className = "actions";

  if (audio) {
    const play = document.createElement("button");
    play.type = "button";
    play.className = "btn btn-secondary btnSmall";
    play.textContent = "Play Audio";
    play.setAttribute("aria-label", "Play pronunciation audio");
    play.addEventListener("click", () => {
      const a = new Audio(audio);
      a.play().catch(() => setStatus("Audio failed to play.", "error"));
    });
    actions.appendChild(play);
  }

  const saveBtn = document.createElement("button");
  saveBtn.type = "button";
  saveBtn.className = "btn btn-primary btnSmall";
  saveBtn.textContent = saved ? "Unsave" : "Save";
  saveBtn.setAttribute("aria-label", saved ? "Unsave word" : "Save word");

  saveBtn.addEventListener("click", () => {
    if (state.favorites.has(norm)) {
      state.favorites.delete(norm);
      setStatus(`Removed "${word}" from saved.`, "ok");
    } else {
      state.favorites.add(norm);
      setStatus(`Saved "${word}".`, "ok");
    }
    saveFavorites();
    renderFavorites();

    const nowSaved = state.favorites.has(norm);
    card.classList.toggle("saved", nowSaved);
    saveBtn.textContent = nowSaved ? "Unsave" : "Save";
  });

  actions.appendChild(saveBtn);
  card.appendChild(actions);

  // Meaning blocks
  blocks.forEach((b) => {
    const title = document.createElement("div");
    title.className = "sectionTitle";
    title.textContent = `Meaning (${b.partOfSpeech})`;
    card.appendChild(title);

    const ol = document.createElement("ol");
    b.defs.forEach((d) => {
      const li = document.createElement("li");
      li.innerHTML = `${escapeHtml(d?.definition || "—")}`;

      if (d?.example) {
        const ex = document.createElement("div");
        ex.className = "example";
        ex.innerHTML = `<b>Example:</b> ${escapeHtml(d.example)}`;
        li.appendChild(ex);
      }
      ol.appendChild(li);
    });

    // If no definitions (rare), show fallback
    if (!b.defs.length) {
      const p = document.createElement("p");
      p.className = "hint";
      p.textContent = "No definitions available for this meaning.";
      card.appendChild(p);
    } else {
      card.appendChild(ol);
    }

    // Synonyms
    const synTitle = document.createElement("div");
    synTitle.className = "sectionTitle";
    synTitle.textContent = "Synonyms";
    card.appendChild(synTitle);

    if (b.synonyms.length) {
      const chips = document.createElement("div");
      chips.className = "chips";
      b.synonyms.forEach((s) => {
        const chip = document.createElement("span");
        chip.className = "chip";
        chip.textContent = s;
        chips.appendChild(chip);
      });
      card.appendChild(chips);
    } else {
      const p = document.createElement("p");
      p.className = "hint";
      p.textContent = "No synonyms found.";
      card.appendChild(p);
    }
  });

  // Sources
  if (sources.length) {
    const st = document.createElement("div");
    st.className = "sectionTitle";
    st.textContent = "Sources";
    card.appendChild(st);

    const ul = document.createElement("ul");
    sources.forEach((u) => {
      const li = document.createElement("li");
      const safe = escapeHtml(u);
      li.innerHTML = `<a href="${safe}" target="_blank" rel="noreferrer">${safe}</a>`;
      ul.appendChild(li);
    });
    card.appendChild(ul);
  }

  els.results.appendChild(card);
}

// ---------- Controller ----------
async function fetchAndRender(word) {
  const w = normalizeWord(word);

  if (!w) {
    setStatus("Please enter a word to search.", "error");
    return;
  }
  if (!/^[a-zA-Z\-'\s]+$/.test(w)) {
    setStatus("Please use letters only (a–z).", "error");
    return;
  }

  try {
    setLoading(true);
    clearResults();

    const data = await fetchWordData(w);
    setStatus(`Results for “${w}”`, "ok");
    renderResults(data, w);
  } catch (err) {
    if (err.name === "AbortError") return; // user searched again quickly
    setStatus(err.message || "Request failed. Try again.", "error");
  } finally {
    setLoading(false);
  }
}

// ---------- Events ----------
els.form.addEventListener("submit", (e) => {
  e.preventDefault(); // SPA: no page reload
  fetchAndRender(els.input.value);
});

els.clearBtn.addEventListener("click", () => {
  els.input.value = "";
  els.input.focus();
  clearResults();
  setStatus("");
});

els.themeBtn.addEventListener("click", toggleTheme);

els.clearSavedBtn.addEventListener("click", () => {
  state.favorites.clear();
  saveFavorites();
  renderFavorites();
  setStatus("Cleared saved words.", "ok");
  const card = document.querySelector(".cardWord");
  if (card) card.classList.remove("saved");
});

// Nice UX: press Escape to clear
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    els.input.value = "";
    els.input.blur();
    clearResults();
    setStatus("");
  }
});

// ---------- Init ----------
(function init() {
  loadTheme();
  loadFavorites();
  renderFavorites();
  setStatus("Type a word and press Search.", "info");
})();
