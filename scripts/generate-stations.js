#!/usr/bin/env node
/* eslint-disable no-console */
const fs = require("fs");
const path = require("path");
const axios = require("axios");

const ROOT_DIR = path.resolve(__dirname, "..");
const GITMODULES_PATH = path.join(ROOT_DIR, ".gitmodules");
const OUTPUT_PATH = path.join(ROOT_DIR, "public", "stations.json");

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
  const musicFiles = fs
    .readdirSync(musicsDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && isValidAudio(entry.name))
    .sort((a, b) => a.name.localeCompare(b.name));

  const musics = musicFiles.map((entry) => {
    const fullPath = path.join(musicsDir, entry.name);
    const stat = fs.statSync(fullPath);
    return {
      name: entry.name,
      url: `${rawBase}/files/musics/${encodeGitHubPath(entry.name)}`,
      length: stat.size / Math.pow(2, 20),
    };
  });

  let bgUrl = null;
  const bgDir = path.join(stationDir, "files", "bg");
  if (fs.existsSync(bgDir)) {
    const bgFiles = fs.readdirSync(bgDir);
    for (const fmt of VALID_BG_NAMES) {
      if (bgFiles.includes(fmt)) {
        bgUrl = `${rawBase}/files/bg/${encodeGitHubPath(fmt)}`;
        break;
      }
    }
  }

  return {
    name: station.name,
    musics,
    bgUrl,
  };
}

async function fetchStationFromGitHub(station, headers) {
  const baseApi = `https://api.github.com/repos/${station.owner}/${station.repo}/contents`;
  const musicRes = await axios.get(`${baseApi}/files/musics`, {
    headers,
    timeout: 15000,
  });

  const musics = (Array.isArray(musicRes.data) ? musicRes.data : [])
    .filter((item) => item.type === "file" && item.download_url && isValidAudio(item.name))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((item) => ({
      name: item.name,
      url: item.download_url,
      length: (item.size || 0) / Math.pow(2, 20),
    }));

  let bgUrl = null;
  try {
    const bgRes = await axios.get(`${baseApi}/files/bg`, {
      headers,
      timeout: 15000,
    });
    const files = Array.isArray(bgRes.data) ? bgRes.data : [];
    for (const fmt of VALID_BG_NAMES) {
      const match = files.find((f) => f.name === fmt && f.download_url);
      if (match) {
        bgUrl = match.download_url;
        break;
      }
    }
  } catch {
    // Optional background directory
  }

  return {
    name: station.name,
    musics,
    bgUrl,
  };
}

async function main() {
  if (!fs.existsSync(GITMODULES_PATH)) {
    console.warn(".gitmodules not found, skipping stations.json generation.");
    return;
  }

  let existingByName = new Map();
  if (fs.existsSync(OUTPUT_PATH)) {
    try {
      const prev = JSON.parse(fs.readFileSync(OUTPUT_PATH, "utf8"));
      if (Array.isArray(prev.stations)) {
        for (const s of prev.stations) {
          if (s && s.name) existingByName.set(s.name, s);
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
      console.log(`[stations] ${station.name}: ${fromDisk.musics.length} tracks (disk)`);
      results.push(fromDisk);
      continue;
    }

    try {
      const fromApi = await fetchStationFromGitHub(station, headers);
      console.log(`[stations] ${station.name}: ${fromApi.musics.length} tracks (github-api)`);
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

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(
    OUTPUT_PATH,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        stations: results,
      },
      null,
      2
    ) + "\n",
    "utf8"
  );
  console.log(`Generated ${OUTPUT_PATH} with ${results.length} stations.`);
}

main().catch((err) => {
  console.error("Failed to generate stations.json:", err);
  process.exit(1);
});
