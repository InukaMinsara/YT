const $ = id => document.getElementById(id);
const items = [];
const waiters = new Map();
let running = false;
let completed = 0;
let active = 0;

const toast = message => {
  $("toast").textContent = message;
  $("toast").classList.add("show");
  setTimeout(() => $("toast").classList.remove("show"), 2600);
};
function parseUrls() {
  return [...new Set($("urls").value.split(/\r?\n/).map(x => x.trim()).filter(Boolean))];
}
function updateCounts() {
  $("linkCount").textContent = parseUrls().length + " unique links detected";
  $("queueCount").textContent = items.length;
  $("doneCount").textContent = completed;
  $("activeCount").textContent = active;
  $("summary").textContent = items.length
    ? completed + " completed • " + items.filter(x => x.status === "queued" || x.status === "paused").length + " waiting"
    : "Waiting for links";
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function render() {
  const root = $("queue");
  if (!items.length) {
    root.className = "queue-empty";
    root.innerHTML = '<div class="empty-icon">⇩</div><b>Your queue is empty</b><span>Add direct MP4, WebM, MP3 or other media-file URLs above.</span>';
    updateCounts();
    return;
  }
  root.className = "";
  root.innerHTML = items.map(item => {
    let actions = "";
    if (item.status === "downloading") actions += '<button class="btn mini" data-action="pause" data-id="' + item.id + '">Pause</button>';
    if (item.status === "paused" || item.status === "queued") actions += '<button class="btn mini" data-action="resume" data-id="' + item.id + '">Resume</button>';
    if (!["completed","cancelled","error"].includes(item.status)) actions += '<button class="btn mini" data-action="cancel" data-id="' + item.id + '">×</button>';
    const percent = item.percent == null ? "—" : item.percent.toFixed(1) + "%";
    return '<div class="queue-row"><div><div class="file-name">' + escapeHtml(item.name) + '</div><div class="file-url">' + escapeHtml(item.url) + '</div></div>' +
      '<div class="state ' + (item.status === "error" ? "error" : "") + '">' + item.status.toUpperCase() + '</div>' +
      '<div><div class="progress"><i style="width:' + (item.percent || 0) + '%"></i></div><div class="file-url">' + percent + ' ' + escapeHtml(item.detail || "") + '</div></div>' +
      '<div class="row-actions">' + actions + '</div></div>';
  }).join("");
  updateCounts();
}
function finishJob(id) {
  const resolve = waiters.get(id);
  if (resolve) { waiters.delete(id); resolve(); }
}
function waitForJob(item) {
  return new Promise(async resolve => {
    waiters.set(item.id, resolve);
    try {
      await window.downloader.start({ id: item.id, url: item.url });
    } catch (error) {
      item.status = "error";
      item.detail = error.message;
      render();
      finishJob(item.id);
    }
  });
}
async function runWorker() {
  while (true) {
    const item = items.find(x => x.status === "queued" || x.status === "paused");
    if (!item) break;
    item.status = "downloading";
    item.detail = "Connecting…";
    active++;
    render();
    await waitForJob(item);
    active = Math.max(0, active - 1);
    render();
  }
}
async function startQueue() {
  if (running) return;
  if (!items.some(x => x.status === "queued" || x.status === "paused")) return toast("There are no pending downloads.");
  running = true;
  const workers = Math.max(1, Math.min(8, Number($("parallel").value) || 3));
  await Promise.all(Array.from({length: workers}, () => runWorker()));
  running = false;
  render();
  toast("Queue processing finished.");
}

$("urls").addEventListener("input", updateCounts);
$("addBtn").onclick = () => {
  const urls = parseUrls();
  if (!urls.length) return toast("Paste at least one direct media URL, one per line.");
  let added = 0;
  for (const url of urls) {
    if (items.some(x => x.url === url)) continue;
    let parsed;
    try { parsed = new URL(url); } catch { continue; }
    if (!["http:","https:"].includes(parsed.protocol)) continue;
    if (/(^|\.)((youtube\.com)|(youtu\.be)|(youtube-nocookie\.com))$/i.test(parsed.hostname)) {
      toast("YouTube page links are not direct media-file URLs.");
      continue;
    }
    let filename = parsed.pathname.split("/").pop() || "Media download";
    try { filename = decodeURIComponent(filename); } catch {}
    items.push({ id: crypto.randomUUID(), url, name: filename, status: "queued", percent: 0, detail: "" });
    added++;
  }
  $("urls").value = "";
  render();
  toast(added ? added + " link(s) added to queue." : "No new valid links found.");
};
$("clearBtn").onclick = () => { $("urls").value = ""; updateCounts(); };
$("folderBtn").onclick = async () => {
  const dir = await window.downloader.chooseFolder();
  $("folderText").textContent = "Save location: " + dir;
};
$("openBtn").onclick = () => window.downloader.openFolder();
$("startBtn").onclick = startQueue;

$("queue").addEventListener("click", async event => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const item = items.find(x => x.id === button.dataset.id);
  if (!item) return;
  if (button.dataset.action === "pause" && item.status === "downloading") {
    await window.downloader.pause(item.id);
    item.status = "paused";
    render();
  } else if (button.dataset.action === "resume" && !running) {
    item.status = "queued";
    render();
    startQueue();
  } else if (button.dataset.action === "cancel") {
    await window.downloader.cancel(item.id);
    item.status = "cancelled";
    render();
  }
});

window.downloader.onProgress(data => {
  const item = items.find(x => x.id === data.id);
  if (!item) return;
  const now = performance.now();
  const previous = item.lastSample || { bytes: data.received, time: now };
  const seconds = Math.max((now - previous.time) / 1000, 0.01);
  const speed = Math.max(0, data.received - previous.bytes) / seconds;
  item.lastSample = { bytes: data.received, time: now };
  item.percent = data.total ? Math.min(100, data.received / data.total * 100) : null;
  item.detail = (data.received / 1048576).toFixed(1) + " MB • " + (speed / 1048576).toFixed(2) + " MB/s";
  render();
});
window.downloader.onComplete(data => {
  const item = items.find(x => x.id === data.id);
  if (item) { item.status = "completed"; item.name = data.name; item.percent = 100; item.detail = "Saved"; completed++; }
  render(); finishJob(data.id);
});
window.downloader.onPaused(data => {
  const item = items.find(x => x.id === data.id);
  if (item) item.status = "paused";
  render(); finishJob(data.id);
});
window.downloader.onCancelled(data => {
  const item = items.find(x => x.id === data.id);
  if (item) item.status = "cancelled";
  render(); finishJob(data.id);
});
window.downloader.onError(data => {
  const item = items.find(x => x.id === data.id);
  if (item) { item.status = "error"; item.detail = data.message; }
  render(); finishJob(data.id);
});
window.downloader.getFolder().then(dir => $("folderText").textContent = "Save location: " + dir);
render();
