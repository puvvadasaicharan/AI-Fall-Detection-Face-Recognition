"""SQLite database management and existing-data synchronization for AI Guardian."""

from __future__ import annotations

from contextlib import contextmanager
import json
import re
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

import numpy as np

from backend.config import (
    DATABASE_PATH,
    DEFAULT_SETTINGS,
    EMBEDDINGS_DIR,
    FACES_DIR,
)


def utc_now_iso() -> str:
    """Return current UTC timestamp in ISO-8601 format."""
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def sanitize_identifier(value: str) -> str:
    """Normalize a person identifier into a filesystem-safe slug."""
    cleaned = re.sub(r"[^a-zA-Z0-9_-]+", "_", value.strip())
    return cleaned.strip("_")


class Database:
    """Thread-safe SQLite repository for persons, events, alerts, and settings."""

    def __init__(self, db_path: Path = DATABASE_PATH) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._init_schema()
        self._seed_default_settings()
        self.sync_existing_persons()

    @contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        try:
            yield conn
        finally:
            conn.close()

    def _init_schema(self) -> None:
        with self._lock, self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS persons (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    person_uid TEXT NOT NULL UNIQUE,
                    name TEXT NOT NULL,
                    embedding_path TEXT NOT NULL,
                    images_dir TEXT NOT NULL,
                    image_count INTEGER NOT NULL DEFAULT 0,
                    embedding_dim INTEGER NOT NULL DEFAULT 512,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    person_uid TEXT,
                    person_name TEXT NOT NULL DEFAULT 'UNKNOWN',
                    event_type TEXT NOT NULL,
                    status TEXT NOT NULL,
                    confidence REAL,
                    torso_angle REAL,
                    aspect_ratio REAL,
                    face_distance REAL,
                    details TEXT,
                    created_at TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_events_created_at ON events(created_at DESC);
                CREATE INDEX IF NOT EXISTS idx_events_type ON events(event_type);

                CREATE TABLE IF NOT EXISTS alerts (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    event_id INTEGER REFERENCES events(id) ON DELETE SET NULL,
                    person_uid TEXT,
                    person_name TEXT NOT NULL DEFAULT 'UNKNOWN',
                    alert_type TEXT NOT NULL,
                    severity TEXT NOT NULL DEFAULT 'high',
                    status TEXT NOT NULL DEFAULT 'active',
                    message TEXT NOT NULL,
                    torso_angle REAL,
                    aspect_ratio REAL,
                    acknowledged_by TEXT,
                    acknowledged_at TEXT,
                    created_at TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_alerts_status ON alerts(status);
                CREATE INDEX IF NOT EXISTS idx_alerts_created_at ON alerts(created_at DESC);

                CREATE TABLE IF NOT EXISTS settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                """
            )
            conn.commit()

    def _seed_default_settings(self) -> None:
        now = utc_now_iso()
        with self._lock, self._connect() as conn:
            for key, value in DEFAULT_SETTINGS.items():
                conn.execute(
                    """
                    INSERT OR IGNORE INTO settings (key, value, updated_at)
                    VALUES (?, ?, ?)
                    """,
                    (key, json.dumps(value), now),
                )
            conn.commit()

    def sync_existing_persons(self) -> None:
        """Register pre-existing data/embeddings/*.npy and data/faces/* entries into SQLite."""
        now = utc_now_iso()
        with self._lock, self._connect() as conn:
            existing_rows = conn.execute(
                "SELECT person_uid, embedding_path FROM persons"
            ).fetchall()
            known_uids = {row["person_uid"] for row in existing_rows}
            known_paths = {Path(row["embedding_path"]).resolve() for row in existing_rows}

            for npy_file in sorted(EMBEDDINGS_DIR.glob("*.npy")):
                resolved = npy_file.resolve()
                stem = npy_file.stem
                if stem in known_uids or resolved in known_paths:
                    continue

                face_dir = FACES_DIR / stem
                image_count = (
                    len(list(face_dir.glob("*.jpg"))) + len(list(face_dir.glob("*.png")))
                    if face_dir.exists()
                    else 0
                )
                try:
                    arr = np.load(npy_file)
                    if arr.ndim == 1:
                        arr = arr.reshape(1, -1)
                    emb_dim = int(arr.shape[1]) if arr.size > 0 else 512
                    if image_count == 0 and arr.ndim == 2:
                        image_count = int(arr.shape[0])
                except Exception:
                    emb_dim = 512

                conn.execute(
                    """
                    INSERT INTO persons (
                        person_uid, name, embedding_path, images_dir,
                        image_count, embedding_dim, created_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        stem,
                        stem,
                        str(npy_file),
                        str(face_dir),
                        image_count,
                        emb_dim,
                        now,
                    ),
                )
            conn.commit()

    # --- Settings ---
    def get_settings(self) -> dict[str, Any]:
        with self._lock, self._connect() as conn:
            rows = conn.execute("SELECT key, value FROM settings").fetchall()
        merged = dict(DEFAULT_SETTINGS)
        for row in rows:
            try:
                merged[row["key"]] = json.loads(row["value"])
            except Exception:
                merged[row["key"]] = row["value"]
        return merged

    def update_settings(self, updates: dict[str, Any]) -> dict[str, Any]:
        now = utc_now_iso()
        with self._lock, self._connect() as conn:
            for key, value in updates.items():
                if key not in DEFAULT_SETTINGS:
                    continue
                # Never allow enabling external emergency calls silently without explicit config
                if key == "emergency_notifications_enabled":
                    value = bool(value)
                conn.execute(
                    """
                    INSERT INTO settings (key, value, updated_at)
                    VALUES (?, ?, ?)
                    ON CONFLICT(key) DO UPDATE SET
                        value = excluded.value,
                        updated_at = excluded.updated_at
                    """,
                    (key, json.dumps(value), now),
                )
            conn.commit()
        return self.get_settings()

    # --- Persons ---
    def list_persons(self) -> list[dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                """
                SELECT id, person_uid, name, embedding_path, images_dir,
                       image_count, embedding_dim, created_at
                FROM persons
                ORDER BY created_at DESC, id DESC
                """
            ).fetchall()
        result = []
        for row in rows:
            item = dict(row)
            face_dir = Path(item["images_dir"])
            sample_images = []
            if face_dir.exists():
                sample_images = sorted(p.name for p in face_dir.glob("*.jpg"))[:4]
            item["sample_images"] = sample_images
            item["embedding_exists"] = Path(item["embedding_path"]).exists()
            result.append(item)
        return result

    def get_person(self, person_id: int) -> dict[str, Any] | None:
        with self._lock, self._connect() as conn:
            row = conn.execute(
                """
                SELECT id, person_uid, name, embedding_path, images_dir,
                       image_count, embedding_dim, created_at
                FROM persons
                WHERE id = ?
                """,
                (person_id,),
            ).fetchone()
        return dict(row) if row else None

    def get_person_by_uid(self, person_uid: str) -> dict[str, Any] | None:
        with self._lock, self._connect() as conn:
            row = conn.execute(
                """
                SELECT id, person_uid, name, embedding_path, images_dir,
                       image_count, embedding_dim, created_at
                FROM persons
                WHERE person_uid = ?
                """,
                (person_uid,),
            ).fetchone()
        return dict(row) if row else None

    def upsert_person(
        self,
        person_uid: str,
        name: str,
        embedding_path: str,
        images_dir: str,
        image_count: int,
        embedding_dim: int = 512,
    ) -> dict[str, Any]:
        now = utc_now_iso()
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO persons (
                    person_uid, name, embedding_path, images_dir,
                    image_count, embedding_dim, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(person_uid) DO UPDATE SET
                    name = excluded.name,
                    embedding_path = excluded.embedding_path,
                    images_dir = excluded.images_dir,
                    image_count = excluded.image_count,
                    embedding_dim = excluded.embedding_dim
                """,
                (person_uid, name, embedding_path, images_dir, image_count, embedding_dim, now),
            )
            conn.commit()
            row = conn.execute(
                "SELECT * FROM persons WHERE person_uid = ?",
                (person_uid,),
            ).fetchone()
        return dict(row)

    def delete_person(self, person_id: int) -> dict[str, Any] | None:
        person = self.get_person(person_id)
        if not person:
            return None
        with self._lock, self._connect() as conn:
            conn.execute("DELETE FROM persons WHERE id = ?", (person_id,))
            conn.commit()
        return person

    # --- Events ---
    def add_event(
        self,
        event_type: str,
        status: str,
        person_name: str = "UNKNOWN",
        person_uid: str | None = None,
        confidence: float | None = None,
        torso_angle: float | None = None,
        aspect_ratio: float | None = None,
        face_distance: float | None = None,
        details: str | None = None,
    ) -> dict[str, Any]:
        now = utc_now_iso()
        with self._lock, self._connect() as conn:
            cursor = conn.execute(
                """
                INSERT INTO events (
                    person_uid, person_name, event_type, status,
                    confidence, torso_angle, aspect_ratio, face_distance,
                    details, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    person_uid,
                    person_name,
                    event_type,
                    status,
                    confidence,
                    torso_angle,
                    aspect_ratio,
                    face_distance,
                    details,
                    now,
                ),
            )
            conn.commit()
            row = conn.execute(
                "SELECT * FROM events WHERE id = ?",
                (cursor.lastrowid,),
            ).fetchone()
        return dict(row)

    def query_events(
        self,
        search: str = "",
        event_type: str = "",
        status: str = "",
        page: int = 1,
        page_size: int = 20,
    ) -> dict[str, Any]:
        clauses: list[str] = []
        params: list[Any] = []

        if search:
            like = f"%{search.strip()}%"
            clauses.append(
                "(person_name LIKE ? OR event_type LIKE ? OR status LIKE ? OR COALESCE(details, '') LIKE ?)"
            )
            params.extend([like, like, like, like])
        if event_type:
            clauses.append("event_type = ?")
            params.append(event_type)
        if status:
            clauses.append("status = ?")
            params.append(status)

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        offset = max(page - 1, 0) * page_size

        with self._lock, self._connect() as conn:
            total = conn.execute(
                f"SELECT COUNT(*) AS cnt FROM events {where_sql}",
                params,
            ).fetchone()["cnt"]
            rows = conn.execute(
                f"""
                SELECT * FROM events
                {where_sql}
                ORDER BY id DESC
                LIMIT ? OFFSET ?
                """,
                [*params, page_size, offset],
            ).fetchall()

        return {
            "items": [dict(r) for r in rows],
            "total": int(total),
            "page": page,
            "page_size": page_size,
            "total_pages": max((int(total) + page_size - 1) // page_size, 1),
        }

    def export_events(
        self,
        search: str = "",
        event_type: str = "",
        status: str = "",
    ) -> list[dict[str, Any]]:
        result = self.query_events(
            search=search,
            event_type=event_type,
            status=status,
            page=1,
            page_size=10000,
        )
        return result["items"]

    # --- Alerts ---
    def add_alert(
        self,
        alert_type: str,
        message: str,
        person_name: str = "UNKNOWN",
        person_uid: str | None = None,
        event_id: int | None = None,
        severity: str = "high",
        torso_angle: float | None = None,
        aspect_ratio: float | None = None,
    ) -> dict[str, Any]:
        now = utc_now_iso()
        with self._lock, self._connect() as conn:
            cursor = conn.execute(
                """
                INSERT INTO alerts (
                    event_id, person_uid, person_name, alert_type,
                    severity, status, message, torso_angle, aspect_ratio, created_at
                )
                VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)
                """,
                (
                    event_id,
                    person_uid,
                    person_name,
                    alert_type,
                    severity,
                    message,
                    torso_angle,
                    aspect_ratio,
                    now,
                ),
            )
            conn.commit()
            row = conn.execute(
                "SELECT * FROM alerts WHERE id = ?",
                (cursor.lastrowid,),
            ).fetchone()
        return dict(row)

    def list_alerts(self, status: str = "", limit: int = 100) -> list[dict[str, Any]]:
        with self._lock, self._connect() as conn:
            if status:
                rows = conn.execute(
                    """
                    SELECT * FROM alerts
                    WHERE status = ?
                    ORDER BY id DESC
                    LIMIT ?
                    """,
                    (status, limit),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT * FROM alerts
                    ORDER BY id DESC
                    LIMIT ?
                    """,
                    (limit,),
                ).fetchall()
        return [dict(r) for r in rows]

    def acknowledge_alert(
        self, alert_id: int, acknowledged_by: str = "Operator"
    ) -> dict[str, Any] | None:
        now = utc_now_iso()
        with self._lock, self._connect() as conn:
            existing = conn.execute(
                "SELECT * FROM alerts WHERE id = ?",
                (alert_id,),
            ).fetchone()
            if not existing:
                return None
            conn.execute(
                """
                UPDATE alerts
                SET status = 'acknowledged',
                    acknowledged_by = ?,
                    acknowledged_at = ?
                WHERE id = ?
                """,
                (acknowledged_by, now, alert_id),
            )
            conn.commit()
            updated = conn.execute(
                "SELECT * FROM alerts WHERE id = ?",
                (alert_id,),
            ).fetchone()
        return dict(updated)

    # --- Dashboard Aggregates (100% real SQLite counts) ---
    def get_dashboard_summary(self) -> dict[str, Any]:
        with self._lock, self._connect() as conn:
            total_persons = conn.execute(
                "SELECT COUNT(*) AS cnt FROM persons"
            ).fetchone()["cnt"]
            total_people_detected = conn.execute(
                "SELECT COUNT(*) AS cnt FROM events WHERE event_type = 'person_detected'"
            ).fetchone()["cnt"]
            total_fall_events = conn.execute(
                "SELECT COUNT(*) AS cnt FROM events WHERE event_type IN ('fall_confirmed', 'possible_fall')"
            ).fetchone()["cnt"]
            confirmed_falls = conn.execute(
                "SELECT COUNT(*) AS cnt FROM events WHERE event_type = 'fall_confirmed'"
            ).fetchone()["cnt"]
            normal_activity_count = conn.execute(
                "SELECT COUNT(*) AS cnt FROM events WHERE event_type = 'normal_activity'"
            ).fetchone()["cnt"]
            active_alerts_count = conn.execute(
                "SELECT COUNT(*) AS cnt FROM alerts WHERE status = 'active'"
            ).fetchone()["cnt"]

            recent_activity = [
                dict(r)
                for r in conn.execute(
                    "SELECT * FROM events ORDER BY id DESC LIMIT 10"
                ).fetchall()
            ]
            recent_alerts = [
                dict(r)
                for r in conn.execute(
                    "SELECT * FROM alerts ORDER BY id DESC LIMIT 8"
                ).fetchall()
            ]

            timeline_rows = conn.execute(
                """
                SELECT substr(created_at, 1, 13) || ':00' AS bucket,
                       SUM(CASE WHEN event_type = 'person_detected' THEN 1 ELSE 0 END) AS detections,
                       SUM(CASE WHEN event_type IN ('fall_confirmed', 'possible_fall') THEN 1 ELSE 0 END) AS falls,
                       SUM(CASE WHEN event_type = 'normal_activity' THEN 1 ELSE 0 END) AS normal
                FROM events
                GROUP BY bucket
                ORDER BY bucket DESC
                LIMIT 24
                """
            ).fetchall()

            session_rows = conn.execute(
                """
                SELECT event_type, created_at
                FROM events
                WHERE event_type IN ('monitoring_started', 'monitoring_stopped')
                ORDER BY id ASC
                """
            ).fetchall()

            recent_unknown_events = [
                dict(r)
                for r in conn.execute(
                    """
                    SELECT * FROM events
                    WHERE event_type = 'person_detected' AND status = 'unknown'
                    ORDER BY id DESC
                    LIMIT 6
                    """
                ).fetchall()
            ]

            breakdown_rows = conn.execute(
                """
                SELECT event_type, COUNT(*) AS count
                FROM events
                GROUP BY event_type
                ORDER BY count DESC
                """
            ).fetchall()

        # Sum closed monitoring sessions from actual SQLite lifecycle timestamps
        completed_seconds = 0.0
        open_start: datetime | None = None
        for row in session_rows:
            try:
                ts = datetime.fromisoformat(row["created_at"])
            except Exception:
                continue
            if row["event_type"] == "monitoring_started":
                if open_start is None:
                    open_start = ts
            elif row["event_type"] == "monitoring_stopped" and open_start is not None:
                completed_seconds += max((ts - open_start).total_seconds(), 0.0)
                open_start = None

        return {
            "counts": {
                "total_registered_persons": int(total_persons),
                "total_people_detected": int(total_people_detected),
                "total_fall_events": int(total_fall_events),
                "confirmed_fall_events": int(confirmed_falls),
                "normal_activity_count": int(normal_activity_count),
                "active_alerts": int(active_alerts_count),
                "completed_monitoring_seconds": round(completed_seconds, 1),
            },
            "recent_activity": recent_activity,
            "recent_alerts": recent_alerts,
            "recent_unknown_events": recent_unknown_events,
            "event_breakdown": [dict(r) for r in breakdown_rows],
            "timeline": [dict(r) for r in reversed(timeline_rows)],
        }
