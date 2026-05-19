---
schema_version: 1
gate: 4
agent: design-agent
surface: visual
archetype: bento-data-dense
design_source: open-design
resolved: true
question_count: 5
resolved_at: 2026-05-17T02:25:00Z
---

# Design Agent — Assumptions (Gate 4, NewsApp)

The PRD locks the product behavior (Tinder-style swipe stack, 5-topic taxonomy,
magic-link auth, saved/dismissed flows). The visual archetype is locked to
`bento-data-dense` with a card-feed + swipe-affordance directive. What remains
are aesthetic/interaction commitments that materially shape the Open Design
brief and the resulting mock. These 5 decisions cannot be made without you —
defaulting to "clean modern" would produce the generic template anti-pattern
the design-quality rules explicitly forbid.

Please answer each. The defaults are reasonable; alternatives are listed where
the trade-off is real.

---

## Q1 — Palette character

**id:** palette-character
**header:** Palette character & primary surface tone
**resolved_value:** newsprint-light
**question:** What palette direction should the bento-data-dense feed commit to?
Tinder-style triage cards live or die on contrast, source-attribution legibility,
and emotional register (news triage is utilitarian, not playful). The PRD
mandates WCAG 2.1 AA contrast (AC-V4); beyond that, the aesthetic is open.

**default:** Editorial dark — near-black canvas (oklch ~14% 0 0), warm-paper
card surface (oklch ~96% 0.02 80), single accent color reserved for the SAVE
action (saturated green oklch ~70% 0.18 145), DISMISS rendered in muted
red-on-card (oklch ~55% 0.20 25). Source attribution in a desaturated
serif-display secondary. No purple, no gradients on white.

**alternatives:**
- **A. Newsprint light** — off-white canvas (oklch ~97% 0 0), ink-black text,
  signal-red accent for SAVE, charcoal DISMISS. Reads as a digital broadsheet.
- **B. Terminal-amber on graphite** — graphite background (oklch ~22% 0 0),
  amber accent (oklch ~78% 0.16 75) for SAVE, dimmed steel for DISMISS.
  Bloomberg-terminal coded; aggressive data-density signal.
- **C. Editorial dark (default)** — see above.
- **D. High-contrast monochrome** — pure black/white/grays only, with one
  semantic accent (configurable). Maximal a11y headroom; least personality.

---

## Q2 — Swipe gesture vocabulary on desktop

**id:** swipe-gesture-vocabulary
**header:** How explicit should the swipe affordances be on desktop?
**resolved_value:** edge-glow-plus-kbd-hint-row
**question:** AC-V3 + AC-ONBOARD-SWIPE require arrow-key equivalents and a
first-visit hint overlay (red X left, green bookmark right, 3s auto-dismiss).
But desktop users without onboarding context need ongoing affordance. How loud
should the static swipe vocabulary be once the overlay clears?

**default:** Persistent edge-glow on hover — left edge of the active card
glows red-tinted on mouse-near-left or `←` keydown; right edge glows
green-tinted on mouse-near-right or `→` keydown. No always-on icons. Drag
gesture shows ghost-card rotation + opacity tilt. Bottom-of-card shows a
compact tap-target row: `[ × Dismiss ]  [ ◯ Open ]  [ ☆ Save ]` rendered as
small ghost buttons with kbd hints (`←`, `Enter`, `→`).

**alternatives:**
- **A. Edge-glow only (default).** Hover-/keydown-reactive edges, plus the
  bottom kbd-hint row. Clean, discoverable, no permanent icon clutter.
- **B. Permanent X / bookmark icons** pinned to left/right gutter of the
  active card at low opacity, brightening on hover/keydown. More obvious,
  more visual noise.
- **C. Floating action buttons** — large circular X (left) and bookmark
  (right) below the card, Tinder-app style. Most explicit, breaks the
  bento-data-dense aesthetic toward consumer-app casualness.

---

## Q3 — Card density & metadata hierarchy

**id:** card-density
**header:** How information-dense should each card be?
**resolved_value:** three-tier-compact
**question:** A card carries: headline, AI summary (50–80 words),
source-attribution chain (potentially "Reuters · AP · TechBlog"), relative
timestamp ("3h ago"), topic-tag chip(s). The PRD emphasizes *metadata* (G-2
dedup correctness shown via source chain, JTBD-4). bento-data-dense argues
for surfacing all of this without scroll, but the swipe surface needs a
clear primary read.

**default:** Three-tier hierarchy on a single non-scrolling card.
- **Tier 1 (top, 40% of card):** headline at `clamp(1.5rem, 1rem + 1.5vw, 2.25rem)`
  display-serif, max 3 lines, then ellipsis. Topic-tag chip(s) pinned
  top-right.
- **Tier 2 (middle, 45%):** AI summary in 1rem reading-grade body, full
  paragraph visible.
- **Tier 3 (bottom, 15%):** source-attribution chain in small-caps mono +
  relative timestamp + kbd-hint affordance row. Source chain renders as
  pill-list `Reuters · AP · TechBlog`, with a small (n+1) badge if >3 sources.

