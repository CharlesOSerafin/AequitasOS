"""Proposes a week of workouts around the team's practices.

Fixed rules pick everything, so the same data always gives the same week:

- Weeks go easy, hard, easy, medium. Each gets a target load, which is minutes
  times RPE, as a share of the user's usual week.
- Team practices come first and count toward the load and the most hours the
  user wants. The app only fills what's left.
- Hard sessions go on days with no other hard one on either side.
- Which hard rows those are changes from one four week pattern to the next, in a
  fixed order. One that's too long or hard for the week gives way to a usual one.
- Lifts are two a week, counting the team's, with a day between. The one on or
  right before a hard day is light. See app/lifting.py for what's in them.
- Easy sessions fill the rest, and one day stays free.
- A main event gets race practice in the month before it, a taper over the last
  two weeks, and an easy week after. A secondary one gets three lighter days.
  One for fun changes nothing but its own day.

Sources:
- At most two hard sessions a week, spaced apart:
  https://pmc.ncbi.nlm.nih.gov/articles/PMC12423243
- Most minutes easy: https://pmc.ncbi.nlm.nih.gov/articles/PMC12568352
- Lifting each muscle group twice a week, near 80% of the maximum:
  https://acsm.org/resistance-training-guidelines-update-2026/
- A run at most 10% longer than the longest of the past 30 days:
  https://pmc.ncbi.nlm.nih.gov/articles/PMC12421110
- Easing back in after two weeks off:
  https://dxpprod.nsca.com/contentassets/202023e9d6c440dab582d9d87c0f3729/cscca_and_nsca_joint_consensus_guidelines_for.1.pdf
- A taper that cuts 41 to 60% of the volume over 8 to 14 days, and keeps the
  intensity and the number of sessions: https://pmc.ncbi.nlm.nih.gov/articles/PMC10171681/
- Stroke rates: 18 to 22 in easy rows and 26 to 30 near the threshold in
  https://rowtj.github.io/files/sieke.pdf, and 18 to 20 for endurance and 30 to 36
  or more for sprints in
  https://www.wolfson.cam.ac.uk/sites/default/files/2019-11/wcbc_erging_0.pdf
  Crews differ by a few strokes, so the ranges in between are judgment calls.
How to come back after a few days off is a judgment call too. The research on it
is thin: https://www.up.ac.za/Sport-Exercise-Medicine-and-Lifestyle-Institute/news/post_3042925-medical-guidance-for-athletes-returning-to-sport-after-an-acute-respiratory-illness
The shares, session lengths, race practice and the numbers assumed for practices without
details are judgment calls.
"""
from collections import defaultdict
from datetime import date, timedelta
from math import ceil, inf
from typing import NamedTuple, Optional

from app.effort import FADE, Target
from app.models.plan import Event, PlannedWorkout, TeamSession
from app.models.user import User
from app.models.workout import Workout

WEEK = timedelta(days=7)

# The pattern, with each week's load as a share of the usual week.
CYCLE = (("easy", 0.75), ("hard", 1.15), ("easy", 0.75), ("medium", 1.0))

# The two weeks before the pattern starts, after a break.
EASING_IN = (("return", 0.5), ("return", 0.7))

# A gap this long in the log might be a break. The app asks, because workouts
# can be missing from the log.
BREAK = timedelta(days=14)

# After fewer days off than that, the first days back are lighter, one for each
# day off. The load climbs through them, and hard sessions wait until after.
FEW_DAYS = 3
# Nothing in the log for this many days could be time off, or could be missing.
GAP_DAYS = 4
BACK_DAYS = (3, 7)
BACK_SHARE = (0.5, 0.9)

# With less than this share of last week done, the app asks if it was missed.
MOST_OF_A_WEEK = 0.5

# The average RPE of a usual week, to turn its hours into load.
USUAL_RPE = 4

HARD_RPE = 6
HARD_SESSIONS = {"hard": 2, "medium": 1, "taper": 2, "race": 1}

# How much training each day around an event gets, as a share of a usual day.
# The two weeks of a taper come out at half, inside the 41 to 60% cut.
TAPER = {**{n: 0.4 for n in range(1, 8)}, **{n: 0.6 for n in range(8, 15)}}
SHORT_TAPER = {n: 0.6 for n in range(1, 4)}
RECOVERY = 0.5
RECOVERY_DAYS = {"main": 7, "secondary": 1, "fun": 0}

# How many weeks before the taper hard sessions turn into race practice.
RACE_PRACTICE_WEEKS = 3

# No lifts this many days before an event, or the day after one that matters.
DAYS_WITHOUT_LIFTS = {"main": 4, "secondary": 2, "fun": 0}

# Warming up and cooling down on the day, and a guess when the time isn't known.
RACE_EXTRA_MINUTES = 30
RACE_MINUTES = 60

# The longest race practice at race pace, in minutes of work.
RACE_WORK_MINUTES = 25

LIFTS = 2
LIFT_MINUTES = 45
# In season, college programs lift for 30 to 35 minutes:
# https://training-conditioning.com/article/row-your-boat/
LIGHT_LIFT_MINUTES = 35

