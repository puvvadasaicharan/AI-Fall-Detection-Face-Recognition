
import cv2
import torch
import numpy as np
from pathlib import Path
from facenet_pytorch import MTCNN, InceptionResnetV1

# 1. Select GPU if available
device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
print("Using device:", device)

# 2. Load face detection and FaceNet models
mtcnn = MTCNN(
    image_size=160,
    margin=20,
    keep_all=False,
    device=device
)

facenet = InceptionResnetV1(
    pretrained="vggface2"
).eval().to(device)

print("FaceNet model loaded successfully!")

# 3. Get person details
name = input("Enter person's name: ").strip()

if not name:
    print("Name cannot be empty!")
    raise SystemExit

# 4. Create storage folders
person_folder = Path("data") / "faces" / name
embedding_folder = Path("data") / "embeddings"

person_folder.mkdir(parents=True, exist_ok=True)
embedding_folder.mkdir(parents=True, exist_ok=True)

# 5. Open webcam
camera = cv2.VideoCapture(0, cv2.CAP_DSHOW)

if not camera.isOpened():
    print("Camera not detected!")
    raise SystemExit

print("\nFace Registration Started!")
print("Look at the camera.")
print("Press SPACE to capture a face.")
print("Press Q to exit.")

embeddings = []
count = 0
target_images = 20

# 6. Capture face images
while count < target_images:

    success, frame = camera.read()

    if not success:
        print("Camera frame not received!")
        break

    rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)

    # Detect face and extract aligned face tensor
    face_tensor = mtcnn(rgb)

    cv2.putText(
        frame,
        f"Captured: {count}/{target_images}",
        (20, 40),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.8,
        (0, 255, 0),
        2
    )

    cv2.putText(
        frame,
        "SPACE: Capture | Q: Exit",
        (20, 75),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.6,
        (0, 255, 255),
        2
    )

    # Show face rectangle
    boxes, _ = mtcnn.detect(rgb)

    if boxes is not None:
        for box in boxes:
            x1, y1, x2, y2 = map(int, box)
            cv2.rectangle(
                frame,
                (x1, y1),
                (x2, y2),
                (0, 255, 0),
                2
            )

    cv2.imshow("Face Registration", frame)

    key = cv2.waitKey(1) & 0xFF

    if key == ord("q"):
        break

    # Capture only when SPACE is pressed and a face is detected
    if key == 32 and face_tensor is not None:

        count += 1

        image_path = person_folder / f"face_{count:02d}.jpg"

        cv2.imwrite(str(image_path), frame)

        # Generate 512-dimensional embedding
        with torch.no_grad():
            face_tensor = face_tensor.unsqueeze(0).to(device)
            embedding = facenet(face_tensor)

        embeddings.append(
            embedding.squeeze(0).cpu().numpy()
        )

        print(f"Captured image {count}/{target_images}")

    elif key == 32:
        print("No face detected. Try again.")

# 7. Save embeddings
if embeddings:
    embedding_path = embedding_folder / f"{name}.npy"
    np.save(embedding_path, np.array(embeddings))

    print("\nRegistration completed!")
    print("Person:", name)
    print("Images saved:", len(embeddings))
    print("Embeddings shape:", np.array(embeddings).shape)
    print("Image folder:", person_folder)
    print("Embedding file:", embedding_path)

else:
    print("No face images captured.")

# 8. Close webcam
camera.release()
cv2.destroyAllWindows()
