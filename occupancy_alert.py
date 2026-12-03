import time
from datetime import datetime

zones = {'Zone A': {'count': 5, 'limit': 10}, 'Zone B': {'count': 12, 'limit': 10}, 'Zone C': {'count': 8, 'limit': 15}}
alerted = set()

def check_occupancy():
    for zone, data in zones.items():
        if data['count'] > data['limit'] and zone not in alerted:
            alerted.add(zone)
            now = datetime.now().strftime('%Y-%m-%d %H:%M:%S')
            print(f"Slack message for {zone}: Count={data['count']}, Limit={data['limit']}, Time={now}")
            print("  [Acknowledge] [View camera]")
        elif data['count'] <= data['limit']:
            alerted.discard(zone)

check_occupancy()
zones['Zone B']['count'] = 11
check_occupancy()  # debounce
zones['Zone A']['count'] = 11
check_occupancy()