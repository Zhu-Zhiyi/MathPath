"""Exact percentile endpoints for the 24 equal-size topics, conditional on these data.

A sequence of 24 draws from 24 topics has weight 24**-24. Count all ordered
sequences by their total extra hits. No simulation and no floating-point CDF.
"""
from collections import Counter
from fractions import Fraction
from corpus import read


def histogram(deltas):
    freq = Counter(deltas)
    distribution = {0: 1}
    for _ in deltas:
        new = Counter()
        for total, count in distribution.items():
            for gain, multiplicity in freq.items():
                new[total+gain] += count*multiplicity
        distribution = new
    n = len(deltas)
    population = n**n
    assert sum(distribution.values()) == population
    assert sum(x*c for x, c in distribution.items()) == sum(deltas)*population
    # For a sum of n independent draws, Var(sum)=n Var(one draw).
    expected = sum(deltas)
    variance = sum((Fraction(x)-Fraction(expected, n))**2 for x in deltas)
    assert sum((x-expected)**2*c for x, c in distribution.items()) == variance*population
    return distribution


def quantiles(distribution):
    # Generalized inverse of the discrete CDF at .025 and .975.
    size = sum(distribution.values())
    def q(numerator):
        cum = 0
        for value in sorted(distribution):
            cum += distribution[value]
            if 40*cum >= numerator*size:
                return value
        raise AssertionError("Empty distribution")
    return (q(1), q(39))


def simulated(deltas, seed):
    outcomes = []
    for _ in range(5000):
        total = 0
        for _ in deltas:
            seed = (1664525*seed+1013904223) % (2**32)
            total += deltas[seed*len(deltas)//2**32]
        outcomes.append(total)
    outcomes.sort()
    return outcomes[125], outcomes[4874]


def verify(result):
    assert quantiles(histogram([-1, 1])) == (-2, 2)
    assert histogram([0, 1, 1]) == {0: 1, 1: 6, 2: 12, 3: 8}
    assert quantiles(histogram([2]*3)) == (6, 6)
    endpoints = {}
    for name, group in result["factorial"].items():
        rows = group["topics"]
        n = group["count"]
        assert n == 288 and len(rows) == 24
        for method, table in group["aggregate"].items():
            before = []
            for row in rows:
                record = row["scores"][method]
                assert len(record["individual"]) == len(record["joint"]) == 12
                a, b = record["correct"]
                before.append(b-a)
            assert sum(before) == table["correct"][1]-table["correct"][0]
            exact = quantiles(histogram(before))
            previous = simulated(before, 20261218)
            audit = simulated(before, 617013)
            assert [round(x/n, 8) for x in audit] == table["jointMinusIndividual"]["interval"]
            endpoints[name, method] = exact
            if name == "T" and method == "full":
                assert previous == (20, 54) and audit == (21, 54)
            pct = " to ".join(f"{100*x/n:.4f}" for x in exact)
            print(name, method, "exact hits", exact, "percentage points", pct,
                  "simulated hits (20261218 / 617013)", previous, audit)
    assert endpoints["T", "full"] == (21, 54)
    assert endpoints["V", "full"] == (17, 49)
    print("Exact topic resampling verified for 24**24 ordered draws per comparison.")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O: the checks use assert.")
    verify(read("results.json"))
