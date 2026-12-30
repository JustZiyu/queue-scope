"use strict";

const { simulate, inspect, policies } = window.QueueScope;
const $ = id => document.getElementById(id);
const algorithms = Object.keys(policies);
const colors = ["#ffc64f", "#82baff", "#ff7864", "#c5dcff", "#ff9752", "#f1a8bc", "#6790f7", "#d5d4ce"];
const examples = [
  { title: "短作业抢占", jobs: [[0, 9], [2, 5], [3, 2], [6, 4], [12, 3], [15, 2]], algorithm: "SRTF", quantum: 2 },
  { title: "长作业阻塞", jobs: [[0, 15], [1, 3], [1, 2], [2, 1], [3, 3]], algorithm: "FCFS", quantum: 3 },
  { title: "同时到达", jobs: [[0, 6], [0, 2], [0, 4], [0, 8]], algorithm: "SJF", quantum: 2 },
  { title: "交替轮转", jobs: [[0, 6], [1, 5], [2, 4], [3, 3], [4, 5]], algorithm: "RR", quantum: 2 },
  { title: "间歇到达与空闲", jobs: [[2, 3], [3, 2], [10, 4], [16, 3], [17, 1]], algorithm: "SRTF", quantum: 2 },
];

let exampleIndex = 0;
let algorithm;
let results;
let time = 0;
let timer;

const color = id => colors[Number(id.slice(1)) - 1];
const nameTag = id => `<span class="name" style="--marker:${color(id)}">${id}</span>`;
const average = n => n.toFixed(2);
const active = () => results[algorithm];

function appendProcess(id, arrival, burst) {
  $("processes").insertAdjacentHTML("beforeend", `
    <div class="fields" data-id="${id}">
      ${nameTag(id)}
      <input type="number" inputmode="numeric" min="0" max="99" value="${arrival}" required aria-label="${id} 到达时间">
      <input type="number" inputmode="numeric" min="1" max="99" value="${burst}" required aria-label="${id} 运行时间">
      <button class="remove icon" aria-label="删除 ${id}"><svg><use href="#close"/></svg></button>
    </div>`);
}

function loadExample(index) {
  exampleIndex = index;
  const { jobs, algorithm: preset, quantum } = examples[index];
  algorithm = preset;
  $("scenario").value = index;
  $("processes").replaceChildren();
  jobs.forEach(([arrival, burst], i) => appendProcess("P" + (i + 1), arrival, burst));
  $("quantum").value = quantum;
  recalculate();
}

function recalculate() {
  stop();
  const fields = [...$("processes").children];
  const quantum = $("quantum").valueAsNumber;
  const invalid = document.querySelector(".config input:invalid");
  const full = fields.length === colors.length;
  $("add").disabled = !!invalid || full;
  $("add").querySelector("span").textContent = full ? "已达到 8 个进程" : "添加进程";
  $("export").disabled = !!invalid;
  $("increase").disabled = quantum >= 99;
  $("decrease").disabled = quantum <= 1;
  fields.forEach(row => row.querySelector("button").disabled = fields.length === 1);
  $("error").hidden = !invalid;
  if (invalid) {
    const label = invalid.getAttribute("aria-label") || "时间片";
    $("error").textContent = `${label}须为 ${invalid.min} 至 99 的整数。图表保留上一次有效结果。`;
    return;
  }
  const jobs = fields.map(row => {
    const [arrival, burst] = row.querySelectorAll("input");
    return { id: row.dataset.id, arrival: arrival.valueAsNumber, burst: burst.valueAsNumber };
  });
  results = Object.fromEntries(algorithms.map(key => [key, simulate(jobs, key, quantum)]));
  showAlgorithm(algorithm);
}

function custom() {
  $("scenario").value = "custom";
  recalculate();
}

