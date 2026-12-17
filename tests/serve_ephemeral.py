"""Run a loopback-only application with a fresh library for a browser regression test."""
import os
from pathlib import Path
import socket
import sys
from tempfile import TemporaryDirectory
from threading import Thread
import time

if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    with TemporaryDirectory(prefix="mathpath-library-ui-", ignore_cleanup_errors=True) as temp:
        os.environ["MATHPATH_DATA_DIR"] = temp
        os.environ.pop("MATHPATH_DESKTOP", None)
        import uvicorn
        import main
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port=sock.getsockname()[1]
            config=uvicorn.Config(main.app, host="127.0.0.1", port=port, log_level="error", access_log=False)
            server=uvicorn.Server(config)
            thread=Thread(target=server.run, kwargs={"sockets":[sock]}, daemon=True)
            thread.start()
            try:
                for _ in range(250):
                    if server.started:
                        break
                    if not thread.is_alive():
                        raise RuntimeError("The local application stopped during startup")
                    time.sleep(0.04)
                if not server.started:
                    raise RuntimeError("The application did not start")
                print(port,flush=True)
                sys.stdin.readline()
            finally:
                server.should_exit = True
                thread.join(timeout=10)
