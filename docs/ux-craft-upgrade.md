# Kortexa UX & motion craft upgrade

Source: nine reference lists (UX/animation principles, motion effects, high-craft transitions,
website effects, practical animation tips, psychology principles, design tips, design laws).
Each item is mapped to Kortexa and marked:

- **DONE**: implemented in this pass
- **HAS**: already in Kortexa before this pass
- **LATER**: a good fit, but too big for this pass
- **SKIP**: wrong fit for an AI workspace, or a dark pattern

## 1. 20 principles of UX and animation
| # | Principle | Kortexa change | Status |
|---|---|---|---|
| 1 | Squash & stretch | Send button squashes on press; check pop overshoots | DONE |
| 2 | Anticipation | Buttons dip to 0.97 on press before acting | DONE |
| 3 | Staging the focus | Composer focus ring and dimmed chrome while streaming | HAS |
| 4 | Pose to pose | Keyframed toast/popover states | HAS |
| 5 | Follow through | Toast overshoot settle (`glass-toast-in`) | HAS |
| 6 | Slow in & slow out | Shared tokens: `--ease-out` (enter), `--ease-in-out` (move) | DONE |
| 7 | Moving in arcs | Confetti particles travel on curved paths | DONE |
| 8 | Secondary action | Copy icon blurs while label swaps | DONE |
| 9 | Snappy timing | Press 100ms, hover 150ms, enter 220ms, exit faster than enter | DONE |
| 10 | Exaggerated feedback | Error shake on empty send; streak milestone burst | DONE |
| 11 | Solid drawing in 3D | 3D tilt hover (`useTiltHover`), Skando 3D mascot | HAS |
| 12 | Overall appeal | Layered shadows, tinted grays, balanced headings | DONE |
| 13 | Fitts's law | Send/primary targets of 44px or more | DONE |
| 14 | Bigger hit areas | Pin/delete/sign-out icon buttons get ≥32px hit areas | DONE |
| 15 | Hick's law | Starter grid capped; Skill Matrix is behind one button | HAS |
| 16 | Miller's law | Recent work limited to 3; nudges show one at a time | HAS |
| 17 | Doherty threshold | Instant optimistic UI and shimmer status within 100ms | DONE |
| 18 | Postel's law | Prompt accepts text, files, voice, @skills | HAS |
| 19 | Jakob's law | ChatGPT/Claude-style sidebar + composer layout | HAS |
| 20 | Frequency of use | No animation on high-frequency UI (typing, history rows) | DONE |

## 2. 20 motion design effects
| # | Effect | Kortexa change | Status |
|---|---|---|---|
| 1 | Zoom through | OS boot intro | HAS |
| 2 | Pop-in | Popovers scale from 0.96, not 0 | DONE |
| 3 | Liquid transition | Liquid glass sliders | HAS |
| 4 | Count-up | `RollingNumber` on token bank + streak | DONE |
| 5 | Particles | `burst()` confetti on streak milestones | DONE |
| 6 | Mask transition | Clip-path reveal on new answers | DONE |
| 7 | Kinetic typography | Landing showcase reel | HAS |
| 8 | Shape morph | Prompt morph (`prompt-morph.css`) | HAS |
| 9 | Parallax | Living background pointer parallax | HAS |
| 10 | Glitch | — (would hurt readability) | SKIP |
| 11 | Burst | Confetti burst | DONE |
| 12 | Shape transition | Composer expand notch | HAS |
| 13 | Typewriter | Chat answers now stream for real (see section 9); before this they arrived whole | DONE |
| 14 | Motion trail | Pulse cursor | HAS |
| 15 | Flip | — | LATER |
| 16 | Liquid motion | Glass ripple | HAS |
| 17 | Line draw | Success check draws its stroke | DONE |
| 18 | Overshoot | `--ease-spring` on pops and checks | DONE |
| 19 | Light sweep | Shimmer on the "thinking" telemetry chip | DONE |
| 20 | Impact shake | Error shake | DONE |

## 3. 20 high-craft transitions
| # | Transition | Status |
|---|---|---|
| 1 | 3D tilt | HAS |
| 2 | Number pop-in | DONE (`RollingNumber` digits roll) |
| 3 | Text state swaps | DONE (Copy → Copied blur swap) |
| 4 | Confetti burst | DONE |
| 5 | Gooey plus reveal | LATER (composer attach menu) |
| 6 | Icon swap | DONE (copy/check, pin star) |
| 7 | Success check | DONE (stroke-draw check) |
| 8 | Avatar group hover | SKIP (no multi-user surface yet) |
| 9 | Card stack hover | DONE (starter cards lift + layered shadow) |
| 10 | Error state shake | DONE |
| 11 | Input clear with dissolve | DONE (composer clears with blur/fade after send) |
| 12 | Skeleton loader and reveal | DONE (`.craft-skeleton` + glass-loading) |
| 13 | Text reveal | DONE (answer mask reveal) |
| 14 | Shimmer text | DONE |
| 15 | Organic shimmer | HAS (living background) |
| 16 | Dropdown menu morph | HAS (top-bar popovers) |
| 17 | Toast open/close | DONE (undo toast for chat deletion) |
| 18 | Like button | DONE (pin star pops) |
| 19 | Learn more hover | DONE (arrow nudges on recent items) |
| 20 | Checkbox check | DONE (global animated checkbox) |

