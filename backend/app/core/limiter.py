"""Shared rate limiter configuration with safe trusted-proxy client IP extraction.

Production reverse-proxy requirements:
- By default (`TRUSTED_PROXY_IPS` unset/empty), `X-Forwarded-For` headers are
  ignored so clients cannot spoof arbitrary IPs to bypass rate limits.
- When deploying behind a trusted reverse proxy (Nginx, Caddy, Cloudflare,
  Render, Fly.io, Railway), set `TRUSTED_PROXY_IPS` to the exact proxy IP(s) or
  CIDR ranges (e.g. `10.0.0.0/8,172.16.0.0/12`), and/or run Uvicorn with
  `--proxy-headers --forwarded-allow-ips=<trusted-proxy-ips>` (never `*`).
"""

import ipaddress

from fastapi import Request
from slowapi import Limiter

from app.core import config


def _is_trusted_proxy(
    ip_str: str,
    networks: tuple[ipaddress.IPv4Network | ipaddress.IPv6Network, ...],
) -> bool:
    try:
        ip_obj = ipaddress.ip_address(ip_str)
    except ValueError:
        return False
    return any(ip_obj in net for net in networks)


def get_client_ip(request: Request) -> str:
    """Resolve client IP without blindly trusting arbitrary X-Forwarded-For headers."""
    peer_ip = request.client.host if request.client and request.client.host else "127.0.0.1"
    trusted_networks = config.TRUSTED_PROXY_NETWORKS

    if not trusted_networks or not _is_trusted_proxy(peer_ip, trusted_networks):
        return peer_ip

    xff_header = request.headers.get("x-forwarded-for", "")
    if not xff_header:
        return peer_ip

    # Walk right-to-left over forwarded hops and stop at the first non-proxy IP.
    hops = [part.strip() for part in xff_header.split(",") if part.strip()]
    for hop in reversed(hops):
        try:
            ipaddress.ip_address(hop)
        except ValueError:
            return peer_ip
        if not _is_trusted_proxy(hop, trusted_networks):
            return hop

    return peer_ip


limiter = Limiter(key_func=get_client_ip)
