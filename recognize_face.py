
import cv2
import torch
import numpy as np
from pathlib import Path
from facenet_pytorch import MTCNN, InceptionResnetV1
from PIL import Image

# 1. Select GPU
device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
print("Using device:", device)

# 2. Load models
mtcnn = MTCNN(
    image_size=160,
    margin=20,
    keep_all=True,
    device=device
)

facenet = InceptionResnetV1(
    pretrained="vggface2"
).eval().to(device)

print("FaceNet loaded successfully!")

# 3. Load registered embeddings
embedding_folder = Path("data/embeddings")
database = {}

for file in embedding_folder.glob("*.npy"):
    name = file.stem
    stored = np.load(file)

    # Normalize stored embeddings
    norms = np.linalg.norm(stored, axis=1, keepdims=True)
    stored = stored / np.maximum(norms, 1e-10)

    database[name] = stored

if not database:
    print("No registered persons found!")
    raise SystemExit

print("Registered persons:", list(database.keys()))

# 4. Open webcam
camera = cv2.VideoCapture(0, cv2.CAP_DSHOW)

if not camera.isOpened():
    print("Camera not detected!")
    raise SystemExit

print("Live Face Recognition Started!")
print("Press Q to close.")

# 5. Recognition loop
while True:

    success, frame = camera.read()

    if not success:
        print("Camera frame error!")
        break

    rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)

    boxes, probabilities = mtcnn.detect(rgb)

    if boxes is not None:

        face_tensors = mtcnn(Image.fromarray(rgb))

        if face_tensors is not None:

            if face_tensors.ndim == 3:
                face_tensors = face_tensors.unsqueeze(0)

            with torch.no_grad():
                face_tensors = face_tensors.to(device)
                embeddings = facenet(face_tensors)

            embeddings = embeddings.cpu().numpy()

            for box, embedding in zip(boxes, embeddings):

                x1, y1, x2, y2 = map(int, box)

                # Normalize live embedding
                embedding = embedding / max(
                    np.linalg.norm(embedding), 1e-10
                )

                best_name = "UNKNOWN"
                best_distance = float("inf")

                # Compare with registered faces
                for name, stored_embeddings in database.items():

                    distances = np.linalg.norm(
                        stored_embeddings - embedding,
                        axis=1
                    )

                    distance = float(np.min(distances))

                    if distance < best_distance:
                        best_distance = distance
                        best_name = name

                # Initial experimental threshold
                threshold = 0.90

                if best_distance <= threshold:
                    label = f"{best_name} ({best_distance:.2f})"
                    color = (0, 255, 0)
                else:
                    label = "UNKNOWN"
                    color = (0, 0, 255)

                cv2.rectangle(
                    frame,
                    (x1, y1),
                    (x2, y2),
                    color,
                    2
                )

                cv2.putText(
                    frame,
                    label,
                    (x1, max(y1 - 10, 25)),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.7,
                    color,
                    2
                )

    cv2.imshow("AI Face Recognition", frame)

    if cv2.waitKey(1) & 0xFF == ord("q"):
        break

# 6. Close camera
camera.release()
cv2.destroyAllWindows()

print("Face Recognition stopped!")
