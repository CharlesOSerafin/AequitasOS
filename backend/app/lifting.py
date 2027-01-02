"""The app's own lifts, from what is published about how rowers lift.

- What to lift: coaches of competitive rowers rate the clean and the squat as the
  most important lifts, and most lift two or three times a week
  (https://core.ac.uk/download/42583529.pdf). Leg strength and the prone bench
  pull go with a faster 2,000 m, r = -0.69 and -0.68 in elite rowers
  (https://openrepository.aut.ac.nz/handle/10292/4599). A push in every session
  makes up for all the pulling, as at Virginia
  (https://training-conditioning.com/article/row-your-boat/). Trap bar deadlifts,
  Romanian deadlifts and rows are in Ohio State's program
  (https://training-conditioning.com/article/strong-strokes).
- How much: 2 to 6 sets of 4 to 12 reps
  (https://link.springer.com/article/10.2165/11588540-000000000-00000).
- Over the season: strength first, then power, at Virginia. Going from more reps
  to fewer, 12 to 6 over 12 weeks, raised leg strength in rowers
  (https://core.ac.uk/download/41536808.pdf).
- Near races one or two short sessions hold strength. After 10 weeks of lifting,
  varsity rowers kept theirs for 6 weeks that way
  (https://scilit.com/publications/8ead33afb22fd3c5d98fbf7019db0799).

Sources disagree on the reps. One study of young rowers got more rowing from sets
of 30 (https://pmc.ncbi.nlm.nih.gov/articles/PMC7396593), and coaches mostly go
heavy. This goes with heavy, because the rowing itself trains endurance.

The exact sets and reps, the four weeks for each stage, and how much lighter to
go with little history or after time away are judgment calls. So are the size of
a step up in weight, and backing off after reps were missed twice in a row.
"""
from datetime import date
from typing import NamedTuple, Optional

from app.models.user import User
from app.models.workout import Workout
from app.usual import ENOUGH, Lift, exercise_key, plate_kg, typed_numbers, weight_for

STAGE_WEEKS = 4


class Stage(NamedTuple):
    title: str
    detail: str
    why: str
    source: str
    # Sets and reps by role, and the reps to leave on top of a usual set.
    main: tuple[int, int]
    fast: tuple[int, int]
    support: tuple[int, int]
    spare: int


STAGES = {
    "build": Stage(
        "build", "A weight you control. Stop each set with 3 reps left.",
        "Rowers build with more reps first, then go heavier. A review of rowing studies "
        "suggests 2 to 6 sets of 4 to 12 reps.",
        "https://link.springer.com/article/10.2165/11588540-000000000-00000",
        main=(3, 8), fast=(3, 5), support=(3, 10), spare=1,
    ),
    "strength": Stage(
        "strength", "Heavy. Stop each set with 2 reps left. Rest 2 to 3 minutes after the big lifts.",
        "Leg strength and the bench pull go with a faster 2k in elite rowers.",
        "https://openrepository.aut.ac.nz/handle/10292/4599",
        main=(4, 5), fast=(3, 3), support=(2, 8), spare=0,
    ),
    "power": Stage(
        "power", "Lift as fast as you can with good form. End a set before it slows down.",
        "College programs turn strength into power as racing gets closer.",
        "https://training-conditioning.com/article/row-your-boat/",
        main=(3, 3), fast=(4, 2), support=(2, 6), spare=3,
    ),
}
ORDER = ("build", "strength", "power")

LIGHT_WHY = (
    "Two sets keep your strength when the week is easy or the rowing is hard. "
    "Varsity rowers held theirs for 6 weeks on one or two sessions a week."
)
LIGHT_SOURCE = "https://scilit.com/publications/8ead33afb22fd3c5d98fbf7019db0799"
LIGHT_SETS = 2
LIGHT_SPARE = 2

CLEAN, JUMP = "Power clean", "Box jump"
# What each lift is made of, in order. The plank is timed, so only the text has it.
LIFTS = {
    "lift_a": (
        (CLEAN, "fast"), ("Back squat", "main"), ("Bench pull", "main"),
        ("Romanian deadlift", "support"),
    ),
    "lift_b": (
        ("Trap bar deadlift", "main"), ("Bench press", "main"), ("One-arm row", "support"),
        ("Split squat", "support"),
    ),
}
# Part of the planned time, like the rest between sets.
WARM_UP = (
    "Warm up for 8 minutes: 5 easy on the erg, then 5 reps at half weight and 3 at three quarters."
)
COOL_DOWN = "End with 3 easy minutes."
FINISH = {
    "lift_a": "Finish with a plank, 3 x 45 seconds.",
    "lift_b": "Do the row and the split squat on each side.",
}

