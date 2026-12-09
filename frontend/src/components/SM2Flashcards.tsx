import { LiquidGlassSlider } from "./ui/LiquidGlassSlider";
import { useEffect, useMemo, useState } from "react";
import {
  createFlashcard,
  isSpacedRepetitionCard,
  parseGeneratedFlashcards,
  parseFlashcardImport,
  scheduleReview,
  type ReviewQuality,
  type SpacedRepetitionCard,
} from "./sm2";

interface SM2FlashcardsProps {
  storageKey: string;
  onGenerate: (
    prompt: string,
    onComplete: (result: { output: string } | { error: string }) => void,
  ) => Promise<void>;
  onClose: () => void;
}

type FlashcardView = "deck" | "review";

const reviewRatings: Array<{ label: string; quality: ReviewQuality; explanation: string }> = [
  { label: "Again", quality: 0, explanation: "Forgot it" },
  { label: "Hard", quality: 3, explanation: "Difficult recall" },
  { label: "Good", quality: 4, explanation: "Recalled correctly" },
  { label: "Easy", quality: 5, explanation: "Instant recall" },
];

export function SM2Flashcards({ storageKey, onGenerate, onClose }: SM2FlashcardsProps) {
  const [cards, setCards] = useState<SpacedRepetitionCard[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [storageReady, setStorageReady] = useState(false);
  const [storageError, setStorageError] = useState("");
  const [view, setView] = useState<FlashcardView>("deck");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [importText, setImportText] = useState("");
  const [formError, setFormError] = useState("");
  const [generationTopic, setGenerationTopic] = useState("");
  const [generationCount, setGenerationCount] = useState("5");
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationError, setGenerationError] = useState("");
  const [generationStatus, setGenerationStatus] = useState("");
  const [isAnswerShown, setIsAnswerShown] = useState(false);
  const [reviewedThisSession, setReviewedThisSession] = useState(0);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (!Array.isArray(parsed) || !parsed.every(isSpacedRepetitionCard)) {
          throw new Error("The saved deck format is invalid.");
        }
        setCards(parsed);
      }
      setStorageReady(true);
      setStorageError("");
    } catch (error) {
      setStorageReady(false);
      setStorageError(error instanceof Error
        ? `Saved flashcards could not be loaded: ${error.message}`
        : "Saved flashcards could not be loaded.");
    } finally {
      setIsLoaded(true);
    }
  }, [storageKey]);

  useEffect(() => {
    if (!isLoaded || !storageReady) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(cards));
      setStorageError("");
    } catch (error) {
      setStorageReady(false);
      setStorageError(error instanceof Error
        ? `Flashcards could not be saved in this browser: ${error.message}`
        : "Flashcards could not be saved in this browser.");
    }
  }, [cards, isLoaded, storageKey, storageReady]);

  const dueCards = useMemo(
    () => cards
      .filter(card => card.dueAt <= Date.now())
      .sort((first, second) => first.dueAt - second.dueAt || first.createdAt - second.createdAt),
    [cards],
  );
  const nextCard = dueCards[0];

  useEffect(() => {
    setIsAnswerShown(false);
  }, [nextCard?.id]);

  const addCard = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedQuestion = question.trim();
    const trimmedAnswer = answer.trim();
    if (!trimmedQuestion || !trimmedAnswer) {
      setFormError("Add both a question and its answer.");
      return;
    }
    if (cards.length >= 200) {
      setFormError("This deck has reached the 200-card limit.");
      return;
    }

    setCards(current => [...current, createFlashcard(trimmedQuestion, trimmedAnswer)]);
    setQuestion("");
    setAnswer("");
    setFormError("");
  };

  const importCards = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      const imported = parseFlashcardImport(importText);
      if (cards.length + imported.length > 200) {
        throw new Error("Importing these cards would exceed the 200-card deck limit.");
      }
      const newCards = imported.map(card => createFlashcard(card.question, card.answer));
      setCards(current => [...current, ...newCards]);
      setImportText("");
      setFormError("");
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "The cards could not be imported.");
    }
  };

  const generateCards = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const topic = generationTopic.trim();
    if (!topic) {
      setGenerationError("Enter a subject or topic for the flashcards.");
      return;
    }
    if (cards.length >= 200) {
      setGenerationError("This deck has reached the 200-card limit.");
      return;
    }

    setIsGenerating(true);
    setGenerationError("");
    setGenerationStatus("");
    const prompt = [
      "Create a concise study deck of question-and-answer flashcards.",
      `Subject or topic: ${topic}`,
      `Number of cards: ${generationCount}`,
      "Focus on distinct, useful facts and concepts. Keep each question and answer to one line, make answers self-contained, and do not invent facts or syllabus-specific requirements.",
      "Return only a VIVA| block in this exact format, with numbered pairs and no Markdown:",
      "VIVA|",
      "Q1: question",
      "A1: answer",
      "Q2: question",
      "A2: answer",
    ].join("\n\n");

    void onGenerate(prompt, result => {
      setIsGenerating(false);
      if ("error" in result) {
        setGenerationError(result.error);
        return;
      }

      try {
        const generated = parseGeneratedFlashcards(result.output);
        if (cards.length + generated.length > 200) {
          throw new Error("The generated cards would exceed the 200-card deck limit.");
        }
        setCards(current => [
          ...current,
          ...generated.map(card => createFlashcard(card.question, card.answer)),
        ]);
        setGenerationTopic("");
        setGenerationStatus(`Added ${generated.length} generated card${generated.length === 1 ? "" : "s"} to your deck.`);
      } catch (error) {
        setGenerationError(error instanceof Error ? error.message : "The generated cards could not be added.");
      }
    });
  };

  const rateCard = (quality: ReviewQuality) => {
    if (!nextCard || !isAnswerShown) return;
    setCards(current => current.map(card => card.id === nextCard.id
      ? scheduleReview(card, quality)
      : card));
    setReviewedThisSession(current => current + 1);
    setIsAnswerShown(false);
  };

  const removeCard = (id: string) => {
    setCards(current => current.filter(card => card.id !== id));
  };

  return (
    <div
      className="sm2-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="sm2-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sm2-title"
      >
        <header className="sm2-header">
          <div>
            <span className="eyebrow">STUDENT TOOL · SPACED REPETITION</span>
            <h2 id="sm2-title">SM-2 Flashcards</h2>
            <p>Build a deck, review from memory, and let each rating set the next due date.</p>
          </div>
          <button type="button" className="profile-close" onClick={onClose} aria-label="Close SM-2 Flashcards">
            ×
          </button>
        </header>

        <div className="sm2-summary" aria-label="Deck summary">
          <div><strong>{cards.length}</strong><span>Cards</span></div>
          <div><strong>{dueCards.length}</strong><span>Due now</span></div>
          <div><strong>{reviewedThisSession}</strong><span>Reviewed this session</span></div>
          <span className="sm2-storage-label">{storageReady ? "Saved on this device" : "Session only"}</span>
        </div>

        {storageError && <p className="sm2-storage-error" role="alert">{storageError} This session can continue, but changes may not persist.</p>}

        <nav className="sm2-tabs" aria-label="Flashcard views">
          <LiquidGlassSlider label="Flashcard view" value={view} onChange={setView} options={[{ value: "deck", label: "My deck" }, { value: "review", label: "Review" }]} />
        </nav>

        {view === "deck" ? (
          <div className="sm2-deck-view">
            <div className="sm2-create-grid">
              <form className="sm2-card-form" onSubmit={addCard}>
                <h3>Add a card</h3>
                <label className="sm2-field">
                  <span>Question</span>
                  <textarea
                    value={question}
                    onChange={event => {
                      setQuestion(event.target.value);
                      setFormError("");
                    }}
                    maxLength={500}
                    rows={2}
                    placeholder="What should you recall?"
                    required
                  />
                </label>
                <label className="sm2-field">
                  <span>Answer</span>
                  <textarea
                    value={answer}
                    onChange={event => {
                      setAnswer(event.target.value);
                      setFormError("");
                    }}
                    maxLength={1500}
                    rows={3}
                    placeholder="Write the concise answer."
                    required
                  />
                </label>
                <button type="submit" className="attendance-save-button" disabled={!isLoaded || isGenerating}>Add to deck</button>
              </form>

              <form className="sm2-import-form" onSubmit={importCards}>
                <h3>Import several cards</h3>
                <p>One card per line: question, then a tab, then its answer.</p>
                <label className="sm2-field">
                  <span>Tab-separated cards</span>
                  <textarea
                    value={importText}
                    onChange={event => {
                      setImportText(event.target.value);
                      setFormError("");
                    }}
                    maxLength={10000}
                    rows={6}
                    placeholder={"What does CPU stand for?\tCentral Processing Unit\nWhat is a primary key?\tA column (or set of columns) that uniquely identifies each row."}
                  />
                </label>
                <button type="submit" className="quiet-button" disabled={!isLoaded || isGenerating}>Import cards</button>
              </form>
            </div>

            <form className="sm2-generate-form" onSubmit={generateCards}>
              <div>
                <h3>Generate with AI</h3>
                <p>AI-generated cards are added directly to this deck for spaced review.</p>
              </div>
              <label className="sm2-field">
                <span>Topic</span>
                <input
                  value={generationTopic}
                  onChange={event => {
                    setGenerationTopic(event.target.value);
                    setGenerationError("");
                  }}
                  maxLength={300}
                  placeholder="e.g. Binary search trees"
                  required
                />
              </label>
              <label className="sm2-field">
                <span>Cards</span>
                <select value={generationCount} onChange={event => setGenerationCount(event.target.value)}>
                  <option value="5">5 cards</option>
                  <option value="8">8 cards</option>
                  <option value="10">10 cards</option>
                </select>
              </label>
              <button type="submit" className="attendance-save-button" disabled={isGenerating || !isLoaded}>
                {isGenerating ? "Generating…" : "Generate cards"}
              </button>
              {generationError && <p className="sm2-form-error" role="alert">{generationError}</p>}
              {generationStatus && <p className="sm2-success" role="status">{generationStatus}</p>}
              <small>Uses your configured AI provider and its usual token quota.</small>
            </form>

            {formError && <p className="sm2-form-error" role="alert">{formError}</p>}

            <section className="sm2-card-list" aria-label="Saved flashcards">
              <div className="sm2-list-heading">
                <h3>Your cards</h3>
                <span>{cards.length}/200</span>
              </div>
              {cards.length === 0 ? (
                <p className="sm2-empty">Add a card or import a tab-separated list to start your deck.</p>
              ) : (
                cards.map(card => (
                  <article className="sm2-list-card" key={card.id}>
                    <div className="sm2-list-card-copy">
                      <strong>{card.question}</strong>
                      <p>{card.answer}</p>
                      <small>
                        {card.lastReviewedAt === null
                          ? "New · due now"
                          : `${card.repetitions} successful review${card.repetitions === 1 ? "" : "s"} · next ${formatDueDate(card.dueAt)}`}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="sm2-remove-button"
                      onClick={() => removeCard(card.id)}
                      aria-label={`Remove flashcard: ${card.question}`}
                    >
                      Remove
                    </button>
                  </article>
                ))
              )}
            </section>
          </div>
        ) : (
          <section className="sm2-review-view" aria-label="Flashcard review">
            {nextCard ? (
              <>
                <div className="sm2-review-heading">
                  <span className="eyebrow">REVIEW {reviewedThisSession + 1}</span>
                  <span>{dueCards.length} due</span>
                </div>
                <button
                  type="button"
                  className={`sm2-review-card${isAnswerShown ? " revealed" : ""}`}
                  onClick={() => setIsAnswerShown(value => !value)}
                  aria-expanded={isAnswerShown}
                >
                  <span>{isAnswerShown ? "ANSWER" : "QUESTION"}</span>
                  <strong>{isAnswerShown ? nextCard.answer : nextCard.question}</strong>
                  <small>{isAnswerShown ? "Tap to show the question" : "Try to recall it, then reveal the answer"}</small>
                </button>
                <div className="sm2-rating-row">
                  {reviewRatings.map(rating => (
                    <button
                      type="button"
                      className={`sm2-rating sm2-rating-${rating.label.toLowerCase()}`}
                      key={rating.label}
                      disabled={!isAnswerShown}
                      onClick={() => rateCard(rating.quality)}
                    >
                      <strong>{rating.label}</strong>
                      <small>{rating.explanation}</small>
                    </button>
                  ))}
                </div>
                <p className="sm2-schedule-hint">Again resets the repetition count. Hard, Good, and Easy schedule the next review using SM-2 intervals.</p>
              </>
            ) : cards.length === 0 ? (
              <div className="sm2-empty sm2-review-empty">
                <h3>Your deck is empty</h3>
                <p>Add or import cards in My deck before starting a review.</p>
                <button type="button" className="attendance-save-button" onClick={() => setView("deck")}>Build my deck</button>
              </div>
            ) : (
              <div className="sm2-empty sm2-review-empty">
                <h3>You're all caught up</h3>
                <p>No cards are due. Your next review is {formatDueDate(Math.min(...cards.map(card => card.dueAt)))}.</p>
                <button type="button" className="quiet-button" onClick={() => setView("deck")}>View my deck</button>
              </div>
            )}
          </section>
        )}

        <footer className="sm2-footer">
          <span>Cards are stored locally in this browser and are not synced to other devices.</span>
          <button type="button" className="quiet-button" onClick={onClose}>Close</button>
        </footer>
      </section>
    </div>
  );
}

function formatDueDate(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
