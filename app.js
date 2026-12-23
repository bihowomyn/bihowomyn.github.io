/* ==========================================================================
   비호(庇護) · 페미사이드 사법감시 아카이브
   data/cases.json 을 읽어 현황·검색·분류 필터·사건 카드·재판 기록을 렌더링합니다.
   새 사건은 data/cases.json 의 cases 배열에 추가하면 자동으로 표시됩니다.
   ========================================================================== */
(function () {
  "use strict";

  var TYPES = {
    criminal: { label: "형사절차 진행" },
    survivor: { label: "젠더폭력 생존자 연대" },
    civil: { label: "민사 · 연대" }
  };

  var CHECK_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M5 12.6l4.2 4.2L19 7.2"/></svg>';

  var state = { cases: [], type: "all", query: "" };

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

  function caseType(c) { return TYPES[c.caseType] ? c.caseType : "criminal"; }

  /* ---------- 검색 인덱스 ---------- */
  function buildHaystack(c) {
    var s = c.suspect || {};
    var d = c.disclosure || {};
    var parts = [
      c.title, c.location, c.charges, c.stageLabel, c.phaseLabel,
      c.badge, c.caseNumberText,
      s.role, s.name, s.descriptor, s.age,
      d.status, d.dateText, d.note,
      (c.summary || []).join(" "),
      (c.timeline || []).map(function (t) {
        return [t.label, t.dateText, t.stateText, t.note].join(" ");
      }).join(" "),
      (c.sources || []).map(function (src) { return [src.outlet, src.title].join(" "); }).join(" ")
    ];
    if (c.trialRecord) {
      var tr = c.trialRecord;
      var court = tr.court || {};
      parts.push(tr.charges, court.courtName, court.panel, court.caseNumber, court.instance);
      (tr.hearings || []).forEach(function (h) { parts.push(h.kind, h.dateText, h.note); });
      (tr.materialFacts || []).forEach(function (m) { parts.push(m.label, m.text); });
      (tr.defense || []).forEach(function (x) { parts.push(x.point, x.text); });
      (tr.prosecution || []).forEach(function (x) { parts.push(x.stage, x.demand, x.note); });
      (tr.rulings || []).forEach(function (r) { parts.push(r.instance, r.result, (r.reasonSummary || []).join(" ")); });
      (tr.recordPoints || []).forEach(function (p) { parts.push(p.label, p.fact); });
      (tr.commentary || []).forEach(function (x) { parts.push(x.label, x.text); });
      (tr.sources || []).forEach(function (src) { parts.push(src.outlet, src.title); });
    }
    return parts.filter(Boolean).join(" ").toLowerCase().replace(/\s+/g, " ");
  }

  function normalizeQuery(q) {
    return String(q || "").trim().toLowerCase().replace(/\s+/g, " ");
  }

  function matchesQuery(c, q) {
    if (!q) return true;
    return q.split(" ").every(function (token) { return c._hay.indexOf(token) !== -1; });
  }

  /* ---------- 사건 카드 공통 ---------- */
  function metaCell(label, valueNode, extraNote) {
    var dd = el("dd", null, valueNode);
    if (extraNote) dd.appendChild(el("span", { class: "meta-note", text: extraNote }));
    return el("div", null, el("dt", { text: label }), dd);
  }

  function buildPersonFrag(suspect) {
    var frag = document.createDocumentFragment();
    if (suspect.name) {
      frag.appendChild(document.createTextNode(suspect.name));
      if (suspect.descriptor || suspect.age) frag.appendChild(el("span", { class: "person-sep", text: "·" }));
    }
    if (suspect.descriptor) {
      frag.appendChild(document.createTextNode(suspect.descriptor));
      if (suspect.age) frag.appendChild(el("span", { class: "person-sep", text: "·" }));
    }
    if (suspect.age) frag.appendChild(document.createTextNode(suspect.age));
    return frag;
  }

  function buildTimeline(c, progressLabel) {
    var ol = el("ol", { class: "timeline", "aria-label": c.title + " " + (progressLabel || "형사절차 진행") });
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

  /* ---------- 재판 기록(trialRecord) ---------- */
  function srcLine(sources) {
    if (!sources || !sources.length) return null;
    return el("p", { class: "trial-src", text: "출처 · " + sources.join(" · ") });
  }

  function trialSection(title, bodyChildren, extraClass, opts) {
    var h = el("h4", { class: "trial-h" }, title);
    if (opts && opts.opinion) h.appendChild(el("span", { class: "opinion-tag", text: "의견" }));
    return el("section", { class: "trial-section " + (extraClass || "") }, h, bodyChildren);
  }

  function buildBasicInfo(tr) {
    var court = tr.court || {};
    var dl = el("dl", { class: "trial-facts" });
    function row(label, value, note) {
      var dd = el("dd", null, value || "미확인");
      if (note) dd.appendChild(el("span", { class: "meta-note", text: note }));
      dl.appendChild(el("div", null, el("dt", { text: label }), dd));
    }
    row("심급", court.instance);
    row("법원·재판부", [court.courtName, court.panel].filter(Boolean).join(" "));
    row("재판장", court.presidingJudge || "미확인");
    row("사건번호", court.caseNumber || "비공개", court.caseNumberNote || "");
    row("심리 상태", court.status || "미확인");
    row("주요 혐의", tr.charges || "미확인");
    return trialSection("재판 기본정보", dl, "trial-basic");
  }

  function buildNextHearing(nh) {
    var box = el("div", { class: "trial-next" },
      el("strong", { class: "trial-next-date", text: nh.dateText || nh.date || "미정" }),
      el("span", { class: "trial-next-kind", text: nh.kind || "다음 기일" }),
      nh.place ? el("p", { class: "trial-next-place", text: nh.place }) : null,
      nh.note ? el("p", { class: "trial-next-note", text: nh.note }) : null
    );
    return trialSection("다음 기일", box, "trial-next-section");
  }

  function buildHearings(hearings) {
    var ol = el("ol", { class: "trial-hearings" });
    (hearings || []).forEach(function (h) {
      var head = el("div", { class: "trial-hearing-head" },
        el("span", { class: "trial-hearing-date", text: h.dateText || h.date || "미정" }),
        el("span", { class: "trial-hearing-kind", text: h.kind || "" }),
        el("span", { class: "trial-hearing-status" + (h.status === "예정" ? " is-upcoming" : ""), text: h.status || "" })
      );
      var li = el("li", { class: "trial-hearing" }, head);
      if (h.note) li.appendChild(el("p", { class: "trial-hearing-note", text: h.note }));
      var sl = srcLine(h.sources);
      if (sl) li.appendChild(sl);
      ol.appendChild(li);
    });
    return trialSection("주요 기일·경과", ol, "trial-hearings-section");
  }

  function buildMaterialFacts(facts) {
    var wrap = el("div", { class: "trial-items" });
    (facts || []).forEach(function (m) {
      var head = el("div", { class: "trial-item-head" },
        el("span", { class: "trial-item-label", text: m.label || "사실" }),
        m.basis ? el("span", { class: "basis-tag", text: m.basis }) : null
      );
      var item = el("div", { class: "trial-item" }, head,
        m.text ? el("p", { class: "trial-item-text", text: m.text }) : null
      );
      var sl = srcLine(m.sources);
      if (sl) item.appendChild(sl);
      wrap.appendChild(item);
    });
    return trialSection("핵심 사실", wrap, "trial-material-section");
  }

  function buildDefense(defense) {
    var wrap = el("div", { class: "trial-items" });
    (defense || []).forEach(function (d) {
      var head = el("div", { class: "trial-item-head" },
        el("span", { class: "trial-item-label", text: d.point || "주장" }),
        d.attribution ? el("span", { class: "party-tag", text: d.attribution }) : null
      );
      var item = el("div", { class: "trial-item" }, head);
      if (d.stage) item.appendChild(el("p", { class: "trial-item-sub", text: d.stage }));
      if (d.text) item.appendChild(el("p", { class: "trial-item-text", text: d.text }));
      var sl = srcLine(d.sources);
      if (sl) item.appendChild(sl);
      wrap.appendChild(item);
    });
    return trialSection("공방 — 피고인·변호인 주장", wrap, "trial-defense-section");
  }

  function buildProsecution(pros, statusNote) {
    var wrap = el("div", { class: "trial-items" });
    if (!pros || !pros.length) {
      wrap.appendChild(el("p", { class: "trial-empty-note", text: statusNote || "공개 보도로 확인된 구형 기록이 없습니다." }));
    } else {
      pros.forEach(function (p) {
        var head = el("div", { class: "trial-item-head" },
          el("span", { class: "trial-item-label", text: p.stage || "구형" }),
          p.demand ? el("span", { class: "demand-tag", text: p.demand }) : null
        );
        var item = el("div", { class: "trial-item" }, head);
        if (p.date) item.appendChild(el("p", { class: "trial-item-sub", text: p.date }));
        if (p.note) item.appendChild(el("p", { class: "trial-item-text", text: p.note }));
        var sl = srcLine(p.sources);
        if (sl) item.appendChild(sl);
        wrap.appendChild(item);
      });
      if (statusNote) wrap.appendChild(el("p", { class: "trial-empty-note", text: statusNote }));
    }
    return trialSection("구형 — 공소청·검찰", wrap, "trial-prosecution-section");
  }

  function factorList(title, arr) {
    if (!arr || !arr.length) return null;
    var ul = el("ul", { class: "trial-factors" });
    arr.forEach(function (x) { ul.appendChild(el("li", { text: x })); });
    return el("div", { class: "trial-factor-group" }, el("span", { class: "trial-factor-title", text: title }), ul);
  }

  function buildRulings(rulings, statusNote) {
    var wrap = el("div", { class: "trial-items" });
    if (!rulings || !rulings.length) {
      wrap.appendChild(el("p", { class: "trial-empty-note", text: statusNote || "공개 보도로 확인된 판결이 아직 없습니다." }));
    } else {
      rulings.forEach(function (r) {
        var head = el("div", { class: "trial-item-head" },
          el("span", { class: "trial-item-label", text: (r.instance || "판결") + (r.dateText ? " · " + r.dateText : "") }),
          r.date ? el("span", { class: "party-tag", text: r.date }) : null
        );
        var item = el("div", { class: "trial-item trial-ruling" }, head);
        if (r.court) item.appendChild(el("p", { class: "trial-item-sub", text: r.court }));
        if (r.result) item.appendChild(el("p", { class: "trial-ruling-result", text: r.result }));
        var ag = factorList("불리한 양형 사정", r.aggravating);
        var mi = factorList("유리한 양형 사정", r.mitigating);
        if (ag) item.appendChild(ag);
        if (mi) item.appendChild(mi);
        if (r.reasonSummary && r.reasonSummary.length) {
          var ul = el("ul", { class: "trial-reason-list" });
          r.reasonSummary.forEach(function (x) { ul.appendChild(el("li", { text: x })); });
          item.appendChild(el("div", { class: "trial-factor-group" },
            el("span", { class: "trial-factor-title", text: "법원 판단 요지" }), ul));
        }
        var sl = srcLine(r.sources);
        if (sl) item.appendChild(sl);
        wrap.appendChild(item);
      });
      if (statusNote) wrap.appendChild(el("p", { class: "trial-empty-note", text: statusNote }));
    }
    return trialSection("판결 — 심급별", wrap, "trial-rulings-section");
  }

  function buildRecordPoints(points) {
    var wrap = el("div", { class: "trial-items" });
    (points || []).forEach(function (p) {
      var item = el("div", { class: "trial-item" },
        el("div", { class: "trial-item-head" }, el("span", { class: "trial-item-label", text: p.label || "기록" })),
        p.fact ? el("p", { class: "trial-item-text", text: p.fact }) : null
      );
      var sl = srcLine(p.sources);
      if (sl) item.appendChild(sl);
      wrap.appendChild(item);
    });
    return trialSection("기록 포인트", wrap, "trial-points-section");
  }

  function buildCommentary(commentary) {
    var wrap = el("div", { class: "trial-items trial-opinion-items" });
    (commentary || []).forEach(function (x) {
      wrap.appendChild(el("div", { class: "trial-item" },
        el("div", { class: "trial-item-head" }, el("span", { class: "trial-item-label", text: x.label || "의견" })),
        el("p", { class: "trial-item-text", text: x.text || "" })
      ));
    });
    return trialSection("사법감시 관점", wrap, "trial-opinion-section", { opinion: true });
  }

  function buildPolicy(items) {
    var ul = el("ul", { class: "trial-policy-list" });
    (items || []).forEach(function (x) { ul.appendChild(el("li", { text: x })); });
    return trialSection("제도·정책 시사점", ul, "trial-opinion-section", { opinion: true });
  }

  function buildTrialSources(sources) {
    var wrap = el("div", { class: "trial-source-list" });
    (sources || []).forEach(function (src) {
      wrap.appendChild(el("a", {
        href: src.url, target: "_blank", rel: "noopener noreferrer",
        title: src.title || src.outlet,
        "aria-label": (src.outlet || "보도") + " " + (src.date || "") + " " + (src.title || "") + " (새 창)"
      }, (src.outlet || "보도") + (src.date ? " " + src.date : "") + " ↗"));
    });
    return trialSection("재판 기록 출처", wrap, "trial-sources-section");
  }

  function buildTrialRecord(c) {
    var tr = c.trialRecord;
    var body = el("div", { class: "trial-body" });

    body.appendChild(buildBasicInfo(tr));
    if (tr.nextHearing) body.appendChild(buildNextHearing(tr.nextHearing));
    if (tr.hearings && tr.hearings.length) body.appendChild(buildHearings(tr.hearings));
    if (tr.materialFacts && tr.materialFacts.length) body.appendChild(buildMaterialFacts(tr.materialFacts));
    if (tr.defense && tr.defense.length) body.appendChild(buildDefense(tr.defense));
    if ((tr.prosecution && tr.prosecution.length) || tr.prosecutionStatusNote) {
      body.appendChild(buildProsecution(tr.prosecution, tr.prosecutionStatusNote));
    }
    if ((tr.rulings && tr.rulings.length) || tr.rulingsStatusNote) {
      body.appendChild(buildRulings(tr.rulings, tr.rulingsStatusNote));
    }
    if (tr.recordPoints && tr.recordPoints.length) body.appendChild(buildRecordPoints(tr.recordPoints));
    if (tr.commentary && tr.commentary.length) body.appendChild(buildCommentary(tr.commentary));
    if (tr.policyImplications && tr.policyImplications.length) body.appendChild(buildPolicy(tr.policyImplications));
    if (tr.sources && tr.sources.length) body.appendChild(buildTrialSources(tr.sources));
    if (tr.verifiedText) body.appendChild(el("p", { class: "trial-verified", text: "재판 기록 확인 · " + tr.verifiedText }));

    var summary = el("summary", { class: "trial-summary" },
      el("span", { class: "trial-badge", text: "재판 기록" }),
      el("span", { class: "trial-summary-text", text: "법원·재판부 · 주요 기일 · 핵심 쟁점 · 구형/양형 · 사법감시 관점(의견)" }),
      el("span", { class: "trial-chevron", "aria-hidden": "true", text: "▾" })
    );

    return el("details", { class: "trial-record", id: "trial-" + pad2(c.caseNumber || 0) }, summary, body);
  }

  function buildCard(c, index) {
    var type = caseType(c);
    var suspect = c.suspect || {};
    var disclosure = c.disclosure || {};
    var num = c.caseNumber || (index + 1);
    var numText = c.caseNumberText || ("#" + pad2(num));

    /* 상단: 분류 배지 + 단계 설명 + 사건번호(과거순 번호) */
    var topLeft = el("div", { class: "case-top-left" },
      el("span", { class: "phase-badge" }, el("i", { "aria-hidden": "true" }), TYPES[type].label)
    );
    if (type === "civil") topLeft.appendChild(el("span", { class: "stage-tag", text: c.statusLabel || "소송 진행" }));
    topLeft.appendChild(el("span", { class: "case-stage", text: c.stageLabel || "" }));

    var top = el("div", { class: "case-top" },
      topLeft,
      el("span", { class: "case-index", text: numText })
    );

    var title = el("h3", { class: "case-title", id: "case-title-" + pad2(num), text: c.title });

    /* 신상공개 값 */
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

    var meta;
    if (type === "civil") {
      /* 민사: ‘피의자 신상공개’ 대신 ‘당사자 정보’만 표시 */
      meta = el("dl", { class: "case-meta meta-2" },
        metaCell("사건일자", c.incidentDateText || c.incidentDate || "미정"),
        metaCell("당사자 정보", buildPersonFrag(suspect), suspect.note || "")
      );
    } else if (type === "survivor") {
      /* 생존자 연대: 카드 주체는 생존자, 법적 지위는 보조 표기 */
      meta = el("dl", { class: "case-meta meta-4" },
        metaCell("사건일자", c.incidentDateText || c.incidentDate || "미정"),
        metaCell("신상공개", disclosureValue, disclosureNote),
        metaCell((suspect.role || "생존자") + " 정보", buildPersonFrag(suspect), suspect.note || ""),
        metaCell("법적 지위", c.legalStatus || "피고인(공판 절차상)")
      );
    } else {
      meta = el("dl", { class: "case-meta" },
        metaCell("사건일자", c.incidentDateText || c.incidentDate || "미정"),
        metaCell("피의자 신상공개", disclosureValue, disclosureNote),
        metaCell((suspect.role || "피의자") + " 정보", buildPersonFrag(suspect), suspect.note || "")
      );
    }

    /* 사건요약 */
    var summaryList = el("ul", { class: "summary-list" });
    (c.summary || []).forEach(function (line) {
      summaryList.appendChild(el("li", { text: line }));
    });
    var summaryBlock = el("section", { class: "case-block", "aria-label": "사건요약" },
      el("h4", { class: "block-title", text: "사건요약" }),
      summaryList
    );

    /* 형사절차 진행 (민사 사건은 소송 진행) */
    var progressLabel = type === "civil" ? "소송 진행" : "형사절차 진행";
    var timelineBlock = el("section", { class: "case-block", "aria-label": progressLabel },
      el("h4", { class: "block-title", text: progressLabel }),
      buildTimeline(c, progressLabel)
    );

    /* 재판 기록 (접기, 기본 접힘) */
    var trialBlock = c.trialRecord ? buildTrialRecord(c) : null;

    /* 하단: 출처 + 최종 확인 */
    var foot = el("footer", { class: "case-foot" },
      buildSources(c),
      el("span", { class: "verified", text: "최종 확인 " + (c.verifiedText || c.verifiedAt || "") })
    );

    var card = el("article", {
      class: "case-card phase--" + (c.phase || "investigation") + " type--" + type,
      "aria-labelledby": "case-title-" + pad2(num),
      style: "animation-delay:" + Math.min(index, 6) * 45 + "ms"
    }, top, title, meta, summaryBlock, timelineBlock, trialBlock, foot);

    return card;
  }

  /* ---------- 렌더 ---------- */
  function renderStats() {
    var counts = { total: state.cases.length, criminal: 0, survivor: 0, civil: 0 };
    state.cases.forEach(function (c) {
      var t = caseType(c);
      counts[t] += 1;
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
      var typeOk = state.type === "all" || caseType(c) === state.type;
      return typeOk && matchesQuery(c, q);
    });

    var list = els.list;
    list.replaceChildren();
    filtered.forEach(function (c, i) { list.appendChild(buildCard(c, i)); });

    els.empty.hidden = filtered.length > 0;

    var line = filtered.length + "건";
    if (state.type !== "all") line += " · " + TYPES[state.type].label;
    if (q) line += " · 검색어 ‘" + state.query.trim() + "’";
    line += " · 최신 사건순";
    if (state.type === "all" && !q) line = "전체 " + line;
    els.resultLine.textContent = line;
  }

  function setType(type) {
    state.type = type;
    $$(".filter").forEach(function (btn) {
      var active = btn.dataset.type === type;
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
    setType("all");
    els.searchInput.focus();
  }

  function bindEvents() {
    $$(".filter").forEach(function (btn) {
      btn.addEventListener("click", function () { setType(btn.dataset.type); });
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
          var na = Number(a.caseNumber) || 0;
          var nb = Number(b.caseNumber) || 0;
          if (na && nb && na !== nb) return nb - na;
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
