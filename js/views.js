(function (AX) {
  "use strict";

  const titles = { dashboard: "종합현황", alerts: "이상징후", analysis: "원인분석", data: "데이터 관리", settings: "분석 설정" };
  const labels = { started: "최근 시작 · 진행 중", active: "진행 중", ended: "최근 종료", upcoming: "예정", past: "종료" };
  const statusOrder = ["urgent", "caution", "watch", "normal", "hold"];
  const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  const num = AX.number;
  const display = (value, unit) => value === null ? "산출 불가" : escape(num(value)) + unit;
  const asText = value => value === null ? "미확인" : escape(value);
  const badge = key => '<span class="badge ' + key + '">' + AX.statusLabels[key] + "</span>";
  const detailLink = sku => "#analysis/" + encodeURIComponent(sku);
  const option = (value, label, selected) => '<option value="' + escape(value) + '"' + (value === selected ? " selected" : "") + ">" + escape(label) + "</option>";
  const heading = (name, detail) => '<header class="page-heading"><h1 id="page-title">' + name + "</h1><p>" + detail + "</p></header>";

  function list(values, fallback) {
    if (!values.length) return '<p class="muted">' + fallback + "</p>";
    return "<ul>" + values.map(value => "<li>" + escape(value) + "</li>").join("") + "</ul>";
  }

  function metric(label, value, note, tone = "") {
    return '<article class="metric ' + tone + '"><span>' + label + '</span><strong>' + value + "</strong><small>" + note + "</small></article>";
  }

  function chart(rows, field, title, summary, showControls) {
    const fieldName = field === "revenue" ? "매출" : "판매량";
    const first = rows[0].date;
    const last = rows.at(-1).date;
    const controls = showControls ? '<div class="segmented" aria-label="판매 추이 지표">' +
      [["revenue", "매출"], ["units", "판매량"]].map(([key, label]) => '<button type="button" data-chart="' + key +
        '" aria-pressed="' + (key === field) + '">' + label + "</button>").join("") + "</div>" : "";
    const table = rows.map(row => '<tr><td data-label="날짜">' + row.date + '</td><td data-label="매출">' + display(row.revenue, "원") +
      '</td><td data-label="판매량">' + display(row.units, "개") + '</td><td data-label="집계">' +
      (row.launched === false ? "출시 전" : row.missing ? "누락 포함" : row.units === null ? "집계 없음" : "수집") + "</td></tr>").join("");
    return '<section class="panel trend-panel"><header class="panel-header"><div><h2>' + title +
      '</h2><p>' + first.replaceAll("-", ".") + " ~ " + last.replaceAll("-", ".") + '</p></div>' + controls + '</header>' +
      '<div class="chart-unit">' + fieldName + " · " + (field === "revenue" ? "원" : "개") +
      '</div><canvas id="sales-chart" role="img" aria-label="' + title + ", " + fieldName + ", " + first + "부터 " + last +
      '까지. 일별 수치는 아래 표에서 확인할 수 있습니다."></canvas>' +
      '<div class="chart-legend"><span class="legend-line"></span>' + fieldName + '<span class="legend-gap"></span>부분 집계·누락</div>' +
      '<details class="chart-table"><summary>' + summary + '</summary><div class="table-wrap"><table><thead><tr><th>날짜</th><th>매출</th><th>판매량</th><th>집계</th></tr></thead><tbody>' + table +
      "</tbody></table></div></details></section>";
  }

  function breakdown(title, name, group) {
    const amounts = [...group].sort((a, b) => b[1] - a[1]);
    const max = Math.max(1, ...amounts.map(([, amount]) => amount));
    return '<section class="panel breakdown"><header class="panel-header"><div><h2>' + title + '</h2><p>분석일 · 확인된 판매 매출</p></div></header>' +
      (amounts.length ? '<div class="bar-list">' + amounts.map(([label, amount]) => '<div class="bar-row"><span>' + escape(label) +
        "</span><strong>" + display(amount, "원") + '</strong><span class="meter"><span style="width:' + (amount / max * 100) + '%"></span></span></div>').join("") +
        "</div>" : '<p class="empty">' + name + " 매출 데이터가 없습니다.</p>") + "</section>";
  }

  function dashboard(state) {
    const data = AX.dashboard(state.report, state.brand, state.channel);
    const brands = [...new Set(state.report.items.map(item => item.product.brand))].sort((a, b) => a.localeCompare(b, "ko"));
    const attention = data.items.filter(item => item.status !== "normal").length;
    const queue = data.items.filter(item => item.status !== "normal").slice(0, 5);
    const dataScope = data.today.missing ? "누락 " + num(data.today.missing) + "건 · 부분 집계" : "분석 기준일 집계";
    const date = state.report.date.replaceAll("-", ".");
    const period = state.report.dates[0].slice(5).replace("-", ".") + " – " + state.report.date.slice(5).replace("-", ".");
    const statuses = statusOrder.map(key => '<a href="#alerts/' + key + '">' + badge(key) + '<span class="status-total"><strong>' + data.statuses[key] + "</strong>개</span></a>").join("");
    const priority = queue.map(item => '<a class="queue-row" href="' + detailLink(item.product.sku) + '">' + badge(item.status) +
      '<span class="queue-label"><strong>' + escape(item.product.product_name) + '</strong><small>' +
      escape(item.facts.find(fact => /품절|가용재고 0/.test(fact)) || item.facts[0] || item.issues[0]?.message || "상세 근거 확인") +
      '</small></span><span class="chevron" aria-hidden="true"></span></a>').join("");
    return {
      html: '<section class="hero"><div><p class="hero-kicker"><span></span> COMMERCE OPERATIONS</p><h1 id="page-title">종합현황</h1>' +
        '<p>판매·재고·광고·프로모션 데이터를 한곳에서 살펴보고, 우선 대응할 상품을 확인하세요.</p>' +
        '<button type="button" class="guide-button" data-action="show-guide" aria-haspopup="dialog">사용 가이드</button></div>' +
        '<div class="hero-period"><span>30일 분석 기간</span><strong>' + period + '</strong><small>기준일 ' + date + "</small></div></section>" +
        '<div class="dashboard-tools"><h2>운영 지표</h2><div class="filter-group">' +
        '<div class="filter-control"><label for="brand-filter">브랜드</label><select id="brand-filter">' + option("", "전체 브랜드", state.brand) + brands.map(brand => option(brand, brand, state.brand)).join("") + "</select></div>" +
        '<div class="filter-control"><label for="channel-filter">채널</label><select id="channel-filter">' + option("", "전체 채널", state.channel) + AX.channels.map(channel => option(channel, channel, state.channel)).join("") + "</select></div></div></div>" +
        '<section class="metric-grid" aria-label="주요 지표">' +
        metric("전체 일매출", display(data.today.revenue, '<small>원</small>'), dataScope, "primary") +
        metric("전체 판매량", display(data.today.units, '<small>개</small>'), dataScope) +
        metric("관리 상품", display(data.items.length, '<small>개</small>'), "상품 마스터 기준") +
        metric("확인 필요 상품", display(attention, '<small>개</small>'), "긴급 대응 " + data.statuses.urgent + "개 포함", "attention") + "</section>" +
        '<section class="status-strip" aria-label="우선순위별 상품 수">' + statuses + '</section>' +
        '<p class="scope-note">채널 필터는 매출·판매량에 적용됩니다. 상품 우선순위와 재고는 전체 채널 기준입니다.</p>' +
        '<div class="main-grid">' + chart(data.trend, state.chartField, "30일 판매 추이", "일별 수치 보기", true) +
        '<section class="panel queue"><header class="panel-header"><div><h2>우선 확인할 상품</h2><p>사업 위험 및 대응 시급성 기준</p></div><a class="text-link" href="#alerts">전체 보기</a></header>' +
        (priority || '<p class="empty">확인이 필요한 상품이 없습니다.</p>') + "</section></div>" +
        '<div class="two-grid">' + breakdown("브랜드별 판매", "브랜드", data.groups.brand) + breakdown("채널별 판매", "채널", data.groups.channel) + "</div>",
      chart: { rows: data.trend, field: state.chartField }
    };
  }

  function alerts(state) {
    const selected = statusOrder.includes(state.route.arg) ? state.route.arg : "";
    const rows = state.report.items.filter(item => !selected || item.status === selected);
    const filters = [["", "전체"], ...statusOrder.map(key => [key, AX.statusLabels[key]])].map(([key, label]) => {
      const count = key ? state.report.items.filter(item => item.status === key).length : state.report.items.length;
      return '<a href="#alerts' + (key ? "/" + key : "") + '" class="filter-tab"' + (selected === key ? ' aria-current="page"' : "") + ">" + label + " <span>" + count + "</span></a>";
    }).join("");
    return { html: heading("이상징후", "상품별 위험을 대응 시급성 순으로 확인합니다.") +
      '<div class="filter-tabs" aria-label="우선순위 필터">' + filters + '</div><section class="panel alerts-panel" aria-label="이상징후 목록">' +
      '<div class="table-wrap"><table class="alerts-table"><thead><tr><th>상품 / 우선순위</th><th>발견된 이상징후</th><th>판매량 / 매출</th><th>재고 위험</th><th>광고 이상징후</th><th>데이터 검증</th></tr></thead><tbody>' +
      rows.map(item => {
        const stock = item.stock;
        const risk = stock?.urgent ? "품절 위험" : stock?.belowSafety ? "안전재고 미달" : stock?.excess ? "재고 과다" : stock ? "위험 미감지" : "판단 보류";
        const ads = [item.ads.spendUp && "광고비 증가", item.ads.roasDown && "ROAS 하락", item.ads.conversionStall && "전환 정체·감소"].filter(Boolean);
        return '<tr><td data-label="상품 / 우선순위">' + badge(item.status) + '<a class="row-title" href="' + detailLink(item.product.sku) + '">' +
          escape(item.product.product_name) + '</a><small>' + escape(item.product.brand) + " · " + escape(item.product.sku) +
          '</small></td><td data-label="발견된 이상징후">' + list(item.facts, "확인된 이상징후 없음") +
          '</td><td data-label="판매량 / 매출"><span class="rate">' + AX.rateText(item.sales.unitsRate) + '</span><small>매출 ' + AX.rateText(item.sales.revenueRate) +
          '</small></td><td data-label="재고 위험">' + risk + (stock?.urgent ? "<small>예상 소진 " + display(stock.depletionDays, "일") + "</small>" : "") +
          '</td><td data-label="광고 이상징후">' + list(ads, item.ads.comparable ? "위험 미감지" : "판단 보류") +
          '</td><td data-label="데이터 검증">' + list(item.issues.map(issue => issue.message), "수집 확인") + "</td></tr>";
      }).join("") + "</tbody></table></div>" + (!rows.length ? '<p class="empty">이 상태에 해당하는 상품이 없습니다.</p>' : "") + "</section>" };
  }

  function statRows(rows) {
    return '<dl class="stats">' + rows.map(([label, value]) => "<div><dt>" + label + "</dt><dd>" + value + "</dd></div>").join("") + "</dl>";
  }

  function analysis(state) {
    const item = state.report.items.find(row => row.product.sku === state.route.arg)
      || state.report.items.find(row => row.product.sku === state.selectedSku) || state.report.items[0];
    if (!item) return { html: heading("원인분석", "데이터 관리에서 상품 마스터를 적용하세요.") };
    const { product, sales, stock, ads, adAdjustedRevenue } = item;
    const trend = sales.trend.map(row => ({ ...row, missing: row.launched && !row.complete }));
    const record = stock?.inventory;
    const inventoryBody = record ? statRows([
      ["가용재고", display(record.available_stock, "개")], ["안전재고", display(record.safety_stock, "개")],
      ["기본 유지 기간", display(stock.baseline.days, "일")], ["기본 예상 부족", display(stock.baseline.shortage, "개")],
      ...(stock.stress ? [["급증 지속 시 유지 기간", display(stock.stress.days, "일")], ["급증 지속 시 예상 부족", display(stock.stress.shortage, "개")]] : []),
      ["다음 입고 예정일", stock.arrivalDays === null ? "확인 필요" + (record.next_arrival_date ? " · " + record.next_arrival_date : "") : record.next_arrival_date],
      ["입고 예정수량", record.next_arrival_qty === null ? "확인 필요" : display(record.next_arrival_qty, "개")],
      ["입고 직후 예상 가용재고", display(stock.expectedOnArrival, "개")],
      ["조달 소요기간", record.lead_time_days === null ? "확인 필요" : display(record.lead_time_days, "일")]
    ]) : '<p class="empty">분석일 재고 스냅숏 확인 필요' + (item.issues.find(issue => issue.type === "inventory") ? ' · ' + escape(item.issues.find(issue => issue.type === "inventory").message) : "") + "</p>";
    const adBody = statRows([
      ["광고비 · 7일 평균", display(ads.avgSpend, "원")], ["광고비 · 당일", display(ads.spend, "원")],
      ["광고비 변화", AX.rateText(ads.spendRate)], ["ROAS · 7일 통합", display(ads.baselineRoas, "%")],
      ["ROAS · 당일", display(ads.todayRoas, "%")], ["ROAS 상대 변화", AX.rateText(ads.roasRate)]
    ]) + '<p class="panel-note">광고 기여 매출은 플랫폼별로 중복 기여될 수 있습니다. 매출 지표는 판매 CSV에서 집계합니다.</p>';
    const adjusted = adAdjustedRevenue;
    const comparisonNote = adjusted.difference === null
      ? '<p class="panel-note">해당 기간의 판매·광고 자료가 모두 갖춰져야 계산할 수 있습니다.</p>'
      : adjusted.baseline <= 0 ? '<p class="panel-note">직전 7일 평균 기준값이 0원 이하이면 변화율을 표시하지 않습니다.</p>' : "";
    const adjustedBody = '<section class="ad-adjusted-revenue" aria-labelledby="ad-adjusted-title">' +
      '<header class="panel-header"><div><h3 id="ad-adjusted-title">광고비 차감 매출</h3><p>상품 단위 · 전체 판매 채널과 광고 플랫폼</p></div></header>' +
      statRows([
        ["직전 7일 평균", display(adjusted.baseline, "원")],
        ["분석일", display(adjusted.today, "원")],
        ["변화 금액", (adjusted.difference > 0 ? "+" : "") + display(adjusted.difference, "원")],
        ["변화율", AX.rateText(adjusted.rate)]
      ]) + '<p class="panel-note">매출에서 광고비만 차감한 참고 지표이며 상품 원가, 물류비, 판매 수수료 등은 반영하지 않습니다.</p>' +
      comparisonNote + '</section>';
    const finding = (name, values, fallback) => '<section class="finding"><h3>' + name + "</h3>" + list(values, fallback) + "</section>";
    return {
      html: heading("원인분석", "상품 단위로 관찰된 변화와 관련 데이터, 추가 확인 사항을 살펴봅니다.") +
        '<section class="panel briefing-panel" aria-label="운영 브리핑"><div class="briefing-controls"><div><h2>운영 브리핑</h2>' +
        '<p id="briefing-scope">현재 분석 기준일의 전체 긴급 상품을 복사합니다.</p></div>' +
        '<button type="button" class="button-primary" data-action="copy-briefing" aria-describedby="briefing-scope">슬랙·카톡 브리핑 복사</button></div>' +
        '<p id="briefing-status" role="status"></p><div id="briefing-fallback" hidden>' +
        '<label for="briefing-text">직접 복사할 브리핑</label><textarea id="briefing-text" rows="6" readonly></textarea></div></section>' +
        '<section class="panel product-heading"><div>' + badge(item.status) + '<h2>' + escape(product.product_name) + '</h2><p>' +
        escape(product.brand) + " · SKU " + escape(product.sku) + " · " + escape(product.category) + '</p></div>' +
        '<label for="product-select">상품 선택<select id="product-select">' +
        [...state.report.items].sort((a, b) => a.product.sku.localeCompare(b.product.sku))
          .map(row => option(row.product.sku, row.product.sku + " · " + row.product.product_name, product.sku)).join("") +
        '</select></label></section>' +
        (item.issues.length ? '<aside class="notice"><strong>데이터 확인 필요</strong>' + list(item.issues.map(issue => issue.message), "") + "</aside>" : "") +
        '<div class="metric-grid">' + metric("직전 7일 평균 판매량", display(sales.avgUnits, '<small>개</small>'), "분석일 제외") +
        metric("분석일 판매량", display(sales.today.units, '<small>개</small>'), "직전 7일 평균 대비 " + AX.rateText(sales.unitsRate), "primary") +
        metric("분석일 매출", display(sales.today.revenue, '<small>원</small>'), "직전 7일 평균 대비 " + AX.rateText(sales.revenueRate)) +
        metric("분석일 실판매가", display(sales.price, '<small>원</small>'), "직전 7일 가중 평균 " + display(sales.avgPrice, "원")) + "</div>" +
        '<section class="panel findings"><header class="panel-header"><div><h2>분석 결과</h2><p>수치와 시점이 함께 변한 경우를 원인 후보로 표시합니다.</p></div></header><div class="findings-grid">' +
        finding("관찰된 사실", item.facts, "확인된 이상징후가 없습니다.") +
        finding("원인 후보", item.candidates, item.issues.length ? "현재 데이터에서 확인된 후보가 없습니다. 추가 확인 사항을 살펴보세요." : "규칙에 해당하는 후보가 없습니다.") +
        finding("분석 근거", item.evidence, "판매·재고·광고의 수치는 아래 상세 지표에서 볼 수 있습니다.") +
        finding("추가 확인 사항", item.followups, "추가 확인이 필요한 항목이 없습니다.") +
        "</div></section>" + chart(trend, "units", "30일 판매량 추이", "일별 수치 보기", false) +
        '<div class="two-grid"><section class="panel"><header class="panel-header"><div><h2>재고 및 입고</h2><p>SKU 통합 가용재고</p></div></header>' +
        inventoryBody + '</section><section class="panel"><header class="panel-header"><div><h2>광고 성과</h2><p>직전 7일과 분석일 비교</p></div></header>' + adBody + adjustedBody + '</section></div>' +
        '<section class="panel"><header class="panel-header"><div><h2>프로모션</h2><p>진행 여부와 적용 채널</p></div></header>' +
        (item.promotions.length ? '<ul class="promotion-list">' + item.promotions.map(row => '<li><span class="promo-tag">' + labels[row.state] +
          "</span><div><strong>" + escape(row.promotion_name) + "</strong><small>" + escape(row.channel) + " · " + row.start_date + " ~ " + row.end_date +
          " · " + display(row.discount_rate, "%") + " 할인</small>" + (row.notes ? "<small>" + escape(row.notes) + "</small>" : "") + "</div></li>").join("") +
          "</ul>" : '<p class="empty">등록된 프로모션이 없습니다.</p>') + "</section>",
      chart: { rows: trend, field: "units" }
    };
  }

  function dateRange(type, rows, analysisDate) {
    const field = { sales: "date", inventory: "snapshot_date", advertising: "date", promotions: "start_date" }[type];
    const dates = field ? rows.flatMap(row => type === "promotions" ? [row.start_date, row.end_date] : [row[field]]).sort() : [];
    if (!field) return "분석 기준일 " + analysisDate;
    if (!dates.length) return "집계일 없음";
    return "수집 " + dates[0] + (dates[0] !== dates.at(-1) ? " ~ " + dates.at(-1) : "");
  }

  function data(state) {
    const staged = Object.keys(state.pending);
    const check = state.proposed;
    const stagedNames = staged.map(type => escape(state.pending[type].name)).join(", ");
    const allIssues = state.report.items.flatMap(item => item.issues.map(issue => ({ ...issue, sku: item.product.sku, name: item.product.product_name })));
    const proposedWarnings = state.proposedReport ? state.proposedReport.items.flatMap(item => item.issues) : [];
    const errors = check?.errors || [];
    const files = AX.fileTypes.map(type => {
      const schema = AX.schemas[type];
      const isPending = Boolean(state.pending[type]);
      const rows = isPending ? check.tables[type] : state.tables[type];
      const fileError = errors.filter(error => error.type === type);
      const fileIssues = allIssues.filter(issue => issue.type === type);
      return '<details class="file-card panel"' + (state.openFiles.has(type) ? " open" : "") + ' data-file-card="' + type + '"><summary><span><strong>' +
        schema.name + '</strong><small>' + type + '.csv · ' + escape(state.sources[type]) + "</small></span><span>" +
        num(state.tables[type].length) + "행" + (isPending ? ' <span class="promo-tag">검토 중</span>' : "") + '</span></summary>' +
        '<div class="file-body"><div class="file-toolbar"><div><strong>' + (isPending ? "적용 전 미리보기 · 유효 " + num(rows.length) + "행" : "적용 중 데이터") +
        "</strong><small>" + dateRange(type, rows, state.report.date) + " · 분석일 " + state.report.date +
        '</small></div><div class="actions"><label class="file-picker button">CSV 선택<input type="file" accept=".csv,text/csv" data-upload="' + type +
        '"></label><button type="button" data-download="' + type + '">샘플 CSV 다운로드</button>' +
        (isPending ? '<button type="button" data-remove="' + type + '">선택 취소</button>' : "") + "</div></div>" +
        (fileError.length ? '<div class="notice error"><strong>적용 불가</strong>' + list(fileError.map(error => (error.line ? error.line + "행 · " : "") + error.message), "") + "</div>" : "") +
        (rows.length ? '<div class="table-wrap preview"><table><thead><tr>' + schema.fields.map(field => "<th>" + field + "</th>").join("") +
          "</tr></thead><tbody>" + rows.slice(0, 5).map(row => "<tr>" + schema.fields.map(field => '<td data-label="' + field + '">' + asText(row[field]) + "</td>").join("") +
          "</tr>").join("") + '</tbody></table></div><p class="panel-note">유효 행 중 최대 5행을 표시합니다.</p>' : '<p class="empty">표시할 유효 행이 없습니다.</p>') +
        (fileIssues.length ? '<div class="diagnostics"><strong>적용 중 데이터 검증</strong>' +
          fileIssues.map(issue => issue.entries?.length
            ? '<details class="diagnostic"><summary>' + escape(issue.sku + " · " + issue.name + " · " + issue.message) + "</summary>" + list(issue.entries, "") + "</details>"
            : '<p class="diagnostic">' + escape(issue.sku + " · " + issue.name + " · " + issue.message) + "</p>").join("") + "</div>" :
          '<p class="panel-note">수집 상태 확인 완료</p>') + "</div></details>";
    }).join("");

    return { html: heading("데이터 관리", "CSV를 미리 보고 검증한 뒤 분석에 적용합니다. 파일은 현재 브라우저에서 처리됩니다.") +
      '<section class="panel data-overview"><div><h2>분석 데이터</h2><p>분석 기준일 ' + state.report.date + " · " + AX.fileTypes.length +
      '개 파일 · 데이터 확인 필요 ' + state.report.items.filter(item => item.issues.length).length + '개 상품</p></div><div class="actions">' +
      '<button type="button" data-action="load-samples" class="button-primary">샘플 데이터 불러오기</button>' +
      '<button type="button" data-action="reset-samples">샘플 데이터 초기화</button></div></section>' +
      (state.message ? '<div class="notice ' + (state.message.error ? "error" : "success") + '" role="status">' + escape(state.message.text) + "</div>" : "") +
      (staged.length ? '<section class="notice ' + (errors.length ? "error" : "") + '" aria-label="가져오기 전 검증"><div><strong>가져오기 전 검증</strong><p>' + stagedNames +
        '</p><p>' + (errors.length ? "오류 " + errors.length + "건 · 현재 데이터가 유지됩니다." : "형식과 SKU 검증 완료 · 적용 후 확인 필요 항목 " + proposedWarnings.length + "건") +
        "</p>" + (errors.length ? list(errors.slice(0, 12).map(error => AX.schemas[error.type].name + " · " + (error.line ? error.line + "행 · " : "") + error.message), "") +
          (errors.length > 12 ? "<p>전체 오류는 파일별 미리보기에서 확인할 수 있습니다.</p>" : "") :
          list(proposedWarnings.slice(0, 8).map(issue => issue.message), "적용 후 수집 상태가 확인되었습니다.")) + '</div><div class="actions">' +
        '<button type="button" class="button-primary" data-action="apply-upload"' + (errors.length ? " disabled" : "") + '>검증한 CSV 적용</button>' +
        '<button type="button" data-action="clear-upload">전체 선택 취소</button></div></section>' : "") +
      '<div class="file-list">' + files + '</div><p class="scope-note">파일은 현재 탭에서 유지됩니다. 페이지를 새로 열면 가상 샘플부터 시작합니다.</p>' };
  }

  function settings(state) {
    return { html: heading("분석 설정", "기준값을 바꾸면 분석 결과와 종합현황이 즉시 갱신됩니다.") +
      '<section class="panel settings-panel"><header class="panel-header"><div><h2>이상징후 임계값</h2><p>가상 환경에서 사용하는 베타 기준입니다.</p></div>' +
      '<button type="button" data-action="reset-settings">기본 설정 복원</button></header><form id="settings-form" novalidate>' +
      AX.settingsFields.map(([key, label, unit, detail]) => '<div class="setting-row"><div><label for="setting-' + key + '">' + label +
        '</label><small id="setting-hint-' + key + '">' + detail + '</small></div><div class="setting-entry"><input type="number" min="0" step="any" max="1000000000000" required id="setting-' +
        key + '" aria-describedby="setting-hint-' + key + '" data-setting="' + key + '" value="' + state.settings[key] + '"><span>' + unit + "</span></div></div>").join("") +
      '</form><p class="panel-note" id="settings-result" role="status">' + settingsResult(state.report) + "</p></section>" };
  }

  function settingsResult(report) {
    const statuses = statusOrder.map(key => AX.statusLabels[key] + " " + report.items.filter(item => item.status === key).length + "개");
    return "현재 분류 · " + statuses.join(" · ");
  }

  AX.views = { dashboard, alerts, analysis, data, settings, settingsResult, titles };
})(globalThis.JAYU = globalThis.JAYU || {});
