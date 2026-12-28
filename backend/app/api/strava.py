from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException # type: ignore
from sqlalchemy.orm import Session # type: ignore

from app import strava
from app.db.session import get_db
from app.models.user import User
from app.schemas.strava import (
    OtherWorkout,
    StravaFile,
    StravaImport,
    StravaImported,
    StravaItem,
    StravaReview,
)
from app.security.dependencies import get_current_user

router = APIRouter(prefix="/strava", tags=["strava"])


def read_file(data: StravaFile) -> strava.ActivityList:
    try:
        return strava.read_activities(data.activities_csv, ZoneInfo(data.time_zone))
    except strava.StravaError as error:
        raise HTTPException(400, str(error))


@router.post("/preview", response_model=StravaReview)
def preview(
    data: StravaFile,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """What importing the file would do. Saves nothing."""
    found = read_file(data)
    return StravaReview(
        items=[
            StravaItem(
                activity_id=item.activity.id,
                status=item.status,
                reasons=item.reasons,
                name=item.activity.name,
                workout_type=item.activity.workout_type,
                workout_date=item.activity.day,
                duration_minutes=item.activity.minutes,
                distance_meters=item.activity.meters,
                workout=item.workout and OtherWorkout.model_validate(item.workout),
            )
            for item in strava.review(db, current_user.id, found.activities)
        ],
        left_out=found.left_out,
        unreadable=found.unreadable,
    )

@router.post("/import", response_model=StravaImported)
def import_file(
    data: StravaImport,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Add the chosen activities. The file itself isn't kept."""
    found = read_file(data)
    added = strava.import_activities(
        db, current_user.id, found.activities, set(data.activity_ids)
    )
    db.commit()
    return StravaImported(added=added)
