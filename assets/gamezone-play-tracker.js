// Records a game when its own page opens, including direct links and bookmarks.
const games = {
  "neon-racer": "Neon Racer 3D",
  "bike-rush": "Bike Rush 3D",
  "real-drive": "Real Drive 3D",
  "extreme-speed": "Extreme Speed Survival"
};
const path = location.pathname;
const id = Object.keys(games).find(key => path.includes("/" + (key === "extreme-speed" ? "extreme-speed-survival" : key) + "/"));
if (id) {
  try {
    const key = "gamezone_recent";
    const previous = JSON.parse(localStorage.getItem(key) || "[]");
    const list = Array.isArray(previous) ? previous.filter(item => item && item.id !== id) : [];
    list.unshift({ id, at: Date.now() });
    localStorage.setItem(key, JSON.stringify(list.slice(0, 12)));
    window.dispatchEvent(new Event("gamezone:data-changed"));
  } catch (error) {
    console.warn("GameZone could not record recent play:", error);
  }
}