# Other names for the same lift, so its history counts.
ALIASES = {
    CLEAN: ("clean", "hang clean", "hang power clean"),
    "Back squat": ("squat", "barbell squat", "barbell back squat"),
    "Bench pull": ("prone bench pull", "barbell bench pull", "seal row"),
    "Romanian deadlift": ("rdl", "barbell romanian deadlift", "barbell rdl"),
    "Trap bar deadlift": ("trap-bar deadlift", "hex bar deadlift"),
    "Bench press": ("bench", "barbell bench press"),
    "One-arm row": (
        "one-arm dumbbell row", "single-arm row", "single-arm dumbbell row", "dumbbell row",
    ),
    "Split squat": ("dumbbell split squat", "bulgarian split squat"),
}

# Start lighter with this few workouts to go by, or after this many days away.
LITTLE_HISTORY = 0.9
AWAY = ((42, 0.8), (21, 0.9))

NO_WEIGHT = "No weight shown? Start light, with 5 reps to spare."


def is_lift(slot: str) -> bool:
    return slot.endswith(tuple(LIFTS))


def stage_of(user: User, week: date, kind: str, has_event: bool) -> str:
    """What the lifts of a week are for."""
    if has_event or kind in ("taper", "race"):
        return "power"
    if kind in ("return", "recover") or not user.plan_start or week < user.plan_start:
        return "build"
    return ORDER[(week - user.plan_start).days // 7 // STAGE_WEEKS % len(ORDER)]


def find(lifts: dict[str, Lift], exercise: str) -> Optional[Lift]:
    """What the user usually does for one of the app's exercises, under any name."""
    for name in (exercise, *ALIASES.get(exercise, ())):
        if exercise_key(name) in lifts:
            return lifts[exercise_key(name)]
    return None


def start_share(lift: Lift, day: date) -> float:
    """How much of the usual weight to start with."""
    # The user typed or agreed to a weight without a count.
    share = LITTLE_HISTORY if lift.count is not None and lift.count < ENOUGH else 1
    away = (day - lift.last).days if lift.last else 0
    return min(share, next((s for days, s in AWAY if away > days), 1))


def _spare(plan: Stage, role: str) -> int:
    """How many more reps than usual to leave. Fast lifts stay lighter."""
    return plan.spare + (role == "fast") * 2


def sets_for(
    slot: str, stage: Optional[str], lifts: dict[str, Lift], unit: str, day: date,
) -> list[dict]:
    """The sets of one of the app's lifts, with weights where they're known."""
    if not is_lift(slot):
        return []
    plan = STAGES[stage or "strength"]
    name, light = slot[-6:], slot.startswith("light")
    exercises = LIFTS[name]
    if "quick" in slot:
        # The two that matter most.
        exercises = [one for one in exercises if one[1] == "main"]
    found = []
    for exercise, role in exercises:
        lift = find(lifts, exercise)
        if exercise == CLEAN and lift is None:
            # Cleans take coaching first, so nobody gets them out of nowhere.
            exercise = JUMP
        count, reps = getattr(plan, role)
        if light or "quick" in slot:
            count = min(count, LIGHT_SETS if light else 3)
        weight = None
        if lift:
            weight = weight_for(
                lift, reps, unit, share=start_share(lift, day),
                spare=_spare(plan, role) + LIGHT_SPARE * light,
            )
        found += [{"exercise": exercise, "reps": reps, "weight_kg": weight}] * count
    return found


def describe(slot: str, stage: Optional[str], sets: list[dict]) -> tuple[str, str, str]:
    """The text, the reason and its source for one of the app's lifts."""
    plan, name, light = STAGES[stage or "strength"], slot[-6:], slot.startswith("light")
    lines = [
        WARM_UP,
        "Two sets of each, well short of your limit. Stop with 4 reps left." if light else plan.detail
    ]
    if "quick" not in slot:
        lines.append(FINISH[name])
    lines.append(COOL_DOWN)
    if any(s["weight_kg"] is None and s["exercise"] != JUMP for s in sets):
        lines.append(NO_WEIGHT)
    return " ".join(lines), LIGHT_WHY if light else plan.why, LIGHT_SOURCE if light else plan.source


class Done(NamedTuple):
    """One of the app's lifts, and the workout that did it."""
    workout: Workout
    slot: str
    stage: Optional[str]


class Step(NamedTuple):
    exercise: str
    workout_id: int
    # up after every rep was made, down after reps were missed twice in a row.
    direction: str
    from_kg: float
    to_kg: float
    reps: int


# How long after a lift to still ask, and how hard it may have been to go up.
ASK_DAYS = 7
MOST_RPE = 8
# 2 to 10% at a time is what the guideline says, more for the big muscles:
# https://pubmed.ncbi.nlm.nih.gov/19204579/
BACK_OFF = 0.95
BIG = ("Back squat", "Trap bar deadlift", "Romanian deadlift")
MOST_STEP = 0.1


def _names(exercise: str) -> set[str]:
    return {exercise_key(name) for name in (exercise, *ALIASES.get(exercise, ()))}


def _outcome(done: Done, exercise: str, role: str) -> Optional[tuple[str, float]]:
    """Whether every rep was made, reps were missed or neither, and the weight."""
    if done.slot.startswith("light") or "quick" in done.slot and role != "main":
        return None
    sets = [s for s in done.workout.sets if s.weight_kg and exercise_key(s.exercise) in _names(exercise)]
    if not sets:
        return None
    count, reps = getattr(STAGES[done.stage or "strength"], role)
    if "quick" in done.slot:
        count = min(count, 3)
    # Lighter ones may have been to warm up.
    top = max(s.weight_kg for s in sets)
    at_top = [s for s in sets if s.weight_kg == top]
    if any(s.reps < reps for s in at_top):
        return "missed", top
    made = len(at_top) >= count and (done.workout.intensity_rpe or 0) <= MOST_RPE
    return "made" if made else "held", top


def _step_up(exercise: str, weight: float, unit: str) -> float:
    plate = plate_kg(unit)
    step = plate * 2 if exercise in BIG else plate
    return round(weight + (step if step <= weight * MOST_STEP else plate), 3)


def find_steps(user: User, history: list[Done], lifts: dict[str, Lift], day: date) -> list[Step]:
    """Changes in weight to offer after the last lift. `history` is newest first."""
    if not history or not 0 <= (day - history[0].workout.workout_date).days <= ASK_DAYS:
        return []
    last = history[0]
    # Fast lifts stay well under what the user could do, so they say nothing.
    if last.stage == "power" or last.slot not in LIFTS and "quick" not in last.slot:
        return []
    found = []
    for exercise, role in LIFTS[last.slot[-6:]]:
        now = _outcome(last, exercise, role)
        answered = typed_numbers(user).get(f"step:{exercise_key(exercise)}", {})
        if now is None or now[0] == "held" or answered.get("workout_id") == last.workout.id:
            continue
        outcome, weight = now
        plan = STAGES[last.stage or "strength"]
        reps = getattr(plan, role)[1]
        if outcome == "made":
            direction, new = "up", _step_up(exercise, weight, user.weight_unit or "kg")
        else:
            before = next(
                (o for d in history[1:] if (o := _outcome(d, exercise, role)) is not None), None
            )
            if before is None or before[0] != "missed":
                continue
            plate = plate_kg(user.weight_unit or "kg")
            new = round(max(min(round(weight * BACK_OFF / plate) * plate, weight - plate), plate), 3)
            direction = "down"
        lift = find(lifts, exercise)
        planned = lift and weight_for(
            lift, reps, user.weight_unit or "kg", spare=_spare(plan, role), share=start_share(lift, day)
        )
        # Only if it changes what comes next.
        if planned and (new <= planned if direction == "up" else new >= planned):
            continue
        found.append(Step(exercise, last.workout.id, direction, weight, new, reps))
    return found


def take_step(user: User, step: Step, stage: Optional[str], accept: bool, day: date) -> None:
    """Remember the answer, and make the new weight the usual one if it's yes."""
    numbers = dict(typed_numbers(user))
    key = exercise_key(step.exercise)
    numbers[f"step:{key}"] = {"workout_id": step.workout_id}
    if accept:
        # Saved under the app's own name, which is looked up first.
        role = next(r for one in LIFTS.values() for name, r in one if name == step.exercise)
        numbers[f"lift:{key}"] = {
            "exercise": step.exercise, "weight_kg": step.to_kg,
            # The reps it could be done for, so that the next plan asks for it.
            "reps": step.reps + _spare(STAGES[stage or "strength"], role),
            "day": day.isoformat(),
        }
    user.usual_numbers = numbers
