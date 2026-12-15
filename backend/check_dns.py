import ipaddress
import socket

from app.utils.security import _is_disallowed_ip, validate_public_url

hostname = "books.toscrape.com"
results = socket.getaddrinfo(hostname, None)

for entry in results:
    ip = entry[4][0].split("%")[0]
    address = ipaddress.ip_address(ip)
    blocked = _is_disallowed_ip(ip)
    print("\nIP:", ip)
    print("Version:", address.version)
    print("BLOCKED:", blocked)

print("\nvalidate_public_url:", validate_public_url("https://books.toscrape.com"))
print("NAT64 loopback blocked:", _is_disallowed_ip("64:ff9b::7f00:1"))
print("NAT64 metadata blocked:", _is_disallowed_ip("64:ff9b::a9fe:a9fe"))
