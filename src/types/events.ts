import type { ID, Timestamp } from "@/types/gymos";

/**
 * Every user action is recorded as an append-only event.
 * Events are never edited or removed — record deletions are
 * appended as tombstone events so derived views (the Journal
 * timeline) can hide the removed record.
 */
export type EventType =
  | "water.logged"
  | "workout.started"
  | "workout.exercise.added"
  | "workout.set.logged"
  | "workout.cardio.logged"
  | "workout.cardio.removed"
  | "workout.finished"
  | "workout.deleted"
  | "workout.ignored"
  | "workout.kept"
  | "routine.created"
  | "routine.updated"
  | "routine.deleted"
  | "routine.duplicated"
  | "meal.logged"
  | "meal.deleted"
  | "sleep.started"
  | "sleep.ended"
  | "sleep.edited"
  | "sleep.deleted"
  | "measurement.logged"
  | "measurement.deleted"
  | "journal.logged"
  | "weight.logged"
  | "northstar.changed"
  | "supplement.taken"
  | "supplement.skipped"
  | "supplement.created"
  | "supplement.resumed"
  | "supplement.archived"
  | "plan.created"
  | "plan.activated"
  | "plan.archived"
  | "plan.day.edited"
  | "deload.toggled"
  | "target.changed"
  | "steps.recorded"
  | "photo.added"
  | "photo.deleted"
  | "module.toggled"
  | "phase.created"
  | "phase.ended"
  | "readiness.logged"
  | "water.removed"
  | "meal.feel.logged"
  | "journal.updated"
  | "journal.pinned"
  | "photo.updated"
  | "experiment.started"
  | "experiment.finished"
  | "experiment.cancelled"
  | "experiment.resolved"
  | "mood.logged";

/**
 * Typed payload for each event variant.
 * Payloads carry summary data, not full entities — events
 * are for history and insights, not as a source of truth.
 */
export type EventPayload = {
  "water.logged": { amountMl: number };
  "workout.started": { workoutId: ID; name: string; routineId?: ID };
  "workout.exercise.added": {
    workoutId: ID;
    exerciseId: ID;
    name: string;
  };
  "workout.set.logged": {
    workoutId: ID;
    exerciseId: ID;
    setId: ID;
    weight?: number;
    reps: number;
    unit?: "kg" | "lb";
  };
  "workout.cardio.logged": {
    workoutId: ID;
    cardioId: ID;
    activity: string;
    durationMin: number;
    distanceKm?: number;
    calories?: number;
  };
  /**
   * Tombstone: hides one cardio row from derived views (timeline,
   * calorie target) after the entry leaves its workout. The event log
   * itself stays append-only.
   */
  "workout.cardio.removed": {
    workoutId: ID;
    cardioId: ID;
  };
  /** Tombstone: hides the session's timeline entry. */
  "workout.deleted": { workoutId: ID };
  "workout.ignored": { workoutId: ID; reason?: string };
  "workout.kept": { workoutId: ID };
  "workout.finished": {
    workoutId: ID;
    durationMs: number;
    exerciseCount: number;
    notes?: string;
  };
  "routine.created": {
    routineId: ID;
    name: string;
    exerciseCount: number;
  };
  "routine.updated": {
    routineId: ID;
    name: string;
    exerciseCount: number;
  };
  "routine.deleted": {
    routineId: ID;
    name: string;
    exerciseCount: number;
  };
  "routine.duplicated": {
    routineId: ID;
    sourceRoutineId: ID;
    name: string;
    exerciseCount: number;
  };
  "meal.logged": {
    mealId: ID;
    name: string;
    calories?: number;
    protein?: number;
    carbs?: number;
    fat?: number;
  };
  "meal.deleted": { mealId: ID };
  "sleep.started": { sleepId: ID; startedAt: Timestamp };
  "sleep.ended": { sleepId: ID; durationMs: number };
  "sleep.edited": { sleepId: ID; durationMs: number };
  "sleep.deleted": { sleepId: ID };
  "measurement.logged": {
    measurementId: ID;
    type: string;
    value: number;
    unit: string;
  };
  "measurement.deleted": { measurementId: ID };
  "journal.logged": { journalId: ID; textLength: number };
  "weight.logged": {
    weight: number;
    unit: string;
    measurementId?: ID;
  };
  "northstar.changed": {
    previousTitle?: string;
    newTitle: string;
  };
  "supplement.taken": {
    supplementId: ID;
    name: string;
    date: string;
    dosage?: string;
  };
  "supplement.skipped": {
    supplementId: ID;
    name: string;
    date: string;
  };
  "supplement.created": {
    supplementId: ID;
    name: string;
    dosage?: string;
    timing?: string;
  };
  "supplement.resumed": {
    supplementId: ID;
    name: string;
  };
  "supplement.archived": {
    supplementId: ID;
    name: string;
  };
  "plan.created": {
    planId: ID;
    name: string;
    dayCount: number;
  };
  "plan.activated": {
    planId: ID;
    name: string;
  };
  "plan.archived": {
    planId: ID;
    name: string;
  };
  "plan.day.edited": {
    planId: ID;
    dayId: ID;
    name: string;
  };
  "deload.toggled": {
    active: boolean;
    previousWeightReductionPct?: number;
  };
  "target.changed": {
    module: "forge" | "nourish" | "body" | "habits" | "move" | "sleep";
    key: string;
    from: any;
    to: any;
  };
  "steps.recorded": {
    date: string;
    count: number;
    source: "pedometer" | "manual";
  };
  "photo.added": {
    photoId: ID;
    date: string;
    kind?: string;
  };
  "photo.deleted": {
    photoId: ID;
  };
  "module.toggled": {
    moduleId: string;
    enabled: boolean;
  };
  "phase.created": {
    phaseId: ID;
    domain: "forge" | "nourish";
    title: string;
    startDate: string;
    endDate: string;
  };
  "phase.ended": {
    phaseId: ID;
    domain: "forge" | "nourish";
    status: "completed" | "endedEarly";
  };
  "readiness.logged": {
    date: string;
    level: "low" | "steady" | "charged";
    tag?: string;
  };
  "water.removed": {
    amountMl: number;
  };
  "meal.feel.logged": {
    date: string;
    key: string;
    value: number | null;
  };
  "journal.updated": {
    journalId: ID;
    textLength: number;
  };
  "journal.pinned": {
    journalId: ID;
    pinned: boolean;
  };
  "photo.updated": {
    photoId: ID;
    kind?: string;
    pose?: string;
    note?: string;
  };
  "experiment.started": {
    experimentId: ID;
    targetKey: string;
    from: number | string;
    to: number | string;
    plannedDays: number;
    watch: string[];
  };
  "experiment.finished": {
    experimentId: ID;
    targetKey: string;
    verdict: string;
  };
  "experiment.cancelled": {
    experimentId: ID;
    targetKey: string;
  };
  "experiment.resolved": {
    experimentId: ID;
    targetKey: string;
    resolution: "adopted" | "reverted" | "rerun";
  };
  "mood.logged": {
    date: string;
    mood: "low" | "meh" | "okay" | "good" | "great";
    energy?: "low" | "steady" | "charged";
    tags?: string[];
  };
};

export type AppEvent<T extends EventType = EventType> = {
  id: ID;
  type: T;
  timestamp: Timestamp;
  payload: EventPayload[T];
};