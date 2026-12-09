const groups = {
  alert: "alert error gate flinch perk peekaboo night-eyes",
  bow: "greet-bow",
  drink: "morning-coffee chair-sip chair-snack hydration",
  greeting: "greet-wave success success-clap win zero",
  "high-five": "high-five high-five-ready",
  held: "held airborne leap rim-exit-hop evening-glider",
  juggle: "juggle evening-orb",
  land: "land-heavy land-light tired-recovery dust-off",
  listening: "evening-headphones",
  nap: "morning-sleep night-nap chair-nap",
  read: "chair-read midday-notes",
  reach: "cursor-curiosity cursor-reach ledge-peek ledge-climb wall-lean",
  scan: "scan prism slicer toolkit layouts streaming",
  sitting: "ledge-sit ledge-breeze chair-rest",
  spin: "greet-spin heel-spin",
  stretch: "morning-wake morning-warmup chair-yawn chair-rise heel-balance",
  thinking: "thinking",
  typing: "typing composer-focus",
  walking: "walk army-crawl",
  watch: "watch-check",
};

export const skandoClips = new Map(
  Object.entries(groups).flatMap(([clip, poses]) => poses.split(" ").map(pose => [pose, clip] as const)),
);

export const skandoActions = {
  "Wave": "greeting",
  "High five": "high-five",
  "Take a bow": "bow",
  "Spin": "spin",
  "Take a seat": "sitting",
  "Stretch": "stretch",
  "Check watch": "watch",
  "Juggle": "juggle",
  "Toggle aviators": "glasses",
};
