"""Compare the event simulation with an independent one-second clock."""
import argparse
import itertools
import time

from queue_lab import schedule


def reference(jobs, workers):
    pending = list(jobs)
    ready = []
    plan = {}
    now = 0
    while pending or ready:
        busy = {v["worker"] for v in plan.values() if v["end"] > now}
        for name in pending[:]:
            if all(p in plan and plan[p]["end"] <= now for p in jobs[name]["needs"]):
                ready.append((name, now))
                pending.remove(name)
        for worker in range(1, workers + 1):
            if ready and worker not in busy:
                name, released = ready.pop(0)
                plan[name] = dict(start=now, end=now + jobs[name]["seconds"],
                                  wait=now - released, worker=worker)
        now += 1
    return dict(jobs=plan, elapsed=max(v["end"] for v in plan.values()),
                total_wait=sum(v["wait"] for v in plan.values()))


def check(size):
    names = list("abcdef"[:size])
    edges = list(itertools.combinations(names, 2))
    count = 0
    for mask in range(1 << len(edges)):
        deps = {n: [] for n in names}
        for bit, (a, b) in enumerate(edges):
            if mask & (1 << bit):
                deps[b].append(a)
        for pattern in ([1] * size, [3, 1, 2, 4, 2, 1][:size]):
            jobs = {n: dict(needs=deps[n], seconds=t) for n, t in zip(names, pattern)}
            for workers in (1, 2, 3):
                if schedule(jobs, workers) != reference(jobs, workers):
                    raise AssertionError((jobs, workers))
                count += 1
    return count


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("size", type=int, choices=range(1, 7))
    args = parser.parse_args()
    start = time.perf_counter()
    count = check(args.size)
    print(f"{count} schedules verified in {time.perf_counter() - start:.3f}s")
