"""Test-only server. Not served by the app and never used by npm start."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "server"))
from app import Server
from test_books import FixtureSource
server = Server(("127.0.0.1", 0), factory=FixtureSource)
print(server.server_port, flush=True)
server.serve_forever()
