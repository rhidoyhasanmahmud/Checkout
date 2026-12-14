"""Aggregate de-identified, consented study records. Never print subject IDs."""
import argparse
import csv
import json
import math
import re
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
        if not math.isfinite(ms) or ms < 0 or (status == "success" and ms == 0) or (
                status == "not_started" and ms != 0):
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
        if any(not (row.get(k) or "").strip() for k in ("device_group", "lighting", "session")):
            raise ValueError("Missing device group, lighting or session")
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
            groups[kind].append((target, source, row["decision"]))
    if not groups:
        raise ValueError("No held-out data")
    out = {}
    for kind, items in groups.items():
        counts = Counter(d for _, _, d in items)
        decisions = len(items) - counts["no_capture"]
        # For negatives the denominator excludes failures to acquire. The attempt
        # rate below also shows end-to-end interface outcomes with failures.
        errors = counts["reject"] if kind == "genuine" else counts["accept"]
        metric = {"genuine": "FRR", "impostor": "FAR"}.get(kind, "presentation_acceptance")
        out[kind] = {"attempts": len(items), "targets": len({t for t, _, _ in items}),
                     "sources": len({s for _, s, _ in items}),
                     "capture_failures": counts["no_capture"], "decisions": decisions,
                     "accepted": counts["accept"], "rejected": counts["reject"],
                     metric: errors/decisions if decisions else None,
                     "accepted_per_attempt": counts["accept"]/len(items)}
    return out


def network(records):
    """Check reported test runs. No RPC lookups or inference from transaction hashes."""
    outcomes = {"success", "reverted", "pending", "failed_before_submission", "simulation"}
    operations = {"register", "delegate", "bind_email", "pay", "reset", "revoke"}
    seen, hashes, groups = set(), set(), defaultdict(list)
    for row in records:
        run = row["run_id"].strip()
        chain, operation, status = row["chain_id"].strip(), row["operation"], row["status"]
        tx = row["tx_hash"].strip().lower()
        if (not run or run in seen or not re.fullmatch(r"[1-9][0-9]*", chain)
                or not row["network"].strip() or operation not in operations or status not in outcomes):
            raise ValueError("Invalid or duplicate network record")
        if tx:
            if (not re.fullmatch(r"0x[0-9a-f]{64}", tx) or (chain, tx) in hashes
                    or status in {"simulation", "failed_before_submission"}):
                raise ValueError("Invalid, repeated or out-of-scope transaction hash")
            hashes.add((chain, tx))
        for key in ("gas_used", "block_number", "confirmations"):
            raw = row[key].strip()
            if raw and (status not in {"success", "reverted"} or not re.fullmatch(r"[0-9]+", raw)):
                raise ValueError("Unexpected or invalid receipt field")
        times = {}
        for key in ("prompt_to_display_ms", "submit_to_hash_ms", "hash_to_receipt_ms"):
            raw = row[key].strip()
            if raw:
                ms = float(raw)
                if (not math.isfinite(ms) or ms < 0
                        or (key == "hash_to_receipt_ms" and status not in {"success", "reverted"})
                        or (key == "submit_to_hash_ms" and status in {"simulation", "failed_before_submission"})):
                    raise ValueError("Unexpected or invalid timing")
                times[key] = ms
        groups[(chain, operation)].append((status, bool(tx), times))
        seen.add(run)
    if not groups:
        raise ValueError("Empty network record")
    out = []
    for (chain, operation), group in sorted(groups.items()):
        success = [t for s, _, t in group if s == "success"]
        paired = [t["submit_to_hash_ms"] + t["hash_to_receipt_ms"] for t in success
                  if "submit_to_hash_ms" in t and "hash_to_receipt_ms" in t]
        display = [t["prompt_to_display_ms"] for t in success if "prompt_to_display_ms" in t]
        out.append({"chain_id": chain, "operation": operation,
                    "reported_outcomes": dict(Counter(s for s, _, _ in group)),
                    "successes_with_hash": sum(s == "success" and present for s, present, _ in group),
                    "success_submit_to_receipt_ms": summarize(paired) if paired else None,
                    "success_prompt_to_display_ms": summarize(display) if display else None})
    return {"receipt_verification": "not performed", "groups": out}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    methods = {"workflows": workflows, "biometric": biometric, "network": network}
    parser.add_argument("kind", choices=methods)
    parser.add_argument("csv_file", type=Path)
    args = parser.parse_args()
    fn = methods[args.kind]
    print(json.dumps(fn(rows(args.csv_file)), allow_nan=False, indent=2, sort_keys=True))
