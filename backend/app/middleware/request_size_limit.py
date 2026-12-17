"""Middleware to limit incoming HTTP request body size."""

import json

from starlette.types import ASGIApp, Receive, Scope, Send


class _RequestTooLargeException(Exception):
    """Internal signal raised when streamed request body exceeds max_body_size."""


class RequestBodyLimitMiddleware:
    def __init__(self, app: ASGIApp, max_body_size: int = 256 * 1024) -> None:
        self.app = app
        self.max_body_size = max_body_size

    async def __call__(
        self,
        scope: Scope,
        receive: Receive,
        send: Send,
    ) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        content_length = next(
            (
                value.decode("latin-1")
                for name, value in scope.get("headers", [])
                if name == b"content-length"
            ),
            None,
        )
        if content_length is not None:
            try:
                if int(content_length) > self.max_body_size:
                    await self._send_too_large(send)
                    return
            except ValueError:
                pass

        received_bytes = 0
        too_large = False
        response_started = False

        async def _limited_receive():
            nonlocal received_bytes, too_large
            message = await receive()
            if message["type"] == "http.request":
                received_bytes += len(message.get("body", b""))
                if received_bytes > self.max_body_size:
                    too_large = True
                    raise _RequestTooLargeException()
            return message

        async def _tracked_send(message):
            nonlocal response_started
            if too_large:
                return
            if message["type"] == "http.response.start":
                response_started = True
            await send(message)

        try:
            await self.app(scope, _limited_receive, _tracked_send)
        except _RequestTooLargeException:
            pass

        if too_large and not response_started:
            await self._send_too_large(send)

    async def _send_too_large(self, send: Send) -> None:
        body = json.dumps(
            {
                "detail": f"Request body exceeds maximum allowed size of {self.max_body_size} bytes."
            }
        ).encode("utf-8")
        await send(
            {
                "type": "http.response.start",
                "status": 413,
                "headers": [
                    (b"content-type", b"application/json"),
                    (b"content-length", str(len(body)).encode("latin-1")),
                ],
            }
        )
        await send(
            {
                "type": "http.response.body",
                "body": body,
                "more_body": False,
            }
        )
