const test = require("node:test");
const assert = require("node:assert/strict");
const {analyze, spectrum, synth, bank, evaluate, classify, validateBank} = require("./model");
const rows = bank();

test("FFT resolves a 1 kHz tone at bin 32", () => {
  const tone = Float32Array.from({length: 16000}, (_, i) => Math.sin(Math.PI * i / 8));
  const bins = spectrum(tone);
  assert.equal(bins.indexOf(Math.max(...bins)), 32);
  assert.ok(Math.abs(analyze(tone).center - 1000) < 1);
});
test("sweep direction survives a change of gain", () => {
  const up = synth("Rise", 251);
  assert.ok(analyze(up.map(x => 0.3 * x)).slope > 0);
  assert.ok(analyze(synth("Fall", 251)).slope < 0);
});
test("reject silence and truncated signals", () => {
  assert.throws(() => analyze(new Float32Array(5000)));
  assert.throws(() => analyze(new Float32Array(500).fill(1)));
});
test("bank validates features and strips unknown fields", () => {
  assert.deepEqual(validateBank([{...rows[0], source:"private"}]), [rows[0]]);
  for (const row of [{label:"<img>"}, {vector:[0]}, {vector:Array(17).fill(Infinity)}])
    assert.throws(() => validateBank([{...rows[0], ...row}]));
  assert.throws(() => validateBank(Array(121).fill(rows[0])));
});
test("weighted votes sum to one, even with k larger than the pool", () => {
  assert.deepEqual(classify([], rows[0].vector, 3), []);
  const votes = classify(rows, analyze(synth("Rise", 250)).vector, 50);
  assert.ok(Math.abs(1 - votes.reduce((s, v) => s + v.share, 0)) < 1e-10);
  assert.equal(votes[0].label, "Rise");
});
test("leave-one-out has no self vote", () => {
  assert.equal(evaluate([rows[0], rows[6]], 1).correct, 0);
  assert.equal(evaluate([rows[0]], 1), null);
});
test("deterministic demo confusion matrix", () => {
  assert.deepEqual(evaluate(rows, 3).matrix, [[6,0,0,0],[0,5,1,0],[0,0,6,0],[0,0,0,6]]);
  assert.equal(evaluate(rows, 1).correct, 24);
});
