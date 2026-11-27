# -*- coding: utf-8 -*-
import sys, uuid, time, shutil, tempfile, os, logging
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from fastapi import FastAPI, HTTPException, UploadFile, File, Form
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from interview.engine import InterviewEngine, WELCOME_MESSAGE
from interview.analyzer import (
    check_special_cases,
    react_to_turn,
    rephrase_question,
    answer_side_question,
)
from interview.cv_parser import extract_cv_text, extract_document_text
from interview.cv_questions import generate_cv_questions, generate_job_offer_questions
from interview.database import save_session, get_dashboard_stats

from interview.audio_features import extract_features
from interview.speech_predictor import predict_emotion
from interview.psq_analyzer import (
    analyze_with_psq,
    generate_feedback,
    psq_to_indicators,
)
from interview.confidence_predictor import predict_confidence, detect_issues

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI()
app.mount("/static", StaticFiles(directory=ROOT / "api" / "static"), name="static")

SESSIONS = {}
CV_DIR = ROOT / "data" / "cvs"
OFFER_DIR = ROOT / "data" / "job_offers"
CV_DIR.mkdir(parents=True, exist_ok=True)
OFFER_DIR.mkdir(parents=True, exist_ok=True)


class StartRequest(BaseModel):
    profile: str = "Software Engineer"
    persona: str = "Strict HR"


class StartWithCVRequest(BaseModel):
    persona: str = "Strict HR"
    profile: str = "Software Engineer"


class AnswerRequest(BaseModel):
    text: str
    voice_result: dict | None = None
    video_result: dict | None = None


class ConfidenceFeaturesRequest(BaseModel):
    eye_shoulder_y_ratio:     float
    shoulder_y_diff:          float
    wrist_distance_x:         float
    wrist_shoulder_ratio:     float
    nose_eye_center_offset_x: float
    shoulder_span:            float
    hip_shoulder_y_diff:      float
    body_lean_x:              float
    shoulder_center_x:        float
    hip_center_x:             float
    spine_angle:              float
    eye_distance:             float
    head_tilt_angle:          float
    eye_distance_ratio:       float
    shoulder_slope:           float
    landmarks_count:          int = 0


@app.get("/")
def read_root():
    return FileResponse(ROOT / "api" / "static" / "index.html")


def _stop_message(reason):
    return {
        "time_up":      "Time is up. Thank you for your time today.",
        "no_questions": "That's all the questions I had for today. Thank you.",
        "low_perf":     "I think we have enough for today. Thank you for your time.",
        "user_stop":    "No problem at all. Let's stop the interview here. Thank you.",
    }.get(reason, "The interview is over. Thank you.")


def _new_engine(profile, persona):
    eng = InterviewEngine(profile=profile, persona=persona)
    eng.build_plan()
    if not eng.plan:
        raise HTTPException(status_code=500, detail=f"Empty plan for persona '{persona}'.")
    return eng


@app.post("/sessions/draft")
def create_draft_session():
    session_id = str(uuid.uuid4())
    SESSIONS[session_id] = _new_engine("Software Engineer", "Strict HR")
    return {"session_id": session_id}


@app.post("/sessions/{session_id}/upload_cv")
async def upload_cv(
    session_id: str,
    file: UploadFile = File(...),
    persona: str = Form("Strict HR"),
    profile: str = Form("Software Engineer"),
):
    if session_id not in SESSIONS:
        raise HTTPException(404, "Unknown session")
    eng = SESSIONS[session_id]
    eng.persona = persona
    eng.interview_type = "rh" if persona == "Strict HR" else "cto"
    eng.profile = profile

    suffix = Path(file.filename or "cv.pdf").suffix or ".pdf"
    cv_path = CV_DIR / f"{session_id}{suffix}"
    with open(cv_path, "wb") as f:
        shutil.copyfileobj(file.file, f)

    try:
        cv_text = extract_cv_text(cv_path)
    except Exception as e:
        raise HTTPException(500, f"Failed to read CV: {e}")
    if len(cv_text.strip()) < 50:
        raise HTTPException(400, "CV is empty or unreadable")

    n = 3 if eng.interview_type == "cto" else 2
    try:
        cv_questions = generate_cv_questions(
            cv_text, profile=eng.profile, persona=eng.persona,
            n_questions=n, backend="ollama", job_text=eng.job_offer_text,
        )
    except Exception as e:
        raise HTTPException(500, f"Question generation error: {e}")

    eng._cv_persona = eng.persona
    eng._cv_profile = eng.profile
    eng.inject_cv_questions(cv_questions, cv_text=cv_text)
    return {"ok": True, "cv_length": len(cv_text), "num_questions": len(cv_questions)}


