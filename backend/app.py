from flask import Flask, request, jsonify
from flask_cors import CORS
import os

from model_utils import load_model, predict_risk, rule_based_risk

app = Flask(__name__)
CORS(app)

MODEL_PATH = os.path.join(os.path.dirname(__file__), "model.pkl")
model = load_model(MODEL_PATH)


@app.route("/health", methods=["GET"])
def health():
    return jsonify({"status": "ok"})


@app.route("/predict", methods=["POST"])
def predict():
    payload = request.get_json(force=True) or {}
    try:
        rainfall = float(payload.get("rainfall", 0))
        river_level = str(payload.get("river_level", "low")).lower()
        wind_speed = float(payload.get("wind_speed", 0))
    except (TypeError, ValueError):
        return jsonify({"error": "Invalid input types"}), 400

    if river_level not in {"low", "medium", "high"}:
        return jsonify({"error": "river_level must be low, medium, or high"}), 400

    if model is not None:
        risk_label, probability = predict_risk(model, rainfall, river_level, wind_speed)
    else:
        risk_label, probability = rule_based_risk(rainfall, river_level, wind_speed)

    return jsonify({"risk": risk_label, "probability": round(probability, 2)})


@app.route("/send-whatsapp", methods=["POST"])
def send_demo_sms():
    payload = request.get_json(force=True) or {}
    to_number = str(payload.get("to", "")).strip()
    message = str(payload.get("message", "")).strip()

    if not to_number or not message:
        return jsonify({"error": "to and message are required"}), 400
    digits = "".join([c for c in to_number if c.isdigit() or c == "+"])
    if not digits.startswith("+"):
        digits = f"+{digits}"

    return jsonify({"status": "demo_queued", "to": digits, "message": message})


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=8000, debug=True)
