"""
MotorScan OBD Bridge - Python
Pakai python-obd library yang sudah terbukti works dengan Honda Beat
Expose data via WebSocket di port 3003

Install: python -m pip install obd websockets
Run    : python obd_bridge.py --port COM4
"""

import asyncio
import json
import argparse
import logging
import sys
import time
import serial
import obd
import websockets
from obd import OBDStatus

logging.basicConfig(level=logging.DEBUG, format='[OBD] %(message)s')
log = logging.getLogger(__name__)

# Data terbaru dari ELM327
live_data = {
    'rpm': 0,
    'speed': 0,
    'tps': 0,
    'coolantTemp': 0,
    'intakeTemp': 0,
    'voltage': 0.0,
    'engineLoad': 0,
    'mapPressure': 0,
    'shortFuelTrim': 0,
    'longFuelTrim': 0,
    'fuelPressure': 0,
    'status': 'disconnected',
    'protocol': '',
    'dtcCodes': []
}

connection = None
connected_clients = set()

def connect_elm(port, baudrate=38400):
    global connection
    log.info(f'Connecting to ELM327 on {port} @ {baudrate} baud...')
    try:
        connection = obd.OBD(
            portstr=port,
            baudrate=baudrate,
            fast=False,
            timeout=15
        )
        if connection.status() == OBDStatus.CAR_CONNECTED:
            log.info(f'Connected! Protocol: {connection.protocol_name()}')
            live_data['status'] = 'connected'
            live_data['protocol'] = connection.protocol_name()
            return True
        elif connection.status() == OBDStatus.OBD_CONNECTED:
            log.info(f'OBD connected (no car data yet). Protocol: {connection.protocol_name()}')
            live_data['status'] = 'obd_connected'
            live_data['protocol'] = connection.protocol_name()
            return True
        else:
            log.error(f'Connection failed: {connection.status()}')
            live_data['status'] = 'error'
            return False
    except Exception as e:
        log.error(f'Connection error: {e}')
        live_data['status'] = 'error'
        return False

def read_data():
    global connection
    if not connection or connection.status() == OBDStatus.NOT_CONNECTED:
        return

    # Query PID yang pasti support
    commands = [
        (obd.commands.RPM,           'rpm',           lambda v: round(v.magnitude) if v else 0),
        (obd.commands.SPEED,         'speed',         lambda v: round(v.magnitude) if v else 0),
        (obd.commands.THROTTLE_POS,  'tps',           lambda v: round(v.magnitude, 1) if v else 0),
        (obd.commands.ELM_VOLTAGE,   'voltage',       lambda v: round(float(str(v).replace('V','').strip()), 1) if v else 0.0),
        (obd.commands.ENGINE_LOAD,   'engineLoad',    lambda v: round(v.magnitude) if v else 0),
        (obd.commands.SHORT_FUEL_TRIM_1, 'shortFuelTrim', lambda v: round(v.magnitude, 1) if v else 0),
        (obd.commands.LONG_FUEL_TRIM_1,  'longFuelTrim',  lambda v: round(v.magnitude, 1) if v else 0),
    ]

    for cmd, key, extractor in commands:
        try:
            log.debug(f'Querying {key}...')
            resp = connection.query(cmd, force=True)
            if not resp.is_null():
                val = extractor(resp.value)
                live_data[key] = val
                log.debug(f'{key} = {val}')
        except Exception as e:
            log.debug(f'{key} query failed: {e}')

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
    while True:
        if connection and connection.status() != OBDStatus.NOT_CONNECTED:
            read_data()
            await broadcast(json.dumps(live_data))
        await asyncio.sleep(1.0)  # Polling lebih lambat: 1 detik

async def handler(websocket):
    log.info(f'Client connected: {websocket.remote_address}')
    connected_clients.add(websocket)

    # Kirim status awal
    await websocket.send(json.dumps(live_data))

    try:
        async for message in websocket:
            data = json.loads(message)
            action = data.get('action', '')

            if action == 'scan_dtc':
                log.info('Scanning DTC...')
                dtcs = []
                try:
                    resp = connection.query(obd.commands.GET_DTC)
                    if not resp.is_null():
                        for code, desc in resp.value:
                            dtcs.append({'code': code, 'description': desc})
                except Exception as e:
                    log.error(f'DTC scan error: {e}')
                live_data['dtcCodes'] = dtcs
                await websocket.send(json.dumps({'type': 'dtc', 'codes': dtcs}))

            elif action == 'clear_dtc':
                log.info('Clearing DTC...')
                try:
                    connection.query(obd.commands.CLEAR_DTC)
                    live_data['dtcCodes'] = []
                    await websocket.send(json.dumps({'type': 'dtc_cleared', 'success': True}))
                except Exception as e:
                    await websocket.send(json.dumps({'type': 'dtc_cleared', 'success': False, 'error': str(e)}))

            elif action == 'get_status':
                status = {
                    'type': 'status',
                    'connected': connection.status() != OBDStatus.NOT_CONNECTED if connection else False,
                    'protocol': connection.protocol_name() if connection else '',
                    'status': live_data['status']
                }
                await websocket.send(json.dumps(status))

    except websockets.exceptions.ConnectionClosed:
        pass
    finally:
        connected_clients.discard(websocket)
        log.info('Client disconnected')

async def main(port, baudrate):
    log.info('=== MotorScan OBD Python Bridge ===')
    log.info(f'Port: {port}, Baudrate: {baudrate}')

    # Connect ke ELM327
    ok = connect_elm(port, baudrate)
    if not ok:
        log.error('Failed to connect. Check ELM327 and motor ignition.')
        log.info('Starting in disconnected mode...')

    # Start WebSocket server
    ws_port = 3003
    log.info(f'WebSocket server: ws://localhost:{ws_port}')

    # Start polling loop
    asyncio.create_task(polling_loop())

    async with websockets.serve(handler, '0.0.0.0', ws_port):
        log.info('OBD Bridge running. Press Ctrl+C to stop.')
        await asyncio.Future()  # run forever

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='MotorScan OBD Python Bridge')
    parser.add_argument('--port', default='COM4', help='COM port ELM327 (default: COM4)')
    parser.add_argument('--baudrate', type=int, default=38400, help='Baud rate (default: 38400)')
    args = parser.parse_args()

    try:
        asyncio.run(main(args.port, args.baudrate))
    except KeyboardInterrupt:
        log.info('Stopped.')
