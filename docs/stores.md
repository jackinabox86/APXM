# Zustand Stores & State Patterns

## Entity Stores  (shadow batching during message bursts)

- `sites` — Player's bases/stations and their properties
- `production` — Production lines and queued orders
- `workforce` — Per-base workforce tiers and their needs
- `storage` — All storage containers for the player (see StoreType table below)
- `ships` — Fleet vessels, cargo, fuel state
- `flights` — In-transit ship movements
- `contracts` — Active/completed contracts
- `balances` — Cash, wallet info

### Storage Types (`PrunApi.StoreType`)

Every `PrunApi.Store` has a `type` field that distinguishes its purpose:

| `type`               | Meaning |
|----------------------|---------|
| `STORE`              | Base inventory (tied to a site via `addressableId = siteId`) |
| `SHIP_STORE`         | Ship cargo hold |
| `STL_FUEL_STORE`     | Ship STL fuel tank |
| `FTL_FUEL_STORE`     | Ship FTL fuel tank |
| `WAREHOUSE_STORE`    | CX warehouse |
| `CONSTRUCTION_STORE` | Construction site materials |
| `UPKEEP_STORE`       | Base upkeep buffer |
| `VORTEX_FUEL_STORE`  | Vortex fuel tank |

**Ship stores**: A ship has three stores sharing the same `name` (the ship's registration name). `storagesStore.getByName()` returns whichever comes first — use `storagesStore.getByNameAndType(name, type)` to target a specific one.

**Burn calculations** use only `STORE` type. See `core/burn.ts`.

### `PrunApi.Material.name` is camelCase

`material.name` is an internal identifier like `"pioneerLuxuryDrink"`, not a display string. Use `material.ticker` for matching against APEX UI elements. The `selectMaterial()` helper in `lib/act/action-steps/cont-utils.ts` picks a material in an APEX form.

## Singleton Stores (normal Zustand)

- `connection` — WebSocket connection state, message count, APEX unresponsiveness detection
- `gameState` — Active tab, filters, open sheet, open BURNACT/REPAIRACT form, whether APEX is visible
- `settings` — User preferences (burn thresholds, FIO credentials, theme)
- `reference` — Material list (from the game at login, FIO before that) and FIO exchange prices
- `company` — Player company info
- `warehouses` — CX warehouse locations and inventory
- `cache` — localStorage rehydration state
- `agentChannel` (`stores/agent-channel.ts`) — Messages of the private `refined-agent` channel, where Refined PrUn posts agent stages; `lib/act/agent-sync.ts` decodes them. The game sends the history once per connection
- `refreshState` — Buffer refresh mode (auto vs manual)
- `siteSources` — Per-site data origin tracking (WebSocket vs FIO vs cache)

## Message Handlers (`stores/message-handlers.ts`)

Registers a type → handler map for all game message types. Each handler updates relevant stores based on message payload. Called from the batched processor in content.tsx.

## Async Initialization Order

1. Settings hydrate first (`waitForSettingsHydration()`)
2. Entity stores rehydrate from cache (`rehydrateAllStores()`)
3. FIO fetch runs concurrently (fire-and-forget)
4. Auto-refresh triggers after sites are loaded

## Material Identifiers

Materials have three distinct identifiers:

| Identifier | Example | Notes |
|---|---|---|
| `ticker` | `COF`, `PWO`, `REP` | Short 3-letter code used in most game APIs |
| `name` | `pioneerLuxuryDrink`, `pioneerLuxuryClothing`, `settlerLuxuryTools` | In-game identifier, used as i18n key |
| display name | `"Caffeinated Infusion"`, `"Padded Work Overalls"`, `"Repair Kit"` | Localized string from `window['PrUn_i18n']` |

The `Material` object is the bridge between all three — it carries `.ticker` and `.name` directly, and its `.name` is the key for the i18n display name lookup (`PrunI18N[Material.${material.name}.name]`).

**Lookup helpers** (from refined-prun patterns):

```typescript
// ticker ↔ Material (materials.ts)
materialsStore.getByTicker(ticker)   // ticker → Material
materialsStore.getByName(name)       // in-game name → Material

// Material ↔ display name (i18n.ts)
getMaterialName(material)            // Material → localized display name
getMaterialByName(displayName)       // localized display name → Material
```

Convert between any two identifiers via `Material`:
`"COF" → getByTicker() → Material → getMaterialName() → "Caffeinated Infusion"`

The i18n system (`window['PrUn_i18n']`) supports multiple languages — the same `Material` with `name: "Iron"` renders as "Hierro" in Spanish. Always use `getMaterialName()` for display rather than hardcoding English strings.

## Store Pattern

Stores use immer middleware (mutate draft directly):

```typescript
const useExampleStore = create<State>((set) => ({
  count: 0,
  increment: () => set((s) => { s.count++; }),
  reset: () => set({ count: 0, flag: false }),
}));
```

Subscribe to changes:
```typescript
const unsubscribe = useStore.subscribe((state) => {
  if (state.connected) { ... }
});
```
