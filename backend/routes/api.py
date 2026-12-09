"""Flask REST API routes for AI Guardian."""

from __future__ import annotations

import base64
import csv
import io
import time
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from flask import Blueprint, Response, current_app, jsonify, request, send_file

from backend.database import sanitize_identifier


api_bp = Blueprint("api", __name__, url_prefix="/api")


def _render_status_placeholder_jpeg(title: str, subtitle: str) -> bytes:
    """Create a dark-themed placeholder JPEG frame when stream is idle or paused."""
    canvas = np.zeros((480, 800, 3), dtype=np.uint8)
    canvas[:] = (20, 12, 8)  # Deep dark navy BGR
    cv2.rectangle(canvas, (20, 20), (780, 460), (60, 45, 25), 2)
    cv2.putText(
        canvas,
        "AI GUARDIAN // LIVE STREAM",
        (48, 80),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.65,
        (248, 189, 56),
        2,
    )
    cv2.putText(
        canvas,
        title,
        (48, 225),
        cv2.FONT_HERSHEY_SIMPLEX,
        1.05,
        (245, 245, 245),
        2,
    )
    cv2.putText(
        canvas,
        subtitle,
        (48, 270),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.6,
        (180, 190, 205),
        1,
    )
    _, jpg = cv2.imencode(".jpg", canvas, [int(cv2.IMWRITE_JPEG_QUALITY), 80])
    return jpg.tobytes()


@api_bp.get("/status")
def get_status() -> Response:
    engine = current_app.config["AI_ENGINE"]
    return jsonify(engine.get_status())


@api_bp.get("/dashboard")
def get_dashboard() -> Response:
    db = current_app.config["DB"]
    engine = current_app.config["AI_ENGINE"]
    summary = db.get_dashboard_summary()
    status = engine.get_status()
    active_secs = engine.get_active_session_seconds()
    completed_secs = summary["counts"].get("completed_monitoring_seconds", 0.0)
    summary["counts"]["active_session_seconds"] = active_secs
    summary["counts"]["total_monitoring_seconds"] = round(completed_secs + active_secs, 1)
    return jsonify(
        {
            **summary,
            "system": {
                "monitoring_active": status["monitoring_active"],
                "camera": status["camera"],
                "models": status["models"],
                "hardware": status["hardware"],
                "telemetry": status["telemetry"],
            },
        }
    )


@api_bp.get("/video_feed")
def video_feed() -> Response:
    engine = current_app.config["AI_ENGINE"]

    def generate():
        idle_jpeg = _render_status_placeholder_jpeg(
            "Monitoring Standby",
            "Click 'Start Monitoring' to activate webcam, YOLO11 Pose & FaceNet.",
        )
        while True:
            if engine.is_monitoring():
                jpeg = engine.get_latest_jpeg()
                if jpeg is None:
                    cam_err = engine.camera.get_status().get("error")
                    frame_bytes = _render_status_placeholder_jpeg(
                        "Initializing Camera...",
                        cam_err or "Waiting for webcam frames...",
                    )
                else:
                    frame_bytes = jpeg
                delay = 0.03
            else:
                frame_bytes = idle_jpeg
                delay = 0.35

            yield (
                b"--frame\r\n"
                b"Content-Type: image/jpeg\r\n\r\n" + frame_bytes + b"\r\n"
            )
            time.sleep(delay)

    return Response(
        generate(),
        mimetype="multipart/x-mixed-replace; boundary=frame",
    )


@api_bp.get("/registration_feed")
def registration_feed() -> Response:
    engine = current_app.config["AI_ENGINE"]

    def generate():
        idle_jpeg = _render_status_placeholder_jpeg(
            "Registration Preview Inactive",
            "Enter person details and start a capture session to preview webcam.",
        )
        while True:
            jpeg = engine.get_registration_preview_jpeg()
            frame_bytes = jpeg if jpeg is not None else idle_jpeg
            yield (
                b"--frame\r\n"
                b"Content-Type: image/jpeg\r\n\r\n" + frame_bytes + b"\r\n"
            )
            time.sleep(0.05 if jpeg is not None else 0.35)

    return Response(
        generate(),
        mimetype="multipart/x-mixed-replace; boundary=frame",
    )


@api_bp.post("/monitoring/start")
def start_monitoring() -> tuple[Response, int] | Response:
    engine = current_app.config["AI_ENGINE"]
    ok, payload = engine.start_monitoring()
    if not ok:
        return jsonify(payload), 400
    return jsonify(payload)


@api_bp.post("/monitoring/stop")
def stop_monitoring() -> Response:
    engine = current_app.config["AI_ENGINE"]
    return jsonify(engine.stop_monitoring())


