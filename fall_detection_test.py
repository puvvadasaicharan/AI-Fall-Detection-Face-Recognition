
import cv2
import torch
from ultralytics import YOLO

# Check GPU
print("CUDA Available:", torch.cuda.is_available())

if torch.cuda.is_available():
    print("GPU:", torch.cuda.get_device_name(0))
    device = 0
else:
    device = "cpu"

# Load YOLO Pose model
print("Loading YOLO Pose model...")

model = YOLO("yolo11n-pose.pt")

print("YOLO Pose loaded successfully!")

# Open webcam
camera = cv2.VideoCapture(0, cv2.CAP_DSHOW)

if not camera.isOpened():
    print("Camera not detected!")
    raise SystemExit

print("Fall Detection Camera Started!")
print("Press Q to close.")

while True:

    success, frame = camera.read()

    if not success:
        print("Frame not received!")
        break

    # Detect human body keypoints
    results = model.predict(
        frame,
        device=device,
        conf=0.5,
        verbose=False
    )

    # Draw pose skeleton and bounding boxes
    output_frame = results[0].plot()

    cv2.imshow("AI Fall Detection - YOLO Pose", output_frame)

    if cv2.waitKey(1) & 0xFF == ord("q"):
        break

camera.release()
cv2.destroyAllWindows()

print("Fall Detection Test Closed!")
