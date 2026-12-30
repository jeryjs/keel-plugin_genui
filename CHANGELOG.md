# Changelog

All notable changes to keel-genui. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/). Each release is tagged `vX.Y.Z`.

## [Unreleased]

## [0.1.0] - 2026-12-30

First tagged release: a Keel plugin that renders ```ui and ```app blocks as live, interactive cards.

### Added
- **Language:** the genui DSL (ported from ComicBit/bb-plugin-genui, Apache-2.0) with `$state`, named and positional args, expressions, streaming compile and input probes; `Query`, `Mutation`, `Run`, `Reset`, `Do`, `Queue` and `Other`.
- **Components:** the full catalog: layout, content, data and charts, inputs, widgets, dev, project, manage, evidence, media (Map, ImageSearch, Gallery, Hotspots), 3D (Scene, Shader) and sandboxed ```app blocks, each group loaded lazily.
- **Data bridge:** card buttons call host tools (shell, files, git, http) without a model turn; server-side web lookups for maps and images.
- **Answers:** Send, Queue, Other, and per-item comments and edits that draft into the reply.
- **Agent tools:** `ui_examples` (always on) and an optional `ui_check`; the card reference reaches every engine once (KEEL via tool guidelines, pi and bridged engines via a marker).
- **Settings:** instructions mode, ui_check, auto-repair, card tools, web lookups, app network, animations, result size and 3D view limits, usage stats.
- **Plugin page:** gallery, playground and usage stats, opened from a top-bar button; deep links `#ui-gallery/<Component>`, `#ui-playground`, `#ui-usage`.
- **Commands:** `/genui` and `/genui-gallery`.
- **Repairs:** render-time auto-fixes for common model mistakes (component aliases and close typos, inputs without `$state`, undeclared state, argument and tone aliases, chart and table shapes), plus one auto-sent repair request for cards that still fail.
- **Cards:** a subtle source toggle, inline markdown in titles, labels and cells, and a pointer cursor on everything clickable.

### Fixed
- A card answer could be sent twice: once directly and again from the composer, attached to the user's draft.
- Inactive Tabs panels stayed visible, so tabs never switched.
- Cards inside reasoning panels now show as plain source.
