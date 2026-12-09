"""YOLO11 Pose fall detection service preserving existing fall_detection.py logic."""

from __future__ import annotations

import math
import threading
import time
from typing import Any

import numpy as np
import torch
from ultralytics import YOLO

from backend.config import YOLO_MODEL_PATH


class FallService:
    """Loads YOLO11 Pose once on startup and evaluates fall posture over consecutive frames."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.device: int | str = 0 if torch.cuda.is_available() else "cpu"
        self.model: YOLO | None = None
        self.model_loaded: bool = False
        self.load_error: str | None = None

        # Temporal confirmation state
        self._fall_start_time: float | None = None
        self._consecutive_fall_frames: int = 0
        self._confirmed_in_episode: bool = False

        self._load_model()

    def _load_model(self) -> None:
        try:
            self.model = YOLO(str(YOLO_MODEL_PATH))
            self.model_loaded = True
            self.load_error = None
        except Exception as exc:
            self.model = None
            self.model_loaded = False
            self.load_error = f"Failed to load YOLO11 Pose model: {exc}"

    def reset_episode(self) -> None:
        """Reset temporal confirmation counters when monitoring restarts or person leaves."""
        with self._lock:
            self._fall_start_time = None
            self._consecutive_fall_frames = 0
            self._confirmed_in_episode = False

    def evaluate_posture(
        self,
        points: np.ndarray,
        box: np.ndarray,
        settings: dict[str, Any],
        keypoint_confs: np.ndarray | None = None,
        now: float | None = None,
    ) -> dict[str, Any]:
        """Evaluate torso angle, aspect ratio, and multi-frame fall confirmation.

        Preserves the exact shoulder/hip geometry from fall_detection.py while adding
        keypoint validity checks and consecutive-frame + duration confirmation so a
        single noisy frame never triggers a confirmed fall.
        """
        current_time = time.time() if now is None else now
        torso_angle_threshold = float(settings.get("torso_angle_threshold", 55.0))
        aspect_ratio_threshold = float(settings.get("aspect_ratio_threshold", 0.9))
        fall_duration = float(settings.get("fall_duration", 1.5))
        min_consecutive_frames = int(settings.get("min_consecutive_frames", 8))

        left_shoulder = points[5]
        right_shoulder = points[6]
        left_hip = points[11]
        right_hip = points[12]

        # Ensure shoulder/hip keypoints are actually detected (non-zero & confident if conf provided)
        required_pts = [left_shoulder, right_shoulder, left_hip, right_hip]
        keypoints_valid = all(float(pt[0]) > 0.0 and float(pt[1]) > 0.0 for pt in required_pts)
        if keypoints_valid and keypoint_confs is not None:
            for idx in (5, 6, 11, 12):
                if float(keypoint_confs[idx]) < 0.25:
                    keypoints_valid = False
                    break

        x1, y1, x2, y2 = map(int, box)
        width = max(x2 - x1, 0)
        height = max(y2 - y1, 1)
        aspect_ratio = width / max(height, 1)

        if keypoints_valid:
            shoulder_center = (left_shoulder + right_shoulder) / 2.0
            hip_center = (left_hip + right_hip) / 2.0
            dx = abs(float(shoulder_center[0] - hip_center[0]))
            dy = abs(float(shoulder_center[1] - hip_center[1]))
            torso_angle = math.degrees(math.atan2(dx, dy + 1e-6))
            possible_fall = (
                torso_angle > torso_angle_threshold
                and aspect_ratio > aspect_ratio_threshold
            )
        else:
            torso_angle = 0.0
            possible_fall = False

        with self._lock:
            if possible_fall:
                if self._fall_start_time is None:
                    self._fall_start_time = current_time
                self._consecutive_fall_frames += 1
                elapsed = current_time - self._fall_start_time

                if (
                    elapsed >= fall_duration
                    and self._consecutive_fall_frames >= min_consecutive_frames
                ):
                    status = "POSSIBLE FALL DETECTED!"
                    state_code = "fall_detected"
                    newly_confirmed = not self._confirmed_in_episode
                    self._confirmed_in_episode = True
                else:
                    status = "CHECKING POSTURE..."
                    state_code = "checking_posture"
                    newly_confirmed = False
            else:
                self._fall_start_time = None
                self._consecutive_fall_frames = 0
                self._confirmed_in_episode = False
                elapsed = 0.0
                status = "NORMAL"
                state_code = "normal"
                newly_confirmed = False

            consecutive_frames = self._consecutive_fall_frames

        return {
            "keypoints_valid": keypoints_valid,
            "torso_angle": round(float(torso_angle), 2),
            "aspect_ratio": round(float(aspect_ratio), 3),
            "possible_fall": bool(possible_fall),
            "status": status,
            "state_code": state_code,
            "elapsed_seconds": round(float(elapsed), 2),
            "consecutive_frames": int(consecutive_frames),
            "newly_confirmed": bool(newly_confirmed),
            "bbox": [x1, y1, x2, y2],
        }

    def analyze_frame(
        self, frame: np.ndarray, settings: dict[str, Any]
    ) -> dict[str, Any]:
        """Run YOLO11 Pose prediction on a frame and evaluate fall status."""
        if not self.model_loaded or self.model is None:
            return {
                "annotated_frame": frame.copy(),
                "person_count": 0,
                "posture": {
                    "keypoints_valid": False,
                    "torso_angle": 0.0,
                    "aspect_ratio": 0.0,
                    "possible_fall": False,
                    "status": "NORMAL",
                    "state_code": "normal",
                    "elapsed_seconds": 0.0,
                    "consecutive_frames": 0,
                    "newly_confirmed": False,
                    "bbox": None,
                },
                "error": self.load_error,
            }

        conf = float(settings.get("yolo_conf", 0.5))
        results = self.model.predict(
            frame,
            device=self.device,
            conf=conf,
            verbose=False,
        )
        result = results[0]
        annotated = result.plot(boxes=True, labels=False)

        boxes = result.boxes
        keypoints_obj = result.keypoints
        person_count = int(len(boxes)) if boxes is not None else 0

        if (
            keypoints_obj is not None
            and boxes is not None
            and person_count > 0
            and len(keypoints_obj.xy) > 0
        ):
            best_index = int(boxes.conf.argmax().item())
            points = keypoints_obj.xy[best_index].cpu().numpy()
            kpt_confs = (
                keypoints_obj.conf[best_index].cpu().numpy()
                if keypoints_obj.conf is not None
                else None
            )
            box = boxes.xyxy[best_index].cpu().numpy()
            box_conf = float(boxes.conf[best_index].item())
            posture = self.evaluate_posture(
                points=points,
                box=box,
                settings=settings,
                keypoint_confs=kpt_confs,
            )
            posture["pose_confidence"] = round(box_conf, 3)
        else:
            # No person detected in frame -> reset episode state safely
            self.reset_episode()
            posture = {
                "keypoints_valid": False,
                "torso_angle": 0.0,
                "aspect_ratio": 0.0,
                "possible_fall": False,
                "status": "NORMAL",
                "state_code": "normal",
                "elapsed_seconds": 0.0,
                "consecutive_frames": 0,
                "newly_confirmed": False,
                "bbox": None,
                "pose_confidence": 0.0,
            }

        return {
            "annotated_frame": annotated,
            "person_count": person_count,
            "posture": posture,
            "error": None,
        }
