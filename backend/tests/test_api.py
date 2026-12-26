"""End-to-end API & RBAC security workflow tests for RESQ-NOW V2 backend."""
from __future__ import annotations

import asyncio
import sys
from pathlib import Path

import httpx

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from main import app, lifespan  # noqa: E402


async def run_tests() -> None:
    async with lifespan(app):
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            # 1. Health & V3 version check
            health = await client.get("/api/health")
            assert health.status_code == 200, health.text
            assert health.json()["storage_mode"] == "memory_demo"
            assert health.json()["version"] == "3.0.0"

            # 2. Public registration validation & RBAC checks
            admin_reg = await client.post(
                "/api/auth/register",
                json={
                    "full_name": "Evil Admin",
                    "email": "evil@resqnow.test",
                    "password": "Password123",
                    "role": "ADMIN",
                },
            )
            assert admin_reg.status_code == 403, f"Expected 403 blocking ADMIN signup, got {admin_reg.status_code}"

            bad_role = await client.post(
                "/api/auth/register",
                json={
                    "full_name": "Bad Role",
                    "email": "badrole@resqnow.test",
                    "password": "Password123",
                    "role": "SUPERUSER",
                },
            )
            assert bad_role.status_code == 422, bad_role.text

            for bad_phone in ["abc", "12345", "1234567890123456789"]:
                r_phone = await client.post(
                    "/api/auth/register",
                    json={
                        "full_name": "Phone Test",
                        "email": "phonetest@resqnow.test",
                        "password": "Password123",
                        "phone": bad_phone,
                        "role": "USER",
                    },
                )
                assert r_phone.status_code == 422, f"Expected 422 for phone={bad_phone}, got {r_phone.status_code}"

            for bad_pw in ["123", "      "]:
                r_pw = await client.post(
                    "/api/auth/register",
                    json={
                        "full_name": "PW Test",
                        "email": "pwtest@resqnow.test",
                        "password": bad_pw,
                        "role": "USER",
                    },
                )
                assert r_pw.status_code == 422, f"Expected 422 for password={bad_pw!r}, got {r_pw.status_code}"

            bad_email = await client.post(
                "/api/auth/register",
                json={
                    "full_name": "Email Test",
                    "email": "not-an-email",
                    "password": "Password123",
                    "role": "USER",
                },
            )
            assert bad_email.status_code == 422, bad_email.text

            # Emergency user registration with empty phone string succeeds cleanly
            blank_phone_user = await client.post(
                "/api/auth/register",
                json={
                    "full_name": "Citizen Blank Phone",
                    "email": "citizen.blank@resqnow.test",
                    "password": "Password123",
                    "phone": "",
                    "role": "USER",
                },
            )
            assert blank_phone_user.status_code == 201, blank_phone_user.text
            assert blank_phone_user.json()["user"]["phone"] is None
            assert blank_phone_user.json()["user"]["role"] == "USER"

            # Verify persisted account via /api/auth/me
            me_res = await client.get(
                "/api/auth/me",
                headers={"Authorization": f"Bearer {blank_phone_user.json()['access_token']}"},
            )
            assert me_res.status_code == 200
            assert me_res.json()["user"]["email"] == "citizen.blank@resqnow.test"

            # Duplicate email returns 409
            dup_user = await client.post(
                "/api/auth/register",
                json={
                    "full_name": "Citizen Duplicate",
                    "email": "CITIZEN.BLANK@resqnow.test",
                    "password": "Password123",
                    "role": "USER",
                },
            )
            assert dup_user.status_code == 409, dup_user.text

            # Driver registration without vehicle number rejected (422)
            drv_no_veh = await client.post(
                "/api/auth/register",
                json={
                    "full_name": "Driver No Veh",
                    "email": "drvnoveh@resqnow.test",
                    "password": "Password123",
                    "role": "DRIVER",
                },
            )
            assert drv_no_veh.status_code == 422, drv_no_veh.text

            # CORS preflight check for Vercel production & preview origins
            for origin in ["https://resq-now.vercel.app", "https://resq-now-git-main-abineshsekar-03.vercel.app"]:
                preflight = await client.options(
                    "/api/auth/register",
                    headers={
                        "Origin": origin,
                        "Access-Control-Request-Method": "POST",
                        "Access-Control-Request-Headers": "content-type",
                    },
                )
                assert preflight.status_code == 200, f"CORS preflight failed for {origin}: {preflight.status_code}"
                assert preflight.headers.get("access-control-allow-origin") == origin, preflight.headers

            # 3. Login as Admin, Drivers, and Emergency User
            admin_login = await client.post(
                "/api/auth/login",
                json={"email": "admin@resqnow.demo", "password": "AdminDemo@2026"},
            )
            assert admin_login.status_code == 200, admin_login.text
            admin_hdr = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}
            admin_refresh = admin_login.json()["refresh_token"]

            drv1_login = await client.post(
                "/api/auth/login",
                json={"email": "arjun@resqnow.demo", "password": "demo"},
            )
            assert drv1_login.status_code == 200, drv1_login.text
            drv1_hdr = {"Authorization": f"Bearer {drv1_login.json()['access_token']}"}

            drv2_login = await client.post(
                "/api/auth/login",
                json={"email": "priya@resqnow.demo", "password": "demo"},
            )
            assert drv2_login.status_code == 200, drv2_login.text
            drv2_hdr = {"Authorization": f"Bearer {drv2_login.json()['access_token']}"}

            user_login = await client.post(
                "/api/auth/login",
                json={"email": "user@resqnow.demo", "password": "UserDemo@2026"},
            )
            assert user_login.status_code == 200, user_login.text
            user_hdr = {"Authorization": f"Bearer {user_login.json()['access_token']}"}

            # 4. Token refresh & logout revocation
            refreshed = await client.post("/api/auth/refresh", json={"refresh_token": admin_refresh})
            assert refreshed.status_code == 200, refreshed.text
            old_reuse = await client.post("/api/auth/refresh", json={"refresh_token": admin_refresh})
            assert old_reuse.status_code == 401, "Expected revoked refresh token rejection"

            # 5. Forgot & reset password flow (demo preview mode)
            reg_user = await client.post(
                "/api/auth/register",
                json={
                    "full_name": "Reset Tester",
                    "email": "reset@resqnow.test",
                    "password": "OldPassword1!",
                    "role": "USER",
                },
            )
            assert reg_user.status_code == 201, reg_user.text
            forgot = await client.post("/api/auth/forgot-password", json={"email": "reset@resqnow.test"})
            assert forgot.status_code == 200
            reset_tok = forgot.json()["demo_reset_token"]
            reset_ok = await client.post(
                "/api/auth/reset-password",
                json={"token": reset_tok, "new_password": "NewPassword2!"},
            )
            assert reset_ok.status_code == 200
            relogin = await client.post(
                "/api/auth/login",
                json={"email": "reset@resqnow.test", "password": "NewPassword2!"},
            )
            assert relogin.status_code == 200

            # 6. Pending driver approval enforcement
            pend_drv = await client.post(
                "/api/auth/register",
                json={
                    "full_name": "New Driver",
                    "email": "newdrv@resqnow.test",
                    "password": "DriverPass1!",
                    "role": "DRIVER",
                    "vehicle_number": "TN-38-X-9999",
                    "phone": "+91 90000 11111",
                },
            )
            assert pend_drv.status_code == 201, pend_drv.text
            assert pend_drv.json()["user"]["verification_status"] == "pending"
            pend_amb_id = pend_drv.json()["ambulance"]["ambulance_id"]
            pend_hdr = {"Authorization": f"Bearer {pend_drv.json()['access_token']}"}

            # 7. Unauthenticated & wrong-role RBAC checks
            assert (await client.get("/api/admin/users")).status_code == 401
            assert (await client.get("/api/admin/users", headers=user_hdr)).status_code == 403
            assert (await client.get("/api/admin/users", headers=admin_hdr)).status_code == 200

            # 8. Accident ingestion (ESP32 payload from spec)
            esp_payload = {
                "device_id": "RESQ_DEVICE_001",
                "latitude": 11.0168,
                "longitude": 76.9558,
                "impact_level": 8.5,
                "source": "ESP32",
                "timestamp": "2026-12-26T15:00:00Z",
            }
            res = await client.post("/api/accidents", json=esp_payload)
            assert res.status_code == 201, res.text
            body = res.json()
            assert body["created"] is True
            assert body["accident"]["is_simulated"] is False
            assert body["accident"]["severity"] == "HIGH"
            emergency_id = body["accident"]["emergency_id"]

            # Unverified driver cannot accept
            pend_accept = await client.post(
                f"/api/accidents/{emergency_id}/accept",
                json={"ambulance_id": pend_amb_id},
                headers=pend_hdr,
            )
            assert pend_accept.status_code == 403

            # Admin verifies pending driver
            approve = await client.post(
                f"/api/admin/drivers/{pend_amb_id}/verify",
                json={"status": "approved"},
                headers=admin_hdr,
            )
            assert approve.status_code == 200

            # Duplicate suppression within cooldown
            dup = await client.post("/api/accidents", json=esp_payload)
            assert dup.status_code == 201
            assert dup.json()["duplicate_suppressed"] is True

            # Driver cannot accept on behalf of another driver
            spoof = await client.post(
                f"/api/accidents/{emergency_id}/accept",
                json={"ambulance_id": "AMB-102"},
                headers=drv1_hdr,
            )
            assert spoof.status_code == 403

            # Atomic first-accept prevents double-accept (concurrent test!)
            r1, r2 = await asyncio.gather(
                client.post(f"/api/accidents/{emergency_id}/accept", json={"ambulance_id": "AMB-101"}, headers=drv1_hdr),
                client.post(f"/api/accidents/{emergency_id}/accept", json={"ambulance_id": "AMB-102"}, headers=drv2_hdr),
            )
            statuses = sorted([r1.status_code, r2.status_code])
            assert statuses == [200, 409], f"Expected [200, 409] race guard, got {statuses}"
            winner_id = "AMB-101" if r1.status_code == 200 else "AMB-102"
            winner_hdr = drv1_hdr if winner_id == "AMB-101" else drv2_hdr

            # Cannot toggle back to Available while active
            toggle_bad = await client.post(
                f"/api/ambulances/{winner_id}/availability",
                json={"availability": "Available"},
                headers=winner_hdr,
            )
            assert toggle_bad.status_code == 409

            # GPS update & distance recalculation
            loc = await client.post(
                f"/api/ambulances/{winner_id}/location",
                json={
                    "latitude": 11.0155,
                    "longitude": 76.9570,
                    "location_source": "browser_gps",
                    "accuracy_meters": 12.5,
                },
                headers=winner_hdr,
            )
            assert loc.status_code == 200
            assert loc.json()["ambulance"]["tracking_active"] is True

            # Full status progression to completion
            for st in ["En Route", "Arrived at Accident Location", "Patient Picked Up", "Reached Hospital"]:
                upd = await client.post(
                    f"/api/accidents/{emergency_id}/status",
                    json={"status": st, "actor": f"Driver ({winner_id})"},
                    headers=winner_hdr,
                )
                assert upd.status_code == 200

            amb_after = (await client.get(f"/api/ambulances/{winner_id}")).json()
            assert amb_after["availability"] == "Available"
            assert amb_after["tracking_active"] is False

            # Non-admin cannot verify/cancel false alarms
            manual = (
                await client.post(
                    "/api/accidents",
                    json={
                        "device_id": "MANUAL_DEMO_01",
                        "latitude": 11.0200,
                        "longitude": 76.9600,
                        "impact_level": 9.8,
                        "source": "Manual Test",
                    },
                )
            ).json()
            m_id = manual["accident"]["emergency_id"]
            assert (
                await client.post(
                    f"/api/accidents/{m_id}/verify",
                    json={"action": "false_alarm"},
                    headers=user_hdr,
                )
            ).status_code == 403
            assert (
                await client.post(
                    f"/api/accidents/{m_id}/verify",
                    json={"action": "false_alarm", "note": "Sensor bump test"},
                    headers=admin_hdr,
                )
            ).status_code == 200

            # Analytics & Devices & Alerts endpoints
            analytics = await client.get("/api/analytics")
            assert analytics.status_code == 200
            assert analytics.json()["total_emergencies"] == 2
            devices = await client.get("/api/devices")
            assert devices.status_code == 200
            assert len(devices.json()) == 2
            alerts = await client.get("/api/alerts")
            assert alerts.status_code == 200
            assert len(alerts.json()) == 2

            # Alert acknowledgement persistence & RBAC
            assert (await client.post(f"/api/accidents/{m_id}/acknowledge", headers=user_hdr)).status_code == 403
            ack_ok = await client.post(f"/api/accidents/{m_id}/acknowledge", headers=admin_hdr)
            assert ack_ok.status_code == 200
            assert ack_ok.json()["acknowledged"] is True
            assert ack_ok.json()["acknowledged_by"] == "admin@resqnow.demo"

            # Clean up
            assert (await client.delete(f"/api/accidents/{emergency_id}", headers=admin_hdr)).status_code == 200
            assert (await client.delete(f"/api/accidents/{m_id}", headers=admin_hdr)).status_code == 200

            print("ALL_V3_BACKEND_AND_RBAC_TESTS_PASSED")


if __name__ == "__main__":
    asyncio.run(run_tests())
