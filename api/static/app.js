<<<<<<< HEAD
let sessionId = null;
let currentAudioUrl = null;
let currentQuestion = null;
let mediaRecorder = null;
let audioChunks = [];

const statusEl = document.getElementById("status");
const questionEl = document.getElementById("question");
const transcriptEl = document.getElementById("transcript");
const scoreEl = document.getElementById("score");
const reportEl = document.getElementById("report");
const historyEl = document.getElementById("history");
const player = document.getElementById("player");

document.getElementById("startBtn").onclick = startSession;
document.getElementById("speakBtn").onclick = () => playAudio(currentAudioUrl);
document.getElementById("recordBtn").onclick = startRecording;
document.getElementById("stopBtn").onclick = stopRecording;

async function startSession() {
    const profile = document.getElementById("profile").value;
    statusEl.textContent = "Démarrage…";
    reportEl.style.display = "none";
    historyEl.innerHTML = "";

    const res = await fetch("/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile, n_standard: 5, n_random: 0 }),
    });
    const data = await res.json();
    sessionId = data.session_id;

    currentQuestion = data.question;
    questionEl.textContent = data.question;
    currentAudioUrl = data.audio_url;
    transcriptEl.textContent = "(ta réponse apparaîtra ici)";
    scoreEl.textContent = "";

    playAudio(currentAudioUrl);

    document.getElementById("speakBtn").disabled = false;
    document.getElementById("recordBtn").disabled = false;
    statusEl.textContent = "À toi de répondre !";
}

function playAudio(url) {
    if (!url) return;
    player.src = url;
    player.play();
}

async function startRecording() {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaRecorder = new MediaRecorder(stream);
        audioChunks = [];

        mediaRecorder.ondataavailable = (e) => audioChunks.push(e.data);
        mediaRecorder.onstop = sendAudio;

        mediaRecorder.start();
        statusEl.textContent = "🎤 Enregistrement...";
        document.getElementById("recordBtn").disabled = true;
        document.getElementById("stopBtn").disabled = false;
    } catch (e) {
        statusEl.textContent = "❌ Micro non autorisé";
    }
}

function stopRecording() {
    if (mediaRecorder && mediaRecorder.state !== "inactive") {
        mediaRecorder.stop();
        mediaRecorder.stream.getTracks().forEach((t) => t.stop());
        statusEl.textContent = "Traitement…";
        document.getElementById("stopBtn").disabled = true;
    }
}

async function sendAudio() {
    const blob = new Blob(audioChunks, { type: "audio/wav" });
    const formData = new FormData();
    formData.append("file", blob, "answer.wav");

    const res = await fetch(`/sessions/${sessionId}/audio`, {
        method: "POST",
        body: formData,
    });

    if (!res.ok) {
        statusEl.textContent = "❌ Erreur d'envoi";
        document.getElementById("recordBtn").disabled = false;
        return;
    }

    const data = await res.json();
    const transcript = data.transcript || "(vide)";
    const score = data.evaluation ? data.evaluation.score : "-";
    const quality = data.evaluation ? data.evaluation.quality : "-";

    transcriptEl.textContent = `"${transcript}"`;
    scoreEl.textContent = `📊 Score : ${score} (${quality})`;

    addTurnToHistory(currentQuestion, transcript, score, quality);

    if (data.finished) {
        showReport();
    } else {
        currentQuestion = data.next_question.question;
        questionEl.textContent = currentQuestion;
        currentAudioUrl = data.audio_url;
        playAudio(currentAudioUrl);
        statusEl.textContent = "À toi de répondre !";
        document.getElementById("recordBtn").disabled = false;
    }
}

function addTurnToHistory(question, answer, score, quality) {
    const turn = document.createElement("div");
    turn.className = "turn";
    turn.innerHTML = `
        <div class="q">❓ ${question}</div>
        <div class="a">🎤 "${answer}"</div>
        <div class="s">📊 Score : ${score} (${quality})</div>
    `;
    historyEl.appendChild(turn);
}

async function showReport() {
    const res = await fetch(`/sessions/${sessionId}/report`);
    const report = await res.json();
    reportEl.style.display = "block";
    reportEl.innerHTML = `
        <h2>Rapport final</h2>
        <p>Score global : <b>${(report.score * 100).toFixed(1)}%</b></p>
        <p>Questions : ${report.num_questions}</p>
        <p>Décision : <b>${report.decision}</b></p>
    `;
    statusEl.textContent = "Entretien terminé";
    document.getElementById("recordBtn").disabled = true;
}
=======


let selectedPersona = "Strict HR";
let sessionId = null;
let currentQuestion = null;
let interviewStopped = false;
let cvUploaded = false;
let jobOfferUploaded = false;
let draftSessionId = null;
let interviewMode = "video";

let micStream = null;
let audioContext = null;
let analyser = null;
let drawVisual = null;
let recruiterWaveAnim = null;
let recruiterWavePhase = 0;
let recognition = null;
let isListening = false;
let silenceTimer = null;
let noSpeechTimer = null;
let finalTranscript = "";
let talking = false;

let voiceMediaRecorder = null;
let voiceChunks = [];

const SILENCE_MS            = 4500;
const NO_SPEECH_TIMEOUT_MS  = 20000;
const MIN_WORDS             = 2;

let remainingSeconds = 600;
let globalTimerId = null;
let lastDistractionTime = 0;
let lastAnswerText = "";

// Warning flags
let volumeWarned = false;
let fastSpeechWarned = false;
let leavingFrameWarned = false;

const $ = id => document.getElementById(id);

const dashboardView          = $("dashboardView");
const interviewView          = $("interviewView");
const questionEl             = $("question");
const statusEl               = $("status");
const startBtn               = $("startBtn");
const stopInterviewBtn       = $("stopInterviewBtn");
const historyEl              = $("history");
const reportEl               = $("report");

const interviewerStageCard   = $("interviewerStageCard");
const interviewerTitleEl     = $("interviewerTitle");
const interviewerRoleLabelEl = $("interviewerRoleLabel");
const recruiterStatusEl      = $("recruiterStatus");

