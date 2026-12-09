
import cv2

# 1. Load Haar Cascade face detection model
face_cascade = cv2.CascadeClassifier(
    cv2.data.haarcascades +
    "haarcascade_frontalface_default.xml"
)

if face_cascade.empty():
    print("ERROR: Face detection model not loaded!")
    exit()

print("Face model loaded successfully!")

# 2. Open laptop webcam
camera = cv2.VideoCapture(0, cv2.CAP_DSHOW)

if not camera.isOpened():
    print("ERROR: Camera not detected!")
    exit()

print("Camera started successfully!")
print("Show your face clearly.")
print("Press Q to close.")

# 3. Start real-time face detection
while True:

    success, frame = camera.read()

    if not success:
        print("Unable to read camera frame!")
        break

    # 4. Convert frame to grayscale
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)

    # Improve image contrast
    gray = cv2.equalizeHist(gray)

    # 5. Detect faces
    faces = face_cascade.detectMultiScale(
        gray,
        scaleFactor=1.05,
        minNeighbors=4,
        minSize=(40, 40)
    )

    # 6. Draw green rectangle around detected faces
    for (x, y, w, h) in faces:

        cv2.rectangle(
            frame,
            (x, y),
            (x + w, y + h),
            (0, 255, 0),
            3
        )

        cv2.putText(
            frame,
            "FACE DETECTED",
            (x, y - 10),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.8,
            (0, 255, 0),
            2
        )

    # 7. Display face count
    cv2.putText(
        frame,
        f"Faces: {len(faces)}",
        (20, 40),
        cv2.FONT_HERSHEY_SIMPLEX,
        1,
        (0, 255, 0),
        2
    )

    # 8. Display webcam video
    cv2.imshow("AI Face Detection System", frame)

    # 9. Press Q to exit
    if cv2.waitKey(1) & 0xFF == ord("q"):
        break

# 10. Release camera
camera.release()
cv2.destroyAllWindows()

print("Camera closed successfully!")

