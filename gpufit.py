#!/usr/bin/env python3
"""gpufit: which local AI models fit on your GPU.

Reads nvidia-smi output and prints which model sizes fit in the free video
memory at fp16, int8 and int4. Weights only, plus a fixed overhead allowance:
read the "What this does not do" section of the README before trusting a row.

    python3 gpufit.py
    python3 gpufit.py --file smi.txt
    python3 gpufit.py --total 12288 --used 512 --overhead 1.5
"""

import argparse
import re
import subprocess
import sys

MIB_PER_GB = 1024
DEFAULT_OVERHEAD_GB = 1.5
SIZES = [0.5, 1, 3, 7, 8, 13, 30, 70]
QUANTS = [("fp16", 2.0), ("int8", 1.0), ("int4", 0.5)]

NAME_RE = re.compile(r"^\|\s*\d+\s+(.+?)\s{2,}(?:On|Off|N/A)\s*\|")
MEM_RE = re.compile(r"(\d+)\s*MiB\s*/\s*(\d+)\s*MiB")
BUS_RE = re.compile(
    r"^[0-9a-f:.]+\s+(?:VGA compatible controller|3D controller|Display controller)"
    r"(?:\s*\[[^\]]*\])?:\s*(.+)$",
    re.I,
)


def parse(text):
    """Return a list of cards: {'name', 'total_mib', 'used_mib'}, plus notes."""
    names, mems, bus_names = [], [], []
    for line in text.splitlines():
        hit = NAME_RE.match(line)
        if hit:
            names.append(hit.group(1).strip())
        for m in MEM_RE.finditer(line):
            mems.append((int(m.group(1)), int(m.group(2))))
        bus = BUS_RE.match(line)
        if bus:
            bus_names.append(bus.group(1).strip())

    cards, notes = [], []
    for i, (used, total) in enumerate(mems):
        cards.append({
            "name": names[i] if i < len(names) else "GPU %d" % i,
            "total_mib": total,
            "used_mib": used,
        })

    if not cards:
        first_mib = re.search(r"(\d{3,6})\s*MiB", text, re.I)
        if first_mib:
            cards.append({
                "name": names[0] if names else (bus_names[0] if bus_names else "GPU 0"),
                "total_mib": int(first_mib.group(1)),
                "used_mib": 0,
            })
            notes.append(
                'No "used / total" pair found, so I read the first MiB number as the '
                "total and assumed nothing else is using the card."
            )
        elif bus_names:
            cards.append({"name": bus_names[0], "total_mib": None, "used_mib": None})
            notes.append(
                "That looks like lspci output: it names the card but does not say how "
                "much memory it has. Paste the nvidia-smi table, or pass --total."
            )
    return cards, notes


def free_gb(card, reserve_gb=0.0):
    if card["total_mib"] is None:
        return None
    free = (card["total_mib"] - card["used_mib"]) / MIB_PER_GB
    return max(0.0, free - reserve_gb)


def need_gb(params_b, bytes_per_param, overhead_gb):
    return params_b * bytes_per_param + overhead_gb


def verdict(need, free):
    if free is None or free <= 0:
        return "unknown"
    if need <= free * 0.9:
        return "fits"
    if need <= free:
        return "close"
    return "no"


def size_label(params):
    return ("%gB" % params)


def report(cards, overhead_gb, reserve_gb):
    out = []
    for card in cards:
        free = free_gb(card, reserve_gb)
        if card["total_mib"] is None:
            out.append("%s: memory unknown, so nothing to work out." % card["name"])
            continue
        out.append(
            "%s  ·  %d MiB total, %d MiB used, %.1f GB free"
            % (card["name"], card["total_mib"], card["used_mib"], free)
        )
        out.append("")
        header = "  %-6s" % "model" + "".join(
            "  %-16s" % ("%s (%g B/param)" % (q, b)) for q, b in QUANTS
        )
        out.append(header)
        for params in SIZES:
            row = "  %-6s" % size_label(params)
            for _, bpp in QUANTS:
                need = need_gb(params, bpp, overhead_gb)
                row += "  %-16s" % ("%.1f GB  %s" % (need, verdict(need, free)))
            out.append(row)
        out.append("")
    return "\n".join(out)


def main(argv=None):
    ap = argparse.ArgumentParser(description="Which local AI models fit on your GPU.")
    ap.add_argument("--file", help="read saved nvidia-smi output from this file")
    ap.add_argument("--total", type=int, help="total VRAM in MiB, if you are not on the machine")
    ap.add_argument("--used", type=int, default=0, help="used VRAM in MiB (default 0)")
    ap.add_argument("--overhead", type=float, default=DEFAULT_OVERHEAD_GB,
                    help="GB allowed for KV cache, context and framework (default %.1f)" % DEFAULT_OVERHEAD_GB)
    ap.add_argument("--reserve", type=float, default=0.0,
                    help="GB to leave free (default 0)")
    args = ap.parse_args(argv)

    notes = []
    if args.total is not None:
        cards = [{"name": "GPU (numbers you gave)", "total_mib": args.total, "used_mib": args.used}]
    elif args.file:
        try:
            with open(args.file, "r", encoding="utf-8", errors="replace") as fh:
                text = fh.read()
        except OSError as exc:
            print("cannot read %s: %s" % (args.file, exc), file=sys.stderr)
            return 2
        cards, notes = parse(text)
    else:
        try:
            text = subprocess.run(
                ["nvidia-smi"], capture_output=True, text=True, check=False
            ).stdout
        except FileNotFoundError:
            print(
                "nvidia-smi is not on this machine. Save its output to a file and use "
                "--file, or pass --total and --used.",
                file=sys.stderr,
            )
            return 2
        cards, notes = parse(text)

    if not cards:
        print(
            "I could not find any memory numbers in that. Paste the nvidia-smi table, "
            "or pass --total <MiB>.",
            file=sys.stderr,
        )
        return 2

    print(report(cards, args.overhead, args.reserve))
    for note in notes:
        print("note: " + note)
    print("Weights plus a %.1f GB overhead. Context length, batch size and the runtime "
          "all move the real number." % args.overhead)
    return 0


if __name__ == "__main__":
    sys.exit(main())
