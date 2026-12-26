import React from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  Ambulance,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Hospital,
  Lock,
  MapPin,
  Navigation,
  Radio,
  ShieldCheck,
  Smartphone,
  Wifi,
  Zap,
} from 'lucide-react'
import BrandLogo from '../components/BrandLogo'
import { useAuth } from '../context/AuthContext'

export default function LandingPage() {
  const { user, isAuthenticated } = useAuth()

  const dashboardHref =
    user?.role === 'ADMIN' ? '/admin' : user?.role === 'DRIVER' ? '/driver' : '/report'

  return (
    <div className="min-h-screen bg-[#080D18] text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-50 border-b border-slate-800/70 bg-[#080D18]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <BrandLogo size="sm" subtitle="Emergency Response Network" />

          <nav className="hidden items-center gap-6 text-xs font-medium text-slate-300 md:flex">
            <a href="#how-it-works" className="hover:text-white transition">How It Works</a>
            <a href="#capabilities" className="hover:text-white transition">Capabilities</a>
            <a href="#architecture" className="hover:text-white transition">Architecture</a>
            <a href="#impact" className="hover:text-white transition">Road Safety</a>
          </nav>

          <div className="flex items-center gap-2.5">
            {isAuthenticated ? (
              <Link
                to={dashboardHref}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-[0_0_20px_rgba(59,130,246,0.35)] hover:bg-blue-500 transition"
              >
                Open Dashboard <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="rounded-xl border border-slate-700 bg-slate-900/70 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-slate-500 hover:text-white transition"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="hidden rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-500 transition sm:inline-flex"
                >
                  Register
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="resq-hero-grid relative overflow-hidden border-b border-slate-800/70">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-4 py-16 sm:px-6 sm:py-24 lg:grid-cols-12 lg:px-8">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-red-500/35 bg-red-500/10 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-red-300">
              <span className="h-2 w-2 rounded-full bg-red-500 animate-ping" />
              Smart Accident Detection & Emergency Dispatch
            </div>

            <h1 className="text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl leading-[1.08]">
              Every Second{' '}
              <span className="bg-gradient-to-r from-red-400 via-rose-500 to-orange-400 bg-clip-text text-transparent">
                Saves a Life.
              </span>
            </h1>

            <p className="max-w-2xl text-base text-slate-300 sm:text-lg leading-relaxed">
              Connecting accident detection, emergency ambulance response, and nearby hospitals
              through one intelligent real-time platform.
            </p>

            {/* Primary CTAs */}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                to="/login?next=%2Fadmin"
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 px-5 py-3 text-sm font-bold text-white shadow-[0_0_28px_rgba(59,130,246,0.4)] hover:from-blue-500 hover:to-blue-400 transition"
              >
                <ShieldCheck className="h-4 w-4" />
                Access Command Center
              </Link>
              <Link
                to="/login?next=%2Fdriver"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-[#151F30] px-5 py-3 text-sm font-bold text-white hover:border-blue-500/60 hover:bg-slate-800 transition"
              >
                <Ambulance className="h-4 w-4 text-emerald-400" />
                Ambulance Driver Login
              </Link>
              <Link
                to="/login?next=%2Freport"
                className="inline-flex items-center gap-2 rounded-xl border border-red-500/45 bg-red-500/15 px-5 py-3 text-sm font-bold text-red-200 hover:bg-red-500/25 hover:text-white transition"
              >
                <Activity className="h-4 w-4 text-red-400" />
                Report Emergency
              </Link>
            </div>

            {/* Trust badges */}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-3 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                Automated Impact Detection
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-blue-400" />
                Role-Based Access Control
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-cyan-400" />
                Live OpenStreetMap & Routing
              </span>
            </div>
          </div>

          {/* Animated Command Radar Illustration */}
          <div className="lg:col-span-5 flex justify-center">
            <div className="animate-float relative w-full max-w-md">
              <div className="resq-card relative overflow-hidden rounded-3xl border border-slate-700/70 p-5">
                <div className="mb-4 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-red-500 animate-pulse" />
                    <span className="font-mono text-[11px] font-bold tracking-wider uppercase text-slate-300">
                      Live Dispatch Radar
                    </span>
                  </div>
                  <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                    WS READY
                  </span>
                </div>

                {/* SVG Radar */}
                <div className="relative mx-auto flex h-64 w-64 items-center justify-center rounded-full border border-blue-500/25 bg-[#080D18]/90">
                  <div className="absolute inset-6 rounded-full border border-slate-700/50" />
                  <div className="absolute inset-14 rounded-full border border-slate-700/50" />
                  <div className="absolute inset-24 rounded-full border border-slate-700/50" />
                  <div className="absolute inset-x-0 top-1/2 h-px bg-slate-800/80" />
                  <div className="absolute inset-y-0 left-1/2 w-px bg-slate-800/80" />

                  {/* Rotating sweep */}
                  <div className="animate-radar absolute inset-0 rounded-full bg-[conic-gradient(from_0deg,rgba(59,130,246,0.28),transparent_65deg,transparent_360deg)]" />

                  {/* Center incident node */}
                  <div className="relative z-10 flex h-11 w-11 items-center justify-center rounded-full border-2 border-white bg-red-500 shadow-[0_0_28px_rgba(239,68,68,0.9)]">
                    <Zap className="h-5 w-5 text-white" />
                  </div>

                  {/* Orbiting ambulance & hospital dots */}
                  <div className="absolute left-12 top-14 flex items-center gap-1 rounded-md border border-emerald-500/60 bg-[#101827] px-1.5 py-0.5 font-mono text-[9px] font-bold text-emerald-300 shadow-lg">
                    <Ambulance className="h-2.5 w-2.5" /> AMB-101
                  </div>
                  <div className="absolute bottom-14 right-10 flex items-center gap-1 rounded-md border border-blue-500/60 bg-[#101827] px-1.5 py-0.5 font-mono text-[9px] font-bold text-blue-300 shadow-lg">
                    <Hospital className="h-2.5 w-2.5" /> ER OSM
                  </div>
                  <div className="absolute right-12 top-20 h-3 w-3 rounded-full border-2 border-white bg-amber-400 shadow-[0_0_12px_#f59e0b]" />
                </div>

                {/* Live telemetry footer strip */}
                <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl border border-slate-800 bg-[#080D18]/80 p-2.5">
                    <div className="font-mono text-xs font-extrabold text-red-400">AUTO</div>
                    <div className="text-[10px] text-slate-400">Impact Alert</div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-[#080D18]/80 p-2.5">
                    <div className="font-mono text-xs font-extrabold text-blue-400">ATOMIC</div>
                    <div className="text-[10px] text-slate-400">Single Dispatch</div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-[#080D18]/80 p-2.5">
                    <div className="font-mono text-xs font-extrabold text-emerald-400">LIVE</div>
                    <div className="text-[10px] text-slate-400">Road Routing</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="mb-12 max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-widest text-blue-400">
            End-to-End Pipeline
          </p>
          <h2 className="mt-2 text-3xl font-extrabold text-white">How RESQ-NOW Works</h2>
          <p className="mt-2 text-sm text-slate-400">
            From impact detection on the road to hospital arrival — every handoff runs in real time over WebSockets with atomic dispatch guarantees.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          {[
            {
              step: '01',
              icon: Cpu,
              title: 'Accident Detection',
              desc: 'Automated in-vehicle sensors detect severe impacts and submit location alerts with duplicate filtering, alongside manual emergency reporting.',
              accent: 'text-red-400 border-red-500/35 bg-red-500/10',
            },
            {
              step: '02',
              icon: Radio,
              title: 'Smart Dispatch',
              desc: 'Nearest verified ambulances are notified simultaneously. The first driver to accept locks the assignment immediately to prevent duplicate dispatch.',
              accent: 'text-blue-400 border-blue-500/35 bg-blue-500/10',
            },
            {
              step: '03',
              icon: Navigation,
              title: 'Live GPS Tracking',
              desc: 'With driver permission, live location updates stream onto the command center map with road-following route guidance and ETA estimates.',
              accent: 'text-cyan-400 border-cyan-500/35 bg-cyan-500/10',
            },
            {
              step: '04',
              icon: Hospital,
              title: 'Hospital Discovery',
              desc: 'Identifies real nearby hospitals from OpenStreetMap along with approximate distance and external turn-by-turn directions.',
              accent: 'text-emerald-400 border-emerald-500/35 bg-emerald-500/10',
            },
          ].map(({ step, icon: Icon, title, desc, accent }) => (
            <div key={step} className="resq-card resq-card-hover rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <div className={`flex h-10 w-10 items-center justify-center rounded-xl border ${accent}`}>
                  <Icon className="h-5 w-5" />
                </div>
                <span className="font-mono text-2xl font-black text-slate-700">{step}</span>
              </div>
              <h3 className="mt-4 text-base font-bold text-white">{title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Core Capabilities */}
      <section id="capabilities" className="border-y border-slate-800/70 bg-[#101827]/45">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="mb-12 text-center">
            <p className="text-xs font-bold uppercase tracking-widest text-red-400">
              Three Role-Specific Experiences
            </p>
            <h2 className="mt-2 text-3xl font-extrabold text-white">Built for Every Responder</h2>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            {[
              {
                icon: ShieldCheck,
                title: 'Admin Command Center',
                bullets: [
                  'Full-viewport GIS map with Dark, Light & OSM layers',
                  'Real-time KPIs, analytics charts & device status',
                  'Verify real emergencies & cancel false alarms',
                  'Approve newly registered ambulance drivers',
                ],
                cta: 'Open Command Center',
                to: '/login?next=%2Fadmin',
                color: 'blue',
              },
              {
                icon: Smartphone,
                title: 'Mobile Driver Cockpit',
                bullets: [
                  'Optimized for Android & iPhone emergency shifts',
                  'Accept/Reject alerts with atomic double-accept lock',
                  '6-step progress tracker & external navigation link',
                  'Honest real GPS tracking separated from demo simulation',
                ],
                cta: 'Driver Sign In',
                to: '/login?next=%2Fdriver',
                color: 'emerald',
              },
              {
                icon: MapPin,
                title: 'Emergency User Portal',
                bullets: [
                  'One-tap manual accident reporting with GPS capture',
                  'Live tracking of assigned ambulance approach',
                  'Instant nearby hospital discovery via OpenStreetMap',
                  'Transparent incident status & audit timeline',
                ],
                cta: 'Report an Emergency',
                to: '/login?next=%2Freport',
                color: 'red',
              },
            ].map(({ icon: Icon, title, bullets, cta, to, color }) => {
              const btnCls =
                color === 'blue'
                  ? 'bg-blue-600 hover:bg-blue-500 text-white'
                  : color === 'emerald'
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  : 'bg-red-600 hover:bg-red-500 text-white'
              return (
                <div key={title} className="resq-card resq-card-hover flex flex-col justify-between rounded-2xl p-6">
                  <div>
                    <Icon className="h-7 w-7 text-white mb-4" />
                    <h3 className="text-lg font-bold text-white">{title}</h3>
                    <ul className="mt-4 space-y-2.5 text-xs text-slate-300">
                      {bullets.map((b) => (
                        <li key={b} className="flex items-start gap-2">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <Link
                    to={to}
                    className={`mt-6 inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition ${btnCls}`}
                  >
                    {cta} <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* Architecture */}
      <section id="architecture" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="mb-10 max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-widest text-cyan-400">
            Engineering Foundation
          </p>
          <h2 className="mt-2 text-3xl font-extrabold text-white">Technology Architecture</h2>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: Wifi, title: 'Responsive Command UI', desc: 'Modern dark emergency interface tailored for desktop command centers and mobile responders.' },
            { icon: Cpu, title: 'Real-Time Event Engine', desc: 'Instant bidirectional alert streaming keeps commanders, drivers, and callers synchronized.' },
            { icon: Lock, title: 'Secure Access Control', desc: 'Encrypted passwords, session protection, and role-based verification for every responder.' },
            { icon: Navigation, title: 'OpenStreetMap Navigation', desc: 'Standard OpenStreetMap maps, road-level routing estimates, and nearby hospital lookup.' },
          ].map(({ icon: Icon, title, desc }) => (
            <div key={title} className="resq-card rounded-2xl p-5">
              <Icon className="h-5 w-5 text-blue-400" />
              <h3 className="mt-3 text-sm font-bold text-white">{title}</h3>
              <p className="mt-1 text-xs text-slate-400 leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Impact */}
      <section id="impact" className="mx-auto max-w-7xl px-4 pb-20 sm:px-6 lg:px-8">
        <div className="resq-card relative overflow-hidden rounded-3xl border border-blue-500/25 p-8 sm:p-12">
          <div className="max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-400">
              Honest Safety Mission
            </p>
            <h2 className="mt-2 text-2xl font-extrabold text-white sm:text-3xl">
              Designed to cut the silent delay between crash impact and ambulance dispatch.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              Traditional emergency response relies on a bystander noticing a crash, placing a call,
              and describing coordinates accurately. RESQ-NOW automates crash telemetry, deduplicates
              noisy sensor spikes, notifies verified nearby units simultaneously, and keeps every
              stakeholder synchronized on a single live map. This PoC uses strictly transparent data:
              simulated test triggers and demo positions are always visibly labelled.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                to="/login"
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-blue-500 transition"
              >
                Launch Live Platform <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                to="/register"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 text-xs font-bold text-slate-200 hover:text-white transition"
              >
                Create Account
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-800/80 bg-[#080D18] py-8">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <BrandLogo size="sm" subtitle="Smart Accident Detection Platform" />
          <p className="text-[11px] text-slate-500">
            RESQ-NOW V2 Proof of Concept · Maps & hospital data &copy; OpenStreetMap contributors · Routing via OSRM
          </p>
        </div>
      </footer>
    </div>
  )
}