# A workout on a day with little time, and an easy one on a rough day.
SHORT_MINUTES = 30

# Yesterday was more than planned from this much extra load, about 50 easy
# minutes, if it's also this share of what was planned.
EXTRA_LOAD = 150
EXTRA_SHARE = 0.25

# For practices whose length or effort isn't known.
TEAM_MINUTES = 90
TEAM_RPE = 5

EASY_RPE = 3
EASY_MINUTES = (30, 90)
LONG_SHARE = 1.25

# Meters a minute in an easy row, 2:30 for 500 m. Only for someone whose
# background isn't filled in. Anyone else has a target pace.
EASY_ROW_SPEED = 200

# For someone with no run in the last 30 days.
FIRST_RUN_MINUTES = 30
RUN_GROWTH = 1.1

# Which day stays free if the user could train on all of them.
REST_ORDER = (3, 6, 0, 4, 2, 1, 5)


class Slot(NamedTuple):
    title: str
    detail: str
    why: str
    source: str
    minutes: float = 0
    rpe: float = 0
    # The hard part, and the rest inside it, for the target pace.
    work_minutes: float = 0
    rest_minutes: float = 0
    # Strokes a minute if it's a row, in the hard part if it has one.
    stroke_rate: Optional[tuple[int, int]] = None
    # Where the pace isn't the one for the RPE: the one of a race this long, or
    # none at all in sprints, which the app can't predict.
    pace_meters: Optional[float] = None
    sprint: bool = False


_HARD = "Hard sessions raise your fitness, and recovering from one can take two days."
_HARD_SOURCE = "https://pmc.ncbi.nlm.nih.gov/articles/PMC12423243"
_EASY = "Endurance plans keep about three quarters of the training easy."
_EASY_SOURCE = "https://pmc.ncbi.nlm.nih.gov/articles/PMC12568352"

# Part of the time that an easy session is planned for.
EASY_ENDS = "Take the first 5 minutes gently and ease off for the last 5."

