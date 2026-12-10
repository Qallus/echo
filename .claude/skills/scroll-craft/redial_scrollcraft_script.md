# Redial.si Homepage: Scroll Craft Script (Concept v1)

> Self-authored under creative delegation ("script out what you imagine"). Nothing generated or built yet. Confirm or redirect the brief before any Nano Banana spend.
> Note: the scroll-craft reference files (devices.md, uniqueness.md, feel.md, hero-depth.md) weren't attached, so grammar and device names below follow SKILL.md only. Re-check against those files before build.

---

## 1. What the current homepage does (Dec 10, 2026)

17 sections, all built the same way: centered heading, cards, CTA. In order: hero (phone mockup) → problem → 4 steps → live controls → for you / for business → keep your number → bolt on or start fresh → buy a number → phone service → everything else → Echo → trust → mobile app → Claude → FAQ → closing CTA → footer.

**What's working:** strong lines ("Every call rings the same." / "Let Ara take the next call."), the phone mockup with "Spam? A new client? Your kid's school?", the live-controls idea.

**What's holding it back:**
- One device repeated 17 times. It reads like a document, not an experience.
- The hero H1 is a feature list ("Answer, Transfer, Schedule, Transcribe & More"), not a feeling.
- No peak. The strongest emotional story you own (grandparent scam, family code word) isn't on the homepage at all.
- Utility content (number search, phone plans, FAQ, carrier list) dilutes the journey.

**The reinvention in one line:** the homepage becomes *one phone call*, played out under the visitor's scroll, from first ring to "your phone never rang."

---

## 2. Brief (Step 0, self-authored, please correct)

| # | Topic | Authored answer |
|---|---|---|
| 1 | Vibe | Calm, protective, quietly powerful. References: the stillness of a Wes Anderson kitchen set at dusk, a 911 dispatcher's console, an Apple product film's restraint. |
| 2 | Journey | Phone rings → you recognize the dread → Ara answers → a scammer tries to get through → it fails → you see you're in control → it works with your number → every call becomes notes → calm room, start free. |
| 3 | Energy | Quiet open, rising tension in the scam act, loudest at the stop, then a long exhale. |
| 4 | Feeling + one moment | See feeling curve below. The moment: **the scammer can't say your family code word, and the phone never rings.** |
| 5 | Never-seen-before | The visitor types their own family code word into the page, and the scripted scam call fails against *their* word. |
| 6 | Range | Premium-minimal with a photographic, warm, domestic world. Not SaaS gradient, not neon. |
| 7 | One world or scenes | **Distinct scenes**, tied together by one returning object: the phone on the counter. |
| 8 | Assets on hand | Redial UI, logo, Echo screens. No photography. Hero world fully generated with Nano Banana. |

**Tell-someone sentence:** "It's the site where a scammer tries to get past *my* family code word, and my phone never even rings."

**What the visitor must believe by the end:** Ara answers first, and I'm still in control.
**One action, one label everywhere:** **Start free**

---

## 3. Grammar, signature move, fingerprint

- **Grammar:** *Case file / real-time call.* The page is a single call's timeline. Not filmic one-shot: no continuous camera flight. Each act is a different "instrument" for viewing the same call.
- **Nav:** a thin "call status" bar instead of a menu row. It reads `Incoming` → `Ara answering` → `Verifying` → `Blocked` → `Quiet` as you scroll. Menu collapses into a single "Menu" button. No section counters.
- **Signature move: "Your Code Word."** In act 4 the visitor types a word into a real input ("Set a family code word"). The live transcript that follows has the caller dodge, guess wrong, and get cut off, with the visitor's own word shown as the thing they couldn't say. Bespoke JS in the page, word never leaves the browser, nothing stored.
- **Fingerprint gate:** registry is empty (first build), so it passes by default. Log the row after build.

---

## 4. Feeling curve (written before the acts)

