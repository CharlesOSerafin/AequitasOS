from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException # type: ignore
from sqlalchemy.orm import Session # type: ignore

from app import garmin
from app.db.session import get_db
from app.models.garmin import GarminConnection
from app.models.user import User
from app.schemas.garmin import GarminConnect, GarminStatus
from app.security.dependencies import get_current_user

router = APIRouter(prefix="/garmin", tags=["garmin"])


def find_connection(db: Session, user: User):
    return db.query(GarminConnection).filter(GarminConnection.user_id == user.id)


def read_status(connection, changed: bool = False) -> GarminStatus:
    if connection is None:
        return GarminStatus(connected=False)
    return GarminStatus(
        connected=True,
        last_synced_at=connection.last_synced_at,
        error=connection.last_error,
        changed=changed,
    )


@router.get("/", response_model=GarminStatus)
def get_status(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    return read_status(find_connection(db, current_user).first())

@router.put("/", response_model=GarminStatus)
def connect(
    data: GarminConnect,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Save a key and do the first sync. A key that fails isn't kept."""
    connection = find_connection(db, current_user).with_for_update().first()
    if connection is None:
        connection = GarminConnection(user_id=current_user.id)
        db.add(connection)
    connection.api_key = data.api_key
    connection.start_date = data.start_date
    connection.last_synced_at = None

    started = datetime.now(timezone.utc)
    try:
        with garmin.open_client() as client:
            activities = garmin.fetch_activities(client, connection)
            resting_heart_rate = garmin.fetch_resting_heart_rate(client, connection)
    except garmin.GarminError as error:
        db.rollback()
        # Not a 401, which would mean the user's own login had ended.
        raise HTTPException(400, str(error))

    changed = garmin.import_activities(
        db, connection, activities, resting_heart_rate
    )
    connection.last_synced_at = started
    connection.last_error = None
    db.commit()
    return read_status(connection, changed)

@router.post("/sync", response_model=GarminStatus)
def sync_now(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    connection = find_connection(db, current_user).with_for_update(skip_locked=True).first()
    if connection is None:
        # Either not connected, or another device is syncing right now.
        connection = find_connection(db, current_user).first()
        if connection is None:
            raise HTTPException(404, "Garmin isn't connected")
        return read_status(connection)
    return read_status(connection, garmin.sync(db, connection))

@router.delete("/", response_model=GarminStatus)
def disconnect(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Forget the key. Workouts stay, and so does the list of activities
    already seen, so connecting again doesn't add them twice."""
    find_connection(db, current_user).delete()
    db.commit()
    return read_status(None)
