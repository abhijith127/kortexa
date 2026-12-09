export interface ExplainerInput {
  topic: string;
  audience: string;
  keyPoints: string;
  durationSeconds: number;
  visualStyle: string;
}

export interface ExplainerScene {
  id: string;
  title: string;
  narration: string;
  visualPrompt: string;
  durationSeconds: number;
}

export function buildExplainerStoryboard(input: ExplainerInput): ExplainerScene[] {
  const topic = input.topic.trim();
  if (!topic) throw new Error("Add a topic for the explainer.");
  if (!Number.isInteger(input.durationSeconds) || input.durationSeconds < 30 || input.durationSeconds > 120) {
    throw new Error("Choose a video length from 30 to 120 seconds.");
  }
  if (!input.visualStyle.trim()) throw new Error("Choose a visual style.");

  const points = input.keyPoints
    .split(/\r?\n/)
    .map(point => point.trim())
    .filter(Boolean)
    .slice(0, 4);
  if (points.length === 0) throw new Error("Add at least one key point to keep the script grounded.");

  const audience = input.audience.trim() || "a general audience";
  const style = input.visualStyle.trim();
  const primaryPoint = points[0];
  const examplePoint = points[1] ?? points[0];
  const durations = [
    Math.round(input.durationSeconds * 0.2),
    Math.round(input.durationSeconds * 0.3),
    Math.round(input.durationSeconds * 0.3),
  ];
  durations.push(input.durationSeconds - durations.reduce((sum, duration) => sum + duration, 0));

  return [
    {
      id: "scene-1",
      title: "Hook",
      narration: `What makes ${topic} worth understanding? In this short explainer, we'll break it down for ${audience}.`,
      visualPrompt: `${style} establishing shot that introduces ${topic}; strong focal subject, clean composition, no written text.`,
      durationSeconds: durations[0],
    },
    {
      id: "scene-2",
      title: "Core idea",
      narration: `The first key idea is: ${primaryPoint}. Keep this in mind as we look at ${topic}.`,
      visualPrompt: `${style} visual metaphor or simple diagram for: ${primaryPoint}; clear subject hierarchy, no written labels.`,
      durationSeconds: durations[1],
    },
    {
      id: "scene-3",
      title: "Example",
      narration: `A useful example is: ${examplePoint}. This connects the idea to something you can picture.`,
      visualPrompt: `${style} illustrative scene showing this example: ${examplePoint}; readable shapes and one main action, no written text.`,
      durationSeconds: durations[2],
    },
    {
      id: "scene-4",
      title: "Recap",
      narration: `To recap ${topic}: ${points.join("; ")}. That's the essential overview.`,
      visualPrompt: `${style} closing composition that visually summarizes ${topic} with a few simple icons or objects, no written text.`,
      durationSeconds: durations[3],
    },
  ];
}

export function buildSrtCaptions(scenes: ExplainerScene[]): string {
  if (scenes.length === 0) throw new Error("Create a storyboard before exporting captions.");

  let elapsedSeconds = 0;
  const cues = scenes.map((scene, index) => {
    if (!scene.narration.trim() || !Number.isInteger(scene.durationSeconds) || scene.durationSeconds <= 0) {
      throw new Error(`Scene ${index + 1} needs narration and a positive duration.`);
    }
    const start = formatSrtTimestamp(elapsedSeconds);
    elapsedSeconds += scene.durationSeconds;
    const end = formatSrtTimestamp(elapsedSeconds);
    return `${index + 1}\n${start} --> ${end}\n${scene.narration.trim()}`;
  });
  return `${cues.join("\n\n")}\n`;
}

export function buildStoryboardText(topic: string, scenes: ExplainerScene[]): string {
  if (scenes.length === 0) throw new Error("Create a storyboard before exporting it.");
  let elapsedSeconds = 0;
  const sceneText = scenes.map((scene, index) => {
    const start = elapsedSeconds;
    elapsedSeconds += scene.durationSeconds;
    return [
      `Scene ${index + 1}: ${scene.title} (${formatClock(start)}-${formatClock(elapsedSeconds)})`,
      `Narration: ${scene.narration.trim()}`,
      `Visual prompt: ${scene.visualPrompt.trim()}`,
    ].join("\n");
  });
  return [`Explainer storyboard: ${topic.trim()}`, "", ...sceneText].join("\n\n");
}

function formatSrtTimestamp(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const wholeSeconds = seconds % 60;
  return `${pad(hours)}:${pad(minutes)}:${pad(wholeSeconds)},000`;
}

function formatClock(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const wholeSeconds = seconds % 60;
  return `${pad(minutes)}:${pad(wholeSeconds)}`;
}

function pad(value: number): string {
  return value.toString().padStart(2, "0");
}