function showAlgorithm(key) {
  stop();
  algorithm = key;
  time = 0;
  const result = active();
  const { name, hint } = policies[key];
  const quantum = key === "RR" ? `（时间片 ${result.quantum}）` : "";
  $("description").innerHTML = `<b>${name}${quantum}</b> · ${hint}`;
  $("current").textContent = key;
  for (const button of $("policy").children) {
    button.setAttribute("aria-pressed", button.dataset.key === key);
  }
  for (const metric of ["waiting", "turnaround", "response"]) {
    $(metric).textContent = average(result[metric]);
  }
  $("utilization").textContent = Number((result.utilization * 100).toFixed(1)) + "%";
  $("seek").max = result.duration;
  $("duration").textContent = result.duration;
  $("now").style.minWidth = String(result.duration).length + "ch";
  $("rows").innerHTML = result.rows.map(p => `
    <tr>
      <td>${nameTag(p.id)}</td><td>${p.arrival}</td><td>${p.burst}</td>
      <td>${p.first}</td><td>${p.finish}</td><td>${p.turnaround}</td>
      <td>${p.waiting}</td><td>${p.response}</td>
    </tr>`).join("");
  drawComparison();
  drawChart();
}

function drawComparison() {
  const selector = $("metric");
  const metric = selector.value;
  document.querySelectorAll(".metrics strong").forEach(node => {
    node.classList.toggle("selected", node.id === metric);
  });
  const values = algorithms.map(key => results[key][metric]);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const best = algorithms.filter(key => results[key][metric] === min);
  $("bars").innerHTML = algorithms.map((key, index) => {
    const width = max > 0 ? 100 * values[index] / max : 0;
    return `
      <button class="compare-row" data-key="${key}" aria-pressed="${algorithm === key}" title="切换到${policies[key].name}">
        ${key}<span><i style="width:${width}%"></i></span><b>${average(values[index])}</b>
      </button>`;
  }).join("");
  const label = selector.selectedOptions[0].textContent;
  $("conclusion").innerHTML = max === min
    ? `四种算法的${label}相同，均为 <strong>${average(min)}</strong>。`
    : `本组进程中，<strong>${best.join("、")}</strong> 的${label}最短，为 <strong>${average(min)}</strong>。`;
}

function drawChart() {
  const { duration, slices, rows } = active();
  $("labels").innerHTML = rows.map(row => nameTag(row.id)).join("");
  const chart = $("tracks");
  // Keep the smallest slice legible, allowing horizontal scrolling on long traces.
  const smallest = Math.min(...slices.map(s => s.end - s.start));
  chart.style.minWidth = Math.ceil(8 * duration / smallest) + "px";
  const scale = chart.clientWidth / duration;
  const interval = [1, 2, 5, 10, 20, 50, 100, 200, 500].find(step => step * scale >= 43) || duration;
  const ticks = [0];
  for (let t = interval; t < duration; t += interval) {
    if ((duration - t) * scale > 34) ticks.push(t);
  }
  ticks.push(duration);
  const grid = ticks.map(t =>
    `<div class="tick" style="left:${t * scale}px"><span>${t}</span></div>`
  ).join("");
  const lanes = new Map(rows.map(p => [p.id, []]));
  const idle = [];
  for (const { id, start, end } of slices) {
    const width = scale * (end - start);
    const title = `${id || "CPU 空闲"} · [${start}, ${end}) · 时长 ${end - start}`;
    if (id === null) {
      idle.push(`<div class="idle" title="${title}" style="left:${start * scale}px;width:${width}px"></div>`);
    } else {
      const text = width > 6 + String(end - start).length * 8 ? end - start : "";
      lanes.get(id).push(`<div class="block" title="${title}" aria-label="${title}" role="img"
        style="--marker:${color(id)};left:${start * scale + 1}px;width:${width - 2}px">${text}</div>`);
    }
  }
  chart.innerHTML = grid + idle.join("") + [...lanes.values()]
    .map(blocks => `<div class="lane">${blocks.join("")}</div>`).join("") + '<div id="cursor"></div>';
  showTime(time);
}

