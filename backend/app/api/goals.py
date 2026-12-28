from typing import List

from fastapi import APIRouter, Depends, HTTPException, status # type: ignore
from sqlalchemy import and_, case, func, or_ # type: ignore
from sqlalchemy.orm import Session # type: ignore

from app.db.session import get_db
from app.models.goal import Goal
from app.models.user import User
from app.models.workout import Workout
from app.schemas.goal import GoalCreate, GoalRead, GoalUpdate
from app.schemas.common import RowId
from app.security.dependencies import get_current_user

router = APIRouter(prefix="/goals", tags=["goals"])


# What each kind of auto-tracked goal adds up. Load is the same formula the
# dashboard uses: duration x RPE (the typed RPE, else the estimate, else 1).
MEASURE = case(
    (Goal.goal_type == "distance", Workout.distance_meters),
    (Goal.goal_type == "time", Workout.duration_minutes),
    (Goal.goal_type == "load", Workout.duration_minutes * func.coalesce(Workout.intensity_rpe, Workout.estimated_rpe, 1)),
)


def read_goals(db: Session, *filters) -> List[GoalRead]:
    """Load goals with their progress in one query, newest first.

    Each auto-tracked goal is joined to its owner's matching workouts since
    the goal's start, and the database adds them up.
    """
    rows = db.query(Goal, func.coalesce(func.sum(MEASURE), 0)).outerjoin(
        Workout,
        and_(
            Goal.tracking == "auto",
            Workout.user_id == Goal.user_id,
            Workout.workout_date >= func.coalesce(Goal.start_date, func.date(Goal.created_at)),
            or_(Goal.workout_type.is_(None), Workout.workout_type == Goal.workout_type),
        ),
    ).filter(*filters).group_by(Goal.id).order_by(Goal.created_at.desc()).all()

    goals = []
    for goal, total in rows:
        result = GoalRead.model_validate(goal)
        result.current_value = total if goal.tracking == "auto" else goal.current_value or 0
        goals.append(result)
    return goals


def get_owned_goal(db: Session, goal_id: RowId, user: User) -> Goal:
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

    return read_goals(db, Goal.id == goal.id)[0]

@router.get("/", response_model=List[GoalRead])
def get_goals(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    return read_goals(db, Goal.user_id == current_user.id)

@router.patch("/{goal_id}", response_model=GoalRead)
def update_goal(
    goal_id: RowId,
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
                status_code=422,
                detail=f"{field} can't be empty"
            )

    if "workout_type" in changes and not changes["workout_type"]:
        changes["workout_type"] = None

    for field, value in changes.items():
        setattr(goal, field, value)

    db.commit()
    db.refresh(goal)

    return read_goals(db, Goal.id == goal.id)[0]

@router.delete("/{goal_id}")
def delete_goal(
    goal_id: RowId,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    goal = get_owned_goal(db, goal_id, current_user)

    db.delete(goal)
    db.commit()

    return {"message": "Goal deleted"}
