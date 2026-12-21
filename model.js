"use strict";

// A two-second clip is represented at a fixed rate so the bins are comparable.
const RATE = 16000;
const BINS = 256;
const SIZE = BINS * 2;
const TAU = 2 * Math.PI;
const mean = arr => arr.reduce((a, b) => a + b, 0) / arr.length;
const windowFn = Float64Array.from({length: SIZE}, (_, i) =>
  0.5 - 0.5 * Math.cos(TAU * i / (SIZE - 1)));

// Radix-2 FFT. Windowing reduces leakage across the frequency bins.
function spectrum(signal, offset = 0) {
  const re = new Float64Array(SIZE), im = new Float64Array(SIZE);
  for (let i = 0, j = 0; i < SIZE; i++) {
    re[j] = windowFn[i] * (signal[i + offset] ?? 0);
    let bit = SIZE >> 1;
    while (j & bit) { j ^= bit; bit >>= 1; }
    j ^= bit;
  }
  for (let span = 2; span <= SIZE; span *= 2) {
    for (let k = 0; k < span / 2; k++) {
      const cosine = Math.cos(TAU * k / span), sine = -Math.sin(TAU * k / span);
      for (let i = k; i < SIZE; i += span) {
        const j = i + span / 2;
        const a = re[j] * cosine - im[j] * sine;
        const b = re[j] * sine + im[j] * cosine;
        re[j] = re[i] - a;
        im[j] = im[i] - b;
        re[i] += a;
        im[i] += b;
      }
    }
  }
  return Float64Array.from({length: BINS}, (_, i) => Math.hypot(re[i], im[i]));
}

function analyze(signal) {
  const frames = [], bands = Array(12).fill(0), centers = [], levels = [];
  let mass = 0, crossings = 0;
  for (let i = 1; i < signal.length; i++) {
    if ((signal[i] >= 0) !== (signal[i - 1] >= 0)) crossings++;
  }
  for (let start = 0; start + SIZE <= signal.length; start += 128) {
    const bins = spectrum(signal, start);
    frames.push(bins);
    let sum = 0, weighted = 0;
    for (let k = 1; k < BINS; k++) {
      const energy = bins[k] ** 2;
      sum += energy;
      weighted += energy * k;
      bands[Math.min(11, Math.floor(Math.log2(k) * 1.5))] += energy;
    }
    levels.push(Math.sqrt(sum));
    centers.push(sum > 1e-6 ? weighted / sum * RATE / SIZE : 0);
    mass += sum;
  }
  if (!Number.isFinite(mass) || mass < 1e-5 || frames.length < 4) {
    throw Error("Use a clip with audible sound and at least 60 ms of audio.");
  }
  const peak = Math.max(...levels);
  const active = centers.filter((_, i) => levels[i] > peak * 0.08);
  const center = mean(active);
  const spread = Math.sqrt(mean(active.map(f => (f - center) ** 2)));
  const split = Math.max(1, Math.floor(active.length / 2));
  const slope = mean(active.slice(-split)) - mean(active.slice(0, split));
  const vector = [...bands.map(e => Math.sqrt(e / mass)), crossings / signal.length,
    center / 8000, spread / 8000, slope / 8000, mean(levels) / peak];
  return { frames, vector, center, slope, peak };
}

function synth(label, seed) {
  let state = (seed + 113) >>> 0;
  const random = () => ((state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 2 ** 32);
  const a = 240 + random() * 360, b = 1200 + random() * 1600;
  const base = 260 + random() * 400;
  const phase = random() * TAU;
  return Float32Array.from({length: RATE * 2}, (_, i) => {
    const t = i / RATE, x = t % 0.5;
    const envelope = Math.min(1, x * 40, (0.5 - x) * 18);
    const noise = 2 * random() - 1;
    if (label === "Static") return 0.38 * noise * Math.exp(-x * 7) * envelope;
    const start = label === "Fall" ? b : a;
    const slope = label === "Fall" ? a - b : b - a;
    const angle = label === "Bell" ? TAU * base * x : TAU * (start * t + slope * t * t / 4);
    const decay = label === "Bell" ? Math.exp(-6 * x) : 1;
    return envelope * (0.48 * decay * (Math.sin(angle + phase) +
      0.28 * Math.sin(2.02 * angle) + 0.13 * Math.sin(3 * angle)) + noise * 0.003);
  });
}

function bank() {
  return ["Rise", "Fall", "Bell", "Static"].flatMap((label, group) =>
    Array.from({length: 6}, (_, i) => ({
      label, vector: analyze(synth(label, 5903 * (i + 1) + 217 * group)).vector
    })));
}

function validateBank(data) {
  if (!Array.isArray(data) || data.length > 120 || !data.every(row =>
    row && typeof row.label === "string" && /^[\w -]{1,22}$/.test(row.label) &&
    row.label.trim() && Array.isArray(row.vector) && row.vector.length === 17 &&
    row.vector.every(x => Number.isFinite(x) && Math.abs(x) <= 2))) {
    throw Error("Expected up to 120 labeled vectors exported by EchoAtlas.");
  }
  return data.map(({label, vector}) => ({label, vector}));
}

// Fit the scale using training rows only, with a floor for nearly constant bands.
function classify(rows, vector, k) {
  if (!rows.length) return [];
  const scale = vector.map((_, j) => {
    const col = rows.map(r => r.vector[j]);
    const center = mean(col);
    return Math.max(0.045, Math.sqrt(mean(col.map(x => (x - center) ** 2))));
  });
  const neighbors = rows.map(r => ({
    label: r.label,
    d: Math.hypot(...vector.map((x, j) => (x - r.vector[j]) / scale[j]))
  })).sort((a, b) => a.d - b.d).slice(0, k);
  const votes = new Map(rows.map(r => [r.label, 0]));
  for (const {label, d} of neighbors) votes.set(label, votes.get(label) + 1 / (0.05 + d));
  const total = [...votes.values()].reduce((a, b) => a + b, 0);
  return [...votes].map(([label, amount]) => ({label, share: amount / total}))
    .sort((a, b) => b.share - a.share || a.label.localeCompare(b.label));
}

function evaluate(rows, k) {
  if (rows.length < 2) return null;
  const labels = [...new Set(rows.map(row => row.label))].sort();
  const matrix = labels.map(() => labels.map(() => 0));
  let correct = 0;
  rows.forEach((row, i) => {
    const train = rows.filter((_, j) => i !== j);
    const result = classify(train, row.vector, k)[0].label;
    matrix[labels.indexOf(row.label)][labels.indexOf(result)]++;
    if (result === row.label) correct++;
  });
  return {labels, matrix, correct, total: rows.length};
}

if (typeof module !== "undefined") {
  module.exports = { spectrum, analyze, synth, bank, classify, evaluate, validateBank };
}
