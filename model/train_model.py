import os
import pandas as pd
import numpy as np
from sklearn.model_selection import train_test_split
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import classification_report
import joblib

DATA_PATH = os.path.join(os.path.dirname(__file__), "..", "dataset", "sample_data.csv")
MODEL_PATH = os.path.join(os.path.dirname(__file__), "..", "backend", "model.pkl")

RIVER_LEVEL_MAP = {"low": 0, "medium": 1, "high": 2}


def load_data():
    df = pd.read_csv(DATA_PATH)
    df["river_level"] = df["river_level"].map(RIVER_LEVEL_MAP)
    return df


def train():
    df = load_data()
    X = df[["rainfall", "river_level", "wind_speed"]]
    y = df["risk"]

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )

    model = RandomForestClassifier(
        n_estimators=150,
        max_depth=8,
        random_state=42
    )
    model.fit(X_train, y_train)

    y_pred = model.predict(X_test)
    print(classification_report(y_test, y_pred))

    joblib.dump(model, MODEL_PATH)
    print(f"Saved model to {MODEL_PATH}")


if __name__ == "__main__":
    train()
