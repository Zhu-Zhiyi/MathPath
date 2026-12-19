"""Use isolated application data to replay a study example and one real trace.

No external connections or model requests. See evals/revision/README.md.
"""
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

import uvicorn

ROOT = Path(__file__).resolve().parents[1]


def check(directory):
    os.environ['MATHPATH_DATA_DIR']=directory
    sys.path[:0]=[str(ROOT/'evals/revision'),str(ROOT)]
    from collect import trial, schedule, load, HERE
    from fastapi.testclient import TestClient
    import main
    spec=next(t for t in schedule() if t[0]=='A1r')
    source=load(HERE/'responses.json')
    ref=next(t for t in source['trials'] if t['key']==spec[0])
    with TestClient(main.app,base_url='http://127.0.0.1') as client:
        assert trial(client,*spec,Path(directory),ref)==ref
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
        server=uvicorn.Server(uvicorn.Config(main.app,host='127.0.0.1',port=port,
                                              access_log=False,log_level='error'))
        worker=threading.Thread(target=server.run,kwargs={'sockets':[sock]},daemon=True)
        worker.start()
        try:
            for _ in range(200):
                if server.started or not worker.is_alive():
                    break
                time.sleep(.1)
            assert server.started
            node=os.environ.get('MATHPATH_NODE') or shutil.which('node')
            if not node:
                raise RuntimeError('Install Node.js to test the browser handoff')
            subprocess.run([node,'tests/frontend_revisit.cjs','http://127.0.0.1:'+str(port)],
                           cwd=ROOT,timeout=200,check=True)
        finally:
            server.should_exit=True
            worker.join(15)


if __name__=='__main__':
    with tempfile.TemporaryDirectory(prefix='mathpath-steps-',ignore_cleanup_errors=True)as d:
        check(d)
