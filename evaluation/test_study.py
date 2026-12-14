import json
import unittest

from report import DATA, browser_summary, render
from study import TASKS, biometric, workflows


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
                   decision="no_capture")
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
                        dict(row, trial_id="e", kind="impostor")]:
            with self.assertRaises(ValueError):
                biometric(data + [invalid])

    def test_report_is_derived_and_complete(self):
        anvil = json.loads((DATA/"anvil.json").read_text())
        browser = json.loads((DATA/"browser.json").read_text())
        self.assertEqual(render(anvil, browser), (DATA/"RESULTS.md").read_text())
        anvil["samples"][0]["gas"] = 400001
        with self.assertRaises(ValueError):
            render(anvil, browser)
        browser["samples"].pop()
        with self.assertRaises(ValueError):
            browser_summary(browser)
