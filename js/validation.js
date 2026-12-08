(function (AX) {
  "use strict";

  const channels = ["자사몰", "네이버 스마트스토어", "쿠팡"];
  const schemas = {
    products: { name: "상품 마스터", fields: "sku brand product_name category list_price launch_date", dates: ["launch_date"], numbers: ["list_price"], key: ["sku"] },
    sales: { name: "판매", fields: "date sku channel units_sold order_count sales_amount", dates: ["date"], numbers: ["sales_amount"], counts: ["units_sold", "order_count"], key: ["date", "sku", "channel"] },
    inventory: { name: "재고", fields: "snapshot_date sku available_stock safety_stock next_arrival_date next_arrival_qty lead_time_days", dates: ["snapshot_date", "next_arrival_date"], counts: ["available_stock", "safety_stock", "next_arrival_qty", "lead_time_days"], optional: ["next_arrival_date", "next_arrival_qty", "lead_time_days"], key: ["snapshot_date", "sku"] },
    advertising: { name: "광고", fields: "date sku ad_platform ad_spend impressions clicks conversions attributed_revenue", dates: ["date"], numbers: ["ad_spend", "attributed_revenue"], counts: ["impressions", "clicks", "conversions"], key: ["date", "sku", "ad_platform"] },
    promotions: { name: "프로모션", fields: "promotion_id sku channel promotion_name start_date end_date discount_rate notes", dates: ["start_date", "end_date"], numbers: ["discount_rate"], optional: ["notes"], key: ["promotion_id", "sku", "channel"] }
  };
  Object.values(schemas).forEach(schema => { schema.fields = schema.fields.split(" "); });
  const fileTypes = Object.keys(schemas);
  const dayMs = 86400000;

  function isDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const time = Date.parse(value);
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
  }

  function dayAt(date, offset) {
    return new Date(Date.parse(date) + offset * dayMs).toISOString().slice(0, 10);
  }

  function daysBetween(from, to) {
    return (Date.parse(to) - Date.parse(from)) / dayMs;
  }

  function keyOf(...parts) {
    return JSON.stringify(parts);
  }

  function readTable(type, text) {
    const schema = schemas[type];
    const errors = [];
    const rows = [];
    const fail = (line, message) => errors.push({ type, line, message });
    let parsed;
    try {
      parsed = AX.parseCsv(text);
    } catch (error) {
      fail(null, error.message);
      return { rows, errors };
    }
    const header = parsed[0]?.cells.map(cell => cell.trim()) || [];
    const missing = schema.fields.filter(field => !header.includes(field));
    if (missing.length) fail(1, "필수 열 누락 · " + missing.join(", "));
    if (new Set(header).size !== header.length || header.includes("")) fail(1, "빈 열 이름 또는 중복 열 이름");
    if (errors.length) return { rows, errors };
    const positions = schema.fields.map(field => header.indexOf(field));
    const keys = new Set();
    for (const record of parsed.slice(1)) {
      const previousErrors = errors.length;
      if (record.cells.length !== header.length) {
        fail(record.line, "헤더와 값의 개수가 다릅니다.");
        continue;
      }
      const row = { line: record.line };
      schema.fields.forEach((field, index) => {
        const raw = record.cells[positions[index]].trim();
        if (raw === "") {
          if (schema.optional?.includes(field)) row[field] = null;
          else fail(record.line, field + " 값이 비어 있습니다.");
        } else if (schema.dates?.includes(field)) {
          if (!isDate(raw)) fail(record.line, field + " 날짜 형식 오류 · " + raw);
          else row[field] = raw;
        } else if (schema.counts?.includes(field) || schema.numbers?.includes(field)) {
          const number = Number(raw);
          const integer = schema.counts?.includes(field);
          if (!/^\d+(?:\.\d+)?$/.test(raw) || !Number.isFinite(number) || number > Number.MAX_SAFE_INTEGER || (integer && !/^\d+$/.test(raw))) {
            fail(record.line, field + " 숫자 형식 또는 범위 오류 · " + raw);
          } else row[field] = number;
        } else {
          row[field] = raw;
        }
      });
      if (row.channel && !channels.includes(row.channel)) fail(record.line, "지원하지 않는 판매채널 · " + row.channel);
      if (type === "promotions" && row.end_date < row.start_date) fail(record.line, "행사 종료일이 시작일보다 빠릅니다.");
      if (type === "promotions" && row.discount_rate > 100) fail(record.line, "할인율은 0~100이어야 합니다.");
      if (errors.length > previousErrors) continue;
      const key = keyOf(...schema.key.map(field => row[field]));
      if (keys.has(key)) fail(record.line, "동일 집계 키 중복 · " + schema.key.map(field => row[field]).join(" / "));
      else rows.push(row);
      keys.add(key);
    }
    if (type === "products" && rows.length === 0) fail(null, "상품 마스터에 유효한 행이 없습니다.");
    return { rows, errors };
  }

  function validateFiles(files) {
    const tables = {};
    const errors = [];
    fileTypes.forEach(type => {
      const result = readTable(type, files[type] || "");
      tables[type] = result.rows;
      errors.push(...result.errors);
    });
    const productCodes = new Set(tables.products.map(product => product.sku));
    for (const type of fileTypes.slice(1)) {
      tables[type] = tables[type].filter(row => {
        if (productCodes.has(row.sku)) return true;
        errors.push({ type, line: row.line, message: "상품 마스터에 없는 SKU · " + row.sku });
        return false;
      });
    }
    return { tables, errors };
  }

  function indexTables(tables) {
    const sales = new Map(tables.sales.map(row => [keyOf(row.date, row.sku, row.channel), row]));
    const snapshots = new Map();
    const ads = new Map();
    const promotions = new Map();
    function add(group, key, row) {
      if (!group.has(key)) group.set(key, []);
      group.get(key).push(row);
    }
    for (const row of tables.inventory) add(snapshots, row.sku, row);
    for (const row of tables.advertising) add(ads, keyOf(row.date, row.sku), row);
    for (const row of tables.promotions) add(promotions, row.sku, row);
    return { sales, snapshots, ads, promotions };
  }

  function coverageFor(product, index, dates) {
    const sku = product.sku;
    const applicable = dates.filter(date => product.launch_date <= date);
    const reference = dates.at(-1);
    const missingSales = [];
    const missingAds = [];
    const expectedPlatforms = new Set(applicable.flatMap(date => (index.ads.get(keyOf(date, sku)) || []).map(row => row.ad_platform)));
    const days = dates.map(date => {
      const launched = product.launch_date <= date;
      const sales = channels.map(channel => index.sales.get(keyOf(date, sku, channel)) || null);
      if (launched) channels.forEach((channel, position) => {
        if (!sales[position]) missingSales.push({ date, channel });
      });
      const ads = index.ads.get(keyOf(date, sku)) || [];
      const collected = new Set(ads.map(row => row.ad_platform));
      const absent = [...expectedPlatforms].filter(platform => !collected.has(platform));
      const adsComplete = launched && collected.size > 0 && !absent.length;
      if (launched && !adsComplete) missingAds.push(date + (absent.length ? " · " + absent.join(", ") : ""));
      return { date, launched, sales, ads, adsComplete };
    });
    const snapshots = index.snapshots.get(sku) || [];
    const inventory = snapshots.find(row => row.snapshot_date === reference) || null;
    const nearest = [...snapshots].sort((a, b) => {
      return Math.abs(daysBetween(a.snapshot_date, reference)) - Math.abs(daysBetween(b.snapshot_date, reference));
    })[0] || null;
    const issues = [];
    if (missingSales.length) issues.push({ type: "sales", message: "판매 집계 " + missingSales.length + "건 누락", entries: missingSales.map(item => item.date + " · " + item.channel) });
    if (missingAds.length) issues.push({ type: "advertising", message: "광고 데이터 미수집 " + missingAds.length + "/" + applicable.length + "일", entries: missingAds });
    if (!inventory) issues.push({ type: "inventory", message: nearest ? "재고 기준일 불일치 · 기준일 " + reference + ", 최근접 스냅숏 " + nearest.snapshot_date : "재고 스냅숏 미수집" });
    if (inventory && (!inventory.next_arrival_date || inventory.next_arrival_date < reference || !inventory.next_arrival_qty || inventory.lead_time_days === null)) {
      const missing = [];
      if (!inventory.next_arrival_date) missing.push("입고 예정일");
      else if (inventory.next_arrival_date < reference) missing.push("입고 예정일 갱신");
      if (inventory.next_arrival_qty === null) missing.push("입고 예정수량");
      else if (inventory.next_arrival_qty === 0) missing.push("입고 예정수량 0개");
      if (inventory.lead_time_days === null) missing.push("조달 소요기간");
      issues.push({ type: "inventory", message: "재고 정보 확인 필요 · " + missing.join(", ") });
    }
    return { days, inventory, nearest, issues, promotions: index.promotions.get(sku) || [] };
  }

  Object.assign(AX, { channels, schemas, fileTypes, isDate, dayAt, daysBetween, keyOf, readTable, validateFiles, indexTables, coverageFor });
})(globalThis.JAYU = globalThis.JAYU || {});
