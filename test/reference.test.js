'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { simulate } = require('../scheduler.js');

// A deliberately small tick-by-tick reference. Jobs enter the queue before
// an expired RR job is requeued, including when both events share a tick.
function reference(input, policy, quantum) {
  const jobs = input.map((p, index) => ({ ...p, index, left: p.burst }));
  const ready = [];
  const timeline = [];
  let cpu = null;
  let used = 0;
  while (jobs.some(p => p.left > 0)) {
    const t = timeline.length;
    ready.push(...jobs.filter(p => p.arrival === t));
    if (cpu && (policy === 'SRTF' || (policy === 'RR' && used === quantum))) {
      ready.push(cpu);
      cpu = null;
    }
    if (!cpu && ready.length) {
      if (policy === 'SJF' || policy === 'SRTF') {
        ready.sort((a, b) => a.left - b.left || a.arrival - b.arrival || a.index - b.index);
      }
      cpu = ready.shift();
      used = 0;
    }
    timeline.push(cpu?.id ?? null);
    if (cpu) {
      used++;
      if (--cpu.left === 0) cpu = null;
    }
  }
  return timeline;
}

const variants = [
  ['FCFS'], ['SJF'], ['SRTF'], ['RR', 1], ['RR', 2],
];

for (const [policy, quantum] of variants) {
  test([policy, quantum].filter(Boolean).join(' ') + ' 与逐时刻模拟在 1,728 组输入上一致', () => {
    // Three jobs. For each, arrival is 0..3 and burst is 1..3.
    for (let code = 0; code < 12 ** 3; code++) {
      const jobs = ['A', 'B', 'C'].map((id, i) => {
        const digit = Math.floor(code / 12 ** i) % 12;
        return { id, arrival: Math.floor(digit / 3), burst: digit % 3 + 1 };
      });
      const expected = reference(jobs, policy, quantum);
      const result = simulate(jobs, policy, quantum);
      const context = JSON.stringify(jobs);
      const ticks = [];
      for (const slice of result.slices) {
        assert.equal(slice.start, ticks.length, context);
        assert.ok(slice.end > slice.start, context);
        while (ticks.length < slice.end) ticks.push(slice.id);
      }
      assert.deepEqual(ticks, expected, context);
      for (const [i, job] of jobs.entries()) {
        const row = result.rows[i];
        const turnaround = expected.lastIndexOf(job.id) + 1 - job.arrival;
        assert.equal(row.turnaround, turnaround, context);
        assert.equal(row.waiting, turnaround - job.burst, context);
        assert.equal(row.response, expected.indexOf(job.id) - job.arrival, context);
      }
    }
  });
}
