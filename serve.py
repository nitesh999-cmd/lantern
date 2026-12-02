"""Serves the Lantern folder to this computer only.

Every reply tells the browser not to keep a copy, so a reload always shows the latest version of the game.
Run with:  python serve.py   then open http://localhost:8642
"""
import functools
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

HOST = "127.0.0.1"
PORT = 8642  # keep this fixed: the browser stores the best score per address
FOLDER = os.path.dirname(os.path.abspath(__file__))


class FreshFilesHandler(SimpleHTTPRequestHandler):
    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    handler = functools.partial(FreshFilesHandler, directory=FOLDER)
    with ThreadingHTTPServer((HOST, PORT), handler) as server:
        server.serve_forever()
