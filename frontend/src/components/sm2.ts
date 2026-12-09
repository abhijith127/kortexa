export interface SpacedRepetitionCard {
  id: string;
  question: string;
  answer: string;
  easeFactor: number;
  repetitions: number;
  intervalDays: number;
  dueAt: number;
  createdAt: number;
  lastReviewedAt: number | null;
}

export type ReviewQuality = 0 | 3 | 4 | 5;

export function createFlashcard(question: string, answer: string, now = Date.now()): SpacedRepetitionCard {
  return {
    id: crypto.randomUUID(),
    question,
    answer,
    easeFactor: 2.5,
    repetitions: 0,
    intervalDays: 0,
    dueAt: now,
    createdAt: now,
    lastReviewedAt: null,
  };
}

export function scheduleReview(
  card: SpacedRepetitionCard,
  quality: ReviewQuality,
  reviewedAt = Date.now(),
): SpacedRepetitionCard {
  if (quality !== 0 && quality !== 3 && quality !== 4 && quality !== 5) {
    throw new RangeError("Review quality must be one of 0, 3, 4, or 5.");
  }

  const difficulty = 5 - quality;
  const easeFactor = Math.max(
    1.3,
    card.easeFactor + (0.1 - difficulty * (0.08 + difficulty * 0.02)),
  );
  const repetitions = quality < 3 ? 0 : card.repetitions + 1;
  const intervalDays = quality < 3
    ? 1
    : card.repetitions === 0
      ? 1
      : card.repetitions === 1
        ? 6
        : Math.max(1, Math.round(card.intervalDays * easeFactor));

  return {
    ...card,
    easeFactor,
    repetitions,
    intervalDays,
    dueAt: reviewedAt + intervalDays * 24 * 60 * 60 * 1000,
    lastReviewedAt: reviewedAt,
  };
}

export function parseFlashcardImport(input: string): Array<{ question: string; answer: string }> {
  const lines = input.split(/\r?\n/).filter(line => line.trim());
  if (lines.length === 0) throw new Error("Paste at least one question and answer.");

  const cards = lines.map((line, index) => {
    const separator = line.indexOf("\t");
    if (separator < 0) {
      throw new Error(`Line ${index + 1} needs a tab between the question and answer.`);
    }

    const question = line.slice(0, separator).trim();
    const answer = line.slice(separator + 1).trim();
    if (!question || !answer) {
      throw new Error(`Line ${index + 1} needs both a question and an answer.`);
    }
    if (question.length > 500 || answer.length > 1500) {
      throw new Error(`Line ${index + 1} exceeds the 500-character question or 1,500-character answer limit.`);
    }
    return { question, answer };
  });

  return cards;
}

export function parseGeneratedFlashcards(output: string): Array<{ question: string; answer: string }> {
  const lines = output.split(/\r?\n/);
  const vivaMarker = lines.findIndex(line => /^\s*VIVA\|/.test(line));
  const content = vivaMarker < 0 ? lines : [lines[vivaMarker].replace(/^\s*VIVA\|/, "")];
  if (vivaMarker >= 0) {
    for (const line of lines.slice(vivaMarker + 1)) {
      if (/^(?:AIM|ALGO|CODE|VIVA|SLIDE)\|/.test(line)) break;
      content.push(line);
    }
  }
  const cards: Array<{ question: string; answer: string }> = [];
  let question = "";

  for (const rawLine of content) {
    const line = rawLine.trim();
    if (!line || /^```/.test(line)) continue;
    const questionMatch = line.match(/^(?:Q|Question)\s*\d*[:.)-]\s*(.+)$/i);
    if (questionMatch) {
      if (question) throw new Error("The generated card list contains a question without an answer.");
      question = questionMatch[1].trim();
      continue;
    }

    const answerMatch = line.match(/^(?:A|Answer)\s*\d*[:.)-]\s*(.+)$/i);
    if (answerMatch) {
      if (!question) throw new Error("The generated card list contains an answer without a question.");
      cards.push({ question, answer: answerMatch[1].trim() });
      question = "";
      continue;
    }

    throw new Error("The generated cards were not in the expected Q1:/A1: format. Try generating them again.");
  }

  if (question) throw new Error("The last generated question did not include an answer.");
  if (cards.length === 0) throw new Error("No flashcards were found in the generated response.");
  if (cards.some(card => !card.question || !card.answer)) {
    throw new Error("A generated flashcard was missing its question or answer.");
  }
  return cards;
}

export function isSpacedRepetitionCard(value: unknown): value is SpacedRepetitionCard {
  if (!value || typeof value !== "object") return false;
  const card = value as Partial<SpacedRepetitionCard>;
  return typeof card.id === "string" &&
    typeof card.question === "string" &&
    typeof card.answer === "string" &&
    typeof card.easeFactor === "number" && Number.isFinite(card.easeFactor) && card.easeFactor >= 1.3 &&
    typeof card.repetitions === "number" && Number.isInteger(card.repetitions) && card.repetitions >= 0 &&
    typeof card.intervalDays === "number" && Number.isFinite(card.intervalDays) && card.intervalDays >= 0 &&
    typeof card.dueAt === "number" && Number.isFinite(card.dueAt) &&
    typeof card.createdAt === "number" && Number.isFinite(card.createdAt) &&
    (card.lastReviewedAt === null || (typeof card.lastReviewedAt === "number" && Number.isFinite(card.lastReviewedAt)));
}
