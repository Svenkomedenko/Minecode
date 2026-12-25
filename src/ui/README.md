# Sučelje

`createUI(deps)` sastavlja sve zaslone, HUD i dodirni unos u zadani korijen (`#sucelje`); `createIconProvider(textures)` crta ikone.

## Ponašanje na koje se `src/game` oslanja

- `ui.show()` je idempotentan. Prelazak u `pause`, `settings` ili `help` tijekom igre zove `api.setPaused(true)`, a povratak u igru `api.setPaused(false)`, svaki jednom. Ranac se ponaša jednako; smrt ne pauzira.
- Na `InputFrame.pause` i `openInventory` igra odgovara s `ui.show('pause')` i `ui.show('inventory')`. Isto vrijedi za gubitak zaključanog pokazivača.
- Nakon uspješnog `createWorld`/`loadWorld` sučelje samo prelazi iz `loading` u `game` ako je `attach()` već pozvan; ako obećanje bude odbijeno, vraća prethodni zaslon i prikazuje pogrešku.
- `player:died` otvara zaslon smrti, a `player:respawned` ga zatvara. Skrivanje kartice i uspravni položaj na mobitelu otvaraju pauzu.
- Izvan zaslona `game` tipke Escape, strelice, E (u rancu), P (na pauzi) i zadržani Razmak/Enter ne dolaze do slušatelja igre.
- Skriveni ili isključeni `touch` daje mirno stanje. `sample()` vraća uvijek isti objekt, pa ga ne treba čuvati između okvira.

## Oznake za testove (`data-testid`)

| Područje | Oznake |
| --- | --- |
| Zasloni | `screen-loading`, `screen-menu`, `screen-worlds`, `screen-create`, `screen-settings`, `screen-help`, `screen-pause`, `screen-inventory`, `screen-death`; trenutačni je i u `#sucelje[data-screen]` |
| Učitavanje | `loading-text`, `loading-bar` (`aria-valuenow`) |
| Izbornik | `btn-continue`, `btn-new-world`, `btn-worlds`, `btn-settings`, `btn-help`, `btn-fullscreen` |
| Povratak | `btn-back` (postoji u svakoj stranici, tražiti unutar zaslona) |
| Svjetovi | `world-list`, `world-item` (`data-world-id`), `world-load`, `world-delete`, `world-delete-confirm`, `world-delete-cancel`, `worlds-note`, `btn-worlds-new` |
| Novi svijet | `input-world-name`, `input-seed`, `btn-random-seed`, `mode-survival`, `mode-creative`, `btn-create` |
| Postavke | `setting-<polje>`; izbori `setting-quality-low`, `setting-touchControls-on` i slično; `btn-reset-settings` |
| Pomoć | `help-homescreen` (samo bez Fullscreen API-ja) |
| Pauza | `btn-resume`, `btn-save`, `btn-pause-settings`, `btn-pause-help`, `btn-quit`, `btn-pause-fullscreen`; `btn-quit-discard` nakon neuspjelog spremanja |
| Smrt | `death-cause`, `btn-respawn`, `btn-death-quit` |
| Ranac | `pack-grid`, `slot-0` do `slot-31`, `item-info`, `btn-eat`, `btn-split`, `btn-quick-move`, `btn-toss`, `btn-sort`, `btn-close-inventory` |
| Izrada | `recipe-list`, `recipe-<id>`, `craft-one`, `craft-five` (unutar recepta), `craft-tab-<all\|tools\|building\|food\|materials>`, `filter-craftable`, `craft-status` |
| Paleta | `palette`, `palette-<ključ predmeta>`, `palette-tab-<building\|nature\|tools\|food\|materials>`, `palette-status` |
| HUD | `hud`, `hud-vitals`, `hud-health`, `hud-food`, `hud-day`, `compass`, `beacon-distance`, `beacon-progress` (`data-lit`), `hotbar`, `hotbar-0` do `hotbar-7`, `hud-label`, `hud-stats`, `hud-saved`, `gained`, `goal-banner`, `toasts`, `toast` |
| Dodir | `touch-layer`, `touch-stick`, `touch-jump`, `touch-dig`, `touch-build`, `touch-descend`, `touch-inventory`, `touch-pause` |
| Ostalo | `tutorial`, `tutorial-close`, `rotate-hint`, `rotate-dismiss` |

Upute pri prvoj igri isključuju se zapisom `localStorage['minecode:upute'] = '1'`.
Gumbi `touch-*` reagiraju na `pointerdown`, pa u testu treba `tap()` ili `dispatchTouchEvent`, a ne `element.click()`.
