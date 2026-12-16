#!/usr/bin/env python3
r"""Master headless Blender 5.2.4 LTS asset forge for Season's Beatings.

Run via:
  & "C:\GameDev\apps\blender\blender.exe" -b --python scripts/blender/build_all_assets.py
"""

from __future__ import annotations

import json
from pathlib import Path
import sys
import time

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from build_santa import build_santa  # noqa: E402
from build_bunny import build_bunny  # noqa: E402
from build_leprechaun import build_leprechaun  # noqa: E402
from build_cupid import build_cupid  # noqa: E402
from build_projectiles import build_all_projectiles  # noqa: E402
from build_stages import build_all_stages  # noqa: E402
import char_kit as ck  # noqa: E402


def main():
    t0 = time.time()
    print("=" * 72)
    print("Season's Beatings — AAA Blender 5.2.4 LTS Character & Projectile Forge")
    print("=" * 72)

    results = []
    for label, fn in [
        ("St. Nick (fighter_santa)", build_santa),
        ("Hopper (fighter_bunny)", build_bunny),
        ("Finnegan (fighter_leprechaun)", build_leprechaun),
        ("Eros (fighter_cupid)", build_cupid),
    ]:
        print(f"\n>>> Forging {label} ...")
        res = fn(dump_qa=True)
        results.append(res)

    print("\n>>> Forging 5 Sculpted 3D Projectiles ...")
    proj_results = build_all_projectiles(dump_qa=True)
    results.extend(proj_results)

    print("\n>>> Forging 4 Sculpted 3D Holiday Stage Dioramas ...")
    stage_results = build_all_stages()
    results.extend(stage_results)

    summary_path = ck.TMP_DIR / "build_summary.json"
    summary_path.parent.mkdir(parents=True, exist_ok=True)
    summary_path.write_text(json.dumps(results, indent=2), encoding="utf-8")

    elapsed = time.time() - t0
    print("\n" + "=" * 72)
    print(f"[OK] Built all {len(results)} GLB assets in {elapsed:.1f}s!")
    print("=" * 72)


if __name__ == "__main__":
    main()
