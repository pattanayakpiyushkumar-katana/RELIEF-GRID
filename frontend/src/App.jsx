import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import AppShell from './components/AppShell'
import { ToastProvider } from './components/ui'
import AssistantPage from './pages/AssistantPage'
import CitizenDashboardPage from './pages/CitizenDashboardPage'
import DashboardPage from './pages/DashboardPage'
import LandingPage from './pages/LandingPage'
import MapPage from './pages/MapPage'
import RescuePage from './pages/RescuePage'
import ResourcesPage from './pages/ResourcesPage'
import SimulatorPage from './pages/SimulatorPage'
import SosPage from './pages/SosPage'
import TrackPage from './pages/TrackPage'

export default function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <AppShell>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/citizen" element={<CitizenDashboardPage />} />
            <Route path="/sos" element={<SosPage />} />
            <Route path="/track/:id" element={<TrackPage />} />
            <Route path="/assistant" element={<AssistantPage />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/map" element={<MapPage />} />
            <Route path="/rescue" element={<RescuePage />} />
            <Route path="/simulator" element={<SimulatorPage />} />
            <Route path="/resources" element={<ResourcesPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AppShell>
      </BrowserRouter>
    </ToastProvider>
  )
}