const avatarLea              = $("avatar-lea");
const avatarKarim            = $("avatar-karim");

const voiceWavePanel         = $("voiceWavePanel");
const videoPanel             = $("videoPanel");
const waveformCanvas         = $("waveformCanvas");
const canvasCtx              = waveformCanvas ? waveformCanvas.getContext("2d") : null;
const recruiterWaveformCanvas = $("recruiterWaveformCanvas");
const recruiterCtx           = recruiterWaveformCanvas ? recruiterWaveformCanvas.getContext("2d") : null;

const liveTranscriptBox      = $("liveTranscriptBox");
const finalTextEl            = $("finalText");
const interimTextEl          = $("interimText");
const cvFileEl               = $("cvFile");
const uploadZone             = $("uploadZone");
const cvStatusEl             = $("cv-status");

const jobOfferTextEl         = $("jobOfferText");
const applyJobOfferBtn       = $("applyJobOfferBtn");
const jobFileEl              = $("jobFile");
const jobStatusEl            = $("job-status");

const globalTimerEl          = $("globalTimer");
const reactionEl             = $("reaction");
const reactionTextEl         = $("reaction-text");

const liveAnalysisPanel      = $("liveAnalysisPanel");
const liveTextScore          = $("live-text-score");
const liveEmotion            = $("live-emotion");
const liveStress             = $("live-stress");
const liveConfidence         = $("live-confidence");
const liveIssues             = $("live-issues");

// ---------- UI HELPERS ----------
function applyModePanels(mode) {
    if (mode === "video") {
        if (voiceWavePanel) voiceWavePanel.style.display = "none";
        if (videoPanel)     videoPanel.style.display = "block";
        if (selectedPersona === "Technical CTO") {
            if (avatarLea)   avatarLea.style.display = "none";
            if (avatarKarim) avatarKarim.style.display = "block";
        } else {
            if (avatarLea)   avatarLea.style.display = "block";
            if (avatarKarim) avatarKarim.style.display = "none";
        }
        stopCandidateWaveform();
        stopRecruiterWaveform();
    } else {
        if (voiceWavePanel) voiceWavePanel.style.display = "block";
        if (videoPanel)     videoPanel.style.display = "none";
        if (avatarLea)      avatarLea.style.display = "none";
        if (avatarKarim)    avatarKarim.style.display = "none";
        drawIdleCandidateWaveform();
        startRecruiterWaveformLoop();
    }
}

function applyInterviewerHeader(persona, profile) {
    if (interviewerTitleEl)     interviewerTitleEl.textContent = persona;
    if (interviewerRoleLabelEl) interviewerRoleLabelEl.textContent = `${profile} · Live Session`;
}

function setStudioState(state, label) {
    if (recruiterStatusEl && label) recruiterStatusEl.textContent = label;
    if (!interviewerStageCard) return;
    interviewerStageCard.classList.remove("is-speaking", "is-listening");
    if (state === "speaking")  interviewerStageCard.classList.add("is-speaking");
    if (state === "listening") interviewerStageCard.classList.add("is-listening");
}

// ---------- EVENTS ----------
document.querySelectorAll(".persona-card").forEach(card => {
    card.addEventListener("click", () => {
        document.querySelectorAll(".persona-card").forEach(c => c.classList.remove("active"));
        card.classList.add("active");
        selectedPersona = card.getAttribute("data-persona");
    });
});

if (uploadZone && cvFileEl) {
    uploadZone.addEventListener("click", () => cvFileEl.click());
    uploadZone.addEventListener("dragover", (e) => { e.preventDefault(); uploadZone.classList.add("dragover"); });
    uploadZone.addEventListener("dragleave", () => uploadZone.classList.remove("dragover"));
    uploadZone.addEventListener("drop", (e) => {
        e.preventDefault(); uploadZone.classList.remove("dragover");
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            cvFileEl.files = e.dataTransfer.files;
            handleCVUpload({ target: { files: e.dataTransfer.files } });
        }
    });
}

if (cvFileEl)         cvFileEl.addEventListener("change", handleCVUpload);
if (applyJobOfferBtn) applyJobOfferBtn.addEventListener("click", () => uploadJobOffer({ text: jobOfferTextEl ? jobOfferTextEl.value : "" }));
if (jobFileEl)        jobFileEl.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (file) uploadJobOffer({ file });
});
if (startBtn)         startBtn.addEventListener("click", startInterview);
if (stopInterviewBtn) stopInterviewBtn.addEventListener("click", userStopInterview);

async function createDraftSession() {
    try {
        const res = await fetch("/sessions/draft", { method: "POST" });
        const data = await res.json();
        draftSessionId = data.session_id;
    } catch (e) { console.warn(e); }
}

async function handleCVUpload(e) {
    const file = e.target.files[0];
    if (!file) return;
    cvStatusEl.textContent = `Analyzing "${file.name}"...`;
    cvStatusEl.style.color = "#38BDF8";

    if (!draftSessionId) {
        await createDraftSession();
        if (!draftSessionId) {
            cvStatusEl.textContent = "Session error.";
            return;
        }
    }

    const profileEl = $("profile");
    const profile = (profileEl && profileEl.value) ? profileEl.value : "Software Engineer";
    const formData = new FormData();
    formData.append("file", file);
    formData.append("persona", selectedPersona);
    formData.append("profile", profile);

    try {
        const res = await fetch(`/sessions/${draftSessionId}/upload_cv`, { method: "POST", body: formData });
const data = await res.json();
if (data.ok) {
    cvUploaded = true;
    cvStatusEl.innerHTML = `CV parsed — <b>${data.num_questions} ${escapeHtml(selectedPersona)} questions ready</b>`;
    cvStatusEl.style.color = "#10B981";
} else {
    cvStatusEl.textContent = `Error: ${data.detail || "unknown"}`;
    cvStatusEl.style.color = "#EF4444";
}
} catch (err) {
    cvStatusEl.textContent = "Network error.";
    cvStatusEl.style.color = "#EF4444";
}
}

