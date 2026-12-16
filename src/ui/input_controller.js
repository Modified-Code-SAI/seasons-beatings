/**
 * Season's Beatings — Unified Keyboard + HTML5 Gamepad Input Controller
 * Samples ergonomic Smash-style keyboard bindings (P1 + Local P2) and standard Gamepads
 * (Xbox, PlayStation, Switch Pro, GameCube USB) into compact 16-bit INPUT_BITS masks.
 */

import { INPUT_BITS } from '../core/contracts.js';

const P1_KEYS = {
  left: ['KeyA'],
  right: ['KeyD'],
  up: ['KeyW'],
  down: ['KeyS'],
  jump: ['Space', 'KeyW'],
  attack: ['KeyJ', 'KeyZ'],
  special: ['KeyK', 'KeyX'],
  shield: ['KeyL', 'ShiftLeft', 'KeyC'],
  grab: ['KeyU', 'KeyV'],
  smash: ['KeyI', 'KeyQ'],
  ultimate: ['KeyR', 'KeyE'],
  taunt: ['Digit1'],
};

const P2_KEYS = {
  left: ['ArrowLeft'],
  right: ['ArrowRight'],
  up: ['ArrowUp'],
  down: ['ArrowDown'],
  jump: ['ArrowUp', 'Numpad0', 'Slash'],
  attack: ['Numpad1', 'Comma'],
  special: ['Numpad2', 'Period'],
  shield: ['Numpad3', 'ShiftRight', 'Semicolon'],
  grab: ['Numpad4', 'Quote'],
  smash: ['Numpad5', 'BracketRight'],
  ultimate: ['Numpad6', 'Enter'],
  taunt: ['Numpad9'],
};

// Also allow Arrow keys for P1 when playing Solo / Online (not Local 2P)
const SOLO_EXTRA_KEYS = {
  left: ['ArrowLeft'],
  right: ['ArrowRight'],
  up: ['ArrowUp'],
  down: ['ArrowDown'],
  jump: ['ArrowUp'],
};