function showTime(value) {
  const result = active();
  time = Math.min(result.duration, Math.max(0, value));
  const { running, ready, done } = inspect(result, time);
  $("now").textContent = time;
  $("seek").value = time;
  $("seek").style.setProperty("--progress", 100 * time / result.duration + "%");
  $("running").textContent = running || (time === result.duration ? "结束" : "空闲");
  $("running").style.setProperty("--marker", running ? color(running) : "#ffffff");
  $("ready").textContent = ready.length;
  $("ready").title = ready.length ? "就绪进程 " + ready.join("、") : "没有就绪进程";
  $("done").textContent = done + "/" + result.rows.length;
  $("previous").disabled = !time;
  $("forward").disabled = time === result.duration;
  $("cursor").style.left = 100 * time / result.duration + "%";

  const view = $("viewport");
  const position = $("cursor").offsetLeft;
  if (position < view.scrollLeft || position > view.scrollLeft + view.clientWidth - 24) {
    view.scrollLeft = position - view.clientWidth / 3;
  }
  if (time === result.duration) stop();
}

function setPlayback(icon, label) {
  $("toggle").title = label;
  $("toggle").setAttribute("aria-label", label);
  $("toggle").querySelector("use").setAttribute("href", "#" + icon);
}

function stop() {
  clearInterval(timer);
  timer = null;
  setPlayback("play", "播放");
}

function seek(value) {
  stop();
  showTime(value);
}

function exportResults() {
  const lines = ["算法,时间片,进程,到达,运行,首次执行,完成,周转,等待,响应"];
  for (const result of Object.values(results)) {
    const q = result.policy === "RR" ? result.quantum : "";
    for (const row of result.rows) {
      lines.push([result.policy, q, row.id, row.arrival, row.burst, row.first, row.finish,
        row.turnaround, row.waiting, row.response].join(","));
    }
  }
  const csv = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(csv);
  link.download = "queuescope.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

$("scenario").innerHTML = examples.map((item, index) =>
  `<option value="${index}">${item.title}</option>`).join("") + '<option value="custom" disabled>自定义进程</option>';
$("scenario").onchange = e => loadExample(Number(e.target.value));
$("restore").onclick = () => loadExample(exampleIndex);
$("processes").oninput = custom;
$("processes").onclick = e => {
  const button = e.target.closest(".remove");
  if (button) {
    button.closest(".fields").remove();
    custom();
  }
};
$("add").onclick = () => {
  const ids = [...$("processes").children].map(row => row.dataset.id);
  let index = 1;
  while (ids.includes("P" + index)) index++;
  appendProcess("P" + index, 0, 3);
  custom();
  $("processes").lastElementChild.querySelector("input").select();
};
$("quantum").oninput = custom;
for (const [id, delta] of [["decrease", -1], ["increase", 1]]) {
  $(id).onclick = () => {
    const q = $("quantum").valueAsNumber;
    $("quantum").value = Math.max(1, Math.min(99, Number.isNaN(q) ? 1 : q + delta));
    custom();
  };
}

$("policy").innerHTML = algorithms.map(key =>
  `<button data-key="${key}" title="${policies[key].name}">${key}</button>`).join("");
for (const group of [$("policy"), $("bars")]) {
  group.onclick = e => {
    const button = e.target.closest("button");
    if (button) {
      showAlgorithm(button.dataset.key);
      if (group === $("bars")) group.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
    }
  };
}
$("metric").onchange = drawComparison;
$("toggle").onclick = () => {
  if (timer) return stop();
  if (time === active().duration) showTime(0);
  setPlayback("pause", "暂停");
  timer = setInterval(() => showTime(time + 1), 500);
};
$("previous").onclick = () => seek(time - 1);
$("forward").onclick = () => seek(time + 1);
$("seek").oninput = e => seek(e.target.valueAsNumber);
$("tracks").onclick = e => {
  const { left, width } = $("tracks").getBoundingClientRect();
  seek(Math.floor((e.clientX - left) * active().duration / width));
};
$("guide").onclick = () => { stop(); $("manual").showModal(); };
$("export").onclick = exportResults;

loadExample(0);
new ResizeObserver(drawChart).observe($("viewport"));
