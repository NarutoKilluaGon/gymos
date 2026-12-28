export type TargetKey =
  | "trainingDays"
  | "calories"
  | "protein"
  | "steps"
  | "water"
  | "sleep";

export type ExperimentTargetKey =
  | "protein"
  | "steps"
  | "water"
  | "sleep"
  | "trainingDays"
  | "supplement";

export type MeasureKey =
  | "sessionVolume"
  | "strength1rm"
  | "waist"
  | "weight"
  | "sleepDuration"
  | "mood"
  | "energy"
  | "proteinIntake"
  | "steps"
  | "waterIntake";

export type ExperimentVerdict =
  | "supported"
  | "supported-little"
  | "not-supported"
  | "no-clear-change"
  | "too-early";

export type ExperimentStatus = "running" | "finished" | "cancelled";
export type ExperimentResolution = "adopted" | "reverted" | "rerun";

export type Experiment = {
  id: string;
  targetKey: ExperimentTargetKey;
  supplementId?: string;
  /** The paused original target value. Never mutated while running. */
  from: number | string;
  /** The trial value used while the experiment runs. */
  to: number | string;
  /** YYYY-MM-DD local date started. */
  startedOn: string;
  plannedDays: number;
  endedOn?: string;
  status: ExperimentStatus;
  watch: MeasureKey[];
  hypothesis?: string;
  verdict?: ExperimentVerdict;
  resolution?: ExperimentResolution;
};

export type TargetItem = {
  key: TargetKey;
  label: string;
  /** Module accent key (dot is the only module signal in the flat list). */
  moduleDot: "ember" | "sage" | "periwinkle" | "cyan" | "orchid";
  value: number;
  unit: string;
  source: "you" | "auto" | "experiment";
  experimentId?: string;
  pausedValue?: number;
};

export type StartSnapshot = {
  capturedAt: string;
  date: string;
  weight?: number;
  weightUnit?: "kg" | "lb";
  waist?: number;
  waistUnit?: "in" | "cm";
  photoId?: string;
};

export type DailyMoodCheckIn = {
  date: string; // YYYY-MM-DD
  mood: "low" | "meh" | "okay" | "good" | "great";
  energy?: "low" | "steady" | "charged";
  tags?: string[];
  note?: string;
  updatedAt: string;
};
