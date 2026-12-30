/* A single-core, integer-time CPU simulator. No DOM or clock dependencies. */
(function (root) {
  "use strict";

  const policies = {
    FCFS: { name: "先来先服务", hint: "按到达顺序执行，每次运行至完成。" },
    SJF: { name: "短作业优先", hint: "CPU 空闲时选择运行时间最短的就绪进程。" },
    SRTF: { name: "最短剩余时间优先", hint: "新进程剩余时间更短时，抢占当前进程。" },
    RR: { name: "时间片轮转", hint: "按就绪队列轮流执行，时间片用完后回到队尾。" },
  };

  function checkTime(value, min, label) {
    if (!Number.isInteger(value) || value < min || value > 99) {
      throw new RangeError(label + "须为 " + min + " 至 99 的整数");
    }
  }

  function simulate(processes, policy, quantum = 2) {
    if (!Object.hasOwn(policies, policy)) throw new RangeError("未知调度算法");
    if (!Array.isArray(processes) || !processes.length || processes.length > 8) {
      throw new RangeError("请提供 1 至 8 个进程");
    }
    checkTime(quantum, 1, "时间片");
    const seen = new Set();
    const jobs = processes.map(({ id, arrival, burst }, order) => {
      if (typeof id !== "string" || !id.trim() || seen.has(id)) {
        throw new TypeError("每个进程须有唯一的非空名称");
      }
      seen.add(id);
      checkTime(arrival, 0, "到达时间");
      checkTime(burst, 1, "运行时间");
      return { id, arrival, burst, order, left: burst };
    });

    const byArrival = (a, b) => a.arrival - b.arrival || a.order - b.order;
    const pending = [...jobs].sort(byArrival);
    const ready = [];
    const slices = [];
    let time = 0;
    function enqueue() {
      while (pending.length && pending[0].arrival <= time) ready.push(pending.shift());
    }

    while (pending.length || ready.length) {
      if (!ready.length && time < pending[0].arrival) {
        slices.push({ id: null, start: time, end: pending[0].arrival });
        time = pending[0].arrival;
      }
      enqueue();
      if (policy === "SJF" || policy === "SRTF") {
        ready.sort((a, b) => a.left - b.left || byArrival(a, b));
      }
      const job = ready.shift();
      const start = time;
      job.first ??= start;
      let duration = job.left;
      if (policy === "RR") duration = Math.min(duration, quantum);
      if (policy === "SRTF" && pending.length) {
        duration = Math.min(duration, pending[0].arrival - time);
      }
      time += duration;
      job.left -= duration;
      const previous = slices.at(-1);
      // Reconsidering a running job on arrival does not necessarily preempt it.
      if (policy === "SRTF" && previous?.id === job.id) previous.end = time;
      else slices.push({ id: job.id, start, end: time });

      enqueue(); // An arrival exactly at a slice boundary precedes requeueing.
      if (job.left) ready.push(job);
      else job.finish = time;
    }

    const rows = jobs.map(({ id, arrival, burst, first, finish }) => ({
      id, arrival, burst, first, finish,
      turnaround: finish - arrival,
      waiting: finish - arrival - burst,
      response: first - arrival,
    }));
    const mean = (key) => rows.reduce((sum, row) => sum + row[key], 0) / rows.length;
    return {
      policy, quantum, slices, rows, duration: time,
      utilization: rows.reduce((sum, row) => sum + row.burst, 0) / time,
      waiting: mean("waiting"), response: mean("response"), turnaround: mean("turnaround"),
    };
  }

  // At t, arrivals and completions have already been applied. Slices are [start, end).
  function inspect(result, time) {
    if (!Number.isInteger(time) || time < 0 || time > result.duration) {
      throw new RangeError("时间超出模拟范围");
    }
    const slice = result.slices.find(s => s.start <= time && time < s.end);
    const running = slice?.id ?? null;
    const ready = result.rows.filter(p => p.arrival <= time && p.finish > time && p.id !== running);
    const done = result.rows.filter(p => p.finish <= time).length;
    return { running, ready: ready.map(p => p.id), done };
  }

  const api = { policies, simulate, inspect };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.QueueScope = api;
})(globalThis);
