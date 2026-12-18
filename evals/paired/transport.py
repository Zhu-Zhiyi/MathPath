"""Stateless CLI transport for the two opt-in live experiments. No personal data."""
from __future__ import annotations

import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time

MODEL = "gemini-4-neon-medium"
SEED = 20261218
COUNTERS = ('input_tokens', 'output_tokens', 'thinking_tokens', 'cache_read_tokens', 'total_tokens')


def read(path):
    return Path(path).read_text(encoding="utf-8-sig")


def load(path):
    return json.loads(read(path))


def save(path, data):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".part")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(path)


def call(prompt, schema, folder, code, validate, budget=720):
    exe = os.environ.get("MP_AGY") or shutil.which("agy") or str(Path(os.environ.get("LOCALAPPDATA", ""))/"agy/bin/agy.exe")
    if not Path(exe).is_file():
        raise RuntimeError("Install and sign in to agy first.")
    calls = []
    for attempt in range(3):
        available = min(240, int(budget - sum(item['seconds'] for item in calls)))
        if available < 5:
            break
        event = {}
        result = None
        data = None
        with tempfile.TemporaryDirectory(prefix='mathpath-public-eval-') as temp:
            start = time.perf_counter()
            try:
                args = [exe, "--sandbox", "--disable-slash-commands", "--model", MODEL,
                        "--print-timeout", f"{available-3}s", "--output-format", "json",
                        "--json-schema", json.dumps(schema, ensure_ascii=False), "--print", prompt]
                result = subprocess.run(args, cwd=temp, capture_output=True, timeout=available,
                                        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
                if result.returncode:
                    raise RuntimeError(f"CLI exit {result.returncode}")
                envelope = json.loads(result.stdout.decode("utf-8-sig"))
                if envelope.get("status") != "SUCCESS":
                    raise RuntimeError("service error")
                usage = envelope.get("usage") or {}
                event['usage'] = {k:usage.get(k) for k in COUNTERS}
                event['turns'] = envelope.get("num_turns")
                data = envelope.get("structured_output")
                if not (isinstance(data, dict) and validate(data)):
                    raise ValueError("nonconforming response")
                event["ok"] = True
            except (subprocess.TimeoutExpired, RuntimeError, ValueError, OSError, TypeError) as error:
                event["ok"] = False
                event["reason"] = type(error).__name__
                if isinstance(error, RuntimeError):
                    event["reason"] = str(error)
                # Error envelopes stay in the private run directory, never in the public results.
                if result is not None:
                    folder.mkdir(parents=True, exist_ok=True)
                    (folder/f"{code}-{time.time_ns()}.local").write_bytes(result.stdout+b"\n"+result.stderr)
            event["seconds"] = round(time.perf_counter()-start, 3)
        calls.append(event)
        save(folder/(code+".calls.json"), calls)
        print(code, event['ok'], event['seconds'], event.get('reason',''), flush=True)
        if event["ok"]:
            return data, calls
        if attempt < 2:
            time.sleep(6+6*attempt)
    raise RuntimeError("No usable transport response for "+code)
