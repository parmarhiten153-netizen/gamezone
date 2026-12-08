// Records a game when its own page opens, including direct links and bookmarks.
// IDs must match the allow-list used by assets/gamezone-cloud.js.
// GitHub Pages serves directory URLs as index.html, so match both forms.
const games = [
  { id: "neon-racer", name: "Neon Racer 3D", path: "games/neon-racer/" },
  { id: "bike-rush", name: "Bike Rush 3D", path: "games/bike-rush/" },
  { id: "real-drive", name: "Real Drive 3D", path: "games/real-drive/" },
  { id: "extreme-speed", name: "Extreme Speed Survival", path: "games/extreme-speed-survival/" },
  { id: "candy-match", name: "Candy Match", path: "candy-crush.html" },
  { id: "ludo", name: "Ludo", path: "ludo.html" },
  { id: "level-devil", name: "Level Devil", path: "level-devil.html" }
];

const path = decodeURIComponent(location.pathname).toLowerCase();
const game = games.find(item => {
  if (item.path.endsWith("/")) {
    const directory = "/" + item.path;
    return path.endsWith(directory) || path.endsWith(directory + "index.html");
  }
  return path.endsWith("/" + item.path);
});

if (game) {
  try {
    const key = "gamezone_recent";
    const previous = JSON.parse(localStorage.getItem(key) || "[]");
    const list = Array.isArray(previous)
      ? previous.filter(item => item && item.id !== game.id)
      : [];
    list.unshift({ id: game.id, at: Date.now() });
    localStorage.setItem(key, JSON.stringify(list.slice(0, 12)));
    window.dispatchEvent(new Event("gamezone:data-changed"));
    window.dispatchEvent(new Event("gamezone:cloud-updated"));
  } catch (error) {
    console.warn("GameZone could not record recent play:", error);
  }
}