| Act | Feeling | What on screen causes it |
|---|---|---|
| 1 Ring | Familiar unease | A phone buzzing on a counter, unknown Phoenix number |
| 2 Noise | Recognition, mild irritation | Caller IDs piling up: spam, a client, the school |
| 3 Answer | Relief, curiosity | Ara picks up; the transcript writes itself |
| 4 **The Scam (peak)** | Fear, then protective triumph | Grandparent scam plays out against *your* code word, call ends, number blocked |
| 5 Silence | Stillness | Authored silence: one line, "Ruth's phone never rang." Empty room. |
| 6 Control | Power | Live controls you can actually press: Listen, Guide, Take over, Transfer |
| 7 Ease | Lightness | Keep your number: carriers slide past |
| 8 Order | Clarity | Audio waveform becomes transcript, summary, action items (Echo) |
| 9 Close | Calm, resolved | Same room at night, phone face-down and quiet. "Let Ara take the next call." |

Act 5 is an **authored silence**, not dead scroll. Mark it so verification doesn't flag it.

---

## 5. Scroll score (device per beat)

| Act | Device | Span | Why this one |
|---|---|---|---|
| 1 Ring | `parallax` layered hero | 1.4vh | Depth on the first frame is the premium signal |
| 2 Noise | `pin` + kinetic stack | 1.0vh | Caller-ID cards shuffle and stack while the frame holds |
| 3 Answer | `scrub` transcript (text, no video) | 1.2vh | Copy types line by line under the reader's hand |
| 4 **Scam (peak)** | `pin` + signature move | **3.2vh** | Largest span by far; the visitor participates |
| 5 Silence | `reveal` (clip-path wipe to empty room) | 0.8vh | A wipe is a change of state |
| 6 Control | `pointer` (interactive controls) | 1.0vh | The page stops moving and responds |
| 7 Ease | `pan` (horizontal) | 0.9vh | Lateral reads as "options" |
| 8 Order | `scrub` (waveform → text morph) | 1.2vh | Second and last scrub |
| 9 Close | static hold | 1.0vh | Resolves and holds, no fade |

**Total ~11.7vh, 9 acts** (outside the 6-7 acts at 13.6vh band). Device families: parallax, pin, scrub, reveal, pointer, pan = 6. No device twice in a row. Two scrubs max.

---

## 6. The hero, scripted (act 1)

**Scene:** a warm Chandler kitchen counter at golden hour. A phone lies face-up, buzzing. Window behind, soft desert light, a saguaro silhouette far off.

**Planes (back to front):**
1. **Background plate** (opaque): kitchen, window, desert dusk. Moves slowest (0.15×).
2. **Subject** (transparent PNG): the phone on a walnut counter with a soft contact shadow. Screen is a **blank glowing rectangle**; real HTML caller UI is composited on top so it stays sharp and editable. Moves 0.4×.
3. **Headline layer** (real `<h1>`), parked between subject and foreground: **"Your phone rings. Ara answers first."** Sub: "Redial screens every call, stops scams, and passes through the people who matter."
4. **Foreground** (transparent, defocused): rim of a coffee mug and a pair of reading glasses, bottom corner. Moves fastest (1.1×), slides out first.
5. **Atmosphere** (transparent): light dust in the window beam, drifting slightly on pointer.

**Choreography (first 100% of act 1):**
- 0-15%: phone does a tiny 2px buzz (transform only), screen shows `Unknown · (602) Phoenix, AZ`.
- 15-60%: foreground drifts off, camera eases 4% closer to the phone, headline holds.
- 60-100%: screen markup flips to `Redial picked up` with Ara's waveform. Status bar changes to `Ara answering`. Handoff to act 2.

**Mobile:** separate portrait plate (phone seen from above, counter fills the frame), headline above the phone, not over it. Foreground plane dropped on phones under 400px.
**Reduced motion:** the same layered still, no buzz, final screen state shown.

---

## 7. The peak, scripted (act 4, "Your Code Word")

Pinned stage, split: left a cordless home phone in Ruth's living room (layered still), right the live transcript.

