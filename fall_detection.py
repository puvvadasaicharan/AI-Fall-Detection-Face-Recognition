
import cv2
import torch
import time
import math
from ultralytics import YOLO

# 1. GPU setup
device = 0 if torch.cuda.is_available() else "cpu"

print("Using device:", device)

if torch.cuda.is_available():
    print("GPU:", torch.cuda.get_device_name(0))

# 2. Load YOLO Pose model
model = YOLO("yolo11n-pose.pt")
print("YOLO Pose model loaded!")

# 3. Open webcam
camera = cv2.VideoCapture(0, cv2.CAP_DSHOW)

if not camera.isOpened():
    print("Camera not detected!")
    raise SystemExit

print("Fall Detection Started!")
print("Press Q to close.")

# 4. Fall detection settings
fall_start_time = None
fall_duration = 1.5

# 5. Main loop
while True:

    success, frame = camera.read()

    if not success:
        print("Camera frame error!")
        break

    results = model.predict(
        frame,
        device=device,
        conf=0.5,
        verbose=False
    )

    output = results[0].plot()
    possible_fall = False

    # 6. Read body keypoints
    if results[0].keypoints is not None:

        keypoints = results[0].keypoints.xy.cpu().numpy()
        boxes = results[0].boxes

        if boxes is not None and len(keypoints) > 0:

            best_index = int(boxes.conf.argmax().item())
            points = keypoints[best_index]

            # Shoulder keypoints
            left_shoulder = points[5]
            right_shoulder = points[6]

            # Hip keypoints
            left_hip = points[11]
            right_hip = points[12]

            shoulder_center = (
                left_shoulder + right_shoulder
            ) / 2

            hip_center = (
                left_hip + right_hip
            ) / 2

            # Calculate torso angle
            dx = abs(
                shoulder_center[0] - hip_center[0]
            )

            dy = abs(
                shoulder_center[1] - hip_center[1]
            )

            torso_angle = math.degrees(
                math.atan2(dx, dy + 1e-6)
            )

            # Bounding box dimensions
            box = boxes.xyxy[best_index].cpu().numpy()

            x1, y1, x2, y2 = map(int, box)

            width = x2 - x1
            height = y2 - y1

            aspect_ratio = width / max(height, 1)

            # 7. Initial fall posture check
            if torso_angle > 55 and aspect_ratio > 0.9:
                possible_fall = True

            # Debug values
            print(
                f"Angle: {torso_angle:.1f} | "
                f"Aspect Ratio: {aspect_ratio:.2f} | "
                f"Possible Fall: {possible_fall}"
            )

            cv2.putText(
                output,
                f"Angle: {torso_angle:.1f}",
                (20, 80),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.7,
                (255, 255, 0),
                2
            )

    # 8. Confirm possible fall over time
    current_time = time.time()

    if possible_fall:

        if fall_start_time is None:
            fall_start_time = current_time

        elapsed = current_time - fall_start_time

        if elapsed >= fall_duration:
            status = "POSSIBLE FALL DETECTED!"
            color = (0, 0, 255)
        else:
            status = "CHECKING POSTURE..."
            color = (0, 165, 255)

    else:
        fall_start_time = None
        status = "NORMAL"
        color = (0, 255, 0)

    # 9. Display status
    cv2.putText(
        output,
        status,
        (20, 40),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.9,
        color,
        3
    )

    cv2.imshow("AI Fall Detection System", output)

    # 10. Exit
    if cv2.waitKey(1) & 0xFF == ord("q"):
        break

# 11. Release webcam
camera.release()
cv2.destroyAllWindows()

print("Fall Detection Stopped!")