@api_bp.get("/events")
def get_events() -> Response:
    db = current_app.config["DB"]
    search = request.args.get("search", "", type=str)
    event_type = request.args.get("event_type", "", type=str)
    status = request.args.get("status", "", type=str)
    page = max(request.args.get("page", 1, type=int), 1)
    page_size = min(max(request.args.get("page_size", 20, type=int), 1), 100)
    return jsonify(
        db.query_events(
            search=search,
            event_type=event_type,
            status=status,
            page=page,
            page_size=page_size,
        )
    )


@api_bp.get("/events/export")
def export_events_csv() -> Response:
    db = current_app.config["DB"]
    search = request.args.get("search", "", type=str)
    event_type = request.args.get("event_type", "", type=str)
    status = request.args.get("status", "", type=str)
    rows = db.export_events(search=search, event_type=event_type, status=status)

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "ID",
            "Person UID",
            "Person Name",
            "Event Type",
            "Status",
            "Confidence",
            "Torso Angle",
            "Aspect Ratio",
            "Face Distance",
            "Details",
            "Created At (UTC)",
        ]
    )
    for row in rows:
        writer.writerow(
            [
                row["id"],
                row["person_uid"] or "",
                row["person_name"],
                row["event_type"],
                row["status"],
                row["confidence"] if row["confidence"] is not None else "",
                row["torso_angle"] if row["torso_angle"] is not None else "",
                row["aspect_ratio"] if row["aspect_ratio"] is not None else "",
                row["face_distance"] if row["face_distance"] is not None else "",
                row["details"] or "",
                row["created_at"],
            ]
        )

    csv_bytes = io.BytesIO(output.getvalue().encode("utf-8"))
    csv_bytes.seek(0)
    return send_file(
        csv_bytes,
        mimetype="text/csv",
        as_attachment=True,
        download_name="ai_guardian_events.csv",
    )


@api_bp.get("/persons")
def get_persons() -> Response:
    db = current_app.config["DB"]
    db.sync_existing_persons()
    persons = db.list_persons()
    for p in persons:
        p["thumbnail_url"] = (
            f"/api/persons/{p['id']}/image/{p['sample_images'][0]}"
            if p.get("sample_images")
            else None
        )
    return jsonify({"persons": persons, "total": len(persons)})


@api_bp.get("/persons/<int:person_id>/image/<path:filename>")
def get_person_image(person_id: int, filename: str) -> tuple[Response, int] | Response:
    db = current_app.config["DB"]
    person = db.get_person(person_id)
    if not person:
        return jsonify({"error": "Person not found."}), 404

    base_dir = Path(person["images_dir"]).resolve()
    target = (base_dir / filename).resolve()
    if base_dir not in target.parents or not target.exists():
        return jsonify({"error": "Image not found."}), 404

    return send_file(str(target), mimetype="image/jpeg")


@api_bp.post("/persons/register/start")
def start_person_registration() -> tuple[Response, int] | Response:
    engine = current_app.config["AI_ENGINE"]
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", "")).strip()
    person_uid = str(data.get("person_uid", "") or name).strip()
    target_images = int(data.get("target_images", 20))
    ok, payload = engine.start_registration_session(
        person_uid=person_uid,
        name=name,
        target_images=target_images,
    )
    if not ok:
        return jsonify(payload), 400
    return jsonify(payload)


@api_bp.post("/persons/register/capture")
def capture_person_sample() -> tuple[Response, int] | Response:
    engine = current_app.config["AI_ENGINE"]
    ok, payload = engine.capture_registration_sample()
    if not ok:
        return jsonify(payload), 400
    return jsonify(payload)


@api_bp.post("/persons/register/finish")
def finish_person_registration() -> tuple[Response, int] | Response:
    engine = current_app.config["AI_ENGINE"]
    ok, payload = engine.finish_registration_session()
    if not ok:
        return jsonify(payload), 400
    return jsonify(payload)


@api_bp.post("/persons/register/cancel")
def cancel_person_registration() -> Response:
    engine = current_app.config["AI_ENGINE"]
    return jsonify(engine.cancel_registration_session())


@api_bp.get("/persons/register/status")
def get_person_registration_status() -> Response:
    engine = current_app.config["AI_ENGINE"]
    return jsonify(engine.get_registration_status())


