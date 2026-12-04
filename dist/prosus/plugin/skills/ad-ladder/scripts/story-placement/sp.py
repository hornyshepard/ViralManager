#!/usr/bin/env python3
"""Story placement helpers.

  sp.py beats <seconds> [--serial]   the timing grid (cold audience by default; --serial = known audience)
  sp.py score <13 numbers>           the check (0, 1 or 2 each), total and verdict
"""
import sys

CHECKS = [
    "hook", "pace", "cast", "pain line", "bridge", "weight",
    "claim + proof", "seeds", "interaction", "works muted", "claims and rights",
    "vetoes and house rules", "cold viewer",
]
STOPS = (10, 11, 12)   # claims and rights, vetoes, cold viewer: a 0 stops everything

# cold audience (the default since 2 Dec 2026, after the first colleague feedback): the product by 30 %
COLD = [
    (0.00, 0.10, "the situation everyone recognises + what it is about, readable muted"),
    (0.10, 0.30, "the product or its idea enters as the answer (by 30 % at the latest), brand name on screen"),
    (0.30, 0.70, "the story goes on with the product in it: it works, the proof, the escalation"),
    (0.70, 0.85, "the payoff: the contrast, the twist, the life after"),
    (0.85, 1.00, "the message in one plain line + the interaction (with its reason) + where to get it"),
]

# (start share, end share, role)
GRID = [
    (0.00, 0.05, "hook: the conflict, readable muted"),
    (0.05, 0.50, "escalation: {n} beat(s), a payoff or turn every 3-8 s"),
    (0.50, 0.60, "pain line said by a character, then the biggest absurd move"),
    (0.60, 0.68, "product entrance, with the weight of the biggest beat"),
    (0.68, 0.85, "claim in voice + proof on screen"),
    (0.85, 0.92, "callback gag"),
    (0.92, 1.00, "interaction ask in character + where to get it"),
]


def beats_cold(seconds: float) -> None:
    print(f"{seconds:g} s video, cold audience: product by {0.30 * seconds:.0f} s")
    start = 0.0
    for a, b, role in COLD:
        end = max(3.0, b * seconds) if a == 0 else max(start + 1.0, b * seconds)
        print(f"  {start:5.1f}-{end:5.1f} s  {role}")
        start = end
    print("  then: the cold viewer test on the brief (references/story-placement/cold-viewer-test.md)")


def beats(seconds: float) -> None:
    n = 1 if seconds < 25 else 2 if seconds < 50 else 3
    hook = max(3.0, 0.05 * seconds)
    print(f"{seconds:g} s video, {n} escalation beat(s); seeds 2-4 before {0.60 * seconds:.0f} s")
    for a, b, role in GRID:
        start = hook if a == 0.05 else a * seconds
        end = hook if b == 0.05 else b * seconds
        print(f"  {start:5.1f}-{end:5.1f} s  {role.format(n=n)}")
    if n > 1:
        span = (0.50 * seconds - hook) / n
        cuts = ", ".join(f"{hook + i * span:.0f}-{hook + (i + 1) * span:.0f} s" for i in range(n))
        print(f"  escalation beats: {cuts}")
    if seconds < 50:
        print("  under 50 s: merge the pain line into the last beat, or (service/app) let the product in action be the big move")


def score(values: list) -> None:
    if len(values) != len(CHECKS):
        sys.exit(f"need {len(CHECKS)} numbers ({', '.join(CHECKS)}), got {len(values)}")
    try:
        nums = [int(v) for v in values]
    except ValueError:
        sys.exit("numbers must be 0, 1 or 2")
    if any(v not in (0, 1, 2) for v in nums):
        sys.exit("numbers must be 0, 1 or 2")
    for name, v in zip(CHECKS, nums):
        print(f"  {v}  {name}")
    total = sum(nums)
    if any(nums[i] == 0 for i in STOPS):
        verdict = "STOP: a claim, right, veto or house rule is broken, or a stranger cannot tell what it is; fix it first"
    elif total >= 19:
        verdict = "GO" + ("" if nums[4] == 2 else " (but look again at the bridge: the product is not yet the ending)")
    elif total >= 15:
        verdict = "FIX the lowest checks, then score again"
    else:
        verdict = "DROP this premise or change the engine"
    print(f"total {total}/26 -> {verdict}")


def main() -> None:
    if len(sys.argv) < 3 or sys.argv[1] not in ("beats", "score"):
        sys.exit(__doc__)
    if sys.argv[1] == "beats":
        (beats if "--serial" in sys.argv else beats_cold)(float(sys.argv[2]))
    else:
        score(sys.argv[2:])


if __name__ == "__main__":
    main()
