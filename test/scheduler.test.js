"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { inspect, simulate } = require("../scheduler.js");

const jobs = (...pairs) => pairs.map(([arrival, burst], i) => ({ id: "P" + (i + 1), arrival, burst }));
const trace = result => result.slices.map(s => [s.id, s.start, s.end]);

test("FCFS orders by arrival then input order and records both idle gaps", () => {
  const result = simulate(jobs([3, 3], [1, 1], [3, 2]), "FCFS");
  assert.deepEqual(trace(result), [
    [null, 0, 1], ["P2", 1, 2], [null, 2, 3], ["P1", 3, 6], ["P3", 6, 8],
  ]);
  assert.equal(result.utilization, 6 / 8);
});

test("SJF ignores jobs that have not arrived and does not preempt", () => {
  const result = simulate(jobs([0, 6], [1, 4], [3, 1], [4, 1]), "SJF");
  assert.deepEqual(trace(result), [
    ["P1", 0, 6], ["P3", 6, 7], ["P4", 7, 8], ["P2", 8, 12],
  ]);
});

test("SRTF resumes a preempted process when its remaining time ties a new arrival", () => {
  const result = simulate(jobs([0, 7], [2, 3], [3, 1], [4, 2]), "SRTF");
  assert.deepEqual(trace(result), [
    ["P1", 0, 2], ["P2", 2, 3], ["P3", 3, 4], ["P2", 4, 6], ["P4", 6, 8], ["P1", 8, 13],
  ]);
  assert.deepEqual(result.rows[0], {
    id: "P1", arrival: 0, burst: 7, first: 0, finish: 13, turnaround: 13, waiting: 6, response: 0,
  });
  assert.deepEqual(inspect(result, 3), { running: "P3", ready: ["P1", "P2"], done: 0 });
  assert.deepEqual(inspect(result, 4), { running: "P2", ready: ["P1", "P4"], done: 1 });
});

test("SRTF preserves contiguous slices across non-preempting arrivals", () => {
  const result = simulate(jobs([0, 4], [1, 3], [2, 9]), "SRTF");
  assert.deepEqual(trace(result), [["P1", 0, 4], ["P2", 4, 7], ["P3", 7, 16]]);
});

test("RR queues arrivals at a quantum boundary before requeueing the running job", () => {
  const result = simulate(jobs([0, 5], [1, 2], [2, 1], [4, 1]), "RR", 2);
  assert.deepEqual(trace(result), [
    ["P1", 0, 2], ["P2", 2, 4], ["P3", 4, 5], ["P1", 5, 7], ["P4", 7, 8], ["P1", 8, 9],
  ]);
});

test("RR keeps distinct quanta even if the same process runs again", () => {
  assert.deepEqual(trace(simulate(jobs([0, 5]), "RR", 2)), [
    ["P1", 0, 2], ["P1", 2, 4], ["P1", 4, 5],
  ]);
});

test("metrics use arrival-relative times and count initial idle time", () => {
  const result = simulate(jobs([1, 4], [2, 2], [3, 1]), "FCFS");
  assert.equal(result.duration, 8);
  assert.equal(result.utilization, 7 / 8);
  assert.equal(result.waiting, 7 / 3);
  assert.equal(result.response, 7 / 3);
  assert.equal(result.turnaround, 14 / 3);
  assert.deepEqual(inspect(result, 0), { running: null, ready: [], done: 0 });
  assert.deepEqual(inspect(result, 8), { running: null, ready: [], done: 3 });
  for (const t of [-1, 0.1, 9]) assert.throws(() => inspect(result, t), RangeError);
});

test("simulations are independent and leave their input untouched", () => {
  const input = Object.freeze(jobs([0, 4], [1, 1]).map(p => Object.freeze(p)));
  const before = simulate(input, "SRTF");
  simulate(input, "RR", 1);
  assert.deepEqual(simulate(input, "SRTF"), before);
});

test("rejects malformed workloads, duplicate IDs, and invalid parameters", () => {
  const one = jobs([1, 2]);
  assert.throws(() => simulate([one[0], one[0]], "FCFS"), TypeError);
  assert.throws(() => simulate(one, "unknown"), RangeError);
  assert.throws(() => simulate(one, "RR", 0), RangeError);
  for (const input of [[], Array(9).fill(one[0]), jobs([-1, 1]), jobs([0, 0]), jobs([0, 1.5]),
    jobs([1, 100]), jobs([NaN, 2]), jobs([Infinity, 8])]) {
    assert.throws(() => simulate(input, "FCFS"), RangeError);
  }
});
