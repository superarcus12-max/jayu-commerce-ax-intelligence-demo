(function (AX) {
  "use strict";

  function axisLabel(value, field) {
    if (field === "units" || value === 0) return AX.number(value);
    if (value >= 100000000 && value % 100000000 === 0) return AX.number(value / 100000000) + "억";
    if (value >= 10000) return AX.number(value / 10000) + "만";
    return AX.number(value);
  }

  function draw(canvas, rows, field) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const dpi = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpi);
    canvas.height = Math.round(height * dpi);
    ctx.scale(dpi, dpi);
    ctx.font = "12px system-ui, sans-serif";
    const max = Math.max(1, ...rows.map(row => row[field] ?? 0));
    const power = 10 ** Math.floor(Math.log10(max / 4));
    const step = Math.ceil(max / 4 / power) * power;
    const ceiling = step * 4;
    const visibleCeiling = field === "units" && ceiling < 4 ? 4 : ceiling;
    const left = Math.max(37, ctx.measureText(axisLabel(visibleCeiling, field)).width + 12);
    const right = width - 19;
    const top = 14;
    const bottom = height - 30;
    const getX = index => left + (right - left) * index / (rows.length - 1);
    const getY = value => bottom - (bottom - top) * value / visibleCeiling;

    ctx.lineWidth = 1;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (let tick = 0; tick <= 4; tick++) {
      const value = visibleCeiling * tick / 4;
      const y = getY(value);
      ctx.fillStyle = "#64748b";
      ctx.fillText(axisLabel(value, field), left - 9, y);
      ctx.strokeStyle = "#e5ebf3";
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
      ctx.stroke();
    }
    ctx.textBaseline = "top";
    ctx.textAlign = "center";
    ctx.fillStyle = "#64748b";
    const ticks = width < 410 ? [0, 10, 20, 29] : [0, 5, 10, 15, 20, 25, 29];
    ticks.forEach(index => ctx.fillText(rows[index].date.slice(5).replace("-", "."), getX(index), bottom + 9));

    // 누락일은 선을 이어 붙이지 않는다. 확인된 부분 합계는 빈 점으로 표시한다.
    const segments = [];
    let segment = [];
    rows.forEach((row, index) => {
      if (row[field] !== null && !row.missing) segment.push([getX(index), getY(row[field])]);
      else if (segment.length) { segments.push(segment); segment = []; }
    });
    if (segment.length) segments.push(segment);
    const gradient = ctx.createLinearGradient(0, top, 0, bottom);
    gradient.addColorStop(0, "#d9e8ff");
    gradient.addColorStop(1, "#f7faff");
    for (const points of segments) {
      ctx.beginPath();
      ctx.moveTo(...points[0]);
      points.slice(1).forEach(point => ctx.lineTo(...point));
      ctx.lineTo(points.at(-1)[0], bottom);
      ctx.lineTo(points[0][0], bottom);
      ctx.closePath();
      ctx.fillStyle = gradient;
      ctx.fill();
      ctx.strokeStyle = "#2864d6";
      ctx.lineWidth = 2.5;
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(...points[0]);
      points.slice(1).forEach(point => ctx.lineTo(...point));
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(...points.at(-1), 3.5, 0, Math.PI * 2);
      ctx.fillStyle = "#2864d6";
      ctx.fill();
    }
    ctx.strokeStyle = "#2864d6";
    rows.forEach((row, index) => {
      if (!row.missing || row[field] === null) return;
      ctx.beginPath();
      ctx.arc(getX(index), getY(row[field]), 3.5, 0, Math.PI * 2);
      ctx.fillStyle = "#fff";
      ctx.fill();
      ctx.stroke();
    });
  }

  AX.drawChart = draw;
})(globalThis.JAYU = globalThis.JAYU || {});
