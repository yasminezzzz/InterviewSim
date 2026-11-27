

let videoElement = null;
let videoStream = null;
let faceMesh = null;
let poseModel = null;
let camera = null;

let lastFaceLandmarks = null;
let lastPoseLandmarks = null;
let lastFeatureIssue = null;

let confidenceMetrics = {
    num_frames: 0,
    face_detected: false,
    pose_detected: false,
    last_prediction: null,
    smoothed_prediction: null,
    issues: [],
};

let videoAnalyzerActive = false;
let videoScoresInterval = null;
let behaviorMonitorInterval = null;

let lastFaceSeenAt = 0;
let lookingAwaySince = 0;
let movingSince = 0;
let lastBehaviorAlertAt = 0;
let prevNose = null;
let movementScore = 0;

async function initVideoAnalyzer() {
    videoElement = document.getElementById("videoElement");
    if (!videoElement) return false;

    try {
        videoStream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
            audio: false,
        });

        videoElement.srcObject = videoStream;
        videoElement.style.display = "block";
        window.videoStream = videoStream;

        await new Promise(r => setTimeout(r, 800));

        faceMesh = new FaceMesh({ locateFile: f => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${f}` });
        faceMesh.setOptions({ maxNumFaces: 1, refineLandmarks: true, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
        faceMesh.onResults(onFaceResults);

        poseModel = new Pose({ locateFile: f => `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${f}` });
        poseModel.setOptions({ modelComplexity: 1, smoothLandmarks: true, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
        poseModel.onResults(onPoseResults);

        camera = new Camera(videoElement, {
            onFrame: async () => {
                try {
                    await faceMesh.send({ image: videoElement });
                    await poseModel.send({ image: videoElement });
                } catch (e) {}
            },
            width: 640,
            height: 480,
        });
        await camera.start();

        videoAnalyzerActive = true;
        lastFaceSeenAt = Date.now();
        lookingAwaySince = 0;
        movingSince = 0;
        prevNose = null;
        movementScore = 0;

        startVideoScoresUI();
        startBehaviorMonitor();
        return true;
    } catch (e) {
        console.error("❌ Video unavailable:", e);
        return false;
    }
}

function onFaceResults(results) {
    const now = Date.now();
    if (results.multiFaceLandmarks && results.multiFaceLandmarks.length > 0) {
        const f = results.multiFaceLandmarks[0];
        lastFaceLandmarks = f;
        confidenceMetrics.face_detected = true;
        confidenceMetrics.num_frames += 1;
        lastFaceSeenAt = now;

        if (f[1]) {
            if (prevNose) {
                const delta = Math.hypot(f[1].x - prevNose.x, f[1].y - prevNose.y);
                movementScore = movementScore * 0.75 + delta * 0.25;
            }
            prevNose = { x: f[1].x, y: f[1].y };
        }
    } else {
        confidenceMetrics.face_detected = false;
    }
}

function onPoseResults(results) {
    if (results.poseLandmarks) {
        lastPoseLandmarks = results.poseLandmarks;
        confidenceMetrics.pose_detected = true;
    } else {
        confidenceMetrics.pose_detected = false;
    }
}

function startBehaviorMonitor() {
    stopBehaviorMonitor();
    behaviorMonitorInterval = setInterval(() => {
        if (!videoAnalyzerActive) return;
        if (typeof interviewStopped !== "undefined" && interviewStopped) return;
        if (typeof talking !== "undefined" && talking) return;
        if (typeof window.onVideoBehaviorAlert !== "function") return;

        const now = Date.now();
        if (now - lastBehaviorAlertAt < 15000) return;

        if (!confidenceMetrics.face_detected && lastFaceSeenAt > 0 && (now - lastFaceSeenAt) >= 2500) {
            lastBehaviorAlertAt = now;
            window.onVideoBehaviorAlert(
                "left_frame",
                "Where did you go? I can't see you — please come back in front of the camera."
            );
            return;
        }

        const f = lastFaceLandmarks;
        if (!f || !f[1] || !f[33] || !f[263]) return;

        const eyeDist = Math.abs(f[263].x - f[33].x);
        const eyeCenterX = (f[33].x + f[263].x) / 2;
        const yawRatio = Math.abs(f[1].x - eyeCenterX) / (eyeDist + 0.001);
        const headTilt = Math.abs(Math.atan2(f[263].y - f[33].y, f[263].x - f[33].x) * 180 / Math.PI);

        if (yawRatio > 0.35 || headTilt > 16) {
            if (!lookingAwaySince) lookingAwaySince = now;
            if (now - lookingAwaySince >= 2500) {
                lookingAwaySince = 0;
                lastBehaviorAlertAt = now;
                window.onVideoBehaviorAlert(
                    "looking_away",
                    "I noticed you looking away — what are you looking at? Please stay focused on the camera."
                );
                return;
            }
        } else {
            lookingAwaySince = 0;
        }

        const offCenter = f[1].x < 0.18 || f[1].x > 0.82 || f[1].y < 0.12 || f[1].y > 0.88;
        if (movementScore > 0.035 || offCenter) {
            if (!movingSince) movingSince = now;
            if (now - movingSince >= 2500) {
                movingSince = 0;
                lastBehaviorAlertAt = now;
                window.onVideoBehaviorAlert(
                    "moving",
                    "You're moving around quite a bit — why are you shifting? Please sit steady in front of the camera."
                );
            }
        } else {
            movingSince = 0;
        }
    }, 500);
}

function stopBehaviorMonitor() {
    if (behaviorMonitorInterval) clearInterval(behaviorMonitorInterval);
    behaviorMonitorInterval = null;
}

function computeConfiDetectFeatures() {
    const f = lastFaceLandmarks;
    const p = lastPoseLandmarks;
    if (!f) { lastFeatureIssue = "no_face_landmarks"; return null; }
    if (!p) { lastFeatureIssue = "no_pose_landmarks"; return null; }

    if (!p[11] || !p[12] || (p[11].visibility ?? 0) < 0.2 || (p[12].visibility ?? 0) < 0.2) {
        lastFeatureIssue = "shoulders_not_visible";
        return null;
    }
    if (!f[1] || !f[33] || !f[263] || !f[133] || !f[362]) {
        lastFeatureIssue = "incomplete_face_landmarks";
        return null;
    }

    lastFeatureIssue = null;

    const eyeY = ((f[33].y + f[133].y) / 2 + (f[362].y + f[263].y) / 2) / 2;
    const shoulderY = (p[11].y + p[12].y) / 2;
    const hipLeftY = (p[23] && (p[23].visibility ?? 0) > 0.3) ? p[23].y : shoulderY + 0.3;
    const hipRightY = (p[24] && (p[24].visibility ?? 0) > 0.3) ? p[24].y : shoulderY + 0.3;
    const hipY = (hipLeftY + hipRightY) / 2;
    const hipLeftX = (p[23] && (p[23].visibility ?? 0) > 0.3) ? p[23].x : p[11].x;
    const hipRightX = (p[24] && (p[24].visibility ?? 0) > 0.3) ? p[24].x : p[12].x;

    const shoulderSpan = Math.abs(p[12].x - p[11].x);
    const eyeDistance = Math.abs(f[263].x - f[33].x);
    const wristDistanceX = (p[15] && p[16]) ? Math.abs(p[16].x - p[15].x) : 0;

    return {
        eye_shoulder_y_ratio: eyeY / (shoulderY + 0.001),
        shoulder_y_diff: Math.abs(p[11].y - p[12].y),
        wrist_distance_x: wristDistanceX,
        wrist_shoulder_ratio: wristDistanceX / (shoulderSpan + 0.001),
        nose_eye_center_offset_x: Math.abs(f[1].x - (f[33].x + f[263].x) / 2),
        shoulder_span: shoulderSpan,
        hip_shoulder_y_diff: Math.abs(hipY - shoulderY),
        body_lean_x: (p[11].x + p[12].x) / 2 - (hipLeftX + hipRightX) / 2,
        shoulder_center_x: (p[11].x + p[12].x) / 2,
        hip_center_x: (hipLeftX + hipRightX) / 2,
        spine_angle: Math.atan2(hipY - shoulderY, (hipLeftX + hipRightX) / 2 - (p[11].x + p[12].x) / 2) * 180 / Math.PI,
        eye_distance: eyeDistance,
        head_tilt_angle: Math.atan2(f[263].y - f[33].y, f[263].x - f[33].x) * 180 / Math.PI,
        eye_distance_ratio: eyeDistance / (shoulderSpan + 0.001),
        shoulder_slope: (p[12].y - p[11].y) / (shoulderSpan + 0.001),
        landmarks_count: f.length,
    };
}

async function fetchPrediction(features) {
    try {
        const res = await fetch("/analyze-confidence", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(features),
        });
        if (!res.ok) {
            console.warn("[ConfiDetect] HTTP error:", res.status);
            return { status: "error", reason: `http_${res.status}` };
        }
        const data = await res.json();
        if (data.status !== "success") {
            console.warn("[ConfiDetect] Server rejected frame:", data.reason || data.message);
        }
        return data;
    } catch (e) {
        console.warn("[ConfiDetect] Fetch error:", e);
        return null;
    }
}

async function sendConfidenceToServer() {
    if (!videoAnalyzerActive) {
        return { status: "error", reason: "inactive", label: "Unavailable", score: null, score_0_5: null, issues: [] };
    }

    const preds = [];
    let lastIssues = [];
    let lastReason = null;

    for (let i = 0; i < 3; i++) {
        const f = computeConfiDetectFeatures();
        if (f) {
            const p = await fetchPrediction(f);
            if (p && p.status === "success") {
                preds.push(p);
                if (p.issues && p.issues.length > 0) lastIssues = p.issues;
            } else if (p) {
                lastReason = p.reason || p.message || "prediction_error";
            }
        } else {
            lastReason = lastFeatureIssue || "no_frame";
        }
        await new Promise(r => setTimeout(r, 100));
    }

    if (preds.length === 0) {
        if (confidenceMetrics.last_prediction) {
            return {
                status: "success",
                label: confidenceMetrics.last_prediction.label,
                score: confidenceMetrics.last_prediction.score,
                score_0_5: confidenceMetrics.last_prediction.score_0_5,
                issues: ["stale_frame"],
            };
        }
        return {
            status: "error",
            reason: lastReason || "no_frame",
            label: "Unavailable",
            score: null,
            score_0_5: null,
            issues: lastReason === "no_face_landmarks" ? ["no_frame"] : [],
        };
    }

    const avgScore = preds.reduce((s, p) => s + p.score, 0) / preds.length;
    const label = avgScore >= 0.66 ? "Confident" : avgScore >= 0.40 ? "Neutral" : "Not Confident";

    const smoothed = {
        status: "success",
        label,
        score: avgScore,
        score_0_5: Math.round(avgScore * 5),
        issues: lastIssues,
    };
    confidenceMetrics.last_prediction = preds[preds.length - 1];
    confidenceMetrics.smoothed_prediction = smoothed;
    return smoothed;
}

function updateVideoScoresUI() {
    const box = document.getElementById("videoScoresBox");
    const content = document.getElementById("videoScoresContent");
    if (!box || !content) return;
    if (!videoAnalyzerActive) { box.style.display = "none"; return; }

    box.style.display = "block";

    if (!confidenceMetrics.face_detected) {
        content.innerHTML = `<i style="color:#dc2626;">Face not detected. Where did you go?</i>`;
        return;
    }

    const p = lastPoseLandmarks;
    if (!p || !p[11] || !p[12] || (p[11].visibility ?? 0) < 0.2 || (p[12].visibility ?? 0) < 0.2) {
        content.innerHTML = `<i style="color:#f59e0b;">Shoulders not clearly visible — adjust camera framing.</i>`;
        return;
    }

    const pred = confidenceMetrics.smoothed_prediction || confidenceMetrics.last_prediction;
    if (!pred || pred.status !== "success") {
        content.innerHTML = `<i style="color:#94a3b8;">Ready — analyzing on answer submit...</i>`;
        return;
    }

    const labelColor = pred.label === "Confident" ? "#059669"
        : pred.label === "Neutral" ? "#d97706" : "#dc2626";

    content.innerHTML = `
        <div>🎯 <b>Level:</b> <span style="color:${labelColor};font-weight:600;">${pred.label}</span> (${(pred.score * 100).toFixed(0)}%)</div>
        <div>📊 <b>Score:</b> ${pred.score_0_5}/5</div>
    `;
}

function startVideoScoresUI() { stopVideoScoresUI(); videoScoresInterval = setInterval(updateVideoScoresUI, 2000); }
function stopVideoScoresUI() { if (videoScoresInterval) clearInterval(videoScoresInterval); videoScoresInterval = null; }

function resetVideoMetrics() {
    confidenceMetrics.num_frames = 0;
    confidenceMetrics.face_detected = false;
    confidenceMetrics.pose_detected = false;
    confidenceMetrics.last_prediction = null;
    confidenceMetrics.smoothed_prediction = null;
    confidenceMetrics.issues = [];
    lastFaceLandmarks = null;
    lastPoseLandmarks = null;
    lastFeatureIssue = null;
    lastFaceSeenAt = Date.now();
    lookingAwaySince = 0;
    movingSince = 0;
    prevNose = null;
    movementScore = 0;
}

function stopVideoAnalyzer() {
    videoAnalyzerActive = false;
    stopVideoScoresUI();
    stopBehaviorMonitor();
    if (camera) { try { camera.stop(); } catch (e) {} camera = null; }
    if (videoStream) {
        videoStream.getTracks().forEach(t => t.stop());
        videoStream = null;
    }
    window.videoStream = null;
    if (videoElement) {
        videoElement.srcObject = null;
        videoElement.style.display = "none";
    }
    const box = document.getElementById("videoScoresBox");
    if (box) box.style.display = "none";
}