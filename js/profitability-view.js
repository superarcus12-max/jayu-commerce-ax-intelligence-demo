(function (AX) {
  "use strict";

  const escape = value => String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
  const costs = [
    ["refunds", "미반영 환불"], ["cogs", "매출원가"], ["fees", "판매 수수료"],
    ["logistics", "변동 물류비"], ["ad_spend", "광고비"], ["other_cost", "기타 변동비"]
  ];
  const issueLabels = {
    prelaunch: "출시 전 기간", sales: "판매 채널 집계", advertising: "광고 플랫폼 집계", unit_cost: "적용 원가",
    refunds: "미반영 환불액", returns: "재판매 가능 반품 수량", fees: "판매 수수료",
    logistics: "변동 물류비", other_cost: "기타 변동비"
  };
  const cases = [["0003", "매출 증가·공헌이익 감소"], ["0005", "공헌이익 적자·비용 구성"]];
  const href = sku => "#profitability/" + encodeURIComponent(sku);
  const amount = value => Number.isFinite(value) ? AX.number(value) + "원" : "산출 불가";
  const percent = value => Number.isFinite(value) ? AX.number(value) + "%" : "산출 불가";
  const delta = (value, format) => (value > 0 ? "+" : "") + format(value);
  const isHeld = row => row.contribution_today === null || row.contribution_baseline === null;
  const alert = (value, formatted) => value < 0 ? '<span class="profit-negative">' + formatted + "</span>" : formatted;

  function summary(label, value, note) {
    return '<article class="metric"><span>' + label + '</span><strong>' + AX.number(value) + '개</strong><small>' + note + "</small></article>";
  }

  function compareCell(today, baseline, format) {
    return "<span>" + alert(today, format(today)) + "<small>7일 " + format(baseline) + "</small></span>";
  }

  function table(headers, rows, name) {
    return '<div class="table-wrap"><table class="' + name + '"><thead><tr>' +
      headers.map(header => '<th scope="col">' + header + "</th>").join("") + "</tr></thead><tbody>" +
      rows.map(row => "<tr>" + row.map((cell, index) =>
        '<td data-label="' + headers[index] + '">' + cell + "</td>").join("") + "</tr>").join("") +
      "</tbody></table></div>";
  }

  function listProducts(products) {
    return table(["상품", "매출", "공헌이익", "공헌이익률", "7일 대비 변화"],
      products.map(row => [
        '<span><a href="' + href(row.sku) + '">' + escape(row.product_name) + '</a><small>SKU ' + escape(row.sku) + "</small></span>",
        compareCell(row.revenue_today, row.revenue_baseline, amount),
        compareCell(row.contribution_today, row.contribution_baseline, amount),
        compareCell(row.margin_today, row.margin_baseline, percent),
        "<span>" + alert(row.contribution_change, delta(row.contribution_change, amount)) +
          "<small>" + (isHeld(row) ? "판단 보류" : delta(row.contribution_change_rate, percent)) + "</small></span>"
      ]), "profit-table");
  }

  function detail(row, products) {
    const missing = [["분석일", row.missing_today], ["직전 7일", row.missing_baseline]]
      .filter(([, keys]) => keys).map(([period, keys]) => period + " · " +
        keys.split("|").map(key => Object.hasOwn(issueLabels, key) ? issueLabels[key] : key).join(", "));
    return '<section class="panel profit-detail"><div class="product-heading"><div><span class="profit-label">비용 구성 · SKU ' +
      escape(row.sku) + '</span><h2>' + escape(row.product_name) + '</h2></div>' +
      '<label for="profitability-product">상품 선택<select id="profitability-product">' + products.map(product =>
        '<option value="' + escape(product.sku) + '"' + (product.sku === row.sku ? " selected" : "") + ">" +
        escape(product.sku + " · " + product.product_name) + "</option>").join("") + "</select></label></div>" +
      table(["비용 항목", "직전 7일 평균", "분석일"], costs.map(([key, label]) =>
        [label, amount(row[key + "_baseline"]), amount(row[key + "_today"])]), "profit-costs") +
      (missing.length ? '<div class="profit-issues"><strong>자료 확인 필요</strong><ul>' +
        missing.map(message => "<li>" + escape(message) + "</li>").join("") + "</ul></div>" : "") +
      '<p class="panel-note">공헌이익률은 미반영 환불 차감 후 매출을 분모로 계산합니다. 광고비는 상품 단위로 합산합니다.</p></section>';
  }

  function profitability(state) {
    const snapshot = AX.profitabilitySnapshot;
    if (!snapshot?.products?.length) {
      return { html: '<header class="page-heading"><h1 id="page-title">수익성 분석</h1><p>공개 시연 스냅숏을 불러올 수 없습니다.</p></header>' };
    }
    const { products, analysis_date: date } = snapshot;
    const selected = products.find(row => row.sku === state.route.arg) ||
      products.find(row => row.sku === cases[0][0]) || products[0];
    const exampleLinks = cases.map(([sku, label]) => {
      const row = products.find(item => item.sku === sku);
      if (!row) return "";
      return '<a class="panel profit-case" href="' + href(sku) + '"' + (selected.sku === sku ? ' aria-current="true"' : "") +
        '><small>' + label + '</small><strong>' + escape(row.product_name) + '</strong><span>당일 공헌이익 ' +
        alert(row.contribution_today, amount(row.contribution_today)) + "</span></a>";
    }).join("");
    return { html: '<header class="page-heading"><h1 id="page-title">수익성 분석</h1><p>상품별 매출과 비용으로 공헌이익을 비교합니다.</p></header>' +
      '<section class="panel profit-scope" aria-label="스냅숏 안내"><strong>교육용 가상 데이터 · 사전 생성 스냅숏</strong><p>분석일 ' +
      escape(date) + " · 기준 기간 " + AX.dayAt(date, -7) + " ~ " + AX.dayAt(date, -1) + "</p>" +
      '<p>Python·SQLite에서 계산한 결과를 공개 화면이 표시합니다. 운영 화면의 CSV 업로드나 분석일 변경은 이 스냅숏에 반영되지 않습니다.</p></section>' +
      '<section class="metric-grid profit-metrics" aria-label="수익성 요약">' +
      summary("분석 상품", products.length, "스냅숏 범위") +
      summary("공헌이익 적자", products.filter(row => row.contribution_today < 0).length, "분석일 공헌이익이 음수") +
      summary("매출 증가·공헌이익 감소", products.filter(row => row.revenue_up_contribution_down === 1).length, "직전 7일 평균 대비") +
      summary("자료 부족·판단 보류", products.filter(isHeld).length, "당일 또는 기준 기간 비교 불가") + "</section>" +
      '<section class="profit-cases"><h2>대표 분석 사례</h2><div class="two-grid">' + exampleLinks + "</div></section>" +
      detail(selected, products) +
      '<section class="panel profit-results"><header class="panel-header"><div><h2>상품별 공헌이익</h2>' +
      '<p>분석일 수치와 직전 7일 기준을 함께 표시합니다.</p></div></header>' + listProducts(products) + "</section>" };
  }

  AX.views.titles.profitability = "수익성 분석";
  AX.views.profitability = profitability;
})(globalThis.JAYU);
