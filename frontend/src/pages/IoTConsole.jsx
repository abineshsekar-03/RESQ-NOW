import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, Copy, Cpu, Loader2, Radio, Send, Zap } from 'lucide-react'
import { useEmergency } from '../context/EmergencyContext'
import { fetchDevices } from '../services/api'
import { formatTimeAgo } from '../services/geo'

const ESP32_SAMPLE_PAYLOAD = {
  device_id: 'RESQ_DEVICE_001',
  latitude: 11.0168,
  longitude: 76.9558,
  impact_level: 8.5,
  source: 'ESP32',
  timestamp: new Date().toISOString(),
}

const ARDUINO_SKETCH = `/*
 * RESQ-NOW ESP32 + MPU6050 Accident Detection Node
 * Sends JSON POST to /api/accidents on sudden impact spike.
 */
#include <WiFi.h>
#include <HTTPClient.h>
#include <Wire.h>
#include <MPU6050.h>

const char* WIFI_SSID = "YOUR_WIFI_SSID";
const char* WIFI_PASS = "YOUR_WIFI_PASSWORD";
const char* API_URL   = "http://<YOUR_LAPTOP_LAN_IP>:8000/api/accidents";

const char* DEVICE_ID = "RESQ_DEVICE_001";
const float IMPACT_THRESHOLD_G = 5.5;   // Tune during bench testing
const unsigned long COOLDOWN_MS = 30000;

// Fallback demo coords when NEO-6M GPS module is not attached
float fallbackLat = 11.0168;
float fallbackLng = 76.9558;

MPU6050 mpu;
unsigned long lastAlertMs = 0;

void setup() {
  Serial.begin(115200);
  Wire.begin(21, 22); // ESP32 default SDA=21, SCL=22
  mpu.initialize();
  Serial.println(mpu.testConnection() ? "MPU6050 OK" : "MPU6050 FAIL");

  WiFi.begin(WIFI_SSID, WIFI_PASS);
  while (WiFi.status() != WL_CONNECTED) {
    delay(400);
    Serial.print(".");
  }
  Serial.println("\\nWiFi connected: " + WiFi.localIP().toString());
}

void sendAccidentAlert(float impactG, float lat, float lng) {
  if (WiFi.status() != WL_CONNECTED) return;
  HTTPClient http;
  http.begin(API_URL);
  http.addHeader("Content-Type", "application/json");

  String payload = "{";
  payload += "\\"device_id\\":\\"" + String(DEVICE_ID) + "\\",";
  payload += "\\"latitude\\":" + String(lat, 6) + ",";
  payload += "\\"longitude\\":" + String(lng, 6) + ",";
  payload += "\\"impact_level\\":" + String(impactG, 2) + ",";
  payload += "\\"source\\":\\"ESP32\\"";
  payload += "}";

  int code = http.POST(payload);
  Serial.printf("POST /api/accidents -> HTTP %d\\n", code);
  http.end();
}

void loop() {
  int16_t ax, ay, az;
  mpu.getAcceleration(&ax, &ay, &az);
  float gx = ax / 16384.0;
  float gy = ay / 16384.0;
  float gz = az / 16384.0;
  float totalG = sqrt(gx * gx + gy * gy + gz * gz);

  if (totalG >= IMPACT_THRESHOLD_G && (millis() - lastAlertMs > COOLDOWN_MS || lastAlertMs == 0)) {
    lastAlertMs = millis();
    Serial.printf("IMPACT DETECTED: %.2f g\\n", totalG);
    sendAccidentAlert(totalG, fallbackLat, fallbackLng);
  }
  delay(80);
}`

