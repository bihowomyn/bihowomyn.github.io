"use strict";
window.BihoCases = (() => {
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

  function typeOf(c) { return TYPE_LABEL[c.caseType] ? c.caseType : "criminal"; }
  function stageKeyOf(c) {
    if (typeOf(c) !== "criminal") return null;
    return CRIMINAL_STAGES.indexOf(c.processStage) !== -1 ? c.processStage : null;
  }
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
  function crimeTypesOf(c) { return Array.isArray(c.crimeTypes) ? c.crimeTypes : []; }

  // Only archive IDs and editorial metadata belong here.
  return {TYPE_LABEL, CRIMINAL_STAGES, STAGE_DEFS, STAGE_LABEL, typeOf, stageKeyOf, instanceOf, crimeTypesOf};
})();
