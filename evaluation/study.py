"""Aggregate de-identified, consented study records. Never print subject IDs."""
import argparse
import csv
import json
import math
from collections import Counter, defaultdict
from pathlib import Path

from analyze import exact_interval, summarize

TASKS = {"enrollment", "payment", "pin_reset"}
KINDS = {"genuine", "impostor", "print", "screen", "replay"}


def rows(path):
    with path.open(encoding="utf-8-sig", newline="") as file:
        yield from csv.DictReader(file)


def workflows(records):
    """One first attempt per participant per assigned task, including failures."""
    people = defaultdict(set)
    events = defaultdict(list)
    for r in records:
        person, task, status = r["participant_id"].strip(), r["task"], r["outcome"]
        if not person or task not in TASKS or task in people[person]:
            raise ValueError("Missing ID, unknown task or repeated first attempt")
        if status not in {"success", "failed", "assisted", "timeout", "not_started"}:
            raise ValueError("Unexpected outcome")
        if status != "success" and not r["reason_code"].strip():
            raise ValueError("Record why the task did not complete independently")
        ms = float(r["elapsed_ms"])
        if not math.isfinite(ms) or ms < 0 or (status == "success" and ms == 0):
            raise ValueError("Invalid time")
        people[person].add(task)
        events[task].append((status, ms))
    if not people or any(tasks != TASKS for tasks in people.values()):
        raise ValueError("Record each assigned task, including non-starts")
    out = {}
    for task, items in events.items():
        times = [ms for status, ms in items if status == "success"]
        out[task] = {**exact_interval(len(times), len(items)),
                     "outcomes": dict(Counter(status for status, _ in items)),
                     "success_ms": summarize(times) if times else None}
    return out


def biometric(records):
    """Keep capture failures and presentation types visible. No images or templates."""
    seen, partitions, groups = set(), defaultdict(set), defaultdict(list)
    for row in records:
        trial, kind, split = row["trial_id"].strip(), row["kind"], row["split"]
        target, source = row["target_id"].strip(), row["source_id"].strip()
        if not trial or trial in seen or not source or not target or kind not in KINDS:
            raise ValueError("Invalid trial, subject or presentation kind")
        if split not in ("development", "held_out"):
            raise ValueError("Unknown split")
        if kind in {"genuine", "impostor"} and (source == target) != (kind == "genuine"):
            raise ValueError("Incorrect identity pairing")
        for key in (source, target):
            partitions[key].add(split)
            if len(partitions[key]) > 1:
                raise ValueError("Development and held-out identities overlap")
        if row["decision"] not in {"accept", "reject", "no_capture"}:
            raise ValueError("Unknown decision")
        seen.add(trial)
        if split == "held_out":
            groups[kind].append((target, row["decision"]))
    if not groups:
        raise ValueError("No held-out data")
    out = {}
    for kind, items in groups.items():
        counts = Counter(d for _, d in items)
        decisions = len(items) - counts["no_capture"]
        # For negatives the denominator excludes failures to acquire. The attempt
        # rate below also shows end-to-end interface outcomes with failures.
        errors = counts["reject"] if kind == "genuine" else counts["accept"]
        metric = {"genuine": "FRR", "impostor": "FAR"}.get(kind, "presentation_acceptance")
        out[kind] = {"attempts": len(items), "targets": len(set(t for t, _ in items)),
                     "capture_failures": counts["no_capture"], "decisions": decisions,
                     "accepted": counts["accept"], "rejected": counts["reject"],
                     metric: errors/decisions if decisions else None,
                     "accepted_per_attempt": counts["accept"]/len(items)}
    return out


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("kind", choices=("workflows", "biometric"))
    parser.add_argument("csv_file", type=Path)
    args = parser.parse_args()
    fn = workflows if args.kind == "workflows" else biometric
    print(json.dumps(fn(rows(args.csv_file)), allow_nan=False, indent=2, sort_keys=True))
