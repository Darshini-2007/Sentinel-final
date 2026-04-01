import numpy as np
import pandas as pd

rng = np.random.default_rng(42)

rows = []
for _ in range(200):
    rainfall = float(rng.integers(0, 300))
    wind_speed = float(rng.integers(0, 120))
    river_level = rng.choice(["low", "medium", "high"], p=[0.4, 0.35, 0.25])

    if rainfall > 200 and river_level == "high":
        risk = 2
    elif rainfall > 100 or wind_speed > 70 or river_level == "high":
        risk = 1
    else:
        risk = 0

    rows.append({
        "rainfall": rainfall,
        "river_level": river_level,
        "wind_speed": wind_speed,
        "risk": risk
    })

df = pd.DataFrame(rows)
print(df.head())
output_path = "..\\dataset\\sample_data.csv"

# Save with deterministic order
river_order = pd.CategoricalDtype(["low", "medium", "high"], ordered=True)

df["river_level"] = df["river_level"].astype(river_order)
df.to_csv(output_path, index=False)
print(f"Saved dataset to {output_path}")