export default function IoTConsole() {
  const { triggerAccident, pushToast, accidents } = useEmergency()
  const navigate = useNavigate()
  const [devices, setDevices] = useState([])
  const [payloadText, setPayloadText] = useState(JSON.stringify(ESP32_SAMPLE_PAYLOAD, null, 2))
  const [sending, setSending] = useState(false)
  const [responseText, setResponseText] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    fetchDevices().then(setDevices).catch(() => {})
  }, [accidents.length])

  const handleCopySketch = () => {
    navigator.clipboard?.writeText(ARDUINO_SKETCH)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }

  const handleSend = async () => {
    setSending(true)
    setResponseText('')
    try {
      const parsed = JSON.parse(payloadText)
      const res = await triggerAccident(parsed)
      setResponseText(JSON.stringify(res, null, 2))
      if (res.created && res.accident?.emergency_id) {
        pushToast({
          type: 'alert',
          title: 'Payload Accepted',
          message: `Created ${res.accident.emergency_id}.`,
        })
      }
    } catch (err) {
      setResponseText(
        err instanceof SyntaxError
          ? `Invalid JSON: ${err.message}`
          : JSON.stringify(err.response?.data || { error: err.message }, null, 2)
      )
    } finally {
      setSending(false)
    }
  }

  const curlSnippet = `curl -X POST http://localhost:8000/api/accidents -H "Content-Type: application/json" -d '${JSON.stringify(
    {
      device_id: 'RESQ_DEVICE_001',
      latitude: 11.0168,
      longitude: 76.9558,
      impact_level: 8.5,
      source: 'ESP32',
    }
  )}'`

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-extrabold text-white">Device Management & ESP32 Setup</h1>
        <p className="text-xs text-slate-400">
          Monitor connected sensor nodes and connect your ESP32 + MPU6050 directly to <code className="font-mono text-blue-300">POST /api/accidents</code>.
        </p>
      </div>

      {/* Live Device Telemetry Table */}
      <div className="resq-card rounded-2xl p-5">
        <div className="mb-3 flex items-center gap-2">
          <Radio className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-bold text-white">Registered / Active Nodes ({devices.length})</h2>
        </div>
        {devices.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 bg-[#080D18]/50 py-6 text-center text-xs text-slate-500">
            No device signals received yet. Send a payload below to see live device telemetry.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
                  <th className="py-2 pr-3">Device ID</th>
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Events</th>
                  <th className="py-2 pr-3">Last Impact</th>
                  <th className="py-2">Last Seen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {devices.map((d) => (
                  <tr key={d.device_id}>
                    <td className="py-2 pr-3 font-mono font-bold text-white">{d.device_id}</td>
                    <td className="py-2 pr-3">{d.is_simulated ? 'Simulated' : 'ESP32 Hardware'}</td>
                    <td className="py-2 pr-3">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${d.status === 'online_recent' ? 'bg-emerald-500/20 text-emerald-300' : d.status === 'simulated' ? 'bg-amber-500/20 text-amber-300' : 'bg-slate-700/40 text-slate-300'}`}>
                        {d.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-2 pr-3 font-mono">{d.event_count}</td>
                    <td className="py-2 pr-3 font-mono">{d.last_impact_level} g ({d.last_severity})</td>
                    <td className="py-2 text-slate-400">{formatTimeAgo(d.last_seen)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Live API tester */}
        <div className="xl:col-span-6 ops-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-500/40 bg-cyan-500/10 text-cyan-400">
              <Zap className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">Live Payload Tester</h2>
              <p className="text-[11px] text-slate-400">
                Test duplicate cooldown, severity grading, and WebSocket broadcast directly.
              </p>
            </div>
          </div>

          <textarea
            value={payloadText}
            onChange={(e) => setPayloadText(e.target.value)}
            rows={10}
            className="w-full rounded-xl border border-slate-700 bg-slate-950/90 p-3 font-mono text-xs text-cyan-200 focus:border-sky-500 focus:outline-none"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={sending}
              onClick={handleSend}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-bold text-white hover:bg-sky-500 disabled:opacity-60"
            >
              {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              POST /api/accidents
            </button>
            <button
              type="button"
              onClick={() =>
                setPayloadText(
                  JSON.stringify(
                    {
                      ...ESP32_SAMPLE_PAYLOAD,
                      source: 'Manual Test',
                      is_simulated: true,
                      timestamp: new Date().toISOString(),
                    },
                    null,
                    2
                  )
                )
              }
              className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/20"
            >
              Load Manual Test JSON
            </button>
            <button
              type="button"
              onClick={() =>
                setPayloadText(
                  JSON.stringify({ ...ESP32_SAMPLE_PAYLOAD, timestamp: new Date().toISOString() }, null, 2)
                )
              }
              className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-2 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/20"
            >
              Load ESP32 JSON
            </button>
          </div>

          {responseText && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-400 uppercase">API Response</div>
              <pre className="max-h-56 overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-emerald-300">
                {responseText}
              </pre>
              {(() => {
                try {
                  const r = JSON.parse(responseText)
                  if (r.accident?.emergency_id) {
                    return (
                      <button
                        type="button"
                        onClick={() => navigate(`/emergencies/${r.accident.emergency_id}`)}
                        className="text-xs font-semibold text-sky-400 hover:underline"
                      >
                        Open Incident {r.accident.emergency_id} →
                      </button>
                    )
                  }
                } catch {
                  return null
                }
                return null
              })()}
            </div>
          )}

          <div className="pt-2 border-t border-slate-800/80">
            <div className="mb-1 text-[11px] font-semibold text-slate-400">cURL Quick Test</div>
            <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950 p-2.5 font-mono text-[10px] text-slate-300">
              {curlSnippet}
            </pre>
          </div>
        </div>

        {/* Wiring & Arduino Firmware */}
        <div className="xl:col-span-6 space-y-4">
          <div className="ops-panel rounded-2xl p-5">
            <div className="mb-3 flex items-center gap-2">
              <Cpu className="h-4 w-4 text-sky-400" />
              <h2 className="text-sm font-bold text-white">Hardware Wiring (ESP32 + MPU6050)</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
                    <th className="py-2 pr-3">Module</th>
                    <th className="py-2 pr-3">Pin</th>
                    <th className="py-2">ESP32 Pin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 font-mono text-[11px]">
                  <tr>
                    <td className="py-2 pr-3 font-sans text-slate-200">MPU6050</td>
                    <td className="py-2 pr-3 text-slate-400">VCC / GND</td>
                    <td className="py-2 text-emerald-300">3.3V / GND</td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-3 font-sans text-slate-200">MPU6050</td>
                    <td className="py-2 pr-3 text-slate-400">SDA / SCL</td>
                    <td className="py-2 text-sky-300">GPIO 21 / GPIO 22</td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-3 font-sans text-slate-200">NEO-6M GPS (Optional)</td>
                    <td className="py-2 pr-3 text-slate-400">TX / RX</td>
                    <td className="py-2 text-amber-300">GPIO 16 / GPIO 17</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="ops-panel rounded-2xl p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">Arduino Firmware Sketch</h2>
              <button
                type="button"
                onClick={handleCopySketch}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-sky-500/60"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="max-h-72 overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-[10px] leading-relaxed text-slate-300">
              {ARDUINO_SKETCH}
            </pre>
          </div>
        </div>
      </div>
    </div>
  )
}
