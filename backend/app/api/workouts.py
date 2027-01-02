from datetime import datetime, timezone
from typing import List

from fastapi import APIRouter, Depends, HTTPException, status # type: ignore
from sqlalchemy.orm import Session, selectinload # type: ignore

from app.concept2 import can_send
from app.db.session import get_db
from app.effort import refresh_estimates
from app.retarget import update_paces
from app.models.lifting_set import LiftingSet
from app.models.user import User
from app.models.workout import Workout
from app.schemas.common import RowId
from app.schemas.workout import EstimateAnswer, WorkoutCreate, WorkoutRead
from app.security.dependencies import get_current_user

router = APIRouter(prefix="/workouts", tags=["workouts"])


def build_sets(workout_data: WorkoutCreate) -> List[LiftingSet]:
    return [
        LiftingSet(position=position, **data.model_dump())
        for position, data in enumerate(workout_data.sets or [])
    ]


@router.post("/", response_model=WorkoutRead)
def create_workout(
    workout_data: WorkoutCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    workout = Workout(
        user_id=current_user.id,
        workout_type=workout_data.workout_type,
        duration_minutes=workout_data.duration_minutes,
        distance_meters=workout_data.distance_meters,
        intensity_rpe=workout_data.intensity_rpe,
        notes=workout_data.notes,
        workout_date=workout_data.workout_date or datetime.now(timezone.utc).date(),
        sets=build_sets(workout_data),
    )

    if workout_data.send_to_concept2 and can_send(workout):
        workout.concept2_status = "queued"

    db.add(workout)
    refresh_estimates(db, current_user.id)
    update_paces(db, current_user)
    db.commit()
    db.refresh(workout)

    return workout

@router.get("/", response_model=List[WorkoutRead])
def get_workouts(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    return db.query(Workout).options(selectinload(Workout.sets)).filter(
        Workout.user_id == current_user.id
    ).order_by(
        Workout.workout_date.desc(), Workout.created_at.desc(), Workout.id.desc()
    ).all()

@router.put("/{workout_id}", response_model=WorkoutRead)
def update_workout(
    workout_id: RowId,
    workout_data: WorkoutCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    workout = db.query(Workout).filter(
        Workout.id == workout_id,
        Workout.user_id == current_user.id
    ).first()

    if workout is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workout not found"
        )

    if workout_data.intensity_rpe or workout_data.workout_type != workout.workout_type:
        workout.estimate_answer = None  # It was about an estimate that's gone.
    workout.workout_type = workout_data.workout_type
    workout.duration_minutes = workout_data.duration_minutes
    workout.distance_meters = workout_data.distance_meters
    workout.intensity_rpe = workout_data.intensity_rpe
    workout.notes = workout_data.notes
    if workout_data.workout_date is not None:
        workout.workout_date = workout_data.workout_date
    if workout_data.sets is not None or workout.workout_type != "lifting":
        workout.sets = build_sets(workout_data)
    if workout.concept2_status == "queued" and not can_send(workout):
        workout.concept2_status = None

    refresh_estimates(db, current_user.id)
    update_paces(db, current_user)
    db.commit()
    db.refresh(workout)

    return workout

@router.put("/{workout_id}/estimate-answer", response_model=WorkoutRead)
def answer_estimate(
    workout_id: RowId,
    data: EstimateAnswer,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Say whether a workout felt easier or harder than its estimated RPE."""
    workout = db.query(Workout).filter(
        Workout.id == workout_id,
        Workout.user_id == current_user.id
    ).first()
    if workout is None:
        raise HTTPException(404, "Workout not found")
    if workout.estimated_rpe is None:
        raise HTTPException(400, "This workout has no estimated RPE")

    workout.estimate_answer = data.answer
    refresh_estimates(db, current_user.id)
    update_paces(db, current_user)
    db.commit()
    db.refresh(workout)
    return workout

@router.delete("/{workout_id}")
def delete_workout(
    workout_id: RowId,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    workout = db.query(Workout).filter(
        Workout.id == workout_id,
        Workout.user_id == current_user.id
    ).first()

    if workout is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workout not found"
        )

    db.delete(workout)
    refresh_estimates(db, current_user.id)
    update_paces(db, current_user)
    db.commit()

    return {"message": "Workout deleted"}