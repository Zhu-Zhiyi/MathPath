"""Run the local app and read two archived rounds through the actual browser UI.

Use the trace dependencies in evals/paired, Node and Playwright. An empty
temporary library receives the replays. No model connection is used.
"""
from pathlib import Path
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time

import uvicorn

ROOT = Path(__file__).resolve().parents[1]
PAIRED = ROOT / 'evals/paired'


def check(directory):
    os.environ['MATHPATH_DATA_DIR'] = directory
    sys.path[:0] = [str(PAIRED), str(ROOT)]
    from verify_trace import verify, schedule, load
    jobs = [spec for spec in schedule() if spec['id'] == 'B4v']
    rows = [row for row in load(PAIRED / 'responses.json') if row['id'] == 'B4v']
    assert len(jobs) == len(rows) == 2
    verify(rows, directory, jobs=jobs)
    import main
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        server = uvicorn.Server(uvicorn.Config(
            main.app, host='127.0.0.1', port=sock.getsockname()[1], log_level='error', access_log=False))
        thread = threading.Thread(target=server.run, kwargs={'sockets': [sock]}, daemon=True)
        thread.start()
        try:
            for _ in range(200):
                if server.started or not thread.is_alive():
                    break
                time.sleep(.1)
            if not server.started:
                raise RuntimeError('Local reader was not started')
            node = os.environ.get('MATHPATH_NODE') or shutil.which('node')
            if not node:
                raise RuntimeError('Set MATHPATH_NODE to the Node.js executable.')
            subprocess.run([node, 'tests/frontend_bridge.cjs', 'http://127.0.0.1:'+str(sock.getsockname()[1])],
                           cwd=ROOT, check=True, timeout=150)
        finally:
            server.should_exit=True
            thread.join(12)


if __name__ == '__main__':
    with tempfile.TemporaryDirectory(prefix='mathpath-read-', ignore_cleanup_errors=True) as work:
        check(work)
