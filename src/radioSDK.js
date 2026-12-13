import axios from "axios";
import defaultBg from "@/assets/bg.webm";

const CACHE_PREFIX = "radio_gh_cache_v1:";
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const inFlightRequests = new Map();

function readCache(key) {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function writeCache(key, entry) {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(entry));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function cachedGet(url) {
  const cached = readCache(url);
  const now = Date.now();

  if (cached && now - cached.timestamp < CACHE_TTL_MS) {
    return Promise.resolve(cached.data);
  }

  if (inFlightRequests.has(url)) {
    return inFlightRequests.get(url);
  }

  const headers = {};
  if (cached && cached.etag) {
    headers["If-None-Match"] = cached.etag;
  }

  const request = axios
    .get(url, {
      headers,
      validateStatus: (status) => (status >= 200 && status < 300) || status === 304,
    })
    .then((res) => {
      if (res.status === 304 && cached) {
        writeCache(url, { ...cached, timestamp: Date.now() });
        return cached.data;
      }
      const etag = res.headers?.etag || res.headers?.ETag || null;
      writeCache(url, {
        data: res.data,
        etag,
        timestamp: Date.now(),
      });
      return res.data;
    })
    .catch((err) => {
      // Stale-while-revalidate fallback on rate limit or network failure
      if (cached && cached.data) {
        return cached.data;
      }
      throw err;
    })
    .finally(() => {
      inFlightRequests.delete(url);
    });

  inFlightRequests.set(url, request);
  return request;
}

class RadioBase {
  constructor() {
    this.api_stations =
      "https://api.github.com/repos/shabane/radio/contents/stations";
  }
}

function encodeGitHubPath(relPath) {
  return relPath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

async function fetchStaticStations(baseUrl) {
  const response = await fetch(`${baseUrl}stations.dat`);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const buffer = await response.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const isGzip = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;

  let text;
  if (isGzip) {
    if (typeof DecompressionStream === "undefined") {
      throw new Error("DecompressionStream not supported");
    }
    const stream = new Blob([bytes]).stream().pipeThrough(
      new DecompressionStream("gzip")
    );
    text = await new Response(stream).text();
  } else {
    text = new TextDecoder("utf-8").decode(bytes);
  }

  const parsed = JSON.parse(text);
  const list = parsed && Array.isArray(parsed.s) ? parsed.s : [];
  if (list.length === 0) {
    throw new Error("Empty static stations.dat");
  }
  return list.map((s) => {
    const base = s.b || "";
    const musics = Array.isArray(s.m)
      ? s.m.map((name) => ({
          name,
          url: base + encodeGitHubPath(name),
          length: 0,
        }))
      : null;
    return new Station(
      s.n,
      null,
      "/files/musics",
      "/files/bg",
      musics,
      s.bg || defaultBg
    );
  });
}

export class Radio extends RadioBase {
  constructor() {
    super();
  }

  listStation() {
    const baseUrl = process.env.BASE_URL || "/";
    return fetchStaticStations(baseUrl).catch(() =>
      cachedGet(this.api_stations)
        .then((stations) => {
          let station_list = [];
          for (let station of stations) {
            if (station.git_url) {
              station_list.push(
                new Station(station.name, this.#git_url2repo_url(station.git_url))
              );
            }
          }
          return station_list;
        })
        .catch((err) => {
          console.error("Failed to fetch stations:", err);
          throw err;
        })
    );
  }

  #git_url2repo_url(url) {
    url = url.split("/");
    url = url.slice(0, url.length - 3);
    url.push("contents");
    url = new URL(url.join("/")).href;
    return url;
  }
}

class Station {
  constructor(
    name,
    url,
    music_sub = "/files/musics",
    bg_sub = "/files/bg",
    prefetchedMusics = null,
    prefetchedBgUrl = null
  ) {
    this.name = name;
    this.url = url;
    this.music_sub = music_sub;
    this.bg_sub = bg_sub;
    this.prefetchedMusics = prefetchedMusics;
    this.prefetchedBgUrl = prefetchedBgUrl;
  }

  listMusic() {
    if (Array.isArray(this.prefetchedMusics)) {
      return Promise.resolve(
        this.prefetchedMusics.map((m) => new Music(m.name, m.url, m.length))
      );
    }
    return cachedGet(this.url + this.music_sub)
      .then((musics) => {
        let music_list = [];
        for (let music of musics) {
          if (this.isValidMusic(music.download_url)) {
            music_list.push(
              new Music(
                music.name,
                music.download_url,
                music.size / Math.pow(2, 20)
              )
            );
          }
        }
        return music_list;
      })
      .catch((err) => {
        console.error(`Failed to fetch music for station ${this.name}:`, err);
        throw err;
      });
  }

  // this shit was private as it should be, but browser had problem with it so it made me to do this!
  isValidMusic(url) {
    try {
      new URL(url);
    } catch (error) {
      return false;
    }

    const supportedAudioExtensions = [
      ".mp3",
      ".wav",
      ".flac",
      ".ogg",
      ".aac",
      ".m4a",
      ".opus",
    ];

    const extension = url.split(".").pop().toLowerCase();
    if (supportedAudioExtensions.includes(`.${extension}`)) {
      return true;
    }
  }

  getBackgroundUrl() {
    if (this.prefetchedBgUrl) {
      return Promise.resolve(this.prefetchedBgUrl);
    }
    return cachedGet(this.url + this.bg_sub)
      .then((files) => {
        for (let file of files) {
          for (let fmt of this.validBgForamts) {
            if (file.name === fmt) {
              return file.download_url;
            }
          }
        }
        return defaultBg;
      })
      .catch((err) => {
        console.error(`Failed to fetch background for station ${this.name}:`, err);
        return defaultBg;
      });
  }

  validBgForamts = ["bg.gif", "bg.png", "bg.jpeg", "bg.jpg", "bg.webm"];
}

class Music {
  constructor(name, url, length) {
    this.name = name;
    this.url = url;
    this.length = length; // Should be in MB(i like it this way)
  }
}
