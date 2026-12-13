<template>
  <div
    class="home min-h-screen flex flex-col justify-between"
    :class="{ 'is-playing': played }"
  >
    <!-- Isolated GPU-composited background layer -->
    <div class="fixed inset-0 -z-10 overflow-hidden pointer-events-none transform-gpu bg-[#1e1e1e]">
      <video
        ref="bgVideoRef"
        v-if="isVideoBackground"
        :src="bgUrl"
        autoplay
        loop
        muted
        playsinline
        class="w-full h-full object-cover"
      />
      <img
        v-else
        :src="bgUrl"
        alt=""
        class="w-full h-full object-cover"
      />
      <div class="absolute inset-0 bg-black/25"></div>
    </div>

    <audio
      ref="playerRef"
      preload="metadata"
      controls
      autoplay
      id="player"
      hidden
      @ended="playNext()"
      @error="handleAudioError"
      @loadstart="show_music_loading = true"
      @loadedmetadata="handleMetadataLoaded"
      @canplay="handleCanPlay"
      @playing="handlePlaying"
      @timeupdate="handleTimeUpdate"
      @pause="handleAudioPause"
      @play="handleAudioPlay"
    ></audio>

    <!-- Fullscreen Button -->
    <Button
      variant="outline"
      size="icon"
      class="fixed top-4 left-6 z-50 bg-zinc-900/85 border-white/10 text-white hover:bg-zinc-800 hover:text-white rounded-xl transition-colors"
      @click="toggleFullscreen"
    >
      <Maximize v-if="!isFullscreen" class="w-5 h-5" />
      <Minimize v-else class="w-5 h-5" />
    </Button>

    <!-- Song Info Display -->
    <div
      v-if="current_music && (is_streaming || (stations && stations[current_station_position_num])) && !isFullscreen"
      class="fixed top-[15%] left-1/2 -translate-x-1/2 w-full text-center px-4"
    >
      <h2
        class="text-xl md:text-2xl font-medium text-primary uppercase tracking-widest mb-2 drop-shadow-md"
      >
        {{ is_streaming ? "Stream" : stations[current_station_position_num].name }}
      </h2>
      <h1
        class="text-4xl md:text-6xl font-bold m-0 drop-shadow-lg tracking-wide text-white"
      >
        {{ current_music.name.split(".")[0] }}
      </h1>
    </div>

    <!-- Bottom Player Bar -->
    <Card
      v-show="!isFullscreen"
      class="fixed bottom-[5%] left-1/2 -translate-x-1/2 w-[95%] border-white/10 bg-zinc-900/85 shadow-2xl rounded-2xl flex flex-col p-4 md:p-6 gap-3 md:gap-4 z-50 text-white"
    >
      <CardContent class="p-0 flex flex-col gap-4 md:gap-6">
        <!-- Station Selection Chips with horizontal scroll and buttons for mobile -->
        <div
          class="relative w-full flex items-center justify-between gap-1 md:block"
          v-if="stations"
        >
          <!-- Left Arrow Button (visible only on mobile) -->
          <Button
            variant="ghost"
            size="icon"
            class="md:hidden text-primary hover:text-white bg-primary/20 hover:bg-primary/40 border border-primary/30 hover:border-primary/50 shadow-[0_0_10px_rgba(165,105,189,0.3)] hover:shadow-[0_0_15px_rgba(165,105,189,0.5)] shrink-0 w-8 h-8 rounded-full transition-all duration-300"
            @click="scrollStations('left')"
          >
            <ChevronLeft class="w-4 h-4" />
          </Button>

          <!-- Scrollable Container -->
          <div
            ref="stationsContainer"
            class="flex overflow-x-auto scroll-smooth no-scrollbar gap-2 w-full justify-start md:justify-center md:flex-wrap md:overflow-x-visible md:scroll-auto px-1 py-1"
          >
            <Button
              variant="outline"
              class="rounded-full bg-transparent border-transparent hover:bg-white/20 transition-all text-zinc-300 hover:text-white shrink-0 md:shrink"
              :class="{
                'bg-primary/40 border-primary/50 text-white shadow-[0_4px_15px_rgba(165,105,189,0.4)]':
                  (pending_station_position_num === 'stream') || (pending_station_position_num === null && is_streaming),
              }"
              @click="startStream()"
              :disabled="show_loading"
            >
              <RadioIcon class="w-4 h-4 mr-2" />
              Stream
            </Button>
            <Button
              v-for="(station, index) in stations"
              :key="station.name"
              variant="outline"
              class="rounded-full bg-transparent border-transparent hover:bg-white/20 transition-all text-zinc-300 hover:text-white shrink-0 md:shrink"
              :class="{
                'bg-primary/40 border-primary/50 text-white shadow-[0_4px_15px_rgba(165,105,189,0.4)]':
                  (pending_station_position_num === index) || (pending_station_position_num === null && !is_streaming && current_station_position_num === index),
              }"
              @click="changeStation(index)"
              :disabled="show_loading"
            >
              {{ station.name }}
            </Button>
          </div>

          <!-- Right Arrow Button (visible only on mobile) -->
          <Button
            variant="ghost"
            size="icon"
            class="md:hidden text-primary hover:text-white bg-primary/20 hover:bg-primary/40 border border-primary/30 hover:border-primary/50 shadow-[0_0_10px_rgba(165,105,189,0.3)] hover:shadow-[0_0_15px_rgba(165,105,189,0.5)] shrink-0 w-8 h-8 rounded-full transition-all duration-300"
            @click="scrollStations('right')"
          >
            <ChevronRight class="w-4 h-4" />
          </Button>
        </div>

        <!-- Controls Row -->
        <div
          class="flex items-center justify-between w-full border-t border-white/10 pt-3 md:pt-4 gap-4"
        >
          <!-- Spacer for center alignment on desktop -->
          <div class="hidden md:block flex-1"></div>

          <!-- Play/Pause -->
          <div class="flex-1 flex justify-start md:justify-center items-center">
            <div class="relative flex justify-center items-center w-16 h-16 md:w-20 md:h-20">
              <!-- Loading Ring -->
              <svg
                v-if="show_loading || show_music_loading"
                class="absolute inset-0 w-full h-full animate-spin text-primary"
                viewBox="0 0 100 100"
              >
                <circle
                  cx="50"
                  cy="50"
                  r="46"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="4"
                  stroke-dasharray="150 150"
                  stroke-linecap="round"
                />
              </svg>

              <!-- Progress Ring for Stations -->
              <svg
                v-else-if="!is_streaming"
                class="absolute inset-0 w-full h-full -rotate-90 text-primary"
                viewBox="0 0 100 100"
              >
                <circle
                  cx="50"
                  cy="50"
                  r="46"
                  fill="none"
                  stroke="rgba(255,255,255,0.1)"
                  stroke-width="4"
                />
                <circle
                  ref="progressCircle"
                  cx="50"
                  cy="50"
                  r="46"
                  fill="none"
                  stroke="rgb(59, 130, 246)"
                  stroke-width="4"
                  stroke-dasharray="289"
                  stroke-dashoffset="289"
                  stroke-linecap="round"
                />
              </svg>

              <!-- Stream Mode Ring (Pulse) -->
              <div
                v-else-if="is_streaming && played"
                class="absolute inset-0 rounded-full border-4 border-primary/50 animate-ping opacity-20"
              ></div>
              <svg
                v-else-if="is_streaming"
                class="absolute inset-0 w-full h-full text-primary/50"
                viewBox="0 0 100 100"
              >
                <circle
                  cx="50"
                  cy="50"
                  r="46"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="4"
                  stroke-dasharray="10 10"
                />
              </svg>

              <Button
                variant="outline"
                size="icon"
                class="relative w-11 h-11 md:w-14 md:h-14 rounded-full border-transparent hover:scale-105 transition-all text-white z-10"
                :class="[
                  played ? 'shadow-[0_0_15px_rgba(165,105,189,0.5)]' : '',
                  is_streaming
                    ? 'bg-primary/40 hover:bg-primary/50'
                    : 'bg-white/10 hover:bg-white/20',
                ]"
                @click="playPause()"
                :disabled="show_loading"
              >
                <Pause v-if="played" class="w-5 h-5 md:w-6 md:h-6 fill-current text-white" />
                <Play v-else class="w-5 h-5 md:w-6 md:h-6 fill-current text-white ml-0.5" />
              </Button>
            </div>
          </div>

          <!-- Volume Control -->
          <div
            class="flex-1 flex justify-end items-center gap-2 md:gap-4"
          >
            <Volume2 class="w-5 h-5 md:w-6 md:h-6 text-zinc-400" />
            <div class="w-24 md:w-[120px]">
              <Slider
                v-model="volumeArray"
                :max="100"
                :step="1"
                @update:modelValue="updateVolume"
                class="w-full cursor-pointer"
              />
            </div>
          </div>
        </div>
      </CardContent>
    </Card>

    <!-- Error Display State -->
    <div
      v-if="errorMessage"
      class="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[90%] max-w-md p-6 bg-zinc-950/95 border border-white/10 rounded-2xl text-white text-center shadow-2xl z-50 flex flex-col items-center gap-4"
    >
      <div class="w-12 h-12 rounded-full bg-red-500/10 flex items-center justify-center text-red-500 mb-2">
        <AlertTriangle class="w-6 h-6" />
      </div>
      <h3 class="text-lg font-bold">Failed to Load Radio</h3>
      <p class="text-zinc-300 text-sm leading-relaxed">
        {{ errorMessage }}
      </p>
      <div class="flex gap-3 w-full justify-center mt-2">
        <Button
          variant="outline"
          class="border-primary text-primary hover:bg-primary hover:text-white transition-colors px-6"
          @click="retryLastAction"
        >
          Retry
        </Button>
        <Button
          v-if="stations"
          variant="ghost"
          class="text-zinc-400 hover:text-white transition-colors px-6"
          @click="errorMessage = null"
        >
          Close
        </Button>
      </div>
    </div>
  </div>
