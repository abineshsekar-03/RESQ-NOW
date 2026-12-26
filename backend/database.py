from __future__ import annotations

import asyncio
import hashlib
import logging
import os
import secrets
from abc import ABC, abstractmethod
from datetime import datetime, timezone
from typing import Any, Optional

from models.schemas import (
    AccidentRecord,
    AmbulanceRecord,
    AvailabilityStatus,
    DriverVerificationStatus,
    EmergencyStatus,
    LocationSource,
    UserRecord,
    UserRole,
    utc_now_iso,
)

logger = logging.getLogger("resqnow.database")


def hash_password(password: str, salt: Optional[str] = None) -> str:
    salt = salt or secrets.token_hex(12)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000)
    return f"{salt}${digest.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    if "$" not in stored_hash:
        return False
    salt, expected = stored_hash.split("$", 1)
    candidate = hash_password(password, salt=salt).split("$", 1)[1]
    return secrets.compare_digest(candidate, expected)


DEMO_SEED_AMBULANCES: list[dict[str, Any]] = [
    {
        "ambulance_id": "AMB-101",
        "driver_name": "Arjun Nair",
        "email": "arjun@resqnow.demo",
        "password": "demo",
        "phone": "+91 98400 10101",
        "vehicle_number": "TN-38-G-1081",
        "latitude": 11.0124,
        "longitude": 76.9612,
        "location_label": "Gandhipuram Sector (Simulated Base)",
    },
    {
        "ambulance_id": "AMB-102",
        "driver_name": "Priya Menon",
        "email": "priya@resqnow.demo",
        "password": "demo",
        "phone": "+91 98400 10202",
        "vehicle_number": "TN-38-G-1082",
        "latitude": 11.0245,
        "longitude": 76.9428,
        "location_label": "RS Puram North (Simulated Base)",
    },
    {
        "ambulance_id": "AMB-103",
        "driver_name": "Karthik Raj",
        "email": "karthik@resqnow.demo",
        "password": "demo",
        "phone": "+91 98400 10303",
        "vehicle_number": "TN-38-G-1083",
        "latitude": 11.0085,
        "longitude": 76.9890,
        "location_label": "Avinashi Road East (Simulated Base)",
    },
    {
        "ambulance_id": "AMB-104",
        "driver_name": "Meera Krishnan",
        "email": "meera@resqnow.demo",
        "password": "demo",
        "phone": "+91 98400 10404",
        "vehicle_number": "TN-38-G-1084",
        "latitude": 10.9965,
        "longitude": 76.9495,
        "location_label": "Ukkadam South (Simulated Base)",
    },
]


class BaseDataStore(ABC):
    """Abstract repository interface so Firestore can replace InMemory cleanly."""

    mode_name: str = "abstract"

    @abstractmethod
    async def initialize(self) -> None: ...

    @abstractmethod
    async def create_accident(self, record: AccidentRecord) -> AccidentRecord: ...

    @abstractmethod
    async def get_accident(self, emergency_id: str) -> Optional[AccidentRecord]: ...

    @abstractmethod
    async def list_accidents(self) -> list[AccidentRecord]: ...

    @abstractmethod
    async def update_accident(self, record: AccidentRecord) -> AccidentRecord: ...

    @abstractmethod
    async def delete_accident(self, emergency_id: str) -> bool: ...

    @abstractmethod
    async def create_ambulance(
        self, record: AmbulanceRecord, password_hash: str
    ) -> AmbulanceRecord: ...

    @abstractmethod
    async def get_ambulance(self, ambulance_id: str) -> Optional[AmbulanceRecord]: ...

    @abstractmethod
    async def get_ambulance_by_email(
        self, email: str
    ) -> tuple[Optional[AmbulanceRecord], Optional[str]]: ...

    @abstractmethod
    async def list_ambulances(self) -> list[AmbulanceRecord]: ...

    @abstractmethod
    async def update_ambulance(self, record: AmbulanceRecord) -> AmbulanceRecord: ...

    @abstractmethod
    async def create_user(self, record: UserRecord, password_hash: str) -> UserRecord: ...

    @abstractmethod
    async def get_user_by_id(self, user_id: str) -> Optional[UserRecord]: ...

    @abstractmethod
    async def get_user_by_email(
        self, email: str
    ) -> tuple[Optional[UserRecord], Optional[str]]: ...

    @abstractmethod
    async def list_users(self) -> list[UserRecord]: ...

    @abstractmethod
    async def update_user(self, record: UserRecord) -> UserRecord: ...

    @abstractmethod
    async def update_user_password(self, email: str, password_hash: str) -> bool: ...

    @abstractmethod
    async def atomic_accept_emergency(
        self,
        emergency_id: str,
        ambulance_id: str,
        distance_km: Optional[float],
        eta_min: Optional[int],
    ) -> tuple[str, Optional[AccidentRecord], Optional[AmbulanceRecord]]:
        """
        Atomically assign an emergency to the first eligible ambulance.
        Returns (result_code, accident, ambulance) where result_code is one of:
        'accepted', 'not_found', 'ambulance_not_found', 'already_assigned',
        'terminal_status', 'ambulance_busy'.
        """
        ...


