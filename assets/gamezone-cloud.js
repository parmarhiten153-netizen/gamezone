import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, doc, getDoc, setDoc, onSnapshot, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig, firebaseConfigured } from "./firebase-config.js";

export { firebaseConfigured };
export let auth = null;
export let db = null;

const validIds = new Set(["neon-racer", "bike-rush", "real-drive", "extreme-speed", "candy-match", "ludo", "level-devil"]);
const scoreKeys = {
  neonRacer: "gz_neon_racer_best",
  bikeRush: "gz_bike_rush_best",
  realDrive: "gz_real_drive_best",
  extremeSpeed: "gzone_speed_best",
  candyMatch: "gz_candy_match_best",
  levelDevilDone: "fd_done",
  levelDevilDeaths: "fd_deaths"
};
let activeUser = null;
let stopSnapshot = null;
let syncRunning = false;
let syncQueued = false;
let resolveAuthReady;
export const authReady = new Promise(resolve => { resolveAuthReady = resolve; });
let lastSyncedUid = null;
const syncWaiters = new Map();

// Wait for the current account's initial Firestore merge, not merely Firebase's
// first auth-state callback (which may report a signed-out guest first).
export function waitForUserSync(user) {
  if (!user || !firebaseConfigured) return Promise.resolve(false);
  if (lastSyncedUid === user.uid) return Promise.resolve(true);
  return new Promise(resolve => {
    const queue = syncWaiters.get(user.uid) || [];
    queue.push(resolve);
    syncWaiters.set(user.uid, queue);
  });
}

function finishUserSync(uid, success) {
  if (success) lastSyncedUid = uid;
  const queue = syncWaiters.get(uid) || [];
  syncWaiters.delete(uid);
  for (const resolve of queue) resolve(success);
}
const progressIds = new Set(["ludo"]);

function progressStorageKey(gameId, uid) {
  return "gamezone_save_" + gameId + "_" + (uid || "guest");
}

