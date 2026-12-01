// Table Read data contract — Zod schemas (source of truth).
//
// Mirrors docs/tableread-data-contract.md §1 (core types), §2 (generation /
// review types), and §2a (LLM operation schemas). Pydantic mirrors live in
// apps/api/schemas.py; `scripts/check_contract.py` diffs the two on every PR
// (CLAUDE.md hard rule 3). Section numbers below match the doc so a diff
// against the doc is easy to eyeball.
//
// A final "Storage (§3) — persisted-state envelope" section adds Snapshot /
// SuggestionHistoryEntry / PersistedState. These are NOT part of the §1/§2/§2a
// diff surface (data contract §5 scopes the CI schema diff to §1, §2, §2a
// only) — they exist purely so the fixture's full envelope
// (project/ledger/snapshots/consistencyFlags/changeSets/suggestionHistory)
// can be validated end-to-end. Their shape is inferred directly from the §3
// storage table description (column names) plus the fixture's own shape,
// which agree exactly — see the task report for details.

import { z } from 'zod'

// ─────────────────────────────────────────────────────────────────────────
// §1. Core types
// ─────────────────────────────────────────────────────────────────────────

export const Id = z.string().min(1) // "scene-1", "beat-1-2", "fact-04", "char-marta"
export type Id = z.infer<typeof Id>

export const ShowFormat = z.object({
  genre: z.enum(['drama', 'comedy', 'dramedy']),
  runtimeMinutes: z.number().int().positive(),
  actCount: z.number().int().min(1).max(6),
  coldOpen: z.boolean(),
  tag: z.boolean(),
  serialization: z.number().min(0).max(1),
})
export type ShowFormat = z.infer<typeof ShowFormat>

export const Character = z.object({
  id: Id,
  name: z.string(),
  locked: z.boolean().default(false),
  // Alternate names/nicknames the script uses for this character (T-continuity
  // §1: infer_story_entities resolves these against existing characters
  // before minting a new one). Defaults to [] so pre-existing docs validate.
  aliases: z.array(z.string()).default([]),
  embodiment: z.string(),
  presentation: z.string(),
  hiding: z.string(),
  traits: z.string(),
  seriesArc: z.string(),
  // T7.31 — Ledger People profile prose (separate from craft fields above).
  // Defaults keep pre-existing docs / fixture validating without migration.
  summary: z.string().default(''),
  bio: z.string().default(''),
})
export type Character = z.infer<typeof Character>

export const Relationship = z.object({
  between: z.tuple([Id, Id]),
  label: z.string(),
  reallyLike: z.string(),
  locked: z.boolean().default(false),
})
export type Relationship = z.infer<typeof Relationship>

// T7.19 — extends the original `{ text, locked }` bible entry with
// structured limit/cost/exception fields plus one evidence citation
// (design doc "WorldRule"). All new fields default so pre-existing docs
// (and the fixture's original two-field rules) still validate unchanged.
export const WorldRule = z.object({
  text: z.string(),
  locked: z.boolean().default(false),
  limit: z.string().default(''),
  cost: z.string().default(''),
  exception: z.string().default(''),
  evidenceSceneId: Id.nullable().default(null),
  evidenceQuote: z.string().default(''),
})
export type WorldRule = z.infer<typeof WorldRule>

export const SeriesBible = z.object({
  existentialQuestion: z.object({
    text: z.string(),
    locked: z.boolean().default(false),
  }),
  worldRules: z.array(WorldRule),
  storiesToAvoid: z.array(z.string()),
  characters: z.array(Character),
  relationships: z.array(Relationship),
  audienceGoals: z.array(z.string()),
  narratorGoals: z.array(z.string()),
  worldQA: z.array(
    z.object({
      q: z.string(),
      a: z.string(),
      locked: z.boolean().default(false),
    }),
  ),
})
export type SeriesBible = z.infer<typeof SeriesBible>

// `objective` is what the character is actually pursuing — unchanged meaning,
// so pre-existing docs keep working. `statedObjective` is what they claim to
// be pursuing when that differs; empty (the default) means there is no gap,
// which is the common case. A non-empty `statedObjective` IS the ulterior
// motive: the drama lives in the distance between the two.
//
// `concealed` separates the two ways that gap arises — deliberate deception
// (true) from self-deception or a want the character can't yet articulate
// (false). A dramaturg treats those very differently, and it is not
// recoverable from the two strings alone.
export const Motivation = z.object({
  characterId: Id,
  objective: z.string(),
  stakes: z.string(),
  obstacle: z.string(),
  statedObjective: z.string().default(''),
  concealed: z.boolean().default(false),
})
export type Motivation = z.infer<typeof Motivation>

export const Beat = z.object({
  id: Id,
  index: z.number().int().min(0),
  locked: z.boolean().default(false),
  whatHappens: z.string(),
  audienceLearns: z.string(),
  audienceFeels: z.string(),
  scriptText: z.string().default(''),
  scriptLocked: z.boolean().default(false),
  // T10.1 — the beat from the character's side: who drives it, the tactic as
  // an action verb, whom it is aimed at, and how they answer. Import fills
  // them (segment_scene returns names; the server resolves them to ids, and an
  // unknown or ambiguous name stays null). Authored and generated beats leave
  // them empty; read-only in the UI.
  actorCharacterId: Id.nullable().default(null),
  actionVerb: z.string().default(''),
  targetCharacterId: Id.nullable().default(null),
  reaction: z.string().default(''),
  // T10.9 — the import's reading of what the beat does for the story:
  // `kernel`, the story's logic breaks without it (Chatman); `pressureChoice`,
  // a character makes a real choice under pressure here (McKee). null = not
  // read (authored, generated and pre-T10.9 beats, and import's synthetic
  // beats), kept apart from false = read as neither. Read-only in Plan.
  kernel: z.boolean().nullable().default(null),
  pressureChoice: z.boolean().nullable().default(null),
})
export type Beat = z.infer<typeof Beat>

// T10.1 — a value's charge as a scene opens or closes (McKee / Story Grid
// polarity; "mixed" is their +/−).
export const Charge = z.enum(['positive', 'negative', 'mixed'])
export type Charge = z.infer<typeof Charge>

// T10.2 — a TV room's strands: A the main story, B the second, C and D
// lesser strands or a runner. Import infers them (`infer_narrative_promises`).
export const StorylineId = z.enum(['A', 'B', 'C', 'D'])
export type StorylineId = z.infer<typeof StorylineId>

export const Scene = z.object({
  id: Id,
  index: z.number().int().min(0),
  // 0 = cold open; the tag is the act after the last act (actCount + 1 with a
  // cold open, actCount without) when format.tag (T10.7)
  act: z.number().int().min(0),
  storyline: StorylineId.default('A'), // import infers it (T10.2); writer tagging is v2
  locked: z.boolean().default(false),
  location: z.string(),
  time: z.string(),
  socialSituation: z.string(),
  whatHappens: z.string(),
  audienceLearns: z.string(),
  audienceFeels: z.string(),
  motivations: z.array(Motivation),
  beats: z.array(Beat),
  // T10.1 — the scene's turn: the value at stake, its charge as the scene
  // opens and closes, and the pressure that forces the scene now. Import
  // readings only (authored scenes leave them empty); whether the scene turns
  // is derived where shown (both charges set and different), never stored.
  valueAtStake: z.string().default(''),
  chargeIn: Charge.nullable().default(null),
  chargeOut: Charge.nullable().default(null),
  whyNow: z.string().default(''),
})
export type Scene = z.infer<typeof Scene>

// T7.24 — a relative or absolute time marker between scenes, inferred from
// scene slugline time-of-day text on import (fountain.timeline.
// merge_timeline_anchors). Display-only in MVP: the as-of filter stays
// scene-index-based (design doc T7.24) — anchors never reorder scenes.
export const TimelineAnchor = z.object({
  afterSceneId: Id, // the scene this time jump happens after
  label: z.string(), // e.g. "Three days later"
  kind: z.enum(['relative', 'absolute']),
  quote: z.string().default(''), // verbatim slugline/action text evidence
})
export type TimelineAnchor = z.infer<typeof TimelineAnchor>

// T7.25 — a scene-anchored relationship snapshot (design doc "Scene-anchored
// rows"). `seriesBible.relationships` stays the single current/baseline
// label per pair; `relationshipStates` is the timeline of when/where that
// (or an earlier) label was evidenced, one row per `InferredRelationship`
// evidence citation (fountain.characters.merge_inferred_entities) — no
// separate classifier call. "Latest state with sceneId <= k" is the as-of
// read (design doc); MVP has no dedicated as-of endpoint yet.
export const RelationshipState = z.object({
  between: z.tuple([Id, Id]),
  label: z.string(),
  sceneId: Id,
  quote: z.string().default(''),
})
export type RelationshipState = z.infer<typeof RelationshipState>

// T7.26 — object custody / location continuity (design doc "simpler MVP"
// path): one row per state/event ledger fact whose text names an object's
// hiding/storage location, inferred deterministically from already-
// extracted fact text (fountain.object_states) — no new LLM call.
// `holderCharacterId` is unset in this MVP cut (location-only signal); the
// field exists so a future holder-tracking pass has nowhere else to add.
export const ObjectState = z.object({
  name: z.string(),
  holderCharacterId: Id.nullable(),
  locationLabel: z.string(),
  sceneId: Id,
  quote: z.string().default(''),
})
export type ObjectState = z.infer<typeof ObjectState>

// Shared by the Narrative Map's ThreadMovement and the thread ledger's
// StoryThreadMovement (T10.3): the map is retiring, the enum stays.
export const ThreadMovementPhase = z.enum([
  'setup',
  'escalation',
  'reversal',
  'reveal',
  'payoff',
  'aftermath',
])
export type ThreadMovementPhase = z.infer<typeof ThreadMovementPhase>

// T10.3 — how a paid-off thread is closed (Petrović): plot, the question is
// answered on screen; story, answered by consequence; thematic, answered by
// meaning rather than event; parametric, answered by form (a repeated image,
// a callback).
export const ThreadClosureLevel = z.enum([
  'plot',
  'story',
  'thematic',
  'parametric',
])
export type ThreadClosureLevel = z.infer<typeof ThreadClosureLevel>

// T10.3 — one scene where a thread appears and what changed for it there. The
// same shape is the model's output (NarrativePromises.threads[].movements) and
// the stored row: scene and beat ids come from the supplied spine, and the
// server drops rows whose scene is not in the episode, nulls a beat outside
// that scene, keeps the first row per (scene, phase) and sorts by scene order
// then beat index (drama_manager.promises).
export const StoryThreadMovement = z.object({
  sceneId: Id,
  beatId: Id.nullable(),
  phase: ThreadMovementPhase,
  summary: z.string(),
})
export type StoryThreadMovement = z.infer<typeof StoryThreadMovement>

