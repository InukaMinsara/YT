# YT Extreme Downloader

A Windows desktop batch downloader for **directly downloadable media files** that you own or are authorized to download.

## Features
- Batch URL input with duplicate removal
- MP4, WebM, MP3, M4A and other direct audio/video file support
- Queue, progress display, pause, resume (when the host supports HTTP Range), and cancel
- Choose a destination folder; default is `D:\\YouTube Videos`
- No browser automation, DRM circumvention, playlist extraction, or YouTube stream extraction

## Requirements
- Windows 10/11
- Node.js 20 or newer

## Run
```cmd
git clone https://github.com/InukaMinsara/YT.git
cd YT
npm install
npm start
```

Paste one direct media-file URL per line. A normal YouTube watch/short link is a webpage, not a direct media-file URL, and is intentionally rejected. Use the platform's official offline feature for YouTube content. Only download media when you have the rights or permission to do so.

## Notes
Some servers block cross-origin or automated requests, require authentication, or do not support resume. Those files may fail or restart from the beginning. The app does not bypass access controls.