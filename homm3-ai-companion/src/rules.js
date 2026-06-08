export const TIER_RANK = {
  bronze: 1,
  silver: 2,
  gold: 3,
  azure: 4
};

export function parseList(value) {
  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function parseObjectives(value) {
  return parseList(value).map((entry, index) => {
    const [name, distance = "1"] = entry.split(":").map((part) => part.trim());
    return { name, distance: Number(distance) || 1, index };
  });
}

export function parseUnitRows(value, side) {
  return String(value || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      const [name, tier, type, initiative, attack, defense, hp, x, y, ...ability] = line
        .split(",")
        .map((part) => part.trim());
      return {
        id: `${side}-${index}`,
        side,
        name: name || `${side} unit ${index + 1}`,
        tier: normalizeTier(tier),
        type: normalizeType(type),
        initiative: Number(initiative) || 0,
        attack: Number(attack) || 0,
        defense: Number(defense) || 0,
        hp: Number(hp) || 1,
        x: clamp(Number(x), 0, 4),
        y: clamp(Number(y), 0, 3),
        acted: false,
        ability: ability.join(", ").trim()
      };
    });
}

export function parseCards(value) {
  return String(value || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      const [name, type = "none", effect = "Resolve printed card text."] = line
        .split("|")
        .map((part) => part.trim());
      return { id: `card-${index}`, name, type, effect };
    });
}

export function parseCost(value) {
  const [name = "Action", gold = "0", materials = "0", valuables = "0"] = String(value || "")
    .split(",")
    .map((part) => part.trim());
  return {
    name,
    gold: Number(gold) || 0,
    materials: Number(materials) || 0,
    valuables: Number(valuables) || 0
  };
}

export function planAiTurnFromSlots({ aiLocation = "AI Hero", movement = 3, route = "", slots = [], autoWinNeutral = true }) {
  let mp = Number(movement) || 0;
  const steps = [];
  const normalizedSlots = slots.map((slot, index) => ({
    ...slot,
    index: slot.index || index + 1,
    state: slot.state || slot.defaultState || "available"
  }));
  const aiSlot = normalizedSlots.find((slot) => slot.state === "ai") || null;
  const path = Array.isArray(route) ? [...route] : parseList(route);

  if (!aiSlot) {
    steps.push({
      title: "Place the AI hero first",
      body: "Click one tile slot until it shows 'AI here'. The solo movement priority depends on where the AI currently stands.",
      kind: "wait"
    });
    return { steps, slotRulings: describeSlotRulings(normalizedSlots, autoWinNeutral) };
  }

  const playerTargets = normalizedSlots
    .filter((slot) => slot.state === "player")
    .map((slot) => ({ ...slot, distance: slotDistance(aiSlot, slot) }))
    .sort((a, b) => a.distance - b.distance || a.index - b.index);

  if (playerTargets.length > 0 && mp > 0) {
    const target = playerTargets[0];
    const reaches = target.distance <= mp;
    steps.push({
      title: reaches ? `Spend all ${mp} MP to engage the player hero` : `Spend all ${mp} MP moving toward the player hero`,
      body: `Priority 1: a player Hero is on this same tile at slot ${target.index} (${target.label}). ${reaches ? "Start Hero vs AI combat when the AI reaches them." : `Move ${aiLocation} as close as possible; ${target.distance - mp} distance remains by your table path.`}`,
      kind: "attack"
    });
    return { steps, slotRulings: describeSlotRulings(normalizedSlots, autoWinNeutral) };
  }

  let current = aiSlot;
  while (mp > 0) {
    const objectives = normalizedSlots
      .filter((slot) => isDefaultAiFlagTarget(slot))
      .map((slot) => ({ ...slot, distance: slotDistance(current, slot) }))
      .sort((a, b) => a.distance - b.distance || priorityForSlot(a) - priorityForSlot(b) || a.index - b.index);

    if (objectives.length > 0) {
      const target = objectives[0];
      if (target.distance <= mp) {
        mp -= target.distance;
        current = { ...target, state: "ai" };
        const guard = target.difficulty ? ` If the location is guarded (${target.difficulty}), solo-script handling says the AI wins neutral combat automatically while moving.` : "";
        steps.push({
          title: `Move to slot ${target.index} and Flag ${target.label}`,
          body: `Priority 2: nearest unflagged Mine/Settlement on this tile. Spend ${target.distance} MP; remaining MP ${mp}.${autoWinNeutral ? guard : ""}`,
          kind: "flag"
        });
        target.state = "flagged";
        const original = normalizedSlots.find((slot) => slot.index === target.index);
        if (original) original.state = "flagged";
        continue;
      }

      steps.push({
        title: `Move toward ${target.label}`,
        body: `Priority 2: closest unflagged Mine/Settlement is slot ${target.index}, but it is ${target.distance} steps away and the AI has ${mp} MP. Spend all MP moving closer; do not flag yet.`,
        kind: "move"
      });
      mp = 0;
      break;
    }

    if (path.length > 0) {
      const next = path.shift();
      mp -= 1;
      steps.push({
        title: `Move toward player Town: ${next}`,
        body: `Priority 3: no same-tile player Hero and no unflagged Mine/Settlement on this tile. Remaining MP: ${mp}.`,
        kind: "move"
      });
      continue;
    }

    steps.push({
      title: "No default AI map action remains",
      body: "The AI has no same-tile player Hero, no unflagged Mine/Settlement, and no route-to-town step entered. Check the scenario for special AI behavior.",
      kind: "wait"
    });
    break;
  }

  return { steps: steps.length ? steps : [{ title: "No MP available", body: "The AI hero cannot move this turn.", kind: "wait" }], slotRulings: describeSlotRulings(normalizedSlots, autoWinNeutral) };
}