// T7.19 — a narrative setup/payoff arc, MVP-scoped to the episode it lives
// on (design doc "StoryThread"; non-goal: cross-episode threads).
// `status` is a single lifecycle label, not step tracking — an "open"
// thread may have only a setup; "paid_off" has a payoff span. Import mints
// these server-side (never writer-authored ids from the model) and
// resolves `ownerNames` (see `infer_narrative_promises`) to
// `ownerCharacterIds` against the existing bible.
export const StoryThread = z.object({
  id: Id,
  label: z.string(),
  summary: z.string(),
  status: z.enum(['open', 'paid_off', 'abandoned']),
  ownerCharacterIds: z.array(Id).default([]),
  setupSceneId: Id,
  payoffSceneId: Id.nullable().default(null),
  setupQuote: z.string().default(''),
  payoffQuote: z.string().default(''),
  // The beat each quote comes from, taken from the model's citation
  // (`NarrativePromises.threads[].setupBeatId`) on merge; the quote is then
  // derived by the server from that beat's text, never written by the model.
  // Both are kept only if the beat belongs to the scene the claim cites, its
  // line is substantive enough to be evidence, and the quote is not reused by
  // another claim. Otherwise the quote is '' and the beat id is null — "no
  // evidence offered". Scene-level citation is too coarse to trust on its
  // own: a scene that runs two locations under one slugline holds lines from
  // both storylines, so only the beat says which one the evidence is from.
  setupBeatId: Id.nullable().default(null),
  payoffBeatId: Id.nullable().default(null),
  locked: z.boolean().default(false),
  // T10.2 — the episode storyline this thread belongs to, kept only when that
  // storyline survived the import merge. Null = untagged.
  storyline: StorylineId.nullable().default(null),
  // T10.3 — every scene the thread moves in, in scene order. Multi-stage
  // payoffs are several `payoff` rows; `payoffSceneId` stays the final one.
  // Setup and payoff scenes need not appear here.
  movements: z.array(StoryThreadMovement).default([]),
  // T10.3 — null while the thread is not paid off.
  closureLevel: ThreadClosureLevel.nullable().default(null),
  // T10.3 — what the setup does when it is planted besides planting (a laugh,
  // a characterization, a reveal); empty when it does nothing else.
  secondJob: z.string().default(''),
})
export type StoryThread = z.infer<typeof StoryThread>

// A secret is a StoryThread's shape applied to concealment: established ->
// revealed instead of setup -> paid off, which is why it lives beside it and
// mirrors its fields. What it adds is the asymmetry a thread has no room for
// — WHO holds it and who is kept in the dark. That pair is the whole point:
// a fact everyone knows is not a secret, and `knownBy` alone can't say
// whether the gap is deliberate.
//
// `factId` links to the LedgerFact being concealed when there is one, so the
// secret does not become a second, drifting copy of the truth. It is nullable
// because a secret can be established before the fact is nailed down (a
// character conceals something the ledger hasn't pinned yet). Import links
// it by beat (T10.4): the one fact on the secret's establishing beat known
// to its holders and not to those it is hidden from.
//
// `revealedSceneId: null` means still concealed at end of episode — the
// direct analogue of an open thread, and the thing a writer most wants
// flagged. Defaults throughout so pre-existing docs validate.
export const Secret = z.object({
  id: Id,
  summary: z.string(),
  factId: Id.nullable().default(null),
  holderCharacterIds: z.array(Id).default([]),
  concealedFromCharacterIds: z.array(Id).default([]),
  audienceKnows: z.boolean().default(true),
  establishedSceneId: Id,
  revealedSceneId: Id.nullable().default(null),
  // Scenes where the secret is actively maintained — a deflection, a lie, a
  // change of subject. These are the beats a writer scans for when the reveal
  // needs to land, and they are invisible from the establish/reveal pair.
  concealmentSceneIds: z.array(Id).default([]),
  establishedQuote: z.string().default(''),
  revealedQuote: z.string().default(''),
  // Server-derived beat anchors for the two quotes above — see
  // `StoryThread.setupBeatId` for why the scene id alone is not enough.
  establishedBeatId: Id.nullable().default(null),
  revealedBeatId: Id.nullable().default(null),
  provenance: z
    .enum(['inferred', 'writer_confirmed', 'writer_authored'])
    .default('inferred'),
  locked: z.boolean().default(false),
})
export type Secret = z.infer<typeof Secret>

// T7.27 — episode-level story overview (logline, scene outline, named beat
// sheet, two-paragraph synopsis). Import mints no ids; outline/beatSheet
// rows must reference scene/beat ids from the imported partition. Defaults
// to null so pre-existing docs validate.
// T10.6 — where a scene sits in story time relative to where it is told
// (Genette's analepsis / prolepsis).
export const Anachrony = z.enum(['none', 'flashback', 'flashforward'])
export type Anachrony = z.infer<typeof Anachrony>

export const StoryOverviewOutlineItem = z.object({
  sceneId: Id,
  summary: z.string(),
  // T10.6 — story time. `storyOrder` is the scene's rank in story chronology
  // (0 = earliest); null on every row unless the import's ranks reorder the
  // outline rows (a full permutation that is not script order). `storyTime` is
  // a short label ("Day 1, night", "Eight years earlier"). `anachrony` is kept
  // even when `storyOrder` is null: a flashback can be marked without a full
  // order. Import readings only; read-only in the UI.
  storyOrder: z.number().int().min(0).nullable().default(null),
  storyTime: z.string().default(''),
  anachrony: Anachrony.default('none'),
})
export type StoryOverviewOutlineItem = z.infer<typeof StoryOverviewOutlineItem>

export const StoryOverviewBeatItem = z.object({
  beatId: Id,
  label: z.string().default(''),
  summary: z.string(),
  sceneId: Id.nullable().default(null),
  // Teleplay section (0 = cold open when format.coldOpen). Coerced from the
  // parent scene's act on merge; null when the beat cannot be placed.
  act: z.number().int().min(0).nullable().default(null),
})
export type StoryOverviewBeatItem = z.infer<typeof StoryOverviewBeatItem>

export const StoryOverview = z.object({
  logline: z.string(),
  outline: z.array(StoryOverviewOutlineItem),
  beatSheet: z.array(StoryOverviewBeatItem),
  summary: z.string(),
  // T10.6 — what the episode is about: the yes/no question its climax
  // answers, its central argument as an arguable claim (Mazin), and the
  // anti-theme the lead starts out embodying. '' when not read.
  dramaticQuestion: z.string().default(''),
  centralArgument: z.string().default(''),
  antiTheme: z.string().default(''),
  provenance: z.enum(['inferred', 'writer_authored']).default('inferred'),
  locked: z.boolean().default(false),
})
export type StoryOverview = z.infer<typeof StoryOverview>

// T10.6 — a principal's arc across one episode (Weiland's want / need / lie /
// ghost; the Breaking Bad room's "where is his head at on the continuum").
// Episode-scoped like threads; the season's `characterArcs` stay series-level.
// `stops` are in scene order, at most one per scene. Import fills at most
// three; read-only in the UI.
export const CharacterArcStop = z.object({
  sceneId: Id,
  headAt: z.string(),
})
export type CharacterArcStop = z.infer<typeof CharacterArcStop>

export const EpisodeCharacterArc = z.object({
  characterId: Id,
  want: z.string(),
  need: z.string(),
  lie: z.string(),
  ghost: z.string(),
  // The continuum the episode moves them along ("trusting ↔ suspicious").
  continuumAxis: z.string(),
  stops: z.array(CharacterArcStop),
})
export type EpisodeCharacterArc = z.infer<typeof EpisodeCharacterArc>

// A source-grounded, multi-scale reading of an imported episode. Every
// interpretive claim carries a beat id and an exact quote that the server
// verifies before persisting it.
export const NarrativeEvidence = z.object({
  beatId: Id,
  quote: z.string().min(1).max(200),
})
export type NarrativeEvidence = z.infer<typeof NarrativeEvidence>

export const NarrativeTheme = z.object({
  label: z.string(),
  statement: z.string(),
  evidence: z.array(NarrativeEvidence).min(1),
})
export type NarrativeTheme = z.infer<typeof NarrativeTheme>

export const NarrativeAct = z.object({
  act: z.number().int().min(0),
  dramaticQuestion: z.string(),
  escalation: z.string(),
  // Server-filled from `InferredNarrativeAct.escalationEvidence` — quotes are
  // derived here, never sent by the model, same as `NarrativeTheme.evidence`.
  // Defaulted so maps saved before this field validate unchanged, and because
  // an act whose escalation was cleared (by verifier repair, or by evidence
  // that would not ground) keeps its coverage and loses only the claim.
  escalationEvidence: z.array(NarrativeEvidence).default([]),
  turnBeatId: Id,
  evidenceQuote: z.string().min(1).max(200),
})
export type NarrativeAct = z.infer<typeof NarrativeAct>

export const HeroJourneyStageName = z.enum([
  'ordinary_world',
  'call_to_adventure',
  'refusal',
  'meeting_the_mentor',
  'crossing_the_threshold',
  'tests_allies_enemies',
  'approach',
  'ordeal',
  'reward',
  'road_back',
  'resurrection',
  'return_with_elixir',
])
export type HeroJourneyStageName = z.infer<typeof HeroJourneyStageName>

export const HeroJourneyStage = z.object({
  stage: HeroJourneyStageName,
  beatId: Id,
  summary: z.string(),
  evidenceQuote: z.string().min(1).max(200),
})
export type HeroJourneyStage = z.infer<typeof HeroJourneyStage>

export const HeroJourney = z.object({
  applies: z.boolean(),
  protagonistCharacterId: Id.nullable(),
  rationale: z.string(),
  stages: z.array(HeroJourneyStage),
})
export type HeroJourney = z.infer<typeof HeroJourney>

export const CharacterArcTurningPoint = z.object({
  beatId: Id,
  change: z.string(),
  quote: z.string().min(1).max(200),
})
export type CharacterArcTurningPoint = z.infer<typeof CharacterArcTurningPoint>

export const NarrativeCharacterArc = z.object({
  characterId: Id,
  want: z.string(),
  need: z.string(),
  internalConflict: z.string(),
  externalPressure: z.string(),
  arcSummary: z.string(),
  turningPoints: z.array(CharacterArcTurningPoint).min(1),
})
export type NarrativeCharacterArc = z.infer<typeof NarrativeCharacterArc>

export const SceneTurn = z.object({
  sceneId: Id,
  focalCharacterId: Id.nullable(),
  dramaticFunction: z.string(),
  conflict: z.string(),
  stakes: z.string(),
  turnBeatId: Id,
  turn: z.string(),
  evidenceQuote: z.string().min(1).max(200),
})
export type SceneTurn = z.infer<typeof SceneTurn>

export const ThreadMovement = z.object({
  threadId: Id,
  beatId: Id,
  phase: ThreadMovementPhase,
  summary: z.string(),
  evidenceQuote: z.string().min(1).max(200),
})
export type ThreadMovement = z.infer<typeof ThreadMovement>

export const NarrativeMap = z.object({
  dramaticQuestion: z.string(),
  centralConflict: z.string(),
  controllingIdea: z.string(),
  themes: z.array(NarrativeTheme).min(1),
  acts: z.array(NarrativeAct).min(1),
  heroJourney: HeroJourney,
  characterArcs: z.array(NarrativeCharacterArc),
  sceneTurns: z.array(SceneTurn).min(1),
  threadMovements: z.array(ThreadMovement),
  // Scenes the analysis could not read after one re-roll. They have no
  // sceneTurn and nothing cites them; the map says nothing about them rather
  // than publishing server-written prose (owner decision 2, T9.3).
  unanalyzedSceneIds: z.array(Id).default([]),
  provenance: z.enum(['inferred', 'writer_authored']).default('inferred'),
  locked: z.boolean().default(false),
})
export type NarrativeMap = z.infer<typeof NarrativeMap>

