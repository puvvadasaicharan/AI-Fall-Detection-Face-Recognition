"""Configuration and default thresholds for AI Guardian."""

from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
FACES_DIR = DATA_DIR / "faces"
EMBEDDINGS_DIR = DATA_DIR / "embeddings"
DATABASE_DIR = BASE_DIR / "database"
DATABASE_PATH = DATABASE_DIR / "ai_guardian.db"
YOLO_MODEL_PATH = BASE_DIR / "yolo11n-pose.pt"

# Ensure required directories exist without disturbing existing contents.
FACES_DIR.mkdir(parents=True, exist_ok=True)
EMBEDDINGS_DIR.mkdir(parents=True, exist_ok=True)
DATABASE_DIR.mkdir(parents=True, exist_ok=True)

DEFAULT_SETTINGS = {
    # Preserved from fall_detection.py
    "torso_angle_threshold": 55.0,
    "aspect_ratio_threshold": 0.9,
    "fall_duration": 1.5,
    "min_consecutive_frames": 8,
    "yolo_conf": 0.5,
    # Preserved from recognize_face.py (experimental until validated)
    "recognition_threshold": 0.90,
    # Operational defaults
    "camera_index": 0,
    "face_recognition_interval": 3,
    "alert_cooldown_seconds": 10.0,
    "detection_log_cooldown_seconds": 15.0,
    "registration_target_images": 20,
    # Emergency notification flag (disabled by default; prototype safety guard)
    "emergency_notifications_enabled": False,
}