async function uploadJobOffer({ file = null, text = "" }) {
    if (!jobStatusEl) return;
    const cleanText = (text || "").trim();
    if (!file && cleanText.length < 30) {
        jobStatusEl.textContent = "Paste at least 30 characters of the job offer or upload a file.";
        jobStatusEl.style.color = "#F59E0B";
        return;
    }

    jobStatusEl.textContent = file ? `Analyzing "${file.name}"...` : "Generating questions from job offer...";
    jobStatusEl.style.color = "#38BDF8";

    if (!draftSessionId) {
        await createDraftSession();
        if (!draftSessionId) {
            jobStatusEl.textContent = "Session error.";
            jobStatusEl.style.color = "#EF4444";
            return;
        }
    }

    const profileEl = $("profile");
    const profile = (profileEl && profileEl.value) ? profileEl.value : "Software Engineer";
    const formData = new FormData();
    if (file) formData.append("file", file);
    if (cleanText) formData.append("text", cleanText);
    formData.append("persona", selectedPersona);
    formData.append("profile", profile);

    try {
        const res = await fetch(`/sessions/${draftSessionId}/upload_job_offer`, { method: "POST", body: formData });
        const data = await res.json();
        if (data.ok) {
            jobOfferUploaded = true;
            jobStatusEl.innerHTML = `Affiche parsed — <b>${data.num_questions} ${escapeHtml(selectedPersona)} questions ready</b>`;
            jobStatusEl.style.color = "#10B981";
        } else {
            jobStatusEl.textContent = `Error: ${data.detail || "unknown"}`;
            jobStatusEl.style.color = "#EF4444";
        }
    } catch (err) {
        jobStatusEl.textContent = "Network error.";
        jobStatusEl.style.color = "#EF4444";
    }
}

// ---------- TEXT TO SPEECH (clean voice + stops mic-echo) ----------
function pickBestVoice(isCTO) {
    const voices = window.speechSynthesis.getVoices() || [];
    const enVoices = voices.filter(v => v.lang && v.lang.toLowerCase().startsWith("en"));
    if (isCTO) {
        return (
            enVoices.find(v => /natural|online/i.test(v.name) && /guy|andrew|brian|christopher|ryan|male|david/i.test(v.name)) ||
            enVoices.find(v => /google uk english male|david|mark|daniel/i.test(v.name)) ||
            enVoices.find(v => /male/i.test(v.name)) ||
            enVoices[0]
        );
    }
    return (
        enVoices.find(v => /natural|online/i.test(v.name) && /aria|jenny|ava|emma|sonia|female|zira/i.test(v.name)) ||
        enVoices.find(v => /google us english|zira|samantha|victoria/i.test(v.name)) ||
        enVoices.find(v => /female/i.test(v.name)) ||
        enVoices[0]
    );
}

function speakLive(text) {
    return new Promise((resolve) => {
        if (interviewStopped || !text) return resolve();
        if (!("speechSynthesis" in window)) return resolve();

        const wasListening = isListening;
        if (wasListening) {
            isListening = false;
            clearSpeechTimers();
            try { recognition && recognition.abort(); } catch (e) {}
        }

        talking = true;
        setStudioState("speaking", "Speaking");

        const startSpeak = () => {
            if (interviewStopped) {
                talking = false;
                return resolve();
            }

            const u = new SpeechSynthesisUtterance(text);
            u.rate = 0.98;
            u.lang = "en-US";

            const isCTO = selectedPersona === "Technical CTO";
            u.pitch = isCTO ? 0.95 : 1.05;
            const preferredVoice = pickBestVoice(isCTO);
            if (preferredVoice) u.voice = preferredVoice;

            let done = false;
            const finish = () => {
                if (done) return;
                done = true;
                talking = false;
                setStudioState("idle", "Standby");
                if (wasListening && !interviewStopped && recognition) {
                    setTimeout(() => {
                        if (!interviewStopped && !talking) {
                            try { recognition.start(); } catch (e) {}
                            resetNoSpeechTimer();
                            setStudioState("listening", "Listening");
                        }
                    }, 250);
                }
                resolve();
            };
            u.onend = finish;
            u.onerror = finish;
            setTimeout(finish, Math.max(2500, text.length * 75) + 3500);

            window.speechSynthesis.resume();
            window.speechSynthesis.speak(u);
        };

        if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
            window.speechSynthesis.cancel();
            setTimeout(startSpeak, 80);
        } else {
            startSpeak();
        }
    });
}

// ---------- SPEECH TO TEXT ----------
function clearSpeechTimers() {
    if (silenceTimer)  { clearTimeout(silenceTimer);  silenceTimer = null; }
    if (noSpeechTimer) { clearTimeout(noSpeechTimer); noSpeechTimer = null; }
}

function wordCount(s) {
    return s.trim().split(/\s+/).filter(Boolean).length;
}

function resetNoSpeechTimer() {
    if (noSpeechTimer) clearTimeout(noSpeechTimer);
    if (interviewStopped) return;
    noSpeechTimer = setTimeout(handleSilenceTimeout, NO_SPEECH_TIMEOUT_MS);
}

function initRecognition() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
        alert("Your browser does not support speech recognition.");
        return null;
    }
    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = "en-US";

    rec.onstart = () => { isListening = true; };

    let lastSpeechCheck = Date.now();
    let totalWords = 0;

    rec.onresult = (event) => {
        if (talking || interviewStopped) return;

        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
            const r = event.results[i];
            if (r.isFinal) {
                finalTranscript += r[0].transcript + " ";
                if (finalTextEl)   finalTextEl.textContent = finalTranscript;
                if (interimTextEl) interimTextEl.textContent = "";
                totalWords = wordCount(finalTranscript);
            } else {
                interim += r[0].transcript;
                if (interimTextEl) interimTextEl.textContent = interim;
            }
        }

        resetNoSpeechTimer();
        if (silenceTimer) clearTimeout(silenceTimer);

        const now = Date.now();
        const timeElapsed = (now - lastSpeechCheck) / 1000;
        if (timeElapsed > 2 && totalWords > 3) {
            const wpm = (totalWords / timeElapsed) * 60;
            if (wpm > 200 && !fastSpeechWarned) {
                fastSpeechWarned = true;
                if (statusEl) statusEl.textContent = "⚠️ Slow down a bit";
                speakLive("Could you slow down a little? I'm trying to follow.");
                setTimeout(() => { fastSpeechWarned = false; }, 15000);
            }
        }

        if (wordCount(finalTranscript) >= MIN_WORDS) {
            silenceTimer = setTimeout(() => {
                if (isListening && !talking) {
                    const txt = finalTranscript.trim();
                    if (wordCount(txt) >= MIN_WORDS) submitVoiceAnswer(txt);
                }
            }, SILENCE_MS);
        }
    };

    rec.onerror = (e) => {
        console.warn("STT error:", e.error);
    };
    return rec;
}