/** A durable, source-versioned Narrative Map job. The job is intentionally
 * separate from `NarrativeMap`: analysis may be in flight, rejected by the
 * evidence gate, or stale without ever changing the writer's project. */
export const NarrativeMapRun = z.object({
  id: Id,
  projectId: Id,
  sourceSnapshotId: Id,
  sourceHash: z.string().min(1),
  analysisVersion: z.string().min(1),
  status: z.enum([
    'queued',
    'running',
    'completed',
    'rejected',
    'failed',
    'stale',
  ]),
  phase: z.enum([
    'readiness',
    'scene_analysis',
    'synthesis',
    'verification',
    'saving',
    'complete',
    'failed',
  ]),
  sceneCount: z.number().int().min(0),
  completedSceneCount: z.number().int().min(0),
  attemptCount: z.number().int().min(0),
  retryAllowed: z.boolean(),
  estimatedCostUsd: z.number().nonnegative().nullable(),
  actualInputTokens: z.number().int().nonnegative().nullable(),
  actualOutputTokens: z.number().int().nonnegative().nullable(),
  resultSnapshotId: Id.nullable(),
  errorCode: z.string().nullable(),
  errorMessage: z.string().nullable(),
  // Why the evidence gate rejected this run. Recorded on the run's checkpoint
  // since 2.x and surfaced nowhere: the panel said only "the evidence gate
  // rejected this analysis", so a rejection that had already cost a full
  // analysis gave no way to tell an over-claiming synthesis from a genuinely
  // unsupportable script. `reason` is the verifier's own words for why the
  // claim failed, which is the part a writer can actually act on; it carries
  // script content, so it belongs in this response — the writer's own data —
  // and never in a log. Hard rule 5 is satisfied at the logging boundary:
  // `narrative_map_runs` emits `diagnostic_codes` only. Defaulted so older
  // clients still parse; `reason` defaults for diagnostics recorded before it
  // existed and for codes like `verification_repair_path_unresolved` that
  // carry no prose.
  rejectionDiagnostics: z
    .array(
      z.object({
        code: z.string(),
        path: z.string(),
        reason: z.string().default(''),
      }),
    )
    .default([]),
  // The counterpart for a run that succeeded: what the evidence gate pruned
  // from the map before publishing it. A map that passes after local repair
  // has had claims removed — a theme, a character's arc summary, a
  // character's want — and the writer saw fewer things and no word why. Design doc: "never rewrite silently". `subject` is the removed thing
  // in the writer's terms ("C.J.'s arc summary"); `path` is the address;
  // `reason` is the verifier's own words, joined by path. Advisories are not
  // listed, since nothing was done to the map on their account. Defaulted so
  // older clients and runs recorded before this field still parse.
  removedClaims: z
    .array(
      z.object({
        action: z.string(),
        path: z.string(),
        subject: z.string(),
        reason: z.string().default(''),
      }),
    )
    .default([]),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type NarrativeMapRun = z.infer<typeof NarrativeMapRun>

// Structure checklist (spec 2026-10-11). TV act structure is derived in the
// web and never stored, so it is not a lens here.
export const StructureLens = z.enum([
  'heros_journey',
  'story_circle',
  'save_the_cat',
  'turning_points',
])
export type StructureLens = z.infer<typeof StructureLens>

export const StructureStageName = z.enum([
  ...HeroJourneyStageName.options,
  'circle_you',
  'circle_need',
  'circle_go',
  'circle_search',
  'circle_find',
  'circle_take',
  'circle_return',
  'circle_change',
  'opening_image',
  'theme_stated',
  'set_up',
  'catalyst',
  'debate',
  'break_into_two',
  'b_story',
  'fun_and_games',
  'midpoint',
  'bad_guys_close_in',
  'all_is_lost',
  'dark_night_of_the_soul',
  'break_into_three',
  'finale',
  'final_image',
  'tp_opportunity',
  'tp_change_of_plans',
  'tp_point_of_no_return',
  'tp_major_setback',
  'tp_climax',
])
export type StructureStageName = z.infer<typeof StructureStageName>

export const StructureStageStatus = z.enum([
  'hit',
  'thin',
  'missing',
  'unverified',
])
export type StructureStageStatus = z.infer<typeof StructureStageStatus>

// Where a stage's beat sits against its lens's expected window (T10.5).
// Server-derived, separate from status; null when not placed.
export const StructurePlacement = z.enum([
  'in_window',
  'early',
  'late',
  'out_of_order',
])
export type StructurePlacement = z.infer<typeof StructurePlacement>

export const StructureStage = z.object({
  stage: StructureStageName,
  status: StructureStageStatus,
  beatId: Id.nullable(),
  sceneId: Id.nullable(),
  reason: z.string(),
  evidenceQuote: z.string().min(1).max(200).nullable(),
  // Server-derived (T10.5), never from the model; defaulted so older checks load.
  positionPct: z.number().min(0).max(100).nullable().default(null),
  expectedPct: z.number().nullable().default(null),
  windowPct: z.number().nullable().default(null),
  placement: StructurePlacement.nullable().default(null),
})
export type StructureStage = z.infer<typeof StructureStage>

export const StructureCheck = z.object({
  lens: StructureLens,
  applies: z.boolean(),
  rationale: z.string(),
  stages: z.array(StructureStage),
  sourceHash: z.string().min(1),
  checkedAt: z.string(),
  promptVersion: z.string(),
})
export type StructureCheck = z.infer<typeof StructureCheck>

export const Episode = z.object({
  id: Id,
  index: z.number().int().min(0),
  locked: z.boolean().default(false),
  title: z.string(),
  premise: z.string(),
  seasonFunction: z.string().default(''),
  storylines: z.array(
    z.object({
      id: StorylineId,
      summary: z.string(),
      characterIds: z.array(Id),
    }),
  ),
  scenes: z.array(Scene),
  // T7.24 timeline anchors, ordered by scene order. Defaults to [] so
  // pre-existing docs validate.
  timelineAnchors: z.array(TimelineAnchor).default([]),
  // T7.25 relationship state history. Defaults to [] so pre-existing docs validate.
  relationshipStates: z.array(RelationshipState).default([]),
  // T7.26 object custody / location continuity. Defaults to [] so
  // pre-existing docs validate.
  objectStates: z.array(ObjectState).default([]),
  // T7.19 narrative-promise threads (design doc "MVP stores threads on the
  // first (only) episode"). Defaults to [] so pre-existing docs validate.
  threads: z.array(StoryThread).default([]),
  // Concealment arcs, episode-scoped like threads: who is hiding what from
  // whom, and whether it has landed yet. Defaults to [] so pre-existing docs
  // validate.
  secrets: z.array(Secret).default([]),
  // T7.27 episode story overview (import-inferred logline/outline/beat sheet/
  // synopsis). Defaults to null so pre-existing docs validate.
  storyOverview: StoryOverview.nullable().default(null),
  // T10.6 — up to three principals' arcs for this episode, from
  // infer_story_overview. Defaults to [] so pre-existing docs validate.
  characterArcs: z.array(EpisodeCharacterArc).default([]),
  // Import-time macro/micro analysis. The map is evidence-grounded to imported
  // beats and remains nullable for existing projects.
  narrativeMap: NarrativeMap.nullable().default(null),
  // At most one per lens; a new check replaces that lens's entry.
  structureChecks: z.array(StructureCheck).default([]),
  // T10.13 — when Plan's Check craft last ran on this episode (ISO time);
  // null until it has. Its notes live in consistency flags.
  craftCheckedAt: z.string().nullable().default(null),
})
export type Episode = z.infer<typeof Episode>

export const Season = z.object({
  id: Id,
  index: z.number().int().min(0),
  locked: z.boolean().default(false),
  seasonArc: z.string().default(''),
  characterArcs: z.array(
    z.object({
      characterId: Id,
      arc: z.string(),
      locked: z.boolean().default(false),
    }),
  ),
  episodes: z.array(Episode), // MVP: exactly one
})
export type Season = z.infer<typeof Season>

export const SourceSpan = z.object({
  episodeId: Id,
  sceneId: Id,
  beatId: Id,
  // Offsets within the beat's scriptText. Lines are model-reported (input is
  // line-numbered); char offsets are computed server-side by locating
  // sourceText within the line range (disambiguates duplicates). Import also
  // searches the whole beat and ignores whitespace, HTML entities and page
  // furniture (T9.9); null means the quote was not found on the page.
  startLine: z.number().int().min(0).nullable().default(null),
  endLine: z.number().int().min(0).nullable().default(null),
  charStart: z.number().int().min(0).nullable().default(null),
  charEnd: z.number().int().min(0).nullable().default(null),
})
export type SourceSpan = z.infer<typeof SourceSpan>

// T7.23 — a knowledge-state transition after a fact's establishing scene
// (baseline knowers live on `LedgerFact.knownBy`). `kind: "learns"` adds
// `characterIds` to the knower set as of `sceneId`; `"forgets"` removes them.
// `knowers_as_of` (apps/api/drama_manager/ledger_as_of.py) starts from
// baseline `knownBy` and folds in every event with `sceneId` index <= the
// queried scene, in scene order.
// Knowing is not the only epistemic state a scene can put a character in, and
// collapsing the others into "knows" is what produces the confident-but-wrong
// ledger. Only two kinds move the knower set:
//
//   learns      -> joins the knower set
//   confirms    -> joins it (suspicion hardening into knowledge)
//   forgets     -> leaves it
//   suspects    -> does NOT join: they have a hypothesis, not the fact
//   misinformed -> does NOT join: they hold a false belief about it
//
// `knownBy` therefore keeps its exact meaning — who actually knows the true
// fact — while suspicion and misinformation stay visible to the writer
// instead of being rounded up into knowledge. Dramatic irony continues to
// live in the knownBy/audienceKnows gap; `misinformed` is the sharper case
// where a character is confidently wrong.
export const KnowledgeEventKind = z.enum([
  'learns',
  'confirms',
  'forgets',
  'suspects',
  'misinformed',
])
export type KnowledgeEventKind = z.infer<typeof KnowledgeEventKind>

export const KnowledgeEvent = z.object({
  sceneId: Id,
  characterIds: z.array(Id).default([]),
  kind: KnowledgeEventKind,
  quote: z.string().default(''), // <=200 chars evidence
  // T10.4 — for `suspects`/`misinformed`, what the character believes instead
  // ("the money went to the bank"). The server blanks it on every
  // other kind: a learner believes the fact itself, which the fact states.
  belief: z.string().default(''),
})
export type KnowledgeEvent = z.infer<typeof KnowledgeEvent>

// T10.8 — how the audience gets a fact: said outright (dialogue, voice-over,
// an insert or super), shown in picture without being said, or left for the
// audience to put together (two plus two).
export const FactDelivery = z.enum(['stated', 'shown', 'implied'])
export type FactDelivery = z.infer<typeof FactDelivery>

export const LedgerFact = z.object({
  id: Id,
  fact: z.string(),
  factType: z.enum([
    'event',
    'state',
    'knowledge',
    'relationship',
    'world_rule',
  ]),
  sourceSpan: SourceSpan,
  sourceText: z.string().default(''), // verbatim quote from the establishing beat; server-verified
  knownBy: z.array(Id),
  // T7.23 knowledge-transition history beyond the baseline `knownBy` set —
  // see `KnowledgeEvent` above. Defaults to [] so pre-existing docs validate.
  knowledgeEvents: z.array(KnowledgeEvent).default([]),
  audienceKnows: z.boolean().default(true), // distinct from knownBy — dramatic irony lives in the gap
  // T10.8 exposition audit; null = not read (authored facts, older imports).
  // `neededBySceneId` is the first scene whose events depend on the audience
  // knowing the fact — earlier than the delivering scene when the script
  // withholds it. The server nulls an id that is not a scene of the episode.
  delivery: FactDelivery.nullable().default(null),
  neededBySceneId: Id.nullable().default(null),
  provenance: z.enum(['inferred', 'writer_confirmed', 'writer_authored']),
  confidence: z.number().min(0).max(1),
  status: z.enum([
    'active',
    'superseded',
    'stale',
    'pending_review',
    'rejected',
  ]),
  supersedes: Id.nullable(),
  supersededBy: Id.nullable(),
  // T7.23 response-only enrichment: `GET /ledger?asOfScene=` fills this with
  // `knowers_as_of`'s result so the UI can show who knew a fact at that
  // scene without rewriting canonical `knownBy`. Always null outside that
  // query param — never persisted, never settable by clients.
  knownByAsOf: z.array(Id).nullable().default(null),
})
export type LedgerFact = z.infer<typeof LedgerFact>

// §1b. Develop workspace (T13.1) — everything a writer gathers before
// Plan: the spark, people profiles, world, vibe, the big moments, loose
// dialogue and the Develop board. It is writer material, not story
// structure: no locks, no consistency scan, and no LLM reads it yet. Every
// field defaults so pre-existing docs validate unchanged. Item ids are
// server-minted (`POST /projects/{pid}/develop/{collection}`).

export const DevelopImage = z.object({
  url: z.string(),
  // `ai` images are always labeled as AI in the UI (T13.6 adds generation).
  source: z.enum(['link', 'upload', 'ai']).default('link'),
  aiModel: z.string().default(''),
  prompt: z.string().default(''),
})
export type DevelopImage = z.infer<typeof DevelopImage>

// One generic row shape for the simple collections. What each field means per
// collection is listed in data contract §1b.
export const DevelopEntry = z.object({
  id: Id,
  text: z.string(),
  note: z.string().default(''),
  label: z.string().default(''),
  url: z.string().default(''),
  image: DevelopImage.nullable().default(null),
  characterIds: z.array(Id).default([]),
  // Shape moments: an unanswered gap rather than a decided moment.
  open: z.boolean().default(false),
  createdAt: z.string().datetime(),
})
export type DevelopEntry = z.infer<typeof DevelopEntry>

export const DevelopArcStep = z.object({
  label: z.string(),
  text: z.string(),
})
export type DevelopArcStep = z.infer<typeof DevelopArcStep>

// Develop-only character depth, keyed by an existing seriesBible character.
// `guesses` names the fields the partner drafted and the writer hasn't
// confirmed yet (shown as "Partner's guess").
export const DevelopProfile = z.object({
  characterId: Id,
  role: z.string().default(''),
  oneLine: z.string().default(''),
  age: z.string().default(''),
  occupation: z.string().default(''),
  home: z.string().default(''),
  look: z.string().default(''),
  speech: z.string().default(''),
  habit: z.string().default(''),
  want: z.string().default(''),
  need: z.string().default(''),
  wound: z.string().default(''),
  lie: z.string().default(''),
  ghost: z.string().default(''),
  secret: z.string().default(''),
  guesses: z.array(z.string()).default([]),
  arcStart: z.string().default(''),
  arcEnd: z.string().default(''),
  arcSteps: z.array(DevelopArcStep).default([]),
  portrait: DevelopImage.nullable().default(null),
  sheet: z.array(DevelopImage).default([]),
})
export type DevelopProfile = z.infer<typeof DevelopProfile>

export const DevelopPlace = z.object({
  id: Id,
  name: z.string(),
  slug: z.string().default(''),
  history: z.string().default(''),
  rule: z.string().default(''),
  sound: z.string().default(''),
  smell: z.string().default(''),
  light: z.string().default(''),
  feel: z.string().default(''),
  characterIds: z.array(Id).default([]),
  sceneIdeas: z.array(z.string()).default([]),
  cover: DevelopImage.nullable().default(null),
  gallery: z.array(DevelopImage).default([]),
  createdAt: z.string().datetime(),
})
export type DevelopPlace = z.infer<typeof DevelopPlace>

export const DevelopSwatch = z.object({
  hex: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  name: z.string().default(''),
})
export type DevelopSwatch = z.infer<typeof DevelopSwatch>

export const DevelopPalette = z.object({
  id: Id,
  name: z.string(),
  swatches: z.array(DevelopSwatch).default([]),
  createdAt: z.string().datetime(),
})
export type DevelopPalette = z.infer<typeof DevelopPalette>

export const DevelopToneDial = z.object({
  left: z.string(),
  right: z.string(),
  value: z.number().int().min(0).max(100),
})
export type DevelopToneDial = z.infer<typeof DevelopToneDial>

export const DevelopSection = z.enum([
  'spark',
  'people',
  'world',
  'vibe',
  'shape',
  'notebook',
])
export type DevelopSection = z.infer<typeof DevelopSection>

// A Develop board card: a pointer to the thing it came from plus a frozen
// copy of its text, so the card still reads if the source is deleted.
export const DevelopCard = z.object({
  id: Id,
  kind: z.string(),
  text: z.string(),
  sourceSection: DevelopSection,
  sourceId: z.string().nullable().default(null),
  createdAt: z.string().datetime(),
})
export type DevelopCard = z.infer<typeof DevelopCard>

export const DevelopWorkspace = z.object({
  spark: z
    .object({
      logline: z.string().default(''),
      theme: z.string().default(''),
      comps: z.array(z.string()).default([]),
    })
    .default({ logline: '', theme: '', comps: [] }),
  ideas: z.array(DevelopEntry).default([]),
  questions: z.array(DevelopEntry).default([]),
  people: z.array(DevelopProfile).default([]),
  places: z.array(DevelopPlace).default([]),
  setting: z
    .object({
      where: z.string().default(''),
      when: z.string().default(''),
      clock: z.string().default(''),
      economy: z.string().default(''),
    })
    .default({ where: '', when: '', clock: '', economy: '' }),
  timeline: z.array(DevelopEntry).default([]),
  groups: z.array(DevelopEntry).default([]),
  glossary: z.array(DevelopEntry).default([]),
  research: z.array(DevelopEntry).default([]),
  moodboard: z.array(DevelopEntry).default([]),
  references: z.array(DevelopEntry).default([]),
  shots: z.array(DevelopEntry).default([]),
  videos: z.array(DevelopEntry).default([]),
  palettes: z.array(DevelopPalette).default([]),
  tracks: z.array(DevelopEntry).default([]),
  motifs: z.array(DevelopEntry).default([]),
  tone: z
    .object({
      dials: z.array(DevelopToneDial).default([]),
      words: z.array(z.string()).default([]),
    })
    .default({ dials: [], words: [] }),
  moments: z.array(DevelopEntry).default([]),
  lines: z.array(DevelopEntry).default([]),
  cards: z.array(DevelopCard).default([]),
})
export type DevelopWorkspace = z.infer<typeof DevelopWorkspace>

// Collections that `POST /projects/{pid}/develop/{collection}` appends to.
export const DevelopEntryCollection = z.enum([
  'ideas',
  'questions',
  'timeline',
  'groups',
  'glossary',
  'research',
  'moodboard',
  'references',
  'shots',
  'videos',
  'tracks',
  'motifs',
  'moments',
  'lines',
])
export type DevelopEntryCollection = z.infer<typeof DevelopEntryCollection>

export const CraftLevel = z.enum(['fast', 'standard', 'considered'])
export type CraftLevel = z.infer<typeof CraftLevel>

export const Project = z.object({
  id: Id,
  title: z.string(),
  format: ShowFormat,
  enabledComponents: z.array(z.string()),
  premise: z.string(),
  seriesBible: SeriesBible,
  seasons: z.array(Season),
  headSnapshotId: Id.nullable(),
  /** Adoption A3 — per-project default for Write/Review craft picker. */
  defaultCraftLevel: CraftLevel.default('standard'),
  /** T13.1 — Develop workspace (§1b). Defaults to empty. */
  develop: DevelopWorkspace.default(() => DevelopWorkspace.parse({})),
})
export type Project = z.infer<typeof Project>
// Ledger, snapshots, suggestionHistory live in separate stores (design doc §5).

export const ProjectSummary = z.object({
  id: Id,
  title: z.string(),
  format: ShowFormat,
  updatedAt: z.string().datetime(),
  pendingReviewCount: z.number().int().min(0),
  setupState: z.enum(['incomplete', 'ready']),
})
export type ProjectSummary = z.infer<typeof ProjectSummary>

export const CharacterSeed = z.object({
  name: z.string().min(1),
  traits: z.string().nullable().default(null),
})
export type CharacterSeed = z.input<typeof CharacterSeed>

export const ProjectFoundationInput = z.object({
  existentialQuestion: z.string().nullable().default(null),
  storiesToAvoid: z.array(z.string()).nullable().default(null),
  characters: z.array(CharacterSeed).nullable().default(null),
})
export type ProjectFoundationInput = z.input<typeof ProjectFoundationInput>

export const ProjectCreateRequest = z.object({
  title: z.string(),
  format: ShowFormat,
  premise: z.string(),
  foundation: ProjectFoundationInput.nullable().default(null),
})
export type ProjectCreateRequest = z.input<typeof ProjectCreateRequest>

// §9.3 atomic create-and-import: project basics (no `foundation` — the
// import path has no idea-path story-foundation step) plus the script
// source. `premise` is optional (the import wizard has no premise step).
export const ProjectImportCreateRequest = z.object({
  title: z.string(),
  // null: the import works the format out from the script itself (printed
  // act breaks, then infer_act_breaks) instead of asking the writer (owner
  // decision 2026-10-11).
  format: ShowFormat.nullable().default(null),
  premise: z.string().nullable().default(null),
  source: z.object({
    format: z.enum(['fountain', 'text']),
    content: z.string(),
  }),
  // T11.3: the most this import may spend, in USD (null: no limit). Not part
  // of the request's idempotency hash, so raising it resumes the same run.
  maxCostUsd: z.number().positive().nullable().default(null),
})
export type ProjectImportCreateRequest = z.input<
  typeof ProjectImportCreateRequest
>

export const PdfExtractMethod = z.enum(['text_layer', 'ocr'])
export type PdfExtractMethod = z.infer<typeof PdfExtractMethod>

export const PdfExtractResult = z.object({
  text: z.string(),
  method: PdfExtractMethod,
  pageCount: z.number().int().positive(),
  warnings: z.array(z.string()),
})
export type PdfExtractResult = z.infer<typeof PdfExtractResult>

/** One restorable ancestor for the undo timeline (adoption A5). */
export const SnapshotSummary = z.object({
  id: Id,
  instruction: z.string(),
  ts: z.string(),
})
export type SnapshotSummary = z.infer<typeof SnapshotSummary>

/** `POST /projects/{pid}/restore` — jump head to an ancestor snapshot. */
export const ProjectRestoreRequest = z.object({
  snapshotId: Id,
})
export type ProjectRestoreRequest = z.infer<typeof ProjectRestoreRequest>

// ── Account (T12.1, data contract §4 "Account") ──

/** `TABLEREAD_MODE`: `local` (one implicit writer, no sign-in) or `hosted`. */
export const AppMode = z.enum(['local', 'hosted'])
export type AppMode = z.infer<typeof AppMode>

/** `GET /me` — who is signed in. `email` is null in local mode. `hasApiKey`
 * and `keyHint` describe the writer's own Anthropic key (T12.3); `keyHint`
 * is at most its last 4 characters. */
export const Me = z.object({
  mode: AppMode,
  email: z.string().nullable(),
  hasApiKey: z.boolean(),
  keyHint: z.string().nullable(),
  llmMode: z.enum(['real', 'mock', 'unconfigured']),
  // The Account page's profile (hosted mode; null locally or until set).
  displayName: z.string().nullable().default(null),
  avatarUrl: z.string().nullable().default(null),
})
export type Me = z.infer<typeof Me>

/** `POST /auth/link` — email me a sign-in link. */
export const SignInLinkRequest = z.object({
  email: z.string().min(3).max(254),
})
export type SignInLinkRequest = z.infer<typeof SignInLinkRequest>

/** `POST /auth/peek` and `POST /auth/verify` — the token from the link. */
export const SignInTokenRequest = z.object({
  token: z.string().min(1).max(200),
})
export type SignInTokenRequest = z.infer<typeof SignInTokenRequest>

/** `POST /auth/peek` — whose link this is, without using it up. */
export const SignInLinkPeek = z.object({
  email: z.string(),
})
export type SignInLinkPeek = z.infer<typeof SignInLinkPeek>

/** `PATCH /account/profile` — the name shown for the writer. Blank clears it. */
export const ProfileUpdateRequest = z.object({
  displayName: z.string().max(80),
})
export type ProfileUpdateRequest = z.infer<typeof ProfileUpdateRequest>

/** `POST /account/delete` — the writer types their email to confirm. */
export const AccountDeleteRequest = z.object({
  confirmEmail: z.string().max(320),
})
export type AccountDeleteRequest = z.infer<typeof AccountDeleteRequest>

/** `GET /account/sign-in` — how the writer signs in, and where. */
export const AccountSignIn = z.object({
  email: z.string(),
  googleAvailable: z.boolean(),
  googleLinked: z.boolean(),
  sessionCount: z.number().int().nonnegative(),
})
export type AccountSignIn = z.infer<typeof AccountSignIn>

/** `GET /auth/methods` — what the sign-in page offers besides an email link. */
export const SignInMethods = z.object({
  google: z.boolean(),
})
export type SignInMethods = z.infer<typeof SignInMethods>

// ── Your API key (T12.3, data contract §4 "Account") ──

/** Whether the writer's stored Anthropic key last worked. */
export const ApiKeyStatus = z.enum(['ok', 'invalid', 'out_of_credits'])
export type ApiKeyStatus = z.infer<typeof ApiKeyStatus>

/** `GET`/`PUT /account/api-key`. Never carries the key itself: `keyHint`
 * is its last 4 characters. All null when no key is stored. `warning` is
 * set when the key was saved but Anthropic couldn't be reached to check
 * it. */
export const ApiKeyState = z.object({
  keyHint: z.string().nullable(),
  status: ApiKeyStatus.nullable(),
  lastValidatedAt: z.string().nullable(),
  warning: z.string().nullable(),
})
export type ApiKeyState = z.infer<typeof ApiKeyState>

/** `PUT /account/api-key` — add or replace the writer's key. */
export const ApiKeySaveRequest = z.object({
  apiKey: z.string().min(1).max(300),
})
export type ApiKeySaveRequest = z.infer<typeof ApiKeySaveRequest>

// ─────────────────────────────────────────────────────────────────────────
// §2. Generation / Review types
// ─────────────────────────────────────────────────────────────────────────

export const BeatCandidate = z.object({
  label: z.string().max(40),
  beatPlan: z.object({
    whatHappens: z.string(),
    audienceLearns: z.string(),
    audienceFeels: z.string(),
  }),
  scriptText: z.string(),
  continuityConflicts: z.array(
    z.object({ factId: Id, explanation: z.string() }),
  ),
})
export type BeatCandidate = z.infer<typeof BeatCandidate>

export const ImpactedObject = z.object({
  objectType: z.enum(['scene', 'beat', 'character', 'ledgerFact']),
  objectId: Id,
  // server-annotated: scene/beat → regenerate; character/ledgerFact →
  // flag_only (MVP has no machine-edit path for them); `add` is the §9.4
  // initial_scene_skeleton variant, where `objectId` is a proposalId, not a
  // final scene id.
  applyMode: z.enum(['regenerate', 'flag_only', 'add']),
  reason: z.string(),
  confidence: z.enum(['high', 'speculative']),
  locked: z.boolean(), // server-annotated; locked rows render disabled
  before: z.string(), // rendered snippet
  after: z.string().nullable(), // null until regeneration preview exists; always null for flag_only
  continuityFlags: z.array(z.object({ factId: Id, explanation: z.string() })),
  approved: z.boolean().default(false), // only meaningful for applyMode "regenerate"
})
export type ImpactedObject = z.infer<typeof ImpactedObject>

export const ConsistencyFlag = z.object({
  id: Id,
  objectType: z.enum(['scene', 'beat']),
  objectId: Id, // an untouched object
  factId: Id.nullable(),
  explanation: z.string(),
  severity: z.enum(['contradiction', 'tension']),
  status: z.enum(['open', 'dismissed', 'resolved']),
  sourceChange: Id, // the ChangeSet or accepted-beat snapshot that triggered the scan
})
export type ConsistencyFlag = z.infer<typeof ConsistencyFlag>

// §9.3 atomic create-and-import result — same shape as the existing
// `POST /projects/{pid}/import` response (data contract §4), returned as the
// SSE stream's terminal `complete` payload.
export const ProjectImportResult = z.object({
  project: Project,
  newFacts: z.array(LedgerFact),
  consistencyFlags: z.array(ConsistencyFlag),
})
export type ProjectImportResult = z.infer<typeof ProjectImportResult>

// §7 named import progress stages (design doc §7 step 4), in emission order.
export const ProjectImportStageName = z.enum([
  'parsing_scenes',
  'segmenting_beats',
  'inferring_acts',
  'inferring_entities',
  // T7.19 — infer_narrative_promises runs after entities (so motivations
  // see the resolved cast) and before fact extraction (design doc "P2").
  // T10.11 — infer_scene_motivations runs beside it inside this stage.
  'inferring_promises',
  // T7.27 — infer_story_overview runs after promises (motivations/threads
  // available for synopsis tone) and before fact extraction.
  'inferring_overview',
  'extracting_facts',
  'checking_consistency',
  'saving',
])
export type ProjectImportStageName = z.infer<typeof ProjectImportStageName>

// §9.3 `found` payloads: per-unit import results for the live import board.
// Indexes are 0-based positions in the server's scene split; data is
// post-merge where a merge exists and never carries `scriptText`.
const NonNeg = z.number().int().nonnegative()
export const ImportFoundScene = z.object({
  index: NonNeg,
  slugline: z.string(),
  lineCount: NonNeg,
  intExt: z.enum(['int', 'ext', 'other']),
})
export type ImportFoundScene = z.infer<typeof ImportFoundScene>

// A segmented beat's reading for the board's reading view (T9.17): the
// reading fields only, in scene order; never its `scriptText`.
export const ImportFoundBeat = z.object({
  whatHappens: z.string(),
  audienceLearns: z.string(),
  audienceFeels: z.string(),
})
export type ImportFoundBeat = z.infer<typeof ImportFoundBeat>

export const ProjectImportFound = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('scenes'), scenes: z.array(ImportFoundScene) }),
  z.object({
    kind: z.literal('scene'),
    index: NonNeg,
    beatCount: NonNeg,
    whatHappens: z.string(),
    failed: z.boolean(),
    beats: z.array(ImportFoundBeat).default([]),
  }),
  z.object({
    kind: z.literal('acts'),
    format: ShowFormat,
    sceneActs: z.array(NonNeg),
  }),
  z.object({ kind: z.literal('castRead'), sceneIndexes: z.array(NonNeg) }),
  z.object({
    kind: z.literal('cast'),
    total: NonNeg,
    characters: z.array(z.object({ name: z.string(), sceneCount: NonNeg })),
  }),
  z.object({
    kind: z.literal('threads'),
    threads: z.array(
      z.object({
        label: z.string(),
        status: z.enum(['open', 'paid_off', 'abandoned']),
        setupSceneIndex: NonNeg.nullable(),
        payoffSceneIndex: NonNeg.nullable(),
      }),
    ),
  }),
  z.object({
    kind: z.literal('overview'),
    logline: z.string(),
    beatSheet: z.array(
      z.object({ label: z.string(), sceneIndex: NonNeg.nullable() }),
    ),
  }),
  z.object({
    kind: z.literal('facts'),
    index: NonNeg,
    factCount: NonNeg,
    secretCount: NonNeg,
    failed: z.boolean(),
  }),
  z.object({
    kind: z.literal('flags'),
    contradictions: NonNeg,
    tensions: NonNeg,
    other: NonNeg,
  }),
])
export type ProjectImportFound = z.infer<typeof ProjectImportFound>

