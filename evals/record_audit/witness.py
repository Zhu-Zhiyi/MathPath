"""Recompute the decisive examples and corrections in the variant responses.

Anchor checks bind the calculations to the cited passages. This is not a
natural-language proof verifier. See README.md for scope and conventions.
"""
from fractions import Fraction as F
from itertools import combinations, product
from math import comb, factorial, prod
import re
import unicodedata
from corpus import archive


def normalize(s):
    s = unicodedata.normalize("NFKC", s)
    return re.sub(r"\s+", "", s.replace("−", "-").replace("、", ","))


def evidence(records, key, part):
    _, a, source = records[key]
    return normalize("".join(source[part][i-1] for i in a[part][0]))


def numbers():
    # A1. Strict lower bound for exp(1) from the first three positive terms.
    t, n = F(1, 2), 1
    left = t*(1-t/n)**n
    assert 0 <= t <= n and -t-t/n == -1 and left == F(1, 4)
    assert t / sum(F(1, factorial(i)) for i in range(3)) < left
    # A2. For every threshold N, n=N gives integral n * (1/n) = 1.
    # The norm and the tested inner product of c*u_N are both c.
    # A4. Pick k outside finite F. The squared distance from c*e_k
    # to y supported on F is c^2 + ||y||^2 with minimum at y=0.
    for c in [F(3, 4), F(1)]:
        assert F(1, 2) < c <= 1 and c*c > F(1, 2)**2
    # A3. Integrate (a*t+b)*sin(2*pi*t) by parts on [0,1].
    # The cosine integral vanishes, cos(0)=cos(2*pi)=1.
    # Return the numerator in units of 1/(2*pi).
    integral = lambda a, b: b-(a+b)
    assert integral(0, 1) == 0 and integral(1, 0) == -1 and integral(-1, 1) == 1

    # B1. Matrix products on the stated Jordan block, acting on column vectors.
    def mul(a, b):
        return [[sum(x*y for x, y in zip(row, col)) for col in zip(*b)] for row in a]

    eye = [[1, 0], [0, 1]]
    t = [[1, 1], [0, 1]]
    def poly(a, b):
        return [[a*t[i][j]+b*eye[i][j] for j in range(2)] for i in range(2)]
    m = poly(1, -1)
    assert mul(m, m) == [[0, 0], [0, 0]]
    assert mul(poly(F(-1, 9), F(4, 9)), poly(1, 2)) == eye
    assert mul(m, [[0], [1]]) == [[1], [0]]
    # B2. Direct falling factorial versus the wrong and corrected right sides.
    for k, wrong, actual in [(1, -2, -1), (2, 3, 1)]:
        lhs = F(prod(-1-i for i in range(k)), factorial(k))
        assert lhs == actual == (-1)**k * comb(k, k)
        assert lhs != wrong == (-1)**k * comb(k+1, k)
    # B3. Enumerate the original congruence, before any cancellation.
    original = {(x, y) for x, y in product(range(12), repeat=2) if (4*x+6*y) % 12 == 2}
    assert original == set(product((2, 5, 8, 11), range(1, 12, 2)))
    for x in (2, 8):
        assert (x, 1) in original and (x+1) % 3 == 0 and (x+1) % 6 != 0
    # B4. Coordinate subspaces are represented by sets of basis indices.
    # Both zero and identity leave each invariant. The quotient map kills
    # exactly the coordinates in W that were available in U.
    for dim, u, w in [(2, {1}, {2}), (1, set(), {1})]:
        assert (u | w) <= set(range(1, dim+1))
        assert u & w == set() != w and len((u | w)-w) == len(u)-len(u & w)
    # Dimension zero admits only the pair U=W=0.
    assert (set() & set()) == set()


