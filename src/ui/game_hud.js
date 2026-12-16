/**
 * Season's Beatings — Full-Bleed Key-Art Title Screen, Fighter/Arena Select,
 * Pop-Out Illustrated Bust Smash HUD, Floating Overhead P1/CPU Tags,
 * Chargeable Holiday Ultimate Meter, Online Room Lobby & Mobile Touch Controls.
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
  if (pct < 45) return '#ffffff';
  if (pct < 85) return '#fde047';
  if (pct < 125) return '#fb923c';
  return '#f43f5e';
}

const SLOT_TAG_COLORS = ['#38bdf8', '#f43f5e', '#10b981', '#f472b6'];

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
  let selectedMode = 'ffa4';
  let selectedStocks = 3;
  let hazardsOn = true;
  let muted = false;
  let prevPcts = [0, 0, 0, 0];

  const icons = { santa: '❄', bunny: '🥚', leprechaun: '☘', cupid: '♥' };
  const busts = {
    santa: './assets/ui/bust_santa.webp',
    bunny: './assets/ui/bust_bunny.webp',
    leprechaun: './assets/ui/bust_leprechaun.webp',
    cupid: './assets/ui/bust_cupid.webp',
  };
  const stageThumbs = {
    north_pole: './assets/backdrops/north_pole.jpg',
    emerald_cliffs: './assets/backdrops/emerald_cliffs.jpg',
    cottontail_orchard: './assets/backdrops/cottontail_orchard.jpg',
    valentine_sanctuary: './assets/backdrops/valentine_sanctuary.jpg',
  };

  const style = document.createElement('style');
  style.textContent = `
    .sb-root { position:fixed; inset:0; pointer-events:none; font-family:'Segoe UI',system-ui,-apple-system,sans-serif; color:#f8fafc; user-select:none; z-index:25; }
    .sb-glass { background:rgba(10,16,32,0.84); backdrop-filter:blur(12px); border:1.5px solid rgba(255,255,255,0.16); border-radius:14px; box-shadow:0 16px 40px rgba(0,0,0,0.52); }

    /* Top Arcade HUD Bar (Stage/Mood Left · Match Timer Center · FPS + Pause Right) */
    .sb-top { position:fixed; top:12px; left:16px; right:16px; display:flex; justify-content:space-between; align-items:center; gap:10px; }
    .sb-pill { padding:6px 13px; font-size:11px; font-weight:800; letter-spacing:0.08em; text-transform:uppercase; color:#e2e8f0; display:inline-flex; align-items:center; gap:7px; border-radius:999px; }
    .sb-pill-btn { pointer-events:auto; cursor:pointer; transition:border-color 0.15s, background 0.15s, transform 0.12s; }
    .sb-pill-btn:hover { border-color:#fbbf24; background:rgba(30,41,59,0.95); color:#fff; transform:translateY(-1px); }
    .sb-timer-pill { position:fixed; top:12px; left:50%; transform:translateX(-50%); padding:6px 18px; border-radius:999px; font-size:16px; font-weight:950; font-style:italic; letter-spacing:0.06em; color:#fff; background:rgba(10,17,36,0.88); border:2px solid rgba(148,163,184,0.45); box-shadow:0 8px 22px rgba(0,0,0,0.55); display:none; align-items:center; gap:6px; z-index:26; }
    .sb-pause-circle { pointer-events:auto; cursor:pointer; width:36px; height:36px; border-radius:50%; border:2px solid rgba(255,255,255,0.28); background:rgba(10,17,36,0.88); color:#fff; font-size:14px; font-weight:900; display:inline-flex; align-items:center; justify-content:center; box-shadow:0 6px 18px rgba(0,0,0,0.5); transition:transform 0.12s, border-color 0.15s; }
    .sb-pause-circle:hover { transform:scale(1.08); border-color:#fbbf24; }

    /* World-Projected Floating Overhead P1 / CPU Markers */
    .sb-tag { position:fixed; pointer-events:none; display:none; padding:2px 8px; border-radius:6px; font-size:11px; font-weight:950; letter-spacing:0.08em; color:#081020; transform:translate(-50%,-100%); box-shadow:0 4px 12px rgba(0,0,0,0.65); border:1.5px solid rgba(255,255,255,0.7); z-index:24; white-space:nowrap; }
    .sb-tag::after { content:''; position:absolute; left:50%; bottom:-6px; transform:translateX(-50%); border-left:5px solid transparent; border-right:5px solid transparent; border-top:6px solid currentColor; }

    /* Pop-Out Illustrated Bust Smash Cards (Plate 1 + Arcade Reference Style!) */
    .sb-cards { position:fixed; bottom:12px; left:50%; transform:translateX(-50%); display:flex; gap:16px; align-items:flex-end; }
    .sb-card { position:relative; width:236px; padding:8px 13px 8px 76px; border-radius:12px; overflow:visible; background:linear-gradient(155deg,rgba(16,24,46,0.95),rgba(8,13,26,0.94)); border:2.5px solid rgba(255,255,255,0.26); box-shadow:0 12px 28px rgba(0,0,0,0.68), inset 0 1px 0 rgba(255,255,255,0.24); transform:skewX(-6deg); transition:transform 0.08s ease; }
    .sb-card > * { transform:skewX(6deg); }
    .sb-card.ult-ready { box-shadow:0 0 26px rgba(250,204,21,0.75), 0 12px 28px rgba(0,0,0,0.68); border-color:#facc15 !important; }
    .sb-card.hit-shake { animation:sbCardShake 0.24s ease; }
    @keyframes sbCardShake { 0%{transform:skewX(-6deg) translate(0,0) scale(1.06);} 25%{transform:skewX(-6deg) translate(-5px,-3px);} 50%{transform:skewX(-6deg) translate(5px,2px);} 75%{transform:skewX(-6deg) translate(-3px,2px);} 100%{transform:skewX(-6deg) translate(0,0) scale(1);} }

    /* Pop-Out Transparent Character Bust Extending Proudly Above the Card! */
    .sb-bust-wrap { position:absolute; left:-8px; bottom:4px; width:82px; height:94px; pointer-events:none; z-index:4; display:flex; align-items:flex-end; justify-content:center; }
    .sb-bust-wrap img { max-width:100%; max-height:100%; object-fit:contain; filter:drop-shadow(0 5px 10px rgba(0,0,0,0.82)); display:block; }
    .sb-card-watermark { position:absolute; right:8px; top:-2px; font-size:52px; opacity:0.14; pointer-events:none; line-height:1; }

    .sb-card-head { position:relative; z-index:2; display:flex; align-items:center; justify-content:space-between; gap:5px; }
    .sb-name { font-size:10.5px; font-weight:950; letter-spacing:0.05em; text-transform:uppercase; color:#e2e8f0; text-shadow:0 2px 6px rgba(0,0,0,0.9); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; min-width:0; }
    .sb-stocks { display:flex; gap:3px; align-items:center; flex-shrink:0; }
    .sb-pip { width:9.5px; height:9.5px; border-radius:50%; background:radial-gradient(circle at 35% 30%,#fef08a,#f59e0b 65%,#b45309); box-shadow:0 0 7px rgba(251,191,36,0.85); border:1.2px solid rgba(255,255,255,0.65); }
    .sb-pip.lost { background:rgba(148,163,184,0.20); box-shadow:none; border-color:rgba(255,255,255,0.12); }

    .sb-card-mid { position:relative; z-index:2; display:flex; align-items:baseline; justify-content:space-between; gap:4px; margin:1px 0 4px; }
    .sb-pct { font-size:36px; font-weight:950; line-height:0.94; letter-spacing:-0.04em; font-style:italic; text-shadow:0 4px 12px rgba(0,0,0,0.95); -webkit-text-stroke:1.4px rgba(8,12,24,0.88); white-space:nowrap; }
    .sb-pct small { font-size:18px; font-weight:900; margin-left:1px; }
    .sb-ult-tag { font-size:8.5px; font-weight:950; letter-spacing:0.06em; color:#fde047; text-shadow:0 0 10px rgba(250,204,21,0.9); opacity:0; transition:opacity 0.15s; text-transform:uppercase; white-space:nowrap; flex-shrink:0; }
    .sb-card.ult-ready .sb-ult-tag { opacity:1; animation:sbUltPulse 0.75s infinite alternate; }
    @keyframes sbUltPulse { from{transform:scale(1);} to{transform:scale(1.08);} }

    /* Holiday Ultimate Charge Bar */
    .sb-ult-track { position:relative; z-index:2; width:100%; height:7px; border-radius:999px; background:rgba(15,23,42,0.95); border:1px solid rgba(255,255,255,0.18); overflow:hidden; }
    .sb-ult-fill { height:100%; width:0%; border-radius:999px; background:linear-gradient(90deg,#f59e0b,#fde047,#fffbeb); box-shadow:0 0 10px rgba(251,191,36,0.75); transition:width 0.12s linear; }

    /* Offscreen Radar Indicators */
    .sb-radar { position:fixed; width:46px; height:46px; border-radius:50%; border:2.5px solid #fff; background:rgba(12,18,36,0.92); display:none; align-items:center; justify-content:center; flex-direction:column; font-size:11px; font-weight:900; box-shadow:0 4px 16px rgba(0,0,0,0.7); transform:translate(-50%,-50%); }

    /* Comic-Book Center Callouts (FIGHT! / ULTIMATE! / KO! / GAME!) */
    .sb-banner { position:fixed; top:40%; left:50%; transform:translate(-50%,-50%) scale(0.75) rotate(-3deg); max-width:90vw; padding:0 16px; font-size:clamp(34px, 6.2vw, 76px); line-height:1.04; font-weight:950; font-style:italic; letter-spacing:0.03em; text-transform:uppercase; color:#fde047; -webkit-text-stroke:3px #0b132b; text-shadow:0 8px 0 #0b132b, 0 14px 32px rgba(0,0,0,0.88); opacity:0; pointer-events:none; transition:opacity 0.14s, transform 0.16s cubic-bezier(.2,1.35,.4,1); text-align:center; white-space:normal; word-wrap:break-word; z-index:34; }
    .sb-banner.show { opacity:1; transform:translate(-50%,-50%) scale(1) rotate(-3deg); }

    /* Full-Bleed Key-Art Splash Title Screen (Reference Arcade Fighter Layout!) */
    .sb-splash { position:fixed; inset:0; z-index:60; pointer-events:auto; background:#071022 url('./assets/ui/title_key_art.webp') center/cover no-repeat; display:flex; align-items:center; padding:32px 48px; font-family:'Segoe UI',system-ui,-apple-system,sans-serif; color:#f8fafc; }
    .sb-splash::before { content:''; position:absolute; inset:0; background:linear-gradient(90deg, rgba(6,12,28,0.86) 0%, rgba(6,12,28,0.58) 38%, rgba(6,12,28,0.08) 72%, rgba(6,12,28,0.18) 100%); pointer-events:none; }
    .sb-splash-rail { position:relative; z-index:2; width:min(410px, 90vw); display:flex; flex-direction:column; align-items:flex-start; gap:12px; }
    .sb-splash-logo { width:100%; max-width:390px; height:auto; filter:drop-shadow(0 12px 26px rgba(0,0,0,0.82)); margin-bottom:-4px; }
    .sb-splash-tag { font-size:12px; font-weight:900; letter-spacing:0.18em; text-transform:uppercase; color:#fde68a; text-shadow:0 2px 10px rgba(0,0,0,0.95); margin-left:6px; }
    .sb-splash-menu { display:flex; flex-direction:column; gap:10px; width:100%; max-width:340px; margin-top:6px; }
    .sb-arcade-btn { cursor:pointer; width:100%; padding:14px 22px; border-radius:12px; border:2px solid rgba(148,197,255,0.34); background:linear-gradient(180deg, rgba(24,48,88,0.88), rgba(12,24,52,0.92)); color:#f8fafc; font-weight:950; font-size:16px; letter-spacing:0.10em; text-transform:uppercase; display:flex; align-items:center; justify-content:space-between; box-shadow:0 8px 22px rgba(0,0,0,0.55); transition:transform 0.12s, filter 0.12s, border-color 0.12s; }
    .sb-arcade-btn:hover { transform:translateX(5px) scale(1.02); border-color:#fbbf24; filter:brightness(1.12); }
    .sb-arcade-primary { background:linear-gradient(180deg,#fde047 0%,#f59e0b 100%); color:#0f172a; border-color:#fef08a; font-size:20px; padding:16px 24px; box-shadow:0 10px 28px rgba(245,158,11,0.48), inset 0 2px 0 rgba(255,255,255,0.65); }
    .sb-arcade-primary:hover { filter:brightness(1.06); }
    .sb-arcade-green { background:linear-gradient(180deg,#10b981,#047857); border-color:#6ee7b7; }
    .sb-arcade-row2 { display:grid; grid-template-columns:1fr 1fr; gap:10px; width:100%; }
    .sb-arcade-row2 .sb-arcade-btn { font-size:12.5px; padding:11px 14px; justify-content:center; gap:6px; }
    .sb-splash-tools { position:fixed; top:16px; right:20px; z-index:62; display:flex; gap:10px; }
    .sb-splash-foot { font-size:11px; color:#cbd5e1; opacity:0.86; margin-top:4px; margin-left:4px; text-shadow:0 2px 8px rgba(0,0,0,0.9); }

    /* Modals (Fighter/Arena Select, Online Lobby, How To Play, Victory, Settings) */
    .sb-overlay { position:fixed; inset:0; font-family:'Segoe UI',system-ui,-apple-system,sans-serif; color:#f8fafc; background:radial-gradient(circle at 50% 42%, rgba(10,18,38,0.58), rgba(4,8,18,0.90)); display:flex; align-items:center; justify-content:center; pointer-events:auto; z-index:58; padding:16px; }
    .sb-modal { width:min(960px, 96vw); max-height:94vh; overflow-y:auto; padding:22px 26px; }
    .sb-title-kicker { font-size:11px; font-weight:900; letter-spacing:0.20em; text-transform:uppercase; color:#fbbf24; text-align:center; }
    .sb-section-hdr { font-size:11px; font-weight:900; letter-spacing:0.14em; text-transform:uppercase; color:#94a3b8; margin:12px 0 8px; display:flex; justify-content:space-between; align-items:center; }
    .sb-grid-4 { display:grid; grid-template-columns:repeat(4, minmax(0, 1fr)); gap:12px; margin-bottom:14px; }
    .sb-pick { cursor:pointer; padding:10px 12px; border-radius:12px; border:2px solid rgba(255,255,255,0.14); background:rgba(15,23,42,0.86); text-align:left; color:#f8fafc; transition:transform 0.12s, border-color 0.12s, background 0.12s; overflow:hidden; position:relative; }
    .sb-pick:hover { transform:translateY(-2px); border-color:rgba(251,191,36,0.68); }
    .sb-pick.active { border-color:#facc15; background:rgba(245,158,11,0.18); box-shadow:0 0 0 2px rgba(250,204,21,0.28); }
    .sb-pick-bust { width:64px; height:64px; object-fit:contain; filter:drop-shadow(0 4px 8px rgba(0,0,0,0.75)); flex-shrink:0; }
    .sb-stage-thumb { width:100%; height:62px; object-fit:cover; border-radius:8px; margin-bottom:6px; border:1px solid rgba(255,255,255,0.16); display:block; }
    .sb-pick-title { font-size:14px; font-weight:900; display:flex; justify-content:space-between; align-items:center; gap:6px; }
    .sb-pick-sub { font-size:11px; color:#cbd5e1; margin-top:2px; line-height:1.3; }
    .sb-pick-ult { font-size:10px; font-weight:800; color:#fde047; margin-top:4px; }
    .sb-btn-row { display:flex; flex-wrap:wrap; gap:10px; justify-content:center; margin-top:14px; }
    .sb-btn { cursor:pointer; padding:12px 22px; border-radius:999px; border:2px solid rgba(254,240,138,0.8); background:linear-gradient(135deg,#f59e0b,#e11d48); color:#fff; font-weight:950; font-size:13px; letter-spacing:0.08em; text-transform:uppercase; box-shadow:0 6px 20px rgba(225,29,72,0.38); transition:transform 0.12s, filter 0.12s; }
    .sb-btn:hover { transform:scale(1.035); filter:brightness(1.08); }
    .sb-btn-sec { background:rgba(30,41,59,0.94); border-color:rgba(148,163,184,0.4); color:#e2e8f0; box-shadow:none; }
    .sb-btn-sec:hover { border-color:#38bdf8; color:#fff; }
    .sb-btn-green { background:linear-gradient(135deg,#10b981,#059669); border-color:rgba(110,231,183,0.75); box-shadow:0 6px 20px rgba(16,185,129,0.35); }
    .sb-input { padding:10px 14px; border-radius:10px; border:1.5px solid rgba(255,255,255,0.2); background:rgba(9,13,24,0.92); color:#fff; font-size:14px; font-weight:800; letter-spacing:0.12em; text-transform:uppercase; width:145px; text-align:center; }
    .sb-controls-strip { margin-top:12px; padding:9px 14px; border-radius:10px; background:rgba(15,23,42,0.74); border:1px solid rgba(255,255,255,0.10); font-size:11.5px; color:#cbd5e1; display:flex; flex-wrap:wrap; justify-content:space-between; gap:8px; }
    .sb-dmg-pop { position:fixed; pointer-events:none; font-weight:950; font-style:italic; -webkit-text-stroke:1.2px #091024; text-shadow:0 3px 10px rgba(0,0,0,0.95); transform:translate(-50%,-50%); animation:sbPop 0.72s ease-out forwards; z-index:30; }
    @keyframes sbPop { 0%{opacity:1;transform:translate(-50%,-50%) scale(1.3);} 100%{opacity:0;transform:translate(-50%,-135%) scale(0.88);} }
    .sb-kill-flash { position:fixed; inset:0; pointer-events:none; background:radial-gradient(circle, rgba(255,255,255,0.0) 32%, rgba(225,29,72,0.58) 100%); opacity:0; transition:opacity 0.08s; z-index:22; }
    .sb-kill-flash.active { opacity:1; }

    /* Mobile Touch Controls (auto-shown <= 720px during live matches, including glowing ULT!) */
    .sb-touch-pad { display:none; position:fixed; left:0; right:0; bottom:94px; padding:0 12px; justify-content:space-between; align-items:flex-end; pointer-events:none; z-index:28; }
    .sb-touch-cluster { display:grid; gap:7px; pointer-events:auto; }
    .sb-touch-dpad { grid-template-columns:repeat(3,44px); grid-template-rows:repeat(2,44px); }
    .sb-touch-acts { grid-template-columns:repeat(3,46px); grid-template-rows:repeat(2,46px); }
    .sb-tbtn { border-radius:50%; border:1.5px solid rgba(255,255,255,0.32); background:rgba(12,20,40,0.78); backdrop-filter:blur(8px); color:#f8fafc; font-weight:950; font-size:10.5px; letter-spacing:0.04em; display:flex; align-items:center; justify-content:center; touch-action:none; user-select:none; box-shadow:0 4px 12px rgba(0,0,0,0.5); }
    .sb-tbtn:active, .sb-tbtn.down { background:rgba(245,158,11,0.65); border-color:#fbbf24; transform:scale(0.94); }
    .sb-tbtn-atk { border-color:rgba(244,63,94,0.85); }
    .sb-tbtn-spc { border-color:rgba(56,189,248,0.85); }
    .sb-tbtn-smh { border-color:rgba(251,191,36,0.85); }
    .sb-tbtn-ult { border-color:rgba(250,204,21,0.55); opacity:0.55; }
    .sb-tbtn-ult.ready { opacity:1; background:linear-gradient(135deg,#facc15,#f97316); color:#0b132b; border-color:#fef08a; box-shadow:0 0 18px rgba(250,204,21,0.95); }

    @media (max-width: 720px) {
      .sb-touch-pad.live-mobile { display:flex; }
      .sb-splash { padding:20px 18px; align-items:flex-end; background-position:66% center; }
      .sb-splash::before { background:linear-gradient(0deg, rgba(6,12,28,0.94) 0%, rgba(6,12,28,0.70) 48%, rgba(6,12,28,0.22) 100%); }
      .sb-splash-rail { width:100%; align-items:center; text-align:center; }
      .sb-splash-logo { max-width:270px; }
      .sb-splash-tag { font-size:10px; letter-spacing:0.11em; margin-left:0; white-space:nowrap; }
      .sb-splash-menu { max-width:320px; gap:8px; }
      .sb-arcade-btn { padding:11px 16px; font-size:14px; }
      .sb-arcade-primary { padding:13px 18px; font-size:16px; }
      .sb-top { top:8px; left:8px; right:8px; gap:4px; }
      .sb-pill { padding:4px 8px; font-size:9px; letter-spacing:0.04em; }
      .sb-timer-pill { top:36px; font-size:12px; padding:3px 12px; }
      .sb-cards { width:97vw; bottom:6px; gap:5px; justify-content:center; }
      .sb-card { flex:1 1 0; min-width:0; width:auto; padding:4px 5px 5px 28px; border-radius:9px; transform:none; border-width:2px; }
      .sb-card > * { transform:none; }
      .sb-bust-wrap { left:-3px; bottom:2px; width:31px; height:44px; }
      .sb-card-head { flex-direction:column; align-items:flex-start; gap:2px; }
      .sb-card-mid { margin:1px 0 3px; }
      .sb-pct { font-size:20px; -webkit-text-stroke:1px rgba(8,12,24,0.85); }
      .sb-pct small { font-size:10px; }
      .sb-name { font-size:8px; letter-spacing:0.02em; max-width:100%; }
      .sb-name-desktop { display:none; }
      .sb-name-mobile { display:inline !important; }
      .sb-stocks { gap:2.5px; }
      .sb-pip { width:6px; height:6px; border-width:1px; }
      .sb-ult-tag { display:none; }
      .sb-ult-track { height:5px; }
      .sb-banner { max-width:94vw; -webkit-text-stroke:2px #0b132b; }
      .sb-modal { width:96vw; max-height:94vh; padding:14px; }
      .sb-grid-4 { grid-template-columns:repeat(2, 1fr); gap:8px; }
      .sb-pick-bust { width:40px; height:40px; }
      .sb-stage-thumb { height:44px; }
      .sb-pick-sub, .sb-controls-strip { display:none; }
      .sb-btn { padding:9px 13px; font-size:11px; }
    }
  `;
  document.head.appendChild(style);

  const root = document.createElement('div');
  root.className = 'sb-root';
  root.innerHTML = `
    <div class="sb-kill-flash" id="sb-kill-flash"></div>
    <div class="sb-top" id="sb-top">
      <div style="display:flex;gap:7px;align-items:center;flex-wrap:wrap;">
        <div class="sb-glass sb-pill" id="sb-stage-pill">NORTH POLE ROOFTOP</div>
        <div class="sb-glass sb-pill" id="sb-net-pill" style="display:none;">ONLINE · P2P</div>
        <div class="sb-glass sb-pill sb-pill-btn" id="sb-mood-btn" title="Press T to cycle stage lighting">T · LIGHTING</div>
      </div>
      <div style="display:flex;gap:7px;align-items:center;">
        <div class="sb-glass sb-pill" id="sb-pad-pill" style="display:none;">🎮 GAMEPAD</div>
        <div class="sb-glass sb-pill sb-pill-btn" id="sb-perf-btn" title="Click or press Esc for Settings">60 FPS · ULTRA</div>
        <button class="sb-pause-circle" id="sb-pause-btn" title="Pause / Settings (Esc)">❚❚</button>
      </div>
    </div>
    <div class="sb-timer-pill" id="sb-timer-pill">⏱ <span id="sb-timer-val">0:00</span></div>
    <div id="sb-tags"></div>
    <div class="sb-banner" id="sb-banner">FIGHT!</div>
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
        <button class="sb-tbtn sb-tbtn-ult" id="sb-tbtn-ult" data-tbit="${INPUT_BITS.ULTIMATE}">ULT</button>
        <button class="sb-tbtn sb-tbtn-smh" data-tbit="${INPUT_BITS.SMASH}">SMH</button>
        <button class="sb-tbtn" data-tbit="${INPUT_BITS.SHIELD}">SHD</button>
        <button class="sb-tbtn" data-tbit="${INPUT_BITS.GRAB}">GRB</button>
      </div>
    </div>
    <div class="sb-cards" id="sb-cards"></div>
    <div id="sb-radars"></div>
  `;
  document.body.appendChild(root);

  const touchPadEl = root.querySelector('#sb-touch-pad');
  const touchUltBtn = root.querySelector('#sb-tbtn-ult');
  touchPadEl.querySelectorAll('.sb-tbtn').forEach((btn) => {
    const bit = Number(btn.dataset.tbit || 0);
    const press = (e) => { e.preventDefault(); btn.classList.add('down'); onTouchBit(bit, true); };
    const release = (e) => { e.preventDefault(); btn.classList.remove('down'); onTouchBit(bit, false); };
    btn.addEventListener('pointerdown', press, { passive: false });
    btn.addEventListener('pointerup', release, { passive: false });
    btn.addEventListener('pointercancel', release, { passive: false });
    btn.addEventListener('pointerleave', release, { passive: false });
  });

  // Floating overhead P1/CPU markers + offscreen radar pips
  const tagEls = [];
  const tagHost = root.querySelector('#sb-tags');
  const radarEls = [];
  const radarHost = root.querySelector('#sb-radars');
  for (let i = 0; i < 4; i++) {
    const t = document.createElement('div');
    t.className = 'sb-tag';
    tagHost.appendChild(t);
    tagEls.push(t);

    const el = document.createElement('div');
    el.className = 'sb-radar';
    radarHost.appendChild(el);
    radarEls.push(el);
  }

  // -------------------------------------------------------------------------
  // 1. FULL-BLEED ILLUSTRATED KEY-ART TITLE SCREEN (Console Arcade Splash!)
  // -------------------------------------------------------------------------
  const splashScreen = document.createElement('div');
  splashScreen.className = 'sb-splash';
  splashScreen.id = 'sb-title-splash';
  splashScreen.innerHTML = `
    <div class="sb-splash-tools">
      <button class="sb-pause-circle" id="sb-mute-btn" title="Toggle Sound">🔊</button>
      <button class="sb-pause-circle" id="sb-fs-btn" title="Fullscreen">⛶</button>
    </div>
    <div class="sb-splash-rail">
      <img class="sb-splash-logo" src="./assets/ui/game_logo.webp" alt="Season's Beatings" />
      <div class="sb-splash-tag">✦ EVERY HOLIDAY HAS A SCORE TO SETTLE ✦</div>
      <div class="sb-splash-menu">
        <button class="sb-arcade-btn sb-arcade-primary" id="sb-splash-play"><span>⚔ PLAY</span><span>»</span></button>
        <button class="sb-arcade-btn" id="sb-splash-quick"><span>⚡ QUICK 4P BRAWL</span><span>›</span></button>
        <button class="sb-arcade-btn" id="sb-splash-local"><span>👥 LOCAL VERSUS</span><span>›</span></button>
        <button class="sb-arcade-btn sb-arcade-green" id="sb-splash-online"><span>🌐 ONLINE VERSUS</span><span>›</span></button>
        <div class="sb-arcade-row2">
          <button class="sb-arcade-btn" id="sb-splash-howto">📖 HOW TO PLAY</button>
          <button class="sb-arcade-btn" id="sb-splash-settings">⚙ SETTINGS</button>
        </div>
      </div>
      <div class="sb-splash-foot" id="sb-profile-line">
        Record: <b>${profile.wins}</b> Wins · <b>${profile.kos}</b> Star KOs · <b>${profile.matches}</b> Matches · 60 Hz Rollback Netcode
      </div>
    </div>
  `;
  document.body.appendChild(splashScreen);

  // -------------------------------------------------------------------------
  // 2. FIGHTER & ARENA SELECT SCREEN
  // -------------------------------------------------------------------------
  const selectOverlay = document.createElement('div');
  selectOverlay.className = 'sb-overlay';
  selectOverlay.id = 'sb-select-screen';
  selectOverlay.style.display = 'none';
  selectOverlay.innerHTML = `
    <div class="sb-glass sb-modal">
      <div class="sb-title-kicker">CHOOSE YOUR HOLIDAY CHAMPION & ARENA</div>
      <div class="sb-section-hdr">
        <span>1. Holiday Fighters</span>
        <span style="color:#fde047;">4 Archetypes · Expressive 2.5D Rigs · Holiday Ultimates</span>
      </div>
      <div class="sb-grid-4" id="sb-fighter-grid">
        ${FIGHTER_IDS.map((fid) => {
          const f = FIGHTERS[fid];
          return `
            <button class="sb-pick ${fid === selectedFighter ? 'active' : ''}" data-fid="${fid}">
              <div style="display:flex;align-items:center;gap:10px;">
                <img class="sb-pick-bust" src="${busts[fid]}" alt="${f.name}" />
                <div style="min-width:0;flex:1;">
                  <div class="sb-pick-title"><span>${f.name}</span><span style="width:9px;height:9px;border-radius:50%;background:${f.accentHex};flex-shrink:0;"></span></div>
                  <div class="sb-pick-sub">${f.title} · <span style="white-space:nowrap;">Wt ${f.weight}</span></div>
                  <div class="sb-pick-ult">★ ${f.ultimateName || 'Holiday Ultimate'}</div>
                </div>
              </div>
            </button>`;
        }).join('')}
      </div>

      <div class="sb-section-hdr">
        <span>2. Holiday Arenas</span>
        <label style="cursor:pointer;display:flex;align-items:center;gap:6px;color:#e2e8f0;font-size:11px;">
          <input type="checkbox" id="sb-hazards-chk" ${hazardsOn ? 'checked' : ''} /> Stage Hazards ON
        </label>
      </div>
      <div class="sb-grid-4" id="sb-stage-grid">
        ${STAGE_IDS.map((sid) => {
          const s = STAGES[sid];
          return `
            <button class="sb-pick ${sid === selectedStage ? 'active' : ''}" data-sid="${sid}">
              <img class="sb-stage-thumb" src="${stageThumbs[sid]}" alt="${s.name}" />
              <div class="sb-pick-title" style="font-size:12.5px;line-height:1.2;"><span>${s.name}</span></div>
              <div class="sb-pick-sub">${s.description}</div>
            </button>`;
        }).join('')}
      </div>

      <div class="sb-btn-row">
        <button class="sb-btn" id="sb-btn-ffa4">⚔️ 4P Holiday Brawl (vs AI)</button>
        <button class="sb-btn sb-btn-sec" id="sb-btn-1v1">🥊 1v1 Duel (vs AI)</button>
        <button class="sb-btn sb-btn-sec" id="sb-btn-local2p">👥 Local 2P (Same PC)</button>
        <button class="sb-btn sb-btn-green" id="sb-btn-online">🌐 Online Room</button>
        <button class="sb-btn sb-btn-sec" id="sb-select-back">← Title</button>
      </div>

      <div class="sb-controls-strip">
        <span><b>P1:</b> WASD/Arrows Move · Space Jump · J Attack · K Special · I Smash · <b>R/E Ultimate</b> · L/Shift Shield · U Grab</span>
        <span><b>Gamepad:</b> Stick · A Atk · B Spc · X/Y Jump · <b>LB+RB Ultimate</b> · C-Stick Smash</span>
      </div>
    </div>
  `;
  document.body.appendChild(selectOverlay);

  // -------------------------------------------------------------------------
  // 3. HOW TO PLAY OVERLAY
  // -------------------------------------------------------------------------
  const howtoOverlay = document.createElement('div');
  howtoOverlay.className = 'sb-overlay';
  howtoOverlay.style.display = 'none';
  howtoOverlay.innerHTML = `
    <div class="sb-glass sb-modal" style="max-width:620px;">
      <div class="sb-title-kicker">HOW TO PLAY · MODERNIZED SMASH 64 RULES</div>
      <div style="font-size:28px;font-weight:950;text-align:center;margin:6px 0 14px;color:#fde047;">KNOCK RIVALS OFF THE ARENA!</div>
      <div style="display:grid;gap:10px;font-size:13px;color:#e2e8f0;line-height:1.5;">
        <div><b>• Smash % Knockback:</b> Build enemy % with Jabs, Tilts, Aerials, and Holiday Specials — higher % sends them flying farther!</div>
        <div><b>• Holiday Ultimate (100% Meter):</b> Dealing & taking hits charges your golden bar. Press <b>R / E</b> (or tap <b>ULT</b> on mobile / <b>LB+RB</b> on Gamepad) to unleash your character's screen-shaking Ultimate!</div>
        <div><b>• P1 Keyboard:</b> <b>WASD / Arrows</b> Move · <b>Space</b> Short/Full Hop · <b>J / Z</b> Attack · <b>K / X</b> Special · <b>I / Q</b> Smash · <b>R / E</b> Ultimate · <b>L / Shift</b> Shield & 5f Parry · <b>U / V</b> Grab.</div>
        <div><b>• Online Multiplayer:</b> Click <b>Online Versus → Host Room → Copy Invite Link</b> to fight friends remotely over 60 Hz GGPO rollback WebRTC!</div>
      </div>
      <div class="sb-btn-row">
        <button class="sb-btn" id="sb-howto-close">Got It!</button>
      </div>
    </div>
  `;
  document.body.appendChild(howtoOverlay);

  // -------------------------------------------------------------------------
  // 4. ONLINE ROOM LOBBY OVERLAY
  // -------------------------------------------------------------------------
  const onlineOverlay = document.createElement('div');
  onlineOverlay.className = 'sb-overlay';
  onlineOverlay.style.display = 'none';
  onlineOverlay.innerHTML = `
    <div class="sb-glass sb-modal" style="max-width:640px;">
      <div class="sb-title-kicker">WEBRTC ROLLBACK ONLINE PVP · GITHUB PAGES ZERO-CONFIG</div>
      <div style="font-size:28px;font-weight:950;text-align:center;margin:6px 0 12px;">ONLINE HOLIDAY ROOM</div>
      <div id="sb-online-entry">
        <div style="text-align:center;color:#cbd5e1;font-size:13px;line-height:1.5;margin-bottom:18px;">
          Host a room to get a <b>shareable invite link</b> your remote friends can click in any browser—no accounts or downloads required. Uses direct WebRTC DataChannels with 60 Hz GGPO rollback netcode.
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

  // -------------------------------------------------------------------------
  // 5. VICTORY & SETTINGS OVERLAYS
  // -------------------------------------------------------------------------
  const victoryOverlay = document.createElement('div');
  victoryOverlay.className = 'sb-overlay';
  victoryOverlay.style.display = 'none';
  victoryOverlay.innerHTML = `
    <div class="sb-glass sb-modal" style="max-width:520px;text-align:center;">
      <div class="sb-title-kicker">MATCH COMPLETE</div>
      <img id="sb-victory-bust" src="./assets/ui/bust_santa.webp" alt="Winner" style="width:128px;height:128px;object-fit:contain;margin:8px auto 0;filter:drop-shadow(0 8px 18px rgba(0,0,0,0.8));" />
      <div id="sb-victory-title" style="font-size:40px;font-weight:950;font-style:italic;margin:4px 0 8px;color:#fde047;">ST. NICK WINS!</div>
      <div id="sb-victory-stats" style="font-size:13px;color:#cbd5e1;margin-bottom:18px;line-height:1.6;"></div>
      <div class="sb-btn-row">
        <button class="sb-btn" id="sb-rematch-btn">🔄 Instant Rematch</button>
        <button class="sb-btn sb-btn-sec" id="sb-menu-btn">🏠 Fighter / Arena Select</button>
      </div>
    </div>
  `;
  document.body.appendChild(victoryOverlay);

  const settingsOverlay = document.createElement('div');
  settingsOverlay.className = 'sb-overlay';
  settingsOverlay.style.display = 'none';
  settingsOverlay.innerHTML = `
    <div class="sb-glass sb-modal" style="max-width:400px;">
      <div style="font-size:20px;font-weight:950;margin-bottom:14px;">STUDIO SETTINGS</div>
      <label style="display:block;font-size:12px;color:#cbd5e1;margin-bottom:6px;">Graphics Quality Governor</label>
      <select id="sb-qual-sel" style="width:100%;padding:9px;border-radius:8px;background:#0f172a;color:#f8fafc;border:1px solid rgba(255,255,255,0.18);margin-bottom:14px;">
        <option value="auto">Auto (Locked 60+ FPS Governor)</option>
        <option value="ultra">Ultra (HiDPI + Bloom)</option>
        <option value="high">High (HiDPI + Bloom)</option>
        <option value="balanced">Balanced (1.35x DPR)</option>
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

  // -------------------------------------------------------------------------
  // Event Wiring
  // -------------------------------------------------------------------------
  const launchLocal = (mode) => {
    selectedMode = mode;
    splashScreen.style.display = 'none';
    selectOverlay.style.display = 'none';
    victoryOverlay.style.display = 'none';
    root.querySelector('#sb-timer-pill').style.display = 'inline-flex';
    onStartLocalMatch({ mode, fighterId: selectedFighter, stageId: selectedStage, stocks: selectedStocks, hazardsOn });
  };

  splashScreen.querySelector('#sb-splash-play').addEventListener('click', () => {
    splashScreen.style.display = 'none';
    selectOverlay.style.display = 'flex';
  });
  splashScreen.querySelector('#sb-splash-quick').addEventListener('click', () => launchLocal('ffa4'));
  splashScreen.querySelector('#sb-splash-local').addEventListener('click', () => launchLocal('local2p'));
  splashScreen.querySelector('#sb-splash-online').addEventListener('click', () => {
    splashScreen.style.display = 'none';
    onlineOverlay.style.display = 'flex';
  });
  splashScreen.querySelector('#sb-splash-howto').addEventListener('click', () => {
    howtoOverlay.style.display = 'flex';
  });
  splashScreen.querySelector('#sb-splash-settings').addEventListener('click', () => {
    settingsOverlay.style.display = 'flex';
  });
  splashScreen.querySelector('#sb-mute-btn').addEventListener('click', (e) => {
    muted = !muted;
    e.currentTarget.textContent = muted ? '🔇' : '🔊';
    onVolumeChange(muted ? 0 : Number(settingsOverlay.querySelector('#sb-vol-rng').value) / 100);
  });
  splashScreen.querySelector('#sb-fs-btn').addEventListener('click', () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
  });
  howtoOverlay.querySelector('#sb-howto-close').addEventListener('click', () => {
    howtoOverlay.style.display = 'none';
  });

  selectOverlay.querySelectorAll('#sb-fighter-grid .sb-pick').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedFighter = btn.dataset.fid;
      selectOverlay.querySelectorAll('#sb-fighter-grid .sb-pick').forEach((b) => b.classList.toggle('active', b === btn));
      profile.favoriteFighter = selectedFighter;
      saveProfile(profile);
      onSelectFighter(selectedFighter);
    });
  });
  selectOverlay.querySelectorAll('#sb-stage-grid .sb-pick').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedStage = btn.dataset.sid;
      selectOverlay.querySelectorAll('#sb-stage-grid .sb-pick').forEach((b) => b.classList.toggle('active', b === btn));
      onSelectStage(selectedStage);
    });
  });
  selectOverlay.querySelector('#sb-hazards-chk').addEventListener('change', (e) => {
    hazardsOn = e.target.checked;
    onToggleHazards(hazardsOn);
  });
  selectOverlay.querySelector('#sb-btn-ffa4').addEventListener('click', () => launchLocal('ffa4'));
  selectOverlay.querySelector('#sb-btn-1v1').addEventListener('click', () => launchLocal('1v1'));
  selectOverlay.querySelector('#sb-btn-local2p').addEventListener('click', () => launchLocal('local2p'));
  selectOverlay.querySelector('#sb-btn-online').addEventListener('click', () => {
    selectOverlay.style.display = 'none';
    onlineOverlay.style.display = 'flex';
  });
  selectOverlay.querySelector('#sb-select-back').addEventListener('click', () => {
    selectOverlay.style.display = 'none';
    splashScreen.style.display = 'flex';
  });

  let currentInviteUrl = '';
  onlineOverlay.querySelector('#sb-host-room-btn').addEventListener('click', () => {
    onHostOnlineRoom({ fighterId: selectedFighter, stageId: selectedStage, hazardsOn });
  });
  onlineOverlay.querySelector('#sb-join-room-btn').addEventListener('click', () => {
    const code = (onlineOverlay.querySelector('#sb-join-code').value || '').trim().toUpperCase();
    if (code.length >= 2) onJoinOnlineRoom({ roomCode: code, fighterId: selectedFighter });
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
    root.querySelector('#sb-timer-pill').style.display = 'inline-flex';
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
    splashScreen.style.display = 'flex';
  });

  victoryOverlay.querySelector('#sb-rematch-btn').addEventListener('click', () => {
    victoryOverlay.style.display = 'none';
    onRematch();
  });
  victoryOverlay.querySelector('#sb-menu-btn').addEventListener('click', () => {
    victoryOverlay.style.display = 'none';
    selectOverlay.style.display = 'flex';
    root.querySelector('#sb-timer-pill').style.display = 'none';
    onReturnTitle();
  });

  const toggleSettings = () => {
    if (splashScreen.style.display !== 'none' && settingsOverlay.style.display === 'none') return;
    settingsOverlay.style.display = settingsOverlay.style.display === 'none' ? 'flex' : 'none';
  };
  root.querySelector('#sb-perf-btn').addEventListener('click', toggleSettings);
  root.querySelector('#sb-pause-btn').addEventListener('click', toggleSettings);
  root.querySelector('#sb-mood-btn').addEventListener('click', onCycleMood);
  settingsOverlay.querySelector('#sb-set-resume-btn').addEventListener('click', () => {
    settingsOverlay.style.display = 'none';
  });
  settingsOverlay.querySelector('#sb-set-menu-btn').addEventListener('click', () => {
    settingsOverlay.style.display = 'none';
    selectOverlay.style.display = 'none';
    splashScreen.style.display = 'flex';
    root.querySelector('#sb-timer-pill').style.display = 'none';
    onReturnTitle();
  });
  settingsOverlay.querySelector('#sb-qual-sel').addEventListener('change', (e) => onQualityChange(e.target.value));
  settingsOverlay.querySelector('#sb-vol-rng').addEventListener('input', (e) => {
    muted = false;
    onVolumeChange(Number(e.target.value) / 100);
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') toggleSettings();
  });

  let bannerTimer = null;
  let bannerPriority = 0;
  function showBanner(text, durationMs = 1100, color = '#fde047', priority = 1) {
    const el = root.querySelector('#sb-banner');
    if (el.classList.contains('show') && priority < bannerPriority) return;
    bannerPriority = priority;
    el.textContent = text;
    el.style.color = color;
    const len = String(text || '').length;
    if (len <= 10) {
      el.style.fontSize = 'clamp(42px, 6.8vw, 76px)';
    } else if (len <= 17) {
      el.style.fontSize = 'clamp(28px, 4.8vw, 54px)';
    } else {
      el.style.fontSize = 'clamp(22px, 3.6vw, 44px)';
    }
    el.classList.add('show');
    if (bannerTimer) clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => {
      el.classList.remove('show');
      bannerPriority = 0;
    }, durationMs);
  }

  function renderCards(simState) {
    const host = root.querySelector('#sb-cards');
    const fighters = simState.fighters || [];
    const rosterSig = fighters.map((f) => `${f.slot}:${f.fighterId}:${f.isBot ? 'B' : 'H'}`).join('|');
    if (host.dataset.rosterSig !== rosterSig) {
      host.dataset.rosterSig = rosterSig;
      host.innerHTML = fighters.map((f) => {
        const def = FIGHTERS[f.fighterId] || FIGHTERS.santa;
        const bSrc = busts[f.fighterId] || busts.santa;
        const borderCol = f.slot === 0 && !f.isBot ? '#38bdf8' : def.accentHex;
        const shortMob = ({ santa: 'SANTA', bunny: 'HOPPER', leprechaun: 'FINN', cupid: 'EROS' }[f.fighterId] || def.shortName);
        return `
          <div class="sb-card" id="sb-card-${f.slot}" style="border-color:${borderCol};">
            <div class="sb-bust-wrap"><img src="${bSrc}" alt="${def.name}" /></div>
            <div class="sb-card-watermark" style="color:${def.accentHex};">${icons[f.fighterId] || '★'}</div>
            <div class="sb-card-head">
              <span class="sb-name">
                <span class="sb-name-desktop">${def.shortName} ${f.isBot ? '· CPU' : `· P${f.slot + 1}`}</span>
                <span class="sb-name-mobile" style="display:none;">${shortMob} ${f.isBot ? 'CPU' : `P${f.slot + 1}`}</span>
              </span>
              <div class="sb-stocks" id="sb-stocks-${f.slot}"></div>
            </div>
            <div class="sb-card-mid">
              <div class="sb-pct" id="sb-pct-${f.slot}">0<small>%</small></div>
              <span class="sb-ult-tag" id="sb-ult-tag-${f.slot}">${f.isBot ? 'ULT MAX' : 'ULT [R]'}</span>
            </div>
            <div class="sb-ult-track"><div class="sb-ult-fill" id="sb-ult-fill-${f.slot}"></div></div>
          </div>`;
      }).join('');
    }

    // Update live match timer (mm:ss)
    const secTotal = Math.floor((simState.frame || 0) / 60);
    const mins = Math.floor(secTotal / 60);
    const secs = String(secTotal % 60).padStart(2, '0');
    const timerVal = root.querySelector('#sb-timer-val');
    if (timerVal) timerVal.textContent = `${mins}:${secs}`;

    for (const f of fighters) {
      const pctEl = root.querySelector(`#sb-pct-${f.slot}`);
      const cardEl = root.querySelector(`#sb-card-${f.slot}`);
      const stocksEl = root.querySelector(`#sb-stocks-${f.slot}`);
      const ultFill = root.querySelector(`#sb-ult-fill-${f.slot}`);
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

      const ultPct = Math.max(0, Math.min(100, Math.round(f.ultimateMeter || 0)));
      if (ultFill) ultFill.style.width = `${ultPct}%`;
      const isReady = ultPct >= 100 && f.stocks > 0;
      cardEl.classList.toggle('ult-ready', isReady);
      if (f.slot === 0 && touchUltBtn) {
        touchUltBtn.classList.toggle('ready', isReady);
      }

      const maxS = simState.stocksPerFighter || simState.maxStocks || 3;
      let pipsHtml = '';
      if (maxS > 5) {
        const label = maxS >= 50 ? '∞' : `${f.stocks}`;
        pipsHtml = `<span class="sb-pip"></span><span style="font-size:10px;font-weight:900;color:#fbbf24;line-height:1;">×${label}</span>`;
      } else {
        for (let s = 0; s < maxS; s++) {
          pipsHtml += `<span class="sb-pip ${s < f.stocks ? '' : 'lost'}"></span>`;
        }
      }
      stocksEl.innerHTML = pipsHtml;
      cardEl.style.opacity = f.stocks > 0 ? '1' : '0.42';
    }
  }

  function updateWorldProjections(simState, camera) {
    if (!simState || !camera) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const menusOpen =
      splashScreen.style.display !== 'none' ||
      selectOverlay.style.display !== 'none' ||
      onlineOverlay.style.display !== 'none';

    const proj = camera.projectionMatrix.elements;
    const mv = camera.matrixWorldInverse.elements;
    const projectPoint = (px, py, pz) => {
      const vx = mv[0] * px + mv[4] * py + mv[8] * pz + mv[12];
      const vy = mv[1] * px + mv[5] * py + mv[9] * pz + mv[13];
      const vz = mv[2] * px + mv[6] * py + mv[10] * pz + mv[14];
      const cw = proj[3] * vx + proj[7] * vy + proj[11] * vz + proj[15];
      if (Math.abs(cw) < 1e-4) return null;
      return {
        ndcX: (proj[0] * vx + proj[4] * vy + proj[8] * vz + proj[12]) / cw,
        ndcY: (proj[1] * vx + proj[5] * vy + proj[9] * vz + proj[13]) / cw,
      };
    };

    for (let i = 0; i < 4; i++) {
      const radarEl = radarEls[i];
      const tagEl = tagEls[i];
      const f = simState.fighters[i];
      if (!f || f.stocks <= 0 || f.respawnTimer > 0 || f.eliminated || menusOpen || f.hideFeetRing) {
        radarEl.style.display = 'none';
        tagEl.style.display = 'none';
        continue;
      }

      const def = FIGHTERS[f.fighterId] || FIGHTERS.santa;
      const bodyProj = projectPoint(f.x, f.y + 1.0, 0);
      const headProj = projectPoint(f.x, f.y + (def.height || 1.8) + 0.42, 0);

      if (!bodyProj || Math.abs(bodyProj.ndcX) > 1.02 || Math.abs(bodyProj.ndcY) > 1.02) {
        tagEl.style.display = 'none';
        if (bodyProj) {
          const sx = Math.max(36, Math.min(w - 36, (bodyProj.ndcX * 0.5 + 0.5) * w));
          const sy = Math.max(78, Math.min(h - 120, (-bodyProj.ndcY * 0.5 + 0.5) * h));
          radarEl.style.display = 'flex';
          radarEl.style.left = `${sx}px`;
          radarEl.style.top = `${sy}px`;
          radarEl.style.borderColor = def.accentHex;
          radarEl.innerHTML = `<span>${icons[f.fighterId] || '★'}</span><span style="font-size:9px;color:${pctColor(f.percent)}">${Math.round(f.percent)}%</span>`;
        } else {
          radarEl.style.display = 'none';
        }
      } else {
        radarEl.style.display = 'none';
        if (headProj) {
          const tx = (headProj.ndcX * 0.5 + 0.5) * w;
          const ty = (-headProj.ndcY * 0.5 + 0.5) * h;
          const col = SLOT_TAG_COLORS[f.slot % SLOT_TAG_COLORS.length];
          tagEl.style.display = 'block';
          tagEl.style.left = `${tx}px`;
          tagEl.style.top = `${Math.max(48, ty)}px`;
          tagEl.style.background = col;
          tagEl.style.color = '#071022';
          tagEl.textContent = f.isBot ? 'CPU' : `P${f.slot + 1}`;
        }
      }
    }
  }

  return {
    getSelections: () => ({ fighterId: selectedFighter, stageId: selectedStage, mode: selectedMode, stocks: selectedStocks, hazardsOn }),
    hideAllMenus() {
      splashScreen.style.display = 'none';
      selectOverlay.style.display = 'none';
      howtoOverlay.style.display = 'none';
      onlineOverlay.style.display = 'none';
      victoryOverlay.style.display = 'none';
      settingsOverlay.style.display = 'none';
    },
    showTitle() {
      splashScreen.style.display = 'flex';
      selectOverlay.style.display = 'none';
      onlineOverlay.style.display = 'none';
      victoryOverlay.style.display = 'none';
      root.querySelector('#sb-timer-pill').style.display = 'none';
    },
    showSelect() {
      splashScreen.style.display = 'none';
      selectOverlay.style.display = 'flex';
    },
    showOnlineLobby({ roomCode, inviteUrl, isHost, statusText, players }) {
      splashScreen.style.display = 'none';
      selectOverlay.style.display = 'none';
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
      updateWorldProjections(simState, camera);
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
      el.style.fontSize = isCrit ? '28px' : '18px';
      el.style.color = isCrit ? '#fde047' : '#ffffff';
      el.textContent = text;
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 740);
    },
    showVictory(simState) {
      const winner = simState.fighters.find((f) => f.slot === simState.winnerSlot) || simState.fighters[0];
      const def = FIGHTERS[winner?.fighterId] || FIGHTERS.santa;
      victoryOverlay.querySelector('#sb-victory-bust').src = busts[winner?.fighterId] || busts.santa;
      victoryOverlay.querySelector('#sb-victory-title').textContent = `${def.name.toUpperCase()} WINS!`;
      victoryOverlay.querySelector('#sb-victory-title').style.color = def.accentHex;
      victoryOverlay.querySelector('#sb-victory-stats').innerHTML = simState.fighters.map((f) => {
        const fd = FIGHTERS[f.fighterId];
        return `<div><b>${fd.name}</b> (${f.isBot ? 'CPU' : `P${f.slot + 1}`}) — KOs: <b>${f.kos || 0}</b> · Damage Dealt: <b>${Math.round(f.damageDealt || 0)}%</b></div>`;
      }).join('');
      victoryOverlay.style.display = 'flex';

      profile.matches += 1;
      const p1 = simState.fighters[0];
      if (p1) {
        profile.kos += p1.kos || 0;
        if (simState.winnerSlot === 0) profile.wins += 1;
      }
      saveProfile(profile);
      const pLine = splashScreen.querySelector('#sb-profile-line');
      if (pLine) {
        pLine.innerHTML = `Record: <b>${profile.wins}</b> Wins · <b>${profile.kos}</b> Star KOs · <b>${profile.matches}</b> Matches · 60 Hz Rollback Netcode`;
      }
    },
  };
}
