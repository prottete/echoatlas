"use strict";
const byId = id => document.getElementById(id);
const element = (tag, text) => {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
};
const notify = text => byId("notice").textContent = text;
const demo = bank();
let rows = [...demo], signal, features, audio, player, seed = 250;
let revision = 0;

function draw() {
  const canvas = document.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const {frames, peak} = features;
  const image = ctx.createImageData(frames.length, BINS);
  const palette = [[14,10,24], [57,22,99], [161,73,241], [250,137,119], [255,238,188]];
  frames.forEach((frame, x) => {
    for (let y = 0; y < BINS; y++) {
      // Square vertical scale gives low frequencies more room.
      const bin = Math.round((BINS - 1) * (1 - y / (BINS - 1)) ** 2);
      const v = Math.min(3.999, Math.max(0, 4 + Math.log10(frame[bin] / peak + 1e-8)));
      const j = Math.floor(v);
      const at = (y * frames.length + x) * 4;
      for (let i = 0; i < 3; i++) {
        image.data[at + i] = palette[j][i] + (palette[j + 1][i] - palette[j][i]) * (v - j);
      }
      image.data[at + 3] = 255;
    }
  });
  const layer = document.createElement("canvas");
  layer.width = frames.length;
  layer.height = BINS;
  layer.getContext("2d").putImageData(image, 0, 0);
  ctx.fillStyle = "#100c1a";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(layer, 0, 0, canvas.width, 290);
  ctx.font = "21px monospace";
  for (const f of [6000, 2000, 500]) {
    const h = 290 * (1 - Math.sqrt(f / 8000));
    ctx.fillStyle = "#ffffff30";
    ctx.fillRect(0, h, canvas.width, 1);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(f + " Hz", 14, h - 6);
  }
  ctx.fillStyle = "#d6baff";
  for (let x = 0; x < canvas.width; x++) {
    const start = Math.floor(x * signal.length / canvas.width);
    const part = signal.subarray(start, Math.ceil((x + 1) * signal.length / canvas.width));
    const amp = Math.min(44, Math.max(...part, -Math.min(...part)) * 60);
    ctx.fillRect(x, 337 - amp, 1, 2 * amp + 1);
  }
}

function refresh() {
  const k = Number(byId("k").value);
  byId("count").value = k + " max";
  byId("size").textContent = rows.length + " examples";
  // Avoid voting on the open clip itself after adding it to the bank.
  const pool = rows.filter(row => !sameVector(row.vector));
  const votes = classify(pool, features.vector, k);
  byId("guess").textContent = votes[0]?.label ?? "Add examples";
  byId("votes").replaceChildren(...votes.map(({label, share}) => {
    const line = element("div", label + " · " + (100 * share).toFixed(1) + "%");
    const bar = document.createElement("progress");
    bar.value = share;
    bar.setAttribute("aria-label", label);
    line.append(bar);
    return line;
  }));
  const result = evaluate(rows, k);
  byId("matrix").replaceChildren();
  byId("score").textContent = result ? result.correct + " / " + result.total + " correct" : "Add at least two examples";
  if (!result) return;
  const table = document.createElement("table");
  const head = table.insertRow();
  for (const name of ["Real ↓", ...result.labels]) head.append(element("th", name));
  result.matrix.forEach((cells, i) => {
    const row = table.insertRow();
    row.append(element("th", result.labels[i]));
    cells.forEach((n, j) => {
      const cell = row.insertCell();
      cell.textContent = n;
      if (n) cell.className = i === j ? "hit" : "miss";
    });
  });
  byId("matrix").append(table);
}
function sameVector(v) {
  return v.every((x, i) => x === features.vector[i]);
}

function stop() {
  if (player) player.stop();
  player = null;
  byId("play").textContent = "▶ Play clip";
  byId("head").hidden = true;
}

byId("play").onclick = async () => {
  if (player) return stop();
  try {
    audio ??= new AudioContext();
    await audio.resume();
    const source = audio.createBufferSource();
    source.buffer = audio.createBuffer(1, signal.length, RATE);
    source.buffer.copyToChannel(signal, 0);
    const gain = audio.createGain();
    gain.gain.value = 0.45;
    source.connect(gain).connect(audio.destination);
    source.onended = () => { if (source === player) stop(); };
    const start = audio.currentTime;
    player = source;
    source.start();
    byId("play").textContent = "■ Stop";
    byId("head").hidden = false;
    function tick() {
      if (player !== source) return;
      byId("head").style.left = 100 * (audio.currentTime - start) / source.buffer.duration + "%";
      requestAnimationFrame(tick);
    }
    tick();
  } catch { notify("Playback unavailable in this browser."); }
};

function show(samples, name, label = "") {
  const next = analyze(samples);
  stop();
  features = next;
  signal = samples;
  byId("label").value = label;
  byId("source").textContent = name;
  byId("length").textContent = (signal.length / RATE).toFixed(2) + " s";
  for (const key of ["center", "slope"]) byId(key).textContent = Math.round(next[key]) + " Hz";
  document.querySelectorAll("#samples button").forEach(btn =>
    btn.setAttribute("aria-pressed", String(btn.textContent === label)));
  notify("");
  draw();
  refresh();
}

for (const button of document.querySelectorAll("#samples button")) {
  button.onclick = () => {
    revision++;
    const name = button.textContent;
    show(synth(name, ++seed), "Synthetic / " + name + " · " + seed, name);
  };
}
function picker(button, target, limit, read) {
  const input = byId(target);
  byId(button).onclick = () => input.click();
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    input.value = "";
    try {
      if (file.size > limit) throw Error("File exceeds the size limit.");
      await read(file);
    } catch (e) { notify(e.message || "Unable to read the file."); }
  };
}
picker("open", "clip", 6 * 1024 ** 2, async file => {
  const id = ++revision;
  const ctx = new OfflineAudioContext(1, 2 * RATE, RATE);
  const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
  if (id === revision) show(buffer.getChannelData(0).slice(0, 2 * RATE), file.name);
});
function replaceBank(data) {
  const next = validateBank(data);
  if (new Set(next.map(r => JSON.stringify(r.vector))).size !== next.length)
    throw Error("This bank contains duplicate feature vectors.");
  rows = next;
  refresh();
  notify("Bank updated. Identical features are excluded from the live vote.");
}
byId("k").oninput = refresh;
document.querySelector("form").onsubmit = event => {
  event.preventDefault();
  const label = byId("label").value.trim();
  try { replaceBank([...rows, {label, vector: features.vector}]); }
  catch (e) { notify(e.message); }
};
byId("clear").onclick = () => replaceBank([]);
byId("reset").onclick = () => replaceBank(demo);
picker("load", "json", 256 * 1024, async file => replaceBank(JSON.parse(await file.text())));
byId("save").onclick = () => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify(rows)], {type: "application/json"}));
  link.download = "echoatlas-bank.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};
show(synth("Rise", seed), "Synthetic / Rise · 250", "Rise");