SLOTS = {
    "easy": Slot(
        "Easy", "Steady, at a pace where you can talk in full sentences. " + EASY_ENDS,
        _EASY, _EASY_SOURCE, rpe=EASY_RPE, stroke_rate=(18, 20),
    ),
    "long": Slot(
        "Long and easy", "The longest one of the week, just as easy as the others. " + EASY_ENDS,
        _EASY, _EASY_SOURCE, rpe=EASY_RPE, stroke_rate=(18, 20),
    ),
    "intervals": Slot(
        "5 x 4 minutes", "Warm up for 12 minutes, then 5 x 4 minutes hard with 3 minutes easy "
        "between. Finish with 6 minutes easy.",
        _HARD, _HARD_SOURCE, 50, 7, 20, 12, (26, 30),
    ),
    "short_intervals": Slot(
        "4 x 4 minutes", "Warm up for 12 minutes, then 4 x 4 minutes hard with 3 minutes easy "
        "between. Finish with 8 minutes easy.",
        _HARD, _HARD_SOURCE, 45, 7, 16, 9, (26, 30),
    ),
    "steady_hard": Slot(
        "Steady hard", "Warm up for 10 minutes, then hold a strong, even effort for 20 "
        "minutes. Finish with 10 minutes easy.",
        _HARD, _HARD_SOURCE, 40, 6, 20, stroke_rate=(24, 26),
    ),
    "race_pace": Slot(
        "Race practice", "", "In the last weeks, hard sessions move toward the pace of the race.",
        _HARD_SOURCE, 50, 7, 20, 12, (28, 34),
    ),
    "race_sharp": Slot(
        "Short and sharp", "Warm up for 12 minutes, then 4 x 1 minute at race pace with 3 "
        "minutes easy between. Finish with 5 minutes easy.",
        "In a taper the training gets shorter but stays fast.",
        "https://pmc.ncbi.nlm.nih.gov/articles/PMC10171681/", 30, 6, 4, 9, (32, 36),
    ),
    # The exercises, and what the text says about them, are in app/lifting.py.
    "lift_a": Slot("Lift A", "", "", "", LIFT_MINUTES, 5),
    "lift_b": Slot("Lift B", "", "", "", LIFT_MINUTES, 5),
    "light_lift_a": Slot("Light lift A", "", "", "", LIGHT_LIFT_MINUTES, 4),
    "light_lift_b": Slot("Light lift B", "", "", "", LIGHT_LIFT_MINUTES, 4),
    # Only for rowing. See ROWS for which ones the plan picks.
    "king_rat": Slot(
        "King Rat", "Warm up for 15 minutes, then 5 x 5 minutes, each as hard as you can repeat, "
        "with 5 minutes easy between. Finish with 10 minutes easy.",
        _HARD, _HARD_SOURCE, 70, 9, 25, 20, (28, 32),
    ),
    "five_hundreds": Slot(
        "8 x 500 m", "Warm up for 12 minutes, then 8 x 500 m fast with 2 minutes easy between. "
        "Finish with 6 minutes easy.",
        "Fast pieces with short rest, from Concept2's own training plans.",
        "https://www.concept2.com/training/plans/500m-erg-test", 45, 8, 13, 14, (30, 34),
    ),
    "two_blocks": Slot(
        "2 x 4 x 2 minutes", "Warm up for 12 minutes, then 4 x 2 minutes hard with 1 minute easy "
        "between. Row easy for 7 minutes and do all four again. Finish with 9 minutes easy.",
        "Trained juniors who added this twice a week for 8 weeks took about 5 seconds off their 2k.",
        "https://pmc.ncbi.nlm.nih.gov/articles/PMC8309708", 50, 7, 16, 13, (26, 30),
    ),
    "twenty_forties": Slot(
        "20/40s", "Warm up for 10 minutes, then 50 x 20 seconds at your 2k pace with 40 seconds "
        "easy between. Finish with 10 minutes easy.",
        "It gives you many strokes at race pace without the strain of a race.",
        _HARD_SOURCE, 70, 6, 17, 33, (30, 34), pace_meters=2000,
    ),
    "thirties": Slot(
        "30/9:30s", "Warm up for 15 minutes, then 4 x 30 seconds as hard as you can, each with "
        "9:30 easy after it. Finish with 5 minutes easy.",
        "Short all-out pieces improved the 2k of national team rowers the most out of three kinds "
        "of intervals. Theirs lasted a minute.",
        "https://pmc.ncbi.nlm.nih.gov/articles/PMC11983448", 60, 6, 2, 38, (34, 40), sprint=True,
    ),
    "threshold": Slot(
        "3 x 10 minutes", "Warm up for 10 minutes, then 3 x 10 minutes strong and even with 3 "
        "minutes easy between. Finish with 4 minutes easy.",
        "Longer pieces raise the pace that you can hold for a long time.",
        "https://rowingcanada.org/uploads/2021/02/The-System-of-Training-Intensity.pdf",
        50, 6, 30, 6, (24, 28),
    ),
    # The same aim in 30 minutes.
    "quick_intervals": Slot(
        "Short intervals", "Warm up for 8 minutes, then 4 x 3 minutes hard with 2 minutes easy "
        "between. Finish with 4 minutes easy.",
        _HARD, _HARD_SOURCE, SHORT_MINUTES, 7, 12, 6, (26, 30),
    ),
    "quick_steady": Slot(
        "Short and steady", "Warm up for 8 minutes, then hold a strong, even effort for 15 "
        "minutes. Finish with 7 minutes easy.",
        _HARD, _HARD_SOURCE, SHORT_MINUTES, 6, 15, stroke_rate=(24, 26),
    ),
    "quick_lift_a": Slot("Short lift A", "", "", "", SHORT_MINUTES, 5),
    "quick_lift_b": Slot("Short lift B", "", "", "", SHORT_MINUTES, 5),
    "light_quick_lift_a": Slot("Short light lift A", "", "", "", SHORT_MINUTES, 4),
    "light_quick_lift_b": Slot("Short light lift B", "", "", "", SHORT_MINUTES, 4),
    # What the user makes of a suggestion.
    "rest": Slot("Rest", "", "", ""),
    "own": Slot("Your workout", "", "", ""),
}

# The steps from one suggestion to an easier or harder one. Below them all is rest.
EASY_STEPS = (30, 50, 75)
HARD_STEPS = ("steady_hard", "short_intervals", "intervals")

# Hard rows about as hard as each of those steps. Every four weeks the plan takes
# the next one of each, and the usual ones are last.
ROWS = (
    ("thirties", "threshold", "steady_hard"),
    ("twenty_forties", "two_blocks", "short_intervals"),
    ("five_hundreds", "king_rat", "intervals"),
)
# What the user can pick for a day.
SESSIONS = [slot for step in ROWS for slot in reversed(step)]

# Everything about a planned workout but its day.
CONTENT = (
    "workout_type", "slot", "title", "minutes", "distance_meters", "rpe", "detail", "sets",
    "speed_low", "speed_high", "heart_rate_low", "heart_rate_high", "stroke_rate",
)


class Proposal(NamedTuple):
    workouts: list[PlannedWorkout]
    note: Optional[str]


def monday(day: date) -> date:
    return day - timedelta(days=day.weekday())


def week_kind(user: User, week: date) -> Optional[tuple[str, float]]:
    """The kind of week and its share of a usual one. None before the plan starts."""
    if not user.plan_start:
        return None
    ahead = (week - user.plan_start).days // 7
    if ahead >= 0:
        return CYCLE[ahead % len(CYCLE)]
    if user.plan_eases_in and ahead >= -len(EASING_IN):
        return EASING_IN[ahead]
    return None


class Phase(NamedTuple):
    """What a week is for, once events have had their say."""
    kind: str
    share: float
    # The share of a usual day that each day gets.
    days: dict[date, float]
    # Where hard sessions, lifts, or anything at all shouldn't go.
    no_hard: set[date]
    no_lift: set[date]
    races: set[date]
    # The main event that hard sessions prepare for.
    event: Optional[Event]