// §9.3 SSE progress: `stage` events mark named stage transitions and
// `progress` events report scene completions within those stages, followed by
// exactly one terminal `complete` or `failed`. `found` events (additive)
// carry per-unit results; `cached` marks units replayed from checkpoints.
// `error` matches the canonical `{code, message, details?}` envelope (data
// contract §4) so the wizard's failure UI reuses the same error rendering as
// every other endpoint.
export const ProjectImportProgressEvent = z.discriminatedUnion('type', [
  z.object({ type: z.literal('stage'), name: ProjectImportStageName }),
  z.object({
    type: z.literal('progress'),
    stage: ProjectImportStageName,
    done: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
    // T11.1: what the import has spent so far, in USD to the cent (demo
    // mode: 0). Null from a server that doesn't meter.
    spentUsd: z.number().nonnegative().nullable().default(null),
  }),
  z.object({
    type: z.literal('found'),
    stage: ProjectImportStageName,
    cached: z.boolean().default(false),
    data: ProjectImportFound,
  }),
  z.object({ type: z.literal('complete'), result: ProjectImportResult }),
  z.object({
    type: z.literal('failed'),
    error: z.object({
      code: z.string(),
      message: z.string(),
      details: z.unknown().nullable().default(null),
    }),
  }),
])
export type ProjectImportProgressEvent = z.infer<
  typeof ProjectImportProgressEvent