export function describeSlotRulings(slots, autoWinNeutral = true) {
  return slots.map((slot, index) => {
    const normalized = { ...slot, index: slot.index || index + 1, state: slot.state || slot.defaultState || "available" };
    let action = "Ignore unless scenario says otherwise";
    let reason = "The default solo AI only chases player Heroes, flags Mines/Settlements, then moves toward the player's Town.";

    if (normalized.state === "blocked" || normalized.role === "blocked") {
      action = "Cannot enter";
      reason = "Blocked fields are illegal movement spaces.";
    } else if (normalized.state === "player") {
      action = "Priority 1 target";
      reason = "If the player Hero is on the same tile, the AI spends all MP moving toward them and starts combat if reachable.";
    } else if (normalized.state === "ai") {
      action = "AI starts here";
      reason = "Use this slot as the origin for nearest-target decisions.";
    } else if (isDefaultAiFlagTarget(normalized)) {
      action = "Priority 2 flag target";
      reason = `${normalized.role === "mine" ? "Mines" : "Settlements"} are flagged automatically by the solo AI. ${normalized.difficulty && autoWinNeutral ? "AI neutral combat is auto-won during map movement." : ""}`.trim();
    } else if (normalized.state === "flagged") {
      action = "Already handled";
      reason = "Already flagged/visited slots are ignored for default AI targeting.";
    } else if (normalized.role === "town") {
      action = "Route destination only";
      reason = "The default AI moves toward the player's Town when no local attack/flag target exists; town siege details are scenario-dependent.";
    }

    return { slot: normalized, action, reason };
  });
}

export function planAiTurn({ aiLocation, playerHeroes, localObjectives, route, movement }) {
  const heroes = parseList(playerHeroes);
  const objectives = parseObjectives(localObjectives).sort((a, b) => a.distance - b.distance || a.index - b.index);
  const path = parseList(route);
  let mp = Number(movement) || 0;
  const steps = [];
  let location = aiLocation || "AI hero";

  while (mp > 0) {
    if (heroes.length > 0) {
      const target = heroes.shift();
      steps.push({
        title: `Spend ${mp} MP to engage ${target}`,
        body: "Official solo priority 1: if a player Hero is on the same map tile, move toward them and begin Combat if reachable.",
        kind: "attack"
      });
      mp = 0;
      break;
    }

    const reachableObjectiveIndex = objectives.findIndex((objective) => objective.distance <= mp);
    if (reachableObjectiveIndex >= 0) {
      const objective = objectives.splice(reachableObjectiveIndex, 1)[0];
      mp -= objective.distance;
      location = objective.name;
      steps.push({
        title: `Move to ${objective.name} and Flag it`,
        body: `Official solo priority 2: spend ${objective.distance} MP toward the closest Mine or Settlement on this map tile. Remaining MP: ${mp}.`,
        kind: "flag"
      });
      continue;
    }

    if (path.length > 0) {
      const next = path.shift();
      mp -= 1;
      location = next;
      steps.push({
        title: `Move toward player Town: ${next}`,
        body: `Official solo priority 3: no same-tile Hero or flaggable economy remains, so the AI advances on the player's Town. Remaining MP: ${mp}.`,
        kind: "move"
      });
      continue;
    }

    steps.push({
      title: `No legal progress from ${location}`,
      body: "No targets, local objectives, or route steps were provided. Leave unused MP unspent unless the scenario gives custom AI behavior.",
      kind: "wait"
    });
    break;
  }

  return steps.length ? steps : [{ title: "No MP available", body: "The AI hero cannot move this turn.", kind: "wait" }];
}