No scroll inside the card. Summary truncates at character budget if
necessary, with a `…tap for full` affordance routing to detail view.

**alternatives:**
- **A. Three-tier compact (default).** Headline + summary + metadata strip,
  no scroll.
- **B. Two-tier prominent.** Headline + summary fill the card; source
  attribution moves to a hover-revealed bottom drawer or to the detail view
  only. Cleaner read, weaker dedup-correctness signal.
- **C. Editorial-magazine card.** Larger headline, optional source-image
  treatment if available, summary as pull-quote. Most visually
  distinctive; risks losing the bento-data-dense identity.

---

## Q4 — Mobile-first vs desktop-first composition

**id:** viewport-priority
**header:** Which viewport drives the design composition?
**resolved_value:** desktop-first-mobile-responsive
**question:** Surface is web-only (no native mobile per anti-personas), but
the PRD's primary persona uses "desktop + mobile web". The swipe gesture is
canonically mobile-touch; arrow-key equivalents exist for desktop. Which
viewport should the OD design committee target as the canonical composition?

**default:** Desktop-first, mobile-responsive — canonical mock at 1280×800
shows the feed centered in a max-width column (~480px card stack) with a
visible left rail (nav: Feed / Saved / Settings + email + saved-count) and
optional right rail (next-card peek + kbd shortcuts legend). Mobile (≤768px)
collapses to a single column, rail moves to a bottom tab bar, kbd legend
hides.

**alternatives:**
- **A. Desktop-first w/ left rail (default).** Optimizes for the
  knowledge-worker scenario; mobile is a responsive collapse.
- **B. Mobile-first, desktop is centered.** Canonical mock at 390×844; on
  desktop, the same single column is centered on a neutral letterbox
  background. Pure swipe app feel; wastes desktop real estate.
- **C. Adaptive — distinct desktop & mobile layouts.** Desktop gets a
  3-column bento (feed / saved-preview / settings-summary); mobile is
  single-column swipe. Most ambitious; doubles design + build cost.

---

## Q5 — Typography pairing

**id:** typography-pairing
**header:** Typeface pairing
**resolved_value:** newsreader-plus-source-sans-3
**question:** The forbidden list bans Inter / Roboto / Arial / system-ui as
generic-AI-template tells. The bento-data-dense + news-triage register
suggests a distinctive editorial/utility pairing. Two faces max per
web/performance.md.

**default:** **Display + body + mono** stack:
- **Display (headlines, top-rail):** *Fraunces* (variable serif, optical
  size axis) — editorial gravitas, distinctive without being precious.
- **Body (summary, settings, list):** *Söhne* or open-source equivalent
  *IBM Plex Sans* — neutral utility sans, news-app legibility.
- **Mono (source attribution, kbd hints, timestamp):** *IBM Plex Mono* —
  data-dense signal, pairs with Plex Sans natively.

If two-face budget is strict: drop Plex Mono, render source attribution in
Plex Sans small-caps + tabular-numerals.

**alternatives:**
- **A. Fraunces + IBM Plex Sans (+ Plex Mono) (default).** Editorial serif
  + utility sans + optional data mono.
- **B. PP Editorial New + Söhne / Inter Tight.** Magazine-luxe display +
  geometric sans. More fashion-mag than news; risks tone mismatch.
- **C. Newsreader + Source Sans 3.** Both open-source, news-coded.
  Reliable, slightly less distinctive.
- **D. JetBrains Mono everywhere + one display serif (Tiempos Headline).**
  Maximally terminal/data-coded; pairs with palette option Q1-B.

---

## Resolution

User selections (2026-05-17):

| ID | Resolved value |
|---|---|
| palette-character | **newsprint-light** (alternative A) — off-white canvas, ink-black text, signal-red SAVE, charcoal DISMISS. Digital-broadsheet read. |
| swipe-gesture-vocabulary | **edge-glow-plus-kbd-hint-row** (default) — hover/keydown-reactive edges + bottom ghost-button row with kbd hints. |
| card-density | **three-tier-compact** (default) — headline (40%) / summary (45%) / source-chain+timestamp+kbd strip (15%). No internal scroll. |
| viewport-priority | **desktop-first-mobile-responsive** (default) — 1280×800 canonical with left rail; mobile collapses to single column + bottom tabs. |
| typography-pairing | **newsreader-plus-source-sans-3** (alternative C) — both open-source, news-coded. Reliable, slightly less distinctive than the Fraunces default. Drop mono budget; render source/kbd in Source Sans 3 small-caps + tabular numerals if needed. |

Combined direction: the design committee should target a **digital-broadsheet aesthetic on a desktop-first canvas**, with three-tier compact cards, edge-glow swipe affordances, and a Newsreader-display / Source-Sans-3-body pairing. The terminal/Bloomberg and Tinder-app directions are explicitly rejected. Palette accents: signal-red for SAVE, charcoal for DISMISS, signal-red used sparingly elsewhere.