## 4. 10 website effects AI won't add (landing-page effects)
Galaxy hover, sky tear, heat map, ASCII reveal, eyes that follow you (Skando already watches the
cursor: HAS), video ribbon, halftone hover, swimming pixel animals, season swap, zoom into screen.
These suit a marketing landing page, not a daily workspace. **LATER**, for the login page only.

## 5. 20 practical animation tips
| # | Tip | Status |
|---|---|---|
| 1 | Scale buttons to 0.97 | DONE |
| 2 | Don't animate from scale 0 | DONE |
| 3 | Don't animate next tooltip | DONE (tooltip delay only on first) |
| 4 | Origin-aware popovers | DONE (`transform-origin` per side) |
| 5 | Keep animations fast | DONE (≤ 300ms UI) |
| 6 | Don't animate key presses | DONE (composer input not animated) |
| 7 | Don't animate frequent UI | DONE (history rows: stagger only on first paint) |
| 8 | Hover parent, move child | DONE (recent item arrow, starter icon) |
| 9 | Enlarge small tap areas | DONE (`::before` hit-area extender) |
| 10 | Ease-out to enter and exit | DONE |
| 11 | Ease-in-out for moving UI | DONE (sidebar collapse) |
| 12 | No hover on touch screens | DONE (`@media (hover: hover)`) |
| 13 | Custom easing | DONE (token curves) |
| 14 | Blur between icons | DONE |
| 15 | Chain with a stagger | HAS (`--motion-index`) |
| 16 | Swap elements in place | DONE (icon swap uses a grid stack, no layout jump) |
| 17 | Move along arcs | DONE (confetti) |
| 18 | Scale and shadow mid-air | DONE (card lift raises shadow) |
| 19 | Roll numbers, don't swap | DONE |
| 20 | Fix shaky animations | DONE (`will-change`/`backface-visibility` on transforms, `translateZ(0)`) |

## 6. 20 psychology principles
Ethical uses only. Loss aversion, FOMO, scarcity, sunk cost and decoy pricing are **SKIP**: they are
dark patterns that undermine trust in a study tool.
| Principle | Kortexa change | Status |
|---|---|---|
| Variable reward | Milestone confetti (3/7/14/30-day streaks) | DONE |
| Endowed progress / goal-gradient | Streak ring already starts partly filled | HAS |
| Commitment & consistency / identity habits | Study streak + weekly recap | HAS |
| Fresh start effect | "New week" framing in weekly recap | LATER |
| IKEA effect | My Creations library | HAS |
| Curiosity gap / loading the trigger | Proactive nudge card, daily brief | HAS |
| Social proof / status / social currency | — | LATER (needs sharing) |
| Framing | "0t Ready" token framing | HAS |
| Tamagotchi effect | Skando companion | HAS |
| Reciprocity | Free 10k pool before BYOK | HAS |

## 7. 20 practical design tips
| # | Tip | Status |
|---|---|---|
| 1 | Left-align long text | HAS |
| 2 | Text fills half the button | DONE (padding tokens) |
| 3 | Body text regular weight | DONE |
| 4 | Tint grays blue | HAS (slate tokens) |
| 5 | Keep Delete far from Save | DONE (deletion is undoable; delete sits apart from pin) |
| 6 | Tight headline line height | DONE (`line-height: 1.1`, `text-wrap: balance`) |
| 7 | Layer shadows | DONE (`--shadow-layered-*`) |
| 8 | Sentence case | DONE ("New session", "Skill matrix", "My creations") |
| 9 | Tint text on color | DONE |
| 10 | Align on baseline | DONE (sidebar footer) |
| 11 | Labels, not placeholders | HAS (aria-labels) |
| 12 | One hue per color | HAS |
| 13 | More padding on sides | DONE |
| 14 | Say what buttons do | DONE ("Sign out" label/aria) |
| 15 | More space above headings | DONE |
| 16 | Mute colors in dark mode | HAS |
| 17 | Right-align / tabular numbers | DONE (`tabular-nums`) |
| 18 | Gap = small text height | DONE |
| 19 | CTA in empty states | DONE (sidebar empty state gets "Start a session") |
| 20 | Bigger landing CTAs | HAS (Continue with Google) |

