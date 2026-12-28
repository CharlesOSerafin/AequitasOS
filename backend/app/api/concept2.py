from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException # type: ignore
from sqlalchemy.orm import Session # type: ignore

from app import concept2
from app.core.config import CONCEPT2_ALLOW_SENDING
from app.db.session import get_db
from app.models.concept2 import Concept2Connection
from app.models.user import User
from app.schemas.concept2 import Concept2Connect, Concept2Settings, Concept2Status
from app.security.dependencies import get_current_user

router = APIRouter(prefix="/concept2", tags=["concept2"])


def find_connection(db: Session, user: User):
    return db.query(Concept2Connection).filter(Concept2Connection.user_id == user.id)


def read_status(connection, changed: bool = False) -> Concept2Status:
    if connection is None:
        return Concept2Status(connected=False, sending_allowed=CONCEPT2_ALLOW_SENDING)
    return Concept2Status(
        connected=True,
        sending_allowed=CONCEPT2_ALLOW_SENDING,
        weight_class=connection.weight_class,
        last_synced_at=connection.last_synced_at,
        error=connection.last_error,
        changed=changed,
    )


def require_connection(connection):
    if connection is None:
        raise HTTPException(404, "Concept2 isn't connected")
    return connection


@router.get("/", response_model=Concept2Status)
def get_status(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    return read_status(find_connection(db, current_user).first())

@router.put("/", response_model=Concept2Status)
def connect(
    data: Concept2Connect,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Save a token and do the first sync. A token that fails isn't kept."""
    connection = find_connection(db, current_user).with_for_update().first()
    if connection is None:
        connection = Concept2Connection(user_id=current_user.id)
        db.add(connection)
    connection.token = data.token
    connection.start_date = data.start_date
    connection.last_synced_at = None

    started = datetime.now(timezone.utc)
    try:
        with concept2.open_client(data.token) as client:
            rows = concept2.fetch_rows(client, connection)
    except concept2.Concept2Error as error:
        db.rollback()
        # Not a 401, which would mean the user's own login had ended.
        raise HTTPException(400, str(error))

    changed = concept2.import_rows(db, connection, rows)
    connection.last_synced_at = started
    connection.last_error = None
    db.commit()
    return read_status(connection, changed)

@router.patch("/", response_model=Concept2Status)
def update_settings(
    data: Concept2Settings,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    connection = require_connection(find_connection(db, current_user).first())
    connection.weight_class = data.weight_class
    db.commit()
    return read_status(connection)

@router.post("/sync", response_model=Concept2Status)
def sync_now(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    connection = find_connection(db, current_user).with_for_update(skip_locked=True).first()
    if connection is None:
        # Either not connected, or another device is syncing right now.
        return read_status(require_connection(find_connection(db, current_user).first()))
    return read_status(connection, concept2.sync(db, connection))

@router.delete("/", response_model=Concept2Status)
def disconnect(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Forget the token. Workouts stay, and so does the list of rows already
    seen, so connecting again doesn't add them twice."""
    find_connection(db, current_user).delete()
    db.commit()
    return read_status(None)
