const { app, BrowserWindow, ipcMain, dialog, shell } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const fsp = require("node:fs/promises");

let win;
const jobs = new Map();
let outputDir = path.join("D:\\", "YouTube Videos");

function createWindow() {
  win = new BrowserWindow({
    width: 1240, height: 820, minWidth: 900, minHeight: 640,
    backgroundColor: "#080b12",
    title: "YT Extreme Downloader",
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false }
  });
  win.loadFile("index.html");
}
app.whenReady().then(createWindow);
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });

function send(channel, payload) { if (win && !win.isDestroyed()) win.webContents.send(channel, payload); }
function safeName(name) {
  return (name || "download").replace(/[<>:"/\\|?*\x00-\x1F]/g, "_").replace(/[. ]+$/g, "").slice(0, 160) || "download";
}
function filenameFromResponse(response, url) {
  const cd = response.headers.get("content-disposition") || "";
  const match = cd.match(/filename\*=UTF-8''([^;]+)|filename="?([^";]+)"?/i);
  let name = match ? decodeURIComponent(match[1] || match[2]) : "";
  if (!name) name = path.basename(new URL(url).pathname) || "media-file";
  return safeName(name);
}
function isYouTube(host) {
  return /(^|\\.)youtube\\.com$/i.test(host) || /(^|\\.)youtu\\.be$/i.test(host) || /(^|\\.)youtube-nocookie\\.com$/i.test(host);
}

ipcMain.handle("choose-folder", async () => {
  const result = await dialog.showOpenDialog(win, { properties: ["openDirectory", "createDirectory"], defaultPath: outputDir });
  if (!result.canceled && result.filePaths[0]) outputDir = result.filePaths[0];
  return outputDir;
});
ipcMain.handle("get-folder", () => outputDir);
ipcMain.handle("open-folder", async () => { await fs.promises.mkdir(outputDir, { recursive: true }); return shell.openPath(outputDir); });

ipcMain.handle("start-download", async (_event, { id, url }) => {
  if (typeof url !== "string") throw new Error("Invalid URL");
  let parsed;
  try { parsed = new URL(url.trim()); } catch { throw new Error("Invalid URL format"); }
  if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("Only HTTP and HTTPS direct media links are supported.");
  if (isYouTube(parsed.hostname)) throw new Error("YouTube page links are not direct media files. Use the platform's official offline feature or an authorized direct file URL.");
  const existing = jobs.get(id);
  if (existing && existing.state === "downloading") throw new Error("This item is already downloading.");

  await fsp.mkdir(outputDir, { recursive: true });
  const controller = new AbortController();
  const partialPath = path.join(outputDir, safeName(id) + ".part");
  const stat = await fsp.stat(partialPath).catch(() => null);
  const offset = stat?.size || 0;
  const job = { controller, state: "downloading", partialPath };
  jobs.set(id, job);

  (async () => {
    try {
      const headers = offset ? { Range: `bytes=${offset}-` } : {};
      let response = await fetch(url, { headers, signal: controller.signal, redirect: "follow" });
      if (!response.ok) throw new Error(`Server returned HTTP ${response.status}`);
      const type = (response.headers.get("content-type") || "").toLowerCase();
      const ext = path.extname(new URL(response.url || url).pathname).toLowerCase();
      const allowedType = type.startsWith("video/") || type.startsWith("audio/") || type.includes("application/octet-stream");
      const allowedExt = [".mp4", ".m4v", ".mov", ".webm", ".mkv", ".mp3", ".m4a", ".aac", ".wav", ".flac", ".ogg"].includes(ext);
      if (!allowedType && !allowedExt) throw new Error("This URL does not appear to be a direct audio/video file.");
      let append = offset > 0 && response.status === 206;
      if (offset > 0 && response.status !== 206) {
        response = await fetch(url, { signal: controller.signal, redirect: "follow" });
        if (!response.ok) throw new Error(`Server returned HTTP ${response.status}`);
      }
      const name = filenameFromResponse(response, response.url || url);
      const finalPath = path.join(outputDir, name);
      const totalHeader = response.headers.get("content-length");
      const total = totalHeader ? Number(totalHeader) + (append ? offset : 0) : 0;
      const file = fs.createWriteStream(partialPath, { flags: append ? "a" : "w" });
      let received = append ? offset : 0;
      for await (const chunk of response.body) {
        if (controller.signal.aborted) throw new Error("Paused or cancelled");
        if (!file.write(Buffer.from(chunk))) await new Promise(resolve => file.once("drain", resolve));
        received += chunk.length;
        send("download-progress", { id, received, total, percent: total ? Math.min(100, received / total * 100) : null });
      }
      await new Promise((resolve, reject) => file.end(err => err ? reject(err) : resolve()));
      await fsp.rename(partialPath, finalPath);
      job.state = "completed";
      send("download-complete", { id, name, path: finalPath });
    } catch (error) {
      if (job.state === "cancelled") {
        await fsp.rm(partialPath, { force: true }).catch(() => {});
        send("download-cancelled", { id });
      } else if (controller.signal.aborted || job.state === "paused") {
        job.state = "paused";
        send("download-paused", { id });
      } else {
        job.state = "error";
        send("download-error", { id, message: error.message || "Download failed" });
      }
    }
  })();
  return { accepted: true };
});

ipcMain.handle("pause-download", (_event, id) => {
  const job = jobs.get(id);
  if (job && job.state === "downloading") { job.state = "paused"; job.controller.abort(); }
  return true;
});
ipcMain.handle("cancel-download", async (_event, id) => {
  const job = jobs.get(id);
  if (job) { job.state = "cancelled"; job.controller.abort(); await fsp.rm(job.partialPath, { force: true }).catch(() => {}); }
  return true;
});