class InMemoryDataStore(BaseDataStore):
    """Thread/async-safe in-memory data store for instant hackathon demos."""

    mode_name = "memory_demo"

    def __init__(self) -> None:
        self._lock = asyncio.Lock()
        self._accidents: dict[str, AccidentRecord] = {}
        self._ambulances: dict[str, AmbulanceRecord] = {}
        self._users: dict[str, UserRecord] = {}
        self._password_hashes: dict[str, str] = {}
        self._user_password_hashes: dict[str, str] = {}
        self._initialized = False

    async def initialize(self) -> None:
        if self._initialized:
            return
        async with self._lock:
            if self._initialized:
                return
            demo_mode = os.getenv("DEMO_MODE", "true").lower() in ("1", "true", "yes")

            # Seed ambulances + paired DRIVER user accounts
            for seed in DEMO_SEED_AMBULANCES:
                amb = AmbulanceRecord(
                    ambulance_id=seed["ambulance_id"],
                    driver_name=seed["driver_name"],
                    email=seed["email"],
                    phone=seed["phone"],
                    vehicle_number=seed["vehicle_number"],
                    availability=AvailabilityStatus.AVAILABLE,
                    latitude=seed["latitude"],
                    longitude=seed["longitude"],
                    location_source=LocationSource.SIMULATED,
                    location_label=seed["location_label"],
                    tracking_active=False,
                    active_emergency_id=None,
                    last_location_update=utc_now_iso(),
                    is_demo_account=True,
                    verification_status=DriverVerificationStatus.APPROVED,
                    completed_trips=0,
                )
                pw_hash = hash_password(seed["password"])
                self._ambulances[amb.ambulance_id] = amb
                self._password_hashes[amb.ambulance_id] = pw_hash

                drv_user = UserRecord(
                    user_id=f"USR-{amb.ambulance_id}",
                    full_name=amb.driver_name,
                    email=amb.email,
                    role=UserRole.DRIVER,
                    phone=amb.phone,
                    ambulance_id=amb.ambulance_id,
                    verification_status=DriverVerificationStatus.APPROVED,
                    is_demo_account=True,
                )
                self._users[drv_user.user_id] = drv_user
                self._user_password_hashes[drv_user.user_id] = pw_hash

            # Provision ADMIN securely via env vars, or clearly-labelled demo admin in DEMO_MODE
            admin_email = os.getenv("RESQ_ADMIN_EMAIL") or ("admin@resqnow.demo" if demo_mode else None)
            admin_password = os.getenv("RESQ_ADMIN_PASSWORD") or ("AdminDemo@2026" if demo_mode else None)
            if admin_email and admin_password:
                admin_user = UserRecord(
                    user_id="USR-ADMIN-001",
                    full_name="Operations Commander",
                    email=admin_email.strip().lower(),
                    role=UserRole.ADMIN,
                    phone="+91 422 222 0108",
                    verification_status=DriverVerificationStatus.APPROVED,
                    is_demo_account=not bool(os.getenv("RESQ_ADMIN_PASSWORD")),
                )
                self._users[admin_user.user_id] = admin_user
                self._user_password_hashes[admin_user.user_id] = hash_password(admin_password)

            # Clearly-labelled demo Emergency User account
            if demo_mode:
                citizen_user = UserRecord(
                    user_id="USR-CITIZEN-001",
                    full_name="Ananya Sharma",
                    email="user@resqnow.demo",
                    role=UserRole.USER,
                    phone="+91 98400 77701",
                    verification_status=DriverVerificationStatus.APPROVED,
                    is_demo_account=True,
                )
                self._users[citizen_user.user_id] = citizen_user
                self._user_password_hashes[citizen_user.user_id] = hash_password("UserDemo@2026")

            self._initialized = True
            logger.info(
                "Initialized InMemoryDataStore with %d demo ambulances and %d user accounts (demo_mode=%s).",
                len(self._ambulances),
                len(self._users),
                demo_mode,
            )

    async def create_accident(self, record: AccidentRecord) -> AccidentRecord:
        async with self._lock:
            self._accidents[record.emergency_id] = record.model_copy(deep=True)
            return record.model_copy(deep=True)

    async def get_accident(self, emergency_id: str) -> Optional[AccidentRecord]:
        async with self._lock:
            rec = self._accidents.get(emergency_id)
            return rec.model_copy(deep=True) if rec else None

    async def list_accidents(self) -> list[AccidentRecord]:
        async with self._lock:
            items = [rec.model_copy(deep=True) for rec in self._accidents.values()]
        items.sort(key=lambda a: a.created_at, reverse=True)
        return items

    async def update_accident(self, record: AccidentRecord) -> AccidentRecord:
        async with self._lock:
            self._accidents[record.emergency_id] = record.model_copy(deep=True)
            return record.model_copy(deep=True)

    async def delete_accident(self, emergency_id: str) -> bool:
        async with self._lock:
            removed = self._accidents.pop(emergency_id, None)
            if removed and removed.assigned_ambulance_id:
                amb = self._ambulances.get(removed.assigned_ambulance_id)
                if amb and amb.active_emergency_id == emergency_id:
                    amb.active_emergency_id = None
                    amb.availability = AvailabilityStatus.AVAILABLE
                    amb.tracking_active = False
            return removed is not None

    async def create_ambulance(
        self, record: AmbulanceRecord, password_hash: str
    ) -> AmbulanceRecord:
        async with self._lock:
            self._ambulances[record.ambulance_id] = record.model_copy(deep=True)
            self._password_hashes[record.ambulance_id] = password_hash
            return record.model_copy(deep=True)

    async def get_ambulance(self, ambulance_id: str) -> Optional[AmbulanceRecord]:
        async with self._lock:
            rec = self._ambulances.get(ambulance_id)
            return rec.model_copy(deep=True) if rec else None

    async def get_ambulance_by_email(
        self, email: str
    ) -> tuple[Optional[AmbulanceRecord], Optional[str]]:
        target = email.strip().lower()
        async with self._lock:
            for amb_id, rec in self._ambulances.items():
                if rec.email.lower() == target:
                    return rec.model_copy(deep=True), self._password_hashes.get(amb_id)
        return None, None

    async def list_ambulances(self) -> list[AmbulanceRecord]:
        async with self._lock:
            items = [rec.model_copy(deep=True) for rec in self._ambulances.values()]
        items.sort(key=lambda a: a.ambulance_id)
        return items

    async def update_ambulance(self, record: AmbulanceRecord) -> AmbulanceRecord:
        async with self._lock:
            self._ambulances[record.ambulance_id] = record.model_copy(deep=True)
            return record.model_copy(deep=True)

    async def create_user(self, record: UserRecord, password_hash: str) -> UserRecord:
        async with self._lock:
            self._users[record.user_id] = record.model_copy(deep=True)
            self._user_password_hashes[record.user_id] = password_hash
            return record.model_copy(deep=True)

    async def get_user_by_id(self, user_id: str) -> Optional[UserRecord]:
        async with self._lock:
            rec = self._users.get(user_id)
            return rec.model_copy(deep=True) if rec else None

    async def get_user_by_email(
        self, email: str
    ) -> tuple[Optional[UserRecord], Optional[str]]:
        target = email.strip().lower()
        async with self._lock:
            for uid, rec in self._users.items():
                if rec.email.lower() == target:
                    return rec.model_copy(deep=True), self._user_password_hashes.get(uid)
        return None, None

    async def list_users(self) -> list[UserRecord]:
        async with self._lock:
            items = [u.model_copy(deep=True) for u in self._users.values()]
        items.sort(key=lambda u: (u.role.value, u.email))
        return items

    async def update_user(self, record: UserRecord) -> UserRecord:
        async with self._lock:
            self._users[record.user_id] = record.model_copy(deep=True)
            return record.model_copy(deep=True)

    async def update_user_password(self, email: str, password_hash: str) -> bool:
        target = email.strip().lower()
        updated = False
        async with self._lock:
            for uid, rec in self._users.items():
                if rec.email.lower() == target:
                    self._user_password_hashes[uid] = password_hash
                    if rec.ambulance_id and rec.ambulance_id in self._password_hashes:
                        self._password_hashes[rec.ambulance_id] = password_hash
                    updated = True
            for amb_id, amb in self._ambulances.items():
                if amb.email.lower() == target:
                    self._password_hashes[amb_id] = password_hash
                    updated = True
        return updated

    async def atomic_accept_emergency(
        self,
        emergency_id: str,
        ambulance_id: str,
        distance_km: Optional[float],
        eta_min: Optional[int],
    ) -> tuple[str, Optional[AccidentRecord], Optional[AmbulanceRecord]]:
        from models.schemas import StatusHistoryEntry, TERMINAL_STATUSES

        async with self._lock:
            acc = self._accidents.get(emergency_id)
            if not acc:
                return "not_found", None, None

            amb = self._ambulances.get(ambulance_id)
            if not amb:
                return "ambulance_not_found", acc.model_copy(deep=True), None

            if acc.status in TERMINAL_STATUSES:
                return "terminal_status", acc.model_copy(deep=True), amb.model_copy(deep=True)

            if acc.assigned_ambulance_id is not None:
                if acc.assigned_ambulance_id == ambulance_id:
                    return "accepted", acc.model_copy(deep=True), amb.model_copy(deep=True)
                return "already_assigned", acc.model_copy(deep=True), amb.model_copy(deep=True)

            if amb.availability != AvailabilityStatus.AVAILABLE or amb.active_emergency_id is not None:
                return "ambulance_busy", acc.model_copy(deep=True), amb.model_copy(deep=True)

            now_iso = utc_now_iso()
            acc.assigned_ambulance_id = amb.ambulance_id
            acc.assigned_driver_name = amb.driver_name
            acc.assigned_vehicle_number = amb.vehicle_number
            acc.accepted_at = now_iso
            acc.updated_at = now_iso
            acc.status = EmergencyStatus.ACCEPTED
            acc.estimated_distance_km = distance_km
            acc.estimated_eta_min = eta_min

            try:
                created_dt = datetime.fromisoformat(acc.created_at.replace("Z", "+00:00"))
                now_dt = datetime.now(timezone.utc)
                acc.response_time_seconds = round((now_dt - created_dt).total_seconds(), 2)
            except Exception:
                acc.response_time_seconds = None

            acc.status_history.append(
                StatusHistoryEntry(
                    status=EmergencyStatus.ACCEPTED.value,
                    timestamp=now_iso,
                    actor=f"{amb.driver_name} ({amb.ambulance_id})",
                    note="Driver accepted emergency dispatch. Switching availability to Busy.",
                )
            )

            amb.availability = AvailabilityStatus.BUSY
            amb.active_emergency_id = emergency_id
            amb.distance_to_emergency_km = distance_km
            amb.last_location_update = now_iso

            return "accepted", acc.model_copy(deep=True), amb.model_copy(deep=True)