def discrete():
    # C1. Enumerate fixed strings and rotation classes directly.
    circles = {frozenset(c) for c in combinations(range(12), 4)}
    rotate = lambda c, k: frozenset((x+k) % 12 for x in c)
    fixed = [sum(rotate(c, k) == c for c in circles) for k in range(12)]
    assert fixed == [495, 0, 0, 3, 0, 0, 15, 0, 0, 3, 0, 0]
    assert len({min(tuple(sorted(rotate(c, k))) for k in range(12)) for c in circles}) == 43
    # C2. Independent enumeration, including adjacent overlapping pairs.
    def hits(s):
        return sum(x == y == "1" for x, y in zip(s, s[1:]))
    strings = ["".join(c) for c in product("01", repeat=11) if c.count("1") == 5]
    assert [sum(hits(s) == 5-r for s in strings) for r in range(1, 6)] == [7, 84, 210, 140, 21]
    def assemble(a, b):
        return "".join("0"*n+"1"*m for n, m in zip(b, a+(0,)))
    checks = [((3, 1, 1), (0, 1, 1, 4), "11101010000"),
              ((1, 3, 1), (1, 2, 2, 1), "01001110010"),
              ((1, 3, 1), (2, 1, 1, 2), "00101110100"),
              ((1, 3, 1), (0, 3, 3, 0), "10001110001")]
    for a, b, s in checks:
        assert assemble(a, b) == s and s in strings and hits(s) == 2
        assert s[::-1] == assemble(a[::-1], b[::-1])
        assert (s[::-1] == s) == (a == a[::-1] and b == b[::-1])
    assert "11101010000"[::-1] == "00001010111"
    assert re.search("10+1", "11000000111") and "11011010000"[-1] == "0"
    # C3. Check the actual 10 edges even though just one suffices for the correction.
    pts = [0, 2, 4, 21, 43]
    d = {(i, j): min(j-i, 47-(j-i)) for i, j in combinations(pts, 2)}
    assert d[2, 43] == 6 != 8 and d[4, 43] == 8
    assert len(d) == 10 and set(d.values()).isdisjoint({1, 3, 5, 7, 9, 10, 12, 13, 14, 18, 23})
    # C4. Hypergeometric enumeration and algebraic consistency.
    xs = [sum(i <= 4 for i in c) for c in combinations(range(1, 10), 3)]
    assert [xs.count(i) for i in range(4)] == [10, 40, 30, 4]
    variance = F(sum(x*x for x in xs), len(xs)) - F(sum(xs), len(xs))**2
    v, cov = F(20, 81), -F(5, 162)
    assert 3*v+3*cov == F(35, 54) != variance == 3*v+6*cov == F(5, 9)
    assert 9*v+36*cov == F(10, 9) and 9*v+72*cov == 0
    assert 3*F(1, 4) == F(3, 4) != 4*F(1, 4) == 1


def check_archive():
    data = archive()
    fragments = {
        "A1": ["n=1", "t=1/2", "1/4", "1/(2e)"],
        "A2": ["ε=1/2", "n=N", "v=u_N"],
        "A3": ["sin(2πt)", "1/(2π)"],
        "A4": ["ε=1/2", "k∉F", "e_k"],
        "B1": ["[[1,1],[0,1]]", "(1,0)", "≠0"],
        "B2": ["m=-1", "k=1", "-2"],
        "B3": ["x=2", "12", "6"],
        "B4": ["U∩W", "≠W"],
        "C1": ["循环", "12", "6", "3", "4"],
        "C2": ["11101010000"],
        "C3": ["41", "6", "8"],
        "C4": ["35/54", "5/9"]
    }
    totals = {"counterexample": 0, "recompute": 0, "value_only": 0}
    for key, (_, a, src) in data.items():
        if key[2] != "v":
            continue
        for stage in ("draft", "audit"):
            text = evidence(data, key, stage)
            if not text:
                assert key == "C3vb" and stage == "draft"
                assert "实为6而非原稿所称的8" in normalize(src[stage][2])
                totals["value_only"] += 1
                continue
            pieces = fragments[key[:2]]
            if key == "C2vb":
                pieces = ["01001110010", "(1,3,1)", "(1,2,2,1)"]
            if key == "A2va" or key == "A2vb":
                if stage == "audit":
                    assert "3/4" in text
            if key == "A4va":
                assert "3/4" in text
            if key.startswith("B4"):
                assert ("T=0" if key.endswith("a") else "T=I") in text
            for item in pieces:
                assert item in text, (key, stage, item, text[:170])
            kind = "recompute" if key[:2] in {"C3", "C4"} else "counterexample"
            totals[kind] += 1
    b4 = data["B4va"][2]["audit"][2]
    assert "最小反例" in b4 and "1维最小反例" in normalize(data["B4vb"][2]["audit"][4])
    c2 = data["C2rb"][2]["audit"][7]
    assert "11011010000" in c2 and "11000000111" in c2
    return totals


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O: the checks use assert.")
    numbers()
    discrete()
    print("Checked examples, direct computations and extra claims.", check_archive())