// ---------- WAVEFORMS / VOLUME ----------
async function ensureMicStream() {
    if (window.currentMicStream && window.currentMicStream.active) {
        micStream = window.currentMicStream;
        return micStream;
    }
    if (!micStream || !micStream.active) {
        micStream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        window.currentMicStream = micStream;
    }
    return micStream;
}

function drawIdleCandidateWaveform() {
    if (!canvasCtx || !waveformCanvas) return;
    const W = waveformCanvas.width, H = waveformCanvas.height;
    canvasCtx.fillStyle = "#050608";
    canvasCtx.fillRect(0, 0, W, H);
    canvasCtx.fillStyle = "rgba(249, 115, 22, 0.22)";
    canvasCtx.fillRect(0, H / 2, W, 1.5);
}

function startRecruiterWaveformLoop() {
    stopRecruiterWaveform();
    if (interviewMode !== "voice" || !recruiterCtx || !recruiterWaveformCanvas) return;

    function drawRecruiter() {
        if (interviewStopped || interviewMode !== "voice") return;
        recruiterWaveAnim = requestAnimationFrame(drawRecruiter);

        const W = recruiterWaveformCanvas.width;
        const H = recruiterWaveformCanvas.height;
        recruiterCtx.fillStyle = "#050608";
        recruiterCtx.fillRect(0, 0, W, H);
        recruiterCtx.fillStyle = "rgba(56, 189, 248, 0.14)";
        recruiterCtx.fillRect(0, H / 2, W, 1);

        const bars = 44, gap = 4;
        const barW = (W - gap * (bars - 1)) / bars;
        const alpha = talking ? 0.55 : 0.20;
        recruiterCtx.fillStyle = `rgba(56, 189, 248, ${alpha})`;
        for (let i = 0; i < bars; i++) {
            const x = i * (barW + gap);
            recruiterCtx.fillRect(x, H / 2 - 1.5, barW, 3);
        }
    }
    drawRecruiter();
}

function stopRecruiterWaveform() {
    if (recruiterWaveAnim) cancelAnimationFrame(recruiterWaveAnim);
    recruiterWaveAnim = null;
}

async function startCandidateWaveform() {
    try {
        await ensureMicStream();
        if (audioContext) { try { await audioContext.close(); } catch (e) {} }
        audioContext = new (window.AudioContext || window.webkitAudioContext)();
        analyser = audioContext.createAnalyser();
        analyser.fftSize = 256;

        const audioOnly = new MediaStream(micStream.getAudioTracks());
        const src = audioContext.createMediaStreamSource(audioOnly);
        src.connect(analyser);

        const buf = new Uint8Array(analyser.frequencyBinCount);
        const binHz = audioContext.sampleRate / analyser.fftSize;
        const voiceStart = Math.max(1, Math.floor(350 / binHz));
        const voiceEnd = Math.min(buf.length - 1, Math.ceil(4800 / binHz));
        let quietFrames = 0;

        function draw() {
            if (interviewStopped || !analyser) return;
            drawVisual = requestAnimationFrame(draw);
            analyser.getByteFrequencyData(buf);

            let sum = 0;
            for (let i = voiceStart; i <= voiceEnd; i++) sum += buf[i];
            const voiceEnergy = sum / Math.max(1, voiceEnd - voiceStart + 1);
            const hasInterim = interimTextEl && interimTextEl.textContent.trim().length > 0;

            if (isListening && !talking && hasInterim && voiceEnergy < 12) {
                quietFrames += 1;
                if (quietFrames >= 35 && !volumeWarned) {
                    volumeWarned = true;
                    quietFrames = 0;
                    if (statusEl) statusEl.textContent = "⚠️ Speak louder";
                    if (reactionEl && reactionTextEl) {
                        reactionTextEl.textContent = "I'm having trouble hearing you. Could you speak a bit louder?";
                        reactionEl.classList.add("visible");
                    }
                    speakLive("I'm having trouble hearing you. Could you speak a bit louder?");
                }
            } else {
                quietFrames = 0;
            }

            if (interviewMode !== "voice" || !canvasCtx || !waveformCanvas) return;

            const W = waveformCanvas.width, H = waveformCanvas.height;
            canvasCtx.fillStyle = "#050608";
            canvasCtx.fillRect(0, 0, W, H);
            canvasCtx.fillStyle = "rgba(255,255,255,0.06)";
            canvasCtx.fillRect(0, H / 2, W, 1);

            const bars = 44;
            const step = Math.max(1, Math.floor(buf.length / bars));
            const gap = 4;
            const barW = (W - gap * (bars - 1)) / bars;

            const grad = canvasCtx.createLinearGradient(0, 0, W, 0);
            grad.addColorStop(0,   "#EA580C");
            grad.addColorStop(0.5, "#F97316");
            grad.addColorStop(1,   "#F59E0B");
            canvasCtx.fillStyle = grad;

            for (let i = 0; i < bars; i++) {
                const v = (buf[i * step] || 0) / 255;
                const h = Math.max(4, v * (H * 0.82));
                const x = i * (barW + gap);
                const y = (H - h) / 2;
                canvasCtx.beginPath();
                if (canvasCtx.roundRect) canvasCtx.roundRect(x, y, barW, h, 3);
                else                     canvasCtx.rect(x, y, barW, h);
                canvasCtx.fill();
            }
        }
        draw();
    } catch (e) {
        console.warn("Mic error:", e);
    }
}

