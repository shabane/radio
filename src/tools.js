export function rnd(n) {
  return Math.floor(Math.random() * n);
}

function setCookie(name, value, daysToExpire = 30, path = "/") {
  const date = new Date();
  date.setTime(date.getTime() + daysToExpire * 24 * 60 * 60 * 1000); // Convert days to milliseconds
  const cookie = `${encodeURIComponent(name)}=${encodeURIComponent(
    value
  )}; expires=${date.toUTCString()}; path=${path}`;
  document.cookie = cookie;
}

function getCookie(name) {
  const cookies = document.cookie.split("; ");
  for (const cookie of cookies) {
    const [cookieName, cookieValue] = cookie.split("=");
    if (decodeURIComponent(cookieName) === name) {
      return decodeURIComponent(cookieValue);
    }
  }
  return null;
}

let volSaveTimer = null;

export function setVol(vol) {
  const clamped = Math.min(1, Math.max(0, Number(vol) || 0));
  if (volSaveTimer) {
    clearTimeout(volSaveTimer);
  }
  volSaveTimer = setTimeout(() => {
    setCookie("volume", clamped);
    volSaveTimer = null;
  }, 200);
}

export function getVol() {
  const raw = getCookie("volume");
  const parsed = raw !== null ? parseFloat(raw) : 1;
  if (!Number.isFinite(parsed)) {
    return 1;
  }
  return Math.min(1, Math.max(0, parsed));
}
