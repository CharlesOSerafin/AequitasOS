"""Looks back at a week, and says whether the user's usual week should change.

The plan takes its load from the hours in a usual week. Without this they'd stay
as the user first typed them, whatever they really do.

- One step at a time, about 5% and at least half an hour. Up only after a hard
  or medium week that was done and felt fine, because an easy week is meant to
  feel easy. So it can go up every other week at most.
- Down when the week felt too hard, or when much less than planned was done two
  weeks in a row. One week like that says little, and workouts can be missing
  from the log.
- Never after a week with time off, a race or a taper, or one that was only
  partly planned.

All of these numbers are judgment calls. Nothing changes without a yes.
"""
from typing import NamedTuple, Optional

# The share of the planned load that counts as having done the week, and below
# which much of it is missing.
DONE, LITTLE = 0.9, 0.75
# Days that felt rough, or how far above the plan the average effort was, for a
# week that was too hard.
ROUGH_DAYS = 2
TOO_HARD, FINE = 1.0, 0.5
# Fewer rated workouts than this say nothing about a week.
RATED = 2

STEP = 0.05
SMALLEST_STEP = 0.5
LEAST_HOURS, MOST_HOURS = 1, 40


class Week(NamedTuple):
    """How a week went."""
    kind: str
    # Minutes times RPE.
    planned_load: float
    done_load: float
    good: int
    rough: int
    # How far the user's own RPEs were from the planned ones on average. None
    # with too few of them.
    effort: Optional[float]
    # Why it says nothing about a usual week: off, special or part.
    odd: Optional[str] = None

    @property
    def share(self) -> float:
        return self.done_load / self.planned_load if self.planned_load else 1


def felt_hard(week: Week) -> bool:
    if week.rough >= ROUGH_DAYS and week.rough > week.good:
        return True
    return week.effort is not None and week.effort >= TOO_HARD


def felt_fine(week: Week) -> bool:
    """Needs a sign of it. Silence isn't one."""
    if week.rough > 1 or week.effort is not None and week.effort > FINE:
        return False
    return week.effort is not None or week.good > week.rough


def next_hours(hours: float, up: bool, most: Optional[float]) -> float:
    size = max(round(hours * STEP / SMALLEST_STEP) * SMALLEST_STEP, SMALLEST_STEP)
    if up:
        # Someone over their own limit already isn't brought down by going up.
        return max(min(hours + size, most or MOST_HOURS, MOST_HOURS), hours)
    return min(max(hours - size, LEAST_HOURS), hours)


def judge(
    week: Week, before: Optional[Week], hours: float, most: Optional[float]
) -> tuple[str, float]:
    """The reason, and the hours that a usual week should have from now on."""
    if week.odd:
        return week.odd, hours
    if felt_hard(week):
        # Hard on a week that was hardly done is about something else.
        if week.share < LITTLE:
            return "hard_short", hours
        return "hard", next_hours(hours, False, most)
    if week.share < LITTLE:
        if before and not before.odd and before.share < LITTLE:
            return "less_again", next_hours(hours, False, most)
        return "less", hours
    if week.share < DONE:
        return "close", hours
    if week.kind not in ("hard", "medium"):
        return "easy", hours
    if not felt_fine(week):
        return "unknown", hours
    new = next_hours(hours, True, most)
    return ("fine" if new > hours else "limit"), new
