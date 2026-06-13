import sys
import time
import requests

SERVER = "http://localhost:5000"

def send(instruction: str, target: str = "whatsapp", retries: int = 5, delay: float = 1.5):
    for attempt in range(1, retries + 1):
        try:
            # Check if extension is connected first
            health = requests.get(f"{SERVER}/health", timeout=3).json()
            if not health.get("extension_connected"):
                print(f"⏳ Attempt {attempt}/{retries} — extension not connected, waiting...")
                time.sleep(delay)
                continue

            res = requests.post(f"{SERVER}/command", json={
                "instruction": instruction,
                "target": target
            }, timeout=5)
            data = res.json()

            if data.get("queued"):
                print(f"✅ Command queued successfully")
                print(f"   ID     : {data['command_id']}")
                print(f"   Task   : {instruction}")
                print(f"   Target : {target}")
                return
            else:
                print(f"❌ Failed: {data}")
                return

        except requests.ConnectionError:
            print("❌ Server not running. Start server.py first.")
            return

    print("❌ Extension never connected after retries. Check browser + extension.")

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print('Usage: python send_command.py "your instruction here"')
        sys.exit(1)
    instruction = " ".join(sys.argv[1:])
    send(instruction)