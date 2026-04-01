# Lite-mode utilities: rule-based predictions only.


def load_model(path):
    # In lite mode we skip loading ML artifacts.
    return None


def predict_risk(model, rainfall, river_level, wind_speed):
    # Placeholder for future ML model; fallback to rules for now.
    return rule_based_risk(rainfall, river_level, wind_speed)


def rule_based_risk(rainfall, river_level, wind_speed):
    # Dynamic fallback logic when ML model is unavailable
    rain_score = min(max(rainfall, 0) / 250.0, 1.0)
    wind_score = min(max(wind_speed, 0) / 120.0, 1.0)
    river_score = 1.0 if river_level == "high" else 0.6 if river_level == "medium" else 0.2
    score = 0.45 * rain_score + 0.3 * wind_score + 0.25 * river_score
    probability = max(0.15, min(0.95, 0.2 + score * 0.75))

    if score >= 0.7:
        return "HIGH", probability
    if score >= 0.45:
        return "MEDIUM", probability
    return "LOW", probability
