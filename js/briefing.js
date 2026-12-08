(function (AX) {
  "use strict";

  function buildBriefing(report) {
    const urgent = report.items.filter(item => item.status === "urgent");
    const lines = [
      "JAYU 운영 브리핑 · 전체 긴급 상품",
      "분석 기준일 · " + report.date,
      "전체 긴급 대응 · " + urgent.length + "건"
    ];
    if (!urgent.length) lines.push("", "현재 분석 결과에서 긴급 대응이 필요한 상품이 없습니다.");
    urgent.forEach((item, index) => {
      lines.push("", (index + 1) + ". " + item.product.product_name + " (SKU " + item.product.sku + ")",
        "이상징후 · " + item.facts.join(" / "),
        "핵심 판단 근거 · " + item.evidence.join(" / "),
        "담당자 추가 확인 · " + item.followups.join(" / "));
    });
    return lines.join("\n");
  }

  AX.buildBriefing = buildBriefing;
})(globalThis.JAYU = globalThis.JAYU || {});
