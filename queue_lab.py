"""Simulate an ordered job graph on identical workers."""
import argparse
import heapq
import json


def schedule(jobs, workers):
    if type(workers) is not int or workers < 1:
        raise ValueError("workers must be a positive integer")
    if not isinstance(jobs, dict) or not jobs:
        raise ValueError("expected a nonempty object of jobs")
    order = {name: i for i, name in enumerate(jobs)}
    children = {name: [] for name in jobs}
    remaining, released, ready = {}, {}, []
    for name, spec in jobs.items():
        if not isinstance(name, str) or not name or not isinstance(spec, dict):
            raise ValueError("expected named job objects")
        if spec.keys() - {"seconds", "needs"}:
            raise ValueError(f"unknown field in {name}")
        duration = spec.get("seconds")
        if type(duration) is not int or duration < 1:
            raise ValueError(f"invalid duration for {name}")
        deps = spec.get("needs", [])
        if (not isinstance(deps, list)
                or any(not isinstance(d, str) or d not in jobs for d in deps)
                or len(set(deps)) != len(deps)):
            raise ValueError(f"invalid dependencies for {name}")
        remaining[name] = len(deps)
        for parent in deps:
            children[parent].append(name)
        if not deps:
            released[name] = 0
            heapq.heappush(ready, (0, order[name], name))

    free = list(range(1, min(workers, len(jobs)) + 1))
    running, plan = [], {}
    now = 0
    while ready or running:
        while running and running[0][0] == now:
            _, worker, done = heapq.heappop(running)
            heapq.heappush(free, worker)
            for child in children[done]:
                remaining[child] -= 1
                if remaining[child] == 0:
                    released[child] = now
                    heapq.heappush(ready, (now, order[child], child))
        while ready and free:
            _, _, name = heapq.heappop(ready)
            worker = heapq.heappop(free)
            end = now + jobs[name]["seconds"]
            plan[name] = dict(worker=worker, start=now, end=end,
                              wait=now - released[name])
            heapq.heappush(running, (end, worker, name))
        if running:
            now = running[0][0]
    if len(plan) != len(jobs):
        raise ValueError("dependency cycle")
    return dict(elapsed=now, total_wait=sum(j["wait"] for j in plan.values()),
                jobs=plan)


def unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"duplicate key: {key}")
        result[key] = value
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file")
    parser.add_argument("--workers", type=int, default=1)
    args = parser.parse_args()
    try:
        with open(args.file, encoding="utf-8") as source:
            jobs = json.load(source, object_pairs_hook=unique)
        print(json.dumps(schedule(jobs, args.workers), indent=2))
    except (OSError, ValueError) as error:
        parser.error(str(error))
