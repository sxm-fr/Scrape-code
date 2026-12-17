"""Shared domain exceptions for the ScrapeCode backend."""


class ResponseTooLargeError(Exception):
    """Raised when an upstream response exceeds MAX_RESPONSE_BYTES."""


class UnsupportedContentTypeError(Exception):
    """Raised when an upstream response is not HTML."""


class DynamicRenderDisabledError(RuntimeError):
    """Raised when Playwright dynamic rendering is disabled by configuration."""