def week_phase(user: User, week: date, events: list[Event]) -> Optional[Phase]:
    """The pattern's week, changed by the events around it."""
    found = week_kind(user, week)
    if found is None:
        return None
    kind, share = found
    dates = [week + timedelta(days=n) for n in range(7)]
    days = {}
    no_hard, no_lift = set(), set()
    tapers = recovers = False
    for day in dates:
        factor = None
        for event in events:
            before = (event.event_date - day).days
            taper = {"main": TAPER, "secondary": SHORT_TAPER}.get(event.priority, {})
            if before == 0:
                factor = 0
                continue
            if before in taper:
                factor = min(factor if factor is not None else 1, taper[before])
                tapers |= event.priority == "main"
            after_race = before == -1 and event.priority != "fun"
            if after_race or 0 < before <= DAYS_WITHOUT_LIFTS[event.priority]:
                no_lift.add(day)
            if 0 < -before <= RECOVERY_DAYS[event.priority]:
                factor = min(factor if factor is not None else 1, RECOVERY)
                recovers |= event.priority == "main"
                no_hard.add(day)
        if factor is not None:
            days[day] = min(factor, share)
    races = {e.event_date for e in events if e.event_date in dates}
    race_week = any(e.event_date in dates and e.priority == "main" for e in events)
    if kind != "return" and (race_week or tapers or recovers):
        kind = "race" if race_week else "taper" if tapers else "recover"
        share = min(share, 1)
    days = {day: days.get(day, share) for day in dates}

    # Race practice is for the first main event that's near enough.
    practice = timedelta(days=max(TAPER)) + RACE_PRACTICE_WEEKS * WEEK
    event = min(
        (e for e in events if e.priority == "main" and week <= e.event_date < week + WEEK + practice),
        key=lambda e: e.event_date, default=None,
    )
    return Phase(kind, sum(days.values()) / 7, days, no_hard, no_lift, races, event)


def predict_minutes(target, sport: str, meters: Optional[float]) -> Optional[float]:
    """How long an all-out effort over this distance should take, from the user's bests."""
    if not meters:
        return None
    minutes = 20
    for _ in range(30):
        # The top of the range around 8.5 is an RPE of 9, the best on record.
        speed = target(sport, 8.5, minutes).speed_high
        if not speed:
            return None
        minutes = min(max(meters / speed, 0.5), 24 * 60)
    return minutes


def race_minutes(event: Event, target) -> Optional[float]:
    return event.target_minutes or predict_minutes(target, event.sport, event.distance_meters)


def race_day_minutes(event: Event, target) -> float:
    return (race_minutes(event, target) or RACE_MINUTES) + RACE_EXTRA_MINUTES


def _time(minutes: float) -> str:
    seconds = round(minutes * 60 / 5) * 5
    return f"{seconds // 60}:{seconds % 60:02}"


