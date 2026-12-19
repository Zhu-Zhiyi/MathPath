"""Use the earlier collection protocol on new topics. Default is read-only."""
import argparse
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "triage"))
import collect
import audit

# Reuse both prompts, schema, ordering, cleanup and provenance checks verbatim.
# The former scripts identify local folders by Txx, so adapt the prefix on export.
topics = collect.load(HERE / "topics.json")
assert len(topics) == len(set(topics)) == 24
assert not set(topics).intersection(collect.TOPICS)
collect.TOPICS = audit.TOPICS = topics
collect.SEED = audit.SEED = 20261219


def rename(items, old, new):
    assert len(items) == 24
    return [dict(row, id=new+f"{i:02d}") for i, row in enumerate(items, 1)
            if row["id"] == old+f"{i:02d}"]


def export(folder, destination):
    with TemporaryDirectory() as t:
        raw = Path(t) / "corpus.json"
        collect.export(folder, raw)
        corpus = collect.load(raw)
    ledger = audit.record(folder)
    audit.audit(ledger, corpus)
    corpus["rounds"] = rename(corpus["rounds"], "T", "V")
    for name, data in (("samples.json", corpus), ("ledger.json", rename(ledger,"T","V"))):
        target = destination / name
        if target.exists() and collect.load(target) != data:
            raise ValueError("Keep previous data. Pick a new export directory.")
        collect.save(target, data)


def check(folder):
    corpus = collect.load(folder / "samples.json")
    ledger = collect.load(folder / "ledger.json")
    corpus["rounds"] = rename(corpus["rounds"], "V", "T")
    audit.audit(rename(ledger,"V","T"), corpus)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--live", action="store_true", help="Uses model quota. Only public math topics are sent.")
    p.add_argument("--work", type=Path, help="Private collection directory, outside the repository")
    p.add_argument("--data", type=Path, default=HERE, help="Directory for samples and ledger")
    opts = p.parse_args()
    if opts.live and not opts.work:
        p.error("Specify --work to store private transport logs.")
    if opts.work:
        if opts.work.resolve().is_relative_to(HERE.parents[1]):
            p.error("Choose a work folder outside the repository.")
        if opts.live:
            collect.run(opts.work)
        export(opts.work, opts.data)
    check(opts.data)