@api_bp.post("/persons/register")
def register_person_direct() -> tuple[Response, int] | Response:
    """Register a person from uploaded images (base64 JSON) or active webcam session."""
    engine = current_app.config["AI_ENGINE"]
    db = current_app.config["DB"]
    data = request.get_json(silent=True) or {}

    name = str(data.get("name", "")).strip()
    person_uid = sanitize_identifier(str(data.get("person_uid", "") or name))
    raw_images = data.get("images")

    if not name or not person_uid:
        return jsonify({"error": "Name and valid unique ID are required."}), 400

    # If no image list is passed, delegate to finishing an active webcam registration session
    if not raw_images:
        ok, payload = engine.finish_registration_session()
        if not ok:
            return jsonify(payload), 400
        return jsonify(payload), 201

    if not isinstance(raw_images, list):
        return jsonify({"error": "'images' must be a list of base64 image strings."}), 400

    frames: list[np.ndarray] = []
    embeddings: list[np.ndarray] = []
    for item in raw_images:
        if not isinstance(item, str):
            continue
        b64_part = item.split(",", 1)[1] if "," in item else item
        try:
            img_bytes = base64.b64decode(b64_part)
            arr = np.frombuffer(img_bytes, dtype=np.uint8)
            frame = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        except Exception:
            frame = None
        if frame is None:
            continue
        emb, _, err = engine.face_service.detect_and_extract_single(frame)
        if emb is not None and err is None:
            frames.append(frame)
            embeddings.append(emb)

    if not embeddings:
        return (
            jsonify(
                {"error": "No valid faces detected in the provided registration images."}
            ),
            400,
        )

    person = engine.face_service.save_registration(
        person_uid=person_uid,
        name=name,
        frames=frames,
        embeddings=embeddings,
    )
    db.add_event(
        event_type="person_registered",
        status="registered",
        person_name=person["name"],
        person_uid=person["person_uid"],
        details=f"Registered {len(embeddings)} face images via API.",
    )
    return jsonify({"person": person, "captured_count": len(embeddings)}), 201


@api_bp.delete("/persons/<int:person_id>")
def delete_person(person_id: int) -> tuple[Response, int] | Response:
    db = current_app.config["DB"]
    engine = current_app.config["AI_ENGINE"]

    person = db.delete_person(person_id)
    if not person:
        return jsonify({"error": "Person not found."}), 404

    engine.face_service.delete_person_assets(person)
    db.add_event(
        event_type="person_deleted",
        status="deleted",
        person_name=person["name"],
        person_uid=person["person_uid"],
        details="Registered person data and embeddings removed.",
    )
    return jsonify({"deleted": True, "person": person})


@api_bp.get("/alerts")
def get_alerts() -> Response:
    db = current_app.config["DB"]
    status = request.args.get("status", "", type=str)
    limit = min(max(request.args.get("limit", 100, type=int), 1), 500)
    alerts = db.list_alerts(status=status, limit=limit)
    return jsonify({"alerts": alerts, "total": len(alerts)})


@api_bp.post("/alerts/<int:alert_id>/acknowledge")
def acknowledge_alert(alert_id: int) -> tuple[Response, int] | Response:
    db = current_app.config["DB"]
    engine = current_app.config["AI_ENGINE"]
    data = request.get_json(silent=True) or {}
    acknowledged_by = str(data.get("acknowledged_by", "Operator")).strip() or "Operator"

    updated = db.acknowledge_alert(alert_id, acknowledged_by=acknowledged_by)
    if not updated:
        return jsonify({"error": "Alert not found."}), 404

    engine._emit("alert_updated", updated)
    return jsonify({"alert": updated})


@api_bp.get("/settings")
def get_settings() -> Response:
    db = current_app.config["DB"]
    return jsonify(
        {
            "settings": db.get_settings(),
            "notes": {
                "recognition_threshold": (
                    "Experimental threshold (default 0.90) from recognize_face.py. "
                    "Validate under real lighting/camera conditions before relying on it."
                ),
                "fall_detection": (
                    "Requires sustained torso_angle > threshold and aspect_ratio > threshold "
                    "across multiple consecutive frames and fall_duration seconds."
                ),
                "emergency_notifications": (
                    "External emergency calls/SMS are disabled in this prototype."
                ),
            },
        }
    )


@api_bp.put("/settings")
def update_settings() -> tuple[Response, int] | Response:
    db = current_app.config["DB"]
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON payload."}), 400

    numeric_bounds: dict[str, tuple[float, float]] = {
        "torso_angle_threshold": (25.0, 85.0),
        "aspect_ratio_threshold": (0.4, 2.5),
        "fall_duration": (0.3, 10.0),
        "min_consecutive_frames": (2, 120),
        "yolo_conf": (0.15, 0.95),
        "recognition_threshold": (0.40, 1.50),
        "camera_index": (0, 10),
        "face_recognition_interval": (1, 30),
        "alert_cooldown_seconds": (1.0, 120.0),
        "detection_log_cooldown_seconds": (1.0, 300.0),
        "registration_target_images": (5, 30),
    }

    cleaned: dict[str, Any] = {}
    for key, val in data.items():
        if key in numeric_bounds:
            low, high = numeric_bounds[key]
            try:
                num = float(val)
            except (TypeError, ValueError):
                return jsonify({"error": f"Invalid numeric value for '{key}'."}), 400
            if not (low <= num <= high):
                return (
                    jsonify(
                        {"error": f"'{key}' must be between {low} and {high}."}
                    ),
                    400,
                )
            if key in (
                "min_consecutive_frames",
                "camera_index",
                "face_recognition_interval",
                "registration_target_images",
            ):
                cleaned[key] = int(num)
            else:
                cleaned[key] = round(num, 3)

    updated = db.update_settings(cleaned)
    return jsonify({"settings": updated})