export class InputController {
  constructor() {
    this.downCodes = new Set();
    this.justPressed = new Set();
    this.touchBits = 0;
    this.tapJumpEnabled = true;
    this.local2PMode = false;
    this.gamepadAssignments = new Map(); // slot -> gamepad index

    this._onKeyDown = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault();
      }
      if (!this.downCodes.has(e.code)) {
        this.justPressed.add(e.code);
      }
      this.downCodes.add(e.code);
    };

    this._onKeyUp = (e) => {
      this.downCodes.delete(e.code);
    };

    this._onBlur = () => {
      this.downCodes.clear();
      this.justPressed.clear();
      this.touchBits = 0;
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this._onKeyDown, { passive: false });
      window.addEventListener('keyup', this._onKeyUp);
      window.addEventListener('blur', this._onBlur);
    }
  }

  setLocal2P(enabled) {
    this.local2PMode = Boolean(enabled);
  }

  setTapJump(enabled) {
    this.tapJumpEnabled = Boolean(enabled);
  }

  setTouchBit(bit, active) {
    if (active) this.touchBits |= bit;
    else this.touchBits &= ~bit;
  }

  clearTouchBits() {
    this.touchBits = 0;
  }

  _anyDown(codes) {
    for (const c of codes) {
      if (this.downCodes.has(c)) return true;
    }
    return false;
  }

  _sampleKeyboard(map, extra = null) {
    let bits = 0;
    const check = (key) => {
      if (this._anyDown(map[key])) return true;
      if (extra && extra[key] && this._anyDown(extra[key])) return true;
      return false;
    };

    if (check('left')) bits |= INPUT_BITS.LEFT;
    if (check('right')) bits |= INPUT_BITS.RIGHT;
    if (check('up')) bits |= INPUT_BITS.UP;
    if (check('down')) bits |= INPUT_BITS.DOWN;

    const jumpCodes = this.tapJumpEnabled
      ? map.jump
      : map.jump.filter((k) => k !== 'KeyW' && k !== 'ArrowUp');
    const extraJump = this.tapJumpEnabled && extra?.jump ? extra.jump : [];
    if (this._anyDown(jumpCodes) || this._anyDown(extraJump)) bits |= INPUT_BITS.JUMP;

    if (check('attack')) bits |= INPUT_BITS.ATTACK;
    if (check('special')) bits |= INPUT_BITS.SPECIAL;
    if (check('shield')) bits |= INPUT_BITS.SHIELD;
    if (check('grab')) bits |= INPUT_BITS.GRAB;
    if (check('smash')) bits |= INPUT_BITS.SMASH;
    if (check('ultimate')) bits |= INPUT_BITS.ULTIMATE;
    if (check('taunt')) bits |= INPUT_BITS.TAUNT;
    return bits;
  }

  _sampleGamepad(padIndex) {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return 0;
    const pads = navigator.getGamepads();
    const gp = pads?.[padIndex];
    if (!gp || !gp.connected) return 0;

    let bits = 0;
    const ax = gp.axes[0] || 0;
    const ay = gp.axes[1] || 0;
    const cx = gp.axes[2] || 0;
    const cy = gp.axes[3] || 0;
    const btn = (idx) => Boolean(gp.buttons[idx]?.pressed || (gp.buttons[idx]?.value || 0) > 0.35);

    // Left stick + D-pad (buttons 12..15)
    if (ax < -0.28 || btn(14)) bits |= INPUT_BITS.LEFT;
    if (ax > 0.28 || btn(15)) bits |= INPUT_BITS.RIGHT;
    if (ay < -0.35 || btn(12)) bits |= INPUT_BITS.UP;
    if (ay > 0.35 || btn(13)) bits |= INPUT_BITS.DOWN;

    // Jump: X (2), Y (3), or Tap-Up on stick
    if (btn(2) || btn(3) || (this.tapJumpEnabled && ay < -0.68)) bits |= INPUT_BITS.JUMP;
    // Attack: A (0)
    if (btn(0)) bits |= INPUT_BITS.ATTACK;
    // Special: B (1)
    if (btn(1)) bits |= INPUT_BITS.SPECIAL;
    // Shield / Air Dodge: LT (6), RT (7)
    if (btn(6) || btn(7)) bits |= INPUT_BITS.SHIELD;
    // Grab: LB (4) or RB (5); Holiday Ultimate: LB+RB together!
    if (btn(4) && btn(5)) bits |= INPUT_BITS.ULTIMATE;
    else if (btn(4) || btn(5)) bits |= INPUT_BITS.GRAB;

    // Right Stick = Smash C-Stick!
    if (Math.hypot(cx, cy) > 0.55) {
      bits |= INPUT_BITS.SMASH;
      if (Math.abs(cx) >= Math.abs(cy)) {
        bits |= cx > 0 ? INPUT_BITS.RIGHT : INPUT_BITS.LEFT;
      } else {
        bits |= cy < 0 ? INPUT_BITS.UP : INPUT_BITS.DOWN;
      }
    }

    return bits;
  }

  sampleSlot(slotIdx = 0) {
    let bits = 0;
    if (slotIdx === 0) {
      bits |= this._sampleKeyboard(P1_KEYS, this.local2PMode ? null : SOLO_EXTRA_KEYS);
      bits |= this._sampleGamepad(0);
      bits |= this.touchBits;
    } else if (slotIdx === 1 && this.local2PMode) {
      bits |= this._sampleKeyboard(P2_KEYS, null);
      bits |= this._sampleGamepad(1);
    } else {
      bits |= this._sampleGamepad(slotIdx);
    }
    return bits;
  }

  getConnectedGamepadCount() {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return 0;
    const pads = navigator.getGamepads();
    let count = 0;
    for (const gp of pads || []) {
      if (gp && gp.connected) count++;
    }
    return count;
  }

  clearFrameEdges() {
    this.justPressed.clear();
  }

  dispose() {
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this._onKeyDown);
      window.removeEventListener('keyup', this._onKeyUp);
      window.removeEventListener('blur', this._onBlur);
    }
  }
}
