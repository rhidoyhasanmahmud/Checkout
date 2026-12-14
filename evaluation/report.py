"""Generate reproducible component timings and check local gas regression ceilings."""
import argparse
import json
import statistics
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


def paired_summary(data, artifacts):
    """Measure transaction intervals on the same disposable wallet, in fixed order."""
    env, rows = data["environment"], data["pairs"]
    if (env["chainId"] != 31337 or env["artifacts"] != artifacts or env["warmups"] != 5
            or type(env["runs"]) is not int or env["runs"] < 100
            or [r["run"] for r in rows] != list(range(1, env["runs"]+1))):
        raise ValueError("Invalid environment or incomplete pairs")
    fields = {"registerGas", "paymentGas", "registerMs", "paymentMs"}
    for row in rows:
        if set(row) != fields | {"run"} or type(row["run"]) is not int:
            raise ValueError("Incomplete or unexpected pair fields")
        for key, cap in (("registerGas", STAGES[0][2]), ("paymentGas", 400000)):
            if type(row[key]) is not int or not 0 < row[key] <= cap:
                raise ValueError("Invalid or over-budget gas in pair")
    result = {k: summarize([r[k] for r in rows]) for k in sorted(fields)}
    # Paired differences may be negative. Subtract within each wallet first.
    result["medianDeltaMs"] = statistics.median(r["paymentMs"] - r["registerMs"] for r in rows)
    return result


def render(anvil, browser, paired):
    if anvil["environment"]["runs"] < 100:
        raise ValueError("A report requires 100 completed trials per local series")
    if not any(line.startswith(browser["environment"]["zkeySha256"] + "  ") and
               line.endswith("pinVerification.zkey") for line in anvil["environment"]["artifacts"]):
        raise ValueError("Different proving keys")
    check_gas(anvil)
    a = performance(anvil)
    b = browser_summary(browser)
    pairs = paired_summary(paired, anvil["environment"]["artifacts"])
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
    out += ["## Transactions on the same wallet", "",
            "A [separate run](paired.json) times signing through first receipt after proof "
            "conversion for both calls. Each wallet registers first and then makes one "
            "sponsored payment. Five warm-up pairs are excluded.", "",
            "| Stage | n | Median ms | Mean ms | Sample SD ms | p95 ms | Median gas | Local gas ceiling |",
            "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |"]
    add("Owner register", pairs["registerMs"], pairs["registerGas"], STAGES[0][2])
    add("Sponsored agree", pairs["paymentMs"], pairs["paymentGas"], 400000)
    out += ["", f"Median of within-wallet differences (agree minus register) "
            f"is {pairs['medianDeltaMs']:+.2f} ms. Order, sender and state differ. "
            "This descriptive contrast excludes proving, provisioning, the camera and the user.", ""]
    return "\n".join(out)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--anvil", type=Path, default=DATA/"anvil.json")
    parser.add_argument("--browser", type=Path, default=DATA/"browser.json")
    parser.add_argument("--paired", type=Path, default=DATA/"paired.json")
    args = parser.parse_args()
    report = render(json.loads(args.anvil.read_text()), json.loads(args.browser.read_text()),
                    json.loads(args.paired.read_text()))
    if args.check:
        if (DATA/"RESULTS.md").read_text() != report:
            raise SystemExit("Results differ from checked-in measurements")
    else:
        print(report, end="")
