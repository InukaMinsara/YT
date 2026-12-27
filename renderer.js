const $ = (id) => document.getElementById(id);
const items = [];
let running = false;
let completed = 0;
let active = 0;
const toast = (message) => { $("toast").textContent = message; $("toast").classList.add("show"); setTimeout(() => $("toast").classList.remove("show"), 2600); };
function parseUrls() {
  const raw = $("urls").value.split(/[\\s,]+/).map(x => x.trim()).filter(Boolean);
  return [...new Set(raw)];
}
function updateCounts() {
  $("linkCount").textContent = parseUrls().length + " unique links detected";
  $("queueCount").textContent = items.length;
  $("doneCount").textContent = completed;
  $("activeCount").textContent = active;
  $("summary").textContent = items.length ? `${completed} completed • ${items.filter(x=>x.status==="queued").length} waiting` : "Waiting for links";
}
function render() {
  const root = $("queue");
  if (!items.length) { root.className = "queue-empty"; root.innerHTML = '<div class="empty-icon">⇩</div><b>Your queue is empty</b><span>Add direct MP4, WebM, MP3 or other media-file URLs above.</span>'; updateCounts(); return; }
  root.className = "";
  root.innerHTML = items.map(item => `<div class="queue-row">
    <div><div class="file-name">${escapeHtml(item.name)}</div><div class="file-url">${escapeHtml(item.url)}</div></div>
    <div class="state ${item.status==="error"?"error":""}">${item.status.toUpperCase()}</div>
    <div><div class="progress"><i style="width:${item.percent||0}%"></i></div><div class="file-url">${item.percent==null?"—":item.percent.toFixed(1)+"%"} ${item.detail||""}</div></div>
    <div class="row-actions"><button class="btn mini" data-action="pause" data-id="${item.id}">${item.status==="downloading"?"Pause":"Resume"}</button><button class="btn mini" data-action="cancel" data-id="${item.id}">×</button></div>
  </div>`).join("");
  updateCounts();
}
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
$("urls").addEventListener("input", updateCounts);
$("addBtn").onclick = () => {
  const urls = parseUrls();
  if (!urls.length) return toast("Paste at least one direct media URL.");
  let added = 0;
  for (const url of urls) {
    if (items.some(x => x.url === url)) continue;
    let parsed; try { parsed = new URL(url); } catch { continue; }
    if (!["http:","https:"].includes(parsed.protocol)) continue;
    if (/^(.*\\.)?(youtube\\.com|youtu\\.be|youtube-nocookie\\.com)$/i.test(parsed.hostname)) { toast("YouTube page URLs are not direct downloadable files."); continue; }
    items.push({ id: crypto.randomUUID(), url, name: parsed.pathname.split("/").pop() || "Media download", status:"queued", percent:0 });
    added++;
  }
  $("urls").value = ""; render(); toast(added ? `${added} link(s) added to queue.` : "No new valid links found.");
};
$("clearBtn").onclick = () => { $("urls").value = ""; updateCounts(); };
$("folderBtn").onclick = async () => { const dir = await window.downloader.chooseFolder(); $("folderText").textContent = "Save location: " + dir; };
$("openBtn").onclick = () => window.downloader.openFolder();
$("startBtn").onclick = async () => {
  if (running) return;
  running = true;
  for (const item of items) {
    if (item.status !== "queued" && item.status !== "paused") continue;
    item.status = "downloading"; active++; render();
    try { await window.downloader.start({ id:item.id, url:item.url }); }
    catch (e) { item.status="error"; item.detail=e.message; active--; render(); }
    await new Promise(resolve => {
      const done = (event) => { if (event.id === item.id) { window.removeEventListener("yt-job-done", done); resolve(); } };
      window.addEventListener("yt-job-done", done);
    });
    active--; render();
  }
  running = false; toast("Queue processing finished.");
};
$("queue").addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]"); if (!button) return;
  const item = items.find(x=>x.id===button.dataset.id); if (!item) return;
  if (button.dataset.action==="pause" && item.status==="downloading") { await window.downloader.pause(item.id); item.status="paused"; render(); }
  else if (button.dataset.action==="pause" && item.status==="paused") { item.status="queued"; render(); }
  else if (button.dataset.action==="cancel") { await window.downloader.cancel(item.id); item.status="cancelled"; render(); }
});
function signal(id) { window.dispatchEvent(new CustomEvent("yt-job-done",{detail:{id}})); const e=new Event("yt-job-done"); e.id=id; window.dispatchEvent(e); }
window.downloader.onProgress(data => { const item=items.find(x=>x.id===data.id); if (!item) return; item.percent=data.percent; item.detail=data.total?Math.round(data.received/1048576)+" / "+Math.round(data.total/1048576)+" MB":Math.round(data.received/1048576)+" MB"; render(); });
window.downloader.onComplete(data => { const item=items.find(x=>x.id===data.id); if(item){item.status="completed";item.name=data.name;item.percent=100;completed++;} render(); signal(data.id); });
window.downloader.onPaused(data => { const item=items.find(x=>x.id===data.id); if(item)item.status="paused"; render(); signal(data.id); });
window.downloader.onCancelled(data => { const item=items.find(x=>x.id===data.id); if(item)item.status="cancelled"; render(); signal(data.id); });
window.downloader.onError(data => { const item=items.find(x=>x.id===data.id); if(item){item.status="error";item.detail=data.message;} render(); signal(data.id); });
window.downloader.getFolder().then(dir => $("folderText").textContent = "Save location: " + dir);
render();