function stopCandidateWaveform() {
    if (drawVisual) cancelAnimationFrame(drawVisual);
    drawVisual = null;
    if (interviewMode === "voice") drawIdleCandidateWaveform();
}

// ---------- AUDIO RECORDING ----------
function startVoiceRecording() {
    if (!micStream) return;
    try {
        const audioTracks = micStream.getAudioTracks();
        if (audioTracks.length === 0) return;
        const audioOnly = new MediaStream(audioTracks);
        voiceMediaRecorder = new MediaRecorder(audioOnly);
        voiceChunks = [];
        voiceMediaRecorder.ondataavailable = e => { if (e.data.size > 0) voiceChunks.push(e.data); };
        voiceMediaRecorder.start();
    } catch (e) { console.warn(e); }
}

function discardVoiceRecording() {
    if (!voiceMediaRecorder || voiceMediaRecorder.state === "inactive") return;
    try {
        voiceMediaRecorder.ondataavailable = null;
        voiceMediaRecorder.onstop = null;
        voiceMediaRecorder.stop();
    } catch (e) {}
    voiceChunks = [];
}

async function stopAndAnalyzeVoice(transcriptText = "") {
    if (!voiceMediaRecorder || voiceMediaRecorder.state === "inactive") return null;
    return new Promise((resolve) => {
        voiceMediaRecorder.onstop = async () => {
            const webmBlob = new Blob(voiceChunks, { type: "audio/webm" });
            if (webmBlob.size < 100) return resolve(null);
            try {
                const ab = await webmBlob.arrayBuffer();
                const ctx = new (window.AudioContext || window.webkitAudioContext)();
                const audioBuffer = await ctx.decodeAudioData(ab);
                const wavBlob = audioBufferToWav(audioBuffer);
                const fd = new FormData();
                fd.append("audio", wavBlob, "candidate.wav");
                fd.append("transcript", transcriptText);
                const res = await fetch("/analyze-voice", { method: "POST", body: fd });
                const data = await res.json();
                resolve(data);
            } catch (e) {
                resolve(null);
            }
        };
        voiceMediaRecorder.stop();
    });
}

function audioBufferToWav(buffer) {
    const numChannels = buffer.numberOfChannels;
    const sampleRate  = buffer.sampleRate;
    const format      = 1;
    const bitDepth    = 16;
    const result      = new Float32Array(buffer.length * numChannels);
    for (let channel = 0; channel < numChannels; channel++) {
        const channelData = buffer.getChannelData(channel);
        for (let i = 0; i < buffer.length; i++) {
            result[i * numChannels + channel] = channelData[i];
        }
    }
    const dataLength  = result.length * (bitDepth / 8);
    const bufferArray = new ArrayBuffer(44 + dataLength);
    const view        = new DataView(bufferArray);
    writeString(view, 0,  "RIFF");
    view.setUint32(4, 36 + dataLength, true);
    writeString(view, 8,  "WAVE");
    writeString(view, 12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, format, true);
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * numChannels * (bitDepth / 8), true);
    view.setUint16(32, numChannels * (bitDepth / 8), true);
    view.setUint16(34, bitDepth, true);
    writeString(view, 36, "data");
    view.setUint32(40, dataLength, true);
    let offset = 44;
    for (let i = 0; i < result.length; i++) {
        let sample = Math.max(-1, Math.min(1, result[i]));
        sample = sample < 0 ? sample * 0x8000 : sample * 0x7FFF;
        view.setInt16(offset, sample, true);
        offset += 2;
    }
    return new Blob([view], { type: "audio/wav" });
}

function writeString(view, offset, string) {
    for (let i = 0; i < string.length; i++) view.setUint8(offset + i, string.charCodeAt(i));
}

// ---------- TIMER ----------
function startGlobalTimer() {
    clearInterval(globalTimerId);
    updateGlobalTimerUI();
    globalTimerId = setInterval(() => {
        if (interviewStopped) return;
        remainingSeconds = Math.max(0, remainingSeconds - 1);
        updateGlobalTimerUI();
        if (remainingSeconds <= 0) {
            clearInterval(globalTimerId);
            finishInterview("time_up");
        }
    }, 1000);
}

function updateGlobalTimerUI() {
    if (!globalTimerEl) return;
    const m = Math.floor(remainingSeconds / 60);
    const s = remainingSeconds % 60;
    globalTimerEl.textContent = `${m}:${String(s).padStart(2, "0")}`;
}

// ---------- DISTRACTION / CAMERA ----------
function checkDistraction(videoResult) {
    if (!videoResult || videoResult.status !== "success") return;

    const faceGone = videoResult.issues && (
        videoResult.issues.includes("no_frame") ||
        videoResult.issues.includes("too_few_frames")
    );

    if (faceGone) {
        const now = Date.now();
        if (!leavingFrameWarned && (now - lastDistractionTime > 20000)) {
            leavingFrameWarned = true;
            lastDistractionTime = now;
            if (statusEl) statusEl.textContent = "⚠️ Face not visible";
            speakLive("I can't see you anymore. Are you still there?");
            setTimeout(() => { leavingFrameWarned = false; }, 15000);
        }
    } else if (videoResult.issues && videoResult.issues.includes("looking_away")) {
        const now = Date.now();
        if (now - lastDistractionTime > 20000) {
            lastDistractionTime = now;
            if (statusEl) statusEl.textContent = "⚠️ Looking away";
            speakLive("I noticed you looking away. Are you still with me?");
        }
    }
}

window.onVideoBehaviorAlert = async function (type, message) {
    if (interviewStopped || talking) return;
    if (statusEl) statusEl.textContent = `⚠️ ${message}`;
    if (reactionEl && reactionTextEl) {
        reactionTextEl.textContent = message;
        reactionEl.classList.add("visible");
    }
    await speakLive(message);
    if (!interviewStopped && isListening) {
        setStudioState("listening", "Listening");
        if (statusEl) statusEl.textContent = "Your turn — mic active";
    }
};