class FirestoreDataStore(BaseDataStore):
    """
    Production Firebase Firestore data store.
    Activated when FIREBASE_CREDENTIALS_PATH (or GOOGLE_APPLICATION_CREDENTIALS)
    is configured and firebase-admin is installed.
    Uses Firestore transactions for race-free emergency acceptance.
    """

    mode_name = "firestore"

    def __init__(self, credentials_path: Optional[str] = None, project_id: Optional[str] = None):
        self._credentials_path = credentials_path
        self._project_id = project_id
        self._db: Any = None
        self._firestore_mod: Any = None

    async def initialize(self) -> None:
        import firebase_admin
        from firebase_admin import credentials, firestore

        if not firebase_admin._apps:
            if self._credentials_path and os.path.exists(self._credentials_path):
                cred = credentials.Certificate(self._credentials_path)
                firebase_admin.initialize_app(cred, {"projectId": self._project_id} if self._project_id else None)
            else:
                firebase_admin.initialize_app()

        self._db = firestore.client()
        self._firestore_mod = firestore

        # Seed demo ambulances only if collection is empty
        amb_col = self._db.collection("ambulances")
        existing = list(amb_col.limit(1).stream())
        if not existing:
            for seed in DEMO_SEED_AMBULANCES:
                amb = AmbulanceRecord(
                    ambulance_id=seed["ambulance_id"],
                    driver_name=seed["driver_name"],
                    email=seed["email"],
                    phone=seed["phone"],
                    vehicle_number=seed["vehicle_number"],
                    availability=AvailabilityStatus.AVAILABLE,
                    latitude=seed["latitude"],
                    longitude=seed["longitude"],
                    location_source=LocationSource.SIMULATED,
                    location_label=seed["location_label"],
                    last_location_update=utc_now_iso(),
                    is_demo_account=True,
                )
                doc = amb.model_dump()
                doc["password_hash"] = hash_password(seed["password"])
                amb_col.document(amb.ambulance_id).set(doc)
        logger.info("Initialized FirestoreDataStore.")

    async def create_accident(self, record: AccidentRecord) -> AccidentRecord:
        self._db.collection("accidents").document(record.emergency_id).set(record.model_dump())
        return record

    async def get_accident(self, emergency_id: str) -> Optional[AccidentRecord]:
        snap = self._db.collection("accidents").document(emergency_id).get()
        return AccidentRecord.model_validate(snap.to_dict()) if snap.exists else None

    async def list_accidents(self) -> list[AccidentRecord]:
        docs = self._db.collection("accidents").order_by("created_at", direction="DESCENDING").stream()
        return [AccidentRecord.model_validate(d.to_dict()) for d in docs]

    async def update_accident(self, record: AccidentRecord) -> AccidentRecord:
        self._db.collection("accidents").document(record.emergency_id).set(record.model_dump())
        return record

    async def delete_accident(self, emergency_id: str) -> bool:
        ref = self._db.collection("accidents").document(emergency_id)
        snap = ref.get()
        if not snap.exists:
            return False
        ref.delete()
        return True

    async def create_ambulance(self, record: AmbulanceRecord, password_hash: str) -> AmbulanceRecord:
        doc = record.model_dump()
        doc["password_hash"] = password_hash
        self._db.collection("ambulances").document(record.ambulance_id).set(doc)
        return record

    async def get_ambulance(self, ambulance_id: str) -> Optional[AmbulanceRecord]:
        snap = self._db.collection("ambulances").document(ambulance_id).get()
        if not snap.exists:
            return None
        data = snap.to_dict()
        data.pop("password_hash", None)
        return AmbulanceRecord.model_validate(data)

    async def get_ambulance_by_email(self, email: str) -> tuple[Optional[AmbulanceRecord], Optional[str]]:
        docs = list(
            self._db.collection("ambulances")
            .where("email", "==", email.strip().lower())
            .limit(1)
            .stream()
        )
        if not docs:
            return None, None
        data = docs[0].to_dict()
        pw_hash = data.pop("password_hash", None)
        return AmbulanceRecord.model_validate(data), pw_hash

    async def list_ambulances(self) -> list[AmbulanceRecord]:
        docs = self._db.collection("ambulances").stream()
        items: list[AmbulanceRecord] = []
        for d in docs:
            data = d.to_dict()
            data.pop("password_hash", None)
            items.append(AmbulanceRecord.model_validate(data))
        items.sort(key=lambda a: a.ambulance_id)
        return items

    async def update_ambulance(self, record: AmbulanceRecord) -> AmbulanceRecord:
        self._db.collection("ambulances").document(record.ambulance_id).set(
            record.model_dump(), merge=True
        )
        return record

    async def create_user(self, record: UserRecord, password_hash: str) -> UserRecord:
        doc = record.model_dump()
        doc["password_hash"] = password_hash
        self._db.collection("users").document(record.user_id).set(doc)
        return record

    async def get_user_by_id(self, user_id: str) -> Optional[UserRecord]:
        snap = self._db.collection("users").document(user_id).get()
        if not snap.exists:
            return None
        data = snap.to_dict()
        data.pop("password_hash", None)
        return UserRecord.model_validate(data)

    async def get_user_by_email(self, email: str) -> tuple[Optional[UserRecord], Optional[str]]:
        docs = list(
            self._db.collection("users")
            .where("email", "==", email.strip().lower())
            .limit(1)
            .stream()
        )
        if not docs:
            return None, None
        data = docs[0].to_dict()
        pw_hash = data.pop("password_hash", None)
        return UserRecord.model_validate(data), pw_hash

    async def list_users(self) -> list[UserRecord]:
        docs = self._db.collection("users").stream()
        items = []
        for d in docs:
            data = d.to_dict()
            data.pop("password_hash", None)
            items.append(UserRecord.model_validate(data))
        return items

    async def update_user(self, record: UserRecord) -> UserRecord:
        self._db.collection("users").document(record.user_id).set(record.model_dump(), merge=True)
        return record

    async def update_user_password(self, email: str, password_hash: str) -> bool:
        user, _ = await self.get_user_by_email(email)
        if not user:
            return False
        self._db.collection("users").document(user.user_id).set(
            {"password_hash": password_hash}, merge=True
        )
        if user.ambulance_id:
            self._db.collection("ambulances").document(user.ambulance_id).set(
                {"password_hash": password_hash}, merge=True
            )
        return True

    async def atomic_accept_emergency(
        self,
        emergency_id: str,
        ambulance_id: str,
        distance_km: Optional[float],
        eta_min: Optional[int],
    ) -> tuple[str, Optional[AccidentRecord], Optional[AmbulanceRecord]]:
        from models.schemas import StatusHistoryEntry, TERMINAL_STATUSES

        acc_ref = self._db.collection("accidents").document(emergency_id)
        amb_ref = self._db.collection("ambulances").document(ambulance_id)
        transaction = self._db.transaction()

        @self._firestore_mod.transactional
        def _txn(txn):
            acc_snap = acc_ref.get(transaction=txn)
            if not acc_snap.exists:
                return "not_found", None, None
            amb_snap = amb_ref.get(transaction=txn)
            amb_data = amb_snap.to_dict() if amb_snap.exists else None
            if amb_data:
                amb_data.pop("password_hash", None)
            if not amb_snap.exists:
                return "ambulance_not_found", AccidentRecord.model_validate(acc_snap.to_dict()), None

            acc = AccidentRecord.model_validate(acc_snap.to_dict())
            amb = AmbulanceRecord.model_validate(amb_data)

            if acc.status in TERMINAL_STATUSES:
                return "terminal_status", acc, amb
            if acc.assigned_ambulance_id is not None:
                if acc.assigned_ambulance_id == ambulance_id:
                    return "accepted", acc, amb
                return "already_assigned", acc, amb
            if amb.availability != AvailabilityStatus.AVAILABLE or amb.active_emergency_id is not None:
                return "ambulance_busy", acc, amb

            now_iso = utc_now_iso()
            acc.assigned_ambulance_id = amb.ambulance_id
            acc.assigned_driver_name = amb.driver_name
            acc.assigned_vehicle_number = amb.vehicle_number
            acc.accepted_at = now_iso
            acc.updated_at = now_iso
            acc.status = EmergencyStatus.ACCEPTED
            acc.estimated_distance_km = distance_km
            acc.estimated_eta_min = eta_min
            acc.status_history.append(
                StatusHistoryEntry(
                    status=EmergencyStatus.ACCEPTED.value,
                    timestamp=now_iso,
                    actor=f"{amb.driver_name} ({amb.ambulance_id})",
                    note="Driver accepted emergency dispatch.",
                )
            )
            amb.availability = AvailabilityStatus.BUSY
            amb.active_emergency_id = emergency_id
            amb.distance_to_emergency_km = distance_km
            amb.last_location_update = now_iso

            txn.set(acc_ref, acc.model_dump())
            txn.set(amb_ref, amb.model_dump(), merge=True)
            return "accepted", acc, amb

        return _txn(transaction)


_store_instance: Optional[BaseDataStore] = None


def get_store() -> BaseDataStore:
    global _store_instance
    if _store_instance is None:
        storage_mode = os.getenv("STORAGE_MODE", "auto").lower()
        cred_path = os.getenv("FIREBASE_CREDENTIALS_PATH") or os.getenv("GOOGLE_APPLICATION_CREDENTIALS")
        project_id = os.getenv("FIREBASE_PROJECT_ID")

        if storage_mode in ("firestore", "auto") and cred_path and os.path.exists(cred_path):
            try:
                import firebase_admin  # noqa: F401
                _store_instance = FirestoreDataStore(cred_path, project_id)
                logger.info("Using FirestoreDataStore (%s).", cred_path)
                return _store_instance
            except Exception as exc:
                logger.warning("Falling back to InMemoryDataStore (Firestore unavailable: %s).", exc)

        _store_instance = InMemoryDataStore()
    return _store_instance
