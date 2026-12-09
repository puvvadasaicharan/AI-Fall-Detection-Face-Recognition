"""Background AI inference coordinator, MJPEG frame producer, and registration session manager."""

from __future__ import annotations

import threading
import time
from typing import Any

import cv2
import numpy as np

from backend.camera import CameraManager
from backend.database import Database, sanitize_identifier
from backend.face_service import FaceService
from backend.fall_service import FallService
from backend.system_stats import get_system_stats


class AIEngine:
    """Coordinates single-camera background AI inference and live registration."""

    def __init__(self, db: Database, socketio: Any | None = None) -> None:
        self.db = db
        self.socketio = socketio
        self.camera = CameraManager()
        self.fall_service = FallService()
        self.face_service = FaceService(db)

        self._lock = threading.RLock()
        self._running = False
        self._stop_event = threading.Event()
        self._worker_thread: threading.Thread | None = None

        self._latest_jpeg: bytes | None = None
        self._latest_telemetry: dict[str, Any] = self._build_idle_telemetry()

        # Cooldown tracking to keep SQLite logs clean and meaningful
        self._last_person_log_ts: dict[str, float] = {}
        self._last_alert_ts: float = 0.0
        self._last_normal_log_ts: float = 0.0
        self._last_checking_log_ts: float = 0.0
        self._cached_faces: list[dict[str, Any]] = []
        self._frame_counter: int = 0
        self._fps: float = 0.0
        self._session_started_ts: float | None = None

        # Active face-registration buffer
        self._reg_active: bool = False
        self._reg_uid: str = ""
        self._reg_name: str = ""
        self._reg_target: int = 20
        self._reg_frames: list[np.ndarray] = []
        self._reg_embeddings: list[np.ndarray] = []
        self._reg_was_monitoring: bool = False

    def _build_idle_telemetry(self) -> dict[str, Any]:
        return {
            "monitoring_active": False,
            "fall_status": "NORMAL",
            "state_code": "idle",
            "torso_angle": 0.0,
            "aspect_ratio": 0.0,
            "elapsed_seconds": 0.0,
            "consecutive_frames": 0,
            "person_count": 0,
            "recognized_faces": [],
            "primary_person": "NONE",
            "fps": 0.0,
            "inference_ms": 0.0,
            "camera": self.camera.get_status(),
        }

    def is_monitoring(self) -> bool:
        with self._lock:
            return self._running

    def get_active_session_seconds(self) -> float:
        with self._lock:
            if not self._running or self._session_started_ts is None:
                return 0.0
            return round(max(time.time() - self._session_started_ts, 0.0), 1)

    def start_monitoring(self) -> tuple[bool, dict[str, Any]]:
        """Start the single-camera AI monitoring loop in a background thread."""
        with self._lock:
            if self._reg_active:
                return False, {
                    "error": "Finish or cancel active face registration before starting monitoring."
                }
            if self._running:
                return True, self.get_status()

            settings = self.db.get_settings()
            cam_idx = int(settings.get("camera_index", 0))
            ok, err = self.camera.open(camera_index=cam_idx, mode="monitoring")
            if not ok:
                return False, {"error": err or "Unable to open camera."}

            self.fall_service.reset_episode()
            self.face_service.reload_embeddings()
            self._cached_faces = []
            self._frame_counter = 0
            self._last_normal_log_ts = time.time()
            self._session_started_ts = time.time()
            self._stop_event.clear()
            self._running = True

            self._worker_thread = threading.Thread(
                target=self._monitoring_loop,
                name="AIGuardianWorker",
                daemon=True,
            )
            self._worker_thread.start()

        self.db.add_event(
            event_type="monitoring_started",
            status="active",
            person_name="SYSTEM",
            details="Live AI fall detection & face recognition started.",
        )
        self._emit("status_update", self.get_status())
        return True, self.get_status()

    def stop_monitoring(self) -> dict[str, Any]:
        """Stop the background monitoring loop and release the webcam."""
        thread_to_join: threading.Thread | None = None
        with self._lock:
            if not self._running:
                return self.get_status()
            self._running = False
            self._stop_event.set()
            thread_to_join = self._worker_thread

        if thread_to_join is not None and thread_to_join.is_alive():
            thread_to_join.join(timeout=3.0)

        self.camera.release(mode="monitoring")
        self.fall_service.reset_episode()
        with self._lock:
            self._latest_telemetry = self._build_idle_telemetry()
            self._latest_jpeg = None
            self._session_started_ts = None

        self.db.add_event(
            event_type="monitoring_stopped",
            status="stopped",
            person_name="SYSTEM",
            details="Live AI monitoring stopped.",
        )
        self._emit("status_update", self.get_status())
        return self.get_status()

    def _monitoring_loop(self) -> None:
        last_emit_ts = 0.0
        fps_window_start = time.time()
        fps_frames = 0

        while not self._stop_event.is_set():
            loop_start = time.time()
            ok, frame, err = self.camera.read()
            if not ok or frame is None:
                with self._lock:
                    self._latest_telemetry = {
                        **self._build_idle_telemetry(),
                        "monitoring_active": True,
                        "state_code": "camera_error",
                        "camera": self.camera.get_status(),
                        "error": err,
                    }
                if time.time() - last_emit_ts > 0.5:
                    self._emit("telemetry", self._latest_telemetry)
                    last_emit_ts = time.time()
                time.sleep(0.1)
                continue

            settings = self.db.get_settings()
            self._frame_counter += 1
            fps_frames += 1
            model_errors: list[str] = []

            # 1. YOLO11 Pose + Fall Detection every frame
            try:
                fall_res = self.fall_service.analyze_frame(frame, settings)
                if fall_res.get("error"):
                    model_errors.append(fall_res["error"])
            except Exception as exc:
                model_errors.append(f"YOLO11 Pose inference error: {exc}")
                fall_res = {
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
                        "pose_confidence": 0.0,
                    },
                    "error": str(exc),
                }

            annotated = fall_res["annotated_frame"]
            posture = fall_res["posture"]

            # 2. FaceNet recognition every N frames (reuses loaded models)
            face_interval = max(int(settings.get("face_recognition_interval", 3)), 1)
            rec_threshold = float(settings.get("recognition_threshold", 0.90))
            if not self.face_service.models_loaded:
                if self.face_service.load_error:
                    model_errors.append(self.face_service.load_error)
                self._cached_faces = []
            elif self._frame_counter % face_interval == 1 or face_interval == 1:
                try:
                    self._cached_faces = self.face_service.recognize_frame(
                        frame, threshold=rec_threshold
                    )
                except Exception as exc:
                    model_errors.append(f"FaceNet recognition error: {exc}")
                    self._cached_faces = []

            faces = list(self._cached_faces)

            # 3. Draw FaceNet bounding boxes & labels onto annotated frame
            for face in faces:
                fx1, fy1, fx2, fy2 = face["box"]
                if face["recognized"]:
                    dist_str = (
                        f" ({face['distance']:.2f})"
                        if face["distance"] is not None
                        else ""
                    )
                    label = f"{face['name']}{dist_str}"
                    color = (16, 185, 129)  # Emerald BGR
                else:
                    label = "UNKNOWN"
                    color = (68, 68, 239)  # Red BGR

                cv2.rectangle(annotated, (fx1, fy1), (fx2, fy2), color, 2)
                cv2.putText(
                    annotated,
                    label,
                    (fx1, max(fy1 - 10, 24)),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.65,
                    color,
                    2,
                )

            # 4. Draw fall status HUD matching fall_detection.py feedback
            state_code = posture["state_code"]
            if state_code == "fall_detected":
                banner_color = (68, 68, 239)
            elif state_code == "checking_posture":
                banner_color = (0, 165, 255)
            else:
                banner_color = (16, 185, 129)

            cv2.putText(
                annotated,
                posture["status"],
                (20, 38),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.85,
                banner_color,
                3,
            )
            cv2.putText(
                annotated,
                f"Angle: {posture['torso_angle']:.1f} deg | AR: {posture['aspect_ratio']:.2f}",
                (20, 72),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.65,
                (255, 225, 80),
                2,
            )

            # Determine primary person label
            recognized_names = [f["name"] for f in faces if f["recognized"]]
            primary_face = faces[0] if faces else None
            if recognized_names:
                primary_person = recognized_names[0]
                primary_uid = next(
                    (f["person_uid"] for f in faces if f["recognized"]), None
                )
                primary_dist = next(
                    (f["distance"] for f in faces if f["recognized"]), None
                )
            elif faces:
                primary_person = "UNKNOWN"
                primary_uid = None
                primary_dist = primary_face["distance"] if primary_face else None
            elif fall_res["person_count"] > 0:
                primary_person = "UNKNOWN"
                primary_uid = None
                primary_dist = None
            else:
                primary_person = "NONE"
                primary_uid = None
                primary_dist = None

            # 5. Persist real events & alerts with cooldowns
            now = time.time()
            self._handle_event_logging(
                now=now,
                settings=settings,
                fall_res=fall_res,
                posture=posture,
                faces=faces,
                primary_person=primary_person,
                primary_uid=primary_uid,
                primary_dist=primary_dist,
            )

            # 6. Encode JPEG for MJPEG stream
            inference_ms = round((now - loop_start) * 1000, 1)
            elapsed_fps_window = now - fps_window_start
            if elapsed_fps_window >= 1.0:
                self._fps = round(fps_frames / elapsed_fps_window, 1)
                fps_frames = 0
                fps_window_start = now

            ret, jpg = cv2.imencode(
                ".jpg", annotated, [int(cv2.IMWRITE_JPEG_QUALITY), 82]
            )
            telemetry = {
                "monitoring_active": True,
                "fall_status": posture["status"],
                "state_code": posture["state_code"],
                "torso_angle": posture["torso_angle"],
                "aspect_ratio": posture["aspect_ratio"],
                "elapsed_seconds": posture["elapsed_seconds"],
                "consecutive_frames": posture["consecutive_frames"],
                "person_count": fall_res["person_count"],
                "recognized_faces": faces,
                "primary_person": primary_person,
                "fps": self._fps,
                "inference_ms": inference_ms,
                "camera": self.camera.get_status(),
                "model_errors": model_errors,
                "error": "; ".join(model_errors) if model_errors else None,
            }

            with self._lock:
                if ret:
                    self._latest_jpeg = jpg.tobytes()
                self._latest_telemetry = telemetry

            if now - last_emit_ts >= 0.25:
                self._emit("telemetry", telemetry)
                last_emit_ts = now

    def _handle_event_logging(
        self,
        now: float,
        settings: dict[str, Any],
        fall_res: dict[str, Any],
        posture: dict[str, Any],
        faces: list[dict[str, Any]],
        primary_person: str,
        primary_uid: str | None,
        primary_dist: float | None,
    ) -> None:
        det_cooldown = float(settings.get("detection_log_cooldown_seconds", 15.0))
        alert_cooldown = float(settings.get("alert_cooldown_seconds", 10.0))

        # Log person detection (recognized or UNKNOWN) with per-identity cooldown
        for face in faces:
            key = face["person_uid"] or "UNKNOWN"
            last_ts = self._last_person_log_ts.get(key, 0.0)
            if now - last_ts >= det_cooldown:
                self._last_person_log_ts[key] = now
                self.db.add_event(
                    event_type="person_detected",
                    status="recognized" if face["recognized"] else "unknown",
                    person_name=face["name"],
                    person_uid=face["person_uid"],
                    confidence=face["probability"],
                    face_distance=face["distance"],
                    details=(
                        f"Face matched ({face['distance']:.3f})"
                        if face["recognized"] and face["distance"] is not None
                        else "Unrecognized face detected"
                    ),
                )

        # Log posture warning when sustained >= 4 frames (not single frame)
        if (
            posture["state_code"] == "checking_posture"
            and posture["consecutive_frames"] == 4
            and now - self._last_checking_log_ts >= alert_cooldown
        ):
            self._last_checking_log_ts = now
            self.db.add_event(
                event_type="possible_fall",
                status="checking_posture",
                person_name=primary_person,
                person_uid=primary_uid,
                confidence=posture.get("pose_confidence"),
                torso_angle=posture["torso_angle"],
                aspect_ratio=posture["aspect_ratio"],
                face_distance=primary_dist,
                details="Posture threshold exceeded; monitoring confirmation window.",
            )

        # Confirmed fall event + active alert
        if posture["newly_confirmed"] and now - self._last_alert_ts >= alert_cooldown:
            self._last_alert_ts = now
            event = self.db.add_event(
                event_type="fall_confirmed",
                status="confirmed_fall",
                person_name=primary_person,
                person_uid=primary_uid,
                confidence=posture.get("pose_confidence"),
                torso_angle=posture["torso_angle"],
                aspect_ratio=posture["aspect_ratio"],
                face_distance=primary_dist,
                details=(
                    f"Fall posture sustained for {posture['elapsed_seconds']:.1f}s "
                    f"({posture['consecutive_frames']} frames)."
                ),
            )
            alert = self.db.add_alert(
                event_id=event["id"],
                person_uid=primary_uid,
                person_name=primary_person,
                alert_type="FALL_DETECTED",
                severity="critical",
                message=(
                    f"Possible fall confirmed for {primary_person} "
                    f"(angle {posture['torso_angle']:.1f}°, aspect ratio {posture['aspect_ratio']:.2f})."
                ),
                torso_angle=posture["torso_angle"],
                aspect_ratio=posture["aspect_ratio"],
            )
            self._emit("fall_alert", {"event": event, "alert": alert})

        # Log periodic normal activity sample every 30s while a person is present & normal
        if (
            fall_res["person_count"] > 0
            and posture["state_code"] == "normal"
            and now - self._last_normal_log_ts >= 30.0
        ):
            self._last_normal_log_ts = now
            self.db.add_event(
                event_type="normal_activity",
                status="normal",
                person_name=primary_person,
                person_uid=primary_uid,
                confidence=posture.get("pose_confidence"),
                torso_angle=posture["torso_angle"],
                aspect_ratio=posture["aspect_ratio"],
                face_distance=primary_dist,
                details="Normal upright/safe activity observed.",
            )

    def get_latest_jpeg(self) -> bytes | None:
        with self._lock:
            return self._latest_jpeg

    # --- Face Registration Session (reuses the single CameraManager) ---
    def start_registration_session(
        self, person_uid: str, name: str, target_images: int = 20
    ) -> tuple[bool, dict[str, Any]]:
        clean_uid = sanitize_identifier(person_uid)
        clean_name = name.strip()
        if not clean_uid or not clean_name:
            return False, {"error": "Both person name and valid unique ID are required."}

        was_monitoring = self.is_monitoring()
        if was_monitoring:
            self.stop_monitoring()

        settings = self.db.get_settings()
        cam_idx = int(settings.get("camera_index", 0))
        ok, err = self.camera.open(camera_index=cam_idx, mode="registration")
        if not ok:
            if was_monitoring:
                self.start_monitoring()
            return False, {"error": err or "Could not access webcam for registration."}

        with self._lock:
            self._reg_active = True
            self._reg_uid = clean_uid
            self._reg_name = clean_name
            self._reg_target = max(1, min(int(target_images), 30))
            self._reg_frames = []
            self._reg_embeddings = []
            self._reg_was_monitoring = was_monitoring

        return True, self.get_registration_status()

    def get_registration_preview_jpeg(self) -> bytes | None:
        """Read a live webcam frame with MTCNN face overlay during registration."""
        if not self._reg_active:
            return None
        ok, frame, _ = self.camera.read()
        if not ok or frame is None:
            return None

        display = frame.copy()
        if self.face_service.models_loaded and self.face_service.mtcnn is not None:
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            with self.face_service._lock:
                boxes, _ = self.face_service.mtcnn.detect(rgb)
            if boxes is not None:
                for box in boxes:
                    x1, y1, x2, y2 = map(int, box)
                    cv2.rectangle(display, (x1, y1), (x2, y2), (56, 189, 248), 2)

        with self._lock:
            captured = len(self._reg_embeddings)
            target = self._reg_target
            name = self._reg_name

        cv2.putText(
            display,
            f"Registering {name}: {captured}/{target}",
            (20, 36),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.8,
            (56, 189, 248),
            2,
        )
        ret, jpg = cv2.imencode(".jpg", display, [int(cv2.IMWRITE_JPEG_QUALITY), 82])
        return jpg.tobytes() if ret else None

    def capture_registration_sample(self) -> tuple[bool, dict[str, Any]]:
        """Capture one aligned face frame and generate its 512-d FaceNet embedding."""
        with self._lock:
            if not self._reg_active:
                return False, {"error": "No active registration session."}
            if len(self._reg_embeddings) >= self._reg_target:
                return True, {
                    **self.get_registration_status(),
                    "message": "Target number of face samples already captured.",
                }

        ok, frame, err = self.camera.read()
        if not ok or frame is None:
            return False, {"error": err or "Camera frame unavailable."}

        embedding, box, face_err = self.face_service.detect_and_extract_single(frame)
        if face_err or embedding is None:
            return False, {"error": face_err or "No face detected."}

        with self._lock:
            self._reg_frames.append(frame)
            self._reg_embeddings.append(embedding)
            status = self.get_registration_status()

        return True, {**status, "box": box}

    def finish_registration_session(self) -> tuple[bool, dict[str, Any]]:
        """Save captured face images & embeddings to disk/SQLite and close session."""
        with self._lock:
            if not self._reg_active:
                return False, {"error": "No active registration session."}
            frames = list(self._reg_frames)
            embeddings = list(self._reg_embeddings)
            uid = self._reg_uid
            name = self._reg_name
            was_monitoring = self._reg_was_monitoring

        if not embeddings:
            return False, {"error": "Capture at least 1 face image before saving."}

        try:
            person = self.face_service.save_registration(
                person_uid=uid,
                name=name,
                frames=frames,
                embeddings=embeddings,
            )
        except Exception as exc:
            return False, {"error": str(exc)}
        finally:
            self._cleanup_registration_camera(restart_monitoring=was_monitoring)

        self.db.add_event(
            event_type="person_registered",
            status="registered",
            person_name=person["name"],
            person_uid=person["person_uid"],
            details=f"Registered {len(embeddings)} face images and 512-d FaceNet embeddings.",
        )
        return True, {"person": person, "captured_count": len(embeddings)}

    def cancel_registration_session(self) -> dict[str, Any]:
        with self._lock:
            was_monitoring = self._reg_was_monitoring
        self._cleanup_registration_camera(restart_monitoring=was_monitoring)
        return self.get_registration_status()

    def _cleanup_registration_camera(self, restart_monitoring: bool = False) -> None:
        with self._lock:
            self._reg_active = False
            self._reg_uid = ""
            self._reg_name = ""
            self._reg_frames = []
            self._reg_embeddings = []
            self._reg_was_monitoring = False
        self.camera.release(mode="registration")
        if restart_monitoring:
            self.start_monitoring()

    def get_registration_status(self) -> dict[str, Any]:
        with self._lock:
            return {
                "active": self._reg_active,
                "person_uid": self._reg_uid,
                "name": self._reg_name,
                "captured": len(self._reg_embeddings),
                "target": self._reg_target,
                "camera": self.camera.get_status(),
            }

    def get_status(self) -> dict[str, Any]:
        with self._lock:
            telemetry = dict(self._latest_telemetry)
        return {
            "system_name": "AI GUARDIAN",
            "subtitle": "Intelligent Fall Detection & Face Recognition System",
            "prototype_notice": (
                "Prototype monitoring system. Not a certified medical or emergency safety device."
            ),
            "monitoring_active": self.is_monitoring(),
            "registration_active": self._reg_active,
            "camera": self.camera.get_status(),
            "models": {
                "yolo_pose": {
                    "loaded": self.fall_service.model_loaded,
                    "model": "yolo11n-pose.pt",
                    "device": str(self.fall_service.device),
                    "error": self.fall_service.load_error,
                },
                "face_recognition": {
                    "loaded": self.face_service.models_loaded,
                    "detector": "MTCNN",
                    "encoder": "InceptionResnetV1 (vggface2, 512-d)",
                    "device": str(self.face_service.device),
                    "registered_embeddings": self.face_service.get_registered_count(),
                    "error": self.face_service.load_error,
                },
            },
            "hardware": get_system_stats(),
            "telemetry": telemetry,
            "settings": self.db.get_settings(),
        }

    def _emit(self, event_name: str, payload: dict[str, Any]) -> None:
        if self.socketio is not None:
            try:
                self.socketio.emit(event_name, payload)
            except Exception:
                pass
