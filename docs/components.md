# React Components (`components/`)

## Layout

- `App.tsx` — Root; toggles shadow host visibility, manages APEX overlay, handles #container offset
- `layout/AppShell.tsx` — Tab-based navigation (Status/Base/Fleet/Inv/Conts); an open BURNACT/REPAIRACT form, Notifications or Settings replaces the tab content
- `layout/TabBar.tsx` — Mobile tab switcher
- `layout/Header.tsx` — Bases-refreshed count and refresh-next-base button over connection status; settings, notifications, APEX
- `layout/DetailSheet.tsx` — Pull-up sheet for a base, ship, store or contract; base sheets carry the BURNACT and REPAIRACT buttons
- `layout/FloatingReturn.tsx` — Floating "Return to APEX" button

## Feature Views

- `views/StatusView.tsx` — Dashboard (mini lists for bases, fleet, contracts, cash)
- `views/BasesView.tsx` — Full base list with burn status, expandable detail
- `views/FleetView.tsx` — Ship list, cargo/fuel bars, ETA countdowns
- `views/ContractsView.tsx` — Contract tracking
- `views/SettingsView.tsx` — User preferences (thresholds, FIO creds, theme)
- `views/SfcShortcutsSetting.tsx` — Editor for the Flight Control shortcut buttons (`sfcShortcuts` in `stores/settings.ts`)

## Burn Status

- `burn/SiteBurnCard.tsx` — One base's row, and the column header above the rows
- `burn/BurnRow.tsx` — Material-level burn row
- `burn/BurnBadge.tsx` — Urgency indicator (critical/warning/ok/surplus)
- `burn/DataSourceBadge.tsx` — Shows data source (WebSocket vs FIO vs cache)

## BURNACT and REPAIRACT

- `act/ActView.tsx` — The form, Preview / Execute, and the runner's buttons and log. Unmounting it cancels a run
- `act/AgentView.tsx` — One XIT AGENT stage, opened from a ship's AGT button on the fleet view: unload, mark done, load the base's output, send on
- `act/useActRun.ts`, `act/RunButtons.tsx` — The runner state and ACT / SKIP / CANCEL buttons both views share
- `act/act-package.ts` — Turns the form into the buy-then-transfer package the engine in `lib/act/` runs

## Shared

- `shared/Panel.tsx` — `Card` (bracketed surface) and `Panel` (Card with a title row)
- `shared/MaterialTile.tsx` — Material display (name, amount, color)
- `shared/ProgressBar.tsx` — Visual progress indicator
- `shared/TransferPicker.tsx` — Picks materials and amounts for Load Cargo and the base/warehouse move. Load Cargo at a base groups them by role (`core/cargo-roles.ts`)
- `shared/ConnectionStatusBadge.tsx` — Connection state and data age

## Core Logic (`core/`)

**`burn.ts`** — Integrates production orders, workforce needs, and inventory to compute daily burn rates, days remaining, and urgency classification.

Key functions:
- `calculateProductionRates()` — Sum of order inputs/outputs across lines, weighted by capacity
- `calculateWorkforceConsumption()` — Aggregate material needs across workforce tiers
- `classifyBurnType()` — Determines burn category (input/output/workforce)
- `classifyUrgency()` — Maps days remaining to urgency level (critical=3d, warning=5d, resupply=30d default)
- `calculateSiteBurn()` — Integrates all sources for a single site
- `calculateAllBurns()` — All sites

## Utilities (`lib/`)

- `buffer-refresh/` — Batch refresh logic (navigates through forms via buffer commands)
- `material-colors.ts` — Material → CSS color mapping (burn urgency, production type)
- `material-categories.ts` — Material taxonomy (food, fuel, etc.)
- `material-lookup.ts` — Ticker → category
- `fio/` — FIO REST API integration (game data: materials, recipes, planets)
- `diagnostics.ts` — Debug overlay for troubleshooting
- `address.ts` — Game location parsing (system/planet/station)
