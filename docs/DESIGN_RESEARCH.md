# Cockpit — Dribbble design research & direction

Collected from Dribbble search (via Chrome): 20 shots across
`mobile-app-dark-ui`, `mobile-app-monospace`, `mobile-app-swiss`, `mobile-app-brutalist`,
`fintech-mobile-dark`, `ai-agent-app`, `mobile-app-editorial`, `mobile-app-productivity`,
`mobile-app-terminal`, `dark-mobile-app`. 15 distinct references analysed below.

## Reference analysis

1. **Dark music/media timeline (dark-ui #1)** — near-black `#0A0A0A` canvas; a single warm
   orange-red album image (`#FF4D1C`) supplies all color; white type; frosted pill tabs; horizontal
   timeline ruler with ticks; coral CTA. *Lesson: let one saturated element carry color, keep chrome
   monochrome.*
2. **Pastel fintech wallet (dark-ui #2 / fintech #10)** — black `#0B0B0D` cards over a lilac→peach
   gradient (`#D9D6FF` → `#FFD9B8`); 24px radius; pale lavender buttons; soft shadows; playful card
   art. *Lesson: rounded pastel gradients read as generic 2024 fintech — avoid for Cockpit.*
3. **THE MONO EDIT (monospace #1)** — pure editorial monochrome: white `#F7F7F7`, black `#111`,
   grey photography; high-contrast serif headline + condensed caps + tiny monospace labels
   (`ISSUE N° 05`, `FW/26`), dotted rules, barcode strips, tabular totals. Flat, zero shadow.
   *Lesson: mono micro-labels + serif/display contrast + hairline data rows = instant editorial
   credibility, nothing "AI".*
4. **Olive Nocturne cocktails (monospace #2)** — deep navy `#0E1B2E` + cream `#F2E3C9`, thin gold
   rules, serif display, small-caps metadata, photographic hero. *Lesson: disciplined two-tone
   palette with generous spacing feels premium.*
5. **SNAB banking (swiss #1)** — light grey `#F2F2F2`, white cards, 1.5px solid black outlines,
   cobalt `#2F6BFF` quick actions, green/red tabular deltas, chunky sans, circle icon buttons.
   Flat, engineered, very legible. *Lesson: hard 1px borders + one strong accent + tabular numbers
   = "instrument" feel without glow.*
6. **Colorful budget app (swiss #2)** — cobalt `#2E5BFF` blocks, white cards, flat yellow
   `#FFD84D`, mint `#9CF0C4`, coral `#FF8A6B`; geometric charts and ring gauge; 24px radius.
   *Lesson: big flat color blocks and data viz, no gradients.*
7. **BRUT FEST (brutalist #1)** — acid yellow `#E8FF00`, hot magenta `#FF2E88`, black `#0B0B0B`,
   white; massive condensed uppercase; hard box grid; zero radius; ticket-stub panels.
   *Lesson: one acid signal color + massive type + square boxes is bold and memorable.*
8. **Weather instrument HUD (brutalist #2)** — near-black `#0D0D0D`, bone `#F5F5F0`, warm grey
   `#B5B5B0`, signal red `#FF3B2F`; ALL-CAPS monospace labels, hairline rules, tabular columns,
   red alert strips, segmented bottom tabs, map/noise texture. *Lesson: closest to "cockpit" —
   instrument readouts, telemetry labels, data as decoration.*
9. **Dark fintech budget (fintech #1)** — black `#0C0C0E` / charcoal `#1C1C20`, bright data
   accents (`#B6FF5C` lime-green, purple, yellow, red), arc gauge, dense story rows with green/red
   numbers. *Lesson: dense rows still breathe when numbers are aligned right.*
10. **Mint skeuomorphic icon set (fintech #2)** — mint `#DFFFF0`, lime `#C6FF7A`, deep green
    `#056B4E`, glassy 3D rounded tiles. *Lesson: friendly but irrelevant for a developer tool.*
11. **Dextra dashboard (AI agent app #1)** — pale mint `#DDF8E6`, white cards, `#F4F5F4` panels,
    green `#1F9D66` accents, thin navy trend lines, pill tabs. Ultra-clean light SaaS bento.
    *Lesson: excellent data clarity, but too soft/light for Cockpit's dark-first brief.*
12. **Bloglife illustration app (productivity #1)** — violet→lilac gradient `#6C3BF4`, cream cards,
    yellow accents, 28px radius, cartoon people. *Lesson: this is the "AI gradient app" look we
    must remove.*
13. **Neo-brutalist streetwear onboarding (productivity #2)** — mint `#8FE3C0`, acid yellow, heavy
    black strokes, hand-drawn map + photos, sticker frames, white pill CTA, black bottom button.
    *Lesson: thick black outlines + flat fills hold energy.*
14. **Calendar + bento stats (productivity #3)** — off-white `#FAFAFA`, black type, tiny circular
    date bubbles, soft pastel bar charts, floating black pill dock. *Lesson: restraint + white
    space; keep only essential numbers.*
15. **Sales Insights (terminal #1)** — black photoreal device, bright yellow `#FFE04D` + lilac
    `#D9B8FF` cards, huge numerals, glossy glass dock. *Lesson: color-blocked data cards on black
    can be loud but intentional.*
16. **Lemon AI chat (terminal #2)** — black canvas, acid lime `#D4FF3F` glow/underline, dark grey
    pill chips `#2A2A2A`, white input with lime border. *Lesson: one neon accent on black works —
    but glow halos are the AI tell; keep the lime, drop the glow.*
17. **METHOD logistics (editorial #1)** — slate blue `#5578D8`, white cards, thin black frames,
    isometric illustration, small blue chips, bold sans. *Lesson: bordered cards + small mono
    chips read as engineered.*
18. **Dark green healthcare (editorial #2)** — pale mint background, dark forest cards `#1E3B33`,
    lime-yellow accent `#EAFF8A`, white text, 28px cards. *Lesson: lime/yellow accent on dark
    green/charcoal is distinctive and calm.*
19. **Fintech pastel duplicate (dark-ui/other)** — reinforces avoiding pastel gradients + soft
    shadows.
20. **Orange timer gradient (productivity #4)** — red→orange gradient `#D6281E` → `#FF9A2E`, big
    ring gauge, rounded cards, dark floating dock. *Lesson: gradients only when tied to a single
    functional metaphor (timer), otherwise noise.*

## What made our previous UI feel "AI"

- Colored radial glow blobs and corner glows (very 2024–26 AI-slop).
- Everything rounded 16–22px with soft hairline cards and max softness.
- Three pastel accents (amber/teal/coral) + indigo status + lime success + red error: rainbow.
- Decorative glyph/emoji marks (`π`, `✦`, `⚠`, `⌘`, `✎`).
- Generic large-title-over-summary-over-cards layout with no editorial hierarchy.

## New direction: **"Field Instrument / Swiss Terminal"**

Synthesis of refs **#3 Mono Edit** (mono micro-labels, flat paper/ink), **#7 BRUT FEST** (acid
signal lime, massive type, hard boxes), **#8 Weather HUD** (telemetry readouts, tabular columns,
hairline rules, alert strips), **#5 SNAB** (hard 1px black/white borders, tabular deltas) and
**#18 dark/night instrument palette** (charcoal + bone + lime).

### Rules
- **Flat surfaces only.** No gradients, glows, blur or ambient blobs. Pure black `#080807` canvas,
  flat panels `#101010` / `#171715`, 1px solid borders.
- **Two paint colors + one signal.** Bone `#F5F2E8` ink, warm greys; **acid lime `#D8FF3E`** only
  for primary action / needs-you / active signal; signal orange-red `#FF5A3C` only for danger/error.
  Agents are distinguished by **shape** (● pi, ■ Codex, ◆ Claude) and monochrome value, not hue.
- **Typography is the interface.** 40px tight display headlines, 11px monospace uppercase
  telemetry labels (`NEEDS YOU / 01 / 3 AGENTS`), tabular numbers, heavy tracking on labels.
- **Contrast floor for accents is 4.5:1 in dark mode.** Commit `9b93581` lowered it from 6 when this
  palette arrived. 4.5:1 is the WCAG AA minimum for normal text, so it stays. Only the Claude grey
  `#8A887C` is below 6, at 5.3:1 on `#101010`. Restoring 6 would mean lightening it towards the
  Codex grey, and the two agents need to stay distinguishable by value.
- **Squared geometry.** Radius 2–4px, pill = 2px; hard blocks; ticket-stub approval sheet with
  dashed rule; full-bleed black/lime banners instead of soft cards.
- **Rows over cards.** 1px rule separators, numbered indices (`01`), left gutter cursors and
  vertical log lines; dense but airy tabular layout.
- **No emoji/icon fonts.** Agent marks are geometric; tools are bracketed mono tags
  (`[EDIT]`, `[BASH]`, `[TEST]`).
- **Light theme is paper.** Bone paper `#EBE8DD`, ink `#11110E`, dark olive-lime `#4E6300` — same
  editorial system, not a pastel inversion.

### Screen blueprint
- **Inbox = mission queue:** top telemetry strip (`COCKPIT / 3 AGENTS / LIVE`), huge counts as
  data table, mono filter tabs (`ALL / PI / CODEX / CLAUDE`), NEEDS YOU as an acid-lime ticket
  with black command block and hard buttons, Running/Recent as rule-separated numbered rows,
  bottom dock = full-width square `+ NEW SESSION` bar.
- **Session = log:** top mono header (`SESSION / S-01`) + display title; meta as slash-separated
  mono text; timeline = gutter with index numbers + rule-separated entries; tool panel with
  header strip and mono table rows for diffs; sticky approval as full-bleed lime alert strip;
  composer as `>` prompt with square send key.
- **Approval = ticket:** square top panel, `APPROVAL REQUIRED` mono label, big title, command in
  black code panel, risk tags as mono `[RUNS COMMAND]`, full-width lime `ALLOW ONCE`, black
  `ALWAYS` / outlined red `DENY`, dashed perforation above deny-with-message.
- **New session = stepper form:** mono numbered steps `01 AGENT / 02 REPO / 03 MODEL / 04 PROMPT`,
  square selectable tiles (selected = lime border + black inverse), full-width black/lime `START`.
- **Design Lab:** paper/ink/lime swatch table (numbers + hex), type specimen, components on flat
  panels.

---

# Second round (January 2027): **"Your Turn"**

The first round chose the look: near-black, bone, one acid lime, flat panels, mono details. That stays.
This round asks why popular apps feel easier to use than ours, and fixes that.

## What was studied

App Store screenshots of 28 apps, looked at side by side: Linear, GitHub, ChatGPT, Claude, Flighty,
Things 3, Superhuman, Revolut, Robinhood, Cash App, Telegram, Uber, Airbnb, Duolingo, Notion, Spotify,
Tide Guide, Copilot Money, Perplexity, Nothing X, CARROT Weather, Strava, WHOOP, Slack, Termius,
Moonlitt, Sozoro (also a remote for coding agents) and Halide. Marketing screenshots show a team's best
screens, not every state, so this says little about their errors and empty screens.

Articles:

- [Linear, design refresh](https://linear.app/now/behind-the-latest-design-refresh): things that only
  help you find your way should recede. Fewer separators, softer borders, warmer greys.
- [Linear, mobile redesign](https://linear.app/changelog/2025-10-16-mobile-app-redesign): core actions
  sit in a toolbar at the bottom.
- [Apple on Flighty](https://developer.apple.com/news/?id=970ncww4): "boringly obvious" status, one
  line per item, like an airport board.
- [Superhuman, mobile redesign](https://blog.superhuman.com/we-redesigned-superhuman-mail-for-ios-and-android/):
  larger type, higher contrast, and no important action hidden behind a gesture.
- [Approving agents from a phone](https://codeongrass.com/blog/approve-deny-coding-agent-action-mobile/):
  show the agent, the repo and the exact command, and let a denial carry a message.
- [Nothing on its type](https://nothing.community/d/61774-nothing-os-evolution): character type is used
  on purpose in a few places, and a plain face does the reading work.
- [AWS on approval tiers](https://docs.aws.amazon.com/wellarchitected/latest/agentic-ai-lens/agentsec04-bp02.html):
  friction should follow the consequence of an action, or people approve by reflex.

## What they share, and what we did instead

| Pattern | Seen in | Cockpit before |
|---|---|---|
| The top of the screen answers one question | Flighty, Cash App, Robinhood | A logo, four counters, tabs and section counts, all repeating the same numbers |
| The accent colour means one thing | Robinhood, Nothing X, Uber | Lime marked the agent count, badges, tabs, results and the cursor as well as requests |
| Capital mono labels are rare | Nothing X, Halide | Nearly every label |
| Main action in thumb reach | Things 3, GitHub, Sozoro, Telegram | Start sat at the end of a scrolling form |
| Structure from space, not lines | Linear, Things 3 | Boxes in boxes, section rules, and grid lines drawn behind the text |
| One-line header in a conversation | Telegram, ChatGPT, Superhuman | A header about a quarter of the screen tall, which cut off the first message |
| Time at the right edge of a row | Slack, GitHub, Superhuman | A status box there, which cut titles short |

Two labels were also misleading. The approval sheet said `READ ONLY` above a command that changes
things, and `TRUSTED ONCE` before anything was trusted.

## Rules that replace the first round where they differ

1. **Lime means "your turn".** Only a request waiting for you, and the button that answers or starts
   something, may be lime. Running is soft blue and moves. Finished is grey.
2. **People read sentences, machines write mono.** Interface text is sentence case in the system font.
   Mono is only for commands, paths, counts and durations.
3. **The headline is the status.** "1 waiting on you", "2 running", "All quiet". No dashboard of counters.
4. **Friction follows risk.** Ordinary requests take one tap. Destructive ones, and ones Cockpit can't
   read, can't be allowed from the inbox, and on the sheet Allow has to be held. Allow also ignores
   taps for 600 ms after the sheet opens.
5. **Say what the button does.** "Start pi in crypt", not "Start". Risks are sentences, not tags.
6. **Bottom of the screen for action, top for orientation.** Every control is at least 44 points tall.
7. **Softer corners, still flat.** 12 on cards, 20 on sheets, round on controls. No gradients, glows,
   blur or shadows. No lines behind content.
8. **All text meets 4.5:1**, including the quietest grey, which did not before.
9. **One signature movement.** Three small bars rise and fall while an agent works. They stand still
   when the phone asks for reduced motion.
10. **Soft on the eyes (owner's choice, January 2027).** This replaces the neon palette of both rounds.
    The background is a warm charcoal instead of near-black, text is cream instead of near-white, and
    every colour is a pastel: lime `#D8E8A6`, blue `#AFCBE6`, coral `#EE9F8E`. Each agent has a faint
    tint behind its logo: rose for pi, lavender for Codex, peach for Claude. The pi logo is the
    unchanged one-colour file from its press kit (pi.dev/press-kit). Rule 8 still applies.
11. **The answer is the loudest thing in a chat.** What an agent did on its way is one quiet line per
    step, without a card. Tap it to see the output. Only a failure shows its output by itself. A time
    under a second isn't shown, and neither is "Idle".
12. **A chat wears its agent's colour.** Your bubbles and the code in an answer have the tint of the
    agent: rose, lavender or peach. Nothing else does.
13. **Only code sits in a box.** Code keeps its lines and scrolls sideways. Plain text in a code block
    wraps, so that all of it can be read.
