import {
  nextCombatActivation,
  parseCards,
  parseCost,
  parseUnitRows,
  planAiTurn,
  townRuling
} from "./rules.js";

const state = {
  combat: null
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
  const steps = planAiTurn(data);
  const list = document.getElementById("turn-output");
  list.innerHTML = steps.map((step) => `
    <li class="${step.kind}">
      <strong>${escapeHtml(step.title)}</strong>
      <span>${escapeHtml(step.body)}</span>
    </li>
  `).join("");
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

document.getElementById("turn-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
document.getElementById("combat-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
document.getElementById("town-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
