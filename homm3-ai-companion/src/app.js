import {
  planAiTurnFromSlots,
  nextCombatActivation,
  parseCards,
  parseCost,
  parseUnitRows,
  townRuling
} from "./rules.js";
import { WIKI_CATALOG } from "./wikiCatalog.js";

const state = {
  combat: null,
  tileType: "I",
  tileId: "",
  slotStates: new Map()
};

document.querySelectorAll(".tab").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((tab) => tab.classList.remove("active"));
    document.querySelectorAll(".panel").forEach((panel) => panel.classList.remove("active"));
    button.classList.add("active");
    document.getElementById(button.dataset.tab).classList.add("active");
  });
});

document.getElementById("turn-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.currentTarget));
  const tile = selectedTile();
  const slots = slotsForTile(tile);
  const { steps, slotRulings } = planAiTurnFromSlots({
    aiLocation: data.aiLocation,
    movement: data.movement,
    route: data.route,
    slots,
    autoWinNeutral: data.autoWinNeutral === "on"
  });
  const list = document.getElementById("turn-output");
  list.innerHTML = steps.map((step) => `
    <li class="${step.kind}">
      <strong>${escapeHtml(step.title)}</strong>
      <span>${escapeHtml(step.body)}</span>
    </li>
  `).join("");
  renderSlotRulings(slotRulings);
});

document.getElementById("combat-form").addEventListener("submit", (event) => {
  event.preventDefault();
  state.combat = readCombatForm(event.currentTarget);
  renderCombat(nextCombatActivation(state.combat));
});

document.getElementById("advance-combat").addEventListener("click", () => {
  if (!state.combat) {
    state.combat = readCombatForm(document.getElementById("combat-form"));
  }
  const result = nextCombatActivation(state.combat);
  state.combat.aiUnits = result.board.filter((unit) => unit.side === "ai");
  state.combat.playerUnits = result.board.filter((unit) => unit.side === "player");
  if (result.card) state.combat.aiDeck = state.combat.aiDeck.slice(1);
  renderCombat(result);
});

document.getElementById("town-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const ruling = townRuling({
    resources: {
      gold: Number(form.get("gold")),
      materials: Number(form.get("materials")),
      valuables: Number(form.get("valuables"))
    },
    income: {
      gold: Number(form.get("goldIncome")),
      materials: Number(form.get("materialsIncome")),
      valuables: Number(form.get("valuablesIncome"))
    },
    cost: parseCost(form.get("cost")),
    used: {
      build: form.get("buildUsed") === "on",
      population: form.get("populationUsed") === "on",
      spell: form.get("spellUsed") === "on"
    }
  });
  document.getElementById("town-output").innerHTML = `
    <p><strong>After Resource round income:</strong> ${resourceText(ruling.afterIncome)}</p>
    <p><strong>Printed cost is ${ruling.affordable ? "affordable" : "not affordable"}.</strong></p>
    <p><strong>After payment:</strong> ${resourceText(ruling.afterPay)}</p>
    ${ruling.warnings.length ? `<ul>${ruling.warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join("")}</ul>` : "<p>No token conflicts detected.</p>"}
  `;
});

function readCombatForm(form) {
  const data = Object.fromEntries(new FormData(form));
  return {
    difficulty: data.difficulty,
    activeSide: data.activeSide,
    aiUnits: parseUnitRows(data.aiUnits, "ai"),
    playerUnits: parseUnitRows(data.playerUnits, "player"),
    aiDeck: parseCards(data.aiDeck),
    spells: parseCards(data.spells)
  };
}

function setupTurnPlanner() {
  document.querySelectorAll(".type-chip").forEach((button) => {
    button.addEventListener("click", () => {
      state.tileType = button.dataset.tileType;
      state.slotStates.clear();
      document.querySelectorAll(".type-chip").forEach((chip) => chip.classList.remove("active"));
      button.classList.add("active");
      renderTileOptions();
      ensureAiDefault();
      renderSlots();
      submitTurn();
    });
  });

  document.getElementById("tile-select").addEventListener("change", (event) => {
    state.tileId = event.target.value;
    state.slotStates.clear();
    ensureAiDefault();
    renderSlots();
    submitTurn();
  });

  renderTileOptions();
  ensureAiDefault();
  renderSlots();
}

