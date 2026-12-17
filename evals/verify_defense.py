"""Recompute published summary statistics and independently enumerate the 43-vertex case."""
from itertools import combinations
from pathlib import Path
from statistics import mean, median
import json
import math

S = {1, 2, 4, 6, 7, 9, 11, 12, 14, 15, 19, 20}
N = 43


def distance(i, j):
    return min(abs(i-j), N-abs(i-j))


def verify_points(group):
    assert len(set(group)) == len(group) == 5 and all(0 <= v < N for v in group)
    ds = [distance(a, b) for a, b in combinations(group, 2)]
    assert len(ds) == 10 and not set(ds).intersection(S)
    return ds


def enumerate_graph():
    red = {(i,j) for i,j in combinations(range(N), 2) if distance(i,j) in S}
    red_count = blue_count = count = 0
    for group in combinations(range(N), 5):
        count += 1
        edges = list(combinations(group, 2))
        if all(edge in red for edge in edges):
            red_count += 1
        if all(edge not in red for edge in edges):
            blue_count += 1
    assert count == math.comb(43, 5) and (red_count,blue_count) == (0,1161)
    return {'five_sets':count, 'all_red':red_count, 'all_blue':blue_count}


def paired():
    rows = json.loads(Path(__file__).with_name('paired_summary.json').read_bytes())
    assert len(rows)==24 and sum(r['first']=='single' for r in rows)==12
    assert all(sum(r['domain']==s for r in rows)==8 for s in ('combinatorics','algebra','analysis'))
    result = {}
    for arm in ('single','domath'):
        data=[r[arm] for r in rows]
        assert all(len(v)==4 and v[2:]==[4,4] for v in data)
        result[arm]={'double_full_marks':len(data),'mean_wall_s':round(mean(v[0] for v in data),1),
                     'median_wall_s':round(median(v[0] for v in data),1),'output_tokens':sum(v[1] for v in data)}
    result['single_faster']=sum(r['single'][0]<r['domath'][0] for r in rows)
    result['ratio_of_mean_wall_times']=round(sum(r['domath'][0] for r in rows)/sum(r['single'][0] for r in rows),3)
    return result


if __name__=='__main__':
    for last in (21,16):
        group=[0,3,8,13,last]
        ds=verify_points(group)
        print('Vertices',group,'distances',ds,'unique',len(set(ds)))
    print(json.dumps(enumerate_graph(),indent=2))
    print(json.dumps(paired(),indent=2))
