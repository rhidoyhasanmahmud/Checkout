"""Summarize measurements or score de-identified SUS items. Python stdlib only."""
import argparse
import csv
import json
import math
import statistics
from collections import Counter
from pathlib import Path


def summarize(values):
    if not values or any(type(v) not in (int, float) or not math.isfinite(v) or v < 0 for v in values):
        raise ValueError("Expected non-negative finite measurements")
    v = sorted(values)
    return {"n": len(v), "mean": statistics.mean(v), "median": statistics.median(v),
            "sd": statistics.stdev(v) if len(v) > 1 else None,
            "p95": v[math.ceil(.95 * len(v)) - 1] if len(v) >= 100 else None}


def performance(data):
    result = {}
    n = data["environment"]["runs"]
    for group in ["samples", "lifecycle"]:
        rows = data[group]
        if group == "lifecycle" and not rows and n < 100:
            continue
        if not rows or [r["run"] for r in rows] != list(range(1, n + 1)):
            raise ValueError("Missing, duplicate or out-of-order run")
        if any(set(r) != set(rows[0]) for r in rows):
            raise ValueError("Inconsistent stage names")
        if group == "samples":
            for row in rows:
                stages = sum(row[k] for k in ["prepareMs", "proveMs", "submitMs", "receiptMs"])
                if not math.isclose(stages, row["totalMs"], abs_tol=1e-6):
                    raise ValueError("Inconsistent timing breakdown")
        result[group] = {k: summarize([r[k] for r in rows]) for k in rows[0] if k != "run"}
    return result


def sus(rows):
    ids = set()
    scores = []
    patterns = set()
    for row in rows:
        pid = row["participant_id"].strip()
        if not pid or pid in ids:
            raise ValueError("Missing or duplicate participant")
        ids.add(pid)
        raw = [row[f"q{i}"] for i in range(1, 11)]
        if any(q not in ("1", "2", "3", "4", "5") for q in raw):
            raise ValueError("Expected ten integer responses from 1 to 5")
        score = 2.5 * sum(int(q)-1 if i % 2 == 0 else 5-int(q) for i, q in enumerate(raw))
        scores.append(score)
        patterns.add(tuple(raw))
    return {"scores_in_row_order": scores, "distinct_patterns": len(patterns),
            "score_counts": dict(sorted(Counter(scores).items())), **summarize(scores)}


def exact_interval(k, n):
    """Two-sided Clopper-Pearson interval, assuming independent Bernoulli trials."""
    if not 0 <= k <= n or n < 1:
        raise ValueError("Invalid event count")

    def lower(successes):
        if not successes:
            return 0.0
        if successes == n:
            return .025 ** (1/n)
        # Invert Pr[X >= successes] = .025 using a log-scale binomial sum.
        coeff = [math.lgamma(n+1)-math.lgamma(i+1)-math.lgamma(n-i+1)
                 for i in range(successes, n+1)]
        lo, hi = 0.0, 1.0
        for _ in range(52):
            p = (lo+hi)/2
            a, b = math.log(p), math.log1p(-p)
            tail = math.fsum(math.exp(c + i*a + (n-i)*b) for i,c in enumerate(coeff, successes))
            if tail < .025:
                lo = p
            else:
                hi = p
        return (lo+hi)/2

    return {"events": k, "trials": n, "rate": k/n, "exact95": [lower(k), 1-lower(n-k)]}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    cmd = parser.add_subparsers(dest="command", required=True)
    for name in ("performance", "sus"):
        cmd.add_parser(name).add_argument("file", type=Path)
    interval = cmd.add_parser("interval")
    interval.add_argument("events", type=int)
    interval.add_argument("trials", type=int)
    args = parser.parse_args()
    if args.command == "interval":
        result = exact_interval(args.events, args.trials)
    elif args.command == "sus":
        with args.file.open(encoding="utf-8-sig", newline="") as f:
            result = sus(csv.DictReader(f))
    else:
        result = performance(json.loads(args.file.read_text()))
    print(json.dumps(result, indent=2, allow_nan=False))
