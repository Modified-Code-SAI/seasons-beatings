# Season's Beatings

> **A modernized N64 *Super Smash Bros.* 2.5D holiday platform fighter built for instant browser play and remote online PvP.**

Play live on **GitHub Pages**: **`https://modified-code-sai.github.io/seasons-beatings/`**

---

## Features

- **4 360°-Volumetric Rigged Holiday Fighters** (sculpted in Blender 5.2.4 LTS, Draco `.glb`, packed PBR stacks, 14 baked NLA animation clips each):
  - **St. Nick (Santa Claus)** — Heavyweight Bruiser (*Peppermint Candy-Cane Warhammer, Present Bomb Toss, Sleigh Ram Tackle, Chimney Rocket Boost, Naughty List Slam*)
  - **Hopper (Easter Bunny)** — High-Speed Acrobat (*Brass Spring Greaves, Painted Egg Barrage, Cottontail Corkscrew, Spring Sky Vault, Burrow Surprise Pop*)
  - **Finnegan (The Leprechaun)** — Tricky Setplay Zoner (*Shillelagh & Pot-o'-Gold Flail, Gold Coin Ricochet, Rainbow Slide, Clover Twister, Pot-o'-Gold Meteor Anvil*)
  - **Eros (Cupid)** — Multi-Jump Aerial Marksman (*Articulated Wings, Heartseeker Arrow, Rose-Petal Dash, Seraph Updraft, Charm Ring Reflector*)
- **4 Stylized Tactile PBR Holiday Arenas** (each with **Competitive / Hazards Off** and **Party Chaos / Hazards On** modes + `T`-key lighting presets):
  - **North Pole Rooftop Workshop** *(Battlefield tri-platform sleighs, rotating brass clockwork gears, Aurora Borealis, Sleigh Express hazard)*
  - **Emerald Pot-o'-Gold Cliffs** *(Hexagonal Giant's Causeway basalt, planar reflective rain puddles, bronze fire braziers, rainbow waterfall)*
  - **Cottontail Floating Orchard** *(Sunlit spring meadow, glossy painted-egg monoliths, coiled-brass bouncy clover side pads)*
  - **Valentine Cloud Sanctuary** *(Rose-quartz marble sky temple, gilded winged heart monuments, cloud sea, rising thermal updrafts)*
- **Modernized N64 Smash Physics (`60 Hz` Deterministic Core):**
  - Authentic Smash percentage & weight knockback formula, combo-friendly `0.49x` hitstun, damage-scaled hitstop + dramatic **Critical Finish Kill-Zoom**, `±18°` DI & SDI, 3-frame jumpsquat (**Short Hop** vs **Full Hop**), fast-fall, 6-frame coyote time, 7-frame input buffer, **Shield + 5-frame Perfect Parry**, directional air dodge, grab/throw, and ledge snap/getup.
- **Zero-Setup Remote Online Multiplayer (Share a Link!):**
  - Click **Online Multiplayer (Share Link) → Host New Online Room** to generate a 4-letter holiday room code (e.g. `NOEL`) and copyable invite link (`?room=NOEL`).
  - Friends click the link in any desktop or mobile browser and connect directly over **WebRTC DataChannels** (`reliable: false`) running **60 Hz GGPO-style rollback netcode** (up to 7 frames rollback, 4-frame redundant compact input bitmasks) supporting **2 to 4 players**.
  - Also includes **4P Holiday Brawl vs. AI**, **1v1 Duel vs. AI**, and **Local 2P Same-PC**.

---

## Controls

| Action | P1 Keyboard | P2 Local Keyboard | Gamepad (Xbox / PS / Switch / GC) |
| :--- | :--- | :--- | :--- |
| **Move / Aim / DI** | `A` / `D` / `W` / `S` *(or Arrows solo)* | `←` / `→` / `↑` / `↓` | Left Stick / D-Pad |
| **Jump (Short/Full Hop)** | `Space` or `W` | `↑` or `Numpad 0` / `/` | `X` / `Y` (or Tap Up) |
| **Attack / Tilts / Aerials** | `J` or `Z` | `Numpad 1` or `,` | `A` (Cross / B) |
| **Special Moves (N/S/U/D)** | `K` or `X` | `Numpad 2` or `.` | `B` (Circle / A) |
| **Heavy Smash Attack** | `I` or `Q` *(+ Direction)* | `Numpad 5` or `]` | Right Stick (C-Stick) |
| **Shield / Parry / Air Dodge** | `L`, `Left Shift`, or `C` | `Numpad 3`, `Right Shift`, `;` | `LT` / `RT` |
| **Grab & Throw** | `U` or `V` | `Numpad 4` or `'` | `LB` / `RB` |
| **Cycle Stage Lighting** | `T` | `T` | — |
| **Studio Settings / Pause** | `Esc` | `Esc` | — |

---

## Local Development & Optional Custom Signaling Relay

```bash
# Serve statically (zero build step required)
python -m http.server 4173
# Open http://127.0.0.1:4173

# Run deterministic Smash physics, GGPO rollback, and 100-episode bot tests
node --test tests/smash_engine.test.mjs

# (Optional) Run the zero-dependency WebSocket signaling & relay fallback server
node server/signaling-server.mjs
# Then open ?signal=ws://localhost:8787
```
