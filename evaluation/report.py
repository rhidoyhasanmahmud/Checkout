"""Generate reproducible component timings and check local gas regression ceilings."""
import argparse
import json
from pathlib import Path

from analyze import performance, summarize

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "performance"
STAGES = [
    ("Registration", "register", 370000),
    ("Designation", "delegate", 50000),
    ("Bind email", "bindEmail", 90000),
    ("Reset with mock approval", "resetMock", 340000),
    ("Repeated reset (reverted)", "revertedReset", 50000),
]


def browser_summary(browser):
    samples = browser["samples"]
    n = browser["environment"]["runs"]
    fields = {"run", "proveMs", "verifyMs", "virtualAssertionMs"}
    if n < 100 or [r["run"] for r in samples] != list(range(1, n+1)):
        raise ValueError("Incomplete browser series")
    if any(set(row) != fields for row in samples):
        raise ValueError("Unexpected or incomplete browser measurement")
    return {k: summarize([row[k] for row in samples]) for k in sorted(fields - {"run"})}


def check_gas(data):
    for group, key, ceiling in [("samples", "gas", 400000)] + [
            ("lifecycle", k + "Gas", limit) for _, k, limit in STAGES]:
        values = [r[key] for r in data[group]]
        if not values or any(type(x) is not int or x <= 0 or x > ceiling for x in values):
            raise ValueError(f"Missing, invalid or over-budget {key}")


def render(anvil, browser):
    if anvil["environment"]["runs"] < 100:
        raise ValueError("A report requires 100 completed trials per local series")
    if not any(line.startswith(browser["environment"]["zkeySha256"] + "  ") and
               line.endswith("pinVerification.zkey") for line in anvil["environment"]["artifacts"]):
        raise ValueError("Different proving keys")
    check_gas(anvil)
    a = performance(anvil)
    b = browser_summary(browser)
    out = ["# Component measurements", "",
           "Generated with `python3 evaluation/report.py` from [Anvil](anvil.json) and "
           "[Chromium](browser.json). See [measurement boundaries](README.md) before comparing rows.", "",
           "| Stage | n | Median ms | Mean ms | Sample SD ms | p95 ms | Median gas | Local gas ceiling |",
           "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |"]

    def add(label, times, gas=None, limit=None):
        values = [f"{times[k]:,.2f}" for k in ("median", "mean", "sd", "p95")]
        out.append(f"| {label} | {times['n']} | " + " | ".join(values) +
                   (f" | {gas['median']:,.0f} | {limit:,} |" if gas else " | — | — |"))

    for name, k, cap in STAGES:
        add(name, a["lifecycle"][k+"Ms"], a["lifecycle"][k+"Gas"], cap)
    for k, name in [("proveMs", "Node proof"), ("separateVerifyMs", "Separate Node verification")]:
        add(name, a["samples"][k])
    add("Local payment through receipt", a["samples"]["totalMs"], a["samples"]["gas"], 400000)
    for k, name in [("proveMs", "Browser proof"), ("verifyMs", "Browser verification"),
                    ("virtualAssertionMs", "Virtual WebAuthn assertion")]:
        add(name, b[k])
    out += ["", "The virtual authenticator automates user presence and verification. "
            "It measures only assertion acquisition. It excludes human interaction and settlement. "
            "The payment total uses each run's timestamps. Separate verification is excluded.", ""]
    return "\n".join(out)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--anvil", type=Path, default=DATA/"anvil.json")
    parser.add_argument("--browser", type=Path, default=DATA/"browser.json")
    args = parser.parse_args()
    report = render(json.loads(args.anvil.read_text()), json.loads(args.browser.read_text()))
    if args.check:
        if (DATA/"RESULTS.md").read_text() != report:
            raise SystemExit("Results differ from checked-in measurements")
    else:
        print(report, end="")
