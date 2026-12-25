# Tidebound

A small HTML5 Canvas ocean adventure built with plain CSS and JavaScript.

## Run

Open `index.html` in a modern browser. Choose **Set sail** to visit Saltwind
Cove to begin Level 1. Steer with WASD or the arrow keys; incoming swells and
shoreline collisions can damage the boat or cove. Mangrove roots reduce wave
damage. Select the seedling in the planting kit and click a sandy shoreline to
preview and plant it. Plant five to complete the level and earn your score.
Focus the map and use Shift + arrow keys to position a planting preview, then
press Enter to plant. Use **Back to menu** to return to the main menu.

The coastal scene is drawn in Canvas and includes animated wave fronts, sandy
island shores, shallow reefs, mangroves, palm vegetation, collision detection,
root-based damage reduction, scoring, and Level 1 progress.

## Project structure

- `index.html` — page markup, menu, and Canvas entry point
- `css/` — menu, world HUD, and responsive styles
- `js/` — Canvas scenes and boat controls
- `assets/` — images, audio, and other game resources
