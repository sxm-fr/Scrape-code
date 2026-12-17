import asyncio
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest.mock import patch

import httpx
import pytest

from app.services.dynamic_renderer import fetch_rendered_html


class MockHTTPHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        body = b"<html><body>Page not found</body></html>"
        self.send_response(404)
        self.send_header("Content-Type", "text/html")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format, *args):
        pass


def test_dynamic_renderer_raises_on_http_error_status():
    server = ThreadingHTTPServer(("127.0.0.1", 0), MockHTTPHandler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        with patch(
            "app.services.dynamic_renderer.validate_public_url",
            side_effect=lambda value: value,
        ):
            with pytest.raises(httpx.HTTPStatusError) as exc_info:
                asyncio.run(fetch_rendered_html(f"http://127.0.0.1:{port}/"))
        assert exc_info.value.response.status_code == 404
    finally:
        server.shutdown()
        server.server_close()
