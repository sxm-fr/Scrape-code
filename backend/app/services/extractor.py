"""Pure HTML and CSS-selector extraction helpers."""

from urllib.parse import urljoin

from bs4 import BeautifulSoup, Tag
from soupsieve.util import SelectorSyntaxError

from app.core.config import (
    MAX_EXTRACTED_VALUE_LENGTH,
    MAX_FIELD_VALUES_PER_PAGE,
    MAX_HEADINGS_PER_TYPE,
    MAX_IMAGES_PER_PAGE,
    MAX_ITEMS_PER_PAGE,
    MAX_LINKS_PER_PAGE,
    MAX_WARNINGS_PER_SCRAPE,
)

URL_ATTRIBUTES = {"href", "src", "action", "poster", "data-src"}


def add_warning(warnings: list[str], message: str) -> None:
    """Append a warning up to MAX_WARNINGS_PER_SCRAPE, noting truncation once."""
    if message in warnings:
        return
    if len(warnings) < MAX_WARNINGS_PER_SCRAPE - 1:
        warnings.append(message)
    elif len(warnings) == MAX_WARNINGS_PER_SCRAPE - 1:
        warnings.append(
            f"Additional warnings were omitted (limit of {MAX_WARNINGS_PER_SCRAPE} reached)."
        )


def _cap_value(value: str, warnings: list[str], label: str) -> str:
    if len(value) > MAX_EXTRACTED_VALUE_LENGTH:
        add_warning(
            warnings,
            f"Value for {label} truncated to {MAX_EXTRACTED_VALUE_LENGTH} characters.",
        )
        return value[:MAX_EXTRACTED_VALUE_LENGTH]
    return value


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
        if not single_value and len(matches) > MAX_FIELD_VALUES_PER_PAGE:
            add_warning(
                warnings,
                f"Field '{field_name}' matched {len(matches)} elements; limited to {MAX_FIELD_VALUES_PER_PAGE} per page.",
            )
            matches = matches[:MAX_FIELD_VALUES_PER_PAGE]

        values = [
            _cap_value(val, warnings, f"field '{field_name}'")
            for el in matches
            if (val := _read_element_value(el, attr_name, base_url, field_name)) != ""
        ]

        if not values:
            add_warning(warnings, f"No elements matched selector '{selector}' for field '{field_name}'.")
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
        add_warning(warnings_list, f"No containers matched item_selector '{item_selector}'.")
        return []

    if len(containers) > MAX_ITEMS_PER_PAGE:
        add_warning(
            warnings_list,
            f"Matched {len(containers)} containers for '{item_selector}'; limited to {MAX_ITEMS_PER_PAGE} per page.",
        )
        containers = containers[:MAX_ITEMS_PER_PAGE]

    item_warnings: list[str] = []
    items = [
        extract_custom_fields(container, fields, base_url, item_warnings, single_value=True)
        for container in containers
    ]
    missing_count = 0
    for msg in item_warnings:
        if msg.startswith("No elements matched selector"):
            missing_count += 1
        else:
            add_warning(warnings_list, msg)
    if missing_count == len(containers) * len(fields):
        add_warning(warnings_list, f"Fields did not match inside any '{item_selector}' container.")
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
        add_warning(warnings, f"Pagination stopped: no element matched '{next_page_selector}'.")
        return None

    href = matches[0].get("href")
    if not href or not str(href).strip():
        add_warning(warnings, f"Pagination element '{next_page_selector}' has no href attribute.")
        return None

    return urljoin(base_url, str(href).strip())


def extract_standard_data(
    soup: BeautifulSoup,
    base_url: str,
    warnings: list[str] | None = None,
) -> dict:
    """Extract standard page metadata, headings, resolved links, and resolved images."""
    warnings_list = warnings if warnings is not None else []

    raw_title = soup.title.get_text(strip=True) if soup.title else None
    title = _cap_value(raw_title, warnings_list, "title") if raw_title else None

    meta = soup.find("meta", attrs={"name": "description"})
    raw_desc = meta.get("content") if meta else None
    description = (
        _cap_value(str(raw_desc), warnings_list, "description") if raw_desc else None
    )

    headings: dict[str, list[str]] = {}
    for level in ("h1", "h2", "h3"):
        tags = soup.find_all(level)
        if len(tags) > MAX_HEADINGS_PER_TYPE:
            add_warning(
                warnings_list,
                f"Found {len(tags)} <{level}> headings; limited to {MAX_HEADINGS_PER_TYPE} per page.",
            )
            tags = tags[:MAX_HEADINGS_PER_TYPE]
        headings[level] = [
            _cap_value(tag.get_text(strip=True), warnings_list, f"<{level}>")
            for tag in tags
        ]

    links = []
    link_tags = soup.find_all("a", href=True)
    for tag in link_tags:
        href = tag["href"].strip()
        if not href:
            continue
        if len(links) >= MAX_LINKS_PER_PAGE:
            add_warning(
                warnings_list,
                f"Link extraction limited to {MAX_LINKS_PER_PAGE} links per page.",
            )
            break
        links.append({
            "text": _cap_value(tag.get_text(strip=True), warnings_list, "link text"),
            "url": _cap_value(urljoin(base_url, href), warnings_list, "link URL"),
        })

    images = []
    image_tags = soup.find_all("img", src=True)
    for tag in image_tags:
        src = tag["src"].strip()
        if not src:
            continue
        if len(images) >= MAX_IMAGES_PER_PAGE:
            add_warning(
                warnings_list,
                f"Image extraction limited to {MAX_IMAGES_PER_PAGE} images per page.",
            )
            break
        images.append({
            "alt": _cap_value((tag.get("alt") or "").strip(), warnings_list, "image alt"),
            "url": _cap_value(urljoin(base_url, src), warnings_list, "image URL"),
        })

    return {
        "title": title,
        "description": description,
        "headings": headings,
        "links": links,
        "images": images,
    }