>

// Exact, typed preview content — what apply actually writes. `ImpactedObject.after`
// is only the rendered display snippet; this is the source of truth.
export const BeatUpdate = z.object({
  beatId: Id,
  beatPlan: z
    .object({
      whatHappens: z.string(),
      audienceLearns: z.string(),
      audienceFeels: z.string(),
    })
    .nullable(),
  scriptText: z.string().nullable(), // null = field unchanged
})
export type BeatUpdate = z.infer<typeof BeatUpdate>

export const SceneUpdate = z.object({
  sceneId: Id,
  fields: z.object({
    whatHappens: z.string().nullable(),
    audienceLearns: z.string().nullable(),
    audienceFeels: z.string().nullable(),
    location: z.string().nullable(),
    time: z.string().nullable(),
    socialSituation: z.string().nullable(),
  }), // null = field unchanged
})
export type SceneUpdate = z.infer<typeof SceneUpdate>

// §9.4 initial scene skeleton — guided-setup scene-addition Change Set
// (new-project-flow design spec §6/§9.4). MVP defers storyline inference, so
// every addition carries `storyline: 'A'` (`Scene`'s own default) rather than
// a model-set field. `proposalId` is the server-assigned selection handle —
// never the final scene id — minted once generation validates the model's
// scene list (§2a `InitialSceneSkeleton` below); the model never sets ids.
export const SceneAddition = z.object({
  proposalId: Id,
  act: z.number().int().min(0),
  storyline: z.enum(['A']).default('A'),
  location: z.string(),
  time: z.string(),
  socialSituation: z.string(),
  whatHappens: z.string(),
  audienceLearns: z.string(),
  audienceFeels: z.string(),
  motivations: z.array(Motivation), // characterId references existing Characters
  beatPlanSeeds: z.array(
    z.object({
      whatHappens: z.string(),
      audienceLearns: z.string(),
      audienceFeels: z.string(),
    }),
  ), // ordered; apply mints beat ids/scriptText: "" server-side
})
export type SceneAddition = z.infer<typeof SceneAddition>

