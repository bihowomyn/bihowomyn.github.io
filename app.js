/* ==========================================================================
   비호(庇護) : 비혼호남여성모임 · 사법감시 아카이브
   data/cases.json 을 읽어 현황·검색·분류 필터·사건 카드·재판 기록을 렌더링합니다.
   새 사건은 data/cases.json 의 cases 배열에 추가하면 자동으로 표시됩니다.
   ========================================================================== */
(function () {
  "use strict";

  var TYPES = {
    criminal: { label: "가해사건(형사)" },
    survivor: { label: "젠더폭력 생존자 연대" },
    civil: { label: "민사 · 연대" }
  };

  var STAGES = {
    investigation: { label: "수사 중" },
    trial: { label: "재판 중" },
    sentenced: { label: "선고(확정 전)" },
    confirmed: { label: "최종 확정" }
  };
  var STAGE_KEYS = ["investigation", "trial", "sentenced", "confirmed"];
  /* [심플 시안 2026-12-26] 요약 스트립 '진행 중' 전용 필터 라벨(수사 중 + 재판 중) */
  STAGES.ongoing = { label: "진행 중" };

  /* [표시용] 접힌 카드 한 줄 요약만 간추린 문구 — 원문(c.stageLabel)·펼친 카드·data/cases.json 은 그대로 둡니다.
     · #47: 같은 모양의 '증인신문(2026. …)' 이 두 번 반복되던 줄을 한 줄로 정리
     · #50: #49('혐의 인정')와 나란히 '혐의 부인'이 줄 앞쪽에 바로 보이도록 */
  var ONE_LINE_DISPLAY = {
    "47": "1심 재판 중 · 증인신문(11.11·12.1)·피고인신문(12.22) 예정",
    "50": "1심 재판 중 · 혐의 부인 · 첫 공판(2026. 9. 16.)"
  };

  var YEARS = ["2026", "2025", "2024", "pre2023", "unknown"];
  var YEAR_LABELS = { "2026": "2026", "2025": "2025", "2024": "2024", "pre2023": "~2023", "unknown": "연도 미상" };

  /* 지역(사건이 일어난 곳) — cases.json 의 region 필드와 일치. 6권역 가나다순 */
  var REGIONS = ["강원권", "수도권", "영남권", "제주권", "충청권", "호남권"];
  var REGION_LABELS = {
    "강원권": "강원권",
    "수도권": "수도권",
    "영남권": "영남권",
    "제주권": "제주권",
    "충청권": "충청권",
    "호남권": "호남권"
  };

  /* 범죄유형 — 복수 태그 배열(cases.json 의 crimeTypes). 범죄 성격 중심 10종
     (가해자-피해자 관계는 유형별 집계의 관계 기준 분류로 따로 표시) */
  var CRIME_TYPES = [
    "교제폭력",
    "가정폭력",
    "스토킹",
    "성폭력",
    "디지털 성폭력",
    "권력형·직장 성폭력",
    "여성혐오·여성 표적 폭력",
    "살인·살인미수",
    "폭행·상해",
    "국가·기관 책임(민사)"
  ];

  /* 연대 기록 유형 — data/solidarity.json 의 types 와 일치 */
  var SOL_TYPES = [
    { key: "hearing", label: "재판 방청", unit: "회" },
    { key: "press", label: "기자회견/성명", unit: "회" },
    { key: "petition", label: "탄원/서명", unit: "건" },
    { key: "rally", label: "집회/캠페인", unit: "건" },
    { key: "visit", label: "면회/간담회/기타", unit: "건" }
  ];
  var SOL_TYPE_LABELS = {};
  SOL_TYPES.forEach(function (t) { SOL_TYPE_LABELS[t.key] = t.label; });

  var SIDO_SHORT = {
    "서울특별시": "서울", "부산광역시": "부산", "대구광역시": "대구", "인천광역시": "인천",
    "광주광역시": "광주", "대전광역시": "대전", "울산광역시": "울산", "세종특별자치시": "세종",
    "경기도": "경기", "강원특별자치도": "강원", "충청북도": "충북", "충청남도": "충남",
    "전북특별자치도": "전북", "전남광주통합특별시": "전남광주", "전라남도": "전남", "전남": "전남",
    "경상북도": "경북", "경상남도": "경남", "제주특별자치도": "제주"
  };

  var CHECK_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M5 12.6l4.2 4.2L19 7.2"/></svg>';

  var CHEVRON_SVG =
    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" ' +
    'stroke-linecap="round" stroke-linejoin="round" focusable="false" aria-hidden="true">' +
    '<path d="M6 9l6 6 6-6"/></svg>';

  var state = {
    cases: [], type: "all", stage: "all", year: "all", region: "all", crimeType: "all", query: "",
    metric: "all", meta: {},
    view: "cases",
    solidarity: [], solYear: "all", solType: "all", solCase: null, solFailed: false,
    preFounding: null,
    policyKind: "all", policyTarget: "all"
  };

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

  function stageOf(c) {
    if (caseType(c) !== "criminal") return null;
    return STAGES[c.processStage] ? c.processStage : null;
  }

  /* [심플 시안 2026-12-26] 형사 과정 필터값 일치 여부 — 'ongoing'은 수사 중 + 재판 중 */
  function stageMatches(c, want) {
    if (want === "ongoing") {
      var s0 = stageOf(c);
      return s0 === "investigation" || s0 === "trial";
    }
    return stageOf(c) === want;
  }

  function yearOf(c) {
    if (c.incidentYear === null || c.incidentYear === undefined || c.incidentYear === "") return "unknown";
    var y = Number(c.incidentYear);
    if (!isFinite(y)) return "unknown";
    if (y >= 2026) return "2026";
    if (y === 2025) return "2025";
    if (y === 2024) return "2024";
    return "pre2023";
  }

  function regionOf(c) {
    return REGIONS.indexOf(c.region) !== -1 ? c.region : "";
  }

  function crimeTypesOf(c) {
    return Array.isArray(c.crimeTypes) ? c.crimeTypes : [];
  }

  function yearSectionTitle(bucket, count) {
    if (bucket === "unknown") return "발생일 미상 (" + count + "건)";
    if (bucket === "pre2023") return "2023년 이전 발생 사건 (" + count + "건)";
    return bucket + "년 발생 사건 (" + count + "건)";
  }

  function shortRegion(c) {
    var loc = String(c.location || "").trim();
    if (!loc) return "";
    if (caseType(c) === "civil") {
      var court = loc.split("/")[0].trim().split(/\s+/)[0];
      return court.replace("지방법원", "지법").replace("고등법원", "고법");
    }
    var parts = loc.split(/\s+/);
    var sido = SIDO_SHORT[parts[0]] || parts[0].replace(/(특별자치시|특별자치도|특별시|광역시|도)$/, "");
    var second = parts.length > 1 ? parts[1].replace(/^\(/, "") : "";
    if (second && /(시|군|구)$/.test(second)) return sido + " " + second;
    return sido;
  }

  function todayKST() {
    try {
      return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" });
    } catch (e) {
      var d = new Date();
      return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
    }
  }

  function compactDate(iso) {
    return String(iso || "").slice(0, 10).replace(/-/g, ".");
  }

  /* 재판·선고 기일이 아닌 타임라인 항목(방송 예고 등)은 다가오는 기일 집계에서 뺍니다.
     카드 안 타임라인 줄 자체는 그대로 보입니다. */
  function isHearingTimelineItem(t) {
    if (!t) return false;
    if (t.nonHearing === true) return false;
    if (t.kind === "broadcast") return false;
    if (/방송/.test(t.label || "")) return false;
    return true;
  }

  function getNextHearing(c) {
    var today = todayKST();
    var tr = c.trialRecord || {};
    if (tr.nextHearing && tr.nextHearing.date && tr.nextHearing.date >= today) {
      return { date: tr.nextHearing.date, kind: tr.nextHearing.kind || "다음 기일" };
    }
    var upcoming = (c.timeline || []).filter(function (t) {
      return isHearingTimelineItem(t) && t.state !== "done" && t.state !== "unconfirmed" && t.date && t.date >= today;
    }).sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
    if (upcoming.length) return { date: upcoming[0].date, kind: upcoming[0].label || "다음 기일" };
    return null;
  }

  /* ---------- 다가오는 재판·선고 기일 미니 보드 ---------- */
  var BOARD_WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

  function shortenCourt(name) {
    return String(name || "")
      .replace(/고등법원/g, "고법")
      .replace(/지방법원/g, "지법")
      .replace(/\s+/g, " ")
      .trim();
  }

  function boardCourtName(c, note) {
    var tr = c.trialRecord || {};
    var name = (tr.court && tr.court.courtName) || "";
    if (!name && caseType(c) === "civil" && c.location) {
      name = String(c.location).split("/")[0].trim();
    }
    if (!name && note) name = String(note).split("·")[0].trim();
    return shortenCourt(name);
  }

  /* 기일 보드 장소: 재판부가 공개한 구체 법정 호수(예: "201호 형사대법정")가 있으면 그대로,
     없으면 확인된 법원·재판부명만 보여 주고 "법정 미확인"을 덧붙입니다(호수를 지어내지 않음). */
  function boardCourtInfo(c, note, place) {
    var p = String(place || "").trim();
    if (p && /\d+\s*호/.test(p)) return { text: p.replace(/\s+/g, " "), hasPlace: true };
    return { text: boardCourtName(c, note), hasPlace: false };
  }

  function boardKindLabel(kind, c) {
    var s = String(kind || "");
    var label = "기일";
    if (/선고/.test(s)) label = "선고";
    else if (/공판/.test(s)) label = "공판";
    else if (/변론/.test(s)) label = "변론";
    else if (/심문/.test(s)) label = "심문";
    else if (s) label = s.split(/\s+/).slice(-1)[0].slice(0, 4);
    if (caseType(c) === "civil" && label === "선고") label = "민사 선고";
    return label;
  }

  function boardCaseTitle(c) {
    var t = String(c.title || "").trim();
    var parts = t.split(/\s+/);
    while (parts.length > 2 && /(특별시|광역시|특별자치시|특별자치도|도|시|군|구|읍|면|동)$/.test(parts[0]) && !/[‘’'"]/.test(parts[0])) {
      parts.shift();
    }
    t = parts.join(" ").replace(/\s*사건$/, "");
    if (t.length > 22) {
      var quoted = t.match(/‘([^’]+)’\s*(.+)$/);
      if (quoted) {
        var lead = (t.match(/^(\d[^\s]*)\s/) || [])[1];
        t = (lead ? lead + " " : "") + "‘" + quoted[1] + "’ " + quoted[2].replace("손해배상", "배상");
      }
    }
    return t;
  }

  function boardDateText(iso) {
    var p = String(iso || "").split("-");
    var y = Number(p[0]), m = Number(p[1]), d = Number(p[2]);
    if (!y || !m || !d) return String(iso || "");
    var wd = BOARD_WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
    return y + ". " + m + ". " + d + ".(" + wd + ")";
  }

  function boardTimeFrom(dateText) {
    var m = String(dateText || "").match(/(\d{1,2}:\d{2})/);
    return m ? m[1] : "";
  }

  function upcomingHearingOf(c) {
    var today = todayKST();
    var tr = c.trialRecord || {};
    var nh = tr.nextHearing;
    if (nh && nh.date && nh.date >= today) {
      var nhCourt = boardCourtInfo(c, nh.place || nh.note || "", nh.place);
      return {
        date: nh.date,
        dateText: nh.dateText || "",
        kind: nh.kind || "다음 기일",
        court: nhCourt.text,
        hasPlace: nhCourt.hasPlace
      };
    }
    var upcoming = (c.timeline || []).filter(function (t) {
      return isHearingTimelineItem(t) && t.state !== "done" && t.state !== "unconfirmed" && t.date && t.date >= today;
    }).sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
    if (upcoming.length) {
      var t = upcoming[0];
      var tlCourt = boardCourtInfo(c, t.note || "", t.place || "");
      return {
        date: t.date,
        dateText: t.dateText || "",
        kind: t.label || "다음 기일",
        court: tlCourt.text,
        hasPlace: tlCourt.hasPlace
      };
    }
    return null;
  }

  function renderHearingBoard() {
    if (!els.hearingBoard || !els.hearingBoardList) return;
    var items = [];
    state.cases.forEach(function (c) {
      var h = upcomingHearingOf(c);
      if (h) items.push({ c: c, h: h });
    });
    items.sort(function (a, b) {
      var byDate = a.h.date.localeCompare(b.h.date);
      if (byDate !== 0) return byDate;
      return (Number(a.c.caseNumber) || 0) - (Number(b.c.caseNumber) || 0);
    });
    els.hearingBoardList.replaceChildren();
    if (!items.length) {
      els.hearingBoard.hidden = true;
      return;
    }
    items.forEach(function (item) {
      var c = item.c, h = item.h;
      var num = c.caseNumber || 0;
      var numText = c.caseNumberText || ("#" + pad2(num));
      var kindLabel = boardKindLabel(h.kind, c);
      var kindClass = /선고/.test(kindLabel) ? "is-sentencing" : "is-hearing";
      var time = boardTimeFrom(h.dateText);
      var courtNode = h.hasPlace
        ? el("span", { class: "hb-court hb-court--place", text: h.court })
        : el("span", { class: "hb-court" },
            h.court || "법원 미확인",
            el("span", { class: "hb-court-unknown", text: " · 법정 미확인" })
          );
      var btn = el("button", {
        type: "button",
        class: "hb-item",
        "data-case-number": String(num),
        "aria-label": boardDateText(h.date) + " " + kindLabel + " " + numText + " — " + c.title + (h.hasPlace ? " · " + h.court : "") + " 카드로 이동"
      },
        el("span", { class: "hb-date" },
          el("time", { datetime: h.date, text: boardDateText(h.date) }),
          time ? el("span", { class: "hb-time", text: time }) : null
        ),
        el("span", { class: "hb-kind " + kindClass, text: kindLabel }),
        el("span", { class: "hb-num", text: numText }),
        el("span", { class: "hb-name", text: boardCaseTitle(c) }),
        courtNode,
        el("span", { class: "hb-arrow", "aria-hidden": "true", text: "→" })
      );
      els.hearingBoardList.appendChild(el("li", { class: "hb-row" }, btn));
    });
    els.hearingBoard.hidden = false;
    if (els.hearingBoardCount) els.hearingBoardCount.textContent = items.length + "건 · 날짜순";
  }

  /* "절차는 기억하되 사건에는 진행된 것만" — 완료된 단계와 확정된 다음 기일만 남깁니다.
     state === "unconfirmed" 는 기일이 지났지만 결과·다음 기일이 공개 보도로 확인되지 않은 단계입니다(완료로 표시하지 않음). */
  function visibleTimeline(c) {
    var today = todayKST();
    return (c.timeline || []).filter(function (step) {
      if (step.state === "done" || step.state === "unconfirmed") return true;
      return !!(step.date && step.date >= today);
    });
  }

  /* ---------- 검색 인덱스 ---------- */
  function buildHaystack(c) {
    var s = c.suspect || {};
    var d = c.disclosure || {};
    var parts = [
      c.title, c.displaySubtitle, c.legacyTitle, c.previousTitle, c.location, c.charges, c.stageLabel, c.phaseLabel,
      c.region, c.regionNote, (c.crimeTypes || []).join(" "),
      c.badge, c.caseNumberText,
      c.processStageLabel, c.incidentYear ? String(c.incidentYear) : "연도 미상",
      c.incidentDateText, c.incidentDateNote,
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
      (tr.separateProceedings || []).forEach(function (p) { parts.push(p.label, p.court, p.status, p.text); });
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
    visibleTimeline(c).forEach(function (step) {
      var isDone = step.state === "done";
      var isUnconfirmed = step.state === "unconfirmed";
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

      ol.appendChild(el("li", { class: "timeline-step " + (isDone ? "is-done" : (isUnconfirmed ? "is-unconfirmed" : "is-pending")) }, marker, body));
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
      var label = (src.outlet || "보도") + (src.date ? " " + src.date : "");
      if (src.url) {
        wrap.appendChild(el("a", {
          href: src.url,
          target: "_blank",
          rel: "noopener noreferrer",
          title: src.title || src.outlet,
          "aria-label": (src.outlet || "보도") + " " + (src.date || "") + " " + (src.title || "") + " (새 창)"
        }, label + " ↗"));
      } else {
        wrap.appendChild(el("span", { class: "source-plain", title: src.title || src.outlet }, label));
      }
    });
    return wrap;
  }

  /* ---------- 재판 기록(trialRecord) ---------- */
  function srcKey(outlet, dateStr) {
    var d = String(dateStr || "").match(/(\d{4})[.\-\s]+\s*(\d{1,2})[.\-\s]+\s*(\d{1,2})/);
    if (!d) return null;
    var o = String(outlet || "").replace(/\(.*?\)/g, "").replace(/\s+/g, "");
    if (!o) return null;
    return o + "|" + d[1] + pad2(Number(d[2])) + pad2(Number(d[3]));
  }

  function parseSrcText(s) {
    var m = String(s || "").match(/^(.*?)\s*((?:19|20)\d{2}[.\-\s]+\d{1,2}[.\-\s]+\d{1,2}\.?)\s*$/);
    if (!m) return null;
    return { outlet: m[1], date: m[2] };
  }

  function buildSourceIndex(sources) {
    var idx = {};
    (sources || []).forEach(function (src) {
      if (!src || !src.url) return;
      var k = srcKey(src.outlet, src.date);
      if (k && !idx[k]) idx[k] = src.url;
    });
    return idx;
  }

  function srcLine(sources, srcIndex) {
    if (!sources || !sources.length) return null;
    var p = el("p", { class: "trial-src" }, el("span", { class: "trial-src-label", text: "출처 · " }));
    sources.forEach(function (s, i) {
      if (i > 0) p.appendChild(el("span", { class: "trial-src-sep", "aria-hidden": "true", text: " · " }));
      var parsed = parseSrcText(s);
      var url = null;
      if (parsed && srcIndex) {
        var k = srcKey(parsed.outlet, parsed.date);
        if (k && srcIndex[k]) url = srcIndex[k];
      }
      if (url) {
        p.appendChild(el("a", {
          href: url,
          target: "_blank",
          rel: "noopener noreferrer",
          title: s + " (새 창)",
          "aria-label": s + " (새 창)"
        }, s));
      } else {
        p.appendChild(el("span", { text: s }));
      }
    });
    return p;
  }

  function trialSection(title, bodyChildren, extraClass, opts) {
    var h = el("h4", { class: "trial-h" }, title);
    if (opts && opts.opinion) h.appendChild(el("span", { class: "opinion-tag", text: "비호의 해석" }));
    if (opts && opts.fact) h.appendChild(el("span", { class: "fact-tag", text: "사실" }));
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

  function buildHearings(hearings, srcIndex) {
    var ol = el("ol", { class: "trial-hearings" });
    (hearings || []).forEach(function (h) {
      var head = el("div", { class: "trial-hearing-head" },
        el("span", { class: "trial-hearing-date", text: h.dateText || h.date || "미정" }),
        el("span", { class: "trial-hearing-kind", text: h.kind || "" }),
        el("span", { class: "trial-hearing-status" + (h.status === "예정" ? " is-upcoming" : ""), text: h.status || "" })
      );
      var li = el("li", { class: "trial-hearing" }, head);
      if (h.note) li.appendChild(el("p", { class: "trial-hearing-note", text: h.note }));
      var sl = srcLine(h.sources, srcIndex);
      if (sl) li.appendChild(sl);
      ol.appendChild(li);
    });
    return trialSection("주요 기일·경과", ol, "trial-hearings-section");
  }

  function buildMaterialFacts(facts, srcIndex) {
    var wrap = el("div", { class: "trial-items" });
    (facts || []).forEach(function (m) {
      var head = el("div", { class: "trial-item-head" },
        el("span", { class: "trial-item-label", text: m.label || "사실" }),
        m.basis ? el("span", { class: "basis-tag", text: m.basis }) : null
      );
      var item = el("div", { class: "trial-item" }, head,
        m.text ? el("p", { class: "trial-item-text", text: m.text }) : null
      );
      var sl = srcLine(m.sources, srcIndex);
      if (sl) item.appendChild(sl);
      wrap.appendChild(item);
    });
    return trialSection("핵심 쟁점", wrap, "trial-material-section trial-fact-section", { fact: true });
  }

  function buildDefense(defense, srcIndex) {
    var wrap = el("div", { class: "trial-items" });
    (defense || []).forEach(function (d) {
      var head = el("div", { class: "trial-item-head" },
        el("span", { class: "trial-item-label", text: d.point || "주장" }),
        d.attribution ? el("span", { class: "party-tag", text: d.attribution }) : null
      );
      var item = el("div", { class: "trial-item" }, head);
      if (d.stage) item.appendChild(el("p", { class: "trial-item-sub", text: d.stage }));
      if (d.text) item.appendChild(el("p", { class: "trial-item-text", text: d.text }));
      var sl = srcLine(d.sources, srcIndex);
      if (sl) item.appendChild(sl);
      wrap.appendChild(item);
    });
    return trialSection("공방 — 피고인·변호인 주장", wrap, "trial-defense-section");
  }

  function buildProsecution(pros, statusNote, srcIndex) {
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
        var sl = srcLine(p.sources, srcIndex);
        if (sl) item.appendChild(sl);
        wrap.appendChild(item);
      });
      if (statusNote) wrap.appendChild(el("p", { class: "trial-empty-note", text: statusNote }));
    }
    return trialSection("구형 — 공소청 검사", wrap, "trial-prosecution-section");
  }

  function factorList(title, arr) {
    if (!arr || !arr.length) return null;
    var ul = el("ul", { class: "trial-factors" });
    arr.forEach(function (x) { ul.appendChild(el("li", { text: x })); });
    return el("div", { class: "trial-factor-group" }, el("span", { class: "trial-factor-title", text: title }), ul);
  }

  function buildRulings(rulings, statusNote, srcIndex) {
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
        var sl = srcLine(r.sources, srcIndex);
        if (sl) item.appendChild(sl);
        wrap.appendChild(item);
      });
      if (statusNote) wrap.appendChild(el("p", { class: "trial-empty-note", text: statusNote }));
    }
    return trialSection("판결 요지 — 심급별", wrap, "trial-rulings-section trial-fact-section", { fact: true });
  }

  function buildRecordPoints(points, srcIndex) {
    var wrap = el("div", { class: "trial-items" });
    (points || []).forEach(function (p) {
      var item = el("div", { class: "trial-item" },
        el("div", { class: "trial-item-head" }, el("span", { class: "trial-item-label", text: p.label || "기록" })),
        p.fact ? el("p", { class: "trial-item-text", text: p.fact }) : null
      );
      var sl = srcLine(p.sources, srcIndex);
      if (sl) item.appendChild(sl);
      wrap.appendChild(item);
    });
    return trialSection("기록 포인트", wrap, "trial-points-section");
  }

  function buildSeparateProceedings(items, srcIndex) {
    var wrap = el("div", { class: "trial-items trial-separate-items" });
    (items || []).forEach(function (p) {
      var head = el("div", { class: "trial-item-head" },
        el("span", { class: "trial-item-label", text: p.label || "별도 재판" }),
        el("span", { class: "party-tag", text: "본 사건과 별개" })
      );
      var item = el("div", { class: "trial-item trial-separate-item" }, head);
      var sub = [p.dateText, p.court].filter(Boolean).join(" · ");
      if (sub) item.appendChild(el("p", { class: "trial-item-sub", text: sub }));
      if (p.status) item.appendChild(el("p", { class: "trial-separate-status", text: p.status }));
      if (p.text) item.appendChild(el("p", { class: "trial-item-text", text: p.text }));
      var sl = srcLine(p.sources, srcIndex);
      if (sl) item.appendChild(sl);
      wrap.appendChild(item);
    });
    return trialSection("별도 재판 — 본 사건 혐의와 분리", wrap, "trial-separate-section trial-fact-section");
  }

  function buildCommentary(commentary) {
    var wrap = el("div", { class: "trial-items trial-opinion-items" });
    (commentary || []).forEach(function (x) {
      wrap.appendChild(el("div", { class: "trial-item" },
        el("div", { class: "trial-item-head" }, el("span", { class: "trial-item-label", text: x.label || "비호의 해석" })),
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
    var srcIndex = buildSourceIndex(tr.sources || []);
    var body = el("div", { class: "trial-body" });

    /* [시안 2026-12-25] 「재판 기본정보」 박스(심급·법원·재판부·재판장·사건번호·심리 상태·주요 혐의) 제거.
       같은 정보는 타임라인·주요 기일·판결 요지에 남아 있는지 전수 점검(README 표 참고). */
    if (tr.nextHearing) body.appendChild(buildNextHearing(tr.nextHearing));
    if (tr.hearings && tr.hearings.length) body.appendChild(buildHearings(tr.hearings, srcIndex));
    if (tr.materialFacts && tr.materialFacts.length) body.appendChild(buildMaterialFacts(tr.materialFacts, srcIndex));
    if (tr.defense && tr.defense.length) body.appendChild(buildDefense(tr.defense, srcIndex));
    if ((tr.prosecution && tr.prosecution.length) || tr.prosecutionStatusNote) {
      body.appendChild(buildProsecution(tr.prosecution, tr.prosecutionStatusNote, srcIndex));
    }
    if ((tr.rulings && tr.rulings.length) || tr.rulingsStatusNote) {
      body.appendChild(buildRulings(tr.rulings, tr.rulingsStatusNote, srcIndex));
    }
    /* [시안 2026-12-25] 「기록 포인트」·「제도·정책 시사점」·「사법감시 관점」(commentary)은 재판 기록 안에서 빼고,
       재판 기록 바로 아래 「사법 감시 관점 비호 의견」 단독 섹션 하나로 합칩니다. */
    if (tr.separateProceedings && tr.separateProceedings.length) body.appendChild(buildSeparateProceedings(tr.separateProceedings, srcIndex));
    if (tr.sources && tr.sources.length) body.appendChild(buildTrialSources(tr.sources));
    if (tr.verifiedText) body.appendChild(el("p", { class: "trial-verified", text: "재판 기록 확인 · " + tr.verifiedText }));

    var summary = el("summary", { class: "trial-summary" },
      el("span", { class: "trial-badge", text: "재판 기록" }),
      el("span", { class: "trial-summary-text", text: "주요 기일 · 핵심 쟁점 · 공방 · 구형/양형 · 판결 요지" }),
      el("span", { class: "trial-chevron", "aria-hidden": "true", text: "▾" })
    );

    return el("details", { class: "trial-record", id: "trial-" + pad2(c.caseNumber || 0) }, summary, body);
  }

  /* ---------- 연대 기록 ↔ 사건 아카이브 연결 ---------- */
  function solidarityForCase(num) {
    return state.solidarity.filter(function (it) {
      return (it.relatedCases || []).indexOf(num) !== -1;
    });
  }

  /* ---------- 판결의 의미 — [비호 해설·의견] 박스 (사실 영역과 분리) ---------- */
  function buildMeaningPart(cls, label, text) {
    return el("div", { class: "meaning-part " + cls },
      el("p", { class: "meaning-part-label", text: label }),
      el("p", { class: "meaning-text", text: text })
    );
  }

  function buildMeaningBox(c) {
    var m = c.meaning || {};
    var labels = m.partLabels || {};
    var wrap = el("section", { class: "meaning-box", "aria-label": "판결의 의미 — 비호 해설·의견" });
    wrap.appendChild(el("div", { class: "meaning-head" },
      el("span", { class: "meaning-title", text: m.boxTitle || "판결의 의미" }),
      el("span", { class: "opinion-tag meaning-tag", text: m.label || "[비호 해설·의견]" })
    ));
    wrap.appendChild(el("p", { class: "meaning-note", text: "이 박스는 공개된 사실과 분리된 비호의 해설·의견이며, 법원의 공식 판단이 아닙니다." }));
    if (m.solidarity) {
      wrap.appendChild(buildMeaningPart("meaning-part--solidarity", labels.solidarity || "비호 연대 · 요구", m.solidarity));
    }
    if (m.assessment) {
      wrap.appendChild(buildMeaningPart("meaning-part--assessment", labels.assessment || "판결 평가 · 남은 과제", m.assessment));
    }
    return wrap;
  }

  /* ---------- 사법 감시 관점 — 비호 의견 단독 섹션 (재판 기록 바로 아래) ----------
     2026-12-25 시안: 상단 「판결의 의미」 박스 + 재판 기록 안 사법감시 관점(commentary)을
     이 한 곳으로 통합합니다. 공개된 사실 영역(타임라인·재판 기록)과 분리된 의견 섹션이며,
     법원의 공식 판단이 아님을 안내 줄로 밝힙니다.
     - data["justiceView"].opinion 이 있으면 그것이 대표 의견(#21 운영진 문구),
       없으면 meaning.assessment(판결 평가 · 남은 과제)를 대표 의견으로 씁니다.
     - meaning.solidarity가 있으면 같은 섹션 안에 「비호 연대 · 요구」로 함께 표시합니다.
     - trialRecord.commentary 항목은 '함께 기록할 감시 지점'으로 아래에 붙입니다.
       data["justiceView"].commentaryOmit 에 적은 라벨은 대표 의견과 겹쳐 생략합니다. */
  var JUSTICE_VIEW_TITLE = "사법 감시 관점";
  var JUSTICE_VIEW_BADGE = "비호 의견";
  var JUSTICE_VIEW_NOTE = "공개된 사실과 분리된 비호의 의견이며, 법원의 공식 판단이 아닙니다.";
  var JUSTICE_VIEW_EXTRA_TITLE = "함께 기록할 감시 지점";

  function justiceViewContent(c) {
    var m = c.meaning || {};
    var tr = c.trialRecord || {};
    var jv = c.justiceView || {};
    var omit = jv.commentaryOmit || [];
    var main = jv.opinion || m.assessment || "";
    var solidarity = m.solidarity || "";
    var solidarityLabel = (m.partLabels && m.partLabels.solidarity) || "비호 연대 · 요구";
    var items = (tr.commentary || []).filter(function (x) {
      return x && x.text && omit.indexOf(x.label) === -1;
    }).map(function (x) {
      return {
        label: String(x.label || "").replace(/^사법\s*감시\s*관점\s*—\s*/, "").trim(),
        text: x.text
      };
    });
    if (!main && !solidarity && !items.length) return null;
    return { main: main, solidarity: solidarity, solidarityLabel: solidarityLabel, items: items };
  }

  function hasJusticeView(c) {
    return !!justiceViewContent(c);
  }

  function buildJusticeView(c) {
    var jv = justiceViewContent(c);
    if (!jv) return null;
    var wrap = el("section", { class: "justice-view", "aria-label": JUSTICE_VIEW_TITLE + " — 비호 의견" });
    wrap.appendChild(el("div", { class: "jv-head" },
      el("h4", { class: "jv-title", text: JUSTICE_VIEW_TITLE }),
      el("span", { class: "jv-badge", text: JUSTICE_VIEW_BADGE })
    ));
    wrap.appendChild(el("p", { class: "jv-note", text: JUSTICE_VIEW_NOTE }));
    if (jv.main) wrap.appendChild(el("p", { class: "jv-main", text: jv.main }));
    if (jv.solidarity) {
      wrap.appendChild(el("div", { class: "jv-part jv-part--solidarity" },
        el("p", { class: "jv-part-label", text: jv.solidarityLabel }),
        el("p", { class: "jv-text", text: jv.solidarity })
      ));
    }
    if (jv.items.length) {
      var list = el("div", { class: "jv-items" });
      if (jv.main || jv.solidarity) list.appendChild(el("p", { class: "jv-items-title", text: JUSTICE_VIEW_EXTRA_TITLE }));
      jv.items.forEach(function (x) {
        list.appendChild(el("div", { class: "jv-item" },
          x.label ? el("p", { class: "jv-item-label", text: x.label }) : null,
          el("p", { class: "jv-text", text: x.text })
        ));
      });
      wrap.appendChild(list);
    }
    return wrap;
  }

  function buildCard(c, index) {
    /* [심플 시안 2026-12-26] 사건 카드 기본 접힘
       - 접힌 카드: 번호 · 상태 배지 · 권역/연도 · 제목 · 한 줄 요약(현재 상황 = c.stageLabel)
       - 카드 전체(요약줄 summary)를 누르면 펼침: 혐의 부제 · 다음 기일 · 사건일자/신상공개/피의자 정보 ·
         사건요약 전체 줄 · 형사절차 타임라인 · 재판 기록 · 사법 감시 관점(비호 의견, 확정 6건) · 근거 보도
       - 기존 카드에 있던 내용은 하나도 빼지 않고 모두 펼친 안쪽에 담습니다. */
    var type = caseType(c);
    var suspect = c.suspect || {};
    var disclosure = c.disclosure || {};
    var num = c.caseNumber || (index + 1);
    var numText = c.caseNumberText || ("#" + pad2(num));
    var st = stageOf(c);
    var stageLabel;
    if (type === "criminal") {
      stageLabel = (st && STAGES[st].label) || c.processStageLabel || c.phaseLabel || "";
    } else if (type === "survivor") {
      stageLabel = c.phaseLabel || c.statusLabel || "생존자 연대";
    } else {
      stageLabel = c.statusLabel || c.phaseLabel || "소송 진행";
    }
    var yearBadge = c.incidentYear ? String(c.incidentYear) : "연도 미상";

    /* 접힌 카드 첫 줄: [유형 배지(비형사만) · #번호 · 상태 배지 — 권역 · 연도] */
    var badgeChildren = [];
    if (type !== "criminal") {
      badgeChildren.push(el("span", { class: "cb-type cb-type--" + type, text: TYPES[type].label }));
    }
    badgeChildren.push(el("span", { class: "cb-num", text: numText }));
    badgeChildren.push(el("span", { class: "cb-stage cb-stage--" + (st || type), text: stageLabel }));
    badgeChildren.push(el("span", { class: "cb-loc" }, (regionOf(c) || shortRegion(c) || "지역 미확인") + " · " + yearBadge));
    var badgeLine = el("span", { class: "card-badge-line" }, badgeChildren);

    /* 접힌 카드 한 줄 요약: 날짜·결과가 담긴 현재 상황(c.stageLabel). 펼치면 줄 제한 없이 전체가 보입니다. */
    var summaryAll = c.summary || [];
    var shortOneLine = ONE_LINE_DISPLAY[String(num)];
    var oneLineText = c.stageLabel || summaryAll[0] || c.displaySubtitle || "";
    var oneLine = null;
    var oneLineFull = null;
    if (shortOneLine && c.stageLabel) {
      /* #47·#50: 접힌 카드에서는 간추린 문구, 펼치면 원문(c.stageLabel) 전체를 그대로 보여 줍니다. */
      oneLine = el("span", { class: "case-oneline case-oneline--short", text: shortOneLine });
      oneLineFull = el("span", { class: "case-oneline case-oneline--full", text: c.stageLabel });
    } else if (oneLineText) {
      oneLine = el("span", { class: "case-oneline", text: oneLineText });
    }

    var title = el("h3", { class: "case-title", id: "case-title-" + pad2(num), text: c.title });
    var subtitle = c.displaySubtitle ? el("p", { class: "case-subtitle", text: c.displaySubtitle }) : null;

    /* 기존 배지 옆에 붙던 보충 메모(단계·일자 주석)는 펼친 안쪽에 그대로 둡니다 */
    var cardNotes = el("div", { class: "card-notes" });
    if (c.processStageNote) {
      cardNotes.appendChild(el("span", { class: "cb-note cb-note--stage", text: c.processStageNote }));
    }
    if (!c.incidentDate && c.incidentDateNote) {
      cardNotes.appendChild(el("span", { class: "cb-note cb-note--date", text: c.incidentDateNote }));
    }

    /* 다음 기일 — 예정된 기일이 있는 사건만 강조 */
    var nh = getNextHearing(c);
    var nextNode = null;
    if (nh) {
      nextNode = el("p", { class: "next-hearing" },
        el("span", { class: "nh-label", text: "다음 기일" }),
        el("time", { class: "nh-date", datetime: nh.date, text: compactDate(nh.date) }),
        el("span", { class: "nh-kind", text: nh.kind })
      );
    }

    /* 피고인·피의자·신상공개 정보 */
    var disclosureValue, disclosureNote;
    if (disclosure.status === "공개" && disclosure.dateText) {
      disclosureValue = disclosure.dateText;
      disclosureNote = disclosure.note || "";
    } else if (disclosure.status === "공개명령(신원 비공개)" && disclosure.dateText) {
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
      meta = el("dl", { class: "case-meta meta-2" },
        metaCell("사건일자", c.incidentDateText || c.incidentDate || "미정"),
        metaCell("당사자 정보", buildPersonFrag(suspect), suspect.note || "")
      );
    } else if (type === "survivor") {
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

    var progressLabel = type === "civil" ? "소송 진행" : "형사절차 진행";
    var timelineBlock = el("section", { class: "case-block", "aria-label": progressLabel },
      el("h4", { class: "block-title", text: progressLabel }),
      buildTimeline(c, progressLabel)
    );

    var trialBlock = c.trialRecord ? buildTrialRecord(c) : null;

    var foot = el("footer", { class: "case-foot" },
      buildSources(c),
      el("span", { class: "verified", text: "최종 확인 " + (c.verifiedText || c.verifiedAt || "") })
    );

    /* 접힌 상태의 제목·배지·한 줄 요약은 <summary> 안에 두고, 나머지 전부를 펼친 안쪽에 담습니다 */
    var detailsBody = el("div", { class: "case-details-body" });

    if (subtitle) detailsBody.appendChild(subtitle);
    if (cardNotes.childNodes.length) detailsBody.appendChild(cardNotes);
    if (nextNode) detailsBody.appendChild(nextNode);

    /* 사건요약 — 기존 핵심 2줄 + '이어서' 줄을 한 묶음으로, 모든 줄을 그대로 표시 */
    if (summaryAll.length) {
      var sumList = el("ul", { class: "summary-list" });
      summaryAll.forEach(function (line) { sumList.appendChild(el("li", { text: line })); });
      detailsBody.appendChild(el("section", { class: "case-block", "aria-label": "사건요약" },
        el("h4", { class: "block-title", text: "사건요약" }), sumList));
    }

    detailsBody.appendChild(meta);

    var relatedActs = solidarityForCase(num);
    if (relatedActs.length) {
      detailsBody.appendChild(el("p", { class: "cd-solidarity" },
        el("span", { class: "cd-solidarity-icon", "aria-hidden": "true", text: "✊" }),
        el("button", {
          type: "button",
          class: "cd-solidarity-link",
          "data-open-solidarity": String(num),
          "aria-label": "연관 연대 활동 " + relatedActs.length + "건 — 연대 기록에서 보기"
        }, "연관 연대 활동 " + relatedActs.length + "건", el("span", { "aria-hidden": "true", text: " →" }))
      ));
    }

    detailsBody.appendChild(timelineBlock);
    if (trialBlock) detailsBody.appendChild(trialBlock);
    /* 사법 감시 관점 비호 의견 — 재판 기록 바로 아래(재판 기록 없는 선고 건은 타임라인 아래) 단독 섹션 */
    var justiceBlock = buildJusticeView(c);
    if (justiceBlock) detailsBody.appendChild(justiceBlock);
    detailsBody.appendChild(foot);

    var summary = el("summary", { class: "case-card-summary" },
      badgeLine,
      title,
      [oneLine, oneLineFull],
      el("span", { class: "cd-chevron", "aria-hidden": "true", html: CHEVRON_SVG })
    );

    var details = el("details", { class: "case-details" }, summary, detailsBody);

    return el("article", {
      class: "case-card phase--" + (c.phase || "investigation") + " type--" + type + (st ? " stage--" + st : ""),
      id: "case-" + pad2(num),
      "data-case-number": String(num),
      "aria-labelledby": "case-title-" + pad2(num),
      style: "animation-delay:" + Math.min(index, 6) * 45 + "ms"
    }, details);
  }

  /* ---------- 렌더 ---------- */
  function countByType(cases) {
    var counts = { all: cases.length, criminal: 0, survivor: 0, civil: 0 };
    cases.forEach(function (c) { counts[caseType(c)] += 1; });
    return counts;
  }

  function renderSummaryStrip() {
    var counts = countByType(state.cases);
    Object.keys(counts).forEach(function (key) {
      $$('[data-count="' + key + '"]').forEach(function (n) { n.textContent = String(counts[key]); });
    });
    $$('[data-tab-count="cases"]').forEach(function (n) { n.textContent = counts.all + "건"; });
    /* [심플 시안 2026-12-26] '전체 53' 칸 아래 보조 라벨: 가해 N · 생존자·민사 N */
    $$("[data-strip-sub]").forEach(function (n) {
      n.textContent = "가해 " + counts.criminal + " · 생존자·민사 " + (counts.survivor + counts.civil);
    });
    var stageCounts = { investigation: 0, trial: 0, sentenced: 0, confirmed: 0 };
    state.cases.forEach(function (c) {
      var st = stageOf(c);
      if (st) stageCounts[st] += 1;
    });
    STAGE_KEYS.forEach(function (k) {
      $$('[data-count="stage-' + k + '"]').forEach(function (n) { n.textContent = String(stageCounts[k]); });
    });
    /* [심플 시안 2026-12-26] 진행 중 = 수사 중 + 재판 중 */
    $$('[data-count="stage-ongoing"]').forEach(function (n) {
      n.textContent = String(stageCounts.investigation + stageCounts.trial);
    });
    $$("[data-strip-type]").forEach(function (btn) {
      var active = btn.dataset.stripType === state.type && (state.type !== "criminal" || state.stage === "all");
      btn.classList.toggle("is-active", active);
    });
    $$("[data-strip-stage]").forEach(function (btn) {
      var active = state.type === "criminal" && btn.dataset.stripStage === state.stage;
      btn.classList.toggle("is-active", active);
    });
  }

  /* ---------- 페미사이드 지표 3종 · 유형별 집계 ---------- */
  var METRIC_LABELS = {
    "female-homicide": "여성살해(사망)",
    "attempted": "살인미수(생존)",
    "warning": "전조 확인"
  };

  function metricMatches(c) {
    if (state.metric === "all") return true;
    if (state.metric.indexOf("cat:") === 0) return c.relationCategory === state.metric.slice(4);
    if (state.metric === "female-homicide") return c.homicideOutcome === "death";
    if (state.metric === "attempted") return c.homicideOutcome === "attempted";
    if (state.metric === "warning") return c.priorWarning === true;
    return true;
  }

  function metricLabel() {
    if (state.metric === "all") return "";
    if (state.metric.indexOf("cat:") === 0) {
      var labels = (state.meta && state.meta.relationCategoryLabels) || {};
      return labels[state.metric.slice(4)] || "관계 필터";
    }
    return METRIC_LABELS[state.metric] || "";
  }

  function renderMetricStrip() {
    if (!els.metricBars) return;
    var meta = state.meta || {};
    var categoryCounts = {};
    var warning = 0, official = 0, disposition = 0, death = 0, attempted = 0;
    state.cases.forEach(function (c) {
      var code = c.relationCategory;
      if (code) categoryCounts[code] = (categoryCounts[code] || 0) + 1;
      if (c.homicideOutcome === "death") death += 1;
      if (c.homicideOutcome === "attempted") attempted += 1;
      if (c.priorWarning === true) {
        warning += 1;
        if (c.priorWarningType === "official-report") official += 1;
        if (c.priorWarningType === "criminal-disposition") disposition += 1;
      }
    });
    var metricValues = {
      "female-homicide": death,
      "attempted": attempted,
      "warning": warning
    };
    Object.keys(metricValues).forEach(function (key) {
      $$('[data-metric-count="' + key + '"]').forEach(function (n) { n.textContent = String(metricValues[key]); });
    });
    $$('[data-metric-total]').forEach(function (n) { n.textContent = String(state.cases.length); });
    $$('[data-metric-warning="official-report"]').forEach(function (n) { n.textContent = String(official); });
    $$('[data-metric-warning="criminal-disposition"]').forEach(function (n) { n.textContent = String(disposition); });

    var order = Array.isArray(meta.relationCategoryOrder) && meta.relationCategoryOrder.length
      ? meta.relationCategoryOrder
      : Object.keys(categoryCounts);
    var labels = meta.relationCategoryLabels || {};
    var descs = meta.relationCategoryDescriptions || {};
    var max = 0;
    order.forEach(function (code) { if ((categoryCounts[code] || 0) > max) max = categoryCounts[code]; });
    els.metricBars.replaceChildren();
    order.forEach(function (code) {
      var count = categoryCounts[code] || 0;
      var active = state.metric === "cat:" + code;
      var pct = max ? Math.round((count / max) * 100) : 0;
      var label = labels[code] || code;
      var btn = el("button", {
        type: "button",
        class: "metric-bar-btn" + (active ? " is-active" : ""),
        "data-metric-cat": code,
        "aria-pressed": active ? "true" : "false",
        title: active ? "다시 누르면 전체 보기" : label + "만 보기"
      },
        el("span", { class: "metric-bar-head" },
          el("span", { class: "metric-bar-label", text: label }),
          el("strong", { class: "metric-bar-count" }, String(count), el("span", { class: "metric-bar-unit", text: "건" }))
        ),
        descs[code] ? el("span", { class: "metric-bar-desc", text: descs[code] }) : null,
        el("span", { class: "metric-bar-track", "aria-hidden": "true" },
          el("span", { class: "metric-bar-fill", style: "width:" + pct + "%" })
        )
      );
      els.metricBars.appendChild(el("li", { class: "metric-bar-row" }, btn));
    });

    $$("[data-metric-filter]").forEach(function (btn) {
      var active = state.metric === btn.dataset.metricFilter;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  function buildChip(label, count, active, dataset) {
    var btn = el("button", {
      class: "chip" + (active ? " is-active" : ""),
      type: "button",
      "aria-pressed": active ? "true" : "false"
    });
    Object.keys(dataset).forEach(function (k) { btn.dataset[k] = dataset[k]; });
    btn.appendChild(el("span", { class: "chip-label", text: label }));
    if (count !== null && count !== undefined) {
      btn.appendChild(el("span", { class: "chip-count", text: String(count) }));
    }
    return btn;
  }

  function matchesFilters(c, q, skip) {
    if (skip !== "type" && state.type !== "all" && caseType(c) !== state.type) return false;
    if (skip !== "stage" && state.type === "criminal" && state.stage !== "all" && !stageMatches(c, state.stage)) return false;
    if (skip !== "year" && state.year !== "all" && yearOf(c) !== state.year) return false;
    if (skip !== "region" && state.region !== "all" && regionOf(c) !== state.region) return false;
    if (skip !== "crimeType" && state.crimeType !== "all" && crimeTypesOf(c).indexOf(state.crimeType) === -1) return false;
    if (skip !== "femicide" && state.metric !== "all" && !metricMatches(c)) return false;
    if (q && !matchesQuery(c, q)) return false;
    return true;
  }

  function renderChips() {
    var q = normalizeQuery(state.query);

    /* 세부 과정 칩 — 가해사건(형사) 선택 시에만 표시 */
    var stageWrap = els.stageChips;
    stageWrap.replaceChildren();
    var showStage = state.type === "criminal";
    stageWrap.hidden = !showStage;
    if (showStage) {
      var baseCriminal = state.cases.filter(function (c) { return matchesFilters(c, q, "stage"); });
      var counts = { all: baseCriminal.length, investigation: 0, trial: 0, sentenced: 0, confirmed: 0 };
      baseCriminal.forEach(function (c) { var st = stageOf(c); if (st) counts[st] += 1; });
      stageWrap.appendChild(buildChip("전체", counts.all, state.stage === "all", { stage: "all" }));
      stageWrap.appendChild(buildChip("진행 중", counts.investigation + counts.trial, state.stage === "ongoing", { stage: "ongoing" }));
      STAGE_KEYS.forEach(function (k) {
        stageWrap.appendChild(buildChip(STAGES[k].label, counts[k], state.stage === k, { stage: k }));
      });
    }

    /* 발생 연도 칩 — 다른 필터를 모두 적용한 범위의 건수 */
    var yearWrap = els.yearChips;
    yearWrap.replaceChildren();
    var baseForYear = state.cases.filter(function (c) { return matchesFilters(c, q, "year"); });
    var yc = { "2026": 0, "2025": 0, "2024": 0, "pre2023": 0, "unknown": 0 };
    baseForYear.forEach(function (c) { yc[yearOf(c)] += 1; });
    yearWrap.appendChild(buildChip("전체 연도", baseForYear.length, state.year === "all", { year: "all" }));
    YEARS.forEach(function (yb) {
      /* 연도 미상 사건이 없으면 '연도 미상' 칩은 숨긴다 */
      if (yb === "unknown" && !yc[yb] && state.year !== "unknown") return;
      yearWrap.appendChild(buildChip(YEAR_LABELS[yb], yc[yb], state.year === yb, { year: yb }));
    });

    /* 지역 칩 — 사건이 일어난 곳(6권역 가나다순) */
    var regionWrap = els.regionChips;
    regionWrap.replaceChildren();
    var baseForRegion = state.cases.filter(function (c) { return matchesFilters(c, q, "region"); });
    var rc = {};
    REGIONS.forEach(function (r) { rc[r] = 0; });
    baseForRegion.forEach(function (c) { var r = regionOf(c); if (r) rc[r] += 1; });
    regionWrap.appendChild(buildChip("전체 지역", baseForRegion.length, state.region === "all", { region: "all" }));
    REGIONS.forEach(function (r) {
      regionWrap.appendChild(buildChip(REGION_LABELS[r], rc[r], state.region === r, { region: r }));
    });

    /* 범죄유형 칩 — 복수 태그(한 사건이 여러 칩에 동시에 포함될 수 있음) */
    var crimeWrap = els.crimeChips;
    crimeWrap.replaceChildren();
    var baseForCrime = state.cases.filter(function (c) { return matchesFilters(c, q, "crimeType"); });
    var allCrimeChip = buildChip("전체 유형", baseForCrime.length, state.crimeType === "all", { crime: "all" });
    if (state.crimeType === "all") allCrimeChip.setAttribute("title", "모든 범죄유형 보기");
    crimeWrap.appendChild(allCrimeChip);
    CRIME_TYPES.forEach(function (t) {
      var cnt = baseForCrime.filter(function (c) { return crimeTypesOf(c).indexOf(t) !== -1; }).length;
      var active = state.crimeType === t;
      var chip = buildChip(t, cnt, active, { crime: t });
      if (active) chip.setAttribute("title", "다시 누르면 전체 유형으로 돌아갑니다");
      crimeWrap.appendChild(chip);
    });
  }

  function render() {
    var q = normalizeQuery(state.query);
    var filtered = state.cases.filter(function (c) { return matchesFilters(c, q, null); });

    renderSummaryStrip();
    renderMetricStrip();
    renderChips();

    var resetActive = state.type !== "all" || state.stage !== "all" || state.year !== "all" ||
      state.region !== "all" || state.crimeType !== "all" || state.metric !== "all" || !!q;
    if (els.resetInline) els.resetInline.hidden = !resetActive;

    var list = els.list;
    list.replaceChildren();

    /* 발생 연도별 섹션 (최신 → 과거순, 연도 미상은 맨 아래) */
    var groups = {};
    YEARS.forEach(function (yb) { groups[yb] = []; });
    filtered.forEach(function (c) { groups[yearOf(c)].push(c); });

    var cardIndex = 0;
    YEARS.forEach(function (yb) {
      var bucket = groups[yb];
      if (!bucket.length) return;
      var heading = el("h3", { class: "year-heading" },
        el("span", { class: "year-heading-text", text: yearSectionTitle(yb, bucket.length) })
      );
      if (yb === "unknown") {
        heading.appendChild(el("span", { class: "year-heading-note", text: "발생일은 확인되지 않아 보도·인지 시점을 함께 표시합니다" }));
      }
      var inner = el("div", { class: "year-cards" });
      bucket.forEach(function (c) { inner.appendChild(buildCard(c, cardIndex)); cardIndex += 1; });
      list.appendChild(el("section", { class: "year-section year-section--" + yb, "aria-label": yearSectionTitle(yb, bucket.length) }, heading, inner));
    });

    els.empty.hidden = filtered.length > 0;

    var bits = [filtered.length + "건"];
    if (state.type !== "all") bits.push(TYPES[state.type].label);
    if (state.type === "criminal" && state.stage !== "all") bits.push(STAGES[state.stage].label);
    if (state.year !== "all") bits.push(YEAR_LABELS[state.year]);
    if (state.region !== "all") bits.push(REGION_LABELS[state.region]);
    if (state.crimeType !== "all") bits.push(state.crimeType);
    if (state.metric !== "all") bits.push(metricLabel());
    if (q) bits.push("검색어 ‘" + state.query.trim() + "’");
    els.resultLine.textContent = bits.join(" · ") + " · 최신 사건순";
  }

  /* ---------- 연대 기록 뷰 ---------- */
  function solYearOf(it) { return String(it.date || "").slice(0, 4); }

  function solYears() {
    var seen = {};
    state.solidarity.forEach(function (it) { var y = solYearOf(it); if (y) seen[y] = true; });
    return Object.keys(seen).sort().reverse();
  }

  function solMatches(it, skip) {
    if (skip !== "year" && state.solYear !== "all" && solYearOf(it) !== state.solYear) return false;
    if (skip !== "type" && state.solType !== "all" && (it.types || []).indexOf(state.solType) === -1) return false;
    if (state.solCase !== null && (it.relatedCases || []).indexOf(state.solCase) === -1) return false;
    return true;
  }

  function renderSolidaritySummary() {
    if (!els.solSummary) return;
    els.solSummary.replaceChildren();
    SOL_TYPES.forEach(function (t) {
      var cnt = state.solidarity.filter(function (it) { return (it.types || []).indexOf(t.key) !== -1; }).length;
      var active = state.solType === t.key;
      els.solSummary.appendChild(el("button", {
        type: "button",
        class: "sol-strip-item" + (active ? " is-active" : ""),
        "data-sol-type": t.key,
        "aria-pressed": active ? "true" : "false",
        title: active ? "다시 누르면 전체 유형으로 돌아갑니다" : t.label + "만 보기"
      },
        el("span", { class: "sol-strip-label", text: t.label }),
        el("span", { class: "sol-strip-value" },
          el("strong", { class: "sol-strip-num", text: String(cnt) }),
          el("span", { class: "sol-strip-unit", text: t.unit })
        )
      ));
    });
  }

  function buildActCard(it, index) {
    var head = el("div", { class: "act-head" },
      el("time", { class: "act-date", datetime: it.date, text: it.dateText || compactDate(it.date) })
    );
    (it.types || []).forEach(function (t) {
      var label = SOL_TYPE_LABELS[t];
      if (!label) return;
      head.appendChild(el("span", { class: "act-type act-type--" + t, text: label }));
    });
    if (it.statusText) {
      var stCls = it.status === "종료" ? "act-status--closed" : "act-status--open";
      head.appendChild(el("span", { class: "act-status " + stCls, text: it.statusText }));
    }

    var foot = el("div", { class: "act-foot" });
    (it.relatedCases || []).forEach(function (n) {
      var label = "#" + pad2(n);
      foot.appendChild(el("button", {
        type: "button",
        class: "act-case-btn",
        "data-case-jump": String(n),
        "aria-label": label + " 사건 아카이브 카드로 이동",
        title: label + " 사건 아카이브로 이동"
      }, label));
    });
    if (it.link && it.link.url) {
      foot.appendChild(el("a", {
        class: "act-link",
        href: it.link.url,
        target: "_blank",
        rel: "noopener noreferrer",
        "aria-label": (it.link.label || "원문") + " (새 창)"
      }, (it.link.label || "원문") + " ↗"));
    } else if (it.status === "미러 노출") {
      foot.appendChild(el("span", { class: "act-nolink", text: "개별 원문 링크 없음 · 미러 노출" }));
    } else {
      foot.appendChild(el("span", { class: "act-nolink", text: "원문 링크 없음" }));
    }

    return el("article", {
      class: "act-card",
      id: "act-" + it.id,
      "data-act-id": it.id,
      style: "animation-delay:" + Math.min(index, 6) * 35 + "ms"
    },
      head,
      el("h3", { class: "act-title", text: it.title }),
      el("p", { class: "act-desc", text: it.summary }),
      foot
    );
  }

  /* ✊ 연대 행동 밴드 — 진행 중(모집 중)인 연대만 눈에 띄게 표시 */
  function daysUntilKST(iso) {
    if (!iso) return null;
    var today = todayKST();
    var a = Date.parse(today + "T00:00:00Z");
    var b = Date.parse(String(iso).slice(0, 10) + "T00:00:00Z");
    if (isNaN(a) || isNaN(b)) return null;
    return Math.round((b - a) / 86400000);
  }

  function ddayLabel(iso) {
    var n = daysUntilKST(iso);
    if (n === null) return "";
    if (n > 0) return "D-" + n;
    if (n === 0) return "D-DAY";
    return "D+" + Math.abs(n);
  }

  function renderSolidarityBand() {
    if (!els.solidarityActions) return;
    var today = todayKST();
    var actions = state.solidarity.filter(function (it) {
      if (it.status !== "모집 중") return false;
      if (it.deadline && String(it.deadline) < today) return false;
      return true;
    });
    /* [심플 시안 2026-12-26] 접힌 '연대 행동' 줄에 모집 현황 한 줄 표시 */
    var bandMeta = $("#solidarity-fold-meta");
    if (bandMeta) {
      if (!actions.length) {
        bandMeta.textContent = "모집 중 없음";
      } else {
        var d0 = actions[0].deadline ? ddayLabel(actions[0].deadline) : "";
        bandMeta.textContent = "모집 중 " + actions.length + "건" + (d0 ? " · " + d0 : "");
      }
    }
    els.solidarityActions.replaceChildren();
    if (!actions.length) {
      els.solidarityActions.hidden = true;
      if (els.solidarityEmpty) els.solidarityEmpty.hidden = false;
      return;
    }
    if (els.solidarityEmpty) els.solidarityEmpty.hidden = true;
    els.solidarityActions.hidden = false;
    actions.forEach(function (it) {
      var dl = ddayLabel(it.deadline);
      var head = el("div", { class: "sa-head" },
        el("span", { class: "sa-badge", text: "모집 중" }),
        dl ? el("span", { class: "sa-dday", text: dl }) : null,
        it.deadlineText ? el("span", { class: "sa-deadline", text: it.deadlineText }) : null
      );
      var body = el("div", { class: "sa-body" },
        head,
        el("p", { class: "sa-title", text: it.title }),
        el("p", { class: "sa-desc", text: it.summary || "" })
      );
      var foot = el("div", { class: "sa-foot" });
      (it.relatedCases || []).forEach(function (n) {
        foot.appendChild(el("button", {
          type: "button",
          class: "sa-case-btn",
          "data-case-jump-band": String(n),
          "aria-label": "#" + pad2(n) + " 사건 카드로 이동"
        }, "#" + pad2(n) + " 사건 보기"));
      });
      if (it.link && it.link.url) {
        foot.appendChild(el("a", {
          class: "sa-link",
          href: it.link.url,
          target: "_blank",
          rel: "noopener noreferrer",
          "aria-label": (it.link.label || "원문") + "에서 확인 (새 창)"
        }, (it.link.label || "원문") + "에서 확인 ↗"));
      }
      els.solidarityActions.appendChild(el("article", {
        class: "solidarity-action",
        "data-band-id": it.id || ""
      }, body, foot));
    });
  }

  function sourceLinkRow(sources, cls) {
    var row = el("div", { class: cls || "pf-sources" });
    (sources || []).forEach(function (src) {
      row.appendChild(el("a", {
        class: "pf-source-link",
        href: src.url,
        target: "_blank",
        rel: "noopener noreferrer",
        "aria-label": (src.outlet || "보도") + " " + (src.date || "") + " (새 창)"
      }, (src.outlet || "보도") + (src.date ? " " + src.date : "") + " ↗"));
    });
    return row;
  }

  function buildPfArchiveItem(a, idx) {
    var summary = el("summary", { class: "pf-archive-summary" },
      el("span", { class: "pf-badge pf-badge--archive", text: a.badge || "창립 이전 아카이빙 · 직접 연대 아님" }),
      el("span", { class: "pf-archive-name", text: a.title }),
      a.resultLine ? el("span", { class: "pf-archive-result", text: a.resultLine }) : null,
      el("span", { class: "pf-chevron", "aria-hidden": "true", text: "▾" })
    );
    var body = el("div", { class: "pf-archive-body" });
    if (a.incidentShort) body.appendChild(el("p", { class: "pf-card-meta", text: "발생 " + a.incidentShort }));
    if (a.facts && a.facts.length) {
      var ul = el("ul", { class: "pf-facts" });
      a.facts.forEach(function (x) { ul.appendChild(el("li", { text: x })); });
      body.appendChild(el("div", { class: "pf-arrow-block" },
        el("p", { class: "pf-arrow-label", text: "사실 요약" }), ul));
    }
    if (a.opinion && a.opinion.length) {
      var ol = el("ul", { class: "pf-opinions" });
      a.opinion.forEach(function (x) { ol.appendChild(el("li", { text: x })); });
      body.appendChild(el("div", { class: "pf-arrow-block pf-arrow-block--opinion" },
        el("p", { class: "pf-arrow-label", text: "기억할 이유 · [비호 해설·의견]" }), ol));
    }
    if (a.sources && a.sources.length) body.appendChild(sourceLinkRow(a.sources, "pf-sources"));
    return el("details", { class: "pf-archive-item", id: "pf-item-" + (a.id || idx) }, summary, body);
  }

  function renderPreFounding() {
    var host = els.solPreFounding;
    if (!host) return;
    var pf = state.preFounding;
    if (!pf) { host.hidden = true; return; }
    host.hidden = false;
    host.replaceChildren();
    var partial = pf.partialSolidarityCases || [];
    var archive = pf.archive || [];
    var directCount = state.solidarity.length;

    host.appendChild(el("div", { class: "pf-summary pf-summary--single", role: "list", "aria-label": "비호 직접 연대 집계" },
      el("div", { class: "pf-cell pf-cell--direct", role: "listitem" },
        el("span", { class: "pf-cell-label", text: "비호 직접 연대" }),
        el("span", { class: "pf-cell-value" }, el("strong", { text: String(directCount) }), el("span", { text: "건" }))
      )
    ));

    partial.forEach(function (c) {
      var card = el("article", { class: "pf-card pf-card--partial" });
      card.appendChild(el("div", { class: "pf-badges" },
        el("span", { class: "pf-badge pf-badge--case", text: "#" + pad2(c.caseNumber) + " 사건" })
      ));
      card.appendChild(el("h4", { class: "pf-card-title", text: c.title }));
      if (c.metaText) card.appendChild(el("p", { class: "pf-card-meta", text: c.metaText }));
      if (c.resultLine) card.appendChild(el("p", { class: "pf-result-line" },
        el("span", { class: "pf-result-label", text: "원문 확인 결과" }), c.resultLine));
      if (c.summary) card.appendChild(el("p", { class: "pf-desc", text: c.summary }));
      card.appendChild(el("div", { class: "pf-links" },
        el("button", { type: "button", class: "pf-btn pf-btn--primary", "data-pf-case-filter": String(c.caseNumber) }, "연대 기록 " + (c.relatedSolidarityIds || []).length + "건 보기"),
        el("button", { type: "button", class: "pf-btn", "data-pf-case-jump": String(c.caseNumber) }, "#" + pad2(c.caseNumber) + " 사건 카드 보기")
      ));
      var recs = el("ul", { class: "pf-records", "aria-label": "#" + pad2(c.caseNumber) + " 관련 직접 연대 기록" });
      (c.records || []).forEach(function (r) {
        recs.appendChild(el("li", { class: "pf-rec" },
          el("span", { class: "pf-rec-id", text: r.id }),
          el("span", { class: "pf-rec-date", text: r.dateText }),
          el("span", { class: "pf-rec-title", text: r.title })
        ));
      });
      card.appendChild(recs);
      if (c.sources && c.sources.length) card.appendChild(sourceLinkRow(c.sources, "pf-sources"));
      host.appendChild(card);
    });

    if (archive.length) {
      host.appendChild(el("div", { class: "pf-archive-head" },
        el("h4", { class: "pf-archive-title", text: pf.sectionTitle || "비호 창립 이전 주요 사건 아카이빙 (2024.08.14 이전 · 직접 연대 아님)" }),
        el("p", { class: "pf-archive-count", text: pf.sectionCountText || "9건 · 별도 집계 (비호 직접 연대 96건에 합산하지 않음)" })
      ));
      archive.forEach(function (a, i) { host.appendChild(buildPfArchiveItem(a, i)); });
    }
  }

  function renderSolidarity() {
    if (!els.solList) return;
    if (state.solFailed) {
      if (els.solResultLine) els.solResultLine.textContent = "연대 기록 데이터를 불러오지 못했습니다.";
      if (els.solEmpty) els.solEmpty.hidden = false;
      return;
    }

    renderSolidaritySummary();
    renderPreFounding();
    $$('[data-tab-count="solidarity"]').forEach(function (n) { n.textContent = state.solidarity.length + "건"; });

    var baseYear = state.solidarity.filter(function (it) { return solMatches(it, "year"); });
    var yearWrap = els.solYearChips;
    yearWrap.replaceChildren();
    yearWrap.appendChild(buildChip("전체 연도", baseYear.length, state.solYear === "all", { solYear: "all" }));
    solYears().forEach(function (y) {
      var cnt = baseYear.filter(function (it) { return solYearOf(it) === y; }).length;
      yearWrap.appendChild(buildChip(y, cnt, state.solYear === y, { solYear: y }));
    });

    var baseType = state.solidarity.filter(function (it) { return solMatches(it, "type"); });
    var typeWrap = els.solTypeChips;
    typeWrap.replaceChildren();
    typeWrap.appendChild(buildChip("전체 유형", baseType.length, state.solType === "all", { solType: "all" }));
    SOL_TYPES.forEach(function (t) {
      var cnt = baseType.filter(function (it) { return (it.types || []).indexOf(t.key) !== -1; }).length;
      var active = state.solType === t.key;
      var chip = buildChip(t.label, cnt, active, { solType: t.key });
      if (active) chip.setAttribute("title", "다시 누르면 전체 유형으로 돌아갑니다");
      typeWrap.appendChild(chip);
    });

    var caseRow = els.solCaseChips;
    caseRow.replaceChildren();
    if (state.solCase !== null) {
      caseRow.hidden = false;
      caseRow.appendChild(el("span", { class: "sol-case-chip" },
        "#" + pad2(state.solCase) + " 사건 연관 활동",
        el("button", { type: "button", "data-sol-case-clear": "1", "aria-label": "#" + pad2(state.solCase) + " 사건 필터 해제", text: "×" })
      ));
    } else {
      caseRow.hidden = true;
    }

    var filtered = state.solidarity.filter(function (it) { return solMatches(it, null); });
    var list = els.solList;
    list.replaceChildren();
    filtered.forEach(function (it, i) { list.appendChild(buildActCard(it, i)); });

    if (els.solEmpty) els.solEmpty.hidden = filtered.length > 0;

    var bits = [filtered.length + "건"];
    if (state.solType !== "all") bits.push(SOL_TYPE_LABELS[state.solType] || state.solType);
    if (state.solYear !== "all") bits.push(state.solYear);
    if (state.solCase !== null) bits.push("#" + pad2(state.solCase) + " 사건");
    els.solResultLine.textContent = bits.join(" · ") + " · 최신 활동순";

    var resetActive = state.solYear !== "all" || state.solType !== "all" || state.solCase !== null;
    if (els.solResetInline) els.solResetInline.hidden = !resetActive;
  }

  function setSolYear(y) {
    state.solYear = y;
    renderSolidarity();
  }

  function setSolType(t) {
    if (t === "all") state.solType = "all";
    else state.solType = (state.solType === t) ? "all" : t;
    renderSolidarity();
  }

  function resetSolidarityFilters() {
    state.solYear = "all";
    state.solType = "all";
    state.solCase = null;
    renderSolidarity();
  }

  /* 상위 메인 전환 탭: 사건 아카이브 ↔ 연대 기록 ↔ 정책·입법 */
  var VIEWS = ["cases", "solidarity", "policy"];
  function showView(view) {
    if (VIEWS.indexOf(view) === -1) view = "cases";
    state.view = view;
    $$(".view-tab").forEach(function (tab) {
      var on = tab.dataset.view === view;
      tab.classList.toggle("is-active", on);
      tab.setAttribute("aria-selected", on ? "true" : "false");
      tab.tabIndex = on ? 0 : -1;
    });
    if (els.panelCases) els.panelCases.hidden = view !== "cases";
    if (els.panelSolidarity) els.panelSolidarity.hidden = view !== "solidarity";
    if (els.panelPolicy) els.panelPolicy.hidden = view !== "policy";
  }

  /* 정책·입법 탭 건수 배지 — 실제 카드 수를 그대로 반영 */
  function renderPolicyCount() {
    var panel = els.panelPolicy || $("#panel-policy");
    var count = panel ? panel.querySelectorAll(".policy-card").length : 0;
    $$('[data-tab-count="policy"]').forEach(function (n) { n.textContent = count + "건"; });
  }

  /* ---------- 정책·입법 동향 2축 필터 (성격 × 대상) ---------- */
  var POLICY_KIND_LABELS = { all: "전체", legis: "입법", policy: "정책" };
  var POLICY_TARGET_LABELS = { all: "전체", punish: "가해자 처벌·교정", victim: "피해자 보호·지원", system: "공통·제도" };

  function policyKindOf(card) {
    return (card.dataset.policyKind || "") === "legis" ? "legis" : "policy";
  }

  function renderPolicyFilter() {
    var panel = els.panelPolicy || $("#panel-policy");
    if (!panel) return;
    var cards = $$(".policy-card", panel);
    var shown = 0;
    cards.forEach(function (card) {
      var okKind = state.policyKind === "all" || policyKindOf(card) === state.policyKind;
      var targets = (card.dataset.policyTarget || "").split(/\s+/).filter(Boolean);
      var okTarget = state.policyTarget === "all" || targets.indexOf(state.policyTarget) !== -1;
      var show = okKind && okTarget;
      card.hidden = !show;
      if (show) shown += 1;
    });
    $$(".policy-group", panel).forEach(function (g) {
      var any = $$(".policy-card", g).some(function (c) { return !c.hidden; });
      g.hidden = !any;
    });
    var empty = $("#policy-filter-empty");
    if (empty) empty.hidden = shown > 0;
    var line = $("#policy-filter-result");
    if (line) {
      var bits = ["정책·입법 동향 " + shown + "건"];
      if (state.policyKind !== "all") bits.push("성격: " + POLICY_KIND_LABELS[state.policyKind]);
      if (state.policyTarget !== "all") bits.push("대상: " + POLICY_TARGET_LABELS[state.policyTarget]);
      line.textContent = bits.join(" · ");
    }
    $$("[data-policy-kind-filter]", panel).forEach(function (b) {
      var on = b.dataset.policyKindFilter === state.policyKind;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    $$("[data-policy-target-filter]", panel).forEach(function (b) {
      var on = b.dataset.policyTargetFilter === state.policyTarget;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  function openSolidarityView() {
    state.solCase = null;
    showView("solidarity");
    renderSolidarity();
  }

  function openSolidarityForCase(num) {
    var n = Number(num);
    if (!n) return;
    state.solYear = "all";
    state.solType = "all";
    state.solCase = n;
    showView("solidarity");
    renderSolidarity();
    if (els.solResultLine && els.solResultLine.scrollIntoView) {
      els.solResultLine.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function jumpToCaseFromSolidarity(numStr) {
    showView("cases");
    jumpToCase(numStr);
  }

  function syncTypeButtons() {
    $$(".filter").forEach(function (btn) {
      var active = btn.dataset.type === state.type;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  function setType(type) {
    state.type = type;
    if (type !== "criminal") state.stage = "all";
    syncTypeButtons();
    render();
  }

  function setStage(stage) {
    state.type = "criminal";
    state.stage = stage;
    syncTypeButtons();
    render();
  }

  function setYear(year) {
    state.year = year;
    render();
  }

  function setRegion(region) {
    state.region = region;
    render();
  }

  function setCrimeType(crime) {
    if (crime === "all") state.crimeType = "all";
    else state.crimeType = (state.crimeType === crime) ? "all" : crime;
    render();
  }

  function setQuery(value) {
    state.query = value;
    els.searchClear.hidden = !value;
    render();
  }

  function clearAllFilters() {
    els.searchInput.value = "";
    els.searchClear.hidden = true;
    state.query = "";
    state.stage = "all";
    state.year = "all";
    state.region = "all";
    state.crimeType = "all";
    state.metric = "all";
    state.type = "all";
    syncTypeButtons();
    render();
  }

  function resetAll() {
    clearAllFilters();
    els.searchInput.focus();
  }

  var flashTimer = null;

  /* 기일 보드 클릭: 필터를 풀고 해당 사건 카드를 펼쳐 부드럽게 안내 */
  function jumpToCase(numStr) {
    var num = Number(numStr);
    if (!num) return;
    var filtered = state.type !== "all" || state.stage !== "all" || state.year !== "all" ||
      state.region !== "all" || state.crimeType !== "all" || state.metric !== "all" || !!normalizeQuery(state.query);
    if (filtered) clearAllFilters();

    var card = document.querySelector('.case-card[data-case-number="' + num + '"]');
    if (!card) return;
    var details = card.querySelector("details.case-details");
    if (details) details.open = true;

    $$(".case-card.is-flash").forEach(function (other) {
      if (other !== card) other.classList.remove("is-flash");
    });
    card.scrollIntoView({ behavior: "smooth", block: "start" });
    card.classList.add("is-flash");
    if (flashTimer) window.clearTimeout(flashTimer);
    flashTimer = window.setTimeout(function () {
      card.classList.remove("is-flash");
      flashTimer = null;
    }, 1800);
  }

  function scrollToArchiveList() {
    if (els.resultLine && els.resultLine.scrollIntoView) {
      els.resultLine.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function bindEvents() {
    $$(".filter").forEach(function (btn) {
      btn.addEventListener("click", function () { setType(btn.dataset.type); });
    });

    $$("[data-strip-type]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var t = btn.dataset.stripType;
        state.stage = "all";
        if (t === "criminal") {
          state.type = "criminal";
          syncTypeButtons();
          render();
        } else {
          setType(t);
        }
        scrollToArchiveList();
      });
    });

    $$("[data-strip-stage]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        setStage(btn.dataset.stripStage);
        scrollToArchiveList();
      });
    });

    /* 페미사이드 지표 3종 필터 · 유형별 집계 접이식 패널 */
    $$("[data-metric-filter]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var key = btn.dataset.metricFilter;
        state.metric = (state.metric === key) ? "all" : key;
        render();
        scrollToArchiveList();
      });
    });

    if (els.metricBars) {
      els.metricBars.addEventListener("click", function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest("button[data-metric-cat]") : null;
        if (!btn) return;
        var key = "cat:" + btn.dataset.metricCat;
        state.metric = (state.metric === key) ? "all" : key;
        render();
        scrollToArchiveList();
      });
    }

    /* [심플 시안 2026-12-26] '세부 집계 보기'는 네이티브 details/summary로 동작(클릭 핸들러 없음) */
    if (els.metricToggle && els.metricDetails) {
      els.metricDetails.addEventListener("toggle", function () {
        var open = els.metricDetails.open;
        els.metricToggle.setAttribute("aria-expanded", open ? "true" : "false");
        els.metricToggle.classList.toggle("is-open", open);
        if (els.metricStrip) els.metricStrip.classList.toggle("is-open", open);
      });
    }

    els.stageChips.addEventListener("click", function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest("button[data-stage]") : null;
      if (!btn) return;
      setStage(btn.dataset.stage);
    });

    els.yearChips.addEventListener("click", function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest("button[data-year]") : null;
      if (!btn) return;
      setYear(btn.dataset.year);
    });

    els.regionChips.addEventListener("click", function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest("button[data-region]") : null;
      if (!btn) return;
      setRegion(btn.dataset.region);
    });

    els.crimeChips.addEventListener("click", function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest("button[data-crime]") : null;
      if (!btn) return;
      setCrimeType(btn.dataset.crime);
    });

    if (els.resetInline) els.resetInline.addEventListener("click", resetAll);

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

    if (els.hearingBoardList) {
      els.hearingBoardList.addEventListener("click", function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest("button[data-case-number]") : null;
        if (!btn) return;
        jumpToCase(btn.dataset.caseNumber);
      });
    }

    /* 상위 메인 전환 탭 */
    $$(".view-tab").forEach(function (tab) {
      tab.addEventListener("click", function () {
        if (tab.dataset.view === "solidarity") openSolidarityView();
        else showView(tab.dataset.view);
      });
      tab.addEventListener("keydown", function (ev) {
        if (ev.key !== "ArrowLeft" && ev.key !== "ArrowRight" && ev.key !== "Home" && ev.key !== "End") return;
        ev.preventDefault();
        var tabs = $$(".view-tab");
        var i = tabs.indexOf(tab);
        var next;
        if (ev.key === "Home") next = tabs[0];
        else if (ev.key === "End") next = tabs[tabs.length - 1];
        else next = tabs[(i + (ev.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
        if (next) { next.focus(); next.click(); }
      });
    });

    /* 연대 기록: 요약 스트립 · 유형/연도 칩 · 사건 필터 */
    if (els.solSummary) {
      els.solSummary.addEventListener("click", function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest("button[data-sol-type]") : null;
        if (!btn) return;
        setSolType(btn.dataset.solType);
        if (els.solResultLine && els.solResultLine.scrollIntoView) {
          els.solResultLine.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    }
    if (els.solTypeChips) {
      els.solTypeChips.addEventListener("click", function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest("button[data-sol-type]") : null;
        if (!btn) return;
        setSolType(btn.dataset.solType);
      });
    }
    if (els.solYearChips) {
      els.solYearChips.addEventListener("click", function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest("button[data-sol-year]") : null;
        if (!btn) return;
        setSolYear(btn.dataset.solYear);
      });
    }
    if (els.solCaseChips) {
      els.solCaseChips.addEventListener("click", function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest("button[data-sol-case-clear]") : null;
        if (!btn) return;
        state.solCase = null;
        renderSolidarity();
      });
    }
    if (els.solList) {
      els.solList.addEventListener("click", function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest("button[data-case-jump]") : null;
        if (!btn) return;
        jumpToCaseFromSolidarity(btn.dataset.caseJump);
      });
    }
    var polFilters = $("#policy-filters");
    if (polFilters) {
      polFilters.addEventListener("click", function (ev) {
        var kb = ev.target && ev.target.closest ? ev.target.closest("button[data-policy-kind-filter]") : null;
        if (kb) { state.policyKind = kb.dataset.policyKindFilter; renderPolicyFilter(); return; }
        var tb = ev.target && ev.target.closest ? ev.target.closest("button[data-policy-target-filter]") : null;
        if (tb) { state.policyTarget = tb.dataset.policyTargetFilter; renderPolicyFilter(); }
      });
    }
    if (els.solPreFounding) {
      els.solPreFounding.addEventListener("click", function (ev) {
        var fbtn = ev.target && ev.target.closest ? ev.target.closest("button[data-pf-case-filter]") : null;
        if (fbtn) {
          state.solYear = "all";
          state.solType = "all";
          state.solCase = Number(fbtn.dataset.pfCaseFilter);
          renderSolidarity();
          if (els.solResultLine && els.solResultLine.scrollIntoView) {
            els.solResultLine.scrollIntoView({ behavior: "smooth", block: "start" });
          }
          return;
        }
        var jbtn = ev.target && ev.target.closest ? ev.target.closest("button[data-pf-case-jump]") : null;
        if (jbtn) jumpToCaseFromSolidarity(jbtn.dataset.pfCaseJump);
      });
    }
    if (els.solResetInline) els.solResetInline.addEventListener("click", resetSolidarityFilters);
    if (els.solReset) els.solReset.addEventListener("click", resetSolidarityFilters);

    /* ✊ 연대 행동 밴드 — 관련 사건 카드로 이동 */
    if (els.solidarityActions) {
      els.solidarityActions.addEventListener("click", function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest("button[data-case-jump-band]") : null;
        if (!btn) return;
        jumpToCase(btn.dataset.caseJumpBand);
      });
    }

    /* 사건 카드 상세 — 연관 연대 활동 링크 */
    if (els.list) {
      els.list.addEventListener("click", function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest("button[data-open-solidarity]") : null;
        if (!btn) return;
        openSolidarityForCase(btn.dataset.openSolidarity);
      });
    }

    /* 각주에서 '처음 오신 분께'로 이동할 때 접힌 안내 박스(와 그 바깥 접힘)를 펼칩니다 */
    $$(".footnote-jump").forEach(function (a) {
      a.addEventListener("click", function () {
        openAncestorFolds($("#how-to-read"));
      });
    });

    /* [심플 시안 2026-12-26] 접힌 details 안쪽으로 이동하는 링크(#upcoming-hearings 등)를 누르면 그 접힘을 엽니다 */
    document.addEventListener("click", function (ev) {
      var a = ev.target && ev.target.closest ? ev.target.closest('a[href^="#"]') : null;
      if (!a) return;
      var id = a.getAttribute("href").slice(1);
      if (!id) return;
      openAncestorFolds(document.getElementById(id));
    });
  }

  /* 대상 요소와 그 상위의 모든 <details>를 엽니다 */
  function openAncestorFolds(node) {
    var p = node;
    while (p && p !== document.body) {
      if (p.tagName === "DETAILS" && !p.open) p.open = true;
      p = p.parentElement;
    }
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

  /* 해시 이동 시 대상 접힘(#report-guide, #upcoming-hearings 등)과 그 바깥 접힘을 엽니다. */
  function openReportGuideFromHash() {
    if (!location.hash) return;
    var id = location.hash.slice(1);
    var t = document.getElementById(id);
    if (t) openAncestorFolds(t);
  }

  /* 맨 위로 버튼 — 우측 하단 고정, 스크롤을 내리면 표시 */
  function initToTop() {
    var btn = $("#to-top");
    if (!btn) return;
    function sync() {
      var y = window.pageYOffset || document.documentElement.scrollTop || 0;
      btn.hidden = y <= 600;
    }
    window.addEventListener("scroll", sync, { passive: true });
    btn.addEventListener("click", function () {
      try { window.scrollTo({ top: 0, behavior: "smooth" }); }
      catch (e) { window.scrollTo(0, 0); }
    });
    sync();
  }

  function init() {
    els.list = $("#case-list");
    els.empty = $("#empty-state");
    els.resultLine = $("#result-line");
    els.searchInput = $("#search-input");
    els.searchClear = $("#search-clear");
    els.resetFilters = $("#reset-filters");
    els.updatedDates = $$("[data-updated-date]");
    els.stageChips = $("#stage-chips");
    els.yearChips = $("#year-chips");
    els.regionChips = $("#region-chips");
    els.crimeChips = $("#crime-chips");
    els.resetInline = $("#reset-filters-inline");
    els.hearingBoard = $("#upcoming-hearings");
    els.hearingBoardList = $("#hearing-board-list");
    els.hearingBoardCount = $("#hearing-board-count");
    els.panelCases = $("#panel-cases");
    els.panelSolidarity = $("#panel-solidarity");
    els.panelPolicy = $("#panel-policy");
    els.tabPolicy = $("#tab-policy");
    els.solSummary = $("#sol-summary");
    els.solYearChips = $("#sol-year-chips");
    els.solTypeChips = $("#sol-type-chips");
    els.solCaseChips = $("#sol-case-chips");
    els.solResultLine = $("#sol-result-line");
    els.solList = $("#sol-list");
    els.solEmpty = $("#sol-empty");
    els.solReset = $("#sol-reset");
    els.solResetInline = $("#sol-reset-inline");
    els.solPreFounding = $("#sol-prefounding");
    els.solidarityActions = $("#solidarity-actions");
    els.solidarityEmpty = $("#solidarity .solidarity-empty");
    els.metricStrip = $("#metric-strip");
    els.metricToggle = $("#metric-toggle");
    els.metricDetails = $("#metric-details");
    els.metricBars = $("#metric-bars");

    bindEvents();
    renderPolicyCount();
    renderPolicyFilter();
    /* details 토글 시 카드에 상태 클래스를 반영 (:has 미지원 브라우저 대체) */
    document.addEventListener("toggle", function (e) {
      var t = e.target;
      if (t && t.classList && t.classList.contains("case-details")) {
        var card = t.closest(".case-card");
        if (card) card.classList.toggle("is-details-open", t.open);
      }
    }, true);
    initToTop();
    window.addEventListener("hashchange", openReportGuideFromHash);
    openReportGuideFromHash();

    var pCases = fetch("data/cases.json?v=20261226-9", { cache: "no-store" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      });
    var pSolid = fetch("data/solidarity.json?v=20261226-9", { cache: "no-store" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .catch(function () {
        state.solFailed = true;
        return null;
      });

    Promise.all([pCases, pSolid])
      .then(function (results) {
        var data = results[0];
        var solid = results[1];
        var cases = Array.isArray(data.cases) ? data.cases.slice() : [];
        cases.sort(function (a, b) {
          var na = Number(a.caseNumber) || 0;
          var nb = Number(b.caseNumber) || 0;
          if (na && nb && na !== nb) return nb - na;
          var da = a.incidentDate || "";
          var db = b.incidentDate || "";
          if (da && db && da !== db) return db.localeCompare(da);
          if (da && !db) return -1;
          if (!da && db) return 1;
          return 0;
        });
        cases.forEach(function (c) { c._hay = buildHaystack(c); });
        state.cases = cases;
        state.meta = data.meta || {};

        var solItems = (solid && Array.isArray(solid.items)) ? solid.items.slice() : [];
        solItems.sort(function (a, b) {
          var byDate = String(b.date || "").localeCompare(String(a.date || ""));
          if (byDate !== 0) return byDate;
          return String(a.id || "").localeCompare(String(b.id || ""));
        });
        state.solidarity = solItems;
        state.preFounding = (solid && solid.preFounding) ? solid.preFounding : null;

        if (data.meta && data.meta.updatedAt && els.updatedDates && els.updatedDates.length) {
          els.updatedDates.forEach(function (t) {
            t.setAttribute("datetime", data.meta.updatedAt);
            t.textContent = data.meta.updatedText || data.meta.updatedAt;
          });
        }

        var namedCount = cases.filter(function (c) {
          return caseType(c) === "criminal" && String((c.suspect || {}).name || "").indexOf("A씨") === -1;
        }).length;
        $$("[data-named-count]").forEach(function (n) { n.textContent = String(namedCount); });
        $$("[data-total-count]").forEach(function (n) { n.textContent = String(cases.length); });

        renderHearingBoard();
        render();
        renderSolidarity();
        renderSolidarityBand();
        showView(state.view);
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
