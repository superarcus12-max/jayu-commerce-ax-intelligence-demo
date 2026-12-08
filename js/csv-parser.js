(function (AX) {
  "use strict";

  // Excel에서 저장한 UTF-8 BOM, 셀 안의 쉼표·줄바꿈, 이스케이프 큰따옴표를 처리한다.
  function parseCsv(text) {
    const input = text.replace(/^\uFEFF/, "");
    const rows = [];
    let cells = [];
    let value = "";
    let line = 1;
    let rowLine = 1;
    let state = "start";

    function finishCell() {
      cells.push(value);
      value = "";
      state = "start";
    }

    function finishRow() {
      finishCell();
      if (cells.length > 1 || cells[0].trim()) rows.push({ line: rowLine, cells });
      cells = [];
    }

    for (let index = 0; index < input.length; index++) {
      const char = input[index];
      if (state === "quoted") {
        if (char === '"' && input[index + 1] === '"') {
          value += '"';
          index++;
        } else if (char === '"') {
          state = "closed";
        } else {
          value += char;
          if (char === "\n" || (char === "\r" && input[index + 1] !== "\n")) line++;
        }
      } else if (char === ",") {
        finishCell();
      } else if (char === "\r" || char === "\n") {
        finishRow();
        if (char === "\r" && input[index + 1] === "\n") index++;
        rowLine = ++line;
      } else if (state === "closed" || (char === '"' && state !== "start")) {
        throw new Error(line + "행에 잘못된 큰따옴표가 있습니다.");
      } else if (char === '"') {
        state = "quoted";
      } else {
        value += char;
        state = "plain";
      }
    }
    if (state === "quoted") throw new Error(rowLine + "행에서 큰따옴표가 닫히지 않았습니다.");
    if (state !== "start" || cells.length) finishRow();
    return rows;
  }

  AX.parseCsv = parseCsv;
})(globalThis.JAYU = globalThis.JAYU || {});
