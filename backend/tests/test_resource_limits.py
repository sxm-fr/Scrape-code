import asyncio
import json

import pytest
from pydantic import ValidationError

from app.core.config import MAX_PAGINATION_PAGES
from app.middleware.request_size_limit import RequestBodyLimitMiddleware
from app.schemas.scraper import MAX_CUSTOM_FIELDS, MAX_SELECTOR_LENGTH, ScrapeRequest

MAX_BODY = 256 * 1024


async def _run_asgi(app, scope: dict, chunks: list[bytes]):
    received_idx = 0
    sent_messages = []

    async def receive():
        nonlocal received_idx
        if received_idx < len(chunks):
            body = chunks[received_idx]
            received_idx += 1
            return {
                "type": "http.request",
                "body": body,
                "more_body": received_idx < len(chunks),
            }
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(message):
        sent_messages.append(message)

    await app(scope, receive, send)
    return sent_messages


def _make_echo_app():
    calls = {"non_http": 0, "total_bytes": 0}

    async def inner_app(scope, receive, send):
        if scope["type"] != "http":
            calls["non_http"] += 1
            await send({"type": "websocket.accept"})
            return

        total = 0
        while True:
            msg = await receive()
            total += len(msg.get("body", b""))
            if not msg.get("more_body", False):
                break
        calls["total_bytes"] = total
        payload = json.dumps({"received": total}).encode("utf-8")
        await send(
            {
                "type": "http.response.start",
                "status": 200,
                "headers": [(b"content-type", b"application/json")],
            }
        )
        await send({"type": "http.response.body", "body": payload, "more_body": False})

    return RequestBodyLimitMiddleware(inner_app, max_body_size=MAX_BODY), calls


def test_content_length_exceeding_256kb_returns_413():
    middleware, calls = _make_echo_app()
    scope = {
        "type": "http",
        "method": "POST",
        "path": "/api/v1/scraper/extract",
        "headers": [(b"content-length", str(MAX_BODY + 1).encode("latin-1"))],
    }

    messages = asyncio.run(_run_asgi(middleware, scope, [b"{}"]))
    assert messages[0]["status"] == 413
    assert json.loads(messages[1]["body"]) == {
        "detail": f"Request body exceeds maximum allowed size of {MAX_BODY} bytes."
    }
    assert calls["total_bytes"] == 0


def test_streamed_body_without_content_length_exceeding_limit_returns_413():
    middleware, _ = _make_echo_app()
    scope = {
        "type": "http",
        "method": "POST",
        "path": "/api/v1/scraper/extract",
        "headers": [],
    }
    chunks = [b"a" * 65536 for _ in range(5)]  # 320 KB without Content-Length

    messages = asyncio.run(_run_asgi(middleware, scope, chunks))
    assert messages[0]["status"] == 413
    assert json.loads(messages[1]["body"]) == {
        "detail": f"Request body exceeds maximum allowed size of {MAX_BODY} bytes."
    }


def test_body_exactly_256kb_is_accepted():
    middleware, calls = _make_echo_app()
    scope = {
        "type": "http",
        "method": "POST",
        "path": "/api/v1/scraper/extract",
        "headers": [(b"content-length", str(MAX_BODY).encode("latin-1"))],
    }
    chunks = [b"x" * 65536 for _ in range(4)]  # Exactly 256 KB

    messages = asyncio.run(_run_asgi(middleware, scope, chunks))
    assert messages[0]["status"] == 200
    assert calls["total_bytes"] == MAX_BODY
    assert json.loads(messages[1]["body"]) == {"received": MAX_BODY}


def test_non_http_asgi_scope_passes_through():
    middleware, calls = _make_echo_app()
    scope = {"type": "websocket", "path": "/ws", "headers": []}

    messages = asyncio.run(_run_asgi(middleware, scope, []))
    assert calls["non_http"] == 1
    assert messages == [{"type": "websocket.accept"}]


def test_pagination_max_pages_bounds():
    valid = ScrapeRequest.model_validate(
        {"url": "https://books.toscrape.com/", "max_pages": MAX_PAGINATION_PAGES}
    )
    assert valid.max_pages == 10

    with pytest.raises(ValidationError):
        ScrapeRequest.model_validate(
            {"url": "https://books.toscrape.com/", "max_pages": MAX_PAGINATION_PAGES + 1}
        )


def test_custom_fields_count_bounds():
    valid_fields = {f"field_{i}": ".item" for i in range(MAX_CUSTOM_FIELDS)}
    valid = ScrapeRequest.model_validate(
        {
            "url": "https://books.toscrape.com/",
            "item_selector": "article.product_pod",
            "fields": valid_fields,
        }
    )
    assert len(valid.fields) == 25

    too_many_fields = {f"field_{i}": ".item" for i in range(MAX_CUSTOM_FIELDS + 1)}
    with pytest.raises(ValidationError):
        ScrapeRequest.model_validate(
            {
                "url": "https://books.toscrape.com/",
                "item_selector": "article.product_pod",
                "fields": too_many_fields,
            }
        )


def test_selector_length_bounds_with_valid_css_selectors():
    selector_512 = "." + ("a" * (MAX_SELECTOR_LENGTH - 1))
    selector_513 = "." + ("a" * MAX_SELECTOR_LENGTH)
    assert len(selector_512) == 512
    assert len(selector_513) == 513

    valid = ScrapeRequest.model_validate(
        {
            "url": "https://books.toscrape.com/",
            "item_selector": selector_512,
            "next_page_selector": selector_512,
            "fields": {"title": selector_512},
        }
    )
    assert len(valid.item_selector) == 512
    assert len(valid.next_page_selector) == 512
    assert len(valid.fields["title"]) == 512

    for bad_payload in (
        {"url": "https://books.toscrape.com/", "item_selector": selector_513, "fields": {"t": "h1"}},
        {"url": "https://books.toscrape.com/", "next_page_selector": selector_513},
        {"url": "https://books.toscrape.com/", "item_selector": "div", "fields": {"t": selector_513}},
    ):
        with pytest.raises(ValidationError):
            ScrapeRequest.model_validate(bad_payload)
