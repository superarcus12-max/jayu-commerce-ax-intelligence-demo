(function (AX) {
  "use strict";

  const statusLabels = { urgent: "긴급", caution: "주의", watch: "관찰", normal: "정상", hold: "판단 보류" };
  const statusRank = { urgent: 0, caution: 1, watch: 2, hold: 3, normal: 4 };
  const sum = (rows, field) => rows.reduce((total, row) => total + row[field], 0);
  const average = values => values.reduce((total, value) => total + value, 0) / values.length;
  const ratio = (numerator, denominator) => denominator > 0 ? numerator / denominator : null;
  const roas = (revenue, spend) => spend > 0 ? revenue / spend * 100 : null;
  const number = value => value === null ? "산출 불가" : new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 2 }).format(value);
  const rateText = value => value === null ? "산출 불가" : (value > 0 ? "+" : "") + number(value) + "%";

  function salesDay(day) {
    const rows = day.sales.filter(Boolean);
    const complete = day.launched && rows.length === AX.channels.length;
    return {
      date: day.date, complete, launched: day.launched,
      units: complete ? sum(rows, "units_sold") : null,
      revenue: complete ? sum(rows, "sales_amount") : null,
      confirmedUnits: sum(rows, "units_sold")
    };
  }

  function analyzeSales(days, settings) {
    const trend = days.map(salesDay);
    const today = trend.at(-1);
    const history = trend.slice(-8, -1);
    const complete = history.every(day => day.complete);
    const avgUnits = complete ? average(history.map(day => day.units)) : null;
    const avgRevenue = complete ? average(history.map(day => day.revenue)) : null;
    const price = today.units ? ratio(today.revenue, today.units) : null;
    const avgPrice = avgUnits ? ratio(avgRevenue, avgUnits) : null;
    return {
      trend, today, avgUnits, avgRevenue, price, avgPrice,
      unitsRate: AX.change(today.units, avgUnits), revenueRate: AX.change(today.revenue, avgRevenue),
      unitsDirection: AX.direction(today.units, avgUnits, settings.salesRate, settings.minUnits),
      revenueDirection: AX.direction(today.revenue, avgRevenue, settings.revenueRate, settings.minRevenue)
    };
  }

  function analyzeStock(inventory, sales, date, settings) {
    if (!inventory) return null;
    const { available_stock: stock, safety_stock: safety, next_arrival_date: arrival } = inventory;
    const arrivalDays = arrival && arrival >= date ? AX.daysBetween(date, arrival) : null;
    const baseline = AX.stockScenario(stock, sales.avgUnits, arrivalDays);
    const stress = sales.unitsDirection === "up" ? AX.stockScenario(stock, sales.today.units, arrivalDays) : null;
    const scenarios = stress ? [baseline, stress] : [baseline];
    const atRisk = scenarios.filter(scenario => scenario.shortage > 1e-10);
    const urgent = atRisk.length > 0 || (stock === 0 && (sales.today.confirmedUnits > 0 || sales.avgUnits > 0));
    const shortage = scenarios.some(scenario => scenario.shortage !== null) ? Math.max(...scenarios.map(scenario => scenario.shortage ?? 0)) : null;
    const depletionDays = urgent ? Math.min(...atRisk.map(scenario => scenario.days), ...(stock === 0 ? [0] : [])) : null;
    return {
      inventory, arrivalDays, baseline, stress, urgent, shortage, depletionDays,
      expectedOnArrival: arrivalDays === null || sales.avgUnits === null || inventory.next_arrival_qty === null
        ? null : Math.max(0, stock - sales.avgUnits * arrivalDays) + inventory.next_arrival_qty,
      belowSafety: stock < safety, excess: baseline.days !== null && AX.reaches(baseline.days, settings.excessDays)
    };
  }

  function analyzeAds(days, settings) {
    const today = days.at(-1).ads;
    const previous = days.slice(-8, -1);
    const hasToday = days.at(-1).adsComplete;
    const hasHistory = previous.every(day => day.adsComplete);
    const history = previous.flatMap(day => day.ads);
    const spend = hasToday ? sum(today, "ad_spend") : null;
    const avgSpend = hasHistory ? sum(history, "ad_spend") / 7 : null;
    const todayRoas = hasToday ? roas(sum(today, "attributed_revenue"), spend) : null;
    // 7일 ROAS는 총 기여 매출을 총 광고비로 나눈 값이다.
    const baselineRoas = hasHistory ? roas(sum(history, "attributed_revenue"), sum(history, "ad_spend")) : null;
    const spendRate = AX.change(spend, avgSpend);
    const roasRate = AX.change(todayRoas, baselineRoas);
    const impressions = hasToday ? sum(today, "impressions") : null;
    const avgImpressions = hasHistory ? sum(history, "impressions") / 7 : null;
    const conversions = hasToday ? sum(today, "conversions") : null;
    const avgConversions = hasHistory ? sum(history, "conversions") / 7 : null;
    return {
      spend, avgSpend, todayRoas, baselineRoas, spendRate, roasRate, impressions, avgImpressions, conversions, avgConversions,
      spendUp: spendRate > 0 && AX.reaches(spendRate, settings.adRate),
      roasDown: roasRate < 0 && AX.reaches(-roasRate, settings.roasDrop),
      conversionStall: hasToday && hasHistory && spend > avgSpend && conversions <= avgConversions,
      comparable: hasToday && hasHistory
    };
  }

  function adAdjustedRevenue(sales, ads) {
    // 기존 SKU 통합 집계가 완전한 기간만 사용한다. 기준 기간은 두 집계 모두 분석일을 제외한다.
    const baseline = sales.avgRevenue === null || ads.avgSpend === null ? null : sales.avgRevenue - ads.avgSpend;
    const today = sales.today.revenue === null || ads.spend === null ? null : sales.today.revenue - ads.spend;
    const difference = today === null || baseline === null ? null : today - baseline;
    const rate = baseline > 0 ? AX.change(today, baseline) : null;
    return { baseline, today, difference, rate };
  }

  function analyzeProduct(product, coverage, date, settings) {
    const sales = analyzeSales(coverage.days, settings);
    const stock = analyzeStock(coverage.inventory, sales, date, settings);
    const ads = analyzeAds(coverage.days, settings);
    const promotions = coverage.promotions.map(row => ({ ...row, state: AX.promotionState(row, date) }));
    const selling = product.launch_date <= date;
    const newProduct = !selling || AX.daysBetween(product.launch_date, date) < 7;
    const issues = [...coverage.issues];
    if (newProduct) issues.push({ type: "sales", message: selling ? "신규 상품 · 출시 후 직전 7일 기준 부족" : "분석 기준일에 출시 전" });
    else if (sales.avgUnits === 0) issues.push({ type: "sales", message: "7일 평균 판매량 0 · 변화율 산출 불가" });
    else if (sales.avgUnits !== null && sales.avgUnits < AX.lowVolume) issues.push({ type: "sales", message: "저판매량 · 7일 평균 " + number(sales.avgUnits) + "개" });
    if (!newProduct && sales.avgRevenue === 0 && sales.avgUnits !== 0) issues.push({ type: "sales", message: "7일 평균 매출 0 · 변화율 산출 불가" });
    if (ads.comparable && ads.todayRoas === null && ads.baselineRoas !== null) {
      issues.push({ type: "advertising", message: "당일 광고비 0 · ROAS 산출 불가" });
    } else if (ads.comparable && ads.baselineRoas === null && ads.todayRoas !== null) {
      issues.push({ type: "advertising", message: "7일 광고비 합계 0 · ROAS 비교 불가" });
    } else if (ads.comparable && ads.baselineRoas === 0 && ads.todayRoas !== null) {
      issues.push({ type: "advertising", message: "7일 통합 ROAS 0% · 상대적 변화율 산출 불가" });
    }

    const facts = [];
    const candidates = [];
    const evidence = [];
    const followups = [];
    const note = (label, detail) => { facts.push(label); evidence.push(detail); };
    const suggest = (label, detail, followup) => {
      candidates.push(label);
      evidence.push(detail);
      followups.push(followup);
    };
    const up = sales.unitsDirection === "up";
    const down = sales.unitsDirection === "down";
    const active = promotions.filter(row => row.state === "started" || row.state === "active");
    const started = promotions.filter(row => row.state === "started");
    const ended = promotions.filter(row => row.state === "ended");

    if (sales.unitsDirection) {
      note(up ? "판매량 급증" : "판매량 급감", "판매량 " + number(sales.avgUnits) + "개/일 → " + number(sales.today.units) + "개 (" + rateText(sales.unitsRate) + ")");
    }
    if (sales.revenueDirection) {
      note(sales.revenueDirection === "up" ? "매출 급증" : "매출 급감", "매출 " + number(sales.avgRevenue) + "원/일 → " + number(sales.today.revenue) + "원 (" + rateText(sales.revenueRate) + ")");
    }
    if (stock?.urgent) {
      note(stock.inventory.available_stock === 0 ? "수요 확인 · 가용재고 0개" : "입고 전 품절 위험", "예상 소진 " + number(stock.depletionDays) + "일 · 입고까지 " + number(stock.arrivalDays) + "일 · 최대 예상 부족 " + number(stock.shortage) + "개");
      followups.push("가용재고와 확정 입고 일정을 대조하고, 필요하면 입고를 앞당길 수 있는지 확인합니다.");
    }
    if (stock?.belowSafety) note("안전재고 미달", "가용재고 " + number(stock.inventory.available_stock) + "개 / 안전재고 " + number(stock.inventory.safety_stock) + "개");
    if (stock?.excess) note("재고 과다", "가용재고의 기본 예상 유지 기간 " + number(stock.baseline.days) + "일");
    if (ads.spendUp) note("광고비 증가", "7일 평균 " + number(ads.avgSpend) + "원 → 당일 " + number(ads.spend) + "원 (" + rateText(ads.spendRate) + ")");
    if (ads.roasDown) note("ROAS 하락", "7일 통합 " + number(ads.baselineRoas) + "% → 당일 " + number(ads.todayRoas) + "% (상대 " + rateText(ads.roasRate) + ")");
    if (ads.conversionStall) note("광고비 증가와 전환 정체·감소", "7일 평균 전환 " + number(ads.avgConversions) + "건 → 당일 " + number(ads.conversions) + "건");
    if (up && ads.comparable && ads.spend > ads.avgSpend && ads.impressions > ads.avgImpressions) {
      suggest("광고 확대 영향 가능성", "노출 " + number(ads.avgImpressions) + "회/일 → " + number(ads.impressions) + "회 · 광고비 " + number(ads.avgSpend) + "원/일 → " + number(ads.spend) + "원", "유입 채널별 실제 판매와 캠페인 노출 기간을 대조합니다.");
    }
    if (up && started.length) {
      suggest("행사 영향 가능성", "최근 시작 · " + promotionEvidence(started, "start_date"), "행사 적용 채널과 다른 채널의 판매량 변화를 비교합니다.");
    }
    if (up && active.length && !started.length) {
      evidence.push("계획 행사 진행 중 · " + promotionEvidence(active, "start_date"));
      followups.push("행사 목표 대비 판매 속도와 적용 채널 반응을 확인합니다.");
    }
    if (up && !candidates.length && !active.length && ads.comparable) {
      followups.push("자연 유입·검색 순위·시장 변화를 추가 조사합니다.");
    }
    if (down && (stock?.urgent || stock?.belowSafety || stock?.inventory.available_stock === 0)) {
      suggest("품절 또는 공급 문제 가능성", "당일 가용재고 " + number(stock.inventory.available_stock) + "개 / 안전재고 " + number(stock.inventory.safety_stock) + "개", "채널별 판매 가능 재고와 품절 발생 시점을 확인합니다.");
    }
    if (down && ads.comparable && ads.impressions < ads.avgImpressions) {
      suggest("고객 유입 감소 가능성", "광고 노출 " + number(ads.avgImpressions) + "회/일 → " + number(ads.impressions) + "회", "유입수, 광고 게재 제한과 검색 노출 변화를 확인합니다.");
    }
    if (down && ended.length) {
      suggest("행사 종료 영향 가능성", "최근 종료 · " + promotionEvidence(ended, "end_date"), "행사 종료 전후로 채널별 판매량과 할인 적용 현황을 확인합니다.");
    }
    const unitsStable = sales.unitsRate !== null && !sales.unitsDirection;
    if (sales.revenueDirection === "down" && unitsStable && sales.price !== null && sales.avgPrice !== null && sales.price < sales.avgPrice) {
      suggest("실판매가격 하락 가능성", "가중 평균 실판매가 " + number(sales.avgPrice) + "원 → 당일 " + number(sales.price) + "원", "할인과 채널·상품 구성 변화가 실판매가에 미친 영향을 확인합니다.");
    }
    if (ads.comparable && ads.spend > ads.avgSpend && ads.roasDown) {
      suggest("광고 효율 악화 가능성", "일평균 광고비 변화 " + rateText(ads.spendRate) + " · ROAS 상대 변화 " + rateText(ads.roasRate), "플랫폼별 캠페인 구성, 기여 기간과 전환 집계 지연을 확인합니다.");
    }
    if (issues.length) followups.push(...issues.map(issue => issue.message));
    if (down && !candidates.length) followups.push("채널별 판매와 유입 변화를 대조해 급감 시점을 확인합니다.");

    // 확인된 사업 위험을 대표 등급으로 유지하면서 데이터 부족은 별도로 전달한다.
    const adRisk = ads.spendUp || ads.roasDown || ads.conversionStall;
    const plannedIncrease = up && active.length > 0 && sales.revenueDirection !== "down";
    const salesRisk = (up || down || sales.revenueDirection) && !plannedIncrease;
    let status = "normal";
    if (stock?.urgent) status = "urgent";
    else if (stock?.belowSafety || stock?.excess || adRisk || salesRisk) status = "caution";
    else if (issues.length) status = "hold";
    else if (plannedIncrease) status = "watch";
    return { product, sales, stock, ads, adAdjustedRevenue: adAdjustedRevenue(sales, ads), promotions, status, issues, facts, candidates, evidence, followups: [...new Set(followups)] };
  }

  function promotionEvidence(rows, dateField) {
    return rows.map(row => row.promotion_name + " (" + row.channel + " · " + row[dateField] + ")").join(", ");
  }

  function comparePriority(left, right) {
    return statusRank[left.status] - statusRank[right.status]
      || (left.stock?.depletionDays ?? Infinity) - (right.stock?.depletionDays ?? Infinity)
      || (right.stock?.shortage ?? 0) - (left.stock?.shortage ?? 0)
      || Math.abs(right.sales.unitsRate ?? 0) - Math.abs(left.sales.unitsRate ?? 0)
      || left.product.sku.localeCompare(right.product.sku);
  }

  function analyze(tables, date, settings = AX.defaults) {
    const dates = Array.from({ length: 30 }, (_, index) => AX.dayAt(date, index - 29));
    const index = AX.indexTables(tables);
    const items = tables.products.map(product => analyzeProduct(product, AX.coverageFor(product, index, dates), date, settings));
    return { date, dates, index, items: items.sort(comparePriority) };
  }

  function dashboard(report, brand, channel) {
    const items = report.items.filter(item => !brand || item.product.brand === brand);
    const eligibleChannels = channel ? [channel] : AX.channels;
    const groups = { brand: new Map(), channel: new Map() };
    const trend = report.dates.map(date => {
      let units = 0;
      let revenue = 0;
      let missing = 0;
      let received = 0;
      for (const item of items) {
        const product = item.product;
        if (product.launch_date > date) continue;
        for (const name of eligibleChannels) {
          const row = report.index.sales.get(AX.keyOf(date, product.sku, name));
          if (!row) { missing++; continue; }
          received++;
          units += row.units_sold;
          revenue += row.sales_amount;
          if (date === report.date) {
            groups.brand.set(product.brand, (groups.brand.get(product.brand) || 0) + row.sales_amount);
            groups.channel.set(name, (groups.channel.get(name) || 0) + row.sales_amount);
          }
        }
      }
      return { date, units: received ? units : null, revenue: received ? revenue : null, missing, received };
    });
    const statuses = Object.fromEntries(Object.keys(statusLabels).map(key => [key, 0]));
    items.forEach(item => { statuses[item.status]++; });
    return { items, statuses, trend, today: trend.at(-1), groups };
  }

  Object.assign(AX, { analyze, dashboard, statusLabels, number, rateText, roas });
})(globalThis.JAYU = globalThis.JAYU || {});
