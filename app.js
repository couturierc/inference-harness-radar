(function () {
  "use strict";

  const DATA = window.RADAR_DATA;
  if (!DATA || !Array.isArray(DATA.entries)) return;

  const LEGACY_STORAGE_KEY = "inference_harness_radar_v1";
  const STORAGE_KEYS = {
    theme: "radar_v2_theme",
    saved: "radar_v2_saved",
    compare: "radar_v2_compare",
    gates: "radar_v2_gates"
  };
  const DEFAULT_COMPARE = ["usmith", "weavelayer", "elise", "vibekernel"];
  const MAX_COMPARE = 5;
  const VALID_SORTS = ["editorial", "newest", "oss", "caveat", "alpha"];
  const VALID_FACETS = ["hasCode", "hasCaveat", "inCompare", "savedOnly"];

  const entryById = new Map(DATA.entries.map((e) => [e.id, e]));
  const axisById = new Map(DATA.axes.map((a) => [a.id, a]));
  const gateIdSet = new Set(DATA.verificationGates.map((g) => g.id));
  let storageWarned = false;

  const state = {
    view: "compare",
    axis: "all",
    q: "",
    sort: "editorial",
    facets: {
      hasCode: false,
      hasCaveat: false,
      inCompare: false,
      savedOnly: false
    },
    selectedId: DATA.entries[0].id,
    compareIds: DEFAULT_COMPARE.slice(),
    savedIds: [],
    checkedGates: [],
    activeTier: "tier2",
    theme: "light"
  };

  /* -------------------- Persistence & URL Hash -------------------- */

  function uniqueEntries(list, maxLen) {
    const out = [];
    const seen = new Set();
    if (!Array.isArray(list)) return out;
    for (let i = 0; i < list.length; i++) {
      const id = String(list[i] || "").trim();
      if (id && entryById.has(id) && !seen.has(id)) {
        seen.add(id);
        out.push(id);
        if (maxLen && out.length >= maxLen) break;
      }
    }
    return out;
  }

  function uniqueGates(list) {
    const out = [];
    const seen = new Set();
    if (!Array.isArray(list)) return out;
    for (let i = 0; i < list.length; i++) {
      const id = String(list[i] || "").trim();
      if (id && gateIdSet.has(id) && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  }

  function isDefaultCompare(ids) {
    return (
      ids.length === DEFAULT_COMPARE.length &&
      ids.every((id, idx) => id === DEFAULT_COMPARE[idx])
    );
  }

  function loadLocal() {
    try {
      let legacy = null;
      const readLegacy = () => {
        if (legacy !== null) return legacy;
        const raw = localStorage.getItem(LEGACY_STORAGE_KEY);
        legacy = raw ? JSON.parse(raw) : {};
        return legacy;
      };

      const savedRaw = localStorage.getItem(STORAGE_KEYS.saved);
      if (savedRaw !== null) {
        state.savedIds = uniqueEntries(JSON.parse(savedRaw));
      } else if (Array.isArray(readLegacy().savedIds)) {
        state.savedIds = uniqueEntries(readLegacy().savedIds);
      }

      const gatesRaw = localStorage.getItem(STORAGE_KEYS.gates);
      if (gatesRaw !== null) {
        state.checkedGates = uniqueGates(JSON.parse(gatesRaw));
      } else if (Array.isArray(readLegacy().checkedGates)) {
        state.checkedGates = uniqueGates(readLegacy().checkedGates);
      }

      const cmpRaw = localStorage.getItem(STORAGE_KEYS.compare);
      if (cmpRaw !== null) {
        state.compareIds = uniqueEntries(JSON.parse(cmpRaw), MAX_COMPARE);
      } else if (Array.isArray(readLegacy().compareIds)) {
        state.compareIds = uniqueEntries(readLegacy().compareIds, MAX_COMPARE);
      }

      const themeRaw = localStorage.getItem(STORAGE_KEYS.theme);
      if (themeRaw === "dark" || themeRaw === "light") {
        state.theme = themeRaw;
      } else if (readLegacy().theme === "dark" || readLegacy().theme === "light") {
        state.theme = readLegacy().theme;
      }
    } catch (_) {
      /* Storage disabled in private / restricted context */
    }
  }

  function saveField(field) {
    try {
      if (field === "theme") {
        localStorage.setItem(STORAGE_KEYS.theme, state.theme);
      } else if (field === "saved") {
        localStorage.setItem(STORAGE_KEYS.saved, JSON.stringify(state.savedIds));
      } else if (field === "compare") {
        localStorage.setItem(STORAGE_KEYS.compare, JSON.stringify(state.compareIds));
      } else if (field === "gates") {
        localStorage.setItem(STORAGE_KEYS.gates, JSON.stringify(state.checkedGates));
      }
    } catch (_) {
      if (!storageWarned) {
        storageWarned = true;
        showToast("Browser storage unavailable — changes apply to this tab only.");
      }
    }
  }

  function readHash() {
    const raw = (window.location.hash || "").replace(/^#/, "");
    state.view = "compare";
    state.axis = "all";
    state.q = "";
    state.sort = "editorial";
    VALID_FACETS.forEach((f) => {
      state.facets[f] = false;
    });
    state.activeTier = "tier2";
    if (!raw) return;

    const params = new URLSearchParams(raw);
    const v = params.get("view");
    if (v && ["atlas", "compare", "playbook", "saved"].includes(v)) {
      state.view = v;
    }
    const ax = params.get("axis");
    if (ax && axisById.has(ax)) {
      state.axis = ax;
    }
    const q = params.get("q");
    if (q !== null) {
      state.q = q;
    }
    const sort = params.get("sort");
    if (sort && VALID_SORTS.includes(sort)) {
      state.sort = sort;
    }
    const facets = params.get("facets");
    if (facets) {
      facets.split(",").forEach((f) => {
        const key = f.trim();
        if (VALID_FACETS.includes(key)) state.facets[key] = true;
      });
    }
    const sel = params.get("item");
    if (sel && entryById.has(sel)) {
      state.selectedId = sel;
    }
    const cmp = params.get("compare");
    if (cmp === "none") {
      state.compareIds = [];
    } else if (cmp) {
      const ids = uniqueEntries(cmp.split(","), MAX_COMPARE);
      if (ids.length) state.compareIds = ids;
    }
    const saved = params.get("saved");
    if (saved) {
      const ids = uniqueEntries(saved.split(","));
      if (ids.length) state.savedIds = ids;
    }
    const gates = params.get("gates");
    if (gates === "none") {
      state.checkedGates = [];
    } else if (gates) {
      state.checkedGates = uniqueGates(gates.split(","));
    }
    const tier = params.get("tier");
    if (tier && DATA.reloadTiers.some((t) => t.id === tier)) {
      state.activeTier = tier;
    }
  }

  function buildShareHash() {
    const params = new URLSearchParams();
    if (state.view !== "compare") params.set("view", state.view);
    if (state.axis !== "all") params.set("axis", state.axis);
    if (state.q.trim()) params.set("q", state.q.trim());
    if (state.sort !== "editorial") params.set("sort", state.sort);
    const activeFacets = VALID_FACETS.filter((f) => state.facets[f]);
    if (activeFacets.length) params.set("facets", activeFacets.join(","));
    if (state.selectedId && state.view === "atlas") params.set("item", state.selectedId);
    if (!state.compareIds.length) {
      params.set("compare", "none");
    } else if (!isDefaultCompare(state.compareIds)) {
      params.set("compare", state.compareIds.join(","));
    }
    if (state.savedIds.length) params.set("saved", state.savedIds.join(","));
    if (state.checkedGates.length) params.set("gates", state.checkedGates.join(","));
    if (state.activeTier !== "tier2") params.set("tier", state.activeTier);
    const str = params.toString();
    return str ? "#" + str : "";
  }

  function syncHashSilent() {
    const next = buildShareHash();
    if (window.location.hash !== next) {
      try {
        history.replaceState(null, "", next || window.location.pathname + window.location.search);
      } catch (_) {
        /* file:// fallback */
      }
    }
  }

  /* -------------------- Utilities -------------------- */

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function normalizeSearch(str) {
    return String(str == null ? "" : str)
      .replace(/[\u03BC\u00B5]/g, "u")
      .toLowerCase();
  }

  function announceSR(msg) {
    const el = document.getElementById("sr-status");
    if (el) el.textContent = msg;
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 2800);
  }

  async function copyText(text, successMsg) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        showToast(successMsg);
        return;
      }
    } catch (_) {
      /* fallback below */
    }
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (_) {
      ok = false;
    }
    document.body.removeChild(ta);
    if (ok) {
      showToast(successMsg);
    } else {
      showToast("Copy blocked by browser — copy manually from the address bar.");
    }
  }

  function copyShareLink(defaultMsg) {
    syncHashSilent();
    const url = window.location.href;
    const isFile = window.location.protocol === "file:";
    copyText(
      url,
      isFile
        ? "Copied local file:// link (host on Pages or Web App to share externally)."
        : defaultMsg
    );
  }

  function formatEntryMarkdown(entry) {
    const primaryUrl = entry.links && entry.links[0] ? entry.links[0].url : "";
    const linksStr = (entry.links || [])
      .map((l) => "[" + l.label + "](" + l.url + ")")
      .join(" | ");
    return (
      "- **" +
      entry.title +
      "** (" +
      entry.venue +
      ", `" +
      entry.arxivId +
      "`): " +
      entry.headline +
      (entry.caveat ? " — *Caveat:* " + entry.caveat : "") +
      (linksStr ? " — " + linksStr : primaryUrl)
    );
  }

  /* -------------------- Filtering & Sorting -------------------- */

  function getFilteredEntries() {
    const terms = normalizeSearch(state.q)
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    const list = DATA.entries.filter((entry) => {
      if (state.axis !== "all" && entry.axis !== state.axis) return false;
      if (state.facets.hasCode && !entry.hasCode) return false;
      if (state.facets.hasCaveat && !entry.hasCaveat) return false;
      if (state.facets.inCompare && !state.compareIds.includes(entry.id)) return false;
      if (state.facets.savedOnly && !state.savedIds.includes(entry.id)) return false;

      if (terms.length) {
        const hay = normalizeSearch(
          [
            entry.title,
            entry.shortTitle,
            entry.arxivId,
            entry.venue,
            entry.affiliation,
            entry.headline,
            entry.scope,
            entry.loopDesign,
            entry.reloadCost,
            entry.verification,
            entry.summary,
            entry.takeaway,
            entry.whenToPick,
            entry.caveat,
            (entry.tags || []).join(" "),
            (entry.links || []).map((l) => l.label + " " + l.url).join(" ")
          ].join(" ")
        );
        for (let i = 0; i < terms.length; i++) {
          if (!hay.includes(terms[i])) return false;
        }
      }
      return true;
    });

    list.sort((a, b) => {
      if (state.sort === "newest") {
        return b.date.localeCompare(a.date) || a.priority - b.priority;
      }
      if (state.sort === "oss") {
        return Number(b.hasCode) - Number(a.hasCode) || a.priority - b.priority;
      }
      if (state.sort === "caveat") {
        return Number(b.hasCaveat) - Number(a.hasCaveat) || a.priority - b.priority;
      }
      if (state.sort === "alpha") {
        return a.title.localeCompare(b.title);
      }
      return a.priority - b.priority;
    });

    return list;
  }

  function hasActiveFilters() {
    return (
      state.axis !== "all" ||
      state.q.trim() !== "" ||
      Object.values(state.facets).some(Boolean)
    );
  }

  /* -------------------- Theme & View Switching -------------------- */

  function applyTheme() {
    document.documentElement.setAttribute("data-theme", state.theme);
    const btn = document.getElementById("theme-toggle");
    if (btn) {
      const isDark = state.theme === "dark";
      btn.setAttribute("aria-pressed", String(isDark));
      btn.textContent = isDark ? "Light paper" : "Dark ink";
    }
  }

  function updateCounts() {
    const total = DATA.entries.length;
    const scopeEl = document.querySelector(".edition-scope");
    if (scopeEl) {
      scopeEl.textContent = total + " curated public papers, vendor reports & OSS repos";
    }
    const atlasBadge = document.getElementById("tab-count-atlas");
    if (atlasBadge) atlasBadge.textContent = String(total);
    const compareBadge = document.getElementById("tab-count-compare");
    if (compareBadge) compareBadge.textContent = String(state.compareIds.length);
    const savedBadge = document.getElementById("tab-count-saved");
    if (savedBadge) savedBadge.textContent = String(state.savedIds.length);
  }

  function renderTabs() {
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      const active = btn.dataset.view === state.view;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });
    ["atlas", "compare", "playbook", "saved"].forEach((viewId) => {
      const panel = document.getElementById("panel-" + viewId);
      if (!panel) return;
      const active = viewId === state.view;
      panel.hidden = !active;
      panel.classList.toggle("is-active", active);
    });
  }

  /* -------------------- View 1: Atlas -------------------- */

  function renderAxisStrip() {
    const container = document.getElementById("axis-filters");
    if (!container) return;

    const counts = { all: DATA.entries.length };
    DATA.entries.forEach((e) => {
      counts[e.axis] = (counts[e.axis] || 0) + 1;
    });

    container.innerHTML = DATA.axes
      .map((ax, idx) => {
        const active = state.axis === ax.id;
        return (
          '<button type="button" class="axis-pill' +
          (active ? " is-active" : "") +
          '" data-axis="' +
          esc(ax.id) +
          '" aria-pressed="' +
          String(active) +
          '" title="Shortcut: ' +
          (idx + 1) +
          '">' +
          "<span>" +
          esc(ax.label) +
          '</span><span class="pill-n">' +
          (counts[ax.id] || 0) +
          "</span></button>"
        );
      })
      .join("");
  }

  function renderFacetChips() {
    document.querySelectorAll(".toggle-chip").forEach((btn) => {
      const key = btn.dataset.facet;
      btn.setAttribute("aria-pressed", String(Boolean(state.facets[key])));
    });
    const resetBtn = document.getElementById("reset-filters-btn");
    if (resetBtn) resetBtn.hidden = !hasActiveFilters();
  }

  function renderAtlas() {
    renderAxisStrip();
    renderFacetChips();

    const searchInput = document.getElementById("search-input");
    if (searchInput && searchInput.value !== state.q) searchInput.value = state.q;
    const sortSelect = document.getElementById("sort-select");
    if (sortSelect && sortSelect.value !== state.sort) sortSelect.value = state.sort;

    const filtered = getFilteredEntries();
    const summaryEl = document.getElementById("result-summary");
    if (summaryEl) {
      summaryEl.textContent =
        "Showing " + filtered.length + " of " + DATA.entries.length + " entries";
    }

    const listEl = document.getElementById("entry-list");
    const emptyEl = document.getElementById("empty-state");
    if (!listEl || !emptyEl) return;

    if (!filtered.length) {
      listEl.innerHTML = "";
      emptyEl.hidden = false;
      renderInspector(null);
      return;
    }

    emptyEl.hidden = true;
    if (!filtered.some((e) => e.id === state.selectedId)) {
      state.selectedId = filtered[0].id;
    }

    listEl.innerHTML = filtered
      .map((entry) => {
        const selected = entry.id === state.selectedId;
        const inCompare = state.compareIds.includes(entry.id);
        const isSaved = state.savedIds.includes(entry.id);
        const axisInfo = axisById.get(entry.axis);

        return (
          '<li class="entry-row' +
          (selected ? " is-selected" : "") +
          '"' +
          (selected ? ' aria-current="true"' : "") +
          ' data-id="' +
          esc(entry.id) +
          '" tabindex="0">' +
          '<div class="entry-main">' +
          '<div class="entry-title-line">' +
          '<span class="entry-title">' +
          esc(entry.shortTitle) +
          "</span>" +
          '<span class="entry-id">' +
          esc(entry.arxivId) +
          "</span>" +
          "</div>" +
          '<div class="entry-sub">' +
          esc(entry.title) +
          "</div>" +
          '<div class="entry-tags">' +
          (entry.flagship ? '<span class="tag tag-flagship">Flagship</span>' : "") +
          (entry.flagship && entry.axis === "flagships"
            ? ""
            : '<span class="tag">' +
              esc(axisInfo ? axisInfo.short : entry.axis) +
              "</span>") +
          (entry.hasCode ? '<span class="tag tag-oss">OSS code</span>' : "") +
          (entry.hasCaveat ? '<span class="tag tag-caveat">Failure audit</span>' : "") +
          "</div>" +
          "</div>" +
          '<div class="entry-signal">' +
          esc(entry.headline) +
          '<span class="entry-venue">' +
          esc(entry.affiliation) +
          " · " +
          esc(entry.date) +
          "</span>" +
          "</div>" +
          '<div class="entry-actions">' +
          '<button type="button" class="icon-btn' +
          (inCompare ? " is-active" : "") +
          '" data-action="compare" data-id="' +
          esc(entry.id) +
          '" title="' +
          (inCompare ? "Remove from comparator" : "Pin to comparator (c)") +
          '" aria-label="' +
          (inCompare ? "Remove from comparator" : "Pin to comparator") +
          '">' +
          (inCompare ? "✓" : "⇄") +
          "</button>" +
          '<button type="button" class="icon-btn' +
          (isSaved ? " is-saved" : "") +
          '" data-action="save" data-id="' +
          esc(entry.id) +
          '" title="' +
          (isSaved ? "Remove from reading list" : "Save to reading list (s)") +
          '" aria-label="' +
          (isSaved ? "Remove from reading list" : "Save to reading list") +
          '">' +
          (isSaved ? "★" : "☆") +
          "</button>" +
          "</div>" +
          "</li>"
        );
      })
      .join("");

    renderInspector(entryById.get(state.selectedId) || filtered[0]);
  }

  function renderInspector(entry) {
    const panel = document.getElementById("detail-inspector");
    if (!panel) return;
    if (!entry) {
      panel.innerHTML =
        '<div class="inspector-meta"><span>Inspector</span><span>No entry selected</span></div>' +
        "<h2>Adjust filters to inspect a paper</h2>" +
        '<p class="inspector-affil">Select any entry from the Atlas list to view its mechanism, reload cost, verification contract, caveats, and public source links.</p>';
      return;
    }

    const axisInfo = axisById.get(entry.axis);
    const inCompare = state.compareIds.includes(entry.id);
    const isSaved = state.savedIds.includes(entry.id);

    const linksHtml = (entry.links || [])
      .map(
        (l) =>
          '<a class="link-chip" href="' +
          esc(l.url) +
          '" target="_blank" rel="noopener noreferrer">' +
          esc(l.label) +
          " ↗</a>"
      )
      .join("");

    const tagsHtml = (entry.tags || [])
      .map((t) => '<span class="tag">' + esc(t) + "</span>")
      .join("");

    const caveatBlock = entry.caveat
      ? entry.hasCaveat
        ? '<div class="inspector-caveat"><strong>Audited Failure Mode / Empirical Caveat</strong>' +
          esc(entry.caveat) +
          "</div>"
        : '<div class="inspector-tradeoff"><strong>Design Trade-off / Scope Limit</strong>' +
          esc(entry.caveat) +
          "</div>"
      : "";

    panel.innerHTML =
      '<button type="button" class="ghost-btn inspector-mobile-back" data-action="back-to-list">&larr; Back to paper list</button>' +
      '<div class="inspector-meta">' +
      "<span>" +
      esc(axisInfo ? axisInfo.label : entry.axis) +
      "</span>" +
      '<span class="entry-id">' +
      esc(entry.arxivId) +
      " · " +
      esc(entry.date) +
      "</span>" +
      "</div>" +
      "<h2>" +
      esc(entry.title) +
      "</h2>" +
      '<p class="inspector-affil">' +
      esc(entry.affiliation) +
      " — " +
      esc(entry.venue) +
      "</p>" +
      '<div class="inspector-headline">' +
      '<span class="inspector-headline-label">Source-Reported Headline Signal</span>' +
      '<div class="inspector-headline-value">' +
      esc(entry.headline) +
      "</div>" +
      "</div>" +
      '<div class="inspector-section"><h3>Synthesis &amp; Mechanism</h3><p>' +
      esc(entry.summary) +
      "</p></div>" +
      '<div class="inspector-section"><h3>Optimization Loop &amp; Scope</h3><p>' +
      esc(entry.scope) +
      ". " +
      esc(entry.loopDesign) +
      ".</p></div>" +
      '<div class="inspector-section"><h3>Reload Cost &amp; Verification Contract</h3><p><strong>Cycle cost:</strong> ' +
      esc(entry.reloadCost) +
      ". <strong>Verification:</strong> " +
      esc(entry.verification) +
      ".</p></div>" +
      '<div class="inspector-section"><h3>Practical Takeaway</h3><p>' +
      esc(entry.takeaway) +
      "</p></div>" +
      (entry.whenToPick
        ? '<div class="inspector-section"><h3>Architectural Bet / When to Pick</h3><p>' +
          esc(entry.whenToPick) +
          "</p></div>"
        : "") +
      caveatBlock +
      '<div class="entry-tags" style="margin-top: 1rem;">' +
      tagsHtml +
      "</div>" +
      '<div class="inspector-links">' +
      linksHtml +
      "</div>" +
      '<div class="inspector-footer">' +
      '<button type="button" class="' +
      (inCompare ? "primary-btn" : "ghost-btn") +
      '" data-action="compare" data-id="' +
      esc(entry.id) +
      '">' +
      (inCompare ? "Pinned in Compare ✓" : "Pin to Compare") +
      "</button>" +
      '<button type="button" class="' +
      (isSaved ? "primary-btn" : "ghost-btn") +
      '" data-action="save" data-id="' +
      esc(entry.id) +
      '">' +
      (isSaved ? "Saved in Reading List ★" : "Save to Reading List") +
      "</button>" +
      '<button type="button" class="ghost-btn" data-action="cite" data-id="' +
      esc(entry.id) +
      '">Copy Markdown citation</button>' +
      "</div>";
  }

  /* -------------------- View 2: Compare -------------------- */

  function renderCompare() {
    const presetWrap = document.getElementById("compare-presets");
    if (presetWrap) {
      presetWrap.innerHTML = DATA.comparePresets
        .map((preset) => {
          const isMatch =
            preset.ids.length === state.compareIds.length &&
            preset.ids.every((id) => state.compareIds.includes(id));
          return (
            '<button type="button" class="axis-pill' +
            (isMatch ? " is-active" : "") +
            '" data-preset="' +
            esc(preset.id) +
            '">' +
            esc(preset.label) +
            "</button>"
          );
        })
        .join("");
    }

    const picker = document.getElementById("compare-add-select");
    if (picker) {
      const available = DATA.entries.filter((e) => !state.compareIds.includes(e.id));
      picker.innerHTML =
        '<option value="">Select up to ' +
        MAX_COMPARE +
        " (" +
        state.compareIds.length +
        "/" +
        MAX_COMPARE +
        ")...</option>" +
        available
          .map(
            (e) =>
              '<option value="' +
              esc(e.id) +
              '">' +
              esc(e.shortTitle) +
              " (" +
              esc(e.arxivId) +
              ")</option>"
          )
          .join("");
      picker.disabled = state.compareIds.length >= MAX_COMPARE;
    }

    const wrap = document.getElementById("compare-table-wrap");
    if (!wrap) return;

    const cols = state.compareIds.map((id) => entryById.get(id)).filter(Boolean);
    if (!cols.length) {
      wrap.innerHTML =
        '<div class="empty-state" style="border:0;"><p class="empty-title">No systems pinned for comparison.</p><p class="empty-hint">Pick a preset above or pin any paper from the Literature Atlas.</p></div>';
      return;
    }

    const rows = [
      { label: "Source-Reported Signal (Non-Comparable)", field: "headline", cls: "compare-metric" },
      { label: "Architectural Bet / When to Pick", field: "whenToPick", fallback: "takeaway", cls: "compare-pick-cell" },
      { label: "Optimization Scope", field: "scope" },
      { label: "Loop Architecture", field: "loopDesign" },
      { label: "Reload / Cycle Cost", field: "reloadCost" },
      { label: "Verification Contract", field: "verification" },
      { label: "Practical Takeaway", field: "takeaway" },
      { label: "Documented Caveat / Scope Limit", field: "caveat", cls: "compare-caveat-cell" }
    ];

    const thead =
      "<thead><tr><th class='compare-dim'>Dimension</th>" +
      cols
        .map(
          (c) =>
            "<th><div class='compare-col-head'><div><div class='compare-col-title'>" +
            esc(c.shortTitle) +
            "</div><span class='compare-col-affil'>" +
            esc(c.affiliation) +
            " · " +
            esc(c.arxivId) +
            "</span></div>" +
            '<button type="button" class="icon-btn" data-remove-compare="' +
            esc(c.id) +
            '" title="Remove from comparison" aria-label="Remove ' +
            esc(c.shortTitle) +
            '">×</button></div></th>'
        )
        .join("") +
      "</tr></thead>";

    const tbody =
      "<tbody>" +
      rows
        .map(
          (r) =>
            "<tr><th class='compare-dim'>" +
            esc(r.label) +
            "</th>" +
            cols
              .map(
                (c) =>
                  "<td" +
                  (r.cls ? ' class="' + r.cls + '"' : "") +
                  ">" +
                  esc(c[r.field] || (r.fallback ? c[r.fallback] : "") || "—") +
                  "</td>"
              )
              .join("") +
            "</tr>"
        )
        .join("") +
      "<tr><th class='compare-dim'>Open-Source &amp; Links</th>" +
      cols
        .map(
          (c) =>
            "<td>" +
            (c.hasCode
              ? '<span class="tag tag-oss" style="margin-bottom:0.4rem;display:inline-block;">OSS available</span><br>'
              : '<span class="tag" style="margin-bottom:0.4rem;display:inline-block;">Paper / post</span><br>') +
            (c.links || [])
              .map(
                (l) =>
                  '<a href="' +
                  esc(l.url) +
                  '" target="_blank" rel="noopener noreferrer">' +
                  esc(l.label) +
                  " ↗</a>"
              )
              .join(" · ") +
            "</td>"
        )
        .join("") +
      "</tr></tbody>";

    wrap.innerHTML = '<table class="compare-table">' + thead + tbody + "</table>";
  }

  /* -------------------- View 3: Playbook -------------------- */

  function updateGateMeter() {
    const meter = document.getElementById("readiness-meter");
    if (!meter) return;
    const done = state.checkedGates.length;
    const total = DATA.verificationGates.length;
    meter.textContent = done + " / " + total + " gates enforced";
    meter.classList.toggle("is-complete", done === total);
  }

  function renderPlaybook() {
    const tierTabs = document.getElementById("reload-tier-tabs");
    const tierDetail = document.getElementById("reload-tier-detail");
    if (tierTabs && tierDetail) {
      tierTabs.innerHTML = DATA.reloadTiers
        .map((t) => {
          const active = t.id === state.activeTier;
          return (
            '<button type="button" role="tab" class="tier-btn' +
            (active ? " is-active" : "") +
            '" data-tier="' +
            esc(t.id) +
            '" aria-selected="' +
            String(active) +
            '">' +
            '<span class="tier-btn-time">' +
            esc(t.time) +
            "</span>" +
            '<span class="tier-btn-name">' +
            esc(t.name) +
            "</span>" +
            '<span class="tier-btn-sub">' +
            esc(t.sub) +
            "</span></button>"
          );
        })
        .join("");

      const activeTier =
        DATA.reloadTiers.find((t) => t.id === state.activeTier) || DATA.reloadTiers[0];
      tierDetail.innerHTML =
        "<div><h4>" +
        esc(activeTier.headline) +
        "</h4><p>" +
        esc(activeTier.description) +
        "</p></div>" +
        '<dl class="tier-kv">' +
        "<div><dt>State Invalidated</dt><dd>" +
        esc(activeTier.invalidates) +
        "</dd></div>" +
        "<div><dt>Reference Systems</dt><dd>" +
        esc(activeTier.references) +
        "</dd></div>" +
        "<div><dt>Hard Operational Limit</dt><dd>" +
        esc(activeTier.hardLimit) +
        "</dd></div>" +
        "</dl>";
    }

    const gateList = document.getElementById("gate-checklist");
    if (gateList) {
      updateGateMeter();
      gateList.innerHTML = DATA.verificationGates
        .map((gate) => {
          const checked = state.checkedGates.includes(gate.id);
          return (
            '<label class="gate-row' +
            (checked ? " is-checked" : "") +
            '">' +
            '<input type="checkbox" data-gate="' +
            esc(gate.id) +
            '"' +
            (checked ? " checked" : "") +
            ">" +
            "<div>" +
            '<div class="gate-title">' +
            esc(gate.number) +
            " — " +
            esc(gate.title) +
            "</div>" +
            '<div class="gate-desc">' +
            esc(gate.description) +
            "</div>" +
            "</div>" +
            '<div class="gate-blocks"><strong>Real Exploits Blocked</strong>' +
            esc(gate.blocks) +
            "</div>" +
            "</label>"
          );
        })
        .join("");
    }

    const rulesWrap = document.getElementById("playbook-rules");
    if (rulesWrap) {
      rulesWrap.innerHTML = DATA.playbookRules
        .map(
          (r) =>
            '<article class="rule-item"><h4>' +
            esc(r.title) +
            "</h4><p>" +
            esc(r.body) +
            '</p><div class="rule-cite">' +
            esc(r.cite) +
            "</div></article>"
        )
        .join("");
    }
  }

  /* -------------------- View 4: Saved Reading List -------------------- */

  function renderSaved() {
    const label = document.getElementById("saved-count-label");
    const wrap = document.getElementById("saved-list-wrap");
    if (!label || !wrap) return;

    const savedEntries = state.savedIds.map((id) => entryById.get(id)).filter(Boolean);
    label.textContent =
      savedEntries.length +
      (savedEntries.length === 1 ? " saved entry" : " saved entries");

    if (!savedEntries.length) {
      wrap.innerHTML =
        '<div class="empty-state">' +
        '<p class="empty-title">Your reading list is empty.</p>' +
        '<p class="empty-hint">Click the ☆ button on any paper in the Literature Atlas (or press <kbd>s</kbd>) to bookmark it for export or sharing.</p>' +
        '<button type="button" class="primary-btn" id="goto-atlas-btn">Browse Literature Atlas</button>' +
        "</div>";
      return;
    }

    wrap.innerHTML =
      '<ul class="entry-list">' +
      savedEntries
        .map(
          (e) =>
            '<li class="entry-row" data-open-saved="' +
            esc(e.id) +
            '">' +
            '<div class="entry-main">' +
            '<div class="entry-title-line"><span class="entry-title">' +
            esc(e.title) +
            '</span><span class="entry-id">' +
            esc(e.arxivId) +
            "</span></div>" +
            '<div class="entry-sub">' +
            esc(e.takeaway) +
            "</div>" +
            '<div class="entry-tags">' +
            (e.links || [])
              .map(
                (l) =>
                  '<a class="tag" href="' +
                  esc(l.url) +
                  '" target="_blank" rel="noopener noreferrer">' +
                  esc(l.label) +
                  " ↗</a>"
              )
              .join("") +
            "</div></div>" +
            '<div class="entry-signal">' +
            esc(e.headline) +
            "</div>" +
            '<div class="entry-actions">' +
            '<button type="button" class="icon-btn is-saved" data-action="save" data-id="' +
            esc(e.id) +
            '" title="Remove from reading list">★</button>' +
            "</div></li>"
        )
        .join("") +
      "</ul>";
  }

  /* -------------------- Mutations & Full Render -------------------- */

  function toggleCompare(id) {
    const idx = state.compareIds.indexOf(id);
    if (idx >= 0) {
      state.compareIds.splice(idx, 1);
      showToast("Removed from comparator.");
    } else {
      if (state.compareIds.length >= MAX_COMPARE) {
        showToast("Comparator holds up to " + MAX_COMPARE + " systems — remove one first.");
        return;
      }
      state.compareIds.push(id);
      showToast("Pinned to comparator (" + state.compareIds.length + "/" + MAX_COMPARE + ").");
    }
    saveField("compare");
    renderAll();
  }

  function toggleSave(id) {
    const idx = state.savedIds.indexOf(id);
    if (idx >= 0) {
      state.savedIds.splice(idx, 1);
      showToast("Removed from reading list.");
    } else {
      state.savedIds.push(id);
      showToast("Saved to reading list.");
    }
    saveField("saved");
    renderAll();
  }

  function resetFilters() {
    state.axis = "all";
    state.q = "";
    Object.keys(state.facets).forEach((k) => {
      state.facets[k] = false;
    });
    renderAll();
  }

  function scrollSelectedRowIntoView() {
    const row = document.querySelector(
      '#entry-list .entry-row[data-id="' + state.selectedId + '"]'
    );
    if (row && typeof row.scrollIntoView === "function") {
      row.scrollIntoView({ block: "nearest" });
    }
  }

  function maybeScrollInspectorMobile() {
    if (window.matchMedia && window.matchMedia("(max-width: 1024px)").matches) {
      const panel = document.getElementById("detail-inspector");
      if (panel && typeof panel.scrollIntoView === "function") {
        panel.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  }

  function selectAtlasEntry(id, opts) {
    if (!entryById.has(id)) return;
    state.selectedId = id;
    renderAtlas();
    syncHashSilent();
    const entry = entryById.get(id);
    if (entry) announceSR("Selected " + entry.shortTitle);
    if (opts && opts.scrollRow) scrollSelectedRowIntoView();
    if (opts && opts.scrollMobile) maybeScrollInspectorMobile();
  }

  function renderAll() {
    applyTheme();
    updateCounts();
    renderTabs();
    renderAtlas();
    renderCompare();
    renderPlaybook();
    renderSaved();
    syncHashSilent();
  }

  /* -------------------- Event Delegation -------------------- */

  function bindEvents() {
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.view = btn.dataset.view;
        renderAll();
      });
    });

    const compareOpenAtlas = document.getElementById("compare-open-atlas-btn");
    if (compareOpenAtlas) {
      compareOpenAtlas.addEventListener("click", () => {
        state.view = "atlas";
        renderAll();
      });
    }

    document.getElementById("theme-toggle").addEventListener("click", () => {
      state.theme = state.theme === "dark" ? "light" : "dark";
      saveField("theme");
      applyTheme();
    });

    document.getElementById("share-view-btn").addEventListener("click", () => {
      copyShareLink("Copied shareable view link.");
    });

    const searchInput = document.getElementById("search-input");
    searchInput.addEventListener("input", (e) => {
      state.q = e.target.value;
      renderAtlas();
      syncHashSilent();
    });

    document.getElementById("sort-select").addEventListener("change", (e) => {
      state.sort = e.target.value;
      renderAtlas();
      syncHashSilent();
    });

    document.getElementById("axis-filters").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-axis]");
      if (!btn) return;
      state.axis = btn.dataset.axis;
      renderAtlas();
      syncHashSilent();
    });

    document.querySelectorAll(".toggle-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.facet;
        state.facets[key] = !state.facets[key];
        renderAtlas();
        syncHashSilent();
      });
    });

    document.getElementById("reset-filters-btn").addEventListener("click", resetFilters);
    document.getElementById("empty-reset-btn").addEventListener("click", resetFilters);

    const entryListEl = document.getElementById("entry-list");
    entryListEl.addEventListener("click", (e) => {
      const actionBtn = e.target.closest("[data-action]");
      if (actionBtn) {
        e.stopPropagation();
        const id = actionBtn.dataset.id;
        if (actionBtn.dataset.action === "compare") toggleCompare(id);
        if (actionBtn.dataset.action === "save") toggleSave(id);
        return;
      }
      const row = e.target.closest(".entry-row");
      if (row) {
        selectAtlasEntry(row.dataset.id, { scrollMobile: true });
      }
    });

    entryListEl.addEventListener("keydown", (e) => {
      if (e.target.closest("button")) return;
      if (e.key === "Enter" || e.key === " ") {
        const row = e.target.closest(".entry-row");
        if (row) {
          e.preventDefault();
          selectAtlasEntry(row.dataset.id, { scrollMobile: true });
        }
      }
    });

    document.getElementById("detail-inspector").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      if (btn.dataset.action === "back-to-list") {
        const row = document.querySelector(
          '#entry-list .entry-row[data-id="' + state.selectedId + '"]'
        );
        if (row) {
          row.scrollIntoView({ behavior: "smooth", block: "center" });
          row.focus({ preventScroll: true });
        }
        return;
      }
      const id = btn.dataset.id;
      const entry = entryById.get(id);
      if (!entry) return;
      if (btn.dataset.action === "compare") toggleCompare(id);
      if (btn.dataset.action === "save") toggleSave(id);
      if (btn.dataset.action === "cite") {
        copyText(formatEntryMarkdown(entry), "Copied Markdown citation.");
      }
    });

    document.getElementById("compare-presets").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-preset]");
      if (!btn) return;
      const preset = DATA.comparePresets.find((p) => p.id === btn.dataset.preset);
      if (!preset) return;
      state.compareIds = preset.ids.slice(0, MAX_COMPARE);
      saveField("compare");
      renderAll();
    });

    document.getElementById("compare-add-select").addEventListener("change", (e) => {
      const id = e.target.value;
      if (id && entryById.has(id) && !state.compareIds.includes(id)) {
        toggleCompare(id);
      }
      e.target.value = "";
    });

    document.getElementById("compare-clear-btn").addEventListener("click", () => {
      state.compareIds = [];
      saveField("compare");
      renderAll();
    });

    document.getElementById("compare-table-wrap").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-remove-compare]");
      if (!btn) return;
      toggleCompare(btn.dataset.removeCompare);
    });

    document.getElementById("reload-tier-tabs").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-tier]");
      if (!btn) return;
      state.activeTier = btn.dataset.tier;
      renderPlaybook();
      syncHashSilent();
    });

    document.getElementById("gate-checklist").addEventListener("change", (e) => {
      const cb = e.target.closest("[data-gate]");
      if (!cb) return;
      const gid = cb.dataset.gate;
      if (cb.checked) {
        if (!state.checkedGates.includes(gid)) state.checkedGates.push(gid);
      } else {
        state.checkedGates = state.checkedGates.filter((g) => g !== gid);
      }
      const row = cb.closest(".gate-row");
      if (row) row.classList.toggle("is-checked", cb.checked);
      updateGateMeter();
      saveField("gates");
      syncHashSilent();
    });

    document.getElementById("gates-check-all").addEventListener("click", () => {
      state.checkedGates = DATA.verificationGates.map((g) => g.id);
      saveField("gates");
      renderPlaybook();
      syncHashSilent();
    });

    document.getElementById("gates-reset").addEventListener("click", () => {
      state.checkedGates = [];
      saveField("gates");
      renderPlaybook();
      syncHashSilent();
    });

    document.getElementById("gates-copy-md").addEventListener("click", () => {
      const lines = [
        "### Inference Harness 6-Gate Anti-Reward-Hacking Audit (" +
          state.checkedGates.length +
          "/" +
          DATA.verificationGates.length +
          ")",
        ""
      ];
      DATA.verificationGates.forEach((g) => {
        const mark = state.checkedGates.includes(g.id) ? "x" : " ";
        lines.push("- [" + mark + "] **" + g.number + " — " + g.title + "**: " + g.description);
      });
      copyText(lines.join("\n"), "Copied 6-gate audit checklist as Markdown.");
    });

    document.getElementById("saved-list-wrap").addEventListener("click", (e) => {
      if (e.target.id === "goto-atlas-btn") {
        state.view = "atlas";
        renderAll();
        return;
      }
      const saveBtn = e.target.closest("[data-action='save']");
      if (saveBtn) {
        e.stopPropagation();
        toggleSave(saveBtn.dataset.id);
        return;
      }
      if (e.target.closest("a")) return;
      const row = e.target.closest("[data-open-saved]");
      if (row) {
        const targetId = row.dataset.openSaved;
        state.selectedId = targetId;
        state.view = "atlas";
        if (!getFilteredEntries().some((item) => item.id === targetId)) {
          state.axis = "all";
          state.q = "";
          VALID_FACETS.forEach((f) => {
            state.facets[f] = false;
          });
        }
        renderAll();
        scrollSelectedRowIntoView();
      }
    });

    const copySavedLinkBtn = document.getElementById("copy-saved-link-btn");
    if (copySavedLinkBtn) {
      copySavedLinkBtn.addEventListener("click", () => {
        if (!state.savedIds.length) {
          showToast("No saved papers to share yet.");
          return;
        }
        state.view = "saved";
        copyShareLink("Copied shareable reading list link.");
      });
    }

    document.getElementById("copy-saved-md-btn").addEventListener("click", () => {
      const savedEntries = state.savedIds.map((id) => entryById.get(id)).filter(Boolean);
      if (!savedEntries.length) {
        showToast("No saved papers to export yet.");
        return;
      }
      const md =
        "### Curated Inference Harness & GPU Kernel Reading List (Dec 2026)\n\n" +
        savedEntries.map(formatEntryMarkdown).join("\n");
      copyText(md, "Copied reading list as Markdown.");
    });

    document.getElementById("clear-saved-btn").addEventListener("click", () => {
      state.savedIds = [];
      saveField("saved");
      renderAll();
    });

    document.addEventListener("keydown", (e) => {
      const tag = (e.target && e.target.tagName) || "";
      const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

      if (e.key === "/" && !typing) {
        e.preventDefault();
        state.view = "atlas";
        renderTabs();
        searchInput.focus();
        return;
      }

      if (e.key === "Escape") {
        if (typing) {
          e.target.blur();
        } else if (hasActiveFilters()) {
          resetFilters();
        }
        return;
      }

      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;

      /* Match physical top-row Digit1..Digit7 so AZERTY works without Shift */
      const digitMatch = /^Digit([1-9])$/.exec(e.code || "");
      const axisNum = digitMatch
        ? Number(digitMatch[1])
        : e.key >= "1" && e.key <= "9"
          ? Number(e.key)
          : 0;
      if (axisNum >= 1 && axisNum <= DATA.axes.length) {
        const ax = DATA.axes[axisNum - 1];
        if (ax) {
          state.view = "atlas";
          state.axis = ax.id;
          renderAll();
        }
        return;
      }

      if (state.view === "atlas") {
        if (e.target && e.target.closest && e.target.closest("#detail-inspector")) {
          return;
        }
        const filtered = getFilteredEntries();
        if (!filtered.length) return;
        const focusedRow = e.target && e.target.closest ? e.target.closest(".entry-row") : null;
        const activeId = (focusedRow && focusedRow.dataset.id) || state.selectedId;
        const curIdx = filtered.findIndex((item) => item.id === state.selectedId);
        if (e.key === "j" || e.key === "ArrowDown") {
          e.preventDefault();
          const next = filtered[Math.min(filtered.length - 1, curIdx + 1)];
          if (next) selectAtlasEntry(next.id, { scrollRow: true });
        } else if (e.key === "k" || e.key === "ArrowUp") {
          e.preventDefault();
          const prev = filtered[Math.max(0, curIdx - 1)];
          if (prev) selectAtlasEntry(prev.id, { scrollRow: true });
        } else if (e.key === "s" && activeId) {
          toggleSave(activeId);
        } else if (e.key === "c" && activeId) {
          toggleCompare(activeId);
        }
      }
    });

    window.addEventListener("storage", (e) => {
      if (Object.values(STORAGE_KEYS).includes(e.key)) {
        loadLocal();
        renderAll();
      }
    });

    window.addEventListener("hashchange", () => {
      readHash();
      renderAll();
    });
  }

  loadLocal();
  readHash();
  bindEvents();
  renderAll();
})();
