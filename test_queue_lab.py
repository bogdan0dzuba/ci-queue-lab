import json
import unittest

from queue_lab import schedule, unique


class ScheduleTests(unittest.TestCase):
    def test_example(self):
        with open("example.json") as source:
            jobs = json.load(source)
        self.assertEqual(schedule(jobs, 1)["elapsed"], 25)
        plan = schedule(jobs, 2)
        self.assertEqual((plan["elapsed"], plan["total_wait"]), (17, 3))
        self.assertEqual(plan["jobs"]["package"]["start"], 15)

    def test_ready_before_newly_released(self):
        jobs = {"child": dict(seconds=1, needs=["parent"]),
                "parent": dict(seconds=2), "waiting": dict(seconds=3)}
        self.assertEqual(schedule(jobs, 1)["jobs"]["child"]["wait"], 3)

    def test_cycle_after_partial_progress(self):
        jobs = {"a": dict(seconds=1), "b": dict(seconds=1, needs=["b"])}
        with self.assertRaisesRegex(ValueError, "cycle"):
            schedule(jobs, 2)

    def test_invalid_inputs(self):
        for spec in ({"seconds": 0}, {"seconds": True}, {"seconds": 1, "need": []},
                     {"seconds": 1, "needs": ["missing"]},
                     {"seconds": 1, "needs": ["x", "x"]}):
            with self.subTest(spec=spec), self.assertRaises(ValueError):
                schedule({"x": dict(seconds=1), "y": spec}, 1)
        with self.assertRaises(ValueError):
            schedule({"x": dict(seconds=1)}, 0)
        with self.assertRaises(ValueError):
            json.loads('{"x":1,"x":2}', object_pairs_hook=unique)
