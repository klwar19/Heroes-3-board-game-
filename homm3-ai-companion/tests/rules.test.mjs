import assert from "node:assert/strict";
import {
  nextCombatActivation,
  parseCards,
  parseCost,
  parseUnitRows,
  planAiTurn,
  townRuling
} from "../src/rules.js";

const turn = planAiTurn({
  aiLocation: "Center road",
  playerHeroes: "",
  localObjectives: "Gold Mine:2, Settlement:3",
  route: "Road, Town",
  movement: 3
});
assert.equal(turn[0].kind, "flag");
assert.match(turn[0].title, /Gold Mine/);
assert.equal(turn[1].kind, "move");

const attackTurn = planAiTurn({
  aiLocation: "Center road",
  playerHeroes: "Main Hero",
  localObjectives: "Gold Mine:1",
  route: "Town",
  movement: 3
});
assert.equal(attackTurn.length, 1);
assert.equal(attackTurn[0].kind, "attack");

const aiUnits = parseUnitRows("Griffin,silver,flying,8,3,0,4,0,3", "ai");
const playerUnits = parseUnitRows("Centaur,bronze,ground,8,3,1,3,3,1\nElf,bronze,ranged,7,3,0,3,4,0", "player");
const result = nextCombatActivation({
  aiUnits,
  playerUnits,
  aiDeck: parseCards("Overwhelm|attack|+1 attack"),
  spells: parseCards("Magic Arrow|damage|1 damage"),
  activeSide: "ai"
});
assert.equal(result.acting.name, "Griffin");
assert.equal(result.card.name, "Overwhelm");
assert.ok(result.steps.some((step) => step.includes("Attack") || step.includes("Move")));

const ranged = nextCombatActivation({
  aiUnits: parseUnitRows("Evil Eye,bronze,ranged,6,2,1,3,0,0", "ai"),
  playerUnits,
  aiDeck: [],
  spells: [],
  activeSide: "ai"
});
assert.equal(ranged.target.name, "Elf");

const ruling = townRuling({
  resources: { gold: 10, materials: 3, valuables: 1 },
  income: { gold: 5, materials: 2, valuables: 0 },
  cost: parseCost("City Hall, 13, 5, 0"),
  used: { build: false, population: true, spell: false }
});
assert.equal(ruling.affordable, true);
assert.equal(ruling.afterPay.gold, 2);
assert.ok(ruling.warnings.some((warning) => warning.includes("Population")));

console.log("rules.test.mjs passed");