function isDefaultAiFlagTarget(slot) {
  return ["mine", "settlement"].includes(slot.role) && !["flagged", "blocked", "player", "ai"].includes(slot.state);
}

function slotDistance(a, b) {
  if (!a || !b || a.index === b.index) return 0;
  return Math.max(1, Math.abs(Number(a.index) - Number(b.index)));
}

function priorityForSlot(slot) {
  if (slot.role === "mine") return 0;
  if (slot.role === "settlement") return 1;
  return 2;
}

export function nextCombatActivation({ aiUnits, playerUnits, aiDeck, spells, activeSide = "ai" }) {
  const actingUnits = activeSide === "ai" ? aiUnits : playerUnits;
  const enemies = activeSide === "ai" ? playerUnits : aiUnits;
  const acting = chooseNextUnit(actingUnits, enemies);
  if (!acting) {
    return {
      summary: "Combat round complete",
      steps: ["All units on the active side have acted. Clear activation markers and begin the next combat round if the battle continues."],
      board: [...aiUnits, ...playerUnits]
    };
  }

  const card = activeSide === "ai" ? aiDeck[0] || null : null;
  const target = chooseTarget(acting, enemies);
  const move = target ? movementToward(acting, target) : null;
  const spell = card?.type === "spell" ? chooseSpell(spells, acting, enemies, aiUnits) : null;
  const canAttackAfterMove = target ? canAttack({ ...acting, x: move.to.x, y: move.to.y }, target) : false;
  const shouldDefend = !target || (!canAttackAfterMove && move.distance === 0);

  const steps = [];
  if (card) {
    steps.push(`Draw AI card: ${card.name}. ${card.effect}`);
  } else if (activeSide === "ai") {
    steps.push("AI deck empty: reshuffle its discard pile if your scenario instructs you to do so.");
  }
  if (spell) {
    steps.push(`Use spell window before the attack: ${spell.name}. Target: ${spell.target.name}. ${spell.reason}`);
  }
  if (target) {
    if (move.distance > 0) {
      steps.push(`Move ${acting.name} ${move.distance} space(s) from ${coord(acting)} to ${coord(move.to)} toward ${target.name}.`);
    }
    if (canAttackAfterMove) {
      steps.push(`Attack ${target.name}. Roll the attack die, add ${acting.attack}, then subtract ${target.defense} defense unless damage is from a spell/effect.`);
      if (isAdjacent(move.to, target) && target.hp > 0) {
        steps.push(`If ${target.name} survives and has not retaliated this combat round, resolve Retaliation Attack.`);
      }
    } else {
      steps.push(`${acting.name} cannot attack after moving. Mark activation complete.`);
    }
  }
  if (shouldDefend) {
    steps.push(`${acting.name} has no useful attack line. Defend and place a Defense token if this is a player-controlled AI Hero fight; neutral units instead move toward enemies when possible.`);
  }
  if (acting.ability) {
    steps.push(`Check printed ability: ${acting.ability}`);
  }

  return {
    acting,
    target,
    card,
    spell,
    move,
    summary: `${acting.name} activates at initiative ${acting.initiative}`,
    steps,
    board: [...aiUnits, ...playerUnits].map((unit) => unit.id === acting.id ? { ...unit, x: move?.to.x ?? unit.x, y: move?.to.y ?? unit.y, acted: true } : unit)
  };
}

export function applyIncome(resources, income) {
  return {
    gold: Number(resources.gold) + Number(income.gold || 0),
    materials: Number(resources.materials) + Number(income.materials || 0),
    valuables: Number(resources.valuables) + Number(income.valuables || 0)
  };
}

export function canPay(resources, cost) {
  return resources.gold >= cost.gold && resources.materials >= cost.materials && resources.valuables >= cost.valuables;
}

export function payCost(resources, cost) {
  if (!canPay(resources, cost)) return resources;
  return {
    gold: resources.gold - cost.gold,
    materials: resources.materials - cost.materials,
    valuables: resources.valuables - cost.valuables
  };
}

export function townRuling({ resources, income, cost, used }) {
  const afterIncome = applyIncome(resources, income);
  const affordable = canPay(afterIncome, cost);
  const afterPay = payCost(afterIncome, cost);
  return {
    afterIncome,
    affordable,
    afterPay,
    warnings: [
      used.build ? "Build token is already flipped: you cannot build again until next round." : null,
      used.population ? "Population token is already flipped: no more recruit/reinforce/secondary hero action this round." : null,
      used.spell ? "Spell Book token is already flipped: no more Mage Guild purchase this round." : null,
      affordable ? null : "Not enough resources after income for this printed cost."
    ].filter(Boolean)
  };
}

