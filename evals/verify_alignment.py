"""Independent check of the paper's forward matching results; Python stdlib only.

Use an integer min-cost flow network and Bellman-Ford residual paths. No JS
decoder, label, feature extractor, Node package or network is needed to solve it.
"""
import json
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def assignment(matrix):
    """Return matched columns, maximum score and a dual-independent certificate."""
    n = len(matrix)
    if n < 1 or any(len(row) != n for row in matrix):
        raise ValueError("Expected a nonempty square matrix")
    start, end = 2 * n, 2 * n + 1
    graph = [[] for _ in range(end + 1)]

    def add(i, j, cost):
        forward = [j, cost, 1, len(graph[j])]
        reverse = [i, -cost, 0, len(graph[i])]
        graph[i].append(forward)
        graph[j].append(reverse)

    for i, row in enumerate(matrix):
        add(start, i, 0)
        for j, score in enumerate(row):
            add(i, j+n, -score)
        add(i+n, end, 0)
    total = 0
    for _ in range(n):
        prev = [None] * len(graph)
        dist = [float("inf")] * len(graph)
        dist[start] = 0
        for _ in range(len(graph)-1):
            updated = False
            for u, edges in enumerate(graph):
                for k, (v, cost, capacity, _) in enumerate(edges):
                    if capacity and dist[u] + cost < dist[v]:
                        dist[v] = dist[u] + cost
                        prev[v] = (u, k)
                        updated = True
            if not updated:
                break
        total -= dist[end]
        v = end
        while v != start:
            u, k = prev[v]
            graph[u][k][2] = 0
            graph[v][graph[u][k][3]][2] = 1
            v = u
    selected = []
    for i in range(n):
        j, = [j-n for j, _, capacity, _ in graph[i] if j >= n and not capacity]
        selected.append(j)
    assert sorted(selected) == list(range(n))
    assert total == sum(matrix[i][j] for i, j in enumerate(selected))
    return selected, total


def main():
    raw = (ROOT / "static/claim_model.js").read_text(encoding="utf-8")
    model = json.loads(raw.split(" = ", 1)[1].strip().rstrip(";"), parse_float=Decimal)
    weights = [int(x * 10**8) for x in model["weights"]]
    data = json.loads((ROOT / "evals/claim_ranking/features.json").read_text(encoding="utf-8"))
    assert len(weights) == len(data["names"]) == 12 and data["scale"] == 1000
    for split, expected in (("transfer", (442, 318, 377, 78, 19)), ("teaching", (66, 49, 56, 12, 5))):
        count = single = whole = gains = losses = 0
        for group in data[split]["groups"]:
            scores = [[sum(x*w for x, w in zip(features, weights, strict=True))
                       for features in row[1:]] for row in group]
            original = [row.index(max(row)) for row in scores]
            chosen, _ = assignment(scores)
            assert sorted(row[0] for row in group) == list(range(len(group)))
            for a, b, row in zip(original, chosen, group, strict=True):
                count += 1
                single += a == row[0]
                whole += b == row[0]
                gains += b == row[0] != a
                losses += a == row[0] != b
        observed = count, single, whole, gains, losses
        print(split, dict(zip(("count", "single", "whole", "gains", "losses"), observed)))
        assert observed == expected


if __name__ == "__main__":
    main()
