/**
 * Bundled offline 30-second Guide Briefs for GymOS Hub › Guides.
 * Concise, practical, zero network needed, with peer-reviewed citations.
 */

export type GuideCategory = "training" | "nutrition" | "recovery" | "tracking";

export type GuideBrief = {
  id: string;
  title: string;
  category: GuideCategory;
  readTimeSec: number;
  oneLineRule: string;
  bullets: readonly [string, string, string];
  action?: { label: string; route: string };
  reference: {
    citation: string;
    doiOrUrl: string;
  };
};

export const GUIDE_BRIEFS: readonly GuideBrief[] = [
  {
    id: "progressive-overload",
    title: "Progressive overload",
    category: "training",
    readTimeSec: 30,
    oneLineRule: "Beat your last logged session by a tiny margin: one extra rep, or the smallest weight jump.",
    bullets: [
      "Work inside a rep range (e.g. 8–10). Only add load once every set hits the top cleanly.",
      "Double progression avoids joint burnout better than chasing PRs every session.",
      "If lifts stall for 3+ sessions, check sleep, protein, and total weekly volume first.",
    ],
    action: { label: "Open Forge", route: "/workouts" },
    reference: {
      citation: "Schoenfeld BJ et al. (2017). Dose-response relationship between weekly resistance training volume and increases in muscle mass. J Sports Sci.",
      doiOrUrl: "https://doi.org/10.1080/02640414.2016.1210197",
    },
  },
  {
    id: "rir-and-failure",
    title: "RIR & training to failure",
    category: "training",
    readTimeSec: 30,
    oneLineRule: "RIR (reps in reserve) counts how many clean reps you left in the tank. Stop most sets at RIR 1–2.",
    bullets: [
      "RIR 0 means true muscular failure — no extra rep possible with good form.",
      "Stopping at RIR 1–2 captures nearly the same hypertrophy with much less recovery cost.",
      "Save RIR 0 / AMRAP sets for the last set of safe isolation or machine movements.",
    ],
    action: { label: "Open Forge", route: "/workouts" },
    reference: {
      citation: "Refalo MC et al. (2023). Influence of resistance training proximity-to-failure on skeletal muscle hypertrophy. Sports Med.",
      doiOrUrl: "https://doi.org/10.1007/s40279-022-01784-y",
    },
  },
  {
    id: "protein-targets",
    title: "Daily protein",
    category: "nutrition",
    readTimeSec: 25,
    oneLineRule: "Aim for 1.6–2.2 g of protein per kg of bodyweight daily, spread across 3–4 meals.",
    bullets: [
      "Daily total matters far more than hitting a narrow post-workout window.",
      "When cutting, keep protein near the higher end to preserve lean muscle.",
      "Pair protein with sleep — muscle repair peaks overnight.",
    ],
    action: { label: "Open Nourish", route: "/nutrition" },
    reference: {
      citation: "Morton RW et al. (2018). A systematic review, meta-analysis and meta-regression of protein supplementation on resistance training-induced gains. Br J Sports Med.",
      doiOrUrl: "https://doi.org/10.1136/bjsports-2017-097608",
    },
  },
  {
    id: "atwater-449",
    title: "How calories map to macros (4-4-9)",
    category: "nutrition",
    readTimeSec: 25,
    oneLineRule: "1 g protein ≈ 4 kcal, 1 g carbs ≈ 4 kcal, 1 g fat ≈ 9 kcal.",
    bullets: [
      "If you enter macros manually and leave calories blank, GymOS computes kcal automatically.",
      "Small differences (up to ~15%) are normal because fiber and alcohol shift real energy.",
      "Large mismatches usually mean a typo like an extra zero.",
    ],
    action: { label: "Open Nourish", route: "/nutrition" },
    reference: {
      citation: "FAO Food and Nutrition Paper 77 (2003). Food energy — methods of analysis and conversion factors.",
      doiOrUrl: "https://www.fao.org/3/y5022e/y5022e00.htm",
    },
  },
  {
    id: "adaptive-tdee",
    title: "Adaptive TDEE vs Mifflin–St Jeor",
    category: "tracking",
    readTimeSec: 35,
    oneLineRule: "Equations are a Day-1 guess. Your real maintenance comes from intake plus smoothed weight trend.",
    bullets: [
      "Mifflin–St Jeor already includes baseline daily movement, so adding every step double-counts.",
      "In GymOS, only steps above your chosen baseline band add bonus calories.",
      "After 10 food days and 6 weigh-ins across 14+ days, adaptive maintenance unlocks automatically.",
    ],
    action: { label: "Check Targets", route: "/nutrition" },
    reference: {
      citation: "Hall KD et al. (2011). Quantification of the effect of energy imbalance on bodyweight. Lancet.",
      doiOrUrl: "https://doi.org/10.1016/S0140-6736(11)60812-X",
    },
  },
  {
    id: "sleep-and-recovery",
    title: "Sleep & strength recovery",
    category: "recovery",
    readTimeSec: 25,
    oneLineRule: "Consistently getting 7–9 hours protects strength output, appetite regulation, and focus.",
    bullets: [
      "A single short night rarely ruins a session, but several in a row drag volume down.",
      "Anchor your wake time within 45 minutes across weekdays and weekends.",
      "Compass compares your session volume after <6.5h vs 7.5h+ sleep once both groups reach 3 sessions.",
    ],
    action: { label: "Open Sleep", route: "/sleep" },
    reference: {
      citation: "Knowles OE et al. (2018). Inadequate sleep and muscle strength: implications for resistance training. J Sci Med Sport.",
      doiOrUrl: "https://doi.org/10.1016/j.jsams.2018.01.012",
    },
  },
  {
    id: "deloads",
    title: "When to deload",
    category: "training",
    readTimeSec: 30,
    oneLineRule: "Take 1 lighter week every 6–10 hard weeks by trimming sets by ~40% and load by ~10%.",
    bullets: [
      "Deloads shed fatigue while keeping strength and movement skill intact.",
      "Don't stop moving completely — reduce volume and keep reps crisp.",
      "Toggle deload mode in Forge Plan to automatically lower target sets and weights.",
    ],
    action: { label: "Open Forge", route: "/workouts" },
    reference: {
      citation: "Bell L et al. (2023). Integrating deloading into strength and physique sports training programmes. Sports Med Open.",
      doiOrUrl: "https://doi.org/10.1186/s40798-023-00633-0",
    },
  },
  {
    id: "hydration",
    title: "Hydration & training",
    category: "recovery",
    readTimeSec: 20,
    oneLineRule: "Even mild dehydration (~2% bodyweight) can reduce endurance and high-rep strength output.",
    bullets: [
      "Use pale straw urine color plus steady energy as your simplest daily gauge.",
      "Front-load water early in the day and drink around workouts.",
      "Use the minus button on Home anytime to undo an accidental water tap.",
    ],
    action: { label: "Open Water", route: "/water" },
    reference: {
      citation: "Sawka MN et al. (2007). American College of Sports Medicine position stand: Exercise and fluid replacement. Med Sci Sports Exerc.",
      doiOrUrl: "https://doi.org/10.1249/mss.0b013e31802ca597",
    },
  },
] as const;