function chooseNextUnit(actingUnits, enemies) {
  if (!actingUnits.length || !enemies.length) return null;
  return [...actingUnits]
    .filter((unit) => !unit.acted && unit.hp > 0)
    .sort((a, b) => b.initiative - a.initiative || TIER_RANK[b.tier] - TIER_RANK[a.tier])[0] || null;
}

function chooseTarget(unit, enemies) {
  const liveEnemies = enemies.filter((enemy) => enemy.hp > 0);
  if (!liveEnemies.length) return null;
  const tierRank = TIER_RANK[unit.tier] || 1;
  const rangedEnemies = liveEnemies.filter((enemy) => enemy.type === "ranged");
  let pool = liveEnemies;

  if (unit.type === "ranged") {
    pool = [
      ...rangedEnemies.filter((enemy) => enemy.tier === unit.tier),
      ...rangedEnemies.filter((enemy) => (TIER_RANK[enemy.tier] || 1) < tierRank),
      ...rangedEnemies.filter((enemy) => (TIER_RANK[enemy.tier] || 1) > tierRank),
      ...liveEnemies.filter((enemy) => enemy.type !== "ranged" && enemy.tier === unit.tier),
      ...liveEnemies.filter((enemy) => enemy.type !== "ranged")
    ];
  } else {
    const sameTier = liveEnemies.filter((enemy) => enemy.tier === unit.tier);
    const lowerTier = liveEnemies.filter((enemy) => (TIER_RANK[enemy.tier] || 1) < tierRank);
    const higherTier = liveEnemies.filter((enemy) => (TIER_RANK[enemy.tier] || 1) > tierRank);
    pool = [...sameTier, ...lowerTier, ...higherTier];
  }

  return pool
    .filter((enemy, index, all) => all.findIndex((candidate) => candidate.id === enemy.id) === index)
    .sort((a, b) => distance(unit, a) - distance(unit, b) || a.hp - b.hp)[0];
}

function chooseSpell(spells, acting, enemies, allies) {
  if (!spells.length) return null;
  const damage = spells.find((spell) => spell.type === "damage");
  if (damage) {
    const target = [...enemies].sort((a, b) => a.hp - b.hp || distance(acting, a) - distance(acting, b))[0];
    return { ...damage, target, reason: "Damage spells prefer the lowest HP enemy that can be removed or softened." };
  }
  const debuff = spells.find((spell) => spell.type === "debuff");
  if (debuff) {
    const target = [...enemies].sort((a, b) => b.attack - a.attack)[0];
    return { ...debuff, target, reason: "Debuffs prefer the strongest enemy attack value." };
  }
  const buff = spells.find((spell) => spell.type === "buff");
  if (buff) {
    const target = [...allies].sort((a, b) => distance(a, enemies[0]) - distance(b, enemies[0]))[0];
    return { ...buff, target, reason: "Buffs prefer the most exposed allied unit." };
  }
  return null;
}

function movementToward(unit, target) {
  if (unit.type === "ranged" && hasLineOfFire(unit, target)) {
    return { distance: 0, to: { x: unit.x, y: unit.y } };
  }
  const maxMove = unit.type === "ranged" ? 1 : 3;
  let current = { x: unit.x, y: unit.y };
  let spent = 0;
  while (spent < maxMove && !canAttack({ ...unit, ...current }, target)) {
    const dx = Math.sign(target.x - current.x);
    const dy = Math.sign(target.y - current.y);
    if (Math.abs(target.x - current.x) >= Math.abs(target.y - current.y) && dx !== 0) {
      current = { x: clamp(current.x + dx, 0, 4), y: current.y };
    } else if (dy !== 0) {
      current = { x: current.x, y: clamp(current.y + dy, 0, 3) };
    } else {
      break;
    }
    spent += 1;
  }
  return { distance: spent, to: current };
}

function canAttack(unit, target) {
  if (unit.type === "ranged") return hasLineOfFire(unit, target);
  return isAdjacent(unit, target);
}

function hasLineOfFire(unit, target) {
  return !isAdjacent(unit, target) || unit.type === "ranged";
}

function isAdjacent(a, b) {
  return distance(a, b) === 1;
}

function distance(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function coord(unit) {
  return `(${unit.x}, ${unit.y})`;
}

function normalizeTier(value) {
  const tier = String(value || "bronze").toLowerCase();
  return TIER_RANK[tier] ? tier : "bronze";
}

function normalizeType(value) {
  const type = String(value || "ground").toLowerCase();
  return ["ground", "flying", "ranged"].includes(type) ? type : "ground";
}

function clamp(value, min, max) {
  if (Number.isNaN(value)) return min;
  return Math.max(min, Math.min(max, value));
}
