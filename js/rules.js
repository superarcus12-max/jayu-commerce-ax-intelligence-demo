(function (AX) {
  "use strict";

  const defaults = Object.freeze({
    salesRate: 30,
    minUnits: 5,
    revenueRate: 30,
    minRevenue: 100000,
    adRate: 30,
    roasDrop: 20,
    excessDays: 60
  });
  const lowVolume = 5;
  const recentPromotionDays = 3;
  const settingsFields = [
    ["salesRate", "판매량 변화율 기준", "%", "비교 기준은 분석일 직전 7일 일평균입니다."],
    ["minUnits", "최소 판매량 차이", "개", "당일과 직전 7일 평균의 절대 차이입니다."],
    ["revenueRate", "매출 변화율 기준", "%", "상품 매출의 증가와 감소에 모두 적용합니다."],
    ["minRevenue", "최소 매출 차이", "원", "당일과 직전 7일 평균의 절대 차이입니다."],
    ["adRate", "광고비 증가율 기준", "%", "직전 7일 일평균 광고비와 비교합니다."],
    ["roasDrop", "ROAS 하락 기준", "%", "직전 7일 통합 ROAS 대비 상대적 하락률입니다."],
    ["excessDays", "재고 과다 판단 기간", "일", "직전 7일 수요가 이어질 때의 예상 유지 기간입니다."]
  ];

  function change(current, baseline) {
    return current === null || baseline === null || baseline === 0 ? null : (current - baseline) / baseline * 100;
  }

  function reaches(value, limit) {
    return value >= limit || Math.abs(value - limit) <= 1e-10;
  }

  function direction(current, baseline, threshold, minimum) {
    const rate = change(current, baseline);
    if (rate === null || rate === 0 || !reaches(Math.abs(rate), threshold) || !reaches(Math.abs(current - baseline), minimum)) return null;
    return rate > 0 ? "up" : "down";
  }

  function stockScenario(stock, demand, arrivalDays) {
    if (demand === null || demand <= 0) return { days: null, shortage: null };
    return {
      days: stock / demand,
      shortage: arrivalDays === null ? null : Math.max(0, demand * arrivalDays - stock)
    };
  }

  function promotionState(row, date) {
    if (row.start_date <= date && date <= row.end_date) {
      return AX.daysBetween(row.start_date, date) <= recentPromotionDays ? "started" : "active";
    }
    if (row.end_date < date && AX.daysBetween(row.end_date, date) <= recentPromotionDays) return "ended";
    return row.start_date > date ? "upcoming" : "past";
  }

  Object.assign(AX, { defaults, lowVolume, recentPromotionDays, settingsFields, change, reaches, direction, stockScenario, promotionState });
})(globalThis.JAYU = globalThis.JAYU || {});
