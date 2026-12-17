import asyncio
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest.mock import patch

import pytest

from app.core.config import MAX_RESPONSE_BYTES
from app.core.exceptions import ResponseTooLargeError
from app.services.dynamic_renderer import fetch_rendered_html

html_body = (
    b"<html><body>"
    + b"A" * (MAX_RESPONSE_BYTES + 1024)
    + b"</body></html>"
)


class MockHTTPHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/html")
        self.send_header("Content-Length", str(len(html_body)))
        self.end_headers()
        self.wfile.write(html_body)

    def log_message(self, format, *args):
        pass


def test_dynamic_renderer_rejects_oversized_page():
    server = ThreadingHTTPServer(("127.0.0.1", 0), MockHTTPHandler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        with patch(
            "app.services.dynamic_renderer.validate_public_url",
            side_effect=lambda u: u,
        ):
            with pytest.raises(ResponseTooLargeError):
                asyncio.run(fetch_rendered_html(f"http://127.0.0.1:{port}/"))
    finally:
        server.shutdown()
        server.server_close()