function setupCatalog() {
  const counts = WIKI_CATALOG.counts;
  document.getElementById("catalog-counts").textContent =
    `${WIKI_CATALOG.cards.length} catalog entries: ${counts.units} units/enemies, ${counts.heroes} heroes, ${counts.spells} spells, ${counts.abilities} abilities, ${counts.artifacts} artifacts, ${counts.war_machines} war machines.`;
  document.getElementById("catalog-search").addEventListener("input", renderCatalog);
  document.getElementById("catalog-category").addEventListener("change", renderCatalog);
  renderCatalog();
}

function renderTileOptions() {
  const select = document.getElementById("tile-select");
  const tiles = WIKI_CATALOG.tiles.filter((tile) => tile.tileType === state.tileType);
  select.innerHTML = tiles.map((tile) => `
    <option value="${escapeHtml(tile.id)}">${escapeHtml(tile.name)} · ${escapeHtml(tile.terrain || "terrain")} · ${tile.slots.length} slots</option>
  `).join("");
  state.tileId = tiles.some((tile) => tile.id === state.tileId) ? state.tileId : tiles[0]?.id || "";
  select.value = state.tileId;
}

function renderSlots() {
  const tile = selectedTile();
  const grid = document.getElementById("slot-grid");
  if (!tile) {
    grid.innerHTML = "<p>No tile data found for this tile type.</p>";
    return;
  }

  grid.innerHTML = slotsForTile(tile).map((slot) => `
    <button type="button" class="slot-card ${escapeHtml(slot.state)}" data-slot-index="${slot.index}">
      <span class="slot-num">${slot.index}</span>
      <strong>${escapeHtml(slot.label)}</strong>
      <small>${slot.difficulty ? `Guard ${escapeHtml(slot.difficulty)} · ` : ""}${escapeHtml(roleLabel(slot.role))}</small>
      <em>${escapeHtml(stateLabel(slot.state))}</em>
    </button>
  `).join("");

  grid.querySelectorAll(".slot-card").forEach((button) => {
    button.addEventListener("click", () => {
      cycleSlotState(Number(button.dataset.slotIndex));
      renderSlots();
      submitTurn();
    });
  });
}

function renderSlotRulings(rulings) {
  document.getElementById("slot-rulings").innerHTML = rulings.map((ruling) => `
    <article class="ruling-chip ${escapeHtml(ruling.slot.state)}">
      <strong>Slot ${ruling.slot.index}: ${escapeHtml(ruling.action)}</strong>
      <span>${escapeHtml(ruling.slot.label)}</span>
      <p>${escapeHtml(ruling.reason)}</p>
    </article>
  `).join("");
}

function renderCatalog() {
  const query = document.getElementById("catalog-search").value.trim().toLowerCase();
  const category = document.getElementById("catalog-category").value;
  const cards = WIKI_CATALOG.cards
    .filter((card) => category === "all" || card.category === category)
    .filter((card) => !query || `${card.name} ${card.category} ${card.tags.join(" ")} ${card.summary || ""}`.toLowerCase().includes(query))
    .slice(0, 80);

  document.getElementById("catalog-results").innerHTML = cards.map((card) => `
    <article class="catalog-card">
      ${card.image ? `<img src="${escapeHtml(card.image)}" alt="" loading="lazy">` : `<div class="catalog-fallback">${escapeHtml(card.name.slice(0, 2))}</div>`}
      <div>
        <strong>${escapeHtml(card.name)}</strong>
        <span>${escapeHtml(card.category.replace("_", " "))}${card.tier ? ` · ${escapeHtml(card.tier)}` : ""}${card.type ? ` · ${escapeHtml(card.type)}` : ""}</span>
        ${unitStats(card)}
        <p>${escapeHtml(card.summary || card.abilityHint || "Open the wiki/card for exact text.")}</p>
        <a href="${escapeHtml(card.url)}" target="_blank" rel="noreferrer">Wiki source</a>
      </div>
    </article>
  `).join("");
}

