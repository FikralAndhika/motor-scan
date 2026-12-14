"""
MotorScan Raw OBD Bridge
Pakai raw serial commands tanpa python-obd library
Lebih kompatibel dengan Honda Beat yang picky
"""

import asyncio
import json
import argparse
import logging
import serial
import time
import websockets

logging.basicConfig(level=logging.INFO, format='[RAW] %(message)s')
log = logging.getLogger(__name__)

live_data = {
    'rpm': 0, 'speed': 0, 'tps': 0, 'coolantTemp': 0, 'intakeTemp': 0,
    'voltage': 0.0, 'engineLoad': 0, 'mapPressure': 0,
    'shortFuelTrim': 0, 'longFuelTrim': 0, 'fuelPressure': 0,
    'status': 'disconnected', 'protocol': '', 'dtcCodes': []
}

ser = None
connected_clients = set()

def send_cmd(cmd, timeout=2):
    """Kirim AT/OBD command dan baca response"""
    if not ser or not ser.is_open:
        return None
    try:
        ser.write((cmd + '\r').encode())
        time.sleep(0.1)
        
        start = time.time()
        response = b''
        while time.time() - start < timeout:
            if ser.in_waiting:
                response += ser.read(ser.in_waiting)
                if b'>' in response:
                    break
            time.sleep(0.05)
        
        result = response.decode('utf-8', errors='ignore').strip()
        result = result.replace('>', '').replace('\r', ' ').replace('\n', ' ').strip()
        return result
    except Exception as e:
        log.error(f'Command {cmd} error: {e}')
        return None

def init_elm(port, baudrate):
    """Inisialisasi ELM327"""
    global ser
    log.info(f'Opening {port} @ {baudrate} baud...')
    
    try:
        ser = serial.Serial(port, baudrate, timeout=2)
        time.sleep(1)
        
        log.info('Skipping reset — direct communication...')
        # Skip ATZ — langsung pakai ELM yang sudah init
        
        send_cmd('ATE0')  # Echo off
        send_cmd('ATL0')  # Linefeeds off
        send_cmd('ATS0')  # Spaces off
        send_cmd('ATSP4')  # Force ISO 14230-4 (KWP FAST) — protokol Honda Beat
        time.sleep(0.5)
        
        # Test connection
        log.info('Testing connection...')
        resp = send_cmd('ATRV', timeout=2)  # Query voltage dulu (lebih simple)
        if resp and 'V' in resp:
            log.info(f'ELM327 ready! Voltage: {resp}')
            live_data['status'] = 'connected'
            live_data['protocol'] = 'ISO 14230-4 (KWP FAST)'
            return True
        else:
            log.error(f'Init failed. Response: {resp}')
            return False
            
    except Exception as e:
        log.error(f'Cannot open {port}: {e}')
        return False

def parse_honda_response(pid, response):
    """Parse Honda PGM-FI proprietary response (mode 21/22)"""
    if not response or 'NO DATA' in response or 'ERROR' in response:
        return None
    
    try:
        clean = response.replace(' ', '').upper()
        
        # Response format: 61 XX YY YY atau 62 XX YY YY YY
        if '61' in clean or '62' in clean:
            # Cari index response code
            idx = clean.find('61')
            if idx == -1:
                idx = clean.find('62')
            
            if idx >= 0:
                data_hex = clean[idx+4:]  # Skip response code + PID
                
                if pid == '2120':  # RPM: (A*256+B)/4
                    if len(data_hex) >= 4:
                        A = int(data_hex[0:2], 16)
                        B = int(data_hex[2:4], 16)
                        return ((A * 256) + B) / 4
                
                elif pid == '2111':  # TPS: A * 100 / 255
                    if len(data_hex) >= 2:
                        A = int(data_hex[0:2], 16)
                        return A * 100 / 255
                
                elif pid == '2110':  # Coolant: A - 40
                    if len(data_hex) >= 2:
                        A = int(data_hex[0:2], 16)
                        return A - 40
    except Exception as e:
        log.debug(f'Honda parse error for {pid}: {e}')
    
    return None

