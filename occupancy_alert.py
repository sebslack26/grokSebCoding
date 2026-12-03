import time
from datetime import datetime

# Configurable per-zone limits (cameras)
LIMITS = {'Zone A': 10, 'Zone B': 15, 'Zone C': 20}
zones = {z: (LIMITS[z], 0) for z in LIMITS}  # (limit, count)
alerted = set()

def simulate_counts():
    for z in zones:
        limit, count = zones[z]
        zones[z] = (limit, min(count + 4, limit + 6))

def check_occupancy():
    for zone, (limit, count) in list(zones.items()):
        if count > limit and zone not in alerted:
            alerted.add(zone)
            now = datetime.now().strftime('%Y-%m-%d %H:%M')
            print(f"Occupancy Alert: {zone} has {count} people (limit {limit}) at {now}")
            print("[Acknowledge] [View camera]")
        elif count < 0.9 * limit and zone in alerted:
            alerted.remove(zone)
            print(f"Back to normal for {zone}")

for _ in range(5):
    simulate_counts()
    check_occupancy()
    time.sleep(0.5)