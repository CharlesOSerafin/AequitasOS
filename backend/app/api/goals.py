from typing import List

from fastapi import APIRouter, Depends, HTTPException, status # type: ignore
from sqlalchemy import func # type: ignore
from sqlalchemy.orm import Session # type: ignore

from app.db.session import SessionLocal
from app.models.goal import Goal
from app.models.user import User
from app.models.workout import Workout
from app.schemas.goal import GoalCreate, GoalRead, GoalUpdate
from app.security.dependencies import get_current_user

router = APIRouter(prefix="/goals", tags=["goals"])

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def calculate_progress(db: Session, goal: Goal) -> float:
    """Sum the user's workouts since the goal's start for an auto-tracked goal."""
    if goal.goal_type == "distance":
        measure = func.coalesce(Workout.distance_meters, 0)
    elif goal.goal_type == "time":
        measure = Workout.duration_minutes
    elif goal.goal_type == "load":
        # Same formula the dashboard uses: duration x RPE (RPE defaults to 1).
        measure = Workout.duration_minutes * func.coalesce(Workout.intensity_rpe, 1)
    else:
        return goal.current_value or 0

    query = db.query(func.coalesce(func.sum(measure), 0)).filter(
        Workout.user_id == goal.user_id
    )

    start = goal.start_date or goal.created_at
    if start is not None:
        query = query.filter(Workout.created_at >= start)

    if goal.workout_type:
        query = query.filter(Workout.workout_type == goal.workout_type)

    return float(query.scalar() or 0)


def to_read(db: Session, goal: Goal) -> GoalRead:
    result = GoalRead.model_validate(goal)
    if goal.tracking == "auto":
        result.current_value = calculate_progress(db, goal)
    else:
        result.current_value = goal.current_value or 0
    return result


def get_owned_goal(db: Session, goal_id: int, user: User) -> Goal:
    goal = db.query(Goal).filter(
        Goal.id == goal_id,
        Goal.user_id == user.id
    ).first()

    if goal is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Goal not found"
        )

    return goal


@router.post("/", response_model=GoalRead, status_code=status.HTTP_201_CREATED)
def create_goal(
    goal_data: GoalCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    goal = Goal(
        user_id=current_user.id,
        goal_type=goal_data.goal_type,
        title=goal_data.title,
        target_value=goal_data.target_value,
        current_value=goal_data.current_value,
        unit=goal_data.unit,
        tracking=goal_data.tracking,
        workout_type=goal_data.workout_type,
        start_date=goal_data.start_date,
    )

    db.add(goal)
    db.commit()
    db.refresh(goal)

    return to_read(db, goal)

@router.get("/", response_model=List[GoalRead])
def get_goals(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    goals = db.query(Goal).filter(
        Goal.user_id == current_user.id
    ).order_by(Goal.created_at.desc()).all()

    return [to_read(db, goal) for goal in goals]

@router.patch("/{goal_id}", response_model=GoalRead)
def update_goal(
    goal_id: int,
    goal_data: GoalUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    goal = get_owned_goal(db, goal_id, current_user)
    changes = goal_data.model_dump(exclude_unset=True)

    if goal.tracking == "auto":
        if "current_value" in changes:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Progress on this goal comes from your workouts and can't be set by hand"
            )
        if "unit" in changes:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="The unit of an auto-tracked goal can't be changed"
            )

    for field in ("title", "target_value", "current_value", "unit"):
        if field in changes and changes[field] is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"{field} can't be empty"
            )

    if "workout_type" in changes and not changes["workout_type"]:
        changes["workout_type"] = None

    for field, value in changes.items():
        setattr(goal, field, value)

    db.commit()
    db.refresh(goal)

    return to_read(db, goal)

@router.delete("/{goal_id}")
def delete_goal(
    goal_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    goal = get_owned_goal(db, goal_id, current_user)

    db.delete(goal)
    db.commit()

    return {"message": "Goal deleted"}