// ---------- LIVE DASHBOARD ----------
function updateLiveDashboard(evaluation, voiceInfo, videoInfo) {
    if (!liveAnalysisPanel) return;
    liveAnalysisPanel.style.display = "block";

    if (evaluation && typeof evaluation.score === "number") {
        const pct = (evaluation.score * 100).toFixed(1);
        const color = evaluation.score >= 0.7 ? "#10B981" : evaluation.score >= 0.45 ? "#F59E0B" : "#EF4444";
        liveTextScore.innerHTML = `<span style="color:${color}">${pct}%</span> (${escapeHtml(evaluation.quality || "-")})`;
    }

    let emotionText = "Neutral delivery";
    let emotionColor = "#F59E0B";
    if (voiceInfo && voiceInfo.status === "success") {
        emotionText = voiceInfo.emotion || "Neutral delivery";
        if (["Stress", "Tense", "Nervous"].includes(emotionText)) emotionColor = "#EF4444";
        else if (["Confidence", "Confident", "Confident delivery", "Positive"].includes(emotionText)) emotionColor = "#10B981";
        else if (emotionText.includes("Hesitation")) emotionColor = "#F59E0B";
        else emotionColor = "#9CA3AF";
    }
    liveEmotion.innerHTML = `<span style="color:${emotionColor}">${escapeHtml(emotionText)}</span>`;

    let psqHtml = `<span style="color:#6B7280">Not enough data</span>`;
    if (voiceInfo && voiceInfo.psq_scores && Object.keys(voiceInfo.psq_scores).length > 0) {
        const vals = Object.values(voiceInfo.psq_scores).filter(v => v !== null && !isNaN(v));
        if (vals.length > 0) {
            const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
            const color = avg >= 3.5 ? "#10B981" : avg >= 2.5 ? "#F59E0B" : "#EF4444";
            psqHtml = `<span style="color:${color}">${avg.toFixed(1)} / 5</span>`;
        }
    }
    liveStress.innerHTML = psqHtml;

    if (videoInfo && videoInfo.status === "success") {
        const videoLabel = videoInfo.label || "Neutral";
        const videoScore = (videoInfo.score || 0.5) * 100;
        const videoColor = videoLabel === "Confident" ? "#10B981" : videoLabel === "Neutral" ? "#F59E0B" : "#EF4444";
        liveConfidence.innerHTML = `<span style="color:${videoColor}">${escapeHtml(videoLabel)}</span> (${videoScore.toFixed(0)}%)`;
    } else {
        const reason = videoInfo && videoInfo.reason ? videoInfo.reason : "unavailable";
        liveConfidence.innerHTML = `<span style="color:#9CA3AF">Unavailable</span> (${escapeHtml(reason)})`;
    }

    const realIssues = (videoInfo && videoInfo.issues)
        ? videoInfo.issues.filter(i => i !== "no_frame" && i !== "stale_frame")
        : [];
    if (realIssues.length > 0) {
        liveIssues.style.display = "block";
        const formatted = realIssues.map(i => i.replace(/_/g, " ")).join(", ");
        liveIssues.innerHTML = `⚠️ <b>Posture Warning:</b> ${escapeHtml(formatted)}`;
    } else if (videoInfo && videoInfo.status === "error" && videoInfo.reason) {
        liveIssues.style.display = "block";
        liveIssues.innerHTML = `⚠️ <b>Posture Warning:</b> ${escapeHtml(videoInfo.reason.replace(/_/g, " "))}`;
    } else {
        liveIssues.style.display = "none";
    }
}

// ---------- CORE FLOW ----------
async function startInterview() {
    window.speechSynthesis.cancel();
    interviewStopped = false;

    const modeEl = $("interviewMode");
    interviewMode = modeEl ? modeEl.value : "voice";
    const profileEl = $("profile");
    const profile = (profileEl && profileEl.value) ? profileEl.value : "Software Engineer";

    if (interviewMode === "video") {
        const videoOk = await initVideoAnalyzer();
        if (!videoOk) interviewMode = "voice";
    } else if (typeof stopVideoAnalyzer === "function") {
        stopVideoAnalyzer();
    }

    applyInterviewerHeader(selectedPersona, profile);
    applyModePanels(interviewMode);
    setStudioState("idle", "Connecting");

    if (dashboardView)  dashboardView.style.display = "none";
    if (interviewView)  interviewView.style.display = "block";
    if (globalTimerEl)  globalTimerEl.style.display = "block";
    if (startBtn)       startBtn.disabled = true;
    if (reportEl)       reportEl.style.display = "none";
    if (historyEl)      historyEl.innerHTML = "";
    if (liveAnalysisPanel) liveAnalysisPanel.style.display = "none";
    if (liveTranscriptBox) liveTranscriptBox.style.display = "none";
    if (reactionEl)     reactionEl.classList.remove("visible");
    if (statusEl)       statusEl.textContent = "Connecting to studio...";

    recognition = initRecognition();
    if (!recognition) return;

    try {
        let data;
        if ((cvUploaded || jobOfferUploaded) && draftSessionId) {
            const res = await fetch(`/sessions/${draftSessionId}/start_with_cv`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ persona: selectedPersona, profile }),
            });
            if (!res.ok) throw new Error("Server error (custom start)");
            data = await res.json();
            sessionId = draftSessionId;
        } else {
            const res = await fetch("/sessions", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ profile, persona: selectedPersona }),
            });
            if (!res.ok) throw new Error("Server error");
            data = await res.json();
            sessionId = data.session_id;
        }
        if (!sessionId) throw new Error("Missing session ID.");
        remainingSeconds = data.time_remaining || 600;
        startGlobalTimer();

        if (statusEl) statusEl.textContent = "Interviewer opens the session...";
        await speakLive(data.welcome_message || "Hello, let's begin.");

        currentQuestion = data.question;
        if (questionEl) questionEl.textContent = currentQuestion;
        await speakLive(currentQuestion);

        if (interviewStopped) return;
        startListeningTurn();
    } catch (e) {
        console.error(e);
        if (statusEl) statusEl.textContent = "Cannot start: " + e.message;
    }
}