def parse_response(pid, response):
    """Parse OBD response untuk PID tertentu"""
    if not response or 'NO DATA' in response or 'ERROR' in response:
        return None
    
    try:
        # Remove spaces
        clean = response.replace(' ', '').upper()
        
        # Cari response code (41 XX untuk mode 01)
        if '41' + pid[2:] in clean:
            idx = clean.index('41' + pid[2:]) + 4
            data_hex = clean[idx:]
            
            # Parse berdasarkan PID
            if pid == '010C':  # RPM
                if len(data_hex) >= 4:
                    A = int(data_hex[0:2], 16)
                    B = int(data_hex[2:4], 16)
                    return ((A * 256) + B) / 4
            elif pid == '010D':  # Speed
                if len(data_hex) >= 2:
                    return int(data_hex[0:2], 16)
            elif pid == '0111':  # TPS
                if len(data_hex) >= 2:
                    return int(data_hex[0:2], 16) * 100 / 255
            elif pid == '0105':  # Coolant
                if len(data_hex) >= 2:
                    return int(data_hex[0:2], 16) - 40
            elif pid == '010F':  # Intake temp
                if len(data_hex) >= 2:
                    return int(data_hex[0:2], 16) - 40
            elif pid == '0104':  # Engine load
                if len(data_hex) >= 2:
                    return int(data_hex[0:2], 16) * 100 / 255
            elif pid == '010B':  # MAP
                if len(data_hex) >= 2:
                    return int(data_hex[0:2], 16)
            elif pid == '0106' or pid == '0107':  # Fuel trim
                if len(data_hex) >= 2:
                    return (int(data_hex[0:2], 16) - 128) * 100 / 128
    except Exception as e:
        log.debug(f'Parse error for {pid}: {e}')
    
    return None

def read_data():
    """Query OBD data"""
    # Voltage langsung dari ELM
    volt_resp = send_cmd('ATRV', timeout=1)
    if volt_resp and 'V' in volt_resp:
        try:
            live_data['voltage'] = round(float(volt_resp.replace('V', '').strip()), 1)
        except:
            pass
    
    # Honda Beat proprietary PIDs (mode 21)
    honda_pids = [
        ('2120', 'rpm'),      # Honda RPM
        ('2111', 'tps'),      # Honda TPS
        ('2110', 'coolantTemp'),  # Honda coolant (kalau support)
    ]
    
    for pid, key in honda_pids:
        resp = send_cmd(pid, timeout=1)
        log.debug(f'Honda PID {pid} ({key}): {resp}')
        val = parse_honda_response(pid, resp)
        if val is not None:
            live_data[key] = round(val, 1) if isinstance(val, float) else val
            log.info(f'{key} = {live_data[key]}')
    
    # PIDs standard (fallback kalau Honda ga work)
    pids = [
        ('010C', 'rpm'),
        ('010D', 'speed'),
        ('0111', 'tps'),
        ('0104', 'engineLoad'),
    ]
    
    # Coba standard hanya kalau Honda PIDs ga dapat data
    if live_data['rpm'] == 0:
        for pid, key in pids:
            resp = send_cmd(pid, timeout=1)
            log.debug(f'Standard PID {pid} ({key}): {resp}')
            val = parse_response(pid, resp)
            if val is not None:
                live_data[key] = round(val, 1) if isinstance(val, float) else val
                log.info(f'{key} = {live_data[key]}')

async def broadcast(message):
    global connected_clients
    if connected_clients:
        dead = set()
        for ws in connected_clients:
            try:
                await ws.send(message)
            except:
                dead.add(ws)
        connected_clients -= dead

async def polling_loop():
    await asyncio.sleep(2)  # Delay awal
    log.info('Polling started...')
    cycle = 0
    while True:
        if ser and ser.is_open:
            cycle += 1
            if cycle % 10 == 0:  # Log setiap 5 detik
                log.info(f'Polling cycle {cycle}. Voltage: {live_data["voltage"]}V, RPM: {live_data["rpm"]}')
            read_data()
            await broadcast(json.dumps(live_data))
        await asyncio.sleep(0.5)

async def handler(websocket):
    log.info(f'Client connected: {websocket.remote_address}')
    connected_clients.add(websocket)
    await websocket.send(json.dumps(live_data))
    
    try:
        async for message in websocket:
            data = json.loads(message)
            if data.get('action') == 'get_status':
                await websocket.send(json.dumps({
                    'type': 'status',
                    'connected': ser and ser.is_open,
                    'status': live_data['status']
                }))
    except websockets.exceptions.ConnectionClosed:
        pass
    finally:
        connected_clients.discard(websocket)
        log.info('Client disconnected')

async def main(port, baudrate):
    log.info('=== MotorScan Raw OBD Bridge ===')
    log.info(f'Port: {port}, Baudrate: {baudrate}')
    
    if init_elm(port, baudrate):
        log.info('✓ ELM327 ready!')
    else:
        log.error('✗ Init failed. Starting in disconnected mode...')
        live_data['status'] = 'error'
    
    ws_port = 3003
    log.info(f'WebSocket: ws://localhost:{ws_port}')
    
    asyncio.create_task(polling_loop())
    
    async with websockets.serve(handler, '0.0.0.0', ws_port):
        log.info('Raw OBD Bridge running. Press Ctrl+C to stop.')
        await asyncio.Future()

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', default='COM4', help='COM port')
    parser.add_argument('--baudrate', type=int, default=38400, help='Baud rate')
    args = parser.parse_args()
    
    try:
        asyncio.run(main(args.port, args.baudrate))
    except KeyboardInterrupt:
        log.info('Stopped.')
        if ser and ser.is_open:
            ser.close()
