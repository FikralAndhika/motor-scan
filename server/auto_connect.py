"""
Auto Connect Script - Monitor COM port dan langsung konek saat OBDII muncul
Jalankan script ini SEBELUM connect OBDII di Bluetooth Settings
"""
import serial
import serial.tools.list_ports
import time
import subprocess
import sys
import os

def get_ports():
    return {p.device: p.description for p in serial.tools.list_ports.comports()}

print("=" * 50)
print("  MotorScan - Auto Connect Monitor")
print("=" * 50)
print()
print("Script ini akan otomatis buka COM port saat OBDII connect.")
print()
print("LANGKAH:")
print("1. Biarkan script ini jalan")
print("2. Buka Bluetooth Settings di Windows")
print("3. Klik OBDII -> Connect")
print("4. Script otomatis detect dan konek")
print()
print("Monitoring COM ports...")
print()

# Simpan port yang sudah ada
existing_ports = get_ports()
print(f"Port yang ada sekarang: {list(existing_ports.keys()) or 'tidak ada'}")
print()
print("Menunggu OBDII connect... (Ctrl+C untuk batal)")

obd_port = None
held_serial = None

try:
    while True:
        current_ports = get_ports()
        
        # Cari port baru yang muncul
        new_ports = {k: v for k, v in current_ports.items() if k not in existing_ports}
        
        if new_ports:
            for port, desc in new_ports.items():
                print(f"\n[+] Port baru terdeteksi: {port} - {desc}")
                if 'bluetooth' in desc.lower() or 'serial' in desc.lower() or desc == 'n/a':
                    print(f"[+] Mencoba buka {port}...")
                    for attempt in range(10):
                        try:
                            held_serial = serial.Serial(port, 38400, timeout=1)
                            obd_port = port
                            print(f"[✓] Port {port} berhasil dibuka! (attempt {attempt+1})")
                            break
                        except Exception as e:
                            time.sleep(0.1)
                    if obd_port:
                        break
        
        if obd_port:
            break
            
        existing_ports = current_ports
        time.sleep(0.1)  # Check setiap 100ms - lebih cepat

except KeyboardInterrupt:
    print("\nDibatalkan.")
    sys.exit(0)

if obd_port and held_serial:
    print()
    print(f"[✓] OBDII terhubung di {obd_port}")
    print(f"[✓] Port ditahan supaya tidak disconnect")
    print()
    print("Menjalankan Raw OBD Bridge (tanpa python-obd)...")
    # Jangan close — biarkan held_serial tetap buka
    # Raw bridge akan reconnect sendiri
    
    # Jalankan obd_raw_bridge.py
    script_dir = os.path.dirname(os.path.abspath(__file__))
    bridge_script = os.path.join(script_dir, 'obd_raw_bridge.py')
    
    print(f"python obd_raw_bridge.py --port {obd_port}")
    print()
    
    # Tetap hold port sambil exec
    time.sleep(0.5)
    held_serial.close()
    time.sleep(0.1)
    
    os.execv(sys.executable, [sys.executable, bridge_script, '--port', obd_port, '--baudrate', '9600'])