// One generated skeleton option (data contract §9.4): the writer compares
// three of these side by side, then selects one to create a Change Set.
export const InitialSceneSkeletonCandidate = z.object({
  candidateId: Id,
  basedOnSnapshotId: Id, // the headSnapshotId this candidate was generated against
  label: z.string().max(40),
  scenes: z.array(SceneAddition), // ordered
})
export type InitialSceneSkeletonCandidate = z.infer<
  typeof InitialSceneSkeletonCandidate
>

export const ChangeSetPreview = z.object({
  beatUpdates: z.array(BeatUpdate),
  sceneUpdates: z.array(SceneUpdate),
  continuityConflicts: z.array(
    z.object({ factId: Id, objectId: Id, explanation: z.string() }),
  ),
  basedOnSnapshotId: Id, // head at preview time; apply 409s (PREVIEW_STALE) if head moved
  generatedAt: z.string().datetime(),
  // §9.4 initial_scene_skeleton variant: the chosen candidate's scene
  // additions, verbatim. Null for the ordinary "edit" ChangeSet kind.
  sceneAdditions: z.array(SceneAddition).nullable().default(null),
})
export type ChangeSetPreview = z.infer<typeof ChangeSetPreview>

// `edit` — the classify_blast_radius / regenerate_elements flow above.
// `initial_scene_skeleton` — guided-setup scene additions (§9.4): selecting a
// candidate creates the Change Set already `previewing` (the candidate IS
// the preview; no further model call), and `impacted[].objectId` is each
// scene's `proposalId`.
export const ChangeSetKind = z.enum(['edit', 'initial_scene_skeleton'])
export type ChangeSetKind = z.infer<typeof ChangeSetKind>

export const ChangeSet = z.object({
  id: Id,
  projectId: Id,
  kind: ChangeSetKind.default('edit'),
  instruction: z.string(), // the edit that triggered it (or a generated label for initial_scene_skeleton)
  targetObjectId: Id,
  impacted: z.array(ImpactedObject),
  preview: ChangeSetPreview.nullable(), // null until POST /preview succeeds
  status: z.enum(['draft', 'previewing', 'applied', 'discarded', 'flagged']),
  createdAt: z.string().datetime(),
})
export type ChangeSet = z.infer<typeof ChangeSet>

// ─────────────────────────────────────────────────────────────────────────
// §2a. LLM operation schemas (tool outputs)
//
// Implementations must not define op schemas anywhere else (grep gate in
// scripts/check_contract.py). Server-side annotations (ImpactedObject.applyMode
// /locked, LedgerFact.provenance/status, ConsistencyFlag.id/status) are
// deliberately absent here — the model never sets them.
// ─────────────────────────────────────────────────────────────────────────

// §1/§2 generate_beat_candidates, tune_beat → BeatCandidate (defined in §2 above)

// §3 classify_blast_radius
export const BlastRadius = z.object({
  impacted: z.array(
    z.object({
      objectType: z.enum(['scene', 'beat', 'character', 'ledgerFact']),
      objectId: Id,
      reason: z.string(),
      confidence: z.enum(['high', 'speculative']),
    }),
  ),
})
export type BlastRadius = z.infer<typeof BlastRadius>

// §4 regenerate_elements — reuses BeatUpdate/SceneUpdate from §2, so the
// model's output IS the ChangeSetPreview payload shape (no translation layer).
export const RegeneratedElements = z.object({
  beats: z.array(BeatUpdate),
  scenes: z.array(SceneUpdate),
  continuityConflicts: z.array(
    z.object({ factId: Id, objectId: Id, explanation: z.string() }),
  ),
})
export type RegeneratedElements = z.infer<typeof RegeneratedElements>

// §9.4 generate_scene_skeleton — the guided-setup convergent loop calls this
// 3× (drama_manager/scene_skeleton.py). The model emits no ids and no
// `scriptText` (hard rule: "no scriptText in skeleton"); the server assigns
// each scene a `proposalId` and stamps `storyline: 'A'` after validation,
// producing a `SceneAddition` (§2 above) per scene.
export const InitialSceneSkeleton = z.object({
  label: z.string().max(40),
  scenes: z.array(
    z.object({
      act: z.number().int().min(0),
      location: z.string(),
      time: z.string(),
      socialSituation: z.string(),
      whatHappens: z.string(),
      audienceLearns: z.string(),
      audienceFeels: z.string(),
      motivations: z.array(Motivation),
      beatPlanSeeds: z.array(
        z.object({
          whatHappens: z.string(),
          audienceLearns: z.string(),
          audienceFeels: z.string(),
        }),
      ),
    }),
  ),
})
export type InitialSceneSkeleton = z.infer<typeof InitialSceneSkeleton>

// §5a infer_story_entities — import-time character/relationship/world-element
// candidates, run between act inference and fact extraction (prompt spec
// §5a). Names are strings, not ids: the server resolves each against the
// existing bible (matching on name/aliases) and mints new ids for anything
// unresolved — the model never sets/knows ids. Every entity carries at least
// one evidence citation (scene id + short quote) for the review UI.
// A character whose name and aliases match more than one existing row is
// neither attached nor minted; it becomes an open `[merge_proposal]` scene
// flag pointing at Merge into (T9.8).
export const EntityEvidence = z.object({
  sceneId: Id,
  quote: z.string(), // verbatim-ish; server-truncated to 200 chars
})
export type EntityEvidence = z.infer<typeof EntityEvidence>

export const InferredCharacter = z.object({
  name: z.string(),
  aliases: z.array(z.string()),
  role: z.enum(['principal', 'supporting', 'minor']),
  traits: z.string(), // one line, may be ""
  evidence: z.array(EntityEvidence).min(1),
})
export type InferredCharacter = z.infer<typeof InferredCharacter>

export const InferredRelationship = z.object({
  betweenNames: z.tuple([z.string(), z.string()]),
  label: z.string(),
  reallyLike: z.string(), // may be ""
  evidence: z.array(EntityEvidence).min(1),
})
export type InferredRelationship = z.infer<typeof InferredRelationship>

export const InferredWorldElement = z.object({
  kind: z.enum(['location', 'object']),
  name: z.string(),
  note: z.string(), // one line, may be ""
  evidence: z.array(EntityEvidence).min(1),
})
export type InferredWorldElement = z.infer<typeof InferredWorldElement>

// InferredWorldElement rows land as SeriesBible.worldQA entries
// (`q: "Where/What is <name>?"`, `a: note`) — no first-class Project field
// in P0; a dedicated world-element entity is P1 (see task report).
export const StoryEntities = z.object({
  characters: z.array(InferredCharacter),
  relationships: z.array(InferredRelationship),
  worldElements: z.array(InferredWorldElement),
})
export type StoryEntities = z.infer<typeof StoryEntities>

// T7.19 infer_narrative_promises — import-time threads/world-rule read, run
// after infer_story_entities and before extract_ledger_facts (design doc
// "LLM op: infer_narrative_promises"). Threads and world rules name
// characters/scenes the same way infer_story_entities does elsewhere:
// `ownerNames` are strings the server resolves to `ownerCharacterIds`
// (unresolvable owners dropped, counts only, never logged as text);
// `setupSceneId`/`payoffSceneId`/`sceneId`/`evidenceSceneId` are already
// server-known scene ids (the model sees the scene list, not raw text
// offsets) so no name resolution is needed for those. Server mints thread
// ids and merges `worldRules` into the bible (append new; never overwrite a
// locked rule). Scene motivations moved to their own op (SceneMotivations,
// T10.11): with them, T10.2 and T10.3 made this strict tool's compiled
// grammar too large for the API, which refused every real import.
export const NarrativePromises = z.object({
  threads: z.array(
    z.object({
      label: z.string(),
      summary: z.string(),
      status: z.enum(['open', 'paid_off', 'abandoned']),
      ownerNames: z.array(z.string()),
      setupSceneId: Id,
      payoffSceneId: Id.nullable(),
      // The model cites the BEAT that carries the claim; the server derives the
      // quote from that beat's real text (drama_manager.promises). It used to
      // supply the quote itself, chosen from six positionally-sampled lines per
      // scene — on a long scene, six lines out of hundreds — so it could not cite
      // the line that states a secret unless that line happened to land on a
      // sample point. Beat ids are already in the prompt spine, and the server
      // holds every beat's full text, so this is both cheaper and exact. Same
      // shape the Narrative Map uses. Null = no beat carries it.
      setupBeatId: Id.nullable(),
      payoffBeatId: Id.nullable(),
      // T10.2 — the letter of the storyline (below) this thread belongs to.
      storyline: StorylineId.nullable().default(null),
      // T10.3 — every scene the thread moves in (an appearance that changes
      // nothing is not a movement), how a paid-off thread is closed, and the
      // setup's second job. Defaulted so a pre-0.56.0 response parses; the
      // server rules are on StoryThreadMovement and in drama_manager.promises.
      movements: z.array(StoryThreadMovement).default([]),
      closureLevel: ThreadClosureLevel.nullable().default(null),
      secondJob: z.string().default(''),
    }),
  ),
  // T10.2 — the episode's storylines as a TV room breaks them (A main, B
  // second, C/D lesser strands or a runner), fewer when the episode has
  // fewer. Characters are names the server resolves to ids; scene ids come
  // from the supplied list, a scene under at most one letter. The server
  // keeps the first entry per letter, drops unknown scene ids and storylines
  // left with no scenes, and gives a scene listed twice its earliest letter
  // (drama_manager.promises). Defaults to [] so a pre-0.53.0 response parses.
  storylines: z
    .array(
      z.object({
        letter: StorylineId,
        summary: z.string(),
        characterNames: z.array(z.string()),
        sceneIds: z.array(Id),
      }),
    )
    .default([]),
  // Concealment arcs. Names, not ids (server resolves), and scene ids chosen
  // from the supplied list. `revealedSceneId: null` = still concealed at end
  // of episode. The server mints ids and links `factId` where it can.
  secrets: z.array(
    z.object({
      summary: z.string(),
      holderNames: z.array(z.string()),
      concealedFromNames: z.array(z.string()),
      audienceKnows: z.boolean(),
      establishedSceneId: Id,
      revealedSceneId: Id.nullable(),
      concealmentSceneIds: z.array(Id),
      // The model cites the BEAT that carries the claim; the server derives the
      // quote from that beat's real text (drama_manager.promises). It used to
      // supply the quote itself, chosen from six positionally-sampled lines per
      // scene — on a long scene, six lines out of hundreds — so it could not cite
      // the line that states a secret unless that line happened to land on a
      // sample point. Beat ids are already in the prompt spine, and the server
      // holds every beat's full text, so this is both cheaper and exact. Same
      // shape the Narrative Map uses. Null = no beat carries it.
      establishedBeatId: Id.nullable(),
      revealedBeatId: Id.nullable(),
    }),
  ),
  worldRules: z.array(
    z.object({
      text: z.string(),
      limit: z.string(),
      cost: z.string(),
      exception: z.string(),
      evidenceSceneId: Id.nullable(),
      // The model cites the BEAT that carries the claim; the server derives the
      // quote from that beat's real text (drama_manager.promises). It used to
      // supply the quote itself, chosen from six positionally-sampled lines per
      // scene — on a long scene, six lines out of hundreds — so it could not cite
      // the line that states a secret unless that line happened to land on a
      // sample point. Beat ids are already in the prompt spine, and the server
      // holds every beat's full text, so this is both cheaper and exact. Same
      // shape the Narrative Map uses. Null = no beat carries it.
      evidenceBeatId: Id.nullable(),
    }),
  ),
})
export type NarrativePromises = z.infer<typeof NarrativePromises>

