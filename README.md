# YT Extreme Downloader

A Windows desktop batch downloader for **direct media-file URLs** that you own or are authorized to download.

## Features
- Electron desktop app with a dark dashboard
- Batch URL queue with duplicate detection
- Configurable parallel downloads (2–8 files)
- Live progress and transfer-speed display
- Pause, resume and cancel controls
- Resume partial downloads when the server supports HTTP Range
- Collision-safe filenames
- Default output folder: `D:\\YouTube Videos`

## Run on Windows
Install Node.js 20 or newer, then open CMD:

```cmd
git clone https://github.com/InukaMinsara/YT.git
cd YT
npm install
npm start
```

Paste one direct media-file URL per line. Supported media types include MP4, M4V, MOV, WebM, MKV, MP3, M4A, AAC, WAV, FLAC and OGG.

**Important:** A YouTube watch/short link is a webpage, not a direct media-file URL, and is intentionally rejected. Use YouTube's official offline feature or a creator-provided direct download link. The app does not extract streams, bypass DRM, or evade access controls.

Download speed depends on your internet connection and the file host's limits. More parallel downloads do not always mean faster downloads.
