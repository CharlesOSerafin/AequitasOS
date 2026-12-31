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
go with little history or after time away are judgment calls.
"""
from datetime import date
from typing import NamedTuple, Optional

from app.models.user import User
from app.usual import ENOUGH, Lift, exercise_key, weight_for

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
        "strength", "Heavy. Stop each set with 2 reps left, and rest 2 to 3 minutes after the big lifts.",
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

NO_WEIGHT = "Where there's no weight, start light with 5 reps to spare and log it."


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
    if lift.count is None:
        # Typed by the user.
        return 1
    share = LITTLE_HISTORY if lift.count < ENOUGH else 1
    away = (day - lift.last).days if lift.last else 0
    return min(share, next((s for days, s in AWAY if away > days), 1))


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
                spare=plan.spare + LIGHT_SPARE * light + (role == "fast") * 2,
            )
        found += [{"exercise": exercise, "reps": reps, "weight_kg": weight}] * count
    return found


def describe(slot: str, stage: Optional[str], sets: list[dict]) -> tuple[str, str, str]:
    """The text, the reason and its source for one of the app's lifts."""
    plan, name, light = STAGES[stage or "strength"], slot[-6:], slot.startswith("light")
    lines = [
        "Two sets of each, well short of your limit. Stop with 4 reps left." if light else plan.detail
    ]
    if "quick" not in slot:
        lines.append(FINISH[name])
    if any(s["weight_kg"] is None and s["exercise"] != JUMP for s in sets):
        lines.append(NO_WEIGHT)
    return " ".join(lines), LIGHT_WHY if light else plan.why, LIGHT_SOURCE if light else plan.source
