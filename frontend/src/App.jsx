import React from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import AdminLayout from './components/AdminLayout'
import ProtectedRoute from './components/ProtectedRoute'
import LandingPage from './pages/LandingPage'
import LoginPage from './pages/LoginPage'
import RegisterPage from './pages/RegisterPage'
import ForgotPasswordPage from './pages/ForgotPasswordPage'
import ResetPasswordPage from './pages/ResetPasswordPage'
import AdminDashboard from './pages/AdminDashboard'
import AdminLiveMapPage from './pages/AdminLiveMapPage'
import AdminFleetPage from './pages/AdminFleetPage'
import AdminAnalyticsPage from './pages/AdminAnalyticsPage'
import AdminSettingsPage from './pages/AdminSettingsPage'
import DriverDashboard from './pages/DriverDashboard'
import EmergencyUserPage from './pages/EmergencyUserPage'
import EmergenciesList from './pages/EmergenciesList'
import EmergencyReport from './pages/EmergencyReport'
import HospitalsPage from './pages/HospitalsPage'
import IoTConsole from './pages/IoTConsole'

export default function App() {
  return (
    <Routes>
      {/* Public Landing & Auth */}
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />

      {/* Protected Admin Command Center */}
      <Route
        path="/admin"
        element={
          <ProtectedRoute allowedRoles={['ADMIN']}>
            <AdminLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<AdminDashboard />} />
        <Route path="map" element={<AdminLiveMapPage />} />
        <Route path="emergencies" element={<EmergenciesList />} />
        <Route path="fleet" element={<AdminFleetPage />} />
        <Route path="hospitals" element={<HospitalsPage />} />
        <Route path="history" element={<EmergenciesList />} />
        <Route path="analytics" element={<AdminAnalyticsPage />} />
        <Route path="devices" element={<IoTConsole />} />
        <Route path="settings" element={<AdminSettingsPage />} />
      </Route>

      {/* Protected Shared Incident Detail Route */}
      <Route
        path="/emergencies/:id"
        element={
          <ProtectedRoute allowedRoles={['ADMIN', 'DRIVER', 'USER']}>
            <div className="ops-grid-bg min-h-screen bg-[#080D18] p-4 lg:p-6">
              <div className="mx-auto max-w-7xl">
                <EmergencyReport />
              </div>
            </div>
          </ProtectedRoute>
        }
      />

      {/* Protected Ambulance Driver Cockpit */}
      <Route
        path="/driver"
        element={
          <ProtectedRoute allowedRoles={['DRIVER', 'ADMIN']}>
            <DriverDashboard />
          </ProtectedRoute>
        }
      />

      {/* Protected Emergency User Reporting Portal */}
      <Route
        path="/report"
        element={
          <ProtectedRoute allowedRoles={['USER', 'DRIVER', 'ADMIN']}>
            <EmergencyUserPage />
          </ProtectedRoute>
        }
      />

      {/* Legacy route redirects */}
      <Route path="/emergencies" element={<Navigate to="/admin/emergencies" replace />} />
      <Route path="/hospitals" element={<Navigate to="/admin/hospitals" replace />} />
      <Route path="/iot" element={<Navigate to="/admin/devices" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
