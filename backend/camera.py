"""Thread-safe singleton camera manager preventing duplicate webcam handles."""

from __future__ import annotations

import threading
import time
from typing import Any

import cv2
import numpy as np


class CameraManager:
    """Manages a single shared OpenCV VideoCapture instance across the app."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._cap: cv2.VideoCapture | None = None
        self._camera_index: int = 0
        self._mode: str = "idle"  # idle | monitoring | registration
        self._last_error: str | None = None
        self._last_frame: np.ndarray | None = None
        self._last_frame_ts: float = 0.0
        self._resolution: tuple[int, int] | None = None
        self._consecutive_failures: int = 0

    def open(self, camera_index: int = 0, mode: str = "monitoring") -> tuple[bool, str | None]:
        """Open the webcam if not already open, or switch its active mode."""
        with self._lock:
            if self._cap is not None and self._cap.isOpened():
                if self._camera_index == camera_index:
                    self._mode = mode
                    self._last_error = None
                    return True, None
                self._release_unlocked()

            self._camera_index = camera_index
            self._last_error = None
            self._consecutive_failures = 0

            # Prefer DirectShow on Windows (matches existing scripts), fallback to default backend.
            cap = cv2.VideoCapture(camera_index, cv2.CAP_DSHOW)
            if not cap.isOpened():
                cap.release()
                cap = cv2.VideoCapture(camera_index)

            if not cap.isOpened():
                cap.release()
                self._cap = None
                self._mode = "idle"
                self._last_error = (
                    f"Camera index {camera_index} could not be opened. "
                    "Verify webcam connection and ensure no other application is locking it."
                )
                return False, self._last_error

            width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
            height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
            self._resolution = (width, height) if width > 0 and height > 0 else None
            self._cap = cap
            self._mode = mode
            return True, None

    def read(self) -> tuple[bool, np.ndarray | None, str | None]:
        """Read a single frame safely from the active webcam handle."""
        with self._lock:
            if self._cap is None or not self._cap.isOpened():
                return False, None, self._last_error or "Camera is not connected."

            success, frame = self._cap.read()
            if not success or frame is None:
                self._consecutive_failures += 1
                if self._consecutive_failures >= 10:
                    self._last_error = "Webcam stopped delivering frames."
                return False, None, self._last_error or "Failed to read frame from webcam."

            self._consecutive_failures = 0
            self._last_error = None
            self._last_frame = frame
            self._last_frame_ts = time.time()
            h, w = frame.shape[:2]
            self._resolution = (w, h)
            return True, frame.copy(), None

    def get_last_frame(self) -> np.ndarray | None:
        with self._lock:
            return None if self._last_frame is None else self._last_frame.copy()

    def release(self, mode: str | None = None) -> None:
        """Release webcam only if idle/forced or owned by the caller's mode."""
        with self._lock:
            if mode is not None and self._mode != mode:
                return
            self._release_unlocked()

    def _release_unlocked(self) -> None:
        if self._cap is not None:
            try:
                self._cap.release()
            except Exception:
                pass
            self._cap = None
        self._mode = "idle"
        self._consecutive_failures = 0

    def is_connected(self) -> bool:
        with self._lock:
            return self._cap is not None and self._cap.isOpened()

    def get_mode(self) -> str:
        with self._lock:
            return self._mode

    def get_status(self) -> dict[str, Any]:
        with self._lock:
            connected = self._cap is not None and self._cap.isOpened()
            return {
                "connected": connected,
                "mode": self._mode if connected else "idle",
                "camera_index": self._camera_index,
                "resolution": (
                    f"{self._resolution[0]}x{self._resolution[1]}"
                    if self._resolution
                    else None
                ),
                "last_frame_age_ms": (
                    round((time.time() - self._last_frame_ts) * 1000, 1)
                    if self._last_frame_ts > 0
                    else None
                ),
                "error": self._last_error,
            }