## 8. 20 design laws
| Law | Status |
|---|---|
| Aesthetic-usability, Prägnanz, Occam's razor | DONE (one craft layer, consistent tokens) |
| Proximity, common region, similarity, uniform connectedness | HAS (glass cards group content) |
| Von Restorff | HAS (primary "New session" is the only gradient button) |
| Zeigarnik / goal-gradient | HAS (streak ring) |
| Tesler's law | HAS (AUTO model routing) |
| Serial position | DONE (New session first, account last) |
| Progressive disclosure | HAS (composer expands on demand) |
| Recognition over recall | HAS (@-skills menu, command palette) |
| Pareto | HAS (starters cover top tasks) |
| Parkinson's law | HAS (Pomodoro) |
| Paradox of the active user | HAS (no forced tour; replayable intro) |
| Cognitive load | DONE (emoji glyphs replaced by consistent SVG icons) |
| Default effect | HAS (AUTO model, Balanced depth) |
| Peak-end rule | DONE (answer finishes with a check pop; milestone bursts) |

## 9. Agent run pass (second pass)
Same nine lists, applied to what an agent run feels like. Motion uses 100/150/200/300ms and
transform/opacity only; everything honours reduced motion.

| # | Feature | Where | Status |
|---|---|---|---|
| 1 | Live working state: shimmer label, route chip, elapsed seconds | `components/agent/AgentUI.tsx` | DONE |
| 2 | Skeleton lines until the first text arrives, then the text itself | `WorkingState` | DONE |
| 3 | Clean stop: partial text kept, "Stopped.", Edit prompt button; stopped turns are not counted as answers | `App.tsx` `stopProcessing` | DONE |
| 4 | Drawn "Done" check on a fresh answer; failure keeps the existing shake and Retry | `DoneMark` | DONE |
| 5 | Steps panel: count, rotating chevron, staggered rows | `StepsPanel.tsx` | DONE |
| 6 | "Saved +N tokens" counts up once on a fresh answer | `CountUp` | DONE |
| 7 | Approval card: target as the title, Deny apart from Allow, outcome shown with a check or error tone | `ActionGate.tsx` | DONE |
| 8 | Good/bad answer buttons, stored in this browser only (not synced) | `AnswerFeedback` | DONE |
| 9 | Command palette grows from its trigger, one highlight slides between rows, empty search offers "Ask Kortexa" | `CommandPalette.tsx` | DONE |
| 10 | Attach button rotates to a cross and its menu unfolds | `styles/agent.css` | DONE |
| 11 | Frost lens over the login headline (mouse only) | `FrostLens.tsx` | DONE |
| 12 | Real answer streaming | below | DONE |

### Streaming
`POST /process` with `Accept: text/event-stream` returns `delta` events (text), a `reset` event if a
provider fails part-way and the next one starts over, and one final `done` event carrying the same
status and JSON body as a normal request. Without that header nothing changes.

- Streamed only for providers that report token usage on streams (Groq, Google, OpenRouter, Cerebras,
  Mistral, NVIDIA), so the quota ledger stays exact. Every other provider returns the whole answer.
- Not streamed: compound questions, Council, and "refine" answers, which are reworked after the draft.
- A stream that errors or ends without a finish marker is a provider failure, so a cut-off answer is
  never cached as complete.
- Tests: `gates/providerStream.test.ts`, `router/processStream.test.ts`, `lib/processStream.test.ts`.

## 10. Answer style and agent polish (third pass)
Sources: design terms, animation, background and AI-trend lists.

- **Answers are text on the page**, not boxes: no card, border or "Answer" header; code and tables keep a surface.
  Lines are capped near 70 characters with balanced wrapping (`styles/agent.css`).
- **Typing effect everywhere**: `useTypewriter` reveals fresh answers word by word with a caret; streamed
  text goes through the same typer so lists, code and maths build up live. Click or Esc skips to the end.
  The action row fades in after the last word. Reduced motion shows the answer at once.
- **Intro plays once per account**, on the first arrival in the workspace (`kortexa-intro-seen:<account>` in
  local storage). It never plays on the login page or after later sign-ins; Replay stays in the top bar.
- **Login**: the frost lens is gone; a soft light follows the cursor behind the headline (`CursorLight`).
- **Agent**: Esc stops a run, ↑ in an empty composer recalls the last prompt, "Jump to latest" appears when
  you scroll away from a streaming answer, honest wait messages at 8s and 20s, a live dot with a running
  token estimate, code blocks with a language label and Copy, palette combobox semantics and a 160ms exit
  (20% quicker than its 200ms entrance), and the tab title shows "Writing…" then "Answer ready".
