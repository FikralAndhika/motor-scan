# 🏍️ MotorScan

Real-time motorcycle diagnostic application with OBD2/ELM327 support. Monitor RPM, speed, throttle position, fuel trim, and more in a beautiful responsive interface.

## ✨ Features

- **📊 Real-time Dashboard** - Live gauges for RPM, speed, TPS, voltage, and engine metrics
- **📈 Live Data Monitoring** - Detailed parameters with real-time charts
- **🗺️ Fuel Map Visualization** - Interactive 3D fuel map (RPM vs TPS vs AFR)
- **🔧 DTC Scanner** - Read and clear diagnostic trouble codes
- **📜 Session History** - Track and analyze past riding sessions
- **🎮 Throttle Body Sync** - Multi-cylinder balance visualization
- **🐍 Python OBD Bridge** - Raw serial communication for maximum compatibility
- **📱 PWA Support** - Install as standalone app on mobile/desktop

## 🚀 Tech Stack

**Frontend:**
- React 18 + TypeScript
- Vite
- TailwindCSS
- Recharts (data visualization)
- Lucide React (icons)

**Backend:**
- Node.js + Express
- SQLite database
- Python OBD bridge (raw serial)

**Hardware:**
- ELM327 Bluetooth/WiFi adapter
- OBD2 compatible motorcycle (Honda, Yamaha, Kawasaki, etc.)

## 📦 Installation

### Prerequisites
- Node.js 18+ 
- Python 3.8+
- npm or yarn

### Frontend Setup
```bash
# Clone repository
git clone https://github.com/FikralAndhika/motor-scan.git
cd motor-scan

# Install dependencies
npm install

# Run dev server
npm run dev
```

Frontend runs on `http://localhost:5173`

### Backend Setup
```bash
cd server

# Install Node.js dependencies
npm install

# Install Python dependencies
pip install pyserial python-obd websockets

# Run Node.js backend
node server.js

# Run Python OBD bridge (auto-connect)
python auto_connect.py
```

Backend API: `http://localhost:3001`  
Python WebSocket: `ws://localhost:3003`

## 🔌 Hardware Connection

1. **Plug ELM327** into motorcycle OBD2 port
2. **Turn ignition ON** (dashboard lights up)
3. **Pair Bluetooth** (if using Bluetooth adapter)
4. **Run auto_connect.py** - automatically detects and connects
5. **Open app** → Connect → Python Bridge

### Supported Adapters
- ELM327 Bluetooth (v1.5+)
- ELM327 WiFi
- OBDLink MX/MX+ (recommended)
- Veepeak mini WiFi

## 📱 Usage

### Connect to Vehicle
1. Open app in browser
2. Click **CONNECT** button
3. Choose mode:
   - **🐍 Python Bridge** - Direct serial (best for Honda/proprietary ECUs)
   - **🌐 Web Bluetooth** - Browser-based (Chrome/Edge only)
   - **▶️ Demo Mode** - Simulated data for testing

### Features Guide

**Dashboard**
- Real-time analog gauges
- Key metrics at a glance
- Battery voltage monitoring

**Live Data**
- 10+ engine parameters
- Real-time line charts
- Min/max tracking

**Fuel Map**
- 3D visualization (RPM × TPS × AFR)
- Color-coded zones
- Interactive rotation

**DTC Scanner**
- Read diagnostic codes
- Clear codes
- Code descriptions

**History**
- Session timeline
- RPM/Speed charts
- Ride statistics

## 🛠️ Development

```bash
# Frontend dev with hot reload
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview
```

## 📄 Project Structure

```
motor-scan/
├── src/
│   ├── components/      # React components
│   ├── pages/          # Page components
│   ├── context/        # OBD context provider
│   ├── services/       # API & OBD services
│   └── App.tsx
├── server/
│   ├── server.js           # Node.js API server
│   ├── obd_raw_bridge.py   # Python OBD bridge
│   ├── auto_connect.py     # Auto-detect & connect
│   └── motorscan.db        # SQLite database
└── public/
    ├── manifest.json   # PWA manifest
    └── sw.js          # Service worker
```

## 🐛 Troubleshooting

### Cannot connect to ELM327
- Ensure Bluetooth is paired (not connected)
- Check COM port in Device Manager
- Try different baudrate (9600 or 38400)
- Use `auto_connect.py` for automatic detection

### No data from motorcycle
- Honda Beat 2025 and some proprietary ECUs don't support standard OBD2 PIDs
- Try Demo Mode to test app features
- Some motorcycles require ignition ON + engine running

### Windows Bluetooth issues
- Disconnect/reconnect Bluetooth device
- Restart Bluetooth service
- Try WiFi ELM327 instead (more stable)

## 🤝 Contributing

Contributions welcome! Please open an issue or PR.

## 📝 License

MIT License - see LICENSE file

## 👨‍💻 Author

**Fikral Andhika**
- GitHub: [@FikralAndhika](https://github.com/FikralAndhika)

## 🙏 Acknowledgments

- ELM327 protocol documentation
- python-obd library
- React community

---

**⚠️ Disclaimer:** This tool is for educational and diagnostic purposes only. Use at your own risk. Always follow manufacturer service guidelines.
