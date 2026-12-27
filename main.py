import os, re, threading, queue, time
from pathlib import Path
from urllib.parse import urlparse, unquote
import tkinter as tk
from tkinter import ttk, filedialog, messagebox
import requests

APP_NAME = "EXTREME DOWNLOADER"
CHUNK = 1024 * 512
TIMEOUT = (12, 30)

class DownloaderApp:
    def __init__(self, root):
        self.root = root
        self.root.title(APP_NAME)
        self.root.geometry("940x700")
        self.root.minsize(780, 600)
        self.root.configure(bg="#0b1020")
        self.events = queue.Queue()
        self.cancelled = set()
        self.paused = threading.Event()
        self.jobs = {}
        self.lock = threading.Lock()
        self.save_dir = str(Path.home() / "Downloads")
        self._style()
        self._ui()
        self.root.after(120, self._poll)

    def _style(self):
        s = ttk.Style()
        s.theme_use("clam")
        s.configure("TFrame", background="#0b1020")
        s.configure("TLabel", background="#0b1020", foreground="#e5e7eb", font=("Segoe UI", 10))
        s.configure("Title.TLabel", font=("Segoe UI", 22, "bold"), foreground="#f8fafc")
        s.configure("Sub.TLabel", foreground="#94a3b8")
        s.configure("TButton", font=("Segoe UI", 10, "bold"), padding=9)
        s.configure("Go.TButton", background="#2563eb", foreground="white")
        s.map("Go.TButton", background=[("active", "#1d4ed8")])
        s.configure("Horizontal.TProgressbar", troughcolor="#1e293b", background="#38bdf8", thickness=9)
        s.configure("Treeview", background="#111827", fieldbackground="#111827", foreground="#e5e7eb", rowheight=30, borderwidth=0)
        s.configure("Treeview.Heading", background="#1e293b", foreground="#cbd5e1", font=("Segoe UI", 9, "bold"))

    def _ui(self):
        outer = ttk.Frame(self.root, padding=22)
        outer.pack(fill="both", expand=True)
        ttk.Label(outer, text="⚡ EXTREME DOWNLOADER", style="Title.TLabel").pack(anchor="w")
        ttk.Label(outer, text="Fast batch downloads for direct video file links (MP4 and other direct media URLs).", style="Sub.TLabel").pack(anchor="w", pady=(3,18))

        ttk.Label(outer, text="VIDEO URLS  •  Paste one direct video URL per line").pack(anchor="w")
        self.urls = tk.Text(outer, height=7, bg="#111827", fg="#e5e7eb", insertbackground="white",
                            relief="flat", font=("Consolas", 10), padx=12, pady=10, wrap="none")
        self.urls.pack(fill="x", pady=(7,12))
        self.urls.insert("1.0", "https://example.com/video.mp4")

        row = ttk.Frame(outer)
        row.pack(fill="x", pady=(0,12))
        ttk.Label(row, text="Save folder:").pack(side="left")
        self.folder_var = tk.StringVar(value=self.save_dir)
        ttk.Entry(row, textvariable=self.folder_var).pack(side="left", fill="x", expand=True, padx=9)
        ttk.Button(row, text="Browse", command=self._browse).pack(side="left")
        ttk.Label(row, text="Parallel files:").pack(side="left", padx=(16,6))
        self.parallel = tk.IntVar(value=4)
        ttk.Spinbox(row, from_=1, to=12, width=4, textvariable=self.parallel).pack(side="left")

        controls = ttk.Frame(outer)
        controls.pack(fill="x", pady=(0,16))
        ttk.Button(controls, text="START ALL DOWNLOADS", style="Go.TButton", command=self.start).pack(side="left")
        ttk.Button(controls, text="PAUSE", command=self.pause).pack(side="left", padx=8)
        ttk.Button(controls, text="RESUME", command=self.resume).pack(side="left")
        ttk.Button(controls, text="CANCEL ALL", command=self.cancel_all).pack(side="left", padx=8)
        ttk.Button(controls, text="OPEN FOLDER", command=self.open_folder).pack(side="right")

        ttk.Label(outer, text="DOWNLOAD QUEUE").pack(anchor="w", pady=(0,7))
        cols = ("file", "status", "progress", "size", "speed")
        self.table = ttk.Treeview(outer, columns=cols, show="headings", height=11)
        for col, title, width in [
            ("file","FILE",330),("status","STATUS",120),("progress","PROGRESS",110),
            ("size","DOWNLOADED",120),("speed","SPEED",100)]:
            self.table.heading(col, text=title)
            self.table.column(col, width=width, anchor="w" if col in ("file","status") else "center")
        self.table.pack(fill="both", expand=True)
        self.status = tk.StringVar(value="Ready • Paste direct video URLs to begin.")
        ttk.Label(outer, textvariable=self.status, style="Sub.TLabel").pack(anchor="w", pady=(12,0))
        ttk.Label(outer, text="Note: This app downloads direct file URLs only. It does not extract or bypass streaming-site restrictions.",
                  style="Sub.TLabel").pack(anchor="w", pady=(5,0))

    def _browse(self):
        p = filedialog.askdirectory(initialdir=self.folder_var.get())
        if p: self.folder_var.set(p)

    def open_folder(self):
        p = self.folder_var.get()
        os.makedirs(p, exist_ok=True)
        os.startfile(p)

    def _safe_name(self, url, index):
        name = unquote(Path(urlparse(url).path).name) or f"video_{index}.mp4"
        name = re.sub(r'[<>:"/\\|?*]', "_", name).strip(" .")
        if not Path(name).suffix: name += ".mp4"
        return name[:180]

    def start(self):
        urls = [x.strip() for x in self.urls.get("1.0","end").splitlines() if x.strip() and not x.strip().startswith("#")]
        urls = list(dict.fromkeys(urls))
        if not urls:
            messagebox.showinfo(APP_NAME, "Paste at least one direct video URL.")
            return
        folder = self.folder_var.get().strip()
        if not folder:
            messagebox.showerror(APP_NAME, "Choose a save folder.")
            return
        os.makedirs(folder, exist_ok=True)
        self.cancelled.clear()
        self.paused.clear()
        for item in self.table.get_children(): self.table.delete(item)
        self.jobs.clear()
        for i, url in enumerate(urls, 1):
            if urlparse(url).scheme not in ("http","https"):
                continue
            name = self._safe_name(url, i)
            iid = self.table.insert("", "end", values=(name, "Queued", "0%", "0 B", "—"))
            self.jobs[iid] = {"url":url, "name":name, "path":os.path.join(folder,name)}
        if not self.jobs:
            messagebox.showerror(APP_NAME, "No valid HTTP/HTTPS links found.")
            return
        self.status.set(f"Queued {len(self.jobs)} file(s)…")
        threading.Thread(target=self._run_queue, daemon=True).start()

    def _run_queue(self):
        from concurrent.futures import ThreadPoolExecutor, as_completed
        workers = max(1, min(12, int(self.parallel.get())))
        with ThreadPoolExecutor(max_workers=workers) as pool:
            futures = {pool.submit(self._download, iid, data): iid for iid,data in self.jobs.items()}
            for f in as_completed(futures):
                try: f.result()
                except Exception as e: self.events.put(("status", f"Download error: {e}"))
        self.events.put(("status", "Queue finished."))

    def _download(self, iid, data):
        url, path = data["url"], data["path"]
        part = path + ".part"
        self.events.put(("row", iid, "Connecting", "0%", "0 B", "—"))
        try:
            offset = os.path.getsize(part) if os.path.exists(part) else 0
            headers = {"User-Agent":"ExtremeDownloader/1.0"}
            if offset: headers["Range"] = f"bytes={offset}-"
            with requests.get(url, stream=True, headers=headers, timeout=TIMEOUT, allow_redirects=True) as r:
                r.raise_for_status()
                ctype = r.headers.get("Content-Type","").lower()
                if "text/html" in ctype:
                    raise ValueError("URL returned a webpage, not a direct video file.")
                total_header = r.headers.get("Content-Length")
                total = (offset + int(total_header)) if total_header and r.status_code == 206 else (int(total_header) if total_header else 0)
                mode = "ab" if offset and r.status_code == 206 else "wb"
                downloaded = offset if mode == "ab" else 0
                started = time.time()
                last = started
                with open(part, mode) as f:
                    for chunk in r.iter_content(chunk_size=CHUNK):
                        if iid in self.cancelled: raise InterruptedError("Cancelled")
                        while self.paused.is_set():
                            if iid in self.cancelled: raise InterruptedError("Cancelled")
                            time.sleep(.2)
                        if not chunk: continue
                        f.write(chunk); downloaded += len(chunk)
                        now = time.time()
                        if now-last >= .35:
                            speed = (downloaded-offset)/max(now-started,.001)
                            pct = f"{min(100,downloaded*100/total):.1f}%" if total else "—"
                            self.events.put(("row", iid, "Downloading", pct, self._fmt(downloaded), self._fmt(speed)+"/s"))
                            last = now
                if total and downloaded < total:
                    raise IOError("Connection ended before the full file arrived.")
            os.replace(part, path)
            self.events.put(("row", iid, "Completed", "100%", self._fmt(os.path.getsize(path)), "Done"))
        except InterruptedError:
            self.events.put(("row", iid, "Cancelled", "—", "Partial kept", "—"))
        except Exception as e:
            self.events.put(("row", iid, "Failed", "—", str(e)[:80], "—"))

    def _fmt(self, n):
        n=float(n)
        for unit in ("B","KB","MB","GB"):
            if n < 1024: return f"{n:.1f} {unit}"
            n /= 1024
        return f"{n:.1f} TB"

    def pause(self):
        self.paused.set()
        self.status.set("Paused • Active downloads will pause after the current network chunk.")

    def resume(self):
        self.paused.clear()
        self.status.set("Resumed.")

    def cancel_all(self):
        self.cancelled.update(self.jobs.keys())
        self.paused.clear()
        self.status.set("Cancelling active downloads… Partial .part files are kept for resume.")

    def _poll(self):
        try:
            while True:
                e = self.events.get_nowait()
                if e[0] == "row":
                    _, iid, *values = e
                    if self.table.exists(iid): self.table.item(iid, values=values)
                elif e[0] == "status":
                    self.status.set(e[1])
        except queue.Empty:
            pass
        self.root.after(120, self._poll)

if __name__ == "__main__":
    root = tk.Tk()
    app = DownloaderApp(root)
    root.mainloop()
