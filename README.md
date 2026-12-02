# GameZone

A small browser-game website hosted with GitHub Pages.

## Games hosted inside this repository

| Game | Type | Entry file |
| --- | --- | --- |
| Neon Racer 3D | Original GameZone 3D WebGL racing game | `games/neon-racer/index.html` |
| Bike Rush 3D | Original GameZone 3D motorcycle traffic game | `games/bike-rush/index.html` |
| Real Drive 3D | Original GameZone 3D highway traffic driving game with touch controls | `games/real-drive/index.html` |
| Extreme Speed Survival | Original GameZone 3D WebGL survival-driving game | `games/extreme-speed-survival/index.html` |

The four games listed above are the active homepage catalog. Older 2D mini-game files remain in the repository but are not listed on the homepage. All active game cards open pages hosted on GameZone itself, not on Poki, Gamebiz, or another game portal.

## Important note about Play Store titles

A title being available on Google Play does not grant permission to copy its APK, source code, art, or levels into this repository. GameZone will only self-host another publisher's game if the publisher supplies an authorized web build or a license that explicitly permits redistribution/hosting. Otherwise, the site can link to the Play Store listing as information, but should not present a clone as the original game.

Neon Racer 3D and Bike Rush 3D are original GameZone games. They are not Play Store versions of other titles. The 3D games use the repository's local Three.js v160 build (`three.min.js`), distributed under the MIT license.

## Local player data

Guest favorites, recent games, and supported game progress are stored in browser local storage. After Firebase is configured, favorites, recent games, supported scores including Real Drive 3D best distance and Extreme Speed Survival distance, legacy Level Devil progress, and the Ludo board save can sync to the signed-in player's Firestore profile. Firebase setup instructions are in [FIREBASE_SETUP.md](FIREBASE_SETUP.md). Each game still needs its own save/load integration.

## Deploy

The site is a static website and can be published with GitHub Pages from the repository's configured branch/folder.


## Account and cloud sync

- `login.html` provides Firebase email/password and Google sign-in.
- `assets/firebase-config.js` contains the public Firebase web-app config placeholders. Add your own project values there.
- `assets/gamezone-cloud.js` syncs favorites, recent games, Neon Racer 3D and Bike Rush 3D best scores, Real Drive 3D best distance, and legacy Candy Match/Level Devil progress, to each signed-in user's Firestore profile.
- Ludo now autosaves the complete board state locally and can save/load it from the signed-in user's `gameSaves.ludo` Firestore field. The game has manual Save Game and Resume Saved controls too.
- On a user's first sign-in on a browser, an existing guest Ludo save is migrated into that account. The cloud auth-ready signal waits until the initial merge completes, so Ludo does not race the guest-save migration. Guest data is not copied into a different account that previously used the same browser.
- Publish the owner-only rules from `firestore.rules` before testing cloud sync.
- Follow [FIREBASE_SETUP.md](FIREBASE_SETUP.md). Until Firebase is configured, guest data remains local to the current browser.
