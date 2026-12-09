(function (AX) {
  "use strict";

  const sampleDate = "2026-12-07";
  const appTitle = document.title;
  const main = document.getElementById("main");
  const dateInput = document.getElementById("reference-date");
  const announcement = document.getElementById("announcement");
  const locationLabel = document.querySelector("#location strong");
  const state = {
    date: sampleDate, settings: { ...AX.defaults }, files: {}, tables: {}, report: null,
    route: null, selectedSku: null, brand: "", channel: "", chartField: "revenue", openFiles: new Set(["sales"]),
    sources: {}, pending: {}, proposed: null, proposedReport: null, message: null
  };
  const fileReads = new Map();
  let chartObserver;

  function recalculate() {
    state.report = AX.analyze(state.tables, state.date, state.settings);
    if (!state.report.items.some(item => item.product.brand === state.brand)) state.brand = "";
  }

  function parseRoute() {
    const [page, token = ""] = window.location.hash.slice(1).split("/");
    let arg = "";
    try { arg = decodeURIComponent(token); } catch { /* 사용할 수 없는 주소 인수는 무시한다. */ }
    return { page: Object.hasOwn(AX.views.titles, page) ? page : "dashboard", arg };
  }

  function announce(message) {
    announcement.textContent = message;
  }

  async function copyBriefing(button) {
    const briefing = AX.buildBriefing(state.report);
    const status = document.getElementById("briefing-status");
    const fallback = document.getElementById("briefing-fallback");
    button.disabled = true;
    status.textContent = "";
    try {
      await navigator.clipboard.writeText(briefing);
      status.textContent = "전체 긴급 상품 브리핑을 복사했습니다.";
      fallback.hidden = true;
    } catch {
      status.textContent = "클립보드에 복사하지 못했습니다. 아래 내용을 직접 복사하세요.";
      const text = fallback.querySelector("textarea");
      text.value = briefing;
      fallback.hidden = false;
      if (button.isConnected) {
        text.focus();
        text.select();
      }
    } finally {
      button.disabled = false;
      if (button.isConnected && fallback.hidden && document.activeElement === document.body) button.focus();
    }
  }

  function render() {
    state.route = parseRoute();
    const page = state.route.page;
    if (page === "analysis" && state.report.items.some(item => item.product.sku === state.route.arg)) {
      state.selectedSku = state.route.arg;
    }
    const title = AX.views.titles[page];
    dateInput.closest(".date-control").hidden = page === "profitability";
    locationLabel.textContent = title;
    document.title = title + " | " + appTitle;
    document.querySelectorAll("[data-route]").forEach(link => {
      if (link.dataset.route === page) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    const view = AX.views[page](state);
    main.innerHTML = view.html;
    chartObserver?.disconnect();
    const canvas = main.querySelector("canvas");
    if (canvas && view.chart) {
      const draw = () => AX.drawChart(canvas, view.chart.rows, view.chart.field);
      draw();
      if ("ResizeObserver" in window) {
        chartObserver = new ResizeObserver(draw);
        chartObserver.observe(canvas);
      }
    }
  }

  function loadSample(reset) {
    const check = AX.validateFiles(AX.sampleFiles);
    if (check.errors.length) throw new Error("샘플 CSV 검증 실패: " + check.errors[0].message);
    state.files = { ...AX.sampleFiles };
    state.tables = check.tables;
    state.sources = Object.fromEntries(AX.fileTypes.map(type => [type, "기본 샘플"]));
    state.date = sampleDate;
    dateInput.value = sampleDate;
    clearPending();
    if (reset) {
      state.brand = "";
      state.channel = "";
      state.selectedSku = null;
      state.chartField = "revenue";
      state.openFiles = new Set(["sales"]);
    }
    recalculate();
  }

  function clearPending() {
    fileReads.clear();
    state.pending = {};
    state.proposed = null;
    state.proposedReport = null;
  }

  // 업로드 후보 전체를 한 번에 검증한 뒤에만 현재 분석 데이터와 바꾼다.
  function previewUpload() {
    const candidates = Object.fromEntries(Object.entries(state.pending).map(([type, file]) => [type, file.text]));
    if (!Object.keys(candidates).length) {
      state.proposed = null;
      state.proposedReport = null;
      return;
    }
    const files = { ...state.files, ...candidates };
    const check = AX.validateFiles(files);
    for (const [type, file] of Object.entries(state.pending)) {
      if (file.error) check.errors.unshift({ type, line: null, message: file.error });
    }
    state.proposed = { ...check, files };
    state.proposedReport = check.errors.length ? null : AX.analyze(check.tables, state.date, state.settings);
  }

  async function stageFile(input) {
    const file = input.files[0];
    if (!file) return;
    const type = input.dataset.upload;
    const token = Symbol(type);
    fileReads.set(type, token);
    let upload;
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      upload = { text, name: file.name };
    } catch {
      upload = { text: "", name: file.name, error: "파일을 UTF-8 CSV로 읽을 수 없습니다." };
    }
    if (fileReads.get(type) !== token) return;
    fileReads.delete(type);
    state.pending[type] = upload;
    state.message = null;
    state.openFiles.add(type);
    previewUpload();
    if (parseRoute().page === "data") render();
    announce(file.name + " 검증 결과가 준비되었습니다.");
  }

  function applyUpload() {
    if (fileReads.size) {
      state.message = { text: "CSV를 읽는 중입니다. 검증이 끝나면 적용하세요." };
      return;
    }
    const check = state.proposed;
    if (!check || check.errors.length) return;
    const entries = Object.entries(state.pending);
    state.files = check.files;
    state.tables = check.tables;
    entries.forEach(([type, file]) => { state.sources[type] = file.name; });
    clearPending();
    recalculate();
    state.message = { text: entries.length + "개 CSV 적용 완료 · 대시보드와 분석 결과를 갱신했습니다." };
  }

  function download(type) {
    const url = URL.createObjectURL(new Blob(["\uFEFF", AX.sampleFiles[type]], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = type + ".csv";
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
  }

  function updateSetting(input) {
    if (!input.validity.valid || !Number.isFinite(input.valueAsNumber)) {
      input.setAttribute("aria-invalid", "true");
      document.getElementById("settings-result").textContent = "0 이상 1조 이하의 숫자를 입력하세요. 직전 유효 기준을 적용 중입니다.";
      return;
    }
    input.removeAttribute("aria-invalid");
    state.settings[input.dataset.setting] = input.valueAsNumber;
    recalculate();
    previewUpload();
    document.getElementById("settings-result").textContent = AX.views.settingsResult(state.report);
  }

  dateInput.addEventListener("change", () => {
    if (!AX.isDate(dateInput.value) || !dateInput.validity.valid) {
      dateInput.value = state.date;
      return;
    }
    state.date = dateInput.value;
    recalculate();
    previewUpload();
    render();
    announce("분석 기준일 " + state.date + " 적용 완료");
  });

  main.addEventListener("change", event => {
    const input = event.target;
    if (input.dataset.upload) { stageFile(input); return; }
    if (input.id === "profitability-product") {
      window.location.hash = "#profitability/" + encodeURIComponent(input.value);
      return;
    }
    if (input.id === "product-select") {
      window.location.hash = "#analysis/" + encodeURIComponent(input.value);
      return;
    }
    if (input.id === "brand-filter") state.brand = input.value;
    else if (input.id === "channel-filter") state.channel = input.value;
    else return;
    render();
    document.getElementById(input.id).focus();
  });

  main.addEventListener("input", event => {
    if (event.target.dataset.setting) updateSetting(event.target);
  });
  main.addEventListener("submit", event => event.preventDefault());
  main.addEventListener("toggle", event => {
    const type = event.target.dataset.fileCard;
    if (!type || !event.target.isConnected) return;
    if (event.target.open) state.openFiles.add(type);
    else state.openFiles.delete(type);
  }, true);

  main.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    const { chart, download: sample, action, remove } = button.dataset;
    if (action === "show-guide") { document.getElementById("usage-guide").showModal(); return; }
    if (action === "copy-briefing") { copyBriefing(button); return; }
    if (sample) { download(sample); return; }
    if (chart) {
      state.chartField = chart;
      render();
      main.querySelector('[data-chart="' + chart + '"]').focus();
      return;
    }
    if (remove) {
      delete state.pending[remove];
      fileReads.delete(remove);
      previewUpload();
    } else if (action === "load-samples" || action === "reset-samples") {
      loadSample(action === "reset-samples");
      state.message = { text: action === "reset-samples" ? "가상 샘플, 기준일 및 데이터 필터를 초기화했습니다." : "기본 샘플 CSV 5개를 불러왔습니다." };
    } else if (action === "apply-upload") applyUpload();
    else if (action === "clear-upload") clearPending();
    else if (action === "reset-settings") {
      state.settings = { ...AX.defaults };
      recalculate();
      previewUpload();
      announce("기본 분석 설정을 복원했습니다.");
    } else return;
    render();
    const nextFocus = action === "apply-upload" ? main.querySelector('[role="status"]') : action ? main.querySelector('[data-action="' + action + '"]') : null;
    if (nextFocus) {
      if (action === "apply-upload") nextFocus.tabIndex = -1;
      nextFocus.focus({ preventScroll: true });
    }
  });

  document.querySelector(".skip-link").addEventListener("click", event => {
    event.preventDefault();
    main.focus();
  });
  window.addEventListener("hashchange", () => {
    render();
    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  });

  loadSample(true);
  render();
})(globalThis.JAYU);