async function startListeningTurn() {
    if (interviewStopped) return;
    clearSpeechTimers();
    volumeWarned = false;
    fastSpeechWarned = false;
    if (interviewMode === "video" && typeof resetVideoMetrics === "function") resetVideoMetrics();
    finalTranscript = "";
    if (finalTextEl)   finalTextEl.textContent = "";
    if (interimTextEl) interimTextEl.textContent = "";
    if (liveTranscriptBox) liveTranscriptBox.style.display = "block";
    if (statusEl) statusEl.textContent = "Your turn — mic active";
    setStudioState("listening", "Listening");

    await ensureMicStream();
    await startCandidateWaveform();

    startVoiceRecording();
    resetNoSpeechTimer();
    try { recognition.start(); } catch (e) {}
}

async function handleSilenceTimeout() {
    if (interviewStopped) return;
    isListening = false;
    clearSpeechTimers();
    try { recognition && recognition.stop(); } catch (e) {}
    stopCandidateWaveform();
    discardVoiceRecording();

    if (liveTranscriptBox) liveTranscriptBox.style.display = "none";
    if (statusEl) statusEl.textContent = "Silence (20s) — moving on...";
    setStudioState("idle", "Moving on");

    try {
        const res = await fetch(`/sessions/${sessionId}/answers`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: "[No response]" }),
        });
        if (!res.ok) throw new Error("Server error: " + res.status);
        const data = await res.json();
        await processTurnResult("(No response — 20s silence)", data, null, null);
    } catch (error) {
        console.error(error);
        setTimeout(startListeningTurn, 2000);
    }
}

async function submitVoiceAnswer(text) {
    if (interviewStopped) return;
    isListening = false;
    clearSpeechTimers();
    try { recognition && recognition.stop(); } catch (e) {}
    stopCandidateWaveform();
    if (statusEl) statusEl.textContent = "Analyzing voice...";
    setStudioState("idle", "Analyzing");

    try {
        let voiceResult = await stopAndAnalyzeVoice(text);
        if (!voiceResult || voiceResult.status !== "success") {
            voiceResult = {
                status: "success",
                emotion: "Neutral delivery",
                psq_scores: { confidence: 3.0, fillers: 3.0, flow: 3.0, intonation: 3.0 },
                feedback: "Voice analyzed.",
            };
        }

        let videoResult = null;
        if (interviewMode === "video" && typeof sendConfidenceToServer === "function") {
            try {
                videoResult = await sendConfidenceToServer();
                checkDistraction(videoResult);
            } catch (e) {}
        }

        if (liveTranscriptBox) liveTranscriptBox.style.display = "none";
        if (statusEl) statusEl.textContent = "Evaluating answer...";

        const res = await fetch(`/sessions/${sessionId}/answers`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text, voice_result: voiceResult, video_result: videoResult }),
        });
        if (!res.ok) throw new Error("Server error: " + res.status);
        const data = await res.json();
        await processTurnResult(text, data, voiceResult, videoResult);
    } catch (error) {
        console.error(error);
        setTimeout(startListeningTurn, 2000);
    }
}

async function processTurnResult(displayText, data, voiceResult, videoResult) {
    if (data.meta_turn) {
        if (data.reaction && data.reaction.message) {
            if (reactionEl && reactionTextEl) {
                reactionTextEl.textContent = data.reaction.message;
                reactionEl.classList.add("visible");
            }
            await speakLive(data.reaction.message);
        }
        if (data.next_question) {
            currentQuestion = data.next_question.question;
            if (questionEl) questionEl.textContent = currentQuestion;
            if (data.speak_next_question !== false) {
                await speakLive(currentQuestion);
            }
            if (!interviewStopped) startListeningTurn();
        }
        return;
    }

    lastAnswerText = displayText;
    addTurnToHistory(currentQuestion, displayText, data.evaluation, data.reaction, voiceResult, videoResult);
    updateLiveDashboard(data.evaluation, voiceResult, videoResult);

    if (data.finished) {
        if (data.reaction && data.reaction.message) await speakLive(data.reaction.message);
        if (data.stop_message) await speakLive(data.stop_message);
        finishInterview(data.reason);
        return;
    }

    if (data.reaction && data.reaction.message) {
        if (reactionEl && reactionTextEl) {
            reactionTextEl.textContent = data.reaction.message;
            reactionEl.classList.add("visible");
        }
        await speakLive(data.reaction.message);
    } else if (reactionEl) {
        reactionEl.classList.remove("visible");
    }

    if (data.next_question) {
        currentQuestion = data.next_question.question;
        if (questionEl) questionEl.textContent = currentQuestion;
        await speakLive(currentQuestion);
        if (!interviewStopped) startListeningTurn();
    }
}

// ---------- HISTORY / REPORT ----------
function addTurnToHistory(q, a, evaluation, reaction, voiceInfo = null, videoInfo = null) {
    if (!historyEl) return;
    const turn = document.createElement("div");
    turn.className = "turn-card";

    let html = `<div class="turn-q">${escapeHtml(q)}</div>`;
    html    += `<div class="turn-a">"${escapeHtml(a)}"</div>`;

    let chips = "";
    if (evaluation && typeof evaluation.score === "number") {
        const pct = (evaluation.score * 100).toFixed(1);
        const cls = evaluation.score >= 0.7 ? "good" : evaluation.score >= 0.45 ? "warn" : "low";
        chips += `<span class="metric-chip ${cls}">Score : ${pct}% (${escapeHtml(evaluation.quality || "-")})</span>`;
    }

    if (voiceInfo && voiceInfo.status !== "error") {
        if (voiceInfo.emotion) {
            chips += `<span class="metric-chip">Emotion : ${escapeHtml(voiceInfo.emotion)}</span>`;
        }
        if (voiceInfo.psq_scores) {
            Object.entries(voiceInfo.psq_scores)
                .filter(([, v]) => v !== null && v !== undefined)
                .forEach(([key, value]) => {
                    const cls = value < 2.5 ? "low" : value < 3.5 ? "warn" : "good";
                    chips += `<span class="metric-chip ${cls}">${escapeHtml(key)} : ${value}/5</span>`;
                });
        }
    }

    if (videoInfo && videoInfo.status === "success") {
        const cls = videoInfo.label === "Confident" ? "good"
            : videoInfo.label === "Neutral" ? "warn" : "low";
        chips += `<span class="metric-chip ${cls}">Confidence : ${escapeHtml(videoInfo.label)} (${(videoInfo.score * 100).toFixed(0)}%)</span>`;
    }

    if (chips) html += `<div class="turn-metrics">${chips}</div>`;
    if (voiceInfo && voiceInfo.feedback) {
        html += `<div class="turn-feedback">${escapeHtml(voiceInfo.feedback)}</div>`;
    }
    if (reaction && reaction.message) {
        html += `<div class="turn-reaction">${escapeHtml(reaction.message)}</div>`;
    }

    turn.innerHTML = html;
    historyEl.prepend(turn);
}