function selectedTile() {
  return WIKI_CATALOG.tiles.find((tile) => tile.id === state.tileId) ||
    WIKI_CATALOG.tiles.find((tile) => tile.tileType === state.tileType);
}

function slotsForTile(tile) {
  return (tile?.slots || []).map((slot) => ({
    ...slot,
    state: state.slotStates.get(slot.index) || slot.defaultState || "available"
  }));
}

function ensureAiDefault() {
  if ([...state.slotStates.values()].includes("ai")) return;
  const tile = selectedTile();
  const firstOpen = (tile?.slots || []).find((slot) => slot.defaultState !== "blocked");
  if (firstOpen) state.slotStates.set(firstOpen.index, "ai");
}

function cycleSlotState(index) {
  const current = state.slotStates.get(index) || slotsForTile(selectedTile()).find((slot) => slot.index === index)?.defaultState || "available";
  const order = ["available", "ai", "player", "flagged", "blocked"];
  const next = order[(order.indexOf(current) + 1) % order.length] || "available";
  if (next === "ai") {
    for (const [slotIndex, value] of state.slotStates.entries()) {
      if (value === "ai") state.slotStates.delete(slotIndex);
    }
  }
  state.slotStates.set(index, next);
}

function submitTurn() {
  document.getElementById("turn-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
}

function roleLabel(role) {
  return {
    "mine": "Flaggable mine",
    "settlement": "Flaggable settlement",
    "town": "Town",
    "blocked": "Blocked",
    "empty": "Empty",
    "grail": "Grail",
    "obelisk": "Obelisk",
    "pandora": "Pandora's Box",
    "trading": "Trading",
    "resource": "Resource",
    "treasure": "Treasure"
  }[role] || "Map site";
}

function stateLabel(value) {
  return {
    available: "Available",
    ai: "AI here",
    player: "Player hero",
    flagged: "Already flagged",
    blocked: "Blocked"
  }[value] || value;
}

function unitStats(card) {
  if (card.category !== "units") return "";
  const bits = [
    card.attack !== null ? `ATK ${card.attack}` : "",
    card.defense !== null ? `DEF ${card.defense}` : "",
    card.health !== null ? `HP ${card.health}` : "",
    card.initiative !== null ? `INI ${card.initiative}` : ""
  ].filter(Boolean);
  return `<span>${escapeHtml(bits.join(" · "))}</span>`;
}

function renderCombat(result) {
  const board = document.getElementById("battle-board");
  board.innerHTML = "";
  for (let y = 0; y < 4; y += 1) {
    for (let x = 0; x < 5; x += 1) {
      const cell = document.createElement("div");
      cell.className = "cell";
      cell.dataset.coord = `${x},${y}`;
      const units = result.board.filter((unit) => unit.x === x && unit.y === y);
      cell.innerHTML = units.map((unit) => `
        <span class="unit ${unit.side} ${unit.acted ? "acted" : ""}" title="${escapeHtml(unit.name)}">
          ${escapeHtml(unit.name.slice(0, 2))}
        </span>
      `).join("");
      board.appendChild(cell);
    }
  }

  document.getElementById("combat-output").innerHTML = `
    <h3>${escapeHtml(result.summary)}</h3>
    <ol>${result.steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol>
  `;
}

function resourceText(resources) {
  return `${resources.gold} gold, ${resources.materials} materials, ${resources.valuables} valuables`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

setupTurnPlanner();
setupCatalog();
submitTurn();
document.getElementById("combat-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
document.getElementById("town-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
