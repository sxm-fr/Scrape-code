import asyncio
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest.mock import patch

import pytest

from app.core.exceptions import UnsupportedContentTypeError
from app.services.dynamic_renderer import fetch_rendered_html


class MockHTTPHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        body = b'{"message": "This is JSON, not HTML"}'
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format, *args):
        pass


def test_dynamic_renderer_rejects_non_html_content_type():
    server = ThreadingHTTPServer(("127.0.0.1", 0), MockHTTPHandler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        with patch(
            "app.services.dynamic_renderer.validate_public_url",
            side_effect=lambda value: value,
        ):
            with pytest.raises(UnsupportedContentTypeError):
                asyncio.run(fetch_rendered_html(f"http://127.0.0.1:{port}/"))
    finally:
        server.shutdown()
        server.server_close()