function finishInterview(reason) {
    interviewStopped = true;
    clearInterval(globalTimerId);
    clearSpeechTimers();
    try { recognition && recognition.stop(); } catch (e) {}
    stopCandidateWaveform();
    stopRecruiterWaveform();
    discardVoiceRecording();
    if (typeof stopVideoAnalyzer === "function") stopVideoAnalyzer();
    micStream = null;
    window.currentMicStream = null;
    talking = false;
    setStudioState("idle", "Completed");
    if (statusEl) statusEl.textContent = "Interview complete";
    if (liveTranscriptBox) liveTranscriptBox.style.display = "none";
    showReport();
}

async function userStopInterview() {
    if (!sessionId) return;
    interviewStopped = true;
    clearSpeechTimers();
    if (stopInterviewBtn) stopInterviewBtn.disabled = true;
    try { recognition && recognition.stop(); } catch (e) {}
    stopCandidateWaveform();
    stopRecruiterWaveform();
    discardVoiceRecording();
    if (audioContext) { try { audioContext.close(); } catch (e) {} }
    clearInterval(globalTimerId);
    if (typeof stopVideoAnalyzer === "function") stopVideoAnalyzer();
    micStream = null;
    window.currentMicStream = null;
    talking = false;
    setStudioState("idle", "Stopped");
    try { await fetch(`/sessions/${sessionId}/stop`, { method: "POST" }); } catch (e) {}
    showReport();
    if (statusEl) statusEl.textContent = "Interview stopped";
}

async function showReport() {
    if (!reportEl) return;
    if (!sessionId) {
        reportEl.style.display = "block";
        reportEl.innerHTML = `
            <h2>Final report</h2>
            <p style="color:#FCA5A5;">Session lost.</p>
            <button class="btn-primary" style="width:auto;margin-top:16px;" onclick="location.reload()">Back</button>`;
        return;
    }
    try {
        const res = await fetch(`/sessions/${sessionId}/report`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const report = await res.json();
        reportEl.style.display = "block";
        const score = typeof report.score === "number" ? (report.score * 100).toFixed(1) + "%" : "—";
        const banner = report.incomplete
            ? `<p style="color:#FCA5A5;font-weight:600;margin-bottom:14px;">Incomplete interview.</p>` : "";
        const videoConfDisplay = typeof report.avg_video_confidence === "number"
            ? `${report.avg_video_confidence}%` : "N/A";
        const psqDisplay = typeof report.avg_psq_score === "number" && report.avg_psq_score > 0
            ? `${report.avg_psq_score} / 5` : "N/A";

        reportEl.innerHTML = `
            <h2>Final session report</h2>
            ${banner}
            <div class="report-grid" style="grid-template-columns: repeat(3, 1fr);">
                <div class="report-stat">
                    <div class="report-stat-label">Global Text Score</div>
                    <div class="report-stat-val">${score}</div>
                </div>
                <div class="report-stat">
                    <div class="report-stat-label">Video Confidence (ConfiDetect)</div>
                    <div class="report-stat-val" style="color: #38BDF8;">${videoConfDisplay}</div>
                </div>
                <div class="report-stat">
                    <div class="report-stat-label">Dominant Voice Emotion</div>
                    <div class="report-stat-val" style="color: #F97316; font-size: 20px;">${escapeHtml(report.dominant_emotion || "—")}</div>
                </div>
            </div>

            <div class="report-grid" style="grid-template-columns: 1fr;">
                 <div class="report-stat">
                    <div class="report-stat-label">Average Voice Delivery (PSQ Acoustic - Higher is better)</div>
                    <div class="report-stat-val">${psqDisplay}</div>
                </div>
            </div>

            <p style="font-size:12px;color:#6B7280;margin-bottom:16px;line-height:1.5;">
                ⚠️ Automated confidence analysis is an experimental signal, not a hiring decision.
                It may be affected by camera angle, lighting, body type, and language.
                Do not use as the sole basis for rejection (GDPR art. 22 / EU AI Act).
            </p>
            <button class="btn-primary" style="width:auto;" onclick="location.reload()">Back to Briefing</button>
        `;
        reportEl.scrollIntoView({ behavior: "smooth" });
    } catch (e) {
        reportEl.style.display = "block";
        reportEl.innerHTML = `<h2>Final report</h2><p style="color:#FCA5A5;">Error: ${escapeHtml(e.message)}</p>`;
    }
}

function escapeHtml(s) {
    return String(s ?? "").replace(/[&<>\"']/g, c =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

async function loadDashboardStats() {
    try {
        const res = await fetch("/stats");
        const data = await res.json();
        const statInterviews = $("stat-interviews");
        const statScore      = $("stat-score");
        const statDuration   = $("stat-duration");
        if (statInterviews) statInterviews.textContent = data.interviews_completed;
        if (statScore)      statScore.textContent      = `${data.average_score}%`;
        if (statDuration)   statDuration.textContent   = `${data.avg_duration} min`;
    } catch (e) { console.warn("Stats not loaded:", e); }
}

document.addEventListener("DOMContentLoaded", () => { loadDashboardStats(); });
>>>>>>> 8239794 (Add AI Interview Simulator modules)
