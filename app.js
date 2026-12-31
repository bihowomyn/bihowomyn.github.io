/* ==========================================================================
   비호 庇護 사법감시 아카이브
   data/cases.json(사건 440건) · data/solidarity.json(연대 98건) · data/policy.json(정책·법안 11건) ·
   data/actions.json(연대서명 7건 · 연대행동 국회청원 9건)을 읽어 첫 화면 · 사건 카드 · 비호 연대 기록 · 연대서명 · 연대행동 · 정책·법안을 그립니다.
   데이터 기준: 440건 병합 반영 (2026-12-31) · 가해자 성별(perpetratorGender) 통계 · 연대서명·연대행동 분리(2026-12-31)
   ========================================================================== */
(function () {
  "use strict";

  var TYPE_LABEL = { criminal: "형사", civil: "민사", survivor: "생존자 형사화" };
  var CRIMINAL_STAGES = ["investigation", "closed", "trial", "sentenced", "confirmed"];

  /* 승인된 형사절차 5단계 + 쉬운 설명 ('수사 종결' 단계 — 공소권 없음 종결 2건, 2026-12-30 신설) */
  var STAGE_DEFS = [
    { key: "investigation", label: "수사 중", desc: "경찰·검찰이 아직 사실을 확인하고 있어요." },
    { key: "closed", label: "수사 종결", desc: "수사가 끝나 기소 여부가 정해지는 단계예요." },
    { key: "trial", label: "재판 중", desc: "법원에서 유죄·무죄와 양형을 다투고 있어요." },
    { key: "sentenced", label: "선고", desc: "판결이 나왔지만 아직 최종 확정 전이에요." },
    { key: "confirmed", label: "확정", desc: "더 다툴 수 없는 최종 판결이에요." }
  ];
  var STAGE_LABEL = {};
  STAGE_DEFS.forEach(function (s) { STAGE_LABEL[s.key] = s.label; });

  /* 2026-12-30 추가: 정렬 3종 · 20건씩 더보기 · 수사 중 180일+ 후속 미확인 표시 */
  var ARCHIVE_PAGE = 20;
  var FOLLOWUP_DAYS = 180;
  var SORT_DEFS = [
    { key: "latest", label: "최신순" },
    { key: "oldest", label: "과거순" },
    { key: "checked", label: "최근 확인순" },
    { key: "hearing", label: "다가오는 재판순" }
  ];
  var SORT_LABEL = {};
  SORT_DEFS.forEach(function (s) { SORT_LABEL[s.key] = s.label; });
  STAGE_LABEL.followup = "수사 중 · 후속 미확인";

  var REGION_ORDER = ["강원권", "수도권", "영남권", "제주권", "충청권", "호남권"];
  var YEAR_ORDER = ["2026", "2025", "2024", "pre2023", "unknown"];
  var YEAR_LABEL = { "2026": "2026년", "2025": "2025년", "2024": "2024년", "pre2023": "2023년 이전", "unknown": "연도 미상" };
  var WD = ["일", "월", "화", "수", "목", "금", "토"];
  var CHECK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.6l4.2 4.2L19 7.2"/></svg>';

  var state = {
    cases: [],
    meta: {},
    solidarity: null,
    policy: null,
    actions: null,
    actionKind: "all",
    f: { type: "all", stage: "all", crime: [], region: "all", year: "all", relation: "all", query: "", sort: "latest" },
    sol: { type: "all", year: "all", query: "", caseNum: null },
    policyKind: "all",
    policyQuery: "",
    visible: ARCHIVE_PAGE,
    renderedTotal: 0,
    shownCount: 0,
    today: ""
  };

  /* ---------- 작은 도우미 ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function pad2(n) { return n < 10 ? "0" + n : String(n); }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === "class") node.className = v;
        else if (k === "text") node.textContent = v;
        else if (k === "html") node.innerHTML = v;
        else if (k === "dataset") { Object.keys(v).forEach(function (d) { node.dataset[d] = v[d]; }); }
        else if (k === "on") { Object.keys(v).forEach(function (evt) { node.addEventListener(evt, v[evt]); }); }
        else node.setAttribute(k, v === true ? "" : String(v));
      });
    }
    for (var i = 2; i < arguments.length; i++) append(node, arguments[i]);
    return node;
  }
  function append(node, child) {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) { child.forEach(function (c) { append(node, c); }); return; }
    if (typeof child === "string" || typeof child === "number") { node.appendChild(document.createTextNode(String(child))); return; }
    node.appendChild(child);
  }

  function todayKST() {
    try {
      var iso = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" });
      if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
    } catch (e) { /* 시간대 옵션 미지원 대비 */ }
    return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  }
  function daysFrom(iso) {
    var a = Date.parse(state.today + "T00:00:00Z");
    var b = Date.parse(String(iso || "").slice(0, 10) + "T00:00:00Z");
    if (isNaN(a) || isNaN(b)) return null;
    return Math.round((b - a) / 86400000);
  }
  function dateParts(iso) {
    var p = String(iso || "").split("-");
    var y = Number(p[0]), m = Number(p[1]), d = Number(p[2]);
    if (!y || !m || !d) return null;
    return { y: y, m: m, d: d, wd: WD[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] };
  }
  function boardDateText(iso) {
    var p = dateParts(iso);
    if (!p) return String(iso || "");
    return p.y + ". " + p.m + ". " + p.d + ".(" + p.wd + ")";
  }
  function timeFrom(text) {
    var m = String(text || "").match(/(\d{1,2}):(\d{2})/);
    return m ? m[1] + ":" + m[2] : "";
  }
  function timeMinutes(text) {
    var t = timeFrom(text);
    if (!t) return null;
    var p = t.split(":");
    return Number(p[0]) * 60 + Number(p[1]);
  }
  function shortenCourt(name) {
    return String(name || "").replace(/고등법원/g, "고법").replace(/지방법원/g, "지법").replace(/\s+/g, " ").trim();
  }
  function validDate(value) { return /^\d{4}(?:-\d{2})?(?:-\d{2})?$/.test(String(value || "")) ? String(value) : ""; }
  function compactDate(iso) { return String(iso || "").slice(0, 10).replace(/-/g, "."); }
  function normalizeDay(value) {
    var s = validDate(value);
    if (!s) return "";
    if (s.length === 4) return s + "-01-01";
    if (s.length === 7) return s + "-01";
    return s;
  }
  function dateDot(iso) {
    var p = dateParts(iso);
    return p ? p.y + ". " + pad2(p.m) + ". " + pad2(p.d) + "." : "";
  }

  /* ---------- 분류 도우미 ---------- */
  function typeOf(c) { return TYPE_LABEL[c.caseType] ? c.caseType : "criminal"; }
  function stageKeyOf(c) {
    if (typeOf(c) !== "criminal") return null;
    return CRIMINAL_STAGES.indexOf(c.processStage) !== -1 ? c.processStage : null;
  }
  function stageBadgeText(c) {
    var t = typeOf(c);
    if (t === "criminal") {
      var base = STAGE_LABEL[stageKeyOf(c)] || c.processStageLabel || c.phaseLabel || "단계 미확인";
      return followupInfoOf(c) ? base + " · 후속 미확인" : base;
    }
    var label = c.phaseLabel || "";
    if (t === "civil") {
      if (/확정/.test(label)) return "민사 확정";
      if (/1심|진행/.test(label)) return "민사 재판 중";
      return "소송 진행";
    }
    return c.phaseLabel || "생존자 형사화";
  }
  /* 180일+ 후속 미확인 — 수사 중(investigation) 사건 가운데, 타임라인에 날짜가 적힌
     마지막 공개 절차(없으면 발생일)로부터 기준일(오늘, KST)까지 FOLLOWUP_DAYS일 이상 지나도록
     기소·송치 등 후속 절차가 공개 기록으로 확인되지 않은 사건. */
  function lastPublicStepDate(c) {
    var latest = "";
    (c.timeline || []).forEach(function (t) {
      var d = normalizeDay(t.date);
      if (d && d > latest) latest = d;
    });
    return latest || normalizeDay(c.incidentDate) || normalizeDay(c.verifiedAt);
  }
  function followupInfoOf(c) {
    if (stageKeyOf(c) !== "investigation") return null;
    var last = lastPublicStepDate(c);
    if (!last) return null;
    var diff = daysFrom(last);
    if (diff === null) return null;
    var elapsed = -diff;
    if (elapsed < FOLLOWUP_DAYS) return null;
    return { last: last, lastText: dateDot(last), days: elapsed };
  }
  /* 심급 — 데이터에 따로 필드가 없어 카드의 진행 단계 표기(stageLabel)·재판 기록(court.instance)·
     타임라인 라벨에서 '표기된 그대로' 읽어 냅니다. 추측으로 만들지 않습니다. */
  function instanceOf(c) {
    var t = typeOf(c);
    var st = String(c.stageLabel || "");
    var tr = c.trialRecord || {};
    var courtInst = (tr.court && tr.court.instance) || "";
    var tlLabels = (c.timeline || []).map(function (x) { return x.label || ""; }).join(" ");
    if (t === "criminal") {
      var ps = c.processStage;
      if (ps === "investigation" || ps === "closed") return "재판 전";
      if (ps === "confirmed") {
        if (/대법원|상고심/.test(st + " " + tlLabels)) return "상고심";
        if (/2심|항소심/.test(st + " " + tlLabels)) return "2심";
        return "확정";
      }
      var src = st + " " + courtInst;
      if (/상고심|대법원/.test(src)) return "상고심";
      if (/항소심|2심/.test(src)) return "2심";
      if (/1심/.test(src)) return "1심";
      if (/상고심|대법원/.test(tlLabels)) return "상고심";
      if (/항소심|2심/.test(tlLabels)) return "2심";
      if (/1심/.test(tlLabels)) return "1심";
      return "심급 미확인";
    }
    if (/1심/.test(st)) return "1심";
    if (/2심|항소심/.test(st)) return "2심";
    if (/확정/.test(st)) return "확정";
    return "";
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

  /* ---------- 기일 계산 ---------- */
  function isHearingTimelineItem(t) {
    if (!t) return false;
    if (t.nonHearing === true) return false;
    if (t.kind === "broadcast") return false;
    if (/방송/.test(t.label || "")) return false;
    return true;
  }
  function isHearingEvent(t) {
    if (!t || !t.date || !isHearingTimelineItem(t)) return false;
    if (["pending", "unconfirmed", "scheduled"].indexOf(t.state) === -1) return false;
    var label = String(t.label || "");
    if (/구속영장|영장|송치|기소|체포|구속|방침|수사|신상공개|범행|조사|포렌식|압수|재신청|처분/.test(label)) return false;
    return /공판|선고|변론|심문|신문|재판|결심|기일|항소|상고|파기|법원/.test(label);
  }
  /* 기일 보드 장소 — live e6fa0f2(2026-12-30 15:40)의 boardCourtInfo 규칙 그대로:
     공개 데이터에 구체 법정 호수 표기가 있으면 그대로 쓰고(승인된 호수만),
     호수 없는 place는 법원·재판부명으로만 쓰되 note·재판 기록에서 추린 법원명이 짧고 멀쩡하면
     그 표시를 그대로 두고 note 문장이 통째로 들어가는 경우(#80)에만 place를 씁니다(호수를 지어내지 않음). */
  function boardCourtName(c, note) {
    var tr = c.trialRecord || {};
    var name = (tr.court && tr.court.courtName) || "";
    if (!name && typeOf(c) === "civil" && c.location) {
      name = String(c.location).split("/")[0].trim();
    }
    if (!name && note) name = String(note).split("·")[0].trim();
    return shortenCourt(name);
  }
  function courtInfo(c, note, place) {
    var p = String(place || "").trim();
    if (p && /\d+\s*호/.test(p)) return { text: p.replace(/\s+/g, " "), hasPlace: true };
    var fallback = boardCourtName(c, note);
    if (p) {
      var pName = shortenCourt(p.replace(/\s*법정\s*$/, ""));
      if (pName && (!fallback || fallback.length > 18 || /—/.test(fallback))) return { text: pName, hasPlace: false };
    }
    return { text: fallback, hasPlace: false };
  }
  function upcomingHearingOf(c) {
    var today = state.today;
    var tr = c.trialRecord || {};
    var nh = tr.nextHearing;
    if (nh && nh.date && nh.date >= today) {
      var ci = courtInfo(c, nh.place || nh.note || "", nh.place);
      return { date: nh.date, dateText: nh.dateText || "", kind: nh.kind || "다음 기일", court: ci.text, hasPlace: ci.hasPlace };
    }
    var list = (c.timeline || []).filter(function (t) {
      return isHearingTimelineItem(t) && t.state !== "done" && t.state !== "unconfirmed" && t.date && t.date >= today;
    }).sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
    if (list.length) {
      var t = list[0];
      var ci2 = courtInfo(c, t.note || "", t.place || "");
      return { date: t.date, dateText: t.dateText || "", kind: t.label || "다음 기일", court: ci2.text, hasPlace: ci2.hasPlace };
    }
    return null;
  }
  function pastUnconfirmedOf(c) {
    if (typeOf(c) === "criminal" && (c.processStage === "investigation" || c.processStage === "closed")) return [];
    return (c.timeline || []).filter(isHearingEvent).filter(function (e) {
      return e.date < state.today && (e.state === "unconfirmed" || e.state === "pending");
    }).sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
  }
  function pastKindLabel(label) {
    var s = String(label || "");
    if (/피고인신문/.test(s)) return "피고인신문";
    if (/증인신문|신문/.test(s)) return "증인신문";
    if (/선고/.test(s)) return "선고";
    if (/결심/.test(s)) return "결심";
    if (/공판/.test(s)) return "공판";
    if (/변론/.test(s)) return "변론";
    if (/심문/.test(s)) return "심문";
    if (/재판/.test(s)) return "재판";
    return "기일";
  }
  function shortMonthDay(iso) {
    var p = String(iso || "").split("-");
    if (p.length < 3) return String(iso || "");
    return Number(p[1]) + ". " + Number(p[2]) + ".";
  }
  function scheduleData() {
    var upcoming = [];
    state.cases.forEach(function (c) {
      var h = upcomingHearingOf(c);
      if (h) upcoming.push({ c: c, h: h });
    });
    upcoming.sort(function (a, b) {
      var byDate = a.h.date.localeCompare(b.h.date);
      if (byDate !== 0) return byDate;
      var ta = timeMinutes(a.h.dateText), tb = timeMinutes(b.h.dateText);
      if (ta !== null && tb !== null && ta !== tb) return ta - tb;
      if (ta !== null && tb === null) return -1;
      if (ta === null && tb !== null) return 1;
      return (Number(a.c.caseNumber) || 0) - (Number(b.c.caseNumber) || 0);
    });
    /* 지난 미확인 기일 — live e6fa0f2처럼 같은 사건의 지난 기일은 사건당 1행으로 묶습니다. */
    var past = [];
    state.cases.forEach(function (c) {
      var items = pastUnconfirmedOf(c);
      if (!items.length) return;
      past.push({ c: c, items: items, latest: items[0] });
    });
    past.sort(function (a, b) {
      var byDate = String(b.latest.date).localeCompare(String(a.latest.date));
      if (byDate !== 0) return byDate;
      return (Number(b.c.caseNumber) || 0) - (Number(a.c.caseNumber) || 0);
    });
    var unknown = state.cases.filter(function (c) {
      if (typeOf(c) !== "criminal" || c.processStage !== "trial") return false;
      if (upcomingHearingOf(c)) return false;
      if (pastUnconfirmedOf(c).length) return false;
      return true;
    }).sort(function (a, b) { return (Number(b.caseNumber) || 0) - (Number(a.caseNumber) || 0); });
    return { upcoming: upcoming, past: past, unknown: unknown };
  }

  /* ---------- 첫 화면: 다가오는 재판 ---------- */
  function scheduleItemNode(entry, compact) {
    var c = entry.c, h = entry.h;
    var dp = dateParts(h.date);
    var time = timeFrom(h.dateText);
    var dateNode = dp
      ? el("span", { class: "sch-date" }, el("strong", { text: dp.y + ". " + dp.m + ". " + dp.d + "." }), el("span", { text: "(" + dp.wd + ")" + (time ? " " + time : "") }))
      : el("span", { class: "sch-date" }, el("strong", { text: boardDateText(h.date) }));
    var metaBits = [h.kind];
    if (h.court) metaBits.push(h.court + (h.hasPlace ? "" : " · 법정 미확인"));
    var num = c.caseNumber || 0;
    var link = el("a", {
      class: "schedule-link",
      href: "#case-" + pad2(num),
      dataset: { caseJump: String(num) },
      "aria-label": boardDateText(h.date) + " " + (time ? time + " " : "") + c.title + " — " + h.kind
    },
      dateNode,
      el("span", { class: "sch-body" },
        el("span", { class: "sch-title" }, el("span", { class: "sch-num", text: "#" + pad2(num) }), c.title),
        el("span", { class: "sch-meta", text: metaBits.join(" · ") })
      ),
      el("span", { class: "sch-arrow", "aria-hidden": "true", text: "〉" })
    );
    return el("li", { class: "schedule-item" }, link);
  }
  function renderUpcoming() {
    var data = scheduleData();
    var upcoming = data.upcoming;
    $("#upcoming-count").textContent = "예정 " + upcoming.length + "건";
    var allUp = $("#schedule-all-upcoming");
    allUp.replaceChildren();
    if (!upcoming.length) allUp.appendChild(el("li", { class: "plain-empty", text: "예정된 기일이 없어요." }));
    upcoming.forEach(function (entry) { allUp.appendChild(scheduleItemNode(entry, true)); });

    var pastEl = $("#schedule-past");
    pastEl.replaceChildren();
    if (!data.past.length) pastEl.appendChild(el("li", { class: "plain-empty", text: "지난 미확인 기일이 없어요." }));
    data.past.forEach(function (group) {
      var c = group.c, items = group.items, t = group.latest;
      var num = c.caseNumber || 0;
      var meta;
      if (items.length > 1) {
        meta = "지난 기일 " + items.length + "회 · " + items.slice().reverse().map(function (x) {
          return pastKindLabel(x.label) + " " + shortMonthDay(x.date);
        }).join(" · ") + "(모두 결과 미확인)";
      } else {
        meta = (t.label || "기일") + " · " + (t.stateText || "결과 미확인") + " · 결과·다음 기일 확인 중";
      }
      pastEl.appendChild(el("li", { class: "plain-item" },
        el("span", { class: "pi-date", text: boardDateText(t.date) }),
        el("button", { type: "button", class: "pi-link", dataset: { caseJump: String(num) }, text: "#" + pad2(num) + " " + c.title }),
        el("span", { class: "pi-meta", text: meta })
      ));
    });

    var unkEl = $("#schedule-unknown");
    unkEl.replaceChildren();
    if (!data.unknown.length) unkEl.appendChild(el("li", { class: "plain-empty", text: "기일 미정 사건이 없어요." }));
    data.unknown.forEach(function (c) {
      var num = c.caseNumber || 0;
      unkEl.appendChild(el("li", { class: "plain-item" },
        el("span", { class: "pi-date", text: "기일 미정" }),
        el("button", { type: "button", class: "pi-link", dataset: { caseJump: String(num) }, text: "#" + pad2(num) + " " + c.title }),
        el("span", { class: "pi-meta", text: c.stageLabel || "" })
      ));
    });

  }

  /* ---------- 첫 화면: 최근 바뀐 사건 (확인일 최신 → 번호 최신) ---------- */
  function recentCases(n) {
    return state.cases.slice().sort(function (a, b) {
      var va = validDate(a.verifiedAt), vb = validDate(b.verifiedAt);
      if (va !== vb) return vb.localeCompare(va);
      return (Number(b.caseNumber) || 0) - (Number(a.caseNumber) || 0);
    }).slice(0, n);
  }
  function renderRecent() {
    var list = $("#recent-list");
    list.replaceChildren();
    recentCases(5).forEach(function (c) {
      var num = c.caseNumber || 0;
      var metaBits = ["확인 " + (validDate(c.verifiedAt) ? compactDate(c.verifiedAt) : "미상"), stageBadgeText(c)];
      var inst = instanceOf(c);
      if (inst && inst !== stageBadgeText(c)) metaBits.push(inst);
      list.appendChild(el("li", { class: "recent-item" },
        el("a", { class: "recent-link", href: "#case-" + pad2(num), dataset: { caseJump: String(num) }, "aria-label": "#" + pad2(num) + " " + c.title + " — 사건 자세히 보기로 이동" },
          el("span", { class: "recent-num", text: "#" + pad2(num) }),
          el("span", { class: "recent-body" },
            el("span", { class: "recent-title", text: c.title }),
            el("span", { class: "recent-meta", text: metaBits.join(" · ") })
          ),
          el("span", { class: "recent-badge", text: TYPE_LABEL[typeOf(c)] }),
          el("span", { class: "recent-arrow", "aria-hidden": "true", text: "〉" })
        )
      ));
    });
  }

  /* ---------- 사건 아카이브: 검색·필터 ---------- */
  function crimeTypesOf(c) { return Array.isArray(c.crimeTypes) ? c.crimeTypes : []; }
  function buildHaystack(c) {
    var s = c.suspect || {}, d = c.disclosure || {};
    var parts = [
      c.title, c.displaySubtitle, c.location, c.charges, c.stageLabel, c.phaseLabel, c.region, c.regionNote,
      crimeTypesOf(c).join(" "), c.badge, c.caseNumberText, c.processStageLabel,
      c.incidentYear ? String(c.incidentYear) : "연도 미상", c.incidentDateText, c.incidentDateNote,
      s.role, s.name, s.descriptor, s.age, d.status, d.dateText, d.note,
      (c.summary || []).join(" "),
      (c.timeline || []).map(function (t) { return [t.label, t.dateText, t.stateText, t.note].join(" "); }).join(" "),
      (c.sources || []).map(function (src) { return [src.outlet, src.title].join(" "); }).join(" ")
    ];
    if (c.trialRecord) {
      var tr = c.trialRecord, court = tr.court || {};
      parts.push(tr.charges, court.courtName, court.panel, court.instance);
      (tr.hearings || []).forEach(function (h) { parts.push(h.kind, h.dateText, h.note); });
      (tr.materialFacts || []).forEach(function (m) { parts.push(m.label, m.text); });
      (tr.defense || []).forEach(function (x) { parts.push(x.point, x.text); });
      (tr.prosecution || []).forEach(function (x) { parts.push(x.stage, x.demand, x.note); });
      (tr.rulings || []).forEach(function (r) { parts.push(r.instance, r.result, (r.reasonSummary || []).join(" ")); });
      (tr.recordPoints || []).forEach(function (p) { parts.push(p.label, p.fact); });
      (tr.sources || []).forEach(function (src) { parts.push(src.outlet, src.title); });
    }
    return parts.filter(Boolean).join(" ").toLowerCase().replace(/\s+/g, " ");
  }
  function normalizeQuery(q) { return String(q || "").trim().toLowerCase().replace(/\s+/g, " "); }
  function matchesFilters(c) {
    var f = state.f;
    if (f.type !== "all" && typeOf(c) !== f.type) return false;
    if (f.stage === "followup") {
      if (!followupInfoOf(c)) return false;
    } else if (f.stage !== "all") {
      if (typeOf(c) !== "criminal" || stageKeyOf(c) !== f.stage) return false;
    }
    if (f.crime.length) {
      var types = crimeTypesOf(c);
      if (!f.crime.some(function (x) { return types.indexOf(x) !== -1; })) return false;
    }
    if (f.region !== "all" && c.region !== f.region) return false;
    if (f.year !== "all" && yearOf(c) !== f.year) return false;
    if (f.relation !== "all" && c.relationCategory !== f.relation) return false;
    var q = normalizeQuery(f.query);
    if (q) {
      if (!c._hay) c._hay = buildHaystack(c);
      if (!q.split(" ").every(function (tok) { return c._hay.indexOf(tok) !== -1; })) return false;
    }
    return true;
  }
  function resetFilters(silent) {
    state.f = { type: "all", stage: "all", crime: [], region: "all", year: "all", relation: "all", query: "", sort: "latest" };
    state.visible = ARCHIVE_PAGE;
    syncSearchInputs();
    if (!silent) renderArchive();
  }
  function syncSearchInputs() {
    var as = $("#archive-search");
    if (as && as.value !== state.f.query) as.value = state.f.query;
    var clr = $("#archive-search-clear");
    if (clr) clr.hidden = !state.f.query;
  }

  /* ---------- 사건 카드 ---------- */
  function metaRow(label, valueNode, extraNote) {
    var dd = el("dd", null, valueNode);
    if (extraNote) dd.appendChild(el("span", { class: "meta-note", text: extraNote }));
    return el("div", null, el("dt", { text: label }), dd);
  }
  function personFrag(suspect) {
    var frag = document.createDocumentFragment();
    if (suspect.name) {
      frag.appendChild(document.createTextNode(suspect.name));
      if (suspect.descriptor || suspect.age) frag.appendChild(el("span", { text: " · " }));
    }
    if (suspect.descriptor) {
      frag.appendChild(document.createTextNode(suspect.descriptor));
      if (suspect.age) frag.appendChild(el("span", { text: " · " }));
    }
    if (suspect.age) frag.appendChild(document.createTextNode(suspect.age));
    return frag;
  }
  function buildTimeline(c, label) {
    var ol = el("ol", { class: "timeline", "aria-label": c.title + " " + label });
    (c.timeline || []).forEach(function (step) {
      var isDone = step.state === "done";
      var isUnconfirmed = step.state === "unconfirmed";
      var pastPending = !isDone && !isUnconfirmed && step.date && step.date < state.today;
      var marker = el("span", { class: "step-marker", "aria-hidden": "true", html: isDone ? CHECK_SVG : null });
      var stateText = isDone ? "완료" : (step.stateText || (pastPending ? "결과 미확인" : "예정"));
      var head = el("div", { class: "step-head" },
        el("span", { class: "step-label", text: step.label || "단계" }),
        el("span", { class: "step-state", text: stateText })
      );
      if (step.date) head.appendChild(el("time", { class: "step-date", datetime: step.date, text: step.dateText || step.date }));
      else head.appendChild(el("span", { class: "step-date", text: step.dateText || "미정" }));
      var body = el("div", { class: "step-body" }, head, step.note ? el("p", { class: "step-note", text: step.note }) : null);
      ol.appendChild(el("li", { class: "timeline-step " + (isDone ? "is-done" : (isUnconfirmed || pastPending ? "is-unconfirmed" : "is-pending")) }, marker, body));
    });
    return ol;
  }
  function parseSrcText(s) {
    var m = String(s || "").match(/^(.*?)\s*((?:19|20)\d{2}[.\-\s]+\d{1,2}[.\-\s]+\d{1,2}\.?)\s*$/);
    return m ? { outlet: m[1], date: m[2] } : null;
  }
  function srcKey(outlet, dateStr) {
    var d = String(dateStr || "").match(/(\d{4})[.\-\s]+(\d{1,2})[.\-\s]+(\d{1,2})/);
    if (!d) return null;
    var o = String(outlet || "").replace(/\(.*?\)/g, "").replace(/\s+/g, "");
    if (!o) return null;
    return o + "|" + d[1] + pad2(Number(d[2])) + pad2(Number(d[3]));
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
  function srcLine(sources, idx) {
    if (!sources || !sources.length) return null;
    var p = el("p", { class: "tr-src" }, el("span", { text: "출처 · " }));
    sources.forEach(function (s, i) {
      if (i > 0) p.appendChild(document.createTextNode(" · "));
      var parsed = parseSrcText(s), url = null;
      if (parsed && idx) { var k = srcKey(parsed.outlet, parsed.date); if (k && idx[k]) url = idx[k]; }
      if (url) p.appendChild(el("a", { href: url, target: "_blank", rel: "noopener noreferrer", text: s }));
      else p.appendChild(el("span", { text: s }));
    });
    return p;
  }
  function trSection(title, bodyChildren, opts) {
    var h = el("h5", null, title);
    if (opts && opts.fact) h.appendChild(el("span", { class: "tr-tag tr-tag--fact", text: "사실" }));
    if (opts && opts.opinion) h.appendChild(el("span", { class: "tr-tag tr-tag--opinion", text: "비호의 해석" }));
    return el("section", { class: "tr-section" }, h, bodyChildren);
  }
  function buildTrialRecord(c) {
    var tr = c.trialRecord;
    var idx = buildSourceIndex((tr.sources || []).concat(c.sources || []));
    var wrap = el("section", { class: "trial-record", "aria-label": "재판 기록" });
    var co = tr.court || {};
    var courtBits = [co.instance, co.courtName, co.panel].filter(Boolean);
    wrap.appendChild(el("div", { class: "trial-head" },
      el("span", { class: "trial-badge", text: "재판 기록" }),
      courtBits.length ? el("span", { class: "trial-court", text: courtBits.join(" · ") }) : null
    ));
    var body = el("div", { class: "trial-body" });

    if (tr.nextHearing) {
      var nh = tr.nextHearing;
      body.appendChild(trSection("다음 기일", el("div", { class: "tr-next" },
        el("strong", { text: nh.dateText || nh.date || "미정" }),
        el("span", { class: "tr-item-label", text: " · " + (nh.kind || "다음 기일") }),
        nh.place ? el("p", { class: "tr-item-sub", text: nh.place }) : null,
        nh.note ? el("p", { class: "tr-item-text", text: nh.note }) : null
      )));
    }
    if (tr.hearings && tr.hearings.length) {
      var hol = el("ol", { class: "tr-items" });
      tr.hearings.forEach(function (h) {
        var li = el("li", { class: "tr-item" },
          el("div", { class: "tr-item-head" },
            el("span", { class: "tr-item-label", text: h.dateText || h.date || "미정" }),
            el("span", { class: "tr-tag", text: (h.kind || "기일") + (h.status ? " · " + h.status : "") })
          ),
          h.note ? el("p", { class: "tr-item-text", text: h.note }) : null,
          srcLine(h.sources, idx)
        );
        hol.appendChild(li);
      });
      body.appendChild(trSection("주요 기일·경과", hol));
    }
    if (tr.materialFacts && tr.materialFacts.length) {
      var mlist = el("div", { class: "tr-items" });
      tr.materialFacts.forEach(function (m) {
        mlist.appendChild(el("div", { class: "tr-item" },
          el("div", { class: "tr-item-head" },
            el("span", { class: "tr-item-label", text: m.label || "사실" }),
            m.basis ? el("span", { class: "tr-tag", text: m.basis }) : null
          ),
          m.text ? el("p", { class: "tr-item-text", text: m.text }) : null,
          srcLine(m.sources, idx)
        ));
      });
      body.appendChild(trSection("핵심 쟁점", mlist, { fact: true }));
    }
    if (tr.defense && tr.defense.length) {
      var dlist = el("div", { class: "tr-items" });
      tr.defense.forEach(function (d) {
        dlist.appendChild(el("div", { class: "tr-item" },
          el("div", { class: "tr-item-head" },
            el("span", { class: "tr-item-label", text: d.point || "주장" }),
            d.attribution ? el("span", { class: "tr-tag", text: d.attribution }) : null
          ),
          d.stage ? el("p", { class: "tr-item-sub", text: d.stage }) : null,
          d.text ? el("p", { class: "tr-item-text", text: d.text }) : null,
          srcLine(d.sources, idx)
        ));
      });
      body.appendChild(trSection("공방 — 피고인·변호인 주장", dlist));
    }
    if ((tr.prosecution && tr.prosecution.length) || tr.prosecutionStatusNote) {
      var plist = el("div", { class: "tr-items" });
      if (tr.prosecution && tr.prosecution.length) {
        tr.prosecution.forEach(function (p) {
          plist.appendChild(el("div", { class: "tr-item" },
            el("div", { class: "tr-item-head" },
              el("span", { class: "tr-item-label", text: p.stage || "구형" }),
              p.demand ? el("span", { class: "tr-tag", text: p.demand }) : null
            ),
            p.date ? el("p", { class: "tr-item-sub", text: p.date }) : null,
            p.note ? el("p", { class: "tr-item-text", text: p.note }) : null,
            srcLine(p.sources, idx)
          ));
        });
      }
      if (tr.prosecutionStatusNote) plist.appendChild(el("p", { class: "tr-empty", text: tr.prosecutionStatusNote }));
      body.appendChild(trSection("구형 — 공소청 검사", plist));
    }
    if ((tr.rulings && tr.rulings.length) || tr.rulingsStatusNote) {
      var rlist = el("div", { class: "tr-items" });
      if (tr.rulings && tr.rulings.length) {
        tr.rulings.forEach(function (r) {
          var box = el("div", { class: "tr-item" },
            el("div", { class: "tr-item-head" },
              el("span", { class: "tr-item-label", text: (r.instance || "판결") + (r.dateText ? " · " + r.dateText : "") })
            )
          );
          if (r.court) box.appendChild(el("p", { class: "tr-item-sub", text: r.court }));
          if (r.result) box.appendChild(el("p", { class: "tr-result", text: r.result }));
          function factor(title, arr) {
            if (!arr || !arr.length) return null;
            var ul = el("ul", { class: "tr-list" });
            arr.forEach(function (x) { ul.appendChild(el("li", { text: x })); });
            return [el("span", { class: "tr-factor-title", text: title }), ul];
          }
          append(box, factor("불리한 양형 사정", r.aggravating));
          append(box, factor("유리한 양형 사정", r.mitigating));
          if (r.reasonSummary && r.reasonSummary.length) {
            var ul = el("ul", { class: "tr-list" });
            r.reasonSummary.forEach(function (x) { ul.appendChild(el("li", { text: x })); });
            box.appendChild(el("span", { class: "tr-factor-title", text: "법원 판단 요지" }));
            box.appendChild(ul);
          }
          append(box, srcLine(r.sources, idx));
          rlist.appendChild(box);
        });
      }
      if (tr.rulingsStatusNote) rlist.appendChild(el("p", { class: "tr-empty", text: tr.rulingsStatusNote }));
      body.appendChild(trSection("판결 요지 — 심급별", rlist, { fact: true }));
    }
    if (tr.separateProceedings && tr.separateProceedings.length) {
      var slist = el("div", { class: "tr-items" });
      tr.separateProceedings.forEach(function (p) {
        var sub = [p.dateText, p.court].filter(Boolean).join(" · ");
        slist.appendChild(el("div", { class: "tr-item" },
          el("div", { class: "tr-item-head" },
            el("span", { class: "tr-item-label", text: p.label || "별도 재판" }),
            el("span", { class: "tr-tag", text: "본 사건과 별개" })
          ),
          sub ? el("p", { class: "tr-item-sub", text: sub }) : null,
          p.status ? el("p", { class: "tr-item-sub", text: p.status }) : null,
          p.text ? el("p", { class: "tr-item-text", text: p.text }) : null,
          srcLine(p.sources, idx)
        ));
      });
      body.appendChild(trSection("별도 재판 — 본 사건 혐의와 분리", slist, { fact: true }));
    }
    /* 기록 포인트·제도·정책 시사점은 데이터에 그대로 남아 있어 접힌 안쪽에 보존합니다. */
    var hasPoints = (tr.recordPoints && tr.recordPoints.length) || (tr.policyImplications && tr.policyImplications.length);
    if (hasPoints) {
      var subBody = el("div", { class: "fold-body" });
      if (tr.recordPoints && tr.recordPoints.length) {
        var ptlist = el("div", { class: "tr-items" });
        tr.recordPoints.forEach(function (p) {
          ptlist.appendChild(el("div", { class: "tr-item" },
            el("div", { class: "tr-item-head" }, el("span", { class: "tr-item-label", text: p.label || "기록" })),
            p.fact ? el("p", { class: "tr-item-text", text: p.fact }) : null,
            srcLine(p.sources, idx)
          ));
        });
        subBody.appendChild(el("span", { class: "tr-factor-title", text: "기록 포인트" }));
        subBody.appendChild(ptlist);
      }
      if (tr.policyImplications && tr.policyImplications.length) {
        var pul = el("ul", { class: "tr-list" });
        tr.policyImplications.forEach(function (x) { pul.appendChild(el("li", { text: x })); });
        subBody.appendChild(el("span", { class: "tr-factor-title", text: "제도·정책 시사점 [비호의 해석]" }));
        subBody.appendChild(pul);
      }
      body.appendChild(el("details", { class: "tr-sub-fold" },
        el("summary", { text: "기록 포인트·제도·정책 시사점 더 보기" }), subBody));
    }
    if (tr.sources && tr.sources.length) {
      var srclist = el("div", { class: "tr-items" });
      tr.sources.forEach(function (src) {
        if (!src || !src.url) return;
        srclist.appendChild(el("a", { href: src.url, target: "_blank", rel: "noopener noreferrer", class: "helper", text: (src.outlet || "보도") + (src.date ? " " + src.date : "") + " — " + (src.title || "") + " ↗" }));
      });
      body.appendChild(trSection("재판 기록 출처", srclist));
    }
    if (tr.verifiedText) body.appendChild(el("p", { class: "tr-verified", text: "재판 기록 확인 · " + tr.verifiedText }));

    wrap.appendChild(body);
    return wrap;
  }

  /* 비호 의견 — 최종 확정 사건에만 데이터가 있습니다. 없으면 섹션을 만들지 않습니다. */
  function justiceViewContent(c) {
    var m = c.meaning || {}, tr = c.trialRecord || {}, jv = c.justiceView || {};
    var omit = jv.commentaryOmit || [];
    var main = jv.opinion || m.assessment || "";
    var solidarity = m.solidarity || "";
    var solidarityLabel = (m.partLabels && m.partLabels.solidarity) || "비호 연대 · 요구";
    var items = (tr.commentary || []).filter(function (x) { return x && x.text && omit.indexOf(x.label) === -1; })
      .map(function (x) { return { label: String(x.label || "").replace(/^사법\s*감시\s*관점\s*—\s*/, "").trim(), text: x.text }; });
    if (!main && !solidarity && !items.length) return null;
    return { main: main, solidarity: solidarity, solidarityLabel: solidarityLabel, items: items };
  }
  function buildJusticeView(c) {
    var jv = justiceViewContent(c);
    if (!jv) return null;
    var wrap = el("section", { class: "justice-view", "aria-label": "사법 감시 관점 — 비호 의견" },
      el("div", { class: "jv-head" },
        el("h4", { class: "jv-title", text: "사법 감시 관점" }),
        el("span", { class: "jv-badge", text: "비호 의견" })
      ),
      el("p", { class: "jv-note", text: "공개된 사실과 분리된 비호의 의견이며, 법원의 공식 판단이 아닙니다." })
    );
    if (jv.main) wrap.appendChild(el("p", { class: "jv-main", text: jv.main }));
    if (jv.solidarity) wrap.appendChild(el("div", { class: "jv-part" }, el("p", { class: "jv-part-label", text: jv.solidarityLabel }), el("p", { class: "jv-text", text: jv.solidarity })));
    if (jv.items.length) {
      var box = el("div", { class: "jv-items" });
      if (jv.main || jv.solidarity) box.appendChild(el("p", { class: "jv-items-title", text: "함께 기록할 감시 지점" }));
      jv.items.forEach(function (x) {
        box.appendChild(el("div", { class: "jv-item" }, x.label ? el("p", { class: "jv-item-label", text: x.label }) : null, el("p", { class: "jv-text", text: x.text })));
      });
      wrap.appendChild(box);
    }
    return wrap;
  }

  function solidarityForCase(num) {
    if (!state.solidarity) return [];
    return state.solidarity.items.filter(function (it) { return (it.relatedCases || []).indexOf(num) !== -1; });
  }

  function buildCaseDetail(c) {
    var type = typeOf(c);
    var suspect = c.suspect || {}, disclosure = c.disclosure || {};
    var num = c.caseNumber || 0;
    var wrap = el("div", { class: "cc-detail", id: "detail-" + pad2(num), hidden: true });

    if (c.displaySubtitle) wrap.appendChild(el("p", { class: "cd-subtitle", text: c.displaySubtitle }));

    /* 현재 상황 + 다음 기일 */
    var statusBlock = el("section", { class: "cd-block", "aria-label": "현재 상황" },
      el("h4", { text: "현재 상황" }),
      el("p", { text: c.stageLabel || c.phaseLabel || "" })
    );
    if (c.processStageNote) statusBlock.appendChild(el("p", { class: "cd-note", text: c.processStageNote }));
    if (!c.incidentDate && c.incidentDateNote) statusBlock.appendChild(el("p", { class: "cd-note", text: c.incidentDateNote }));
    wrap.appendChild(statusBlock);

    /* 사건요약 전체 줄 */
    if (c.summary && c.summary.length) {
      var sumList = el("ul", { class: "summary-list" });
      c.summary.forEach(function (line) { sumList.appendChild(el("li", { text: line })); });
      wrap.appendChild(el("section", { class: "cd-block", "aria-label": "사건요약" }, el("h4", { text: "사건요약" }), sumList));
    }

    /* 기본 정보 */
    var disclosureValue, disclosureNote;
    if ((disclosure.status === "공개" || disclosure.status === "공개명령(신원 비공개)") && disclosure.dateText) {
      disclosureValue = disclosure.dateText; disclosureNote = disclosure.note || "";
    } else if (disclosure.status === "비공개" || disclosure.status === "없음") {
      disclosureValue = "없음(비공개)"; disclosureNote = disclosure.note || "";
    } else {
      disclosureValue = "확인 중"; disclosureNote = disclosure.note || "공개 여부·날짜 확인 중";
    }
    var meta = el("dl", { class: "cd-meta" });
    meta.appendChild(metaRow("사건일자", c.incidentDateText || c.incidentDate || "미정"));
    meta.appendChild(metaRow("발생 지역", (c.region || "지역 미확인") + (c.regionNote ? " · " + c.regionNote : "")));
    if (type === "civil") {
      meta.appendChild(metaRow("당사자 정보", personFrag(suspect), suspect.note || ""));
      meta.appendChild(metaRow("신상공개", disclosureValue, disclosureNote));
    } else if (type === "survivor") {
      meta.appendChild(metaRow("신상공개", disclosureValue, disclosureNote));
      meta.appendChild(metaRow((suspect.role || "생존자") + " 정보", personFrag(suspect), suspect.note || ""));
      meta.appendChild(metaRow("법적 지위", c.legalStatus || "피고인(공판 절차상)"));
    } else {
      meta.appendChild(metaRow("신상공개", disclosureValue, disclosureNote));
      meta.appendChild(metaRow((suspect.role || "피의자") + " 정보", personFrag(suspect), suspect.note || ""));
    }
    var relLabels = (state.meta && state.meta.relationCategoryLabels) || {};
    if (c.relationCategory && relLabels[c.relationCategory]) meta.appendChild(metaRow("가해자와 피해자 관계", relLabels[c.relationCategory]));
    wrap.appendChild(el("section", { class: "cd-block", "aria-label": "기본 정보" }, el("h4", { text: "기본 정보" }), meta));

    /* 형사처리 진행 타임라인 */
    var progressLabel = type === "civil" ? "소송 진행" : "형사처리 진행";
    if (c.timeline && c.timeline.length) {
      wrap.appendChild(el("section", { class: "cd-block", "aria-label": progressLabel }, el("h4", { text: progressLabel }), buildTimeline(c, progressLabel)));
    }

    /* 재판 기록 */
    if (c.trialRecord) wrap.appendChild(buildTrialRecord(c));

    /* 비호 의견 — 최종 확정 사건에만 */
    var jv = buildJusticeView(c);
    if (jv) wrap.appendChild(jv);

    /* 비호 연대 기록 (데이터에 있으면) */
    if (c.bihoSolidarity && c.bihoSolidarity.linked && (c.bihoSolidarity.summary || (c.bihoSolidarity.activities || []).length)) {
      var bs = el("section", { class: "biho-solidarity", "aria-label": "비호 연대 기록" }, el("h5", { text: "비호 연대 기록" }));
      if (c.bihoSolidarity.summary) bs.appendChild(el("p", { class: "helper", text: c.bihoSolidarity.summary }));
      if (c.bihoSolidarity.activities && c.bihoSolidarity.activities.length) {
        var bul = el("ul", { class: "tr-list" });
        c.bihoSolidarity.activities.forEach(function (a) { bul.appendChild(el("li", { text: a })); });
        bs.appendChild(bul);
      }
      wrap.appendChild(bs);
    }

    /* 연관 연대 활동 + 근거 보도 + 확인일 */
    var relatedActs = solidarityForCase(num);
    if (relatedActs.length) {
      wrap.appendChild(el("div", { class: "cd-solidarity-row" },
        el("button", { type: "button", class: "link-btn", dataset: { openSolidarity: String(num) }, "aria-label": "연관 연대 활동 " + relatedActs.length + "건 — 비호 연대 기록에서 보기" },
          "✊ 연관 연대 활동 " + relatedActs.length + "건 보기 〉")
      ));
    }
    var foot = el("footer", { class: "case-foot" });
    var srcWrap = el("div", { class: "source-list" }, el("span", { class: "source-label", text: "근거 보도" }));
    if (!c.sources || !c.sources.length) {
      srcWrap.appendChild(el("span", { class: "helper", text: "공개 보도 확인 중" }));
    } else {
      var items = el("div", { class: "source-items" });
      c.sources.forEach(function (src) {
        var label = (src.outlet || "보도") + (src.date ? " " + src.date : "");
        if (src.url) {
          items.appendChild(el("a", { href: src.url, target: "_blank", rel: "noopener noreferrer", title: src.title || src.outlet, "aria-label": label + " " + (src.title || "") + " (새 창)", text: label + " ↗" }));
        } else {
          items.appendChild(el("span", { title: src.title || src.outlet, text: label }));
        }
      });
      srcWrap.appendChild(items);
    }
    foot.appendChild(srcWrap);
    foot.appendChild(el("span", { class: "verified", text: "마지막 확인 " + (c.verifiedText || c.verifiedAt || "미상") }));
    wrap.appendChild(foot);
    return wrap;
  }

  function buildCard(c) {
    var type = typeOf(c);
    var num = c.caseNumber || 0;
    var stageText = stageBadgeText(c);
    var inst = instanceOf(c);
    var followup = followupInfoOf(c);

    var badges = el("div", { class: "cc-badges" },
      el("span", { class: "badge badge--type badge--" + type, text: TYPE_LABEL[type] }),
      el("span", { class: "badge badge--stage" + (followup ? " badge--followup" : ""), text: stageText })
    );
    if (inst && inst !== stageText) badges.appendChild(el("span", { class: "badge badge--instance", text: inst }));

    var top = el("div", { class: "cc-top" }, badges, el("span", { class: "cc-num", text: "#" + pad2(num) }));
    var title = el("h3", { class: "cc-title", id: "case-title-" + pad2(num), text: c.title });
    var status = el("p", { class: "cc-status", text: c.stageLabel || c.phaseLabel || "" });
    /* 180일+ 후속 미확인 안내 한 줄 — 무죄추정 원칙은 그대로 둡니다. */
    var followupNote = followup ? el("p", { class: "cc-followup", text: "마지막 확인 " + followup.lastText + " 이후 공개된 후속 절차 없음" }) : null;

    var nextNode = null;
    var nh = upcomingHearingOf(c);
    if (nh) {
      var time = timeFrom(nh.dateText);
      var dateStr = boardDateText(nh.date) + (time ? " " + time : "");
      nextNode = el("p", { class: "cc-next" },
        el("span", { class: "nlabel", text: "다음 기일" }),
        dateStr + " · " + nh.kind,
        el("span", { class: "nmeta", text: (nh.court || "법원 미확인") + (nh.hasPlace ? "" : " · 법정 미확인") })
      );
    }

    var types = null;
    if (crimeTypesOf(c).length) {
      types = el("div", { class: "cc-types", "aria-label": "피해 유형" });
      crimeTypesOf(c).forEach(function (t) { types.appendChild(el("span", { class: "tchip", text: t })); });
    }

    var toggle = el("button", {
      type: "button", class: "cc-toggle", "aria-expanded": "false", "aria-controls": "detail-" + pad2(num),
      dataset: { caseToggle: String(num) }
    },
      el("span", { class: "cc-toggle-label", text: "사건 자세히 보기" }),
      el("span", { class: "chev", "aria-hidden": "true", text: "〉" })
    );

    var detail = buildCaseDetail(c);

    var card = el("article", {
      class: "case-card type--" + type + (followup ? " is-followup" : ""),
      id: "case-" + pad2(num),
      dataset: { caseNumber: String(num), followup: followup ? "1" : null },
      "aria-labelledby": "case-title-" + pad2(num),
      tabindex: "-1"
    }, title, top, followupNote, nextNode,
       !nh && !followup && validDate(c.verifiedAt) ? el("p",{class:"last-check",text:"최근 확인  "+compactDate(c.verifiedAt)}) : null,
       status, types, toggle, detail);
    toggle.setAttribute("aria-label",c.title+" 상세 내용");

    return card;
  }

  /* ---------- 정렬 3종 (기본 최신순은 기존 2748af7 표시 순서와 동일) ---------- */
  function compareLatestCases(a, b) {
    var da = validDate(a.incidentDate), db = validDate(b.incidentDate);
    if (da !== db) return db.localeCompare(da);
    return (Number(b.caseNumber) || 0) - (Number(a.caseNumber) || 0);
  }
  function compareOldestCases(a, b) {
    var da = validDate(a.incidentDate), db = validDate(b.incidentDate);
    if (da !== db) {
      if (!da) return 1;
      if (!db) return -1;
      return da.localeCompare(db);
    }
    return (Number(a.caseNumber) || 0) - (Number(b.caseNumber) || 0);
  }
  /* 다가오는 재판순 — 예정 기일이 있는 사건을 가까운 순(같은 날은 시각 빠른 순)으로 위에,
     기일이 없는 사건은 그 아래 최신순으로 둡니다. */
  function compareHearingCases(a, b) {
    var ha = upcomingHearingOf(a), hb = upcomingHearingOf(b);
    if (ha && hb) {
      var byDate = ha.date.localeCompare(hb.date);
      if (byDate !== 0) return byDate;
      var ta = timeMinutes(ha.dateText), tb = timeMinutes(hb.dateText);
      if (ta !== null && tb !== null && ta !== tb) return ta - tb;
      if (ta !== null && tb === null) return -1;
      if (ta === null && tb !== null) return 1;
      return (Number(a.caseNumber) || 0) - (Number(b.caseNumber) || 0);
    }
    if (ha) return -1;
    if (hb) return 1;
    return compareLatestCases(a, b);
  }
  function sortedArchiveCases() {
    var filtered = state.cases.filter(matchesFilters);
    var cmp = state.f.sort === "oldest" ? compareOldestCases : (state.f.sort === "hearing" ? compareHearingCases : compareLatestCases);
    if(state.f.sort==="checked") cmp=function(a,b){
      return validDate(b.verifiedAt).localeCompare(validDate(a.verifiedAt)) || compareLatestCases(a,b);
    };
    return filtered.sort(cmp);
  }

  function renderArchive(opts) {
    var keepVisible = !!(opts && opts.keepVisible);
    if (!keepVisible) state.visible = ARCHIVE_PAGE;
    var list = $("#case-list");
    var filtered = sortedArchiveCases();
    var total = filtered.length;
    var shownCount = Math.min(state.visible, total);
    state.renderedTotal = total;
    state.shownCount = shownCount;
    list.replaceChildren();
    filtered.slice(0, shownCount).forEach(function (c) { list.appendChild(buildCard(c)); });
    $("#empty-state").hidden = total > 0;

    /* 20건씩 더보기 버튼 — 남은 사건이 있을 때만 보입니다. */
    var moreBox = $("#archive-more"), moreBtn = $("#load-more");
    if (moreBox && moreBtn) {
      var hasMore = shownCount < total;
      moreBox.hidden = !hasMore;
      moreBtn.textContent = hasMore ? "더 보기 (현재 " + shownCount + " / 전체 " + total + "건)" : "";
    }
    var sortSel = $("#sort-select");
    if (sortSel && sortSel.value !== state.f.sort) sortSel.value = state.f.sort;

    /* 칩 상태 갱신 */
    $$("#stage-chips .chip").forEach(function (b) {
      var on = b.dataset.stage === state.f.stage;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    $$("#crime-chips .chip").forEach(function (b) {
      var on = state.f.crime.indexOf(b.dataset.crime) !== -1;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    $$("#type-tabs .type-tab").forEach(function (b) {
      var on = b.dataset.typeFilter === state.f.type;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    $$("#region-chips .chip").forEach(function (b) {
      var on = b.dataset.region === state.f.region;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    $$("#year-chips .chip").forEach(function (b) {
      var on = b.dataset.year === state.f.year;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    $$("#relation-chips .chip").forEach(function (b) {
      var on = b.dataset.relation === state.f.relation;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });

    var bits = [total + "건"];
    if (state.f.type !== "all") bits.push(TYPE_LABEL[state.f.type]);
    if (state.f.stage !== "all") bits.push(STAGE_LABEL[state.f.stage] || state.f.stage);
    if (state.f.crime.length) bits.push("유형 " + state.f.crime.join("·"));
    if (state.f.region !== "all") bits.push(state.f.region);
    if (state.f.year !== "all") bits.push(YEAR_LABEL[state.f.year]);
    if (state.f.relation !== "all") bits.push(((state.meta.relationCategoryLabels || {})[state.f.relation]) || "관계");
    if (normalizeQuery(state.f.query)) bits.push("검색어 ‘" + state.f.query.trim() + "’");
    if (state.f.sort !== "latest") bits.push(SORT_LABEL[state.f.sort] || "정렬");
    $("#result-line").textContent = bits.join(" · ");

    var active = state.f.type !== "all" || state.f.stage !== "all" || state.f.crime.length || state.f.region !== "all" ||
      state.f.year !== "all" || state.f.relation !== "all" || !!normalizeQuery(state.f.query) || state.f.sort !== "latest";
    $("#reset-filters").hidden = !active;
    $("#side-total").textContent = "전체 "+state.cases.length+"건 →";
    $("#archive-total-count").textContent = "전체 " + state.cases.length + "건";
    syncSearchInputs();
  }

  /* ---------- 아카이브 필터 칩 만들기 ---------- */
  function buildFilterChips() {
    var cases = state.cases;
    var countsByType = { all: cases.length, criminal: 0, civil: 0, survivor: 0 };
    cases.forEach(function (c) { countsByType[typeOf(c)] += 1; });
    Object.keys(countsByType).forEach(function (k) {
      var n = $('[data-type-count="' + k + '"]');
      if (n) n.textContent = String(countsByType[k]);
    });

    /* 진행 단계 — 승인된 5단계 (형사) */
    var stageCounts = { investigation: 0, closed: 0, trial: 0, sentenced: 0, confirmed: 0 };
    cases.forEach(function (c) { var k = stageKeyOf(c); if (k) stageCounts[k] += 1; });
    var stageRow = $("#stage-chips");
    stageRow.replaceChildren();
    stageRow.appendChild(el("button", { type: "button", class: "chip", dataset: { stage: "all" }, "aria-pressed": "true" },
      el("span", { text: "전체" }), el("span", { class: "chip-count", text: String(countsByType.criminal) })));
    STAGE_DEFS.forEach(function (s) {
      stageRow.appendChild(el("button", { type: "button", class: "chip", dataset: { stage: s.key }, "aria-pressed": "false" },
        el("span", { text: s.label }), el("span", { class: "chip-count", text: String(stageCounts[s.key]) })));
      /* 수사 중 바로 옆에 ‘후속 미확인’(180일+) 작은 필터 — 해당 사건이 있을 때만 표시 */
      if (s.key === "investigation") {
        var followupCount = cases.filter(function (c) { return !!followupInfoOf(c); }).length;
        if (followupCount) {
          stageRow.appendChild(el("button", { type: "button", class: "chip chip--followup", dataset: { stage: "followup" }, "aria-pressed": "false",
              title: "수사 중 사건 중 마지막 공개 절차 확인 뒤 " + FOLLOWUP_DAYS + "일 이상 후속 절차가 확인되지 않은 사건" },
            el("span", { text: "후속 미확인" }), el("span", { class: "chip-count", text: String(followupCount) })));
        }
        var fnote = $("#followup-note");
        if (fnote) fnote.hidden = !followupCount;
      }
    });

    /* 피해 유형 — 여러 개 선택 (OR) */
    var crimeCounts = {};
    cases.forEach(function (c) { crimeTypesOf(c).forEach(function (t) { crimeCounts[t] = (crimeCounts[t] || 0) + 1; }); });
    var crimeOrder = (state.meta.crimeTypeOrder || []).filter(function (t) { return crimeCounts[t]; });
    Object.keys(crimeCounts).forEach(function (t) { if (crimeOrder.indexOf(t) === -1) crimeOrder.push(t); });
    var crimeRow = $("#crime-chips");
    crimeRow.replaceChildren();
    crimeOrder.forEach(function (t) {
      crimeRow.appendChild(el("button", { type: "button", class: "chip", dataset: { crime: t }, "aria-pressed": "false" },
        el("span", { text: t }), el("span", { class: "chip-count", text: String(crimeCounts[t]) })));
    });

    /* 지역 */
    var regionCounts = {};
    cases.forEach(function (c) { if (c.region) regionCounts[c.region] = (regionCounts[c.region] || 0) + 1; });
    var regionRow = $("#region-chips");
    regionRow.replaceChildren();
    regionRow.appendChild(el("button", { type: "button", class: "chip", dataset: { region: "all" }, "aria-pressed": "true" },
      el("span", { text: "전체" }), el("span", { class: "chip-count", text: String(cases.length) })));
    REGION_ORDER.forEach(function (r) {
      regionRow.appendChild(el("button", { type: "button", class: "chip", dataset: { region: r }, "aria-pressed": "false" },
        el("span", { text: r }), el("span", { class: "chip-count", text: String(regionCounts[r] || 0) })));
    });

    /* 발생 연도 */
    var yearCounts = {};
    cases.forEach(function (c) { var y = yearOf(c); yearCounts[y] = (yearCounts[y] || 0) + 1; });
    var yearRow = $("#year-chips");
    yearRow.replaceChildren();
    yearRow.appendChild(el("button", { type: "button", class: "chip", dataset: { year: "all" }, "aria-pressed": "true" },
      el("span", { text: "전체" }), el("span", { class: "chip-count", text: String(cases.length) })));
    YEAR_ORDER.forEach(function (y) {
      yearRow.appendChild(el("button", { type: "button", class: "chip", dataset: { year: y }, "aria-pressed": "false" },
        el("span", { text: YEAR_LABEL[y] }), el("span", { class: "chip-count", text: String(yearCounts[y] || 0) })));
    });

    /* 관계 */
    var relOrder = state.meta.relationCategoryOrder || [];
    var relLabels = state.meta.relationCategoryLabels || {};
    var relCounts = {};
    cases.forEach(function (c) { if (c.relationCategory) relCounts[c.relationCategory] = (relCounts[c.relationCategory] || 0) + 1; });
    var relRow = $("#relation-chips");
    relRow.replaceChildren();
    relRow.appendChild(el("button", { type: "button", class: "chip", dataset: { relation: "all" }, "aria-pressed": "true" },
      el("span", { text: "전체" }), el("span", { class: "chip-count", text: String(cases.length) })));
    relOrder.forEach(function (code) {
      relRow.appendChild(el("button", { type: "button", class: "chip", dataset: { relation: code }, "aria-pressed": "false" },
        el("span", { text: relLabels[code] || code }), el("span", { class: "chip-count", text: String(relCounts[code] || 0) })));
    });
  }

  /* ---------- 비호 연대 기록 98건 ---------- */
  function solTypeLabel(key) {
    var types = (state.solidarity && state.solidarity.types) || [];
    for (var i = 0; i < types.length; i++) if (types[i].key === key) return types[i].label;
    return key;
  }
  function renderSolidarityChips() {
    var items = state.solidarity.items;
    var types = state.solidarity.types || [];
    var typeCounts = {};
    items.forEach(function (it) { (it.types || []).forEach(function (t) { typeCounts[t] = (typeCounts[t] || 0) + 1; }); });
    var tRow = $("#sol-type-chips");
    tRow.replaceChildren();
    if (state.sol.caseNum) {
      tRow.appendChild(el("button", { type: "button", class: "chip", dataset: { solClearCase: "1" }, "aria-pressed": "true" },
        el("span", { text: "#" + pad2(state.sol.caseNum) + " 관련만 보기 ✕" })));
    }
    tRow.appendChild(el("button", { type: "button", class: "chip", dataset: { solType: "all" }, "aria-pressed": state.sol.type === "all" ? "true" : "false" },
      el("span", { text: "전체" }), el("span", { class: "chip-count", text: String(items.length) })));
    types.forEach(function (t) {
      tRow.appendChild(el("button", { type: "button", class: "chip", dataset: { solType: t.key }, "aria-pressed": state.sol.type === t.key ? "true" : "false" },
        el("span", { text: t.label }), el("span", { class: "chip-count", text: String(typeCounts[t.key] || 0) })));
    });
    var years = {};
    items.forEach(function (it) { var y = String(it.date || "").slice(0, 4); if (y) years[y] = (years[y] || 0) + 1; });
    var yearOrder = Object.keys(years).sort().reverse();
    var yRow = $("#sol-year-chips");
    yRow.replaceChildren();
    yRow.appendChild(el("button", { type: "button", class: "chip", dataset: { solYear: "all" }, "aria-pressed": state.sol.year === "all" ? "true" : "false" },
      el("span", { text: "전체" }), el("span", { class: "chip-count", text: String(items.length) })));
    yearOrder.forEach(function (y) {
      yRow.appendChild(el("button", { type: "button", class: "chip", dataset: { solYear: y }, "aria-pressed": state.sol.year === y ? "true" : "false" },
        el("span", { text: y + "년" }), el("span", { class: "chip-count", text: String(years[y]) })));
    });
  }
  function renderSolidarity() {
    if (!state.solidarity) return;
    var all = state.solidarity.items;
    var q = normalizeQuery(state.sol.query);
    var list = all.filter(function (it) {
      if (state.sol.type !== "all" && (it.types || []).indexOf(state.sol.type) === -1) return false;
      if (state.sol.year !== "all" && String(it.date || "").slice(0, 4) !== state.sol.year) return false;
      if (state.sol.caseNum && (it.relatedCases || []).indexOf(state.sol.caseNum) === -1) return false;
      if (q) {
        var hay = (it.title + " " + (it.summary || "")).toLowerCase();
        if (!q.split(" ").every(function (tok) { return hay.indexOf(tok) !== -1; })) return false;
      }
      return true;
    });
    var box = $("#sol-list");
    box.replaceChildren();
    list.forEach(function (it) {
      var head = el("div", { class: "sol-head" }, el("time", { class: "sol-date", datetime: it.date || "", text: it.dateText || compactDate(it.date) }));
      (it.types || []).forEach(function (t) { head.appendChild(el("span", { class: "sol-type", text: solTypeLabel(t) })); });
      if (it.statusText) head.appendChild(el("span", { class: "sol-type", text: it.statusText }));
      var foot = el("div", { class: "sol-foot" });
      (it.relatedCases || []).forEach(function (n) {
        foot.appendChild(el("button", { type: "button", class: "sol-case-btn", dataset: { caseJump: String(n) }, "aria-label": "#" + pad2(n) + " 사건 카드로 이동", text: "#" + pad2(n) }));
      });
      if (it.link && it.link.url) {
        foot.appendChild(el("a", { class: "sol-link", href: it.link.url, target: "_blank", rel: "noopener noreferrer", "aria-label": (it.link.label || "원문") + " (새 창)", text: (it.link.label || "원문") + " ↗" }));
      } else {
        foot.appendChild(el("span", { class: "sol-nolink", text: "원문 링크 없음" }));
      }
      box.appendChild(el("article", { class: "sol-item", id: "act-" + it.id },
        head,
        el("h3", { class: "sol-title", text: it.title }),
        it.summary ? el("p", { class: "sol-summary", text: it.summary }) : null,
        foot
      ));
    });
    var bits = [list.length + "건"];
    if (state.sol.type !== "all") bits.push(solTypeLabel(state.sol.type));
    if (state.sol.year !== "all") bits.push(state.sol.year + "년");
    if (state.sol.caseNum) bits.push("#" + pad2(state.sol.caseNum) + " 관련");
    if (q) bits.push("검색어 ‘" + state.sol.query.trim() + "’");
    $("#sol-result-line").textContent = list.length ? bits.join(" · ") : "조건에 맞는 비호 연대 기록이 없어요.";
    $("#solidarity-total-count").textContent = all.length + "건";
    renderSolidarityChips();
  }
  /* ---------- 연대서명 7건 · 연대행동(국회청원) 9건 (2026-12-31 분리 신설) ---------- */
  function actionKindLabel(key) {
    var m = (state.actions && state.actions.meta && state.actions.meta.kindLabels) || {};
    if (key === "all") return "전체";
    return m[key] || key;
  }
  function ddayOf(iso) {
    if (!iso) return null;
    var diff = daysFrom(iso);
    if (diff === null) return null;
    return diff;
  }
  function ddayText(diff) {
    if (diff === null) return "";
    if (diff > 0) return "D-" + diff;
    if (diff === 0) return "오늘 마감";
    return "마감 " + Math.abs(diff) + "일 지남";
  }
  function actionItemsByKind(kind) {
    return ((state.actions && state.actions.items) || []).filter(function (it) { return it.kind === kind; });
  }
  function actionSort(items) {
    return items.slice().sort(function (a, b) {
      var da = a.deadline || "9999-12-31", db = b.deadline || "9999-12-31";
      if (da !== db) return da.localeCompare(db);
      return a.kind === b.kind ? 0 : (a.kind === "sign" ? -1 : 1);
    });
  }
  function actionItemNode(it) {
    var diff = ddayOf(it.deadline);
    // 마감 임박(5일 이내)만 D-day 배지를 강조합니다. deadline이 null이면 배지를 붙이지 않습니다.
    var cls = "act-dday" + (diff !== null && diff <= 5 ? " is-soon" : "") + (diff !== null && diff < 0 ? " is-past" : "");
    var head = el("div", { class: "act-head" },
      el("span", { class: "act-kind act-kind--" + (it.kind || "sign"), text: actionKindLabel(it.kind) }),
      diff !== null ? el("span", { class: cls, text: ddayText(diff) }) : null,
      el("span", { class: "act-deadline", text: it.deadlineText || "" })
    );
    var title = el("h3", { class: "act-title" }, el("a", { href: it.url, target: "_blank", rel: "noopener noreferrer", text: it.title + " ↗" }));
    var foot = el("div", { class: "act-foot" });
    if (it.organizer) foot.appendChild(el("span", { class: "act-organizer", text: "주최 · " + it.organizer }));
    (it.relatedCases || []).forEach(function (n) {
      foot.appendChild(el("button", { type: "button", class: "sol-case-btn", dataset: { caseJump: String(n) }, "aria-label": "#" + pad2(n) + " 사건 카드로 이동", text: "관련 사건 #" + pad2(n) }));
    });
    return el("article", { class: "action-item", id: "action-" + it.id },
      head, title,
      it.summary ? el("p", { class: "act-summary", text: it.summary }) : null,
      it.deadlineNote && it.deadlineNote !== it.deadlineText ? el("p", { class: "act-note", text: "마감 안내 · " + it.deadlineNote }) : null,
      foot
    );
  }
  function renderSignatures() {
    if (!state.actions) return;
    var meta = state.actions.meta || {};
    var list = actionSort(actionItemsByKind("sign"));
    if ($("#signatures-lead") && meta.signLead) $("#signatures-lead").textContent = meta.signLead;
    if ($("#signatures-footnote") && meta.signNote) $("#signatures-footnote").textContent = meta.signNote;
    if ($("#signatures-total-count")) $("#signatures-total-count").textContent = list.length + "건";
    if ($("#side-signatures-total")) $("#side-signatures-total").textContent = "전체 " + list.length + "건 →";
    var box = $("#signature-list");
    if (!box) return;
    box.replaceChildren();
    list.forEach(function (it) { box.appendChild(actionItemNode(it)); });
    var line = $("#signatures-result-line");
    if (line) line.textContent = list.length ? list.length + "건 · 진행 중" : "진행 중인 연대서명이 없어요.";
  }
  function renderActions() {
    if (!state.actions) return;
    var meta = state.actions.meta || {};
    var list = actionSort(actionItemsByKind("petition"));
    if ($("#actions-lead") && meta.lead) $("#actions-lead").textContent = meta.lead;
    if ($("#actions-footnote") && meta.note) $("#actions-footnote").textContent = meta.note;
    if ($("#actions-total-count")) $("#actions-total-count").textContent = list.length + "건";
    if ($("#side-actions-total")) $("#side-actions-total").textContent = "전체 " + list.length + "건 →";
    var box = $("#action-list");
    if (!box) return;
    box.replaceChildren();
    list.forEach(function (it) { box.appendChild(actionItemNode(it)); });
    var line = $("#actions-result-line");
    if (line) line.textContent = list.length ? list.length + "건 · 국회청원" : "진행 중인 연대행동이 없어요.";
  }

  /* ---------- 정책·법안 11건 ---------- */
  var POLICY_KIND_LABEL = { legis: "새로 발의된 법안", admin: "행정·시행·회의", recommend: "개선 권고" };
  function renderPolicyChips() {
    var cards = state.policy.cards;
    var counts = { all: cards.length };
    cards.forEach(function (c) { counts[c.kind] = (counts[c.kind] || 0) + 1; });
    var row = $("#policy-kind-chips");
    row.replaceChildren();
    [["all", "전체"]].concat(Object.keys(POLICY_KIND_LABEL).map(function (k) { return [k, POLICY_KIND_LABEL[k]]; })).forEach(function (pair) {
      if (pair[0] !== "all" && !counts[pair[0]]) return;
      row.appendChild(el("button", { type: "button", class: "chip", dataset: { policyKind: pair[0] }, "aria-pressed": state.policyKind === pair[0] ? "true" : "false" },
        el("span", { text: pair[1] }), el("span", { class: "chip-count", text: String(counts[pair[0]] || 0) })));
    });
  }
  function policyCardNode(c) {
    var top = el("div", { class: "policy-top" },
      el("span", { class: "pb-badge", text: c.badge || POLICY_KIND_LABEL[c.kind] || "" }),
      (c.facts && c.facts[0]) ? el("span", { class: "pb-fact", text: c.facts[0] }) : null,
      c.chip ? el("span", { class: "pb-chip", text: c.chip }) : null
    );
    var title = el("h4", { class: "policy-title" });
    if (c.billno) title.appendChild(el("span", { class: "policy-billno", text: c.billno }));
    title.appendChild(document.createTextNode(c.title));
    var card = el("article", { class: "policy-card" }, top, title);
    if (c.meta) card.appendChild(el("p", { class: "policy-meta", text: c.meta }));
    if (c.summaryHtml) card.appendChild(el("p", { class: "policy-summary", html: c.summaryHtml }));
    if (c.steps && c.steps.length) {
      card.appendChild(el("div", { class: "policy-steps-head" }, el("span", { text: "진행 단계" }), el("span", { class: "note", text: c.stepNote || "" })));
      var ol = el("ol", { class: "policy-steps" });
      c.steps.forEach(function (st) {
        ol.appendChild(el("li", { class: "policy-step" + (st.state === "done" ? " is-done" : (st.state === "current" ? " is-current" : "")), text: st.label + (st.state === "done" ? " ✓" : "") }));
      });
      card.appendChild(ol);
    }
    (c.blocks || []).forEach(function (b) {
      var box = el("div", { class: "policy-block" + (b.type === "meaning" ? " is-meaning" : "") });
      var h5 = el("h5", null, b.title || "");
      if (b.tag) h5.appendChild(el("span", { class: "pb-fact", text: b.tag }));
      box.appendChild(h5);
      (b.lines || []).forEach(function (ln) {
        var p = el("p", null);
        if (ln.label) p.appendChild(el("span", { class: "pb-label", text: ln.label }));
        p.appendChild(document.createTextNode(ln.text || ""));
        box.appendChild(p);
      });
      card.appendChild(box);
    });
    if (c.links && c.links.length) {
      var links = el("div", { class: "policy-links" });
      c.links.forEach(function (l) {
        if (!l.url) return;
        links.appendChild(el("a", { href: l.url, target: "_blank", rel: "noopener noreferrer", text: l.label }));
      });
      card.appendChild(links);
    }
    return card;
  }
  function renderPolicy() {
    if (!state.policy) return;
    var q = normalizeQuery(state.policyQuery);
    var list = $("#policy-list");
    list.replaceChildren();
    var cards = state.policy.cards.filter(function (c) {
      if (state.policyKind !== "all" && c.kind !== state.policyKind) return false;
      if (q) {
        var hay = [c.title, c.meta, c.summaryHtml, c.badge, (c.blocks || []).map(function (b) { return b.title + " " + b.lines.map(function (l) { return l.text; }).join(" "); }).join(" ")].join(" ").toLowerCase();
        if (!q.split(" ").every(function (tok) { return hay.indexOf(tok) !== -1; })) return false;
      }
      return true;
    });
    var kinds = state.policyKind === "all" ? ["legis", "admin", "recommend"] : [state.policyKind];
    kinds.forEach(function (k) {
      var grp = cards.filter(function (c) { return c.kind === k; });
      if (!grp.length) return;
      list.appendChild(el("h3", { class: "sub-title" }, POLICY_KIND_LABEL[k] + " ", el("span", { class: "fold-count", text: grp.length + "건" })));
      grp.forEach(function (c) { list.appendChild(policyCardNode(c)); });
    });
    if (!cards.length) list.appendChild(el("p", { class: "helper", text: "조건에 맞는 정책·법안이 없어요." }));
    $("#policy-result-line").textContent = cards.length + "건" + (state.policyKind !== "all" ? " · " + POLICY_KIND_LABEL[state.policyKind] : "") + (q ? " · 검색어 ‘" + state.policyQuery.trim() + "’" : "");
    renderPolicyChips();
  }

  /* ---------- 사건 자세히 보기 열기/닫기 · 이동 ---------- */
  function setDetailOpen(card, open) {
    var btn = $(".cc-toggle", card), detail = $(".cc-detail", card);
    if (!btn || !detail) return;
    detail.hidden = !open;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    var lab = $(".cc-toggle-label", btn);
    if (lab) lab.textContent = open ? "사건 접기" : "사건 자세히 보기";
  }
  function jumpToCase(numStr) {
    var num = Number(numStr);
    var c = state.cases.filter(function (x) { return Number(x.caseNumber) === num; })[0];
    if (!c) return;
    if (!matchesFilters(c)) resetFilters(true);
    /* 20건씩 더보기 범위 밖의 사건이면 해당 사건이 나올 때까지 노출 범위를 넓힙니다. */
    var ordered = sortedArchiveCases();
    var idx = ordered.indexOf(c);
    if (idx !== -1 && idx >= state.visible) {
      state.visible = Math.min(ordered.length, Math.ceil((idx + 1) / ARCHIVE_PAGE) * ARCHIVE_PAGE);
    }
    renderArchive({ keepVisible: true });
    var card = document.getElementById("case-" + pad2(num));
    if (!card) return;
    setDetailOpen(card, true);
    closeMenu();
    setTimeout(function () {
      card.scrollIntoView({ behavior: "smooth", block: "start" });
      try { card.focus({ preventScroll: true }); } catch (e) { /* 무시 */ }
    }, 30);
  }
  /* URL 해시(#case-12)로 들어올 때도 같은 점프를 그대로 탑니다. */
  function handleCaseHash() {
    var m = String(location.hash || "").match(/^#case-(\d{1,3})$/i);
    if (m) jumpToCase(m[1]);
  }

  /* ---------- 메뉴 패널 ---------- */
  var lastFocus = null;
  function openMenu(trigger) {
    var panel = $("#menu-panel"), back = $("#menu-backdrop");
    lastFocus = trigger || document.activeElement;
    panel.hidden = false; back.hidden = false;
    $("#menu-open").setAttribute("aria-expanded", "true");
    $("#more-tab").setAttribute("aria-expanded", "true");
    var first = panel.querySelector("a, button");
    if (first) first.focus();
  }
  function closeMenu() {
    var panel = $("#menu-panel"), back = $("#menu-backdrop");
    if (panel.hidden) return;
    panel.hidden = true; back.hidden = true;
    $("#menu-open").setAttribute("aria-expanded", "false");
    $("#more-tab").setAttribute("aria-expanded", "false");
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) { /* 무시 */ } }
  }

  /* ---------- 테마 (자동/밝게/어둡게 + localStorage) ---------- */
  var THEME_KEY = "biho-theme";
  var mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  function currentPref() {
    try { var p = localStorage.getItem(THEME_KEY) || localStorage.getItem("biho-appearance") || "auto"; return (p === "light" || p === "dark") ? p : "auto"; } catch (e) { return "auto"; }
  }
  function applyTheme(pref, persist) {
    if (pref !== "light" && pref !== "dark") pref = "auto";
    var dark = pref === "dark" || (pref === "auto" && mq && mq.matches);
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    document.documentElement.setAttribute("data-theme-pref", pref);
    $$(".theme-btn").forEach(function (b) {
      var on = b.dataset.themePrefBtn === pref;
      b.setAttribute("aria-pressed", on ? "true" : "false");
      b.classList.toggle("is-active", on);
    });
    var meta = $("#meta-theme-color");
    if (meta) meta.setAttribute("content", dark ? "#191B1E" : "#F8F7F4");
    if (persist) { try { localStorage.setItem(THEME_KEY, pref); localStorage.setItem("biho-appearance",pref); } catch (e) { /* 무시 */ } }
  }

  /* ---------- 모바일 하단 탭 활성 표시 ---------- */
  function updateActiveTab() {
    var y = window.scrollY + 140;
    var ids = [["archive", "archive"]];
    var current = "home";
    ids.forEach(function (pair) {
      var sec = document.getElementById(pair[0]);
      if (sec && y >= sec.offsetTop) current = pair[1];
    });
    if ($("#all-schedule").open && $("#schedule").getBoundingClientRect().bottom>120) current="schedule";
    $$(".btab[data-btab]").forEach(function (tab) {
      var on = tab.dataset.btab === current;
      tab.classList.toggle("is-active", on);
      if (on) tab.setAttribute("aria-current", "location"); else tab.removeAttribute("aria-current");
    });
  }

  /* ---------- 이벤트 연결 ---------- */
  function bindEvents() {
    /* 테마 */
    $$(".theme-btn").forEach(function (b) {
      b.addEventListener("click", function () { applyTheme(b.dataset.themePrefBtn, true); });
    });
    if (mq) {
      var onChange = function () { if (currentPref() === "auto") applyTheme("auto", false); };
      if (mq.addEventListener) mq.addEventListener("change", onChange);
      else if (mq.addListener) mq.addListener(onChange);
    }

    /* 메뉴 */
    $("#menu-open").addEventListener("click", function () { openMenu(this); });
    $("#more-tab").addEventListener("click", function () { openMenu(this); });
    $("#menu-close").addEventListener("click", closeMenu);
    $("#menu-backdrop").addEventListener("click", closeMenu);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeMenu(); });
    $$("[data-menu-link]").forEach(function (a) { a.addEventListener("click", function () { closeMenu(); }); });

    var archInput = $("#archive-search"), archClear = $("#archive-search-clear");
    function updateSearch(){
      state.f.query=archInput.value;
      state.visible=ARCHIVE_PAGE;
      archClear.hidden=!state.f.query;
      renderArchive();
    }
    archInput.addEventListener("input", updateSearch);
    archClear.addEventListener("click",function(){archInput.value="";updateSearch();archInput.focus();});
    function openSection(){
      if(location.hash==="#schedule" || location.hash==="#all-schedule") $("#all-schedule").open=true;
    }
    openSection();
    $("#all-schedule").addEventListener("toggle",function(){
      if(this.open && this.getBoundingClientRect().top<60) this.scrollIntoView({block:"start"});
    });
    window.addEventListener("hashchange",openSection);
    $$('a[href="#schedule"]').forEach(function(a){a.addEventListener("click",function(){$("#all-schedule").open=true;});});
    var side=$(".side"), compact=matchMedia("(max-width: 899px)");
    function placeRecent(){
      if(compact.matches) $("#archive").after(side);
      else $("#archive").before(side);
    }
    placeRecent();compact.addEventListener("change",placeRecent);

    /* 사건 구분 탭 */
    $("#type-tabs").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-type-filter]");
      if (!btn) return;
      state.f.type = btn.dataset.typeFilter;
      if (state.f.type !== "criminal" && state.f.stage !== "all") state.f.stage = "all";
      renderArchive();
    });

    /* 진행 단계 (단일) */
    $("#stage-chips").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-stage]");
      if (!btn) return;
      var val = btn.dataset.stage;
      state.f.stage = val;
      if (val !== "all" && state.f.type !== "criminal") state.f.type = "criminal";
      renderArchive();
    });

    /* 피해 유형 (복수 선택 · OR) */
    $("#crime-chips").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-crime]");
      if (!btn) return;
      var v = btn.dataset.crime, i = state.f.crime.indexOf(v);
      if (i === -1) state.f.crime.push(v); else state.f.crime.splice(i, 1);
      renderArchive();
    });
    $("#region-chips").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-region]"); if (!btn) return;
      state.f.region = btn.dataset.region; renderArchive();
    });
    $("#year-chips").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-year]"); if (!btn) return;
      state.f.year = btn.dataset.year; renderArchive();
    });
    $("#relation-chips").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-relation]"); if (!btn) return;
      state.f.relation = btn.dataset.relation; renderArchive();
    });
    $("#reset-filters").addEventListener("click", function () { resetFilters(); });
    $("#empty-reset").addEventListener("click", function () { resetFilters(); });

    /* 정렬 전환 · 20건씩 더보기 */
    var sortSel = $("#sort-select");
    if (sortSel) sortSel.addEventListener("change", function () {
      state.f.sort = SORT_LABEL[sortSel.value] ? sortSel.value : "latest";
      renderArchive();
    });
    var loadMore = $("#load-more");
    if (loadMore) loadMore.addEventListener("click", function () {
      state.visible += ARCHIVE_PAGE;
      renderArchive({ keepVisible: true });
      var live = $("#live-status");
      if (live) live.textContent = "사건 " + state.shownCount + " / " + state.renderedTotal + "건을 표시했습니다.";
    });
    window.addEventListener("hashchange", handleCaseHash);

    /* 사건 카드 자세히 보기 / 사건 이동 / 연관 연대 */
    document.addEventListener("click", function (e) {
      var tg = e.target.closest("[data-case-toggle]");
      if (tg) {
        var card = tg.closest(".case-card");
        var open = tg.getAttribute("aria-expanded") === "true";
        setDetailOpen(card, !open);
        return;
      }
      var jump = e.target.closest("[data-case-jump]");
      if (jump) {
        e.preventDefault();
        jumpToCase(jump.dataset.caseJump);
        return;
      }
      var os = e.target.closest("[data-open-solidarity]");
      if (os) {
        state.sol = { type: "all", year: "all", query: "", caseNum: Number(os.dataset.openSolidarity) };
        var ss = $("#solidarity-search"); if (ss) ss.value = "";
        renderSolidarity();
        var sec = document.getElementById("solidarity");
        if (sec) sec.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
    });

    /* 비호 연대 기록 검색·필터 */
    var solInput = $("#solidarity-search"), solClear = $("#solidarity-search-clear");
    solInput.addEventListener("input", function () {
      state.sol.query = solInput.value;
      solClear.hidden = !solInput.value;
      renderSolidarity();
    });
    solClear.addEventListener("click", function () { solInput.value = ""; state.sol.query = ""; solClear.hidden = true; renderSolidarity(); solInput.focus(); });
    $("#sol-type-chips").addEventListener("click", function (e) {
      var clr = e.target.closest("[data-sol-clear-case]");
      if (clr) { state.sol.caseNum = null; renderSolidarity(); return; }
      var btn = e.target.closest("[data-sol-type]"); if (!btn) return;
      state.sol.type = btn.dataset.solType; renderSolidarity();
    });
    $("#sol-year-chips").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-sol-year]"); if (!btn) return;
      state.sol.year = btn.dataset.solYear; renderSolidarity();
    });

    /* 연대행동 필터 */
    var aRow = $("#action-kind-chips");
    if (aRow) aRow.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-action-kind]"); if (!btn) return;
      state.actionKind = btn.dataset.actionKind; renderActions();
    });

    /* 정책·법안 검색·필터 */
    var pInput = $("#policy-search");
    pInput.addEventListener("input", function () { state.policyQuery = pInput.value; renderPolicy(); });
    $("#policy-kind-chips").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-policy-kind]"); if (!btn) return;
      state.policyKind = btn.dataset.policyKind; renderPolicy();
    });

    /* 하단 탭 스크롤 활성 */
    var ticking = false;
    window.addEventListener("scroll", function () {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(function () { updateActiveTab(); ticking = false; });
    }, { passive: true });
  }

  /* ---------- 시작 ---------- */
  function loadData() {
    return Promise.all([
      fetch("data/cases.json?v=7fff17f", {cache:"no-cache"}).then(function (r) { if (!r.ok) throw new Error("cases.json " + r.status); return r.json(); }),
      fetch("data/solidarity.json").then(function (r) { if (!r.ok) throw new Error("solidarity.json " + r.status); return r.json(); }),
      fetch("data/policy.json").then(function (r) { if (!r.ok) throw new Error("policy.json " + r.status); return r.json(); }),
      fetch("data/actions.json").then(function (r) { if (!r.ok) throw new Error("actions.json " + r.status); return r.json(); })
    ]);
  }
  function start() {
    state.today = todayKST();
    applyTheme(currentPref(), false);
    bindEvents();
    loadData().then(function (res) {
      var casesData = res[0], solData = res[1], polData = res[2], actData = res[3];
      state.cases = casesData.cases || [];
      // 원자료의 확정 보도일 오기를 바로잡는다. 원자료 정정 후 자동으로 적용을 중단한다.
      state.cases.forEach(function (record) {
        if (record.id !== "hk2024-01-04" || record.caseNumber !== 29 ||
            !String(record.stageLabel).includes("2024. 12. 17. 대법원")) return;
        Object.assign(record, {
          "stageLabel": "2024. 11. 20. 대법원 상고 기각 · 징역 30년 확정",
          "timeline": [
            {
              "label": "사건 발생",
              "date": "2023-07-17",
              "dateText": "2023. 7. 17.",
              "state": "done",
              "note": "접근금지 명령 이후 살해"
            },
            {
              "label": "제1심 선고",
              "date": "2024-01-18",
              "dateText": "2024. 1. 18.",
              "state": "done",
              "note": "보복살인 등 인정 · 징역 25년"
            },
            {
              "label": "항소심 선고",
              "date": "2024-07-17",
              "dateText": "2024. 7. 17.",
              "state": "done",
              "note": "원심 파기 · 징역 30년"
            },
            {
              "label": "대법원 선고",
              "date": "2024-11-20",
              "dateText": "2024. 11. 20.",
              "state": "done",
              "note": "상고 모두 기각 · 징역 30년 확정"
            }
          ],
          "summary": [
            "스토킹 신고 뒤 접근금지 명령이 내려진 상태에서 가해자가 전 연인을 살해하고 다른 피해자에게도 상해를 입혔습니다.",
            "제1심은 보복살인 등을 인정해 징역 25년을 선고했고 항소심은 징역 30년을 선고했습니다. 대법원은 2024. 11. 20. 상고를 모두 기각했습니다."
          ]
        });
      });
      state.meta = casesData.meta || {};
      state.solidarity = solData;
      state.policy = polData;
      state.actions = actData;

      /* 마지막 업데이트 표기 (공개 데이터의 meta.updatedText 그대로) */
      if (state.meta.updatedText) {
        $$("[data-updated-datetime]").forEach(function (t) {
          t.textContent = state.meta.updatedText;
          if (state.meta.updatedAt) t.setAttribute("datetime", state.meta.updatedAt);
        });
      }
      $("#policy-lead").textContent = polData.lead || "";
      $("#policy-footnote").textContent = polData.footnote || "";

      buildFilterChips();
      renderUpcoming();
      renderRecent();
      renderArchive();
      renderSolidarity();
      renderSignatures();
      renderActions();

      renderPolicy();
      updateActiveTab();

      /* 연구·자료에서 돌아올 때: ?view=solidarity / ?view=policy */
      try {
        var view = new URLSearchParams(location.search).get("view");
        if (view === "solidarity") document.getElementById("solidarity").scrollIntoView();
        else if (view === "policy") document.getElementById("policy").scrollIntoView();
        else if (view === "signatures") document.getElementById("signatures").scrollIntoView();
        else if (view === "actions") document.getElementById("actions").scrollIntoView();
      } catch (e) { /* 무시 */ }

      var live = $("#live-status");
      if (live) live.textContent = "사건 " + state.cases.length + "건 · 비호 연대 기록 " + state.solidarity.items.length + "건 · 연대서명 " + actionItemsByKind("sign").length + "건 · 연대행동 " + actionItemsByKind("petition").length + "건을 불러왔습니다.";
      document.documentElement.setAttribute("data-loaded", "1");
      /* #case-NN 해시로 들어온 경우 해당 사건 카드로 이동 */
      handleCaseHash();
    }).catch(function (err) {
      $("#result-line").textContent = "데이터를 불러오지 못했어요: " + err.message;
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