// T10.11 infer_scene_motivations — each character's scene-level want, read
// over the same beat spine and cast as infer_narrative_promises and run
// beside it. `characterName` is a name the server resolves against the cast
// (unresolvable rows dropped, counts only); `sceneId` comes from the supplied
// scene list. The server writes a scene's resolved rows onto
// `Scene.motivations`; a scene with none keeps what it had.
export const SceneMotivations = z.object({
  sceneMotivations: z.array(
    z.object({
      sceneId: Id,
      motivations: z.array(
        z.object({
          characterName: z.string(),
          objective: z.string(),
          stakes: z.string(),
          obstacle: z.string(),
          // Empty unless the character claims a different goal than the one
          // their behaviour serves; the gap is the ulterior motive.
          statedObjective: z.string(),
          concealed: z.boolean(),
        }),
      ),
    }),
  ),
})
export type SceneMotivations = z.infer<typeof SceneMotivations>

// T10.13 review_craft — craft notes, a writer-triggered check in Plan (design
// 2026-10-20-craft-notes). `theme_stated`: a line that states the episode's
// theme or central argument outright, or moralizes it. `on_the_nose`: a
// character announces their own action, intention or feeling instead of
// playing it. The model cites one beat and copies the line verbatim; the
// server drops any excerpt it can't find in that beat, keeps one note per
// check per beat, caps the run at 12 and files the rest as dismissable
// ConsistencyFlags (`[craft_<check>] “excerpt” — why`, drama_manager/craft.py).
export const CraftCheck = z.enum(['theme_stated', 'on_the_nose'])
export type CraftCheck = z.infer<typeof CraftCheck>
export const CraftReview = z.object({
  notes: z.array(
    z.object({
      check: CraftCheck,
      sceneId: Id,
      beatId: Id,
      excerpt: z.string(),
      why: z.string(),
    }),
  ),
})
export type CraftReview = z.infer<typeof CraftReview>

// T7.27 infer_story_overview — import-time episode logline / outline /
// beat sheet / two-paragraph synopsis. Model references existing sceneId /
// beatId values only; server drops unknown ids and sets provenance/locked.
export const InferredStoryOverview = z.object({
  logline: z.string(),
  outline: z.array(
    z.object({
      sceneId: Id,
      summary: z.string(),
      // T10.6 — story time (see StoryOverviewOutlineItem). The server keeps
      // the ranks only when they are a full, non-identity permutation of the
      // rows, else nulls them all.
      storyOrder: z.number().int().min(0).nullable().default(null),
      storyTime: z.string().default(''),
      anachrony: Anachrony.default('none'),
    }),
  ),
  beatSheet: z.array(
    z.object({
      beatId: Id,
      label: z.string(),
      summary: z.string(),
      sceneId: Id.nullable(),
      act: z.number().int().min(0).nullable(),
    }),
  ),
  summary: z.string(),
  // T10.6 — defaulted so a pre-0.59.0 response or checkpoint parses.
  dramaticQuestion: z.string().default(''),
  centralArgument: z.string().default(''),
  antiTheme: z.string().default(''),
  // Up to three principals, named as the script names them; the server
  // resolves names to character ids and drops what it cannot resolve.
  characterArcs: z
    .array(
      z.object({
        characterName: z.string(),
        want: z.string(),
        need: z.string(),
        lie: z.string(),
        ghost: z.string(),
        continuumAxis: z.string(),
        stops: z.array(CharacterArcStop),
      }),
    )
    .default([]),
})
export type InferredStoryOverview = z.infer<typeof InferredStoryOverview>

// Import-time narrative map. The model chooses only source beat ids; the server
// resolves character names and attaches exact excerpts before it persists the
// public NarrativeMap shape.
const InferredNarrativeEvidence = z.object({
  beatId: Id,
})

const InferredNarrativeTheme = z.object({
  label: z.string(),
  statement: z.string(),
  evidence: z.array(InferredNarrativeEvidence).min(1),
})

// `turnBeatId` names the one beat the act turns on; `escalation` is prose about
// how the whole act raises the stakes, and the two were persistently confused
// because only one of them carried evidence. A verifier with nothing but the
// turn beat's excerpt judged the escalation against it and rejected act 2 of a
// West Wing episode for a line that was on the page in a later scene of the
// same act. Telling the verifier about act membership helped and did not
// settle it — across ten replays the conflation kept resurfacing, because the
// scope of the claim was still something to be inferred rather than stated.
//
// `escalationEvidence` states it. The claim now carries the beats it rests on,
// the server checks they belong to this act, and the excerpts reach the
// verifier the same way a theme's do. Capped because an escalation is one
// sentence: a citation list longer than this is shotgunning, not support.
const InferredNarrativeAct = z.object({
  act: z.number().int().min(0),
  dramaticQuestion: z.string(),
  escalation: z.string(),
  escalationEvidence: z.array(InferredNarrativeEvidence).min(1).max(3),
  turnBeatId: Id,
})

const InferredHeroJourneyStage = z.object({
  stage: HeroJourneyStageName,
  beatId: Id,
  summary: z.string(),
})

const InferredCharacterArcTurningPoint = z.object({
  beatId: Id,
  change: z.string(),
})

const InferredThreadMovement = z.object({
  threadId: Id,
  beatId: Id,
  phase: ThreadMovementPhase,
  summary: z.string(),
})

// Character references are names at inference time; the server resolves them
// against the imported cast before it persists the map.
const InferredNarrativeCharacterArc = z.object({
  characterName: z.string(),
  want: z.string(),
  need: z.string(),
  internalConflict: z.string(),
  externalPressure: z.string(),
  arcSummary: z.string(),
  turningPoints: z.array(InferredCharacterArcTurningPoint).min(1),
})

const InferredSceneTurn = z.object({
  sceneId: Id,
  focalCharacterName: z.string().nullable(),
  dramaticFunction: z.string(),
  conflict: z.string(),
  stakes: z.string(),
  turnBeatId: Id,
  turn: z.string(),
})

const InferredHeroJourney = z.object({
  applies: z.boolean(),
  protagonistName: z.string().nullable(),
  rationale: z.string(),
  stages: z.array(InferredHeroJourneyStage),
})

export const InferredNarrativeMap = z.object({
  dramaticQuestion: z.string(),
  centralConflict: z.string(),
  controllingIdea: z.string(),
  themes: z.array(InferredNarrativeTheme).min(1),
  acts: z.array(InferredNarrativeAct).min(1),
  heroJourney: InferredHeroJourney,
  characterArcs: z.array(InferredNarrativeCharacterArc),
  sceneTurns: z.array(InferredSceneTurn).min(1),
  threadMovements: z.array(InferredThreadMovement),
})
export type InferredNarrativeMap = z.infer<typeof InferredNarrativeMap>

// Accuracy-first Narrative Map pipeline. Scene analysis reads bounded chunks
// of the actual saved screenplay; global synthesis works from those grounded
// packets, then an independent verifier can reject unsupported conclusions.
const InferredNarrativeMoment = z.object({
  beatId: Id.describe(
    'A beatId copied from allowedBeatIds for the supplied scene.',
  ),
  summary: z
    .string()
    .describe(
      'Concrete on-page action or decision at this moment; never a placeholder.',
    ),
  dramaticFunction: z
    .string()
    .describe(
      'How this moment changes pressure, information, power, or choice in the scene.',
    ),
  consequence: z
    .string()
    .describe(
      'What becomes newly true or must be addressed after this moment.',
    ),
})

const InferredNarrativeSceneAnalysis = z.object({
  sceneId: Id.describe('The single supplied sceneId, copied exactly.'),
  summary: z
    .string()
    .describe(
      "A concrete present-tense summary naming the scene's on-page action.",
    ),
  focalCharacterName: z
    .string()
    .nullable()
    .describe(
      'A name copied from known_cast when one perspective clearly leads; otherwise null.',
    ),
  dramaticFunction: z
    .string()
    .describe(
      "The specific job this scene performs in the episode's developing story.",
    ),
  conflict: z
    .string()
    .describe(
      "The scene's immediate opposition or pressure. For a connective scene, state that there is no independent confrontation and name the pressure carried forward.",
    ),
  stakes: z
    .string()
    .describe(
      "What can be gained, lost, exposed, or made harder by the scene's action.",
    ),
  turnBeatId: Id.describe(
    "The allowed beatId where the scene's main change is clearest.",
  ),
  turn: z
    .string()
    .describe(
      'The concrete change in information, decision, value, or power by scene end.',
    ),
  keyMoments: z
    .array(InferredNarrativeMoment)
    .min(1)
    .describe(
      'One or more decisive on-page moments, each tied to an allowed beatId.',
    ),
})

export const InferredNarrativeSceneAnalysisBatch = z.object({
  scenes: z.array(InferredNarrativeSceneAnalysis).min(1),
})
export type InferredNarrativeSceneAnalysisBatch = z.infer<
  typeof InferredNarrativeSceneAnalysisBatch
>

export const InferredNarrativeMapSynthesis = z.object({
  dramaticQuestion: z.string(),
  centralConflict: z.string(),
  controllingIdea: z.string(),
  themes: z.array(InferredNarrativeTheme).min(1),
  acts: z.array(InferredNarrativeAct).min(1),
  heroJourney: InferredHeroJourney,
  characterArcs: z.array(InferredNarrativeCharacterArc),
  threadMovements: z.array(InferredThreadMovement),
})
export type InferredNarrativeMapSynthesis = z.infer<
  typeof InferredNarrativeMapSynthesis
>

