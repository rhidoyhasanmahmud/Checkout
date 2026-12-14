import unittest
from analyze import exact_interval, performance, summarize, sus


class AnalysisTest(unittest.TestCase):
    def test_intervals(self):
        self.assertAlmostEqual(exact_interval(0, 30)["exact95"][1], .1157033, places=6)
        self.assertAlmostEqual(exact_interval(30, 30)["exact95"][0], .8842967, places=6)
        self.assertAlmostEqual(exact_interval(13, 15)["exact95"][0], .5954, places=4)
        with self.assertRaises(ValueError):
            exact_interval(1, 0)

    def test_percentiles(self):
        self.assertIsNone(summarize([5]*99)["p95"])
        self.assertEqual(summarize(list(range(1, 101)))["p95"], 95)

    def test_sus(self):
        row = {"participant_id": "test", **{f"q{i}": "4" if i%2 else "2" for i in range(1,11)}}
        self.assertEqual(sus([row])["mean"], 75)
        repeated = sus([row, dict(row, participant_id="other")])
        self.assertEqual(repeated["distinct_patterns"], 1)
        self.assertEqual(repeated["score_counts"], {75: 2})
        with self.assertRaises(ValueError):
            sus([row, row])
        with self.assertRaises(ValueError):
            sus([{**row, "q2": "2.2"}])

    def test_breakdown(self):
        row = dict(run=1, prepareMs=2, proveMs=20, submitMs=2, receiptMs=2, totalMs=26)
        data = {"environment":{"runs":1}, "samples":[row], "lifecycle":[]}
        self.assertEqual(performance(data)["samples"]["totalMs"]["median"], 26)
        row["totalMs"] = 25
        with self.assertRaises(ValueError):
            performance(data)
