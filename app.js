/* ==========================================================================
   비호(庇護) · 페미사이드 사법감시 아카이브
   data/cases.json 을 읽어 현황·검색·단계 필터·사건 카드를 렌더링합니다.
   새 사건은 data/cases.json 의 cases 배열에 추가하면 자동으로 표시됩니다.
   ========================================================================== */
(function () {
  "use strict";

  var PHASES = {
    investigation: { label: "수사중" },
    trial: { label: "재판중" },
    sentenced: { label: "선고" }
  };

  var CHECK_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M5 12.6l4.2 4.2L19 7.2"/></svg>';

  var state = { cases: [], phase: "all", query: "" };

  var els = {};

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        var val = attrs[key];
        if (val === null || val === undefined || val === false) return;
        if (key === "class") node.className = val;
        else if (key === "text") node.textContent = val;
        else if (key === "html") node.innerHTML = val;
        else if (key === "dataset") {
          Object.keys(val).forEach(function (dk) { node.dataset[dk] = val[dk]; });
        } else if (val === true) node.setAttribute(key, "");
        else node.setAttribute(key, val);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) {
        child.forEach(function (c) { if (c !== null && c !== undefined) node.appendChild(c); });
      } else if (typeof child === "string" || typeof child === "number") {
        node.appendChild(document.createTextNode(String(child)));
      } else {
        node.appendChild(child);
      }
    }
    return node;
  }

  function pad2(n) { return n < 10 ? "0" + n : String(n); }

  /* ---------- 검색 인덱스 ---------- */
  function buildHaystack(c) {
    var s = c.suspect || {};
    var d = c.disclosure || {};
    var parts = [
      c.title, c.location, c.charges, c.stageLabel, c.phaseLabel,
      s.role, s.name, s.descriptor, s.age,
      d.status, d.dateText, d.note,
      (c.summary || []).join(" "),
      (c.timeline || []).map(function (t) {
        return [t.label, t.dateText, t.stateText, t.note].join(" ");
      }).join(" "),
      (c.sources || []).map(function (src) { return [src.outlet, src.title].join(" "); }).join(" ")
    ];
    return parts.filter(Boolean).join(" ").toLowerCase().replace(/\s+/g, " ");
  }

  function normalizeQuery(q) {
    return String(q || "").trim().toLowerCase().replace(/\s+/g, " ");
  }

  function matchesQuery(c, q) {
    if (!q) return true;
    return q.split(" ").every(function (token) { return c._hay.indexOf(token) !== -1; });
  }

  /* ---------- 사건 카드 ---------- */
  function metaCell(label, valueNode, extraNote) {
    var dd = el("dd", null, valueNode);
    if (extraNote) dd.appendChild(el("span", { class: "meta-note", text: extraNote }));
    return el("div", null, el("dt", { text: label }), dd);
  }

  function buildTimeline(c) {
    var ol = el("ol", { class: "timeline", "aria-label": c.title + " 형사절차 진행" });
    (c.timeline || []).forEach(function (step) {
      var isDone = step.state === "done";
      var marker = el("span", { class: "step-marker", "aria-hidden": "true", html: isDone ? CHECK_SVG : null });

      var head = el("div", { class: "step-head" },
        el("span", { class: "step-label", text: step.label }),
        el("span", { class: "step-state", text: isDone ? "완료" : (step.stateText || "예정") })
      );

      var dateNode;
      if (step.date) {
        dateNode = el("time", { class: "step-date", datetime: step.date, text: step.dateText || step.date });
      } else {
        dateNode = el("span", { class: "step-date", text: step.dateText || "미정" });
      }
      head.appendChild(dateNode);

      var body = el("div", { class: "step-body" }, head);
      if (step.note) body.appendChild(el("p", { class: "step-note", text: step.note }));

      ol.appendChild(el("li", { class: "timeline-step " + (isDone ? "is-done" : "is-pending") }, marker, body));
    });
    return ol;
  }

  function buildSources(c) {
    var wrap = el("div", { class: "source-list" }, el("span", { class: "source-list-label", text: "근거 보도" }));
    var sources = c.sources || [];
    if (!sources.length) {
      wrap.appendChild(el("span", { text: "공개 보도 확인 중" }));
      return wrap;
    }
    sources.forEach(function (src, i) {
      if (i > 0) wrap.appendChild(el("span", { class: "source-sep", "aria-hidden": "true", text: "·" }));
      wrap.appendChild(el("a", {
        href: src.url,
        target: "_blank",
        rel: "noopener noreferrer",
        title: src.title || src.outlet,
        "aria-label": (src.outlet || "보도") + " " + (src.date || "") + " " + (src.title || "") + " (새 창)"
      }, (src.outlet || "보도") + (src.date ? " " + src.date : "") + " ↗"));
    });
    return wrap;
  }

  function buildCard(c, index) {
    var phase = PHASES[c.phase] ? c.phase : "investigation";
    var suspect = c.suspect || {};
    var disclosure = c.disclosure || {};
    var role = suspect.role || "피의자";

    /* 상단: 단계 배지 + 단계 설명 + 기록 번호 */
    var badge = el("span", { class: "phase-badge" }, el("i", { "aria-hidden": "true" }), PHASES[phase].label);
    var top = el("div", { class: "case-top" },
      el("div", { class: "case-top-left" }, badge, el("span", { class: "case-stage", text: c.stageLabel || "" })),
      el("span", { class: "case-index", text: "기록 " + pad2(index + 1) })
    );

    var title = el("h3", { class: "case-title", id: "case-title-" + pad2(index + 1), text: c.title });

    /* 피의자/피고인 정보 */
    var personFrag = document.createDocumentFragment();
    if (suspect.name) {
      personFrag.appendChild(document.createTextNode(suspect.name));
      if (suspect.descriptor || suspect.age) personFrag.appendChild(el("span", { class: "person-sep", text: "·" }));
    }
    if (suspect.descriptor) {
      personFrag.appendChild(document.createTextNode(suspect.descriptor));
      if (suspect.age) personFrag.appendChild(el("span", { class: "person-sep", text: "·" }));
    }
    if (suspect.age) personFrag.appendChild(document.createTextNode(suspect.age));

    /* 신상공개 */
    var disclosureValue, disclosureNote;
    if (disclosure.status === "공개" && disclosure.dateText) {
      disclosureValue = disclosure.dateText;
      disclosureNote = disclosure.note || "";
    } else if (disclosure.status === "비공개" || disclosure.status === "없음") {
      disclosureValue = "없음(비공개)";
      disclosureNote = disclosure.note || "";
    } else {
      disclosureValue = "확인 중";
      disclosureNote = disclosure.note || "공개 여부·날짜 확인 중";
    }

    var meta = el("dl", { class: "case-meta" },
      metaCell("사건일자", c.incidentDateText || c.incidentDate || "미정"),
      metaCell("피의자 신상공개", disclosureValue, disclosureNote),
      metaCell(role + " 정보", personFrag, suspect.note || "")
    );

    /* 사건요약 */
    var summaryList = el("ul", { class: "summary-list" });
    (c.summary || []).forEach(function (line) {
      summaryList.appendChild(el("li", { text: line }));
    });
    var summaryBlock = el("section", { class: "case-block", "aria-label": "사건요약" },
      el("h4", { class: "block-title", text: "사건요약" }),
      summaryList
    );

    /* 형사절차 진행 */
    var timelineBlock = el("section", { class: "case-block", "aria-label": "형사절차 진행" },
      el("h4", { class: "block-title", text: "형사절차 진행" }),
      buildTimeline(c)
    );

    /* 하단: 출처 + 최종 확인 */
    var foot = el("footer", { class: "case-foot" },
      buildSources(c),
      el("span", { class: "verified", text: "최종 확인 " + (c.verifiedText || c.verifiedAt || "") })
    );

    var card = el("article", {
      class: "case-card phase--" + phase,
      "aria-labelledby": "case-title-" + pad2(index + 1),
      style: "animation-delay:" + Math.min(index, 6) * 45 + "ms"
    }, top, title, meta, summaryBlock, timelineBlock, foot);

    return card;
  }

  /* ---------- 렌더 ---------- */
  function renderStats() {
    var counts = { total: state.cases.length, investigation: 0, trial: 0, sentenced: 0 };
    state.cases.forEach(function (c) {
      if (counts[c.phase] !== undefined && c.phase !== "total") counts[c.phase] += 1;
    });
    Object.keys(counts).forEach(function (key) {
      var statEl = $('[data-stat="' + key + '"]');
      if (statEl) statEl.textContent = String(counts[key]);
      var countEl = $('[data-count="' + key + '"]');
      if (countEl) countEl.textContent = String(counts[key]);
    });
    var allCountEl = $('[data-count="all"]');
    if (allCountEl) allCountEl.textContent = String(counts.total);
  }

  function render() {
    var q = normalizeQuery(state.query);
    var filtered = state.cases.filter(function (c) {
      var phaseOk = state.phase === "all" || c.phase === state.phase;
      return phaseOk && matchesQuery(c, q);
    });

    var list = els.list;
    list.replaceChildren();
    filtered.forEach(function (c, i) { list.appendChild(buildCard(c, i)); });

    els.empty.hidden = filtered.length > 0;

    var line = filtered.length + "건";
    if (state.phase !== "all") line += " · " + PHASES[state.phase].label;
    if (q) line += " · 검색어 ‘" + state.query.trim() + "’";
    line += " · 최신 사건순";
    if (state.phase === "all" && !q) line = "전체 " + line;
    els.resultLine.textContent = line;
  }

  function setPhase(phase) {
    state.phase = phase;
    $$(".filter").forEach(function (btn) {
      var active = btn.dataset.phase === phase;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
    render();
  }

  function setQuery(value) {
    state.query = value;
    els.searchClear.hidden = !value;
    render();
  }

  function resetAll() {
    els.searchInput.value = "";
    els.searchClear.hidden = true;
    state.query = "";
    setPhase("all");
    els.searchInput.focus();
  }

  function bindEvents() {
    $$(".filter").forEach(function (btn) {
      btn.addEventListener("click", function () { setPhase(btn.dataset.phase); });
    });

    els.searchInput.addEventListener("input", function () { setQuery(els.searchInput.value); });

    els.searchInput.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") {
        els.searchInput.value = "";
        setQuery("");
      }
    });

    els.searchClear.addEventListener("click", function () {
      els.searchInput.value = "";
      setQuery("");
      els.searchInput.focus();
    });

    els.resetFilters.addEventListener("click", resetAll);
  }

  function showLoadError(message) {
    els.resultLine.textContent = "사건 데이터를 불러오지 못했습니다.";
    els.empty.hidden = false;
    var title = $(".empty-title", els.empty);
    var desc = $(".empty-desc", els.empty);
    if (title) title.textContent = "사건 데이터를 불러오지 못했습니다.";
    if (desc) desc.textContent = message || "잠시 후 페이지를 새로고침해 주세요.";
    els.resetFilters.hidden = true;
  }

  function init() {
    els.list = $("#case-list");
    els.empty = $("#empty-state");
    els.resultLine = $("#result-line");
    els.searchInput = $("#search-input");
    els.searchClear = $("#search-clear");
    els.resetFilters = $("#reset-filters");
    els.updatedDate = $("#updated-date");

    bindEvents();

    fetch("data/cases.json", { cache: "no-store" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (data) {
        var cases = Array.isArray(data.cases) ? data.cases.slice() : [];
        cases.sort(function (a, b) {
          return String(b.incidentDate || "").localeCompare(String(a.incidentDate || ""));
        });
        cases.forEach(function (c) { c._hay = buildHaystack(c); });
        state.cases = cases;

        if (data.meta && data.meta.updatedAt && els.updatedDate) {
          els.updatedDate.setAttribute("datetime", data.meta.updatedAt);
          els.updatedDate.textContent = data.meta.updatedText || data.meta.updatedAt;
        }

        renderStats();
        render();
        document.documentElement.dataset.archiveReady = "1";
      })
      .catch(function (err) {
        showLoadError("데이터 파일(data/cases.json)을 읽지 못했습니다. (" + err.message + ")");
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