@app.post("/sessions/{session_id}/upload_job_offer")
async def upload_job_offer(
    session_id: str,
    file: UploadFile | None = File(default=None),
    text: str = Form(""),
    persona: str = Form("Strict HR"),
    profile: str = Form("Software Engineer"),
):
    if session_id not in SESSIONS:
        raise HTTPException(404, "Unknown session")
    eng = SESSIONS[session_id]
    eng.persona = persona
    eng.interview_type = "rh" if persona == "Strict HR" else "cto"
    eng.profile = profile

    job_text = (text or "").strip()
    if file is not None and file.filename:
        suffix = Path(file.filename).suffix or ".txt"
        offer_path = OFFER_DIR / f"{session_id}{suffix}"
        with open(offer_path, "wb") as f:
            shutil.copyfileobj(file.file, f)
        try:
            job_text = extract_document_text(offer_path)
        except Exception as e:
            raise HTTPException(400, f"Failed to read job offer file: {e}")

    if len(job_text.strip()) < 30:
        raise HTTPException(400, "Job offer is too short or unreadable (provide at least 30 characters).")

    try:
        job_questions = generate_job_offer_questions(
            job_text, cv_text=eng.cv_text, profile=eng.profile,
            persona=eng.persona, n_questions=3, backend="ollama",
        )
    except Exception as e:
        raise HTTPException(500, f"Job offer question generation error: {e}")

    eng._job_persona = eng.persona
    eng._job_profile = eng.profile
    eng.inject_job_questions(job_questions, job_offer_text=job_text)
    return {
        "ok": True,
        "offer_length": len(job_text),
        "num_questions": len(job_questions),
        "questions": [q["question"] for q in job_questions],
    }


@app.post("/sessions/{session_id}/start_with_cv")
def start_with_cv(session_id: str, req: StartWithCVRequest):
    if session_id not in SESSIONS:
        raise HTTPException(404, "Unknown session")
    eng = SESSIONS[session_id]
    eng.persona = req.persona
    eng.interview_type = "rh" if req.persona == "Strict HR" else "cto"
    eng.profile = req.profile

    # Regenerate CV / job-offer questions if persona or role changed after upload
    if eng.cv_text and (
        getattr(eng, "_cv_persona", None) != req.persona
        or getattr(eng, "_cv_profile", None) != req.profile
    ):
        n = 3 if eng.interview_type == "cto" else 2
        cv_questions = generate_cv_questions(
            eng.cv_text, profile=req.profile, persona=req.persona,
            n_questions=n, backend="ollama", job_text=eng.job_offer_text,
        )
        eng._cv_persona = req.persona
        eng._cv_profile = req.profile
        eng.inject_cv_questions(cv_questions, cv_text=eng.cv_text)

    if eng.job_offer_text and (
        getattr(eng, "_job_persona", None) != req.persona
        or getattr(eng, "_job_profile", None) != req.profile
    ):
        job_questions = generate_job_offer_questions(
            eng.job_offer_text, cv_text=eng.cv_text, profile=req.profile,
            persona=req.persona, n_questions=3, backend="ollama",
        )
        eng._job_persona = req.persona
        eng._job_profile = req.profile
        eng.inject_job_questions(job_questions, job_offer_text=eng.job_offer_text)

    eng.build_plan()
    if not eng.plan:
        raise HTTPException(500, detail=f"Empty plan for persona '{req.persona}'.")
    eng.start_time = time.time()
    eng.history, eng.retry_count = [], {}
    eng.stop_reason, eng._current_question = None, None
    return _start_response(eng, session_id)


@app.post("/sessions")
def start_session(req: StartRequest):
    session_id = str(uuid.uuid4())
    eng = _new_engine(req.profile, req.persona)
    SESSIONS[session_id] = eng
    return _start_response(eng, session_id)


def _start_response(eng, session_id):
    question = eng.get_next_question()
    if not question:
        raise HTTPException(500, "No question available")
    return {
        "session_id": session_id,
        "welcome_message": WELCOME_MESSAGE,
        "question_id": question["id"],
        "question": question["question"],
        "time_remaining": int(eng.get_remaining_time()) or 600,
    }


@app.post("/sessions/{session_id}/answers")
def submit_answer(session_id: str, req: AnswerRequest):
    if session_id not in SESSIONS:
        raise HTTPException(404, "Unknown session")
    return _process_answer(SESSIONS[session_id], session_id, req.text, req.voice_result, req.video_result)


