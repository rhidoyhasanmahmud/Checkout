import json
import unittest

from report import DATA, browser_summary, paired_summary, render
from study import TASKS, biometric, network, workflows


class StudyTest(unittest.TestCase):
    def test_assistance_and_missing_attempts(self):
        rows = [dict(participant_id="p", task=t, outcome="success", reason_code="", elapsed_ms="3")
                for t in sorted(TASKS)]
        rows[-1].update(outcome="assisted", reason_code="support")
        result = workflows(rows)
        self.assertEqual(result["pin_reset"]["events"], 0)
        self.assertEqual(result["pin_reset"]["trials"], 1)
        self.assertIsNone(result["pin_reset"]["success_ms"])
        for broken in [rows[:-1], rows + [rows[0]], []]:
            with self.assertRaises(ValueError):
                workflows(broken)

    def test_separate_captures_and_subjects(self):
        row = dict(kind="genuine", trial_id="a", split="held_out", source_id="s", target_id="s",
                   decision="no_capture", session="S1", lighting="normal", device_group="mobile")
        data = [row, dict(row, trial_id="b", decision="reject"),
                dict(row, trial_id="c", kind="print", decision="accept"),
                dict(row, trial_id="d", source_id="t", kind="impostor", decision="reject")]
        output = biometric(data)
        self.assertEqual(output["genuine"]["FRR"], 1)
        self.assertEqual(output["genuine"]["capture_failures"], 1)
        self.assertEqual(output["impostor"]["FAR"], 0)
        self.assertEqual(output["print"]["presentation_acceptance"], 1)
        self.assertIsNone(biometric([row])["genuine"]["FRR"])
        for invalid in [row, dict(row, trial_id="e", split="development"),
                        dict(row, trial_id="e", device_group=" "),
                        dict(row, trial_id="e", session=""),
                        dict(row, trial_id="e", lighting=""),
                        dict(row, trial_id="e", kind="impostor")]:
            with self.assertRaises(ValueError):
                biometric(data + [invalid])

    def test_non_start_clock(self):
        rows = [dict(participant_id="p", task=t, outcome="not_started",
                     reason_code="prerequisite", elapsed_ms="0") for t in sorted(TASKS)]
        self.assertIsNone(workflows(rows)["payment"]["success_ms"])
        rows[0]["elapsed_ms"] = "100"
        with self.assertRaises(ValueError):
            workflows(rows)

    def test_pairs_preserve_wallet_and_proving_key(self):
        data = json.loads((DATA/"paired.json").read_text())
        key = data["environment"]["artifacts"]
        with self.assertRaises(ValueError):
            paired_summary(data, [])
        for i, row in enumerate(data["pairs"]):
            row["registerMs"], row["paymentMs"] = [(11, 1), (1, 4), (6, 9)][i % 3]
        self.assertEqual(paired_summary(data, key)["medianDeltaMs"], 3)
        first = data["pairs"][0]
        for change in [dict(run=2), dict(paymentMs=-1), dict(paymentGas=400001),
                       dict(registerMs=float("nan")), dict(registerGas=0)]:
            data["pairs"][0] = dict(first, **change)
            with self.assertRaises(ValueError):
                paired_summary(data, key)
        data["pairs"][0] = first
        data["pairs"].pop()
        with self.assertRaises(ValueError):
            paired_summary(data, key)

    def test_reported_network_data(self):
        tx = "0x" + "ab" * 32
        base = dict(run_id="one", chain_id="31337", network="local", operation="pay",
                    status="success", tx_hash=tx, block_number="3", confirmations="1",
                    gas_used="280000", prompt_to_display_ms="86", submit_to_hash_ms="4",
                    hash_to_receipt_ms="10")
        other = dict(base, run_id="two", tx_hash="", submit_to_hash_ms="")
        simulation = dict(base, run_id="three", tx_hash="", status="simulation", block_number="",
                          confirmations="", gas_used="", submit_to_hash_ms="", hash_to_receipt_ms="")
        report = network([base, other, simulation])
        self.assertNotIn(tx, json.dumps(report))
        self.assertEqual(report["receipt_verification"], "not performed")
        summary = report["groups"][0]
        self.assertEqual(summary["reported_outcomes"], {"success": 2, "simulation": 1})
        self.assertEqual(summary["successes_with_hash"], 1)
        self.assertEqual(summary["success_submit_to_receipt_ms"]["median"], 14)
        self.assertEqual(summary["success_submit_to_receipt_ms"]["n"], 1)
        self.assertEqual(summary["success_prompt_to_display_ms"]["n"], 2)
        for broken in [[], [base, other, other], [base, dict(base, run_id="two")],
                       [dict(base, tx_hash="0x1")], [dict(base, hash_to_receipt_ms="nan")],
                       [dict(simulation, tx_hash=tx)], [dict(simulation, gas_used="1")]]:
            with self.assertRaises(ValueError):
                network(broken)

    def test_report_is_derived_and_complete(self):
        anvil = json.loads((DATA/"anvil.json").read_text())
        browser = json.loads((DATA/"browser.json").read_text())
        paired = json.loads((DATA/"paired.json").read_text())
        self.assertEqual(render(anvil, browser, paired), (DATA/"RESULTS.md").read_text())
        anvil["samples"][0]["gas"] = 400001
        with self.assertRaises(ValueError):
            render(anvil, browser, paired)
        browser["samples"].pop()
        with self.assertRaises(ValueError):
            browser_summary(browser)
