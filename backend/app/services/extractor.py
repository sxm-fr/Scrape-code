"""Pure HTML and CSS-selector extraction helpers."""

from urllib.parse import urljoin

from bs4 import BeautifulSoup, Tag
from soupsieve.util import SelectorSyntaxError

URL_ATTRIBUTES = {"href", "src", "action", "poster", "data-src"}


class InvalidSelectorError(ValueError):
    """Raised when a user-supplied CSS selector has invalid syntax."""


def _parse_selector_spec(spec: str) -> tuple[str, str | None]:
    """
    Split 'css_selector @attr' into (selector, attr_name).
    If no '@attr' suffix is present, returns (selector, None) to extract text.
    """
    raw = spec.strip()
    if not raw:
        raise InvalidSelectorError("CSS selector cannot be empty.")

    if " @" in raw:
        selector, attr = raw.rsplit(" @", 1)
        attr_name = attr.strip()
        if not selector.strip() or not attr_name:
            raise InvalidSelectorError(f"Invalid selector specification: '{spec}'.")
        return selector.strip(), attr_name

    return raw, None


def _read_element_value(
    el: Tag,
    attr_name: str | None,
    base_url: str,
    field_name: str = "",
) -> str:
    if attr_name:
        raw_val = el.get(attr_name)
        if raw_val is None:
            return ""
        val = " ".join(raw_val) if isinstance(raw_val, list) else str(raw_val)
        val = val.strip()
        if attr_name.lower() in URL_ATTRIBUTES and val:
            return urljoin(base_url, val)
        return val

    normalized_field = field_name.strip().lower()
    if normalized_field == "title":
        title_attr = el.get("title")
        if isinstance(title_attr, str) and title_attr.strip():
            return title_attr.strip()

    if normalized_field == "rating":
        classes = el.get("class") or []
        if "star-rating" in classes:
            rating_class = next((name for name in classes if name != "star-rating"), "")
            if rating_class:
                return rating_class

    return el.get_text(" ", strip=True)


def _safe_select(root: Tag | BeautifulSoup, selector: str) -> list[Tag]:
    try:
        return root.select(selector)
    except SelectorSyntaxError as exc:
        raise InvalidSelectorError(f"Invalid CSS selector '{selector}': {exc}") from exc


def extract_custom_fields(
    root: Tag | BeautifulSoup,
    fields: dict[str, str],
    base_url: str,
    warnings: list[str],
    single_value: bool = False,
) -> dict[str, list[str] | str | None]:
    """Extract named fields using CSS selectors (with optional '@attr' syntax)."""
    extracted: dict[str, list[str] | str | None] = {}

    for field_name, spec in fields.items():
        selector, attr_name = _parse_selector_spec(spec)
        matches = _safe_select(root, selector)
        values = [
            val
            for el in matches
            if (val := _read_element_value(el, attr_name, base_url, field_name)) != ""
        ]

        if not values:
            warnings.append(f"No elements matched selector '{selector}' for field '{field_name}'.")
            extracted[field_name] = None if single_value else []
        elif single_value:
            extracted[field_name] = values[0]
        else:
            extracted[field_name] = values

    return extracted


def extract_items(
    soup: BeautifulSoup,
    item_selector: str,
    fields: dict[str, str],
    base_url: str = "",
    warnings: list[str] | None = None,
) -> list[dict]:
    """Extract structured item records from repeating containers."""
    warnings_list = warnings if warnings is not None else []
    containers = _safe_select(soup, item_selector.strip())
    if not containers:
        warnings_list.append(f"No containers matched item_selector '{item_selector}'.")
        return []

    item_warnings: list[str] = []
    items = [
        extract_custom_fields(container, fields, base_url, item_warnings, single_value=True)
        for container in containers
    ]
    if len(item_warnings) == len(containers) * len(fields):
        warnings_list.append(f"Fields did not match inside any '{item_selector}' container.")
    return items


def extract_next_page_url(
    soup: BeautifulSoup,
    next_page_selector: str,
    base_url: str,
    warnings: list[str],
) -> str | None:
    """Resolve the next-page URL from a pagination selector."""
    matches = _safe_select(soup, next_page_selector.strip())
    if not matches:
        warnings.append(f"Pagination stopped: no element matched '{next_page_selector}'.")
        return None

    href = matches[0].get("href")
    if not href or not str(href).strip():
        warnings.append(f"Pagination element '{next_page_selector}' has no href attribute.")
        return None

    return urljoin(base_url, str(href).strip())


def extract_standard_data(soup: BeautifulSoup, base_url: str) -> dict:
    """Extract standard page metadata, headings, resolved links, and resolved images."""
    title = soup.title.get_text(strip=True) if soup.title else None
    meta = soup.find("meta", attrs={"name": "description"})
    description = meta.get("content") if meta else None

    headings = {
        "h1": [tag.get_text(strip=True) for tag in soup.find_all("h1")],
        "h2": [tag.get_text(strip=True) for tag in soup.find_all("h2")],
        "h3": [tag.get_text(strip=True) for tag in soup.find_all("h3")],
    }

    links = []
    for tag in soup.find_all("a", href=True):
        href = tag["href"].strip()
        if href:
            links.append({
                "text": tag.get_text(strip=True),
                "url": urljoin(base_url, href),
            })

    images = []
    for tag in soup.find_all("img", src=True):
        src = tag["src"].strip()
        if src:
            images.append({
                "alt": (tag.get("alt") or "").strip(),
                "url": urljoin(base_url, src),
            })

    return {
        "title": title,
        "description": description,
        "headings": headings,
        "links": links,
        "images": images,
    }