def _process_answer(eng, session_id, text, voice_result=None, video_result=None):
    current = eng.get_next_question()
    if current is None:
        return _final_response(eng, session_id)

    special = check_special_cases(text, current, persona=eng.persona)
    if special:
        action, phrase = special

        if action == "stop":
            eng.stop_reason = "user_stop"
            report = eng.get_report()
            save_session(session_id, eng.persona, eng.profile, report, report.get("work_scores", {}))
            return {
                "finished": True, "reason": "user_stop",
                "reaction": {"action": "stop", "message": phrase},
                "evaluation": None, "next_question": None,
                "time_remaining": int(eng.get_remaining_time()),
            }

        if action == "repeat":
            eng._current_question = current
            return {
                "finished": False, "meta_turn": True, "speak_next_question": True,
                "reaction": {"action": "repeat", "message": phrase},
                "evaluation": None,
                "next_question": {"id": current["id"], "question": current["question"]},
                "time_remaining": int(eng.get_remaining_time()),
            }

        if action == "rephrase":
            eng._current_question = current
            rephrased = rephrase_question(current, persona=eng.persona, profile=eng.profile)
            return {
                "finished": False, "meta_turn": True, "speak_next_question": False,
                "reaction": {"action": "rephrase", "message": rephrased},
                "evaluation": None,
                "next_question": {"id": current["id"], "question": current["question"]},
                "time_remaining": int(eng.get_remaining_time()),
            }

        if action == "thinking":
            eng._current_question = current
            return {
                "finished": False, "meta_turn": True, "speak_next_question": False,
                "reaction": {"action": "thinking", "message": phrase},
                "evaluation": None,
                "next_question": {"id": current["id"], "question": current["question"]},
                "time_remaining": int(eng.get_remaining_time()),
            }

        if action == "side_question":
            eng._current_question = current
            reply = answer_side_question(text, current, persona=eng.persona, profile=eng.profile)
            return {
                "finished": False, "meta_turn": True, "speak_next_question": True,
                "reaction": {"action": "side_question", "message": reply},
                "evaluation": None,
                "next_question": {"id": current["id"], "question": current["question"]},
                "time_remaining": int(eng.get_remaining_time()),
            }

        if action in ("continue", "next"):
            ev, _ = eng.submit_answer(current, text, voice_result=voice_result, video_result=video_result)
            react_type, llm_phrase = react_to_turn(
                current, text, ev,
                persona=eng.persona, profile=eng.profile,
                voice_result=voice_result, video_result=video_result,
                is_retry=False, history=eng.history[:-1], cv_text=eng.cv_text,
            )
            return _next_turn(eng, session_id, ev, llm_phrase or phrase, react_type or "neutral")

    ev, is_retry = eng.submit_answer(current, text, voice_result=voice_result, video_result=video_result)

    if ev.get("is_garbage") and is_retry:
        phrase = "I'm sorry, I didn't quite catch that. Could you repeat your answer?"
        return {
            "finished": False, "meta_turn": True, "speak_next_question": False,
            "reaction": {"type": "neutral", "action": "retry", "message": phrase},
            "evaluation": None,
            "next_question": {"id": current["id"], "question": current["question"]},
            "time_remaining": int(eng.get_remaining_time()),
        }

    react_type, phrase = react_to_turn(
        current, text, ev,
        persona=eng.persona, profile=eng.profile,
        voice_result=voice_result, video_result=video_result,
        is_retry=False, history=eng.history[:-1], cv_text=eng.cv_text,
    )
    return _next_turn(eng, session_id, ev, phrase, react_type)


def _next_turn(eng, session_id, evaluation, react_phrase, react_type=None):
    next_q = eng.get_next_question()
    if next_q is None:
        reason = eng.stop_reason or "no_questions"
        stop_msg = _stop_message(reason)
        report = eng.get_report()
        save_session(session_id, eng.persona, eng.profile, report, report.get("work_scores", {}))
        return {
            "finished": True, "reason": reason,
            "reaction": {"type": react_type or "neutral", "message": react_phrase},
            "stop_message": stop_msg, "evaluation": evaluation,
            "next_question": None, "time_remaining": int(eng.get_remaining_time()),
        }
    return {
        "finished": False,
        "reaction": {"type": react_type or "neutral", "message": react_phrase},
        "evaluation": evaluation,
        "next_question": {"id": next_q["id"], "question": next_q["question"]},
        "time_remaining": int(eng.get_remaining_time()),
    }


def _final_response(eng, session_id, react_phrase=None):
    reason = eng.stop_reason or "no_questions"
    stop_msg = _stop_message(reason)
    report = eng.get_report()
    save_session(session_id, eng.persona, eng.profile, report, report.get("work_scores", {}))
    return {
        "finished": True, "reason": reason,
        "reaction": {"type": "neutral", "message": react_phrase} if react_phrase else None,
        "stop_message": stop_msg, "evaluation": None,
        "next_question": None, "time_remaining": int(eng.get_remaining_time()),
    }


@app.post("/sessions/{session_id}/stop")
def stop_session(session_id: str):
    if session_id not in SESSIONS:
        raise HTTPException(404, "Unknown session")
    eng = SESSIONS[session_id]
    eng.stop_reason = "user_stop"
    report = eng.get_report()
    save_session(session_id, eng.persona, eng.profile, report, report.get("work_scores", {}))
    return {"finished": True, "reason": "user_stop", "message": _stop_message("user_stop")}


