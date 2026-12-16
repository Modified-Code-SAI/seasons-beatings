/**
 * Season's Beatings — NeoDark Smash Bros. HUD, Title Screen, Roster/Stage Select,
 * Zero-Config Online Room Lobby (Shareable Link), Offscreen Radar Pips & Settings Drawer.
 */

import { FIGHTERS, FIGHTER_IDS, STAGES, STAGE_IDS, INPUT_BITS } from '../core/contracts.js';

const STORAGE_KEY = 'seasons_beatings_profile_v1';

function loadProfile() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (_) {}
  return { wins: 0, kos: 0, matches: 0, favoriteFighter: 'santa', bestCombo: 0 };
}

function saveProfile(profile) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch (_) {}
}

function pctColor(pct) {
  if (pct < 45) return '#f8fafc';
  if (pct < 85) return '#fbbf24';
  if (pct < 125) return '#f97316';
  return '#ef4444';
}

export function createGameHUD({
  onStartLocalMatch = () => {},
  onHostOnlineRoom = () => {},
  onJoinOnlineRoom = () => {},
  onStartOnlineMatch = () => {},
  onLeaveOnlineRoom = () => {},
  onSelectFighter = () => {},
  onSelectStage = () => {},
  onToggleHazards = () => {},
  onQualityChange = () => {},
  onVolumeChange = () => {},
  onCycleMood = () => {},
  onRematch = () => {},
  onReturnTitle = () => {},
  onTouchBit = () => {},
} = {}) {
  const profile = loadProfile();
  let selectedFighter = profile.favoriteFighter || 'santa';
  let selectedStage = 'north_pole';
  let selectedMode = 'ffa4'; // '1v1', 'ffa4', 'local2p'
  let selectedStocks = 3;
  let hazardsOn = true;
  let prevPcts = [0, 0, 0, 0];

  const style = document.createElement('style');
  style.textContent = `
    .sb-root { position:fixed; inset:0; pointer-events:none; font-family:'Segoe UI',system-ui,-apple-system,sans-serif; color:#f8fafc; user-select:none; z-index:25; }
    .sb-glass { background:rgba(11,16,28,0.82); backdrop-filter:blur(14px); border:1px solid rgba(255,255,255,0.13); border-radius:14px; box-shadow:0 16px 40px rgba(0,0,0,0.45); }
    .sb-top { position:fixed; top:14px; left:18px; right:18px; display:flex; justify-content:space-between; align-items:center; gap:10px; }
    .sb-pill { padding:6px 13px; font-size:11px; font-weight:700; letter-spacing:0.08em; text-transform:uppercase; color:#cbd5e1; display:inline-flex; align-items:center; gap:8px; }
    .sb-pill-btn { pointer-events:auto; cursor:pointer; transition:border-color 0.15s, background 0.15s; }
    .sb-pill-btn:hover { border-color:rgba(251,191,36,0.65); background:rgba(30,41,59,0.92); color:#fff; }

    /* Bottom Smash-Style Percentage Cards (Matches Plate 1 Illustrated Portrait Medallions!) */
    .sb-cards { position:fixed; bottom:14px; left:50%; transform:translateX(-50%); display:flex; gap:16px; align-items:flex-end; }
    .sb-card { position:relative; width:212px; padding:9px 14px 8px 12px; border-radius:14px; overflow:hidden; background:linear-gradient(155deg,rgba(22,30,48,0.94),rgba(10,15,28,0.92)); border:2px solid rgba(255,255,255,0.22); box-shadow:0 12px 28px rgba(0,0,0,0.62), inset 0 1px 0 rgba(255,255,255,0.22); transition:transform 0.08s ease; }
    .sb-card::after { content:''; position:absolute; inset:0; background:linear-gradient(125deg,rgba(255,255,255,0.09) 0%,transparent 45%); pointer-events:none; }
    .sb-card.hit-shake { animation:sbCardShake 0.24s ease; }
    @keyframes sbCardShake { 0%{transform:translate(0,0) scale(1.06);} 25%{transform:translate(-5px,-3px);} 50%{transform:translate(5px,2px);} 75%{transform:translate(-3px,2px);} 100%{transform:translate(0,0) scale(1);} }
    .sb-card-watermark { position:absolute; right:-8px; top:-6px; font-size:66px; opacity:0.09; pointer-events:none; line-height:1; filter:saturate(1.2); }
    .sb-card-top { position:relative; z-index:2; display:flex; align-items:center; justify-content:space-between; gap:10px; }
    .sb-portrait { width:56px; height:56px; border-radius:12px; overflow:hidden; border:2.5px solid #fbbf24; box-shadow:0 4px 14px rgba(0,0,0,0.65), inset 0 0 8px rgba(255,255,255,0.25); flex-shrink:0; background:#0f172a; }
    .sb-portrait img { width:100%; height:100%; object-fit:cover; display:block; }
    .sb-pct { font-size:44px; font-weight:950; line-height:0.95; letter-spacing:-0.04em; font-style:italic; text-shadow:0 4px 12px rgba(0,0,0,0.92), 0 0 16px rgba(0,0,0,0.55); -webkit-text-stroke:1.2px rgba(8,12,22,0.75); }
    .sb-pct small { font-size:21px; font-weight:900; margin-left:1px; }
    .sb-card-foot { position:relative; z-index:2; display:flex; align-items:center; justify-content:space-between; margin-top:6px; padding-top:5px; border-top:1px solid rgba(255,255,255,0.14); }
    .sb-name { font-size:11px; font-weight:900; letter-spacing:0.10em; text-transform:uppercase; color:#f1f5f9; text-shadow:0 1px 4px rgba(0,0,0,0.8); }
    .sb-stocks { display:flex; gap:5px; align-items:center; }
    .sb-pip { width:11px; height:11px; border-radius:50%; background:radial-gradient(circle at 35% 30%,#fef08a,#f59e0b 65%,#b45309); box-shadow:0 0 8px rgba(251,191,36,0.85); border:1px solid rgba(255,255,255,0.45); }
    .sb-pip.lost { background:rgba(148,163,184,0.20); box-shadow:none; border-color:rgba(255,255,255,0.1); }
    .sb-pick-portrait { width:34px; height:34px; border-radius:8px; object-fit:cover; border:1.5px solid rgba(255,255,255,0.35); flex-shrink:0; }

    /* Offscreen Radar Indicators */
    .sb-radar { position:fixed; width:44px; height:44px; border-radius:50%; border:2.5px solid #fff; background:rgba(15,23,42,0.88); display:none; align-items:center; justify-content:center; flex-direction:column; font-size:11px; font-weight:900; box-shadow:0 4px 16px rgba(0,0,0,0.65); transform:translate(-50%,-50%); }

    /* Center Callouts */
    .sb-banner { position:fixed; top:42%; left:50%; transform:translate(-50%,-50%) scale(0.85); font-size:66px; font-weight:950; font-style:italic; letter-spacing:0.05em; text-transform:uppercase; text-shadow:0 8px 30px rgba(0,0,0,0.9), 0 0 28px rgba(245,158,11,0.7); opacity:0; pointer-events:none; transition:opacity 0.16s, transform 0.16s; }
    .sb-banner.show { opacity:1; transform:translate(-50%,-50%) scale(1); }

    /* Overlays */
    .sb-overlay { position:fixed; inset:0; font-family:'Segoe UI',system-ui,-apple-system,sans-serif; color:#f8fafc; background:radial-gradient(circle at 50% 42%, rgba(12,18,34,0.42), rgba(5,8,16,0.88)); display:flex; align-items:center; justify-content:center; pointer-events:auto; z-index:55; padding:18px; }
    .sb-modal { width:min(940px, 95vw); max-height:92vh; overflow-y:auto; padding:26px 28px; }
    .sb-title-kicker { font-size:11px; font-weight:800; letter-spacing:0.22em; text-transform:uppercase; color:#fbbf24; text-align:center; }
    .sb-title-main { font-size:clamp(34px, 5vw, 54px); font-weight:950; font-style:italic; letter-spacing:0.03em; text-align:center; margin:4px 0 6px; background:linear-gradient(180deg,#fff 20%,#fde68a 65%,#f59e0b 100%); -webkit-background-clip:text; -webkit-text-fill-color:transparent; filter:drop-shadow(0 6px 18px rgba(225,29,72,0.45)); }
    .sb-subtitle { text-align:center; font-size:13px; color:#cbd5e1; margin-bottom:20px; }
    .sb-grid-4 { display:grid; grid-template-columns:repeat(auto-fit,minmax(175px,1fr)); gap:12px; margin-bottom:16px; }
    .sb-pick { cursor:pointer; padding:12px; border-radius:12px; border:1.5px solid rgba(255,255,255,0.12); background:rgba(15,23,42,0.78); text-align:left; color:#f8fafc; transition:transform 0.12s, border-color 0.12s, background 0.12s; }
    .sb-pick:hover { transform:translateY(-2px); border-color:rgba(251,191,36,0.55); }
    .sb-pick.active { border-color:#fbbf24; background:rgba(245,158,11,0.16); box-shadow:0 0 0 2px rgba(251,191,36,0.22); }
    .sb-pick-title { font-size:15px; font-weight:800; display:flex; justify-content:space-between; align-items:center; }
    .sb-pick-sub { font-size:11px; color:#94a3b8; margin-top:3px; line-height:1.35; }
    .sb-section-hdr { font-size:11px; font-weight:800; letter-spacing:0.14em; text-transform:uppercase; color:#94a3b8; margin:12px 0 8px; display:flex; justify-content:space-between; align-items:center; }
    .sb-btn-row { display:flex; flex-wrap:wrap; gap:10px; justify-content:center; margin-top:16px; }
    .sb-btn { cursor:pointer; padding:12px 24px; border-radius:999px; border:1.5px solid rgba(251,191,36,0.65); background:linear-gradient(135deg,#f59e0b,#e11d48); color:#fff; font-weight:900; font-size:13px; letter-spacing:0.08em; text-transform:uppercase; box-shadow:0 6px 20px rgba(225,29,72,0.35); transition:transform 0.12s, filter 0.12s; }
    .sb-btn:hover { transform:scale(1.035); filter:brightness(1.08); }
    .sb-btn-sec { background:rgba(30,41,59,0.9); border-color:rgba(148,163,184,0.35); color:#e2e8f0; box-shadow:none; }
    .sb-btn-sec:hover { border-color:#38bdf8; color:#fff; }
    .sb-btn-green { background:linear-gradient(135deg,#10b981,#059669); border-color:rgba(52,211,153,0.7); box-shadow:0 6px 20px rgba(16,185,129,0.3); }
    .sb-input { padding:10px 14px; border-radius:10px; border:1.5px solid rgba(255,255,255,0.18); background:rgba(9,13,24,0.9); color:#fff; font-size:14px; font-weight:700; letter-spacing:0.12em; text-transform:uppercase; width:145px; text-align:center; }
    .sb-controls-strip { margin-top:14px; padding:10px 14px; border-radius:10px; background:rgba(15,23,42,0.66); border:1px solid rgba(255,255,255,0.08); font-size:11.5px; color:#cbd5e1; display:flex; flex-wrap:wrap; justify-content:space-between; gap:8px; }
    .sb-dmg-pop { position:fixed; pointer-events:none; font-weight:950; font-style:italic; text-shadow:0 3px 10px rgba(0,0,0,0.92); transform:translate(-50%,-50%); animation:sbPop 0.72s ease-out forwards; z-index:30; }
    @keyframes sbPop { 0%{opacity:1;transform:translate(-50%,-50%) scale(1.25);} 100%{opacity:0;transform:translate(-50%,-130%) scale(0.88);} }
    .sb-kill-flash { position:fixed; inset:0; pointer-events:none; background:radial-gradient(circle, rgba(255,255,255,0.0) 35%, rgba(225,29,72,0.55) 100%); opacity:0; transition:opacity 0.08s; z-index:22; }
    .sb-kill-flash.active { opacity:1; }

    /* Mobile Touch Controls (auto-shown <= 720px during live matches) */
    .sb-touch-pad { display:none; position:fixed; left:0; right:0; bottom:94px; padding:0 12px; justify-content:space-between; align-items:flex-end; pointer-events:none; z-index:28; }
    .sb-touch-cluster { display:grid; gap:7px; pointer-events:auto; }
    .sb-touch-dpad { grid-template-columns:repeat(3,44px); grid-template-rows:repeat(2,44px); }
    .sb-touch-acts { grid-template-columns:repeat(2,50px); grid-template-rows:repeat(2,50px); }
    .sb-tbtn { border-radius:50%; border:1.5px solid rgba(255,255,255,0.28); background:rgba(15,23,42,0.72); backdrop-filter:blur(8px); color:#f8fafc; font-weight:900; font-size:11px; letter-spacing:0.04em; display:flex; align-items:center; justify-content:center; touch-action:none; user-select:none; box-shadow:0 4px 12px rgba(0,0,0,0.45); }
    .sb-tbtn:active, .sb-tbtn.down { background:rgba(245,158,11,0.55); border-color:#fbbf24; transform:scale(0.94); }
    .sb-tbtn-atk { border-color:rgba(225,29,72,0.75); }
    .sb-tbtn-spc { border-color:rgba(56,189,248,0.75); }
    .sb-tbtn-smh { border-color:rgba(251,191,36,0.75); }

    /* Responsive Mobile & Narrow Portrait Viewport Rules (390x844+) */
    @media (max-width: 720px) {
      .sb-touch-pad.live-mobile { display:flex; }
      .sb-top { top:8px; left:8px; right:8px; gap:4px; }
      .sb-pill { padding:4px 8px; font-size:9px; letter-spacing:0.05em; }
      .sb-cards { width:96vw; bottom:8px; gap:6px; justify-content:center; }
      .sb-card { flex:1 1 0; min-width:0; width:auto; padding:5px 6px 4px; border-radius:10px; }
      .sb-card-top { gap:4px; }
      .sb-portrait { width:28px; height:28px; border-radius:7px; border-width:1.5px; }
      .sb-pct { font-size:21px; }
      .sb-pct small { font-size:11px; }
      .sb-card-foot { margin-top:4px; padding-top:3px; flex-direction:column; align-items:flex-start; gap:3px; }
      .sb-name { font-size:8.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:100%; }
      .sb-name-desktop { display:none; }
      .sb-name-mobile { display:inline !important; }
      .sb-pip { width:7px; height:7px; }
      .sb-pick-portrait { width:24px; height:24px; }
      .sb-banner { font-size:34px; }
      .sb-overlay { padding:10px; align-items:flex-start; padding-top:14px; }
      .sb-modal { width:96vw; max-height:94vh; padding:14px 14px; }
      .sb-title-kicker { font-size:9px; letter-spacing:0.12em; }
      .sb-title-main { font-size:28px; margin:2px 0 4px; }
      .sb-subtitle { font-size:11px; margin-bottom:10px; }
      .sb-section-hdr { font-size:10px; margin:8px 0 5px; }
      .sb-grid-4 { grid-template-columns:repeat(2, 1fr); gap:6px; margin-bottom:8px; }
      .sb-pick { padding:7px 9px; border-radius:9px; }
      .sb-pick-title { font-size:12px; }
      .sb-pick-sub { display:none; }
      .sb-btn-row { gap:6px; margin-top:10px; }
      .sb-btn { padding:9px 13px; font-size:11px; }
      .sb-controls-strip { display:none; }
    }
  `;
  document.head.appendChild(style);

  const root = document.createElement('div');
  root.className = 'sb-root';
  root.innerHTML = `
    <div class="sb-kill-flash" id="sb-kill-flash"></div>
    <div class="sb-top">
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <div class="sb-glass sb-pill" id="sb-stage-pill">NORTH POLE ROOFTOP</div>
        <div class="sb-glass sb-pill" id="sb-net-pill" style="display:none;">ONLINE · P2P</div>
        <div class="sb-glass sb-pill sb-pill-btn" id="sb-mood-btn" title="Press T to cycle stage lighting">T · LIGHTING</div>
      </div>
      <div style="display:flex;gap:8px;align-items:center;">
        <div class="sb-glass sb-pill" id="sb-pad-pill" style="display:none;">🎮 GAMEPAD</div>
        <div class="sb-glass sb-pill sb-pill-btn" id="sb-perf-btn" title="Click or press Esc for Settings">60 FPS · AUTO</div>
      </div>
    </div>
    <div class="sb-banner" id="sb-banner">BRAWL!</div>
    <div class="sb-touch-pad" id="sb-touch-pad" aria-label="Touch Controls">
      <div class="sb-touch-cluster sb-touch-dpad">
        <div></div>
        <button class="sb-tbtn" data-tbit="${INPUT_BITS.JUMP}">▲</button>
        <div></div>
        <button class="sb-tbtn" data-tbit="${INPUT_BITS.LEFT}">◀</button>
        <button class="sb-tbtn" data-tbit="${INPUT_BITS.DOWN}">▼</button>
        <button class="sb-tbtn" data-tbit="${INPUT_BITS.RIGHT}">▶</button>
      </div>
      <div class="sb-touch-cluster sb-touch-acts">
        <button class="sb-tbtn sb-tbtn-atk" data-tbit="${INPUT_BITS.ATTACK}">ATK</button>
        <button class="sb-tbtn sb-tbtn-spc" data-tbit="${INPUT_BITS.SPECIAL}">SPC</button>
        <button class="sb-tbtn sb-tbtn-smh" data-tbit="${INPUT_BITS.SMASH}">SMH</button>
        <button class="sb-tbtn" data-tbit="${INPUT_BITS.SHIELD}">SHD</button>
      </div>
    </div>
    <div class="sb-cards" id="sb-cards"></div>
    <div id="sb-radars"></div>
  `;
  document.body.appendChild(root);

  // Wire responsive mobile virtual touch buttons directly into InputController bitmask!
  const touchPadEl = root.querySelector('#sb-touch-pad');
  touchPadEl.querySelectorAll('.sb-tbtn').forEach((btn) => {
    const bit = Number(btn.dataset.tbit || 0);
    const press = (e) => { e.preventDefault(); btn.classList.add('down'); onTouchBit(bit, true); };
    const release = (e) => { e.preventDefault(); btn.classList.remove('down'); onTouchBit(bit, false); };
    btn.addEventListener('pointerdown', press, { passive: false });
    btn.addEventListener('pointerup', release, { passive: false });
    btn.addEventListener('pointercancel', release, { passive: false });
    btn.addEventListener('pointerleave', release, { passive: false });
  });

  // Create 4 radar pips
  const radarEls = [];
  const radarHost = root.querySelector('#sb-radars');
  for (let i = 0; i < 4; i++) {
    const el = document.createElement('div');
    el.className = 'sb-radar';
    radarHost.appendChild(el);
    radarEls.push(el);
  }

  // Title & Fighter/Stage Select Overlay
  const titleOverlay = document.createElement('div');
  titleOverlay.className = 'sb-overlay';
  const icons = { santa: '❄', bunny: '🥚', leprechaun: '☘', cupid: '♥' };
  const portraits = {
    santa: './assets/ui/portrait_santa.jpg',
    bunny: './assets/ui/portrait_bunny.jpg',
    leprechaun: './assets/ui/portrait_leprechaun.jpg',
    cupid: './assets/ui/portrait_cupid.jpg',
  };
  titleOverlay.innerHTML = `
    <div class="sb-glass sb-modal">
      <div class="sb-title-kicker">MODERNIZED N64 SMASH PLATFORM FIGHTER · 60 HZ ROLLBACK ONLINE PVP</div>
      <div class="sb-title-main">SEASON'S BEATINGS</div>
      <div class="sb-subtitle" id="sb-profile-line">
        Mastery Record: <b>${profile.wins}</b> Wins · <b>${profile.kos}</b> Star KOs · <b>${profile.matches}</b> Matches
      </div>

      <div class="sb-section-hdr">
        <span>1. Choose Your Holiday Fighter</span>
        <span style="color:#fbbf24;">4 Archetypes · Full Smash Movesets</span>
      </div>
      <div class="sb-grid-4" id="sb-fighter-grid">
        ${FIGHTER_IDS.map((fid) => {
          const f = FIGHTERS[fid];
          return `
            <button class="sb-pick ${fid === selectedFighter ? 'active' : ''}" data-fid="${fid}">
              <div class="sb-pick-title" style="gap:8px;justify-content:flex-start;">
                <img class="sb-pick-portrait" src="${portraits[fid]}" alt="${f.name}" style="border-color:${f.accentHex};" />
                <span style="flex:1;">${f.name}</span>
                <span style="width:9px;height:9px;border-radius:50%;background:${f.accentHex};"></span>
              </div>
              <div class="sb-pick-sub">${f.title} · Wt ${f.weight}</div>
            </button>`;
        }).join('')}
      </div>

      <div class="sb-section-hdr">
        <span>2. Choose Holiday Arena</span>
        <label style="cursor:pointer;display:flex;align-items:center;gap:6px;color:#e2e8f0;font-size:11px;">
          <input type="checkbox" id="sb-hazards-chk" ${hazardsOn ? 'checked' : ''} /> Stage Hazards ON
        </label>
      </div>
      <div class="sb-grid-4" id="sb-stage-grid">
        ${STAGE_IDS.map((sid) => {
          const s = STAGES[sid];
          return `
            <button class="sb-pick ${sid === selectedStage ? 'active' : ''}" data-sid="${sid}">
              <div class="sb-pick-title"><span>${s.name.split(' ')[0]} ${s.name.split(' ')[1] || ''}</span></div>
              <div class="sb-pick-sub">${s.description}</div>
            </button>`;
        }).join('')}
      </div>

      <div class="sb-btn-row">
        <button class="sb-btn" id="sb-btn-ffa4">⚔️ 4P Holiday Brawl (vs AI)</button>
        <button class="sb-btn sb-btn-sec" id="sb-btn-1v1">🥊 1v1 Duel (vs AI)</button>
        <button class="sb-btn sb-btn-sec" id="sb-btn-local2p">👥 Local 2P (Same PC)</button>
        <button class="sb-btn sb-btn-green" id="sb-btn-online">🌐 Online Multiplayer (Share Link)</button>
      </div>

      <div class="sb-controls-strip">
        <span><b>P1 Keyboard:</b> WASD Move · Space/W Jump · J Attack · K Special · I Smash · L/Shift Shield · U Grab</span>
        <span><b>Gamepad Ready:</b> Left Stick · A Attack · B Special · X/Y Jump · LT/RT Shield · Right Stick C-Smash</span>
      </div>
    </div>
  `;
  document.body.appendChild(titleOverlay);

  // Online Room Lobby Overlay (Shareable GitHub Pages Link!)
  const onlineOverlay = document.createElement('div');
  onlineOverlay.className = 'sb-overlay';
  onlineOverlay.style.display = 'none';
  onlineOverlay.innerHTML = `
    <div class="sb-glass sb-modal" style="max-width:640px;">
      <div class="sb-title-kicker">WEBRTC ROLLBACK ONLINE PVP · GITHUB PAGES ZERO-CONFIG</div>
      <div style="font-size:28px;font-weight:950;text-align:center;margin:6px 0 12px;">ONLINE HOLIDAY ROOM</div>
      <div id="sb-online-entry">
        <div style="text-align:center;color:#cbd5e1;font-size:13px;line-height:1.5;margin-bottom:18px;">
          Host a room to get a <b>shareable invite link</b> your remote friends can click in any browser—no accounts or downloads required. Uses direct UDP-like WebRTC DataChannels with 60 Hz GGPO rollback netcode.
        </div>
        <div class="sb-btn-row">
          <button class="sb-btn sb-btn-green" id="sb-host-room-btn">✨ Host New Online Room</button>
        </div>
        <div style="display:flex;align-items:center;justify-content:center;gap:10px;margin-top:18px;">
          <input id="sb-join-code" class="sb-input" maxlength="8" placeholder="ROOM CODE" />
          <button class="sb-btn sb-btn-sec" id="sb-join-room-btn">Join Room</button>
        </div>
      </div>

      <div id="sb-online-lobby" style="display:none;">
        <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 16px;border-radius:12px;background:rgba(16,185,129,0.14);border:1px solid rgba(52,211,153,0.4);margin-bottom:14px;gap:10px;flex-wrap:wrap;">
          <div>
            <div style="font-size:11px;color:#6ee7b7;font-weight:800;letter-spacing:0.1em;">ROOM CODE</div>
            <div id="sb-room-code-display" style="font-size:28px;font-weight:950;letter-spacing:0.16em;">NOEL</div>
          </div>
          <button class="sb-btn sb-btn-green" id="sb-copy-link-btn" style="padding:10px 18px;font-size:12px;">🔗 Copy Invite Link</button>
        </div>
        <div id="sb-online-status" style="font-size:12.5px;color:#fde68a;margin-bottom:12px;text-align:center;">Connecting signaling broker...</div>
        <div id="sb-lobby-players" style="display:grid;gap:8px;margin-bottom:16px;"></div>
        <div class="sb-btn-row">
          <button class="sb-btn" id="sb-online-start-btn" style="display:none;">⚔️ Start Online Match</button>
          <button class="sb-btn sb-btn-sec" id="sb-online-leave-btn">Leave Room</button>
        </div>
      </div>

      <div class="sb-btn-row" id="sb-online-back-row">
        <button class="sb-btn sb-btn-sec" id="sb-online-back-btn">← Back to Main Menu</button>
      </div>
    </div>
  `;
  document.body.appendChild(onlineOverlay);

  // Victory Overlay
  const victoryOverlay = document.createElement('div');
  victoryOverlay.className = 'sb-overlay';
  victoryOverlay.style.display = 'none';
  victoryOverlay.innerHTML = `
    <div class="sb-glass sb-modal" style="max-width:520px;text-align:center;">
      <div class="sb-title-kicker">MATCH COMPLETE</div>
      <div id="sb-victory-title" style="font-size:40px;font-weight:950;font-style:italic;margin:8px 0;color:#fbbf24;">ST. NICK WINS!</div>
      <div id="sb-victory-stats" style="font-size:13px;color:#cbd5e1;margin-bottom:20px;line-height:1.6;"></div>
      <div class="sb-btn-row">
        <button class="sb-btn" id="sb-rematch-btn">🔄 Instant Rematch</button>
        <button class="sb-btn sb-btn-sec" id="sb-menu-btn">🏠 Fighter / Stage Select</button>
      </div>
    </div>
  `;
  document.body.appendChild(victoryOverlay);

  // Esc Pause & Settings Overlay
  const settingsOverlay = document.createElement('div');
  settingsOverlay.className = 'sb-overlay';
  settingsOverlay.style.display = 'none';
  settingsOverlay.innerHTML = `
    <div class="sb-glass sb-modal" style="max-width:400px;">
      <div style="font-size:20px;font-weight:900;margin-bottom:14px;">STUDIO SETTINGS</div>
      <label style="display:block;font-size:12px;color:#cbd5e1;margin-bottom:6px;">Graphics Quality Governor</label>
      <select id="sb-qual-sel" style="width:100%;padding:9px;border-radius:8px;background:#0f172a;color:#f8fafc;border:1px solid rgba(255,255,255,0.18);margin-bottom:14px;">
        <option value="auto">Auto (Locked 60 FPS Governor)</option>
        <option value="ultra">Ultra (HiDPI + SAO + Bloom)</option>
        <option value="high">High (HiDPI + Bloom)</option>
        <option value="balanced">Balanced (1.35x DPR + Bloom)</option>
        <option value="performance">Performance (1.0x Fast)</option>
      </select>
      <label style="display:block;font-size:12px;color:#cbd5e1;margin-bottom:6px;">Master Audio Volume</label>
      <input id="sb-vol-rng" type="range" min="0" max="100" value="85" style="width:100%;margin-bottom:18px;" />
      <div class="sb-btn-row" style="justify-content:flex-end;">
        <button class="sb-btn sb-btn-sec" id="sb-set-menu-btn">Main Menu</button>
        <button class="sb-btn" id="sb-set-resume-btn">Resume</button>
      </div>
    </div>
  `;
  document.body.appendChild(settingsOverlay);

  // Wire Fighter & Stage selection buttons
  titleOverlay.querySelectorAll('#sb-fighter-grid .sb-pick').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedFighter = btn.dataset.fid;
      titleOverlay.querySelectorAll('#sb-fighter-grid .sb-pick').forEach((b) => b.classList.toggle('active', b === btn));
      profile.favoriteFighter = selectedFighter;
      saveProfile(profile);
      onSelectFighter(selectedFighter);
    });
  });

  titleOverlay.querySelectorAll('#sb-stage-grid .sb-pick').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedStage = btn.dataset.sid;
      titleOverlay.querySelectorAll('#sb-stage-grid .sb-pick').forEach((b) => b.classList.toggle('active', b === btn));
      onSelectStage(selectedStage);
    });
  });

  titleOverlay.querySelector('#sb-hazards-chk').addEventListener('change', (e) => {
    hazardsOn = e.target.checked;
    onToggleHazards(hazardsOn);
  });

  const launchLocal = (mode) => {
    selectedMode = mode;
    titleOverlay.style.display = 'none';
    victoryOverlay.style.display = 'none';
    onStartLocalMatch({ mode, fighterId: selectedFighter, stageId: selectedStage, stocks: selectedStocks, hazardsOn });
  };

  titleOverlay.querySelector('#sb-btn-ffa4').addEventListener('click', () => launchLocal('ffa4'));
  titleOverlay.querySelector('#sb-btn-1v1').addEventListener('click', () => launchLocal('1v1'));
  titleOverlay.querySelector('#sb-btn-local2p').addEventListener('click', () => launchLocal('local2p'));
  titleOverlay.querySelector('#sb-btn-online').addEventListener('click', () => {
    titleOverlay.style.display = 'none';
    onlineOverlay.style.display = 'flex';
  });

  // Wire Online Room UI
  let currentInviteUrl = '';
  onlineOverlay.querySelector('#sb-host-room-btn').addEventListener('click', () => {
    onHostOnlineRoom({ fighterId: selectedFighter, stageId: selectedStage, hazardsOn });
  });
  onlineOverlay.querySelector('#sb-join-room-btn').addEventListener('click', () => {
    const code = (onlineOverlay.querySelector('#sb-join-code').value || '').trim().toUpperCase();
    if (code.length >= 2) {
      onJoinOnlineRoom({ roomCode: code, fighterId: selectedFighter });
    }
  });
  onlineOverlay.querySelector('#sb-copy-link-btn').addEventListener('click', async () => {
    if (!currentInviteUrl) return;
    try {
      await navigator.clipboard.writeText(currentInviteUrl);
      const b = onlineOverlay.querySelector('#sb-copy-link-btn');
      b.textContent = '✅ Link Copied!';
      setTimeout(() => { b.textContent = '🔗 Copy Invite Link'; }, 1800);
    } catch (_) {
      window.prompt('Copy this invite link for your friends:', currentInviteUrl);
    }
  });
  onlineOverlay.querySelector('#sb-online-start-btn').addEventListener('click', () => {
    onlineOverlay.style.display = 'none';
    onStartOnlineMatch({ stageId: selectedStage, hazardsOn, stocks: selectedStocks });
  });
  onlineOverlay.querySelector('#sb-online-leave-btn').addEventListener('click', () => {
    onLeaveOnlineRoom();
    onlineOverlay.querySelector('#sb-online-entry').style.display = 'block';
    onlineOverlay.querySelector('#sb-online-lobby').style.display = 'none';
    onlineOverlay.querySelector('#sb-online-back-row').style.display = 'flex';
  });
  onlineOverlay.querySelector('#sb-online-back-btn').addEventListener('click', () => {
    onlineOverlay.style.display = 'none';
    titleOverlay.style.display = 'flex';
  });

  // Victory & Settings buttons
  victoryOverlay.querySelector('#sb-rematch-btn').addEventListener('click', () => {
    victoryOverlay.style.display = 'none';
    onRematch();
  });
  victoryOverlay.querySelector('#sb-menu-btn').addEventListener('click', () => {
    victoryOverlay.style.display = 'none';
    titleOverlay.style.display = 'flex';
    onReturnTitle();
  });

  const toggleSettings = () => {
    if (titleOverlay.style.display !== 'none') return;
    settingsOverlay.style.display = settingsOverlay.style.display === 'none' ? 'flex' : 'none';
  };
  root.querySelector('#sb-perf-btn').addEventListener('click', toggleSettings);
  root.querySelector('#sb-mood-btn').addEventListener('click', onCycleMood);
  settingsOverlay.querySelector('#sb-set-resume-btn').addEventListener('click', toggleSettings);
  settingsOverlay.querySelector('#sb-set-menu-btn').addEventListener('click', () => {
    settingsOverlay.style.display = 'none';
    titleOverlay.style.display = 'flex';
    onReturnTitle();
  });
  settingsOverlay.querySelector('#sb-qual-sel').addEventListener('change', (e) => onQualityChange(e.target.value));
  settingsOverlay.querySelector('#sb-vol-rng').addEventListener('input', (e) => onVolumeChange(Number(e.target.value) / 100));

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') toggleSettings();
  });

  let bannerTimer = null;
  function showBanner(text, durationMs = 1100, color = '#fbbf24') {
    const el = root.querySelector('#sb-banner');
    el.textContent = text;
    el.style.color = color;
    el.classList.add('show');
    if (bannerTimer) clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => el.classList.remove('show'), durationMs);
  }

  function renderCards(simState) {
    const host = root.querySelector('#sb-cards');
    const fighters = simState.fighters || [];
    const rosterSig = fighters.map((f) => `${f.slot}:${f.fighterId}:${f.isBot ? 'B' : 'H'}`).join('|');
    if (host.dataset.rosterSig !== rosterSig) {
      host.dataset.rosterSig = rosterSig;
      host.innerHTML = fighters.map((f) => {
        const def = FIGHTERS[f.fighterId] || FIGHTERS.santa;
        const pSrc = portraits[f.fighterId] || portraits.santa;
        return `
          <div class="sb-card" id="sb-card-${f.slot}" style="border-color:${def.accentHex}cc;box-shadow:0 10px 26px rgba(0,0,0,0.62), inset 0 0 18px ${def.accentHex}28;">
            <div class="sb-card-watermark" style="color:${def.accentHex};">${icons[f.fighterId] || '★'}</div>
            <div class="sb-card-top">
              <div class="sb-portrait" style="border-color:${def.accentHex};">
                <img src="${pSrc}" alt="${def.name}" />
              </div>
              <div class="sb-pct" id="sb-pct-${f.slot}">0<small>%</small></div>
            </div>
            <div class="sb-card-foot">
              <span class="sb-name">
                <span class="sb-name-desktop">${def.shortName} ${f.isBot ? '· CPU' : `· P${f.slot + 1}`}</span>
                <span class="sb-name-mobile" style="display:none;">${({ santa: 'SANTA', bunny: 'HOPPER', leprechaun: 'FINN', cupid: 'EROS' }[f.fighterId] || def.shortName)} ${f.isBot ? 'CPU' : `P${f.slot + 1}`}</span>
              </span>
              <div class="sb-stocks" id="sb-stocks-${f.slot}"></div>
            </div>
          </div>`;
      }).join('');
    }

    for (const f of fighters) {
      const pctEl = root.querySelector(`#sb-pct-${f.slot}`);
      const cardEl = root.querySelector(`#sb-card-${f.slot}`);
      const stocksEl = root.querySelector(`#sb-stocks-${f.slot}`);
      if (!pctEl || !cardEl || !stocksEl) continue;

      const rounded = Math.round(f.percent || 0);
      pctEl.innerHTML = `${rounded}<small>%</small>`;
      pctEl.style.color = pctColor(rounded);

      if (rounded > (prevPcts[f.slot] || 0) + 1) {
        cardEl.classList.remove('hit-shake');
        void cardEl.offsetWidth;
        cardEl.classList.add('hit-shake');
      }
      prevPcts[f.slot] = rounded;

      const maxS = simState.stocksPerFighter || simState.maxStocks || 3;
      let pipsHtml = '';
      if (maxS > 5) {
        const label = maxS >= 50 ? '∞' : `${f.stocks}`;
        pipsHtml = `<span class="sb-pip"></span><span style="font-size:11px;font-weight:900;color:#fbbf24;line-height:1;">×${label}</span>`;
      } else {
        for (let s = 0; s < maxS; s++) {
          pipsHtml += `<span class="sb-pip ${s < f.stocks ? '' : 'lost'}"></span>`;
        }
      }
      stocksEl.innerHTML = pipsHtml;
      cardEl.style.opacity = f.stocks > 0 ? '1' : '0.45';
    }
  }

  function updateOffscreenRadars(simState, camera) {
    if (!simState || !camera) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (let i = 0; i < 4; i++) {
      const el = radarEls[i];
      const f = simState.fighters[i];
      if (!f || f.stocks <= 0 || f.respawnTimer > 0) {
        el.style.display = 'none';
        continue;
      }
      const p = { x: f.x, y: f.y + 0.9, z: 0 };
      const v = camera.position ? null : null;
      // Project via camera matrices
      const proj = camera.projectionMatrix.elements;
      const mv = camera.matrixWorldInverse.elements;
      const vx = mv[0] * p.x + mv[4] * p.y + mv[8] * p.z + mv[12];
      const vy = mv[1] * p.x + mv[5] * p.y + mv[9] * p.z + mv[13];
      const vz = mv[2] * p.x + mv[6] * p.y + mv[10] * p.z + mv[14];
      const cw = proj[3] * vx + proj[7] * vy + proj[11] * vz + proj[15];
      if (Math.abs(cw) < 1e-4) { el.style.display = 'none'; continue; }
      const ndcX = (proj[0] * vx + proj[4] * vy + proj[8] * vz + proj[12]) / cw;
      const ndcY = (proj[1] * vx + proj[5] * vy + proj[9] * vz + proj[13]) / cw;

      if (Math.abs(ndcX) <= 1.02 && Math.abs(ndcY) <= 1.02) {
        el.style.display = 'none';
      } else {
        const def = FIGHTERS[f.fighterId] || FIGHTERS.santa;
        const sx = Math.max(36, Math.min(w - 36, (ndcX * 0.5 + 0.5) * w));
        const sy = Math.max(66, Math.min(h - 115, (-ndcY * 0.5 + 0.5) * h));
        el.style.display = 'flex';
        el.style.left = `${sx}px`;
        el.style.top = `${sy}px`;
        el.style.borderColor = def.accentHex;
        el.innerHTML = `<span>${icons[f.fighterId] || '★'}</span><span style="font-size:9px;color:${pctColor(f.percent)}">${Math.round(f.percent)}%</span>`;
      }
    }
  }

  return {
    getSelections: () => ({ fighterId: selectedFighter, stageId: selectedStage, mode: selectedMode, stocks: selectedStocks, hazardsOn }),
    hideAllMenus() {
      titleOverlay.style.display = 'none';
      onlineOverlay.style.display = 'none';
      victoryOverlay.style.display = 'none';
      settingsOverlay.style.display = 'none';
    },
    showTitle() {
      titleOverlay.style.display = 'flex';
      onlineOverlay.style.display = 'none';
      victoryOverlay.style.display = 'none';
    },
    showOnlineLobby({ roomCode, inviteUrl, isHost, statusText, players }) {
      titleOverlay.style.display = 'none';
      onlineOverlay.style.display = 'flex';
      onlineOverlay.querySelector('#sb-online-entry').style.display = 'none';
      onlineOverlay.querySelector('#sb-online-lobby').style.display = 'block';
      onlineOverlay.querySelector('#sb-online-back-row').style.display = 'none';
      onlineOverlay.querySelector('#sb-room-code-display').textContent = roomCode;
      currentInviteUrl = inviteUrl;
      onlineOverlay.querySelector('#sb-online-status').textContent = statusText;
      onlineOverlay.querySelector('#sb-online-start-btn').style.display = isHost ? 'inline-flex' : 'none';
      const list = onlineOverlay.querySelector('#sb-lobby-players');
      list.innerHTML = (players || []).map((pl, i) => `
        <div style="display:flex;justify-content:space-between;padding:9px 14px;border-radius:10px;background:rgba(15,23,42,0.85);border:1px solid rgba(255,255,255,0.1);font-size:13px;">
          <span><b>P${i + 1}</b> · ${pl.name || 'Player'} (${FIGHTERS[pl.fighterId]?.name || pl.fighterId})</span>
          <span style="color:#34d399;font-weight:700;">${pl.ready ? 'READY' : 'CONNECTED'}</span>
        </div>
      `).join('');
    },
    setOnlineBadge(visible, text = '') {
      const el = root.querySelector('#sb-net-pill');
      el.style.display = visible ? 'inline-flex' : 'none';
      if (text) el.textContent = text;
    },
    setStageLabel(name, moodLabel = '') {
      root.querySelector('#sb-stage-pill').textContent = name.toUpperCase();
      if (moodLabel) root.querySelector('#sb-mood-btn').textContent = `T · ${moodLabel.replaceAll('_', ' ').toUpperCase()}`;
    },
    setTouchControlsVisible(visible) {
      touchPadEl.classList.toggle('live-mobile', Boolean(visible));
    },
    setPerfBadge(fps, tierName, gamepadCount = 0) {
      root.querySelector('#sb-perf-btn').textContent = `${fps} FPS · ${String(tierName).toUpperCase()}`;
      const gp = root.querySelector('#sb-pad-pill');
      gp.style.display = gamepadCount > 0 ? 'inline-flex' : 'none';
      if (gamepadCount > 0) gp.textContent = `🎮 ${gamepadCount} PAD`;
    },
    updateMatchHUD(simState, camera) {
      if (!simState) return;
      renderCards(simState);
      updateOffscreenRadars(simState, camera);
    },
    showBanner,
    flashKillZoom(durationMs = 280) {
      const el = root.querySelector('#sb-kill-flash');
      el.classList.add('active');
      setTimeout(() => el.classList.remove('active'), durationMs);
    },
    spawnDamagePop(screenX, screenY, text, isCrit = false) {
      const el = document.createElement('div');
      el.className = 'sb-dmg-pop';
      el.style.left = `${screenX}px`;
      el.style.top = `${screenY}px`;
      el.style.fontSize = isCrit ? '26px' : '17px';
      el.style.color = isCrit ? '#fbbf24' : '#f8fafc';
      el.textContent = text;
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 740);
    },
    showVictory(simState) {
      const winner = simState.fighters.find((f) => f.slot === simState.winnerSlot) || simState.fighters[0];
      const def = FIGHTERS[winner?.fighterId] || FIGHTERS.santa;
      victoryOverlay.querySelector('#sb-victory-title').textContent = `${def.name.toUpperCase()} WINS!`;
      victoryOverlay.querySelector('#sb-victory-title').style.color = def.accentHex;
      victoryOverlay.querySelector('#sb-victory-stats').innerHTML = simState.fighters.map((f) => {
        const fd = FIGHTERS[f.fighterId];
        return `<div><b>${fd.name}</b> (${f.isBot ? 'CPU' : `P${f.slot + 1}`}) — KOs: <b>${f.kos || 0}</b> · Damage Dealt: <b>${Math.round(f.damageDealt || 0)}%</b></div>`;
      }).join('');
      victoryOverlay.style.display = 'flex';

      // Persist cross-session mastery profile
      profile.matches += 1;
      const p1 = simState.fighters[0];
      if (p1) {
        profile.kos += p1.kos || 0;
        if (simState.winnerSlot === 0) profile.wins += 1;
      }
      saveProfile(profile);
      const pLine = titleOverlay.querySelector('#sb-profile-line');
      if (pLine) {
        pLine.innerHTML = `Mastery Record: <b>${profile.wins}</b> Wins · <b>${profile.kos}</b> Star KOs · <b>${profile.matches}</b> Matches`;
      }
    },
  };
}