def make_race_practice(slot: str, day: date, event: Event, target) -> PlannedWorkout:
    """A hard session at the pace of an event."""
    workout = make(slot, day, event.sport, target)
    minutes = race_minutes(event, target)
    if not minutes:
        if slot == "race_pace":
            workout.slot = "intervals"
        return workout
    if event.distance_meters:
        speed = event.distance_meters / minutes
        workout.speed_low, workout.speed_high = speed * 0.99, speed * 1.01
    if slot == "race_sharp":
        return workout

    if minutes > 60:
        count, piece = 1, RACE_WORK_MINUTES
    else:
        # A quarter of a short race at a time, or a fifth of a longer one.
        piece = minutes / (4 if minutes <= 15 else 5)
        count = min(5, int(RACE_WORK_MINUTES // piece))
    rest = 3 * (count - 1)
    times = f"{count} x " if count > 1 else ""
    between = " with 3 minutes easy between" if count > 1 else ""
    work = 12 + count * piece + rest
    workout.minutes = ceil((work + 5) / 5) * 5
    workout.detail = (
        f"Warm up for 12 minutes, then {times}{_time(piece)} at the pace of your race{between}. "
        f"Finish with {round(workout.minutes - work)} minutes easy."
    )
    return workout


def team_minutes(session: TeamSession) -> float:
    if session.workout_type == "off":
        return 0
    return session.minutes or (LIFT_MINUTES if session.workout_type == "lifting" else TEAM_MINUTES)


def team_load(session: TeamSession) -> float:
    return team_minutes(session) * (session.rpe or TEAM_RPE)


def may_be_hard(session: TeamSession) -> bool:
    """Whether to keep hard sessions away from it. Without an effort, it might be."""
    if session.workout_type in ("off", "lifting", "recovery"):
        return False
    return session.rpe is None or session.rpe >= HARD_RPE


def match(
    workouts: list[Workout], team: list[TeamSession], planned: list[PlannedWorkout],
    planned_from: Optional[date] = None,
) -> tuple[dict[int, int], dict[int, int]]:
    """Which logged workout did each team and planned session, by their ids.

    A practice has to be on its day. A planned workout can be done on another
    day of its week, but the same day goes first. What was logged before the
    week was planned is already counted in the plan, so it can't do what was
    planned after it.
    """
    left = list(workouts)

    def take(kind, minutes, day, same_day):
        fits = [
            w for w in left
            if w.workout_type == kind and (
                w.workout_date == day
                or not same_day
                and not (planned_from and w.workout_date < planned_from <= day)
            )
        ]
        if not fits:
            return None
        found = min(fits, key=lambda w: (
            abs(w.workout_date - day), abs(w.duration_minutes - (minutes or 0)), w.id,
        ))
        left.remove(found)
        return found.id

    team_done = {}
    for session in team:
        found = take(session.workout_type, session.minutes, session.session_date, True)
        if found:
            team_done[session.id] = found
    planned_done = {}
    for same_day in (True, False):
        for workout in planned:
            if workout.id in planned_done:
                continue
            found = take(workout.workout_type, workout.minutes, workout.planned_date, same_day)
            if found:
                planned_done[workout.id] = found
    return team_done, planned_done


def main_sport(
    focus: Optional[str], workouts: list[Workout], team: list[TeamSession],
    event: Optional[Event] = None,
) -> str:
    """What easy and hard sessions are: the focus, the sport of the event ahead,
    or else what the user does most."""
    if focus in FADE:
        return focus
    if event:
        return event.sport
    minutes = defaultdict(float)
    for workout in workouts:
        minutes[workout.workout_type] += workout.duration_minutes
    for session in team:
        minutes[session.workout_type] += team_minutes(session)
    return max(FADE, key=lambda sport: minutes[sport])


def longest_run(workouts: list[Workout], today: date) -> float:
    """The longest run to propose, in minutes."""
    recent = [
        w.duration_minutes for w in workouts
        if w.workout_type == "running" and timedelta(0) <= today - w.workout_date <= timedelta(days=30)
    ]
    return max(recent) * RUN_GROWTH if recent else FIRST_RUN_MINUTES


def easy_row_speed(target) -> float:
    """Meters a minute in an easy hour of rowing."""
    aim = target("rowing", EASY_RPE, 60)
    return (aim.speed_low + aim.speed_high) / 2 if aim.speed_low else EASY_ROW_SPEED


def shortest_row(user: User, target) -> float:
    """The shortest easy row to propose, in minutes."""
    if not user.easy_row_meters:
        return EASY_MINUTES[0]
    # Up to 5 minutes, so that rounding never makes it too short.
    return max(EASY_MINUTES[0], ceil(user.easy_row_meters / easy_row_speed(target) / 5) * 5)


class Comeback(NamedTuple):
    """The first days of training again after a few off."""
    start: date
    days: int
    # Null after all training was off.
    sport: Optional[str]

    @property
    def end(self) -> date:
        """The first normal day."""
        return self.start + timedelta(days=self.days)

    def share(self, day: date) -> float:
        """How much of a usual session to do that day."""
        if not self.start <= day < self.end:
            return 1
        low, high = BACK_SHARE
        return low + (high - low) * (day - self.start).days / (self.days - 1)


def comeback(started: date, ended: date, sport: Optional[str] = None) -> Optional[Comeback]:
    """The way back from days off, from the first one up to, but not on, the last."""
    off = (ended - started).days
    if off < FEW_DAYS:
        return None
    return Comeback(ended, min(max(off, BACK_DAYS[0]), BACK_DAYS[1]), sport)


def ease_phase(phase: Phase, back: Comeback, sport: str) -> Phase:
    """A week with its first days back made lighter."""
    if back.sport not in (None, sport):
        return phase
    days = {
        day: min(share, back.share(day)) if back.start <= day < back.end else share
        for day, share in phase.days.items()
    }
    no_hard = phase.no_hard | {day for day in days if back.start <= day < back.end}
    return phase._replace(days=days, share=sum(days.values()) / 7, no_hard=no_hard)


def ease_back(workout: PlannedWorkout, back: Comeback, target) -> Optional[PlannedWorkout]:
    """What to do instead on one of the first days back. None if it's fine as it is."""
    day, sport = workout.planned_date, workout.workout_type
    if (
        not back.start <= day < back.end or back.sport not in (None, sport)
        # What the user set stays.
        or workout.original is not None or workout.slot == "own"
    ):
        return None
    if sport == "lifting":
        return version(workout, "easy", target)
    if sport not in FADE:
        return None
    minutes = workout.minutes * back.share(day) // 5 * 5
    minutes = max(minutes, min(SHORT_MINUTES, workout.minutes))
    if workout.rpe < HARD_RPE and minutes >= workout.minutes:
        return None
    return make("easy", day, sport, target, minutes)


def usual_slot(slot: str) -> str:
    """The kind of session to do instead in another sport than rowing."""
    step = next((n for n, rows in enumerate(ROWS) if slot in rows), None)
    return slot if step is None else HARD_STEPS[step]


def find_aim(slot: str, sport: str, target, minutes: float = 0) -> Target:
    """The pace and heart rate to aim for in a session of this kind."""
    kind = SLOTS[slot]
    if kind.sprint:
        return Target()
    if kind.pace_meters:
        best = predict_minutes(target, sport, kind.pace_meters)
        speed = best and kind.pace_meters / best
        return Target(speed * 0.99, speed * 1.01) if speed else Target()
    return target(sport, kind.rpe, kind.work_minutes or minutes, kind.rest_minutes)


def make(
    slot: str, day: date, sport: str, target, minutes: Optional[float] = None
) -> PlannedWorkout:
    """A planned workout. `target` comes from app.effort.targets."""
    kind = SLOTS[slot]
    lifting = "lift" in slot
    minutes = minutes or kind.minutes
    aim = find_aim(slot, sport, target, minutes)
    meters = None
    if sport == "rowing" and slot in ("easy", "long"):
        meters = round(minutes * easy_row_speed(target) / 500) * 500
    return PlannedWorkout(
        planned_date=day,
        workout_type="lifting" if lifting else sport,
        slot=slot,
        minutes=minutes,
        distance_meters=meters,
        rpe=kind.rpe,
        **({} if lifting else aim._asdict()),
    )


def step(
    workout: PlannedWorkout, direction: str, target, *, shortest: float = 0, run_limit: float = inf,
) -> Optional[PlannedWorkout]:
    """The same day one step easier or harder. None if there's no such step.

    From rest it goes up through short, usual and long easy sessions to the
    hard ones. A lift only has its light version below it.
    """
    harder = direction == "harder"
    resting = workout.slot == "rest"
    before = (workout.original or {}) if resting else {}
    sport = before.get("workout_type", workout.workout_type)
    slot = before.get("slot", workout.slot)

    def rest():
        return PlannedWorkout(
            planned_date=workout.planned_date, workout_type="off", slot="rest", minutes=0, rpe=0,
        )

    if resting and not harder:
        return None

    if sport == "lifting":
        name = slot[-6:] if "lift_" in slot else "lift_a"
        is_light = slot.startswith("light") or slot == "own" and workout.rpe < 5
        if resting:
            return make(f"light_{name}", workout.planned_date, sport, target)
        if harder:
            return make(name, workout.planned_date, sport, target) if is_light else None
        return rest() if is_light else make(f"light_{name}", workout.planned_date, sport, target)

    limit = run_limit if sport == "running" else inf
    steps = sorted({min(max(minutes, shortest), limit) for minutes in EASY_STEPS})
    now = None
    if not resting and workout.rpe >= HARD_RPE:
        now = {
            "quick_steady": 0, "race_sharp": 0,
            "quick_intervals": 1,
            **{slot: n for n, rows in enumerate(ROWS) for slot in rows},
        }.get(slot)
        if now is None:
            now = 0 if slot == "own" and workout.rpe < 7 else 2

    if now is None:
        minutes = 0 if resting else workout.minutes
        if harder:
            found = next((m for m in steps if m >= minutes + (0 if resting else 10)), None)
            if found is None:
                return make(HARD_STEPS[0], workout.planned_date, sport, target)
        else:
            found = next((m for m in reversed(steps) if m <= minutes - 5), None)
            if found is None:
                return rest()
    elif harder:
        if now + 1 >= len(HARD_STEPS):
            return None
        return make(HARD_STEPS[now + 1], workout.planned_date, sport, target)
    elif now > 0:
        return make(HARD_STEPS[now - 1], workout.planned_date, sport, target)
    else:
        found = steps[-1]

    is_long = found >= EASY_STEPS[-1]
    changed = make("long" if is_long else "easy", workout.planned_date, sport, target, found)
    if is_long:
        # It may not be the longest one of the week, like the usual text says.
        changed.detail = "Longer than usual, and just as easy. " + EASY_ENDS
    return changed


def version(workout: PlannedWorkout, kind: str, target) -> Optional[PlannedWorkout]:
    """An easy or a short version of a workout, or rest. None if it's that already."""
    day, sport, slot = workout.planned_date, workout.workout_type, workout.slot
    if sport == "off":
        return None
    if kind == "rest":
        return PlannedWorkout(planned_date=day, workout_type="off", slot="rest", minutes=0, rpe=0)

    if sport == "lifting":
        own = slot == "own"
        name = "lift_a" if own else slot[-6:]
        is_light = slot.startswith("light") or own and workout.rpe < 5
        if kind == "easy":
            return None if is_light else make(f"light_{name}", day, sport, target)
        # The app can't tell which lifts matter in the user's own.
        if own or workout.minutes <= SHORT_MINUTES:
            return None
        return make(f"{'light_' if is_light else ''}quick_{name}", day, sport, target)

    is_hard = workout.rpe >= HARD_RPE
    if workout.minutes <= SHORT_MINUTES and not (kind == "easy" and is_hard):
        return None
    if kind == "easy" or not is_hard:
        # An easy version is never longer than what it replaces.
        return make("easy", day, sport, target, min(SHORT_MINUTES, workout.minutes))
    changed = make("quick_intervals" if workout.rpe >= 7 else "quick_steady", day, sport, target)
    if slot == "race_pace":
        # Still at the pace of the race.
        changed.speed_low, changed.speed_high = workout.speed_low, workout.speed_high
    return changed


def content(workout: PlannedWorkout) -> dict:
    return {field: getattr(workout, field) for field in CONTENT}


def change(workout: PlannedWorkout, new: dict) -> None:
    """Puts other content in a planned workout and remembers the app's own."""
    first = workout.original or content(workout)
    for field in CONTENT:
        setattr(workout, field, new.get(field))
    # One from before a field was kept doesn't have it.
    same = all(getattr(workout, field) == first.get(field) for field in CONTENT)
    workout.original = None if same else first


def _spread(day: date, others) -> int:
    """How many days this is from the nearest of the others."""
    return min((abs((day - other).days) for other in others), default=7)


def propose(
    user: User,
    week: date,
    first_day: date,
    kind: str,
    share: float,
    sport: str,
    target,
    *,
    focus: Optional[str] = None,
    team: list[TeamSession] = (),
    hard_nearby: set[date] = frozenset(),
    trained: set[date] = frozenset(),
    lifted: list[date] = (),
    hard_done: int = 0,
    minutes_done: float = 0,
    run_limit: float = inf,
    phase: Optional[Phase] = None,
    extra_load: float = 0,
    paused: set[str] = frozenset(),
) -> Proposal:
    """The app's own workouts from `first_day` to the end of the week.

    `team` is the whole week's practices. `hard_nearby` are days with a hard
    session, including just outside the week. The rest describes what's already
    done this week, before `first_day`. `phase` has what events change.
    `extra_load` is what the user added to those days, to take off the rest.
    `paused` are the sports stopped for pain or illness.
    """
    if sport in paused and "lifting" in paused:
        return Proposal([], "Your training is paused, so there's nothing to add.")
    days = [week + timedelta(days=n) for n in range(7) if week + timedelta(days=n) >= first_day]
    by_day = defaultdict(list)
    for session in team:
        by_day[session.session_date].append(session)
    off = {s.session_date for s in team if s.workout_type == "off"}
    ahead = [s for s in team if s.session_date >= first_day and s.workout_type != "off"]

    # A week that has already started only gets the part that's left.
    if phase:
        # Days near an event weigh less. A share below the week's own still counts.
        part = sum(phase.days[day] for day in days) / 7 * min(share / (phase.share or 1), 1)
    else:
        part = share * len(days) / 7
    goal = max(user.weekly_hours * 60 * USUAL_RPE * part - extra_load, 0)
    load_left = goal - sum(map(team_load, ahead))
    minutes_left = (
        (user.max_weekly_hours * 60 if user.max_weekly_hours else inf)
        - minutes_done - sum(map(team_minutes, ahead))
    )
    shortest = shortest_row(user, target) if sport == "rowing" else EASY_MINUTES[0]
    longest = max(shortest, EASY_MINUTES[1] if kind != "return" else 60)
    if sport == "running":
        longest = min(longest, run_limit)
        shortest = min(shortest, longest)

    if ahead and load_left < shortest * EASY_RPE / 2:
        return Proposal([], "Team practices already cover this week, so there's nothing to add.")
    if minutes_left < shortest:
        return Proposal([], "This week is already at your maximum hours, so there's nothing to add.")

    allowed = set(user.free_days if user.free_days is not None else range(7))
    usable = [
        day for day in days
        if day.weekday() in allowed and day not in off and not (phase and day in phase.races)
        and sum(s.session_date == day for s in ahead) < 2
    ]
    team_days = {s.session_date for s in ahead}
    races = phase.races if phase else set()
    empty = [day for day in usable if day not in team_days]
    # One day of the week stays free of training.
    room = max(6 - len(team_days | set(trained) | races), 0)
    for weekday in REST_ORDER:
        if len(empty) <= room:
            break
        if week + timedelta(days=weekday) in empty:
            empty.remove(week + timedelta(days=weekday))
    usable = [day for day in usable if day in team_days or day in empty]

    found = []
    used = {}  # What the app put on each day.

    event = phase.event if phase and phase.event and phase.event.sport == sport else None

    def add(slot, day, minutes=None):
        nonlocal load_left, minutes_left
        if slot.startswith("race"):
            workout = make_race_practice(slot, day, event, target)
        else:
            workout = make(slot, day, sport, target, minutes)
        found.append(workout)
        used.setdefault(day, []).append(slot)
        load_left -= workout.minutes * workout.rpe
        minutes_left -= workout.minutes

    # Hard sessions.
    hard_days = set(hard_nearby) | races | {s.session_date for s in ahead if may_be_hard(s)}
    known_hard = races | {s.session_date for s in ahead if s.rpe and may_be_hard(s)}
    in_week = sum(may_be_hard(s) for s in ahead) + hard_done
    instead = {}
    if kind in ("taper", "race"):
        slots = ("race_sharp",) * 2 if event else ("short_intervals",)
    elif event and kind in HARD_SESSIONS:
        slots = ("race_pace", "steady_hard")
    else:
        slots = ("intervals" if kind == "hard" else "short_intervals", "steady_hard")
        if sport == "rowing":
            patterns = max((week - user.plan_start).days, 0) // 28 if user.plan_start else 0
            instead = {HARD_STEPS[n]: rows[patterns % len(rows)] for n, rows in enumerate(ROWS)}
    no_hard = phase.no_hard if phase else set()

    def has_room(slot, part=0.6):
        minutes = SLOTS[slot].minutes
        # About half of the load stays for easy work.
        return minutes * SLOTS[slot].rpe <= max(load_left, 0) * part and minutes <= minutes_left

    count = 0 if sport in paused else max(HARD_SESSIONS.get(kind, 0) - in_week, 0)
    for slot in slots[:count]:
        # Some of these are long, so they need a bigger week.
        if has_room(instead.get(slot, slot), 0.4):
            slot = instead.get(slot, slot)
        if not has_room(slot):
            continue
        if sport == "running" and SLOTS[slot].minutes > run_limit:
            continue
        fits = [
            day for day in empty
            if day not in used and day not in no_hard and _spread(day, hard_days) > 1
        ]
        if fits:
            # Not the first day if there's a choice, and far from the others.
            day = max(fits, key=lambda d: (min(_spread(d, hard_days), 3), d != days[0], -d.toordinal()))
            add(slot, day)
            hard_days.add(day)
            known_hard.add(day)

    # Lifts.
    lift_days = set(lifted) | {s.session_date for s in ahead if s.workout_type == "lifting"}
    lifts = LIFTS + (focus == "lifting") - len(lifted) - sum(s.workout_type == "lifting" for s in ahead)
    if "lifting" in paused:
        lifts = 0
    light = "" if kind in ("hard", "medium") else "light_"
    no_lift = phase.no_lift if phase else set()
    for number in range(max(lifts, 0)):
        name = ("lift_a", "lift_b")[(len(lift_days)) % 2]
        slot = light + name
        if SLOTS[slot].minutes * SLOTS[slot].rpe > load_left or SLOTS[slot].minutes > minutes_left:
            break
        fits = [day for day in usable if day not in no_lift and _spread(day, lift_days) > 1]
        if not fits:
            break
        # A day of its own, not right before a hard one, and spread out.
        day = max(fits, key=lambda d: (
            d not in used and d not in team_days, d not in hard_days,
            d + timedelta(days=1) not in hard_days, min(_spread(d, lift_days), 3), -d.toordinal(),
        ))
        if {day, day + timedelta(days=1)} & known_hard or day in no_hard:
            # Legs that are fresh for the hard session matter more. Days without
            # hard sessions are for recovering.
            slot = f"light_{name}"
        add(slot, day)
        lift_days.add(day)

    # Easy sessions fill the rest: empty days first, then beside a lift, then
    # beside a practice.
    minutes = min(load_left / EASY_RPE, minutes_left)
    places = sorted(
        (day for day in usable if day not in hard_days),
        key=lambda d: (d in team_days, d in used, d),
    )
    if places and shortest * 0.75 <= minutes < shortest <= minutes_left:
        minutes = shortest
    count = min(int(minutes // shortest), max(round(minutes / 60), ceil(minutes / longest)), len(places))
    if sport in paused:
        count = 0
    if count > 0:
        chosen = []
        tiers = defaultdict(list)
        for day in places:
            tiers[(day in team_days, day in used)].append(day)
        for tier in sorted(tiers):
            while tiers[tier] and len(chosen) < count:
                day = max(tiers[tier], key=lambda d: (_spread(d, chosen), -d.toordinal()))
                tiers[tier].remove(day)
                chosen.append(day)
        each = min(minutes / count, longest)
        # One longer session, at the weekend if it can be.
        extra = min(each * LONG_SHARE, longest) if count > 2 and kind in ("easy", "hard", "medium") else each
        others = (each * count - extra) / (count - 1) if count > 1 else each
        if others < shortest:
            extra = others = each
        long_day = max(chosen, key=lambda d: (d.weekday() >= 5 and d not in team_days, d))
        for day in sorted(chosen):
            is_long = extra > others and day == long_day
            length = extra if is_long else others
            # Down to 5 minutes, so that rounding never goes past a limit.
            length = max(length // 5 * 5, min(shortest, length))
            add("long" if is_long else "easy", day, length)

    note = None
    if not found and races and goal < shortest * EASY_RPE:
        note = "Rest up for your event. There's nothing to add."
    elif sport in paused or "lifting" in paused:
        stopped = sport if sport in paused else "lifting"
        note = f"Nothing for {stopped} is added while it's paused."
    elif not found:
        note = "There's no room left this week for a workout that fits your days and limits."
    elif load_left > 0.15 * goal and load_left > 90:
        if minutes_left < shortest:
            note = "This is less than the pattern asks for, because of your maximum hours."
        elif longest == run_limit:
            note = "This is less than the pattern asks for, because your runs should grow slowly."
        else:
            note = "This is less than the pattern asks for, because more doesn't fit your free days."
    found.sort(key=lambda w: w.planned_date)
    return Proposal(found, note)
