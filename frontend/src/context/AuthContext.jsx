import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import {
  authLogin,
  authLogout,
  authMe,
  authRegister,
  clearAuthTokens,
  getStoredAccessToken,
  getStoredRefreshToken,
  saveAuthTokens,
} from '../services/api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [ambulance, setAmbulance] = useState(null)
  const [loading, setLoading] = useState(true)

  const hydrateSession = useCallback(async () => {
    const token = getStoredAccessToken()
    if (!token) {
      setUser(null)
      setAmbulance(null)
      setLoading(false)
      return
    }
    try {
      const data = await authMe()
      setUser(data.user || null)
      setAmbulance(data.ambulance || null)
    } catch {
      clearAuthTokens()
      setUser(null)
      setAmbulance(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    hydrateSession()
    const onExpired = () => {
      setUser(null)
      setAmbulance(null)
    }
    window.addEventListener('resqnow:session-expired', onExpired)
    return () => window.removeEventListener('resqnow:session-expired', onExpired)
  }, [hydrateSession])

  const assertValidAuthResponse = (data) => {
    if (!data || typeof data !== 'object' || !data.access_token || !data.user) {
      throw new Error(
        'Backend API URL appears misconfigured (unexpected response format). Please verify VITE_API_URL points to your Render API.'
      )
    }
    return data
  }

  const login = useCallback(async (email, password) => {
    const data = assertValidAuthResponse(await authLogin({ email, password }))
    saveAuthTokens(data.access_token, data.refresh_token)
    setUser(data.user)
    setAmbulance(data.ambulance || null)
    return data
  }, [])

  const register = useCallback(async (payload) => {
    const data = assertValidAuthResponse(await authRegister(payload))
    saveAuthTokens(data.access_token, data.refresh_token)
    setUser(data.user)
    setAmbulance(data.ambulance || null)
    return data
  }, [])

  const logout = useCallback(async () => {
    const refresh = getStoredRefreshToken()
    try {
      await authLogout(refresh)
    } catch {
      // Clear local session regardless
    }
    clearAuthTokens()
    setUser(null)
    setAmbulance(null)
  }, [])

  const value = useMemo(
    () => ({
      user,
      ambulance,
      loading,
      isAuthenticated: Boolean(user),
      login,
      register,
      logout,
      refreshProfile: hydrateSession,
      hasRole: (...roles) => Boolean(user && roles.includes(user.role)),
    }),
    [user, ambulance, loading, login, register, logout, hydrateSession]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
