"""
Debug script — checks if the extension is polling and what's in the queue.
Run: python debug.py
"""

import requests
import time

SERVER = "http://localhost:5000"

def check():
    print("\n=== Swayamkriya Bridge Debug ===\n")

    # 1. Check server is alive
    try:
        res = requests.get(f"{SERVER}/history")
        print(f"✅ Server is running")
    except:
        print("❌ Server is NOT running. Start server.py first.")
        return

    # 2. Check queue
    try:
        res = requests.get(f"{SERVER}/poll")
        data = res.json()
        if data.get("status") == "empty":
            print("✅ Queue is empty (command was picked up or never queued)")
        else:
            print(f"⚠️  Command still in queue — extension has NOT picked it up yet")
            print(f"   Instruction : {data.get('instruction')}")
            print(f"   Status      : {data.get('status')}")
    except Exception as e:
        print(f"❌ Poll check failed: {e}")

    # 3. Check history
    try:
        res = requests.get(f"{SERVER}/history")
        history = res.json()
        if history:
            print(f"\n📋 Command history ({len(history)} completed):")
            for h in history:
                print(f"   [{h['status']}] {h['instruction']} → {h.get('result','')}")
        else:
            print("\n📋 No completed commands yet")
    except Exception as e:
        print(f"❌ History check failed: {e}")

    print("\n=== What to check in Chrome ===")
    print("1. Go to chrome://extensions")
    print("2. Find 'Swayamkriya Bridge' — is it ON?")
    print("3. Click 'Service Worker' link → opens DevTools")
    print("4. Check Console tab for errors or '[Swayamkriya]' logs")
    print("5. If no logs at all → service worker is sleeping (see fix below)")

if __name__ == "__main__":
    check()
