#!/usr/bin/env node
/* eslint-disable no-console */
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const axios = require("axios");

const ROOT_DIR = path.resolve(__dirname, "..");
const GITMODULES_PATH = path.join(ROOT_DIR, ".gitmodules");
const OUTPUT_PATH = path.join(ROOT_DIR, "public", "stations.dat");
const LEGACY_JSON_PATH = path.join(ROOT_DIR, "public", "stations.json");

const AUDIO_EXTENSIONS = new Set([
  ".mp3",
  ".wav",
  ".flac",
  ".ogg",
  ".aac",
  ".m4a",
  ".opus",
]);
const VALID_BG_NAMES = ["bg.gif", "bg.png", "bg.jpeg", "bg.jpg", "bg.webm"];

function parseGitmodules(content) {
  const stations = [];
  const blocks = content.split(/\[submodule\s+"[^"]+"\]/).slice(1);
  for (const block of blocks) {
    const pathMatch = block.match(/^\s*path\s*=\s*(.+)$/m);
    const urlMatch = block.match(/^\s*url\s*=\s*(.+)$/m);
    if (!pathMatch || !urlMatch) continue;

    const subPath = pathMatch[1].trim();
    const repoUrl = urlMatch[1].trim();
    if (!subPath.startsWith("stations/")) continue;

    const name = subPath.slice("stations/".length);
    const ghMatch = repoUrl.match(/github\.com[:/]([^/]+)\/([^/.]+)(?:\.git)?$/i);
    if (!ghMatch) continue;

    stations.push({
      name,
      subPath,
      owner: ghMatch[1],
      repo: ghMatch[2],
    });
  }
  return stations;
}

function isValidAudio(filename) {
  const ext = path.extname(filename).toLowerCase();
  return AUDIO_EXTENSIONS.has(ext);
}

function encodeGitHubPath(relPath) {
  return relPath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

function readStationFromDisk(station) {
  const stationDir = path.join(ROOT_DIR, station.subPath);
  const musicsDir = path.join(stationDir, "files", "musics");
  if (!fs.existsSync(musicsDir)) {
    return null;
  }

  const rawBase = `https://raw.githubusercontent.com/${station.owner}/${station.repo}/HEAD`;
  const m = fs
    .readdirSync(musicsDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && isValidAudio(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));

  let bg = null;
  const bgDir = path.join(stationDir, "files", "bg");
  if (fs.existsSync(bgDir)) {
    const bgFiles = fs.readdirSync(bgDir);
    for (const fmt of VALID_BG_NAMES) {
      if (bgFiles.includes(fmt)) {
        bg = `${rawBase}/files/bg/${encodeGitHubPath(fmt)}`;
        break;
      }
    }
  }

  return {
    n: station.name,
    b: `${rawBase}/files/musics/`,
    bg,
    m,
  };
}

async function fetchStationFromGitHub(station, headers) {
  const baseApi = `https://api.github.com/repos/${station.owner}/${station.repo}/contents`;
  const musicRes = await axios.get(`${baseApi}/files/musics`, {
    headers,
    timeout: 15000,
  });

  const files = (Array.isArray(musicRes.data) ? musicRes.data : []).filter(
    (item) => item.type === "file" && item.download_url && isValidAudio(item.name)
  );

  // Derive the exact branch-qualified raw base URL from the first track if available
  let musicBase = `https://raw.githubusercontent.com/${station.owner}/${station.repo}/HEAD/files/musics/`;
  if (files.length > 0 && files[0].download_url) {
    const idx = files[0].download_url.lastIndexOf("/");
    if (idx !== -1) {
      musicBase = files[0].download_url.slice(0, idx + 1);
    }
  }

  const m = files.map((item) => item.name).sort((a, b) => a.localeCompare(b));

  let bg = null;
  try {
    const bgRes = await axios.get(`${baseApi}/files/bg`, {
      headers,
      timeout: 15000,
    });
    const bgFiles = Array.isArray(bgRes.data) ? bgRes.data : [];
    for (const fmt of VALID_BG_NAMES) {
      const match = bgFiles.find((f) => f.name === fmt && f.download_url);
      if (match) {
        bg = match.download_url;
        break;
      }
    }
  } catch {
    // Optional background directory
  }

  return {
    n: station.name,
    b: musicBase,
    bg,
    m,
  };
}

async function main() {
  if (!fs.existsSync(GITMODULES_PATH)) {
    console.warn(".gitmodules not found, skipping stations.dat generation.");
    return;
  }

  let existingByName = new Map();
  if (fs.existsSync(OUTPUT_PATH)) {
    try {
      const compressed = fs.readFileSync(OUTPUT_PATH);
      const prev = JSON.parse(zlib.gunzipSync(compressed).toString("utf8"));
      if (Array.isArray(prev.s)) {
        for (const s of prev.s) {
          if (s && s.n) existingByName.set(s.n, s);
        }
      }
    } catch {
      // Ignore invalid previous file
    }
  }

  const gitmodulesContent = fs.readFileSync(GITMODULES_PATH, "utf8");
  const stationDefs = parseGitmodules(gitmodulesContent);

  const headers = {
    Accept: "application/vnd.github.v3+json",
    "User-Agent": "radio-stations-generator",
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  const results = [];
  for (const station of stationDefs) {
    const fromDisk = readStationFromDisk(station);
    if (fromDisk) {
      console.log(`[stations] ${station.name}: ${fromDisk.m.length} tracks (disk)`);
      results.push(fromDisk);
      continue;
    }

    try {
      const fromApi = await fetchStationFromGitHub(station, headers);
      console.log(`[stations] ${station.name}: ${fromApi.m.length} tracks (github-api)`);
      results.push(fromApi);
    } catch (err) {
      const fallback = existingByName.get(station.name);
      if (fallback) {
        console.warn(`[stations] ${station.name}: API failed (${err.message}), kept existing entry`);
        results.push(fallback);
      } else {
        console.warn(`[stations] ${station.name}: API failed (${err.message}), skipping`);
      }
    }
  }

  const payload = JSON.stringify({
    g: Math.floor(Date.now() / 1000),
    s: results,
  });
  const compressed = zlib.gzipSync(Buffer.from(payload, "utf8"), { level: 9 });

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, compressed);

  if (fs.existsSync(LEGACY_JSON_PATH)) {
    fs.unlinkSync(LEGACY_JSON_PATH);
  }

  const totalTracks = results.reduce((acc, s) => acc + (s.m ? s.m.length : 0), 0);
  console.log(
    `Generated ${OUTPUT_PATH} (${(compressed.length / 1024).toFixed(1)} KiB) with ${results.length} stations and ${totalTracks} tracks.`
  );
}

main().catch((err) => {
  console.error("Failed to generate stations.dat:", err);
  process.exit(1);
});
