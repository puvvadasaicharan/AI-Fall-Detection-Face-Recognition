"""MTCNN + InceptionResnetV1 (VGGFace2) face recognition and registration service."""

from __future__ import annotations

import shutil
import threading
from pathlib import Path
from typing import Any

import cv2
import numpy as np
import torch
from facenet_pytorch import InceptionResnetV1, MTCNN
from PIL import Image

from backend.config import EMBEDDINGS_DIR, FACES_DIR
from backend.database import Database, sanitize_identifier


class FaceService:
    """Loads MTCNN and FaceNet once on GPU/CPU and handles recognition & registration."""

    def __init__(self, db: Database) -> None:
        self.db = db
        self._lock = threading.RLock()
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        self.mtcnn: MTCNN | None = None
        self.facenet: InceptionResnetV1 | None = None
        self.models_loaded: bool = False
        self.load_error: str | None = None
        self._embeddings_cache: dict[str, dict[str, Any]] = {}

        self._load_models()
        self.reload_embeddings()

    def _load_models(self) -> None:
        try:
            self.mtcnn = MTCNN(
                image_size=160,
                margin=20,
                keep_all=True,
                device=self.device,
            )
            self.facenet = InceptionResnetV1(pretrained="vggface2").eval().to(self.device)
            self.models_loaded = True
            self.load_error = None
        except Exception as exc:
            self.models_loaded = False
            self.load_error = f"Failed to load FaceNet/MTCNN models: {exc}"

    def reload_embeddings(self) -> None:
        """Load and L2-normalize all registered embeddings from SQLite + data/embeddings."""
        self.db.sync_existing_persons()
        persons = self.db.list_persons()
        cache: dict[str, dict[str, Any]] = {}

        for person in persons:
            emb_path = Path(person["embedding_path"])
            if not emb_path.exists():
                continue
            try:
                stored = np.load(emb_path)
                if stored.ndim == 1:
                    stored = stored.reshape(1, -1)
                if stored.size == 0:
                    continue
                norms = np.linalg.norm(stored, axis=1, keepdims=True)
                normalized = stored / np.maximum(norms, 1e-10)
                cache[person["person_uid"]] = {
                    "person_uid": person["person_uid"],
                    "name": person["name"],
                    "embeddings": normalized,
                }
            except Exception:
                continue

        with self._lock:
            self._embeddings_cache = cache

    def get_registered_count(self) -> int:
        with self._lock:
            return len(self._embeddings_cache)

    def recognize_frame(
        self, frame: np.ndarray, threshold: float = 0.90
    ) -> list[dict[str, Any]]:
        """Detect faces and match 512-d embeddings against registered people."""
        if not self.models_loaded or self.mtcnn is None or self.facenet is None:
            return []

        rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        pil_img = Image.fromarray(rgb)

        with self._lock:
            boxes, probabilities = self.mtcnn.detect(pil_img)
            if boxes is None or len(boxes) == 0:
                return []

            face_tensors = self.mtcnn.extract(pil_img, boxes, save_path=None)
            if face_tensors is None:
                return []

            if face_tensors.ndim == 3:
                face_tensors = face_tensors.unsqueeze(0)

            with torch.no_grad():
                face_tensors = face_tensors.to(self.device)
                embeddings = self.facenet(face_tensors).cpu().numpy()

            cache_snapshot = dict(self._embeddings_cache)

        detections: list[dict[str, Any]] = []
        for idx, (box, embedding) in enumerate(zip(boxes, embeddings)):
            x1, y1, x2, y2 = [int(v) for v in box]
            prob = (
                float(probabilities[idx])
                if probabilities is not None and idx < len(probabilities) and probabilities[idx] is not None
                else 0.0
            )
            norm_emb = embedding / max(float(np.linalg.norm(embedding)), 1e-10)

            best_uid: str | None = None
            best_name = "UNKNOWN"
            best_distance = float("inf")

            for uid, entry in cache_snapshot.items():
                distances = np.linalg.norm(entry["embeddings"] - norm_emb, axis=1)
                dist = float(np.min(distances))
                if dist < best_distance:
                    best_distance = dist
                    best_uid = uid
                    best_name = entry["name"]

            recognized = bool(cache_snapshot) and best_distance <= float(threshold)
            detections.append(
                {
                    "box": [x1, y1, x2, y2],
                    "name": best_name if recognized else "UNKNOWN",
                    "person_uid": best_uid if recognized else None,
                    "distance": round(best_distance, 4) if best_distance != float("inf") else None,
                    "recognized": recognized,
                    "probability": round(prob, 3),
                }
            )

        return detections

    def detect_and_extract_single(
        self, frame: np.ndarray
    ) -> tuple[np.ndarray | None, list[int] | None, str | None]:
        """Detect the most prominent face in a frame and compute its 512-d FaceNet embedding."""
        if not self.models_loaded or self.mtcnn is None or self.facenet is None:
            return None, None, self.load_error or "FaceNet models not loaded."

        rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        pil_img = Image.fromarray(rgb)

        with self._lock:
            boxes, probs = self.mtcnn.detect(pil_img)
            if boxes is None or len(boxes) == 0:
                return None, None, "No face detected in frame. Look clearly at the camera."

            face_tensors = self.mtcnn.extract(pil_img, boxes, save_path=None)
            if face_tensors is None:
                return None, None, "Face alignment failed. Please adjust position and lighting."

            if face_tensors.ndim == 3:
                face_tensors = face_tensors.unsqueeze(0)

            # Select highest-confidence face if multiple are visible
            best_idx = 0
            if probs is not None and len(probs) > 1:
                valid_probs = [float(p) if p is not None else 0.0 for p in probs]
                best_idx = int(np.argmax(valid_probs[: len(face_tensors)]))

            best_tensor = face_tensors[best_idx].unsqueeze(0).to(self.device)
            with torch.no_grad():
                embedding = self.facenet(best_tensor).squeeze(0).cpu().numpy()

        box = [int(v) for v in boxes[best_idx]]
        return embedding, box, None

    def save_registration(
        self,
        person_uid: str,
        name: str,
        frames: list[np.ndarray],
        embeddings: list[np.ndarray],
    ) -> dict[str, Any]:
        """Persist captured face images and 512-d embeddings into data/ and SQLite."""
        safe_uid = sanitize_identifier(person_uid)
        if not safe_uid:
            raise ValueError("Person ID must contain alphanumeric characters.")
        clean_name = name.strip()
        if not clean_name:
            raise ValueError("Person name cannot be empty.")
        if not embeddings or not frames:
            raise ValueError("At least one valid face sample is required.")

        person_folder = FACES_DIR / safe_uid
        person_folder.mkdir(parents=True, exist_ok=True)
        EMBEDDINGS_DIR.mkdir(parents=True, exist_ok=True)

        # Find next image index so re-registration/appending doesn't collide unexpectedly
        existing_imgs = sorted(person_folder.glob("face_*.jpg"))
        start_idx = len(existing_imgs)
        for offset, frame in enumerate(frames, start=1):
            img_path = person_folder / f"face_{start_idx + offset:02d}.jpg"
            cv2.imwrite(str(img_path), frame)

        emb_array = np.array(embeddings, dtype=np.float32)
        emb_path = EMBEDDINGS_DIR / f"{safe_uid}.npy"
        if emb_path.exists():
            try:
                prev = np.load(emb_path)
                if prev.ndim == 1:
                    prev = prev.reshape(1, -1)
                if prev.shape[1] == emb_array.shape[1]:
                    emb_array = np.vstack([prev, emb_array])
            except Exception:
                pass
        np.save(emb_path, emb_array)

        total_images = len(list(person_folder.glob("*.jpg")))
        record = self.db.upsert_person(
            person_uid=safe_uid,
            name=clean_name,
            embedding_path=str(emb_path),
            images_dir=str(person_folder),
            image_count=total_images,
            embedding_dim=int(emb_array.shape[1]),
        )
        self.reload_embeddings()
        return record

    def delete_person_assets(self, person: dict[str, Any]) -> None:
        """Delete a registered person's embedding file and face image directory."""
        emb_path = Path(person["embedding_path"])
        images_dir = Path(person["images_dir"])

        if emb_path.exists() and emb_path.is_file():
            emb_path.unlink()
        if images_dir.exists() and images_dir.is_dir():
            shutil.rmtree(images_dir, ignore_errors=True)

        self.reload_embeddings()