</template>

<script>
import { Radio } from "@/radioSDK";
import { rnd, getVol, setVol } from "@/tools";
import defaultBg from "@/assets/bg.webm";
import { Play, Pause, Volume2, Radio as RadioIcon, Maximize, Minimize, ChevronLeft, ChevronRight, AlertTriangle } from "lucide-vue-next";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Card, CardContent } from "@/components/ui/card";

const PROGRESS_CIRCUMFERENCE = 289;
const STREAM_EPOCH = 1700000000000;
const STREAM_SLOT_MS = 4 * 60 * 1000;

export default {
  name: "HomeView",
  components: {
    Play,
    Pause,
    Volume2,
    RadioIcon,
    Maximize,
    Minimize,
    ChevronLeft,
    ChevronRight,
    AlertTriangle,
    Button,
    Slider,
    Card,
    CardContent,
  },
  data() {
    return {
      volumeArray: [100],
      stations: null,
      musics: null,
      all_musics: [],
      is_streaming: false,
      current_station: null,
      current_music: null,
      current_music_position_num: null,
      current_station_position_num: null,
      show_stations_btn: true,
      show_loading: false,
      show_music_loading: false,
      played: false,
      bgUrl: defaultBg,
      pending_station_position_num: null,
      currentLoadId: null,
      isFullscreen: false,
      errorMessage: null,
      consecutiveAudioErrors: 0,
      isUnmounted: false,
      lastProgressUpdate: 0,
      errorRetryTimer: null,
      streamSlotTimer: null,
      streamShouldSeek: false,
      needsResyncOnPlay: false,
      pendingStreamStart: false,
      stoppedByError: false,
      awaitingUserGesture: false,
    };
  },
  computed: {
    isVideoBackground() {
      return /\.(webm|mp4)(\?.*)?$/i.test(this.bgUrl || "");
    },
  },
  methods: {
    handleTimeUpdate(e) {
      if (!e.target || this.is_streaming) return;
      const now = performance.now();
      if (now - this.lastProgressUpdate < 250) return;
      this.lastProgressUpdate = now;

      const circle = this.$refs.progressCircle;
      if (!circle) return;

      const duration = e.target.duration;
      const ratio = duration && isFinite(duration) ? Math.min(1, Math.max(0, e.target.currentTime / duration)) : 0;
      circle.style.strokeDashoffset = String(PROGRESS_CIRCUMFERENCE - ratio * PROGRESS_CIRCUMFERENCE);

      const r = Math.round(59 + (239 - 59) * ratio);
      const g = Math.round(130 + (68 - 130) * ratio);
      const b = Math.round(246 + (68 - 246) * ratio);
      circle.style.stroke = `rgb(${r}, ${g}, ${b})`;
    },

    resetProgressRing() {
      const circle = this.$refs.progressCircle;
      if (circle) {
        circle.style.strokeDashoffset = String(PROGRESS_CIRCUMFERENCE);
        circle.style.stroke = "rgb(59, 130, 246)";
      }
    },

    playAudioSafe(player) {
      if (!player) return;
      const playPromise = player.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch((err) => {
          if (err && err.name === "NotAllowedError") {
            // Browser blocked autoplay; leave paused and re-sync/resume on user gesture
            this.played = false;
            this.show_music_loading = false;
            if (this.is_streaming) {
              this.needsResyncOnPlay = true;
            }
            this.attachGestureResume();
          } else {
            console.warn("Audio playback failed:", err);
          }
        });
      }
    },

    attachGestureResume() {
      if (this.awaitingUserGesture || this.isUnmounted) return;
      this.awaitingUserGesture = true;
      const onGesture = () => {
        this.detachGestureResume();
        if (this.isUnmounted || this.played) return;
        const player = this.$refs.playerRef;
        if (player && player.src) {
          this.playAudioSafe(player);
        }
      };
      this._gestureResumeHandler = onGesture;
      window.addEventListener("pointerdown", onGesture, { once: true });
      window.addEventListener("keydown", onGesture, { once: true });
    },

    detachGestureResume() {
      this.awaitingUserGesture = false;
      if (this._gestureResumeHandler) {
        window.removeEventListener("pointerdown", this._gestureResumeHandler);
        window.removeEventListener("keydown", this._gestureResumeHandler);
        this._gestureResumeHandler = null;
      }
    },

    handleAudioPause() {
      this.played = false;
      if (this.is_streaming) {
        this.needsResyncOnPlay = true;
      }
    },

    handleAudioPlay() {
      this.played = true;
      if (this.is_streaming && this.needsResyncOnPlay) {
        this.needsResyncOnPlay = false;
        const player = this.$refs.playerRef;
        if (!player || this.all_musics.length === 0) return;

        const now = Date.now();
        const currentSlot = Math.floor((now - STREAM_EPOCH) / STREAM_SLOT_MS);
        const slotMusic = this.all_musics[currentSlot % this.all_musics.length];
        if (slotMusic && this.current_music && slotMusic.url === this.current_music.url) {
          this.syncStreamPosition(player, now);
          this.scheduleNextStreamSlot(now);
        } else {
          this.startStream();
        }
      }
    },

    clearStreamSlotTimer() {
      if (this.streamSlotTimer) {
        clearTimeout(this.streamSlotTimer);
        this.streamSlotTimer = null;
      }
    },

    scheduleNextStreamSlot(now = Date.now()) {
      this.clearStreamSlotTimer();
      const msIntoSlot = (now - STREAM_EPOCH) % STREAM_SLOT_MS;
      const delay = Math.max(1000, STREAM_SLOT_MS - msIntoSlot + 50);
      this.streamSlotTimer = setTimeout(() => {
        this.streamSlotTimer = null;
        if (!this.isUnmounted && this.is_streaming && this.played) {
          this.startStream();
        }
      }, delay);
    },

    syncStreamPosition(audio, now = Date.now()) {
      if (!audio || !audio.duration || !isFinite(audio.duration)) return;
      const passedSeconds = ((now - STREAM_EPOCH) % STREAM_SLOT_MS) / 1000;
      audio.currentTime = passedSeconds % audio.duration;
    },

    handleCanPlay() {
      this.show_music_loading = false;
      this.consecutiveAudioErrors = 0;
    },

    handlePlaying() {
      this.show_music_loading = false;
      this.consecutiveAudioErrors = 0;
      this.played = true;
    },

    updateVolume(val) {
      const vol = val && val[0] !== undefined ? val[0] : 0;
      const player = this.$refs.playerRef;
      if (player) {
        player.volume = vol / 100;
      }
      setVol(vol / 100);
    },

    changeStation(index) {
      this.pendingStreamStart = false;
      this.needsResyncOnPlay = false;
      this.clearStreamSlotTimer();
      if (this.current_station_position_num !== index || this.is_streaming) {
        this.is_streaming = false;
        this.pending_station_position_num = index;
        this.playMusic(index);
      }
    },

    startStream() {
      if (this.isUnmounted) return;
      if (this.all_musics.length === 0) {
        this.pendingStreamStart = true;
        this.pending_station_position_num = "stream";
        this.show_loading = true;
        return;
      }
      this.pendingStreamStart = false;
      this.pending_station_position_num = "stream";
      this.show_loading = true;
      this.errorMessage = null;
      this.stoppedByError = false;
      const loadId = Date.now();
      this.currentLoadId = loadId;

      const now = Date.now();
      const currentSlot = Math.floor((now - STREAM_EPOCH) / STREAM_SLOT_MS);
      const songIndex = currentSlot % this.all_musics.length;
      const newMusic = this.all_musics[songIndex];

      if (this.currentLoadId !== loadId || this.isUnmounted) return;
      this.is_streaming = true;
      this.streamShouldSeek = true;
      this.needsResyncOnPlay = false;
      this.pending_station_position_num = null;
      this.current_music = newMusic;
      this.bgUrl = defaultBg;

      const player = this.$refs.playerRef;
      if (player && newMusic) {
        player.src = newMusic.url;
        this.playAudioSafe(player);
      }
      this.scheduleNextStreamSlot(now);
      this.show_loading = false;
    },

    handleMetadataLoaded() {
      this.show_music_loading = false;
      const audio = this.$refs.playerRef;
      if (!audio) return;
      if (this.is_streaming && this.streamShouldSeek) {
        this.streamShouldSeek = false;
        this.syncStreamPosition(audio);
      }
    },

    playMusic(targetIndex) {
      this.show_loading = true;
      this.errorMessage = null;
      const loadId = Date.now();
      this.currentLoadId = loadId;

      this.stations[targetIndex]
        .listMusic()
        .then((musics) => {
          if (this.currentLoadId !== loadId || this.isUnmounted) return;
          if (!musics || musics.length === 0) {
            throw new Error("This station currently has no tracks.");
          }

          let newMusicPos = rnd(musics.length);
          let newMusic = musics[newMusicPos];

          return this.preloadBg(targetIndex)
            .then((bgUrl) => {
              if (this.currentLoadId !== loadId || this.isUnmounted) return;

              this.current_station_position_num = targetIndex;
              this.pending_station_position_num = null;
              this.musics = musics;
              this.current_music_position_num = newMusicPos;
              this.current_music = newMusic;
              this.resetProgressRing();

              const player = this.$refs.playerRef;
              if (player) {
                player.src = newMusic.url;
                this.playAudioSafe(player);
              }
              if (bgUrl) {
                this.bgUrl = bgUrl;
              }
              this.show_loading = false;
            });
        })
        .catch((err) => {
          if (this.currentLoadId !== loadId || this.isUnmounted) return;
          this.show_loading = false;
          this.handleHTTPError(err);
        });
    },

    preloadBg(index) {
      if (this.is_streaming) {
        return Promise.resolve(null);
      }
      return this.stations[index]
        .getBackgroundUrl()
        .then((bg) => {
          if (!bg) return defaultBg;
          const isVideo = /\.(webm|mp4)(\?.*)?$/i.test(bg);
          const saveData = typeof navigator !== "undefined" && navigator.connection && navigator.connection.saveData;
          if (isVideo || saveData) {
            return bg;
          }
          return new Promise((resolve) => {
            const img = new Image();
            img.onload = () => resolve(bg);
            img.onerror = () => resolve(bg);
            img.src = bg;
          });
        });
    },

    toggleFullscreen() {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch((err) => {
          console.error(`Error attempting to enable fullscreen: ${err.message}`);
        });
      } else if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    },

    handleFullscreenChange() {
      this.isFullscreen = !!document.fullscreenElement;
      if (this.isFullscreen) {
        document.body.classList.add("is-fullscreen");
      } else {
        document.body.classList.remove("is-fullscreen");
      }
    },

    playNext() {
      if (this.isUnmounted) return;
      if (this.is_streaming) {
        setTimeout(() => {
          if (!this.isUnmounted && this.is_streaming) this.startStream();
        }, 1000);
        return;
      }

      if (!this.musics || this.musics.length === 0) return;

      let rm = rnd(this.musics.length);
      if (this.musics.length > 1) {
        while (rm === this.current_music_position_num) {
          rm = rnd(this.musics.length);
        }
      }
      this.current_music_position_num = rm;
      this.current_music = this.musics[this.current_music_position_num];
      this.resetProgressRing();

      const player = this.$refs.playerRef;
      if (player && this.current_music) {
        player.src = this.current_music.url;
        this.playAudioSafe(player);
      }
    },

    playPause() {
      const ply = this.$refs.playerRef;
      if (!ply) return;
      if (this.played) {
        ply.pause();
      } else {
        this.playAudioSafe(ply);
      }
    },

    initRadio() {
      this.is_streaming = false;
      this.pending_station_position_num = null;
      this.pendingStreamStart = false;
      this.show_loading = true;
      this.errorMessage = null;
      const loadId = Date.now();
      this.currentLoadId = loadId;

      const radio = new Radio();
      let currentMusicsRef = [];

      radio
        .listStation()
        .then((station_list) => {
          if (this.currentLoadId !== loadId || this.isUnmounted) return;
          this.stations = station_list;
          if (!station_list || station_list.length === 0) {
            throw new Error("No radio stations are available.");
          }

          if (this.current_station_position_num === null) {
            this.current_station_position_num = rnd(this.stations.length);
          }

          // Fetch music for current station first
          return station_list[this.current_station_position_num].listMusic().then((musics) => ({
            station_list,
            musics,
          }));
        })
        .then((payload) => {
          if (!payload || this.currentLoadId !== loadId || this.isUnmounted) return;
          const { station_list, musics } = payload;
          if (!musics || musics.length === 0) {
            throw new Error("No tracks found for the current station.");
          }
          currentMusicsRef = musics;
          this.musics = musics;
          this.current_music_position_num = rnd(musics.length);
          this.current_music = musics[this.current_music_position_num];

          // Fetch remaining stations in background for Stream mode (cached via localStorage/ETag)
          Promise.all(
            station_list.map((s, idx) =>
              idx === this.current_station_position_num
                ? Promise.resolve(currentMusicsRef)
                : s.listMusic().catch((err) => {
                    console.warn(`Failed to fetch music for station ${s.name} during initialization:`, err);
                    return [];
                  })
            )
          ).then((results) => {
            if (this.isUnmounted) return;
            const uniqueByUrl = new Map();
            results.forEach((list) => {
              if (Array.isArray(list)) {
                list.forEach((track) => {
                  if (track && track.url && !uniqueByUrl.has(track.url)) {
                    uniqueByUrl.set(track.url, track);
                  }
                });
              }
            });
            const canonical = Array.from(uniqueByUrl.values()).sort((a, b) =>
              a.url.localeCompare(b.url)
            );
            this.all_musics = canonical;
            if (this.pendingStreamStart) {
              if (canonical.length > 0) {
                this.startStream();
              } else {
                this.pendingStreamStart = false;
                this.pending_station_position_num = null;
                this.show_loading = false;
                this.errorMessage = "No tracks found for live stream.";
              }
            }
          });

          return this.preloadBg(this.current_station_position_num);
        })
        .then((bgUrl) => {
          if (this.currentLoadId !== loadId || this.isUnmounted) return;
          const player = this.$refs.playerRef;
          if (player && this.current_music) {
            player.src = this.current_music.url;
            this.playAudioSafe(player);
          }
          if (bgUrl) {
            this.bgUrl = bgUrl;
          }
          this.show_loading = false;
        })
        .catch((err) => {
          if (this.currentLoadId !== loadId || this.isUnmounted) return;
          console.error("Initialization error:", err);
          this.show_loading = false;
          this.handleHTTPError(err);
        });
    },

    handleHTTPError(err) {
      if (err.response) {
        const status = err.response.status;
        if (status === 403) {
          this.errorMessage = "GitHub API rate limit exceeded (403). Please wait a moment or try again later.";
        } else if (status === 404) {
          this.errorMessage = "Resources not found (404).";
        } else {
          this.errorMessage = `Server error (${status}). Please try again.`;
        }
      } else if (err.request) {
        this.errorMessage = "Network connection error. Please check your internet connection.";
      } else {
        this.errorMessage = err.message || "An error occurred. Please try again.";
      }
    },

    handleAudioError(e) {
      if (this.isUnmounted) return;
      console.error("Audio player error:", e);
      this.consecutiveAudioErrors++;

      if (this.consecutiveAudioErrors >= 3) {
        this.show_music_loading = false;
        this.show_loading = false;
        this.played = false;
        this.stoppedByError = true;
        this.clearStreamSlotTimer();
        this.errorMessage = "Audio playback failed. The station or audio source may be temporarily unavailable.";
      } else {
        if (this.errorRetryTimer) {
          clearTimeout(this.errorRetryTimer);
        }
        this.errorRetryTimer = setTimeout(() => {
          this.errorRetryTimer = null;
          if (!this.isUnmounted) {
            this.playNext();
          }
        }, 1500);
      }
    },

    handleVisibilityChange() {
      const video = this.$refs.bgVideoRef;
      if (!video) return;
      const reducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (document.hidden || reducedMotion) {
        video.pause();
      } else {
        video.play().catch(() => {});
      }
    },

    handleOnline() {
      if (this.stoppedByError && !this.isUnmounted) {
        this.stoppedByError = false;
        this.retryLastAction();
      }
    },

    retryLastAction() {
      this.consecutiveAudioErrors = 0;
      this.stoppedByError = false;
      if (!this.stations) {
        this.initRadio();
      } else if (this.is_streaming) {
        this.startStream();
      } else if (this.current_station_position_num !== null) {
        this.playMusic(this.current_station_position_num);
      } else {
        this.initRadio();
      }
    },

    scrollStations(direction) {
      const container = this.$refs.stationsContainer;
      if (container) {
        const scrollAmount = direction === "left" ? -120 : 120;
        container.scrollBy({ left: scrollAmount, behavior: "smooth" });
      }
    },
  },
  mounted() {
    const vol = getVol();
    this.volumeArray = [Math.round(vol * 100)];
    this.$nextTick(() => {
      const player = this.$refs.playerRef;
      if (player) player.volume = vol;
    });

    document.addEventListener("fullscreenchange", this.handleFullscreenChange);
    document.addEventListener("visibilitychange", this.handleVisibilityChange);
    window.addEventListener("online", this.handleOnline);

    this.initRadio();
  },
  beforeUnmount() {
    this.isUnmounted = true;
    this.currentLoadId = null;
    this.clearStreamSlotTimer();
    this.detachGestureResume();
    if (this.errorRetryTimer) {
      clearTimeout(this.errorRetryTimer);
      this.errorRetryTimer = null;
    }
    const player = this.$refs.playerRef;
    if (player) {
      player.pause();
      player.removeAttribute("src");
      player.load();
    }
    document.removeEventListener("fullscreenchange", this.handleFullscreenChange);
    document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    window.removeEventListener("online", this.handleOnline);
  },
};
</script>

<style scoped>
.no-scrollbar::-webkit-scrollbar {
  display: none;
}
.no-scrollbar {
  -ms-overflow-style: none;
  scrollbar-width: none;
}
</style>
