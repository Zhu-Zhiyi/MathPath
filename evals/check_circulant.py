"""Independent finite check, using only the standard library.

Bit i in a large integer stands for red-distance mask i. Every five-set
excludes assignments making all its edges red or all its edges blue. We use
ordinary five-sets without translation or a subset transform. Stop only when
no assignment remains or the five-sets have been exhausted.
"""
from itertools import combinations
import json


def verify(n=43):
    if type(n) is not int or not 5 <= n <= 43 or n % 2 == 0:
        raise ValueError("Expect an odd order between 5 and 43")
    width = n // 2
    rules = 1 << width
    all_rules = (1 << rules) - 1
    red = {}
    for d in range(1, width + 1):
        block = 1 << (d - 1)
        flags = ((1 << block) - 1) << block
        while 2 * block < rules:
            block *= 2
            flags |= flags << block
        assert flags.bit_count() == rules // 2
        red[d] = flags
    blue = {d: all_rules ^ flags for d, flags in red.items()}
    remaining = all_rules
    seen = set()
    for five in combinations(range(n), 5):
        lengths = frozenset(min(b-a, n-b+a) for a,b in combinations(five, 2))
        if lengths in seen:
            continue
        seen.add(lengths)
        all_red = all_blue = remaining
        for d in lengths:
            all_red &= red[d]
            all_blue &= blue[d]
        remaining ^= all_red | all_blue
        if not remaining:
            break
    return {"vertices": n, "rules": rules, "avoiding": remaining.bit_count()}


def small_oracle(n):
    total = 0
    for mask in range(1 << (n // 2)):
        if all(len({(mask >> (min(b-a, n-b+a)-1)) & 1
                    for a,b in combinations(five, 2)}) == 2
               for five in combinations(range(n), 5)):
            total += 1
    return total


if __name__ == "__main__":
    for n in (5, 7, 9, 11, 13):
        assert 0 < verify(n)["avoiding"] == small_oracle(n)
    result = verify()
    print(json.dumps(result))
    if result != {"vertices": 43, "rules": 1 << 21, "avoiding": 0}:
        raise SystemExit("Unexpected result")
