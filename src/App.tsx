import React, { useEffect } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { OBDProvider } from './context/OBDContext'
import Layout from './components/Layout'
import FuelMapPage from './pages/FuelMapPage'
import Dashboard from './pages/Dashboard'
import DTCScanner from './pages/DTCScanner'
import LiveData from './pages/LiveData'
import ThrottleBody from './pages/ThrottleBody'
import History from './pages/History'

export default function App() {
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {})
    }
  }, [])

  return (
    <OBDProvider>
      <BrowserRouter>
        <Layout>
          <Routes>
            <Route path="/" element={<FuelMapPage />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/dtc" element={<DTCScanner />} />
            <Route path="/livedata" element={<LiveData />} />
            <Route path="/throttle" element={<ThrottleBody />} />
            <Route path="/history" element={<History />} />
          </Routes>
        </Layout>
      </BrowserRouter>
    </OBDProvider>
  )
}
