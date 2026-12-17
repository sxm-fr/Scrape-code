"""SQLite-backed storage for scrape history and database health checks."""

import json
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path

from app.core import config

HISTORY_DB_PATH = config.HISTORY_DB_PATH

_init_lock = threading.Lock()
_initialized_paths: set[Path] = set()


def _resolve_db_path(db_path: Path | None) -> Path:
    return db_path if db_path is not None else HISTORY_DB_PATH


def _connect(db_path: Path | None = None) -> sqlite3.Connection:
    resolved = _resolve_db_path(db_path)
    conn = sqlite3.connect(str(resolved), timeout=5.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout = 5000")
    return conn


def init_db(db_path: Path | None = None) -> None:
    """Create the scrape_history table and enable WAL mode for reliability."""
    resolved = _resolve_db_path(db_path)
    resolved.parent.mkdir(parents=True, exist_ok=True)
    with _init_lock:
        with _connect(resolved) as conn:
            conn.execute("PRAGMA journal_mode = WAL")
            conn.execute("PRAGMA synchronous = NORMAL")
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS scrape_history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    url TEXT NOT NULL,
                    title TEXT,
                    status_code INTEGER NOT NULL,
                    pages_scraped INTEGER NOT NULL DEFAULT 1,
                    total_links INTEGER NOT NULL DEFAULT 0,
                    render_js INTEGER NOT NULL DEFAULT 0,
                    result_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                )
                """
            )
            conn.commit()
        _initialized_paths.add(resolved)


def _ensure_initialized(resolved: Path) -> None:
    """Initialize SQLite schema once per DB path rather than repeating DDL on every query."""
    if resolved in _initialized_paths and resolved.exists():
        return
    init_db(resolved)


def check_db_health(db_path: Path | None = None) -> tuple[bool, str]:
    """Verify database connectivity by running a lightweight SELECT 1 query."""
    try:
        resolved = _resolve_db_path(db_path)
        _ensure_initialized(resolved)
        with _connect(resolved) as conn:
            conn.execute("SELECT 1").fetchone()
        return True, "ok"
    except sqlite3.Error as exc:
        return False, str(exc)


def save_history_entry(
    result: dict,
    *,
    render_js: bool = False,
    db_path: Path | None = None,
) -> int:
    """Persist a completed scrape result, enforce retention cap, and return its row ID."""
    resolved = _resolve_db_path(db_path)
    _ensure_initialized(resolved)
    created_at = datetime.now(timezone.utc).isoformat()
    max_entries = max(1, int(config.MAX_HISTORY_ENTRIES))
    with _connect(resolved) as conn:
        cursor = conn.execute(
            """
            INSERT INTO scrape_history (
                url, title, status_code, pages_scraped, total_links,
                render_js, result_json, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                result.get("url", ""),
                result.get("title"),
                int(result.get("status_code", 200)),
                int(result.get("pages_scraped", 1)),
                int(result.get("total_links", 0)),
                1 if render_js else 0,
                json.dumps(result),
                created_at,
            ),
        )
        conn.execute(
            """
            DELETE FROM scrape_history
            WHERE id NOT IN (
                SELECT id FROM scrape_history
                ORDER BY id DESC
                LIMIT ?
            )
            """,
            (max_entries,),
        )
        conn.commit()
        return int(cursor.lastrowid)


def list_history(limit: int = 25, db_path: Path | None = None) -> list[dict]:
    """Return recent scrape history summaries ordered newest first."""
    resolved = _resolve_db_path(db_path)
    _ensure_initialized(resolved)
    with _connect(resolved) as conn:
        rows = conn.execute(
            """
            SELECT id, url, title, status_code, pages_scraped, total_links, render_js, created_at
            FROM scrape_history
            ORDER BY id DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()

    return [
        {
            "id": row["id"],
            "url": row["url"],
            "title": row["title"],
            "status_code": row["status_code"],
            "pages_scraped": row["pages_scraped"],
            "total_links": row["total_links"],
            "render_js": bool(row["render_js"]),
            "created_at": row["created_at"],
        }
        for row in rows
    ]


def get_history_entry(entry_id: int, db_path: Path | None = None) -> dict | None:
    """Return a single full history entry (including parsed data) by ID."""
    resolved = _resolve_db_path(db_path)
    _ensure_initialized(resolved)
    with _connect(resolved) as conn:
        row = conn.execute(
            "SELECT * FROM scrape_history WHERE id = ?",
            (entry_id,),
        ).fetchone()

    if row is None:
        return None

    return {
        "id": row["id"],
        "url": row["url"],
        "title": row["title"],
        "status_code": row["status_code"],
        "pages_scraped": row["pages_scraped"],
        "total_links": row["total_links"],
        "render_js": bool(row["render_js"]),
        "created_at": row["created_at"],
        "data": json.loads(row["result_json"]),
    }


def delete_history_entry(entry_id: int, db_path: Path | None = None) -> bool:
    """Delete one history entry by ID; returns True if a row was removed."""
    resolved = _resolve_db_path(db_path)
    _ensure_initialized(resolved)
    with _connect(resolved) as conn:
        cursor = conn.execute("DELETE FROM scrape_history WHERE id = ?", (entry_id,))
        conn.commit()
        return cursor.rowcount > 0


def clear_history(db_path: Path | None = None) -> int:
    """Delete all history entries and return the number of rows removed."""
    resolved = _resolve_db_path(db_path)
    _ensure_initialized(resolved)
    with _connect(resolved) as conn:
        cursor = conn.execute("DELETE FROM scrape_history")
        conn.commit()
        return int(cursor.rowcount)