// The verifier's two findings lists are mutually exclusive: `unsupportedClaims`
// blocks the map, `advisories` never does. Both carry `{path, reason}` for the
// same reason — the blocking list used to be `unsupportedPaths: string[]`, with
// nowhere to put the *why*, so the model appended its reasoning to the path
// ("acts[2].turnBeatId beat-12-6 escalation claim '...' — not evidenced at
// beat-12-6"). Two things broke downstream. The local repair matchers in
// `narrative_map_analysis` pattern-match these strings to decide which claim to
// prune, and prose after the path defeats that: a rejection naming `turnBeatId`
// matched the *escalation* rule because the word appeared in the sentence, which
// fails open on exactly the structural rejection that must fail closed. And with
// no reason field, a verifier that wanted to explain itself filed the same
// finding twice — once here as prose, once in `advisories` with a clean path —
// so every advisory it double-filed became blocking.
//
// `advisories` was `issues`, which read as a superset of "unsupported claim" and
// invited that double-filing. The names now say which list rejects.
export const NarrativeMapVerification = z.object({
  approved: z.boolean(),
  // `excerptCarriesClaim` is declared LAST on purpose. Property order is the
  // decoding grammar's order (see `render_tool_schema`), so the model states
  // the path, works the question out in `reason`, and only then commits to an
  // answer — which is the order it was already reasoning in, and the order the
  // old shape gave it no way to record.
  //
  // It exists because the verifier talks itself out of rejections and leaves
  // them rejecting. Real reasons, verbatim: "fine as-is, but no issue here",
  // "this is supported. Retracting", "so this is actually supported. Retained
  // here only for the compound claim". Each one discarded a map. 0.46.0 told
  // the model in the prompt not to do this, naming those exact phrases, and it
  // did it anyway on the next real run — a claim it argued was supported still
  // blocked, because placement in a list was the only thing the server could
  // read.
  //
  // Now the server reads the answer instead. `true` means the excerpt does
  // carry the claim, so the finding is not a rejection whatever list it
  // arrived in, and `partition_self_retracted_claims` moves it to advisories
  // before anything downstream sees it. The model is no longer asked to be
  // disciplined about placement; it is asked a question it can answer.
  unsupportedClaims: z.array(
    z.object({
      path: z.string(),
      reason: z.string(),
      excerptCarriesClaim: z.boolean(),
    }),
  ),
  missingSceneIds: z.array(Id),
  advisories: z.array(
    z.object({
      path: z.string(),
      reason: z.string(),
    }),
  ),
})
export type NarrativeMapVerification = z.infer<typeof NarrativeMapVerification>

// Structure checklist ops (spec 2026-10-11). The model never writes quotes or
// sceneId, and never says `unverified`: the server fills and sets those.
const InferredStructureStage = z.object({
  stage: StructureStageName,
  status: z.enum(['hit', 'thin', 'missing']),
  beatId: Id.nullable(),
  reason: z.string(),
})

export const InferredStructureCheck = z.object({
  applies: z.boolean(),
  rationale: z.string(),
  stages: z.array(InferredStructureStage),
})
export type InferredStructureCheck = z.infer<typeof InferredStructureCheck>

// `supported` is declared LAST so the model reasons before it answers (same
// decoding-order argument as NarrativeMapVerification.excerptCarriesClaim).
export const StructureCheckVerification = z.object({
  stages: z.array(
    z.object({
      stage: StructureStageName,
      reason: z.string(),
      supported: z.boolean(),
    }),
  ),
})
export type StructureCheckVerification = z.infer<
  typeof StructureCheckVerification
>

// T7.23 extract-time counterpart to `KnowledgeEvent`: the model names
// characters, never ids (same convention as `knownBy`/`InferredCharacter`);
// the server resolves each name the same way `knownBy` names are resolved
// (`fountain.characters.normalize_known_by`) before storing.
// Extract-time counterpart to KnowledgeEvent: same kinds, but the model names
// characters rather than minting ids (server resolves via
// fountain.characters.normalize_known_by). See KnowledgeEventKind above for
// which kinds move the knower set — the model reports what the scene shows,
// the server decides what that means for `knownBy`.
export const ExtractedKnowledgeEvent = z.object({
  sceneId: Id,
  characterNames: z.array(z.string()).default([]),
  kind: KnowledgeEventKind,
  quote: z.string().default(''),
  // T10.4 — see `KnowledgeEvent.belief`; blanked server-side on other kinds.
  belief: z.string().default(''),
})
export type ExtractedKnowledgeEvent = z.infer<typeof ExtractedKnowledgeEvent>

// §5 extract_ledger_facts — model span has lines only; char offsets are computed server-side.
export const ExtractedFact = z.object({
  fact: z.string(),
  factType: z.enum([
    'event',
    'state',
    'knowledge',
    'relationship',
    'world_rule',
  ]),
  sourceSpan: z.object({
    episodeId: Id,
    sceneId: Id,
    beatId: Id,
    startLine: z.number().int().min(0),
    endLine: z.number().int().min(0),
  }),
  sourceText: z.string(),
  knownBy: z.array(Id),
  // T7.23: optional knowledge-transition notes for this fact beyond the
  // baseline `knownBy` — empty array is the common case (first cut; see
  // design doc T7.23 "Import"). Names resolved server-side, same as `knownBy`.
  knowledgeEvents: z.array(ExtractedKnowledgeEvent).default([]),
  audienceKnows: z.boolean(),
  // T10.8 — see `LedgerFact.delivery` / `neededBySceneId`.
  delivery: FactDelivery.nullable().default(null),
  neededBySceneId: Id.nullable().default(null),
  confidence: z.number().min(0).max(1),
})
export type ExtractedFact = z.infer<typeof ExtractedFact>

export const LedgerExtraction = z.object({
  newFacts: z.array(ExtractedFact),
  contradictions: z.array(
    z.object({
      existingFactId: Id,
      explanation: z.string(),
      proposedReplacement: z.string().nullable(),
    }),
  ),
})
export type LedgerExtraction = z.infer<typeof LedgerExtraction>

// §6 suggest_instructions
export const InstructionSuggestions = z.object({
  suggestions: z.array(z.string()).length(3),
})
export type InstructionSuggestions = z.infer<typeof InstructionSuggestions>

/** `POST /projects/{pid}/suggest` (adoption A4). */
export const SuggestRequest = z.object({
  context: z.enum(['scene', 'beat']),
  targetId: Id,
  surface: z.enum(['command_bar', 'scene_premise', 'tune']),
  /** Optional unsaved script text from the canvas (A4: current story state). */
  draftScript: z.string().nullable().default(null),
})
export type SuggestRequest = z.infer<typeof SuggestRequest>

const InferredActStart = z.object({
  act: z.number().int().min(0),
  startSceneIndex: z.number().int().min(0),
})

export const InferredActBreaks = z.object({
  starts: z.array(InferredActStart).min(1),
  // The format the model reads from the script, when the import was not
  // given one; null when it was (data contract §2a, prompt spec act section).
  format: ShowFormat.nullable().default(null),
})
export type InferredActBreaks = z.infer<typeof InferredActBreaks>

// §7 parse_script stage 2
const SegmentedSceneBeat = z.object({
  kind: z.literal('beat'),
  startLine: z.number().int().min(1),
  whatHappens: z.string(),
  audienceLearns: z.string(),
  audienceFeels: z.string(),
  // T10.1 — the beat from the character's side, defaulted so a pre-0.54.0
  // response still parses. `actor` / `target` are names as the script gives
  // them ('' when none); the server resolves them to character ids.
  actor: z.string().default(''),
  actionVerb: z.string().default(''),
  target: z.string().default(''),
  reaction: z.string().default(''),
  // T10.9 — read with the whole episode in view; defaulted so a pre-0.60.0
  // response still parses (the import then stores false, not null).
  kernel: z.boolean().default(false),
  pressureChoice: z.boolean().default(false),
})

const SegmentedSceneUnassigned = z.object({
  kind: z.literal('unassigned'),
  startLine: z.number().int().min(1),
  reason: z.string(),
})

export const SegmentedScene = z.object({
  segments: z.array(z.union([SegmentedSceneBeat, SegmentedSceneUnassigned])),
  // Scene-level craft fields, defaulted so a pre-0.41.0 response still parses.
  //
  // These ride along with segmentation rather than getting their own pass:
  // this call already reads the whole scene to find beat boundaries, so a
  // scene-level reading is extra output on a call we are already paying for,
  // not another call. Import previously wrote "" into all four, so the Plan
  // inspector — the surface for editing a scene — was blank on every scene of
  // an imported script while the beats underneath were fully described.
  //
  // `socialSituation` is the one that cannot be rolled up from beats at all
  // (a beat says what happens, not what kind of occasion it is), which is why
  // this is a model field rather than a derivation.
  sceneWhatHappens: z.string().default(''),
  sceneAudienceLearns: z.string().default(''),
  sceneAudienceFeels: z.string().default(''),
  sceneSocialSituation: z.string().default(''),
  // T10.1 — the scene's turn (see `Scene.valueAtStake`), defaulted like the
  // four above so a pre-0.54.0 response still parses.
  sceneValueAtStake: z.string().default(''),
  sceneChargeIn: Charge.nullable().default(null),
  sceneChargeOut: Charge.nullable().default(null),
  sceneWhyNow: z.string().default(''),
})
export type SegmentedScene = z.infer<typeof SegmentedScene>

// §8c scan_consistency
export const ConsistencyScan = z.object({
  flags: z.array(
    z.object({
      objectType: z.enum(['scene', 'beat']),
      objectId: Id,
      factId: Id.nullable(),
      explanation: z.string(),
      severity: z.enum(['contradiction', 'tension']),
    }),
  ),
})
export type ConsistencyScan = z.infer<typeof ConsistencyScan>

// ─────────────────────────────────────────────────────────────────────────
// Storage (§3) — persisted-state envelope
//
// See the module-header note: Snapshot / SuggestionHistoryEntry / PersistedState
// are inferred from the §3 storage table's column list (not given as Zod in
// the doc) and are out of scope for the §1/§2/§2a CI schema diff. They exist
// solely so the fixture's full envelope can be validated on both sides.
// ─────────────────────────────────────────────────────────────────────────

export const Snapshot = z.object({
  id: Id,
  parentId: Id.nullable(),
  instruction: z.string(),
  doc: Project,
  ledger: z.array(LedgerFact),
  flags: z.array(ConsistencyFlag),
  ts: z.string().datetime(),
})
export type Snapshot = z.infer<typeof Snapshot>

export const SuggestionHistoryEntry = z.object({
  id: Id,
  projectId: Id,
  text: z.string(),
  // MVP: cosine similarity computed in Python (data contract §3). The fixture
  // never carries a populated entry, so the wire shape of the embedding blob
  // is not yet exercised by real data; modeled as a nullable numeric vector.
  embedding: z.array(z.number()).nullable().default(null),
})
export type SuggestionHistoryEntry = z.infer<typeof SuggestionHistoryEntry>

export const PersistedState = z.object({
  project: Project,
  ledger: z.array(LedgerFact),
  snapshots: z.array(Snapshot),
  consistencyFlags: z.array(ConsistencyFlag),
  changeSets: z.array(ChangeSet),
  suggestionHistory: z.array(SuggestionHistoryEntry),
})
export type PersistedState = z.infer<typeof PersistedState>

/** An empty Develop workspace (T13.1), for fixtures and tests that build a
 * `Project` literal by hand. */
export const EMPTY_DEVELOP: DevelopWorkspace = DevelopWorkspace.parse({})