- Already in place, so unchanged: safe-area padding on the phone tab bar.
- Skipped on purpose: dithering, ASCII, cream and pixel-loader looks (decoration, no job in a work tool).

## 11. Screen-by-screen pass (fourth pass)
- **Login:** headline and copy say what the agent does; showcase tabs renamed to outcomes (Overview, Free tools, Code fixes, Workspace).
- **Sidebar:** sessions grouped Today / Yesterday / This week / Earlier (device-local activity); the plan card is a quiet "See plans" link until under 40% of the budget is left.
- **Palette:** New chat, Open last session, Replay the intro.
- **Home:** starter prompts built from your own data (exam, low attendance, due flashcards); attendance ring on its card.
- **Composer:** unsent text is saved per session and restored.
- **Thread:** meta chip shows just the cost (full detail in its tooltip); at most three follow-ups.
- **Answers:** Shorter / Simpler / More detail rewrites on the latest answer.
- **Keys:** show/hide and an "Ends in …1234" preview. Global focus ring; 44px targets on touch; composer clears the home indicator.
- **Also built (fifth pass):** login pricing folds into one "Compare plans" line; links in an answer show as a Sources row; an Edit button on your own messages puts the text back in the composer (it resends as a new message, not a branch); failures say in plain words what happened.
- Not done: branching edits, live steps while working (the server only reports steps at the end), Studio diff view, Skills hub "last used", a "test my key" call (needs a backend route), light-theme audit, top-bar chip trim.

## 13. Entry page and logo (seventh pass)
- **Logo:** new `KortexaMark` (a K drawn as a fork with a node at each branch) replaces the plain "k" tile on the entry page, loading screen and Studio; `public/favicon.svg` added (it was referenced but missing).
- **Entry page** (`pages/Landing.tsx`): sticky nav, hero with a word flow ("Your study agent that can solve maths for free / plan your exams / ..."), a two-row tool ribbon, a feature explorer (8 features with a typed demo), how-it-works with a cost ladder, privacy, plans, final call to action and footer.
- **Every control works:** nav and footer links scroll to their section, "Sign in" and "Start free" focus the Google button, the eyebrow chip jumps to Privacy, flow dots pick a phrase, ribbon pills open their feature, feature tabs support arrow keys, the mobile menu opens and closes.
- Demo texts are labelled "Example". Motion is transform and opacity only; reduced motion shows static content.

## 14. Entry page flow (eighth pass)
Guided by the ui-ux-pro-max "scroll-triggered storytelling" pattern (chapters, progress indicator, readable without the effects, reduced-motion final state). The skill's suggested gold-on-black palette was not used; Kortexa keeps its violet and cyan.
- **A prompt that sends itself:** the hero prompt box types an example, presses send, and its words fly along curved paths to the sign-in card (each word has its own curve, speed, easing and sway; the card rings when they arrive). The reply then types in under the box. The headline phrase, the dots and the example stay in step; hover pauses it.
- **Different movement per element:** headline words rise one by one; the explorer list slides in from the left and its panel from the right; privacy cards alternate left and right; the final call to action scales in; a "your prompt" chip travels across the three steps and the cost bars fill.
- **Orientation:** a hairline progress bar under the nav and, from 1360px up, a chapter rail (Ask, Explore, Route, Trust, Plans) that follows the scroll and jumps on click.
- **Motion rules:** transform and opacity only; the word flight is driven by one requestAnimationFrame loop that stops when no words are in the air; reduced motion shows the final state and skips the flight.

## 15. 3D entry page (ninth pass)
- **One WebGL stage behind the whole page** (`pages/landing3d.tsx`, three.js, already a dependency): a glass Kortexa K built from a stem, two arms and three glowing nodes, lit by an environment map and two coloured rim lights. It follows the scroll from chapter to chapter, comes apart across "Route" (the arms and nodes drift out and the nodes pulse in sequence, like a prompt being routed), and re-forms on the closing call to action. The pointer tilts it.
- **Depth:** 14 word tokens (Ask, 0 tokens, CGPA, ∫ x²…) float at five depths and scroll at different speeds (parallax), over a receding grid and dust. Visual grammar follows the intro film's Dark Tech Keynote engine: near-black ground, thin grid, one accent. The film's own canvas engine is video-only, so it was referenced, not reused.
- **3D in the DOM too:** sections tilt in from 3D space (rotateX / rotateY with perspective), headline words flip up, and the feature panel and privacy cards lean toward the pointer on hover.
- Easing is time-based so the K settles the same on slow frames. Reduced motion draws one still frame. Light and dark both re-colour live (fog, grid, tokens, glow). The canvas is `aria-hidden` and is skipped if WebGL is unavailable.