@app.get("/sessions/{session_id}/report")
def get_report(session_id: str):
    if session_id not in SESSIONS:
        raise HTTPException(404, "Unknown session")
    return SESSIONS[session_id].get_report()


@app.get("/stats")
def get_stats():
    return get_dashboard_stats()


@app.post("/analyze-voice")
async def analyze_voice(audio: UploadFile = File(...), transcript: str = Form("")):
    with tempfile.NamedTemporaryFile(delete=False, suffix=".wav") as tmp:
        tmp.write(await audio.read())
        tmp_path = tmp.name

    fallback = {
        "status": "success",
        "emotion": "Neutral delivery",
        "emotion_source": "fallback",
        "ravdess_raw": "neutral",
        "ravdess_confidence": 0.5,
        "psq_scores": {"confidence": 3.0, "fillers": 3.0, "flow": 3.0, "intonation": 3.0},
        "psq_indicators": {"reliable": True, "indicator": "Neutral delivery"},
        "psq_available": True,
        "feedback": "Voice analyzed.",
    }

    try:
        features = extract_features(tmp_path, transcript_text=transcript)
        if not features:
            return fallback

        try:
            ravdess_result = predict_emotion(features)
            ravdess_label = ravdess_result.get("emotion", "Calm")
            ravdess_raw = ravdess_result.get("raw_emotion", "neutral")
            ravdess_conf = float(ravdess_result.get("confidence", 0.5))
            ravdess_reliable = (ravdess_result.get("status") == "success") and (ravdess_conf >= 0.35)
        except Exception:
            ravdess_label, ravdess_raw, ravdess_conf, ravdess_reliable = "Calm", "neutral", 0.5, False

        try:
            psq_scores = analyze_with_psq(tmp_path, transcript=transcript) or {}
            psq_feedback = generate_feedback(psq_scores, transcript=transcript) or ""
            psq_indicators = psq_to_indicators(psq_scores, transcript=transcript) or {"reliable": False, "indicator": "Unknown"}
            psq_indicator = psq_indicators.get("indicator", "Neutral delivery")
        except Exception:
            psq_scores = {"confidence": 3.0, "fillers": 3.0, "flow": 3.0, "intonation": 3.0}
            psq_feedback = ""
            psq_indicators = {"reliable": True, "indicator": "Neutral delivery"}
            psq_indicator = "Neutral delivery"

        conf_score = psq_scores.get("confidence")
        flow_score = psq_scores.get("flow")
        fillers_score = psq_scores.get("fillers")

        if ravdess_reliable and ravdess_label not in ("Calm", "neutral", "uncertain"):
            final_emotion = ravdess_label
            source = "RAVDESS"
        elif conf_score is not None and conf_score < 2.5:
            final_emotion = "Stress"
            source = "PSQ"
        elif (flow_score is not None and flow_score < 2.5) or (fillers_score is not None and fillers_score < 2.5):
            final_emotion = "Hesitation"
            source = "PSQ"
        elif psq_indicator not in ("Inconnu", "Unknown", "Delivery neutre", "Neutral delivery"):
            final_emotion = psq_indicator
            source = "PSQ"
        else:
            final_emotion = "Neutral delivery"
            source = "default"

        clean_psq = {k: v for k, v in psq_scores.items() if not k.startswith("_")}
        if not clean_psq:
            clean_psq = {"confidence": 3.0, "fillers": 3.0, "flow": 3.0, "intonation": 3.0}

        return {
            "status": "success",
            "emotion": final_emotion,
            "emotion_source": source,
            "ravdess_raw": ravdess_raw,
            "ravdess_confidence": round(ravdess_conf, 3),
            "psq_scores": clean_psq,
            "psq_indicators": psq_indicators,
            "psq_available": True,
            "feedback": psq_feedback or "Voice analyzed.",
        }
    except Exception as e:
        logger.error(f"[VOICE] Endpoint failed: {e}")
        return fallback
    finally:
        try:
            os.unlink(tmp_path)
        except Exception:
            pass


@app.post("/analyze-confidence")
def analyze_confidence(req: ConfidenceFeaturesRequest):
    try:
        features = req.model_dump()  # pydantic v2-safe (.dict() deprecated)
        result = predict_confidence(features)
        if result.get("status") != "success":
            return {"status": "error", "reason": result.get("reason", "unknown"), "issues": []}
        issues = detect_issues(features)
        return {
            "status": "success",
            "label": result["label"],
            "score": result["score"],
            "probabilities": result.get("probabilities", {}),
            "score_0_5": result["score_0_5"],
            "reliable": True,
            "reason": "",
            "issues": issues,
        }
    except Exception as e:
        logger.exception("[CONFIANCE] Error")
        return {"status": "error", "message": str(e)}