1. Input appears: **"Set your family code word."** Placeholder: *bluebird*. Visitor types (or skips and the page uses "bluebird").
2. Scroll: the call starts. "Grandma? It's me. I was in an accident. I need bail money. Don't tell Mom."
3. Ara: "Before I connect you, what's the family word?"
4. Caller dodges, guesses wrong, pushes for gift cards. Each guess appears struck through next to the visitor's word.
5. Side panel ticks: code word ✗ · call-back to Tyler's saved number ✓ he's in class · script matches a known scam.
6. Hard cut: **Call ended. Number blocked.** Status bar: `Blocked`. Everything stops moving.
7. A text slides in on a second small phone: "Katie, Redial stopped a likely scam call to Mom. She's fine."
8. Line: **"AI can copy a voice. It can't copy your family's secret."**

Guardrails (from your marketing notes): say "stops likely scams," never 100%; don't show synthetic-voice or linked-call detection as live; stats only with FBI IC3 / FTC citations, as text, not animated counters.

---

## 8. What moves off the homepage

Homepage goes from 17 sections to 9 acts. These get their own pages, linked from the close and the menu:
- Number search + pricing → `/numbers`, `/pricing`
- Home phone / business phone / shop phones → `/phones`
- Echo full feature list → `/echo`
- Claude + MCP → `/developers`
- Mobile app → `/app`
- FAQ → `/faq`
- For your business (deeper) → `/business`

Act 9 close holds: "Let Ara take the next call." · **Start free** · "Set up takes about five minutes. No card needed." Small text links below to pricing and business. The footer sits *after* a full-height held close, never fading into it.

---

## 9. Nano Banana asset plan

**Style preamble (reuse verbatim in every prompt):**
> Photoreal editorial still, shot on a full-frame camera with a 50mm lens at f/2.8, warm late-afternoon Arizona light, soft natural shadows, muted terracotta, walnut and cream palette with one deep ink-blue accent, quiet domestic calm, no text, no logos, no visible screen content, no people's faces in sharp focus.

| # | Asset | Type | Aspect |
|---|---|---|---|
| 1 | Kitchen + window background plate | opaque | 16:9 |
| 2 | Phone on walnut counter, blank glowing screen | transparent | 16:9 |
| 3 | Mug rim + reading glasses, defocused | transparent | 16:9 |
| 4 | Window dust / light beam | transparent | 16:9 |
| 5 | Hero background, portrait | opaque | 9:16 |
| 6 | Hero phone, top-down portrait | transparent | 9:16 |
| 7 | Ruth's living room plate (peak) | opaque | 16:9 |
| 8 | Cordless home phone on side table | transparent | 16:9 |
| 9 | Empty living room, lamp on (silence act) | opaque | 16:9 |
| 10 | Kitchen at night, phone face-down (close) | opaque | 16:9 |
| 11 | Close, portrait | opaque | 9:16 |

**~11 images**, plus rerolls (budget ~20). Billed per image by Google: confirm before generating. Every UI element on a screen is real markup, never baked into an image.

---

## 10. Theme tokens (draft)

```css
:root {
  --sc-canvas: #0E0C0A;  --sc-surface: #1A1612;
  --sc-ink:    #F4ECE1;  --sc-ink-soft: #A89A8A;
  --sc-accent: #2F5BFF;  --sc-accent-ink: #F4ECE1;
  --sc-font-display: "Fraunces", Georgia, serif;
  --sc-font-text:    "Geist", system-ui, sans-serif;
}
```
Dark warm canvas keeps your current #0a0a0a theme color family; ink-blue accent reads as "trust" without going neon.

---

## 11. Build order (approval-gated)

1. **Confirm brief** (this doc, section 2). ← next
2. Generate the 4 hero planes only; review them.
3. Build act 1 as a standalone page; verify desktop, phone, reduced motion.
4. Build the peak (act 4) signature move.
5. Remaining acts, then full Step 5 verification and a real-phone test.
6. Append fingerprint row.