function parseProgress(raw) {
  try {
    const value = JSON.parse(raw || "null");
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

export async function saveGameProgress(gameId, progress) {
  if (!progressIds.has(gameId)) throw new Error("Unsupported game save.");
  const user = auth && auth.currentUser ? auth.currentUser : null;
  const key = progressStorageKey(gameId, user ? user.uid : null);
  const clean = JSON.parse(JSON.stringify(progress));
  clean.savedAt = Number(clean.savedAt) || Date.now();
  localStorage.setItem(key, JSON.stringify(clean));

  if (!user || !db) return { local: true, cloud: false };
  try {
    await setDoc(doc(db, "users", user.uid), {
      gameSaves: { [gameId]: clean },
      updatedAt: serverTimestamp()
    }, { merge: true });
    return { local: true, cloud: true };
  } catch (error) {
    console.error("GameZone game save failed:", error);
    notifyStatus(false, "Saved on this device. Cloud save failed: " + error.message);
    return { local: true, cloud: false, error: error.message };
  }
}

export async function loadGameProgress(gameId) {
  if (!progressIds.has(gameId)) throw new Error("Unsupported game save.");
  const user = auth && auth.currentUser ? auth.currentUser : null;
  const key = progressStorageKey(gameId, user ? user.uid : null);
  const local = parseProgress(localStorage.getItem(key));

  if (!user || !db) return local;
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    const remote = snap.exists() ? parseProgress(snap.data().gameSaves?.[gameId] ? JSON.stringify(snap.data().gameSaves[gameId]) : null) : null;
    if (remote && (!local || (Number(remote.savedAt) || 0) >= (Number(local.savedAt) || 0))) {
      localStorage.setItem(key, JSON.stringify(remote));
      return remote;
    }
    if (local) {
      await saveGameProgress(gameId, local);
      return local;
    }
    return null;
  } catch (error) {
    console.error("GameZone game load failed:", error);
    notifyStatus(false, "Could not load cloud save. Checking this device instead.");
    return local;
  }
}

function readArray(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}
function readScore(key) {
  const value = Number(localStorage.getItem(key) || 0);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}
function readObject(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}
function cleanLevelDevil(value) {
  const source = value && typeof value === "object" ? value : {};
  const completed = {};
  for (const [key, done] of Object.entries(source.completed || {})) {
    if (done === true) completed[key] = true;
  }
  return { completed, deaths: Math.max(0, Math.floor(Number(source.deaths) || 0)) };
}
function mergeLevelDevil(a, b) {
  const left = cleanLevelDevil(a);
  const right = cleanLevelDevil(b);
  return {
    completed: { ...left.completed, ...right.completed },
    deaths: Math.max(left.deaths, right.deaths)
  };
}
function cleanFavorites(value) {
  return [...new Set((Array.isArray(value) ? value : []).filter(id => validIds.has(id)))];
}
function cleanRecent(value) {
  const byId = new Map();
  for (const item of Array.isArray(value) ? value : []) {
    if (!item || !validIds.has(item.id)) continue;
    const at = Number(item.at) || 0;
    const old = byId.get(item.id);
    if (!old || at > old.at) byId.set(item.id, { id: item.id, at });
  }
  return [...byId.values()].sort((a, b) => b.at - a.at).slice(0, 12);
}
function cleanScores(value) {
  const source = value && typeof value === "object" ? value : {};
  return {
    neonRacer: Math.max(0, Math.floor(Number(source.neonRacer) || 0)),
    bikeRush: Math.max(0, Math.floor(Number(source.bikeRush) || 0)),
    candyMatch: Math.max(0, Math.floor(Number(source.candyMatch) || 0)),
    realDrive: Math.round(Math.max(0, Number(source.realDrive) || 0) * 100) / 100,
    extremeSpeed: Math.round(Math.max(0, Number(source.extremeSpeed) || 0) * 100) / 100
  };
}
function localState() {
  return {
    favorites: cleanFavorites(readArray("gamezone_favorites")),
    recentGames: cleanRecent(readArray("gamezone_recent")),
    bestScores: {
      neonRacer: readScore(scoreKeys.neonRacer),
      bikeRush: readScore(scoreKeys.bikeRush),
      realDrive: Math.max(0, Number(localStorage.getItem(scoreKeys.realDrive) || 0)),
      extremeSpeed: Math.max(0, Number(localStorage.getItem(scoreKeys.extremeSpeed) || 0)),
      candyMatch: readScore(scoreKeys.candyMatch)
    },
    levelDevil: {
      completed: readObject(scoreKeys.levelDevilDone),
      deaths: readScore(scoreKeys.levelDevilDeaths)
    }
  };
}
function mergeRecent(a, b) {
  return cleanRecent([...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]);
}
function mergeScores(a, b) {
  const left = cleanScores(a);
  const right = cleanScores(b);
  return {
    neonRacer: Math.max(left.neonRacer, right.neonRacer),
    bikeRush: Math.max(left.bikeRush, right.bikeRush),
    realDrive: Math.max(left.realDrive, right.realDrive),
    extremeSpeed: Math.max(left.extremeSpeed, right.extremeSpeed),
    candyMatch: Math.max(left.candyMatch, right.candyMatch)
  };
}
function applyToDevice(data) {
  localStorage.setItem("gamezone_favorites", JSON.stringify(cleanFavorites(data.favorites)));
  localStorage.setItem("gamezone_recent", JSON.stringify(cleanRecent(data.recentGames)));
  const scores = cleanScores(data.bestScores);
  localStorage.setItem(scoreKeys.neonRacer, String(scores.neonRacer));
  localStorage.setItem(scoreKeys.bikeRush, String(scores.bikeRush));
  localStorage.setItem(scoreKeys.realDrive, String(scores.realDrive));
  localStorage.setItem(scoreKeys.extremeSpeed, String(scores.extremeSpeed));
  localStorage.setItem(scoreKeys.candyMatch, String(scores.candyMatch));
  const levelDevil = cleanLevelDevil(data.levelDevil);
  localStorage.setItem(scoreKeys.levelDevilDone, JSON.stringify(levelDevil.completed));
  localStorage.setItem(scoreKeys.levelDevilDeaths, String(levelDevil.deaths));
  window.dispatchEvent(new CustomEvent("gamezone:cloud-updated"));
}
function notifyStatus(connected, message) {
  window.dispatchEvent(new CustomEvent("gamezone:cloud-status", {
    detail: { connected, message }
  }));
}
async function initialMerge(user) {
  const ref = doc(db, "users", user.uid);
  const snap = await getDoc(ref);
  const remote = snap.exists() ? snap.data() : {};
  // Never merge one signed-in player's cached device data into another player's account.
  const previousUid = localStorage.getItem("gamezone_active_uid");
  const mayMergeDeviceData = !previousUid || previousUid === user.uid;
  const local = mayMergeDeviceData ? localState() : {
    favorites: [],
    recentGames: [],
    bestScores: { neonRacer: 0, bikeRush: 0 },
    levelDevil: { completed: {}, deaths: 0 }
  };

  // Carry a guest save into the first GameZone account, but never into a different
  // account that has previously used this browser.
  const guestSaves = {};
  for (const gameId of progressIds) {
    const guestSave = mayMergeDeviceData
      ? parseProgress(localStorage.getItem(progressStorageKey(gameId, null)))
      : null;
    const cloudSave = parseProgress(
      remote.gameSaves?.[gameId] ? JSON.stringify(remote.gameSaves[gameId]) : null
    );
    const guestTime = Number(guestSave?.savedAt) || 0;
    const cloudTime = Number(cloudSave?.savedAt) || 0;
    const chosen = guestSave && guestTime > cloudTime ? guestSave : cloudSave || guestSave;
    if (chosen) {
      localStorage.setItem(progressStorageKey(gameId, user.uid), JSON.stringify(chosen));
    }
    if (guestSave && guestTime > cloudTime) guestSaves[gameId] = guestSave;
  }

  const merged = {
    favorites: cleanFavorites([...(remote.favorites || []), ...local.favorites]),
    recentGames: mergeRecent(remote.recentGames, local.recentGames),
    bestScores: mergeScores(remote.bestScores, local.bestScores),
    levelDevil: mergeLevelDevil(remote.levelDevil, local.levelDevil)
  };
  await setDoc(ref, {
    displayName: user.displayName || remote.displayName || "",
    email: user.email || remote.email || "",
    ...merged,
    ...(Object.keys(guestSaves).length ? { gameSaves: guestSaves } : {}),
    updatedAt: serverTimestamp()
  }, { merge: true });
  applyToDevice(merged);
  localStorage.setItem("gamezone_active_uid", user.uid);
}
async function syncDeviceChanges() {
  if (!activeUser || !db) return;
  if (localStorage.getItem("gamezone_active_uid") !== activeUser.uid) return;
  if (syncRunning) {
    syncQueued = true;
    return;
  }
  syncRunning = true;
  try {
    do {
      syncQueued = false;
      const ref = doc(db, "users", activeUser.uid);
      const snap = await getDoc(ref);
      const remote = snap.exists() ? snap.data() : {};
      const local = localState();
      const hasLocalFavorites = localStorage.getItem("gamezone_favorites") !== null;
      const merged = {
        favorites: hasLocalFavorites ? local.favorites : cleanFavorites(remote.favorites),
        recentGames: mergeRecent(remote.recentGames, local.recentGames),
        bestScores: mergeScores(remote.bestScores, local.bestScores),
        levelDevil: mergeLevelDevil(remote.levelDevil, local.levelDevil)
      };
      await setDoc(ref, {
        displayName: activeUser.displayName || remote.displayName || "",
        email: activeUser.email || remote.email || "",
        ...merged,
        updatedAt: serverTimestamp()
      }, { merge: true });
      applyToDevice(merged);
    } while (syncQueued);
  } catch (error) {
    console.error("GameZone cloud sync failed:", error);
    notifyStatus(false, "Cloud sync failed: " + error.message);
  } finally {
    syncRunning = false;
  }
}

if (firebaseConfigured) {
  const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);

  onAuthStateChanged(auth, async user => {
    const previousUser = activeUser;
    const wasSignedIn = !!previousUser;
    activeUser = user;
    if (stopSnapshot) {
      stopSnapshot();
      stopSnapshot = null;
    }
    if (!user) {
      lastSyncedUid = null;
      // Firebase also emits an initial null state on a signed-out page load.
      // Clear cached account data only on a real signed-in -> signed-out transition,
      // never on a normal guest visit or page refresh.
      if (wasSignedIn) {
        // Keep gamezone_active_uid as an ownership marker so another account
        // cannot inherit the previous player's favorites or scores.
        for (const key of [
          "gamezone_favorites", "gamezone_recent",
          scoreKeys.neonRacer, scoreKeys.bikeRush, scoreKeys.realDrive,
          scoreKeys.extremeSpeed, scoreKeys.candyMatch,
          scoreKeys.levelDevilDone, scoreKeys.levelDevilDeaths
        ]) localStorage.removeItem(key);
        // Remove this account's device-side save copies on logout too.
        // The Firestore saves remain untouched and are available after next login.
        for (const gameId of progressIds) {
          localStorage.removeItem(progressStorageKey(gameId, previousUser.uid));
        }
        window.dispatchEvent(new CustomEvent("gamezone:cloud-updated"));
      }
      notifyStatus(false, wasSignedIn
        ? "Signed out. Account-specific profile data was cleared from this browser; cloud data remains in your account."
        : "Guest mode. This browser keeps its local game data.");
      if (resolveAuthReady) { resolveAuthReady(null); resolveAuthReady = null; }
      return;
    }
    let initialSyncSucceeded = false;
    try {
      await initialMerge(user);
      initialSyncSucceeded = true;
      const ref = doc(db, "users", user.uid);
      stopSnapshot = onSnapshot(ref, snap => {
        if (snap.exists()) applyToDevice(snap.data());
      }, error => {
        console.error("GameZone profile listener failed:", error);
        notifyStatus(false, "Cloud profile listener failed: " + error.message);
      });
      notifyStatus(true, "Cloud profile and supported game scores are synced.");
    } catch (error) {
      console.error("GameZone initial cloud sync failed:", error);
      notifyStatus(false, "Could not sync cloud profile: " + error.message);
    } finally {
      // Resolve account-specific waiters only after this user's initial merge attempt.
      finishUserSync(user.uid, initialSyncSucceeded);
      // Games waiting on authReady can now safely load their cloud save.
      if (resolveAuthReady) { resolveAuthReady(user); resolveAuthReady = null; }
    }
  });

  window.addEventListener("gamezone:data-changed", syncDeviceChanges);
  window.addEventListener("storage", event => {
    if (["gamezone_favorites", "gamezone_recent", scoreKeys.neonRacer, scoreKeys.bikeRush, scoreKeys.realDrive, scoreKeys.extremeSpeed, scoreKeys.candyMatch, scoreKeys.levelDevilDone, scoreKeys.levelDevilDeaths].includes(event.key)) {
      syncDeviceChanges();
    }
  });
} else {
  if (resolveAuthReady) { resolveAuthReady(null); resolveAuthReady = null; }
  console.info("GameZone cloud sync is waiting for Firebase web config in assets/firebase-config.js.");
  notifyStatus(false, "Firebase setup is pending. Local game data still works.");
}
