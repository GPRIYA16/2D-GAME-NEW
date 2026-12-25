const canvas = document.querySelector("#ocean");
const context = canvas.getContext("2d");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

let animationFrame = 0;
let sceneWidth = 0;
let sceneHeight = 0;
let activeScene = "menu";
let previousFrame = 0;
const pressedKeys = new Set();
const sailingBoat = { x: 0.48, y: 0.66, heading: 0 };
const plantedMangroves = [];
const mangroveInventory = { seedlings: 8, selected: true };
let plantingPreview = null;
let plantingPreviewIsValid = false;
const ROOT_COVERAGE_RATIO = 0.105;
const LEVEL_PLANTING_GOAL = 5;
const WAVE_DURATION = 10;
const WAVE_IMPACT_PHASE = 0.68;
const levelState = {
  started: false,
  active: false,
  finished: null,
  elapsed: 0,
  score: 0,
  hull: 100,
  shoreHealth: 100,
  rootCoverage: 0,
  collisionCooldown: 0,
  lastBoatWave: -1,
  lastShoreWave: -1,
  coverageMilestone: 0,
};

const stars = Array.from({ length: 48 }, (_, index) => {
  const seed = index * 127.1 + 311.7;
  const random = (value) => {
    const result = Math.sin(value) * 43758.5453;
    return result - Math.floor(result);
  };

  return {
    x: random(seed) * 0.9 + 0.05,
    y: random(seed + 1) * 0.35 + 0.025,
    radius: random(seed + 2) * 1.15 + 0.35,
    phase: random(seed + 3) * Math.PI * 2,
  };
});

function resizeCanvas() {
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  const previousWidth = sceneWidth;
  const previousHeight = sceneHeight;

  sceneWidth = window.innerWidth;
  sceneHeight = window.innerHeight;
  if (plantingPreview && previousWidth && previousHeight) {
    plantingPreview.x *= sceneWidth / previousWidth;
    plantingPreview.y *= sceneHeight / previousHeight;
  }
  if (activeScene === "coast" && !isPlantingPointValid(plantingPreview)) {
    initializePlantingPreview();
  }

  canvas.width = Math.round(sceneWidth * pixelRatio);
  canvas.height = Math.round(sceneHeight * pixelRatio);
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  if (activeScene === "coast") {
    updatePlantingPanel(undefined, true);
  }
  drawScene(0);
}

function drawIsland(x, y, width, height, color) {
  context.beginPath();
  context.moveTo(x - width, y);
  context.bezierCurveTo(
    x - width * 0.65,
    y - height * 0.28,
    x - width * 0.46,
    y - height,
    x - width * 0.1,
    y - height * 0.58,
  );
  context.bezierCurveTo(
    x + width * 0.18,
    y - height * 1.18,
    x + width * 0.42,
    y - height * 0.2,
    x + width,
    y,
  );
  context.closePath();
  context.fillStyle = color;
  context.fill();
}

function waveY(x, baseline, amplitude, frequency, phase, time) {
  return baseline
    + Math.sin(x * frequency + phase + time) * amplitude
    + Math.sin(x * frequency * 0.48 - phase + time * 0.72) * amplitude * 0.48;
}

function drawWaveLayer(baseline, amplitude, frequency, phase, time, color) {
  context.beginPath();
  context.moveTo(0, sceneHeight);

  for (let x = 0; x <= sceneWidth + 8; x += 8) {
    context.lineTo(x, waveY(x, baseline, amplitude, frequency, phase, time));
  }

  context.lineTo(sceneWidth, sceneHeight);
  context.closePath();
  context.fillStyle = color;
  context.fill();
}

function drawWaterLines(horizon, time) {
  context.save();
  context.lineWidth = 1;

  for (let row = 0; row < 15; row += 1) {
    const baseline = horizon + sceneHeight * (0.055 + row * 0.027);
    const opacity = 0.1 + row * 0.007;

    context.beginPath();
    for (let x = 0; x <= sceneWidth + 10; x += 10) {
      const y = waveY(x, baseline, 2 + row * 0.2, 0.009, row * 0.7, time * 0.7);
      if (x === 0) {
        context.moveTo(x, y);
      } else {
        context.lineTo(x, y);
      }
    }

    context.strokeStyle = `rgba(199, 224, 223, ${opacity})`;
    context.stroke();
  }

  context.restore();
}

function drawReflection(sunX, horizon, time) {
  for (let row = 0; row < 28; row += 1) {
    const distance = row / 28;
    const y = horizon + sceneHeight * distance * 0.34;
    const spread = sceneWidth * (0.012 + distance * 0.075);
    const length = spread * (0.2 + ((Math.sin(row * 12.9) + 1) * 0.3));
    const drift = Math.sin(time * 0.55 + row * 0.7) * sceneWidth * 0.018 * distance;
    const x = sunX + drift + Math.sin(row * 4.7) * spread * 0.2;

    context.beginPath();
    context.moveTo(x - length / 2, y);
    context.lineTo(x + length / 2, y);
    context.strokeStyle = `rgba(248, 211, 159, ${(1 - distance) * 0.2})`;
    context.lineWidth = 1 + (1 - distance) * 1.5;
    context.stroke();
  }
}

function drawBoat(x, y, scale) {
  context.save();
  context.translate(x, y);
  context.scale(scale, scale);

  context.beginPath();
  context.moveTo(-26, 0);
  context.lineTo(27, 0);
  context.lineTo(16, 10);
  context.lineTo(-16, 10);
  context.closePath();
  context.fillStyle = "#102a38";
  context.fill();

  context.beginPath();
  context.moveTo(-2, -37);
  context.lineTo(-2, -3);
  context.lineTo(-25, -3);
  context.closePath();
  context.fillStyle = "#f3dfb8";
  context.fill();

  context.beginPath();
  context.moveTo(3, -30);
  context.lineTo(3, -3);
  context.lineTo(23, -3);
  context.closePath();
  context.fillStyle = "#dc986f";
  context.fill();

  context.restore();
}

function seededValue(seed) {
  const result = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return result - Math.floor(result);
}

function drawOrganicShape(x, y, radiusX, radiusY, seed, color) {
  context.beginPath();

  for (let point = 0; point <= 72; point += 1) {
    const angle = (point / 72) * Math.PI * 2;
    const shape = 1
      + Math.sin(angle * 3 + seed) * 0.045
      + Math.cos(angle * 5 - seed * 0.7) * 0.025;
    const pointX = x + Math.cos(angle) * radiusX * shape;
    const pointY = y + Math.sin(angle) * radiusY * shape;

    if (point === 0) {
      context.moveTo(pointX, pointY);
    } else {
      context.lineTo(pointX, pointY);
    }
  }

  context.closePath();
  context.fillStyle = color;
  context.fill();
}

function drawMangrove(x, y, size, seed) {
  context.save();
  context.lineCap = "round";

  for (let root = -2; root <= 2; root += 1) {
    context.beginPath();
    context.moveTo(x + root * size * 0.15, y + size * 0.12);
    context.quadraticCurveTo(
      x + root * size * 0.34,
      y + size * 0.43,
      x + root * size * 0.5,
      y + size * 0.68,
    );
    context.strokeStyle = "#79583b";
    context.lineWidth = Math.max(1, size * 0.075);
    context.stroke();
  }

  context.beginPath();
  context.moveTo(x, y + size * 0.35);
  context.lineTo(x + size * 0.04, y - size * 0.2);
  context.strokeStyle = "#674c36";
  context.lineWidth = Math.max(1.5, size * 0.12);
  context.stroke();

  const canopy = [
    [-0.38, -0.16, 0.42],
    [0.02, -0.3, 0.52],
    [0.42, -0.12, 0.4],
    [-0.2, 0.12, 0.4],
    [0.23, 0.14, 0.4],
  ];

  canopy.forEach(([offsetX, offsetY, radius], index) => {
    context.beginPath();
    context.arc(
      x + offsetX * size,
      y + offsetY * size,
      radius * size,
      0,
      Math.PI * 2,
    );
    context.fillStyle = ["#24583f", "#39784d", "#2d6945"][Math.floor(seededValue(seed + index) * 3)];
    context.fill();
  });

  context.restore();
}

function drawPalm(x, y, size, seed) {
  const crownX = x + size * 0.08;
  const crownY = y - size * 1.15;

  context.save();
  context.lineCap = "round";
  context.beginPath();
  context.moveTo(x, y);
  context.bezierCurveTo(
    x - size * 0.08,
    y - size * 0.42,
    x + size * 0.22,
    y - size * 0.72,
    crownX,
    crownY,
  );
  context.strokeStyle = "#795538";
  context.lineWidth = Math.max(1.5, size * 0.13);
  context.stroke();

  for (let frond = 0; frond < 7; frond += 1) {
    const angle = -Math.PI / 2 + (frond / 7) * Math.PI * 2;
    const length = size * (0.9 + seededValue(seed + frond) * 0.36);
    const tipX = crownX + Math.cos(angle) * length;
    const tipY = crownY + Math.sin(angle) * length * 0.7;
    const controlX = crownX + Math.cos(angle + 0.5) * length * 0.32;
    const controlY = crownY + Math.sin(angle + 0.5) * length * 0.3;

    context.beginPath();
    context.moveTo(crownX, crownY);
    context.quadraticCurveTo(controlX, controlY, tipX, tipY);
    context.strokeStyle = frond % 2 === 0 ? "#39784d" : "#4c8b55";
    context.lineWidth = Math.max(1, size * 0.075);
    context.stroke();

    for (let leaflet = 1; leaflet <= 4; leaflet += 1) {
      const progress = leaflet / 5;
      const leafX = crownX + (tipX - crownX) * progress;
      const leafY = crownY + (tipY - crownY) * progress;
      const spread = size * 0.16 * (1 - progress * 0.45);

      context.beginPath();
      context.moveTo(leafX, leafY);
      context.lineTo(leafX + Math.cos(angle + 1.15) * spread, leafY + Math.sin(angle + 1.15) * spread);
      context.moveTo(leafX, leafY);
      context.lineTo(leafX + Math.cos(angle - 1.15) * spread, leafY + Math.sin(angle - 1.15) * spread);
      context.stroke();
    }
  }

  context.restore();
}

function drawCoastalIsland(x, y, radiusX, radiusY, seed, mangroves) {
  context.save();
  context.beginPath();
  context.ellipse(x, y + radiusY * 0.1, radiusX * 1.22, radiusY * 1.34, 0, 0, Math.PI * 2);
  context.fillStyle = "rgba(110, 211, 183, 0.16)";
  context.fill();
  context.strokeStyle = "rgba(175, 237, 211, 0.34)";
  context.lineWidth = 1.5;
  context.stroke();

  drawOrganicShape(x, y + radiusY * 0.1, radiusX, radiusY, seed, "#cfb37a");
  drawOrganicShape(x, y - radiusY * 0.03, radiusX * 0.84, radiusY * 0.74, seed + 2, "#39774f");
  drawOrganicShape(x - radiusX * 0.08, y - radiusY * 0.14, radiusX * 0.66, radiusY * 0.53, seed + 4, "#498756");

  for (let patch = 0; patch < 18; patch += 1) {
    const offsetX = (seededValue(seed + patch * 2) - 0.5) * radiusX * 1.05;
    const offsetY = (seededValue(seed + patch * 2 + 1) - 0.5) * radiusY * 0.9;
    const patchRadius = Math.max(1, Math.min(radiusX, radiusY) * (0.025 + seededValue(seed + patch * 3) * 0.035));

    context.beginPath();
    context.arc(x + offsetX, y + offsetY, patchRadius, 0, Math.PI * 2);
    context.fillStyle = patch % 2 === 0 ? "rgba(135, 174, 91, 0.42)" : "rgba(34, 96, 63, 0.36)";
    context.fill();
  }

  if (mangroves) {
    for (let tree = 0; tree < 9; tree += 1) {
      const angle = (tree / 9) * Math.PI * 2 + 0.18;
      const treeX = x + Math.cos(angle) * radiusX * 0.7;
      const treeY = y + Math.sin(angle) * radiusY * 0.56;
      drawMangrove(treeX, treeY, Math.min(radiusX * 0.2, radiusY * 0.38), seed + tree);
    }
  } else {
    const palmCount = radiusX > radiusY * 1.8 ? 3 : 1;
    for (let palm = 0; palm < palmCount; palm += 1) {
      const spread = palmCount === 1 ? 0 : (palm - 1) * 0.42;
      drawPalm(
        x + spread * radiusX,
        y + radiusY * 0.24,
        Math.min(radiusX * 0.21, radiusY * 0.68),
        seed + palm,
      );
    }
  }

  context.restore();
}

function drawWaterTexture(time) {
  context.save();
  context.lineWidth = 1;

  for (let ripple = 0; ripple < 54; ripple += 1) {
    const seed = ripple * 7.3;
    const x = seededValue(seed) * sceneWidth;
    const y = seededValue(seed + 13) * sceneHeight;
    const length = 8 + seededValue(seed + 17) * Math.min(sceneWidth * 0.055, 44);
    const drift = Math.sin(time * 0.28 + seed) * 3;

    context.beginPath();
    context.moveTo(x + drift, y);
    context.quadraticCurveTo(x + length / 2 + drift, y - 2, x + length + drift, y);
    context.strokeStyle = `rgba(194, 235, 219, ${0.08 + seededValue(seed + 21) * 0.13})`;
    context.stroke();
  }

  context.restore();
}

function getWaveFrontY(x, progress, elapsed) {
  const baseline = sceneHeight * (1.1 - progress * 1.2);
  return baseline + Math.sin(x * 0.012 + elapsed * 1.4) * sceneHeight * 0.014;
}

function drawWaveFront(time) {
  const waveClock = levelState.active || reducedMotion.matches ? levelState.elapsed : time;
  const progress = reducedMotion.matches
    ? 0.5
    : (waveClock % WAVE_DURATION) / WAVE_DURATION;
  const crestHeight = Math.max(12, sceneHeight * 0.024);
  const firstY = getWaveFrontY(0, progress, waveClock);

  if (firstY < -crestHeight || firstY > sceneHeight + crestHeight) {
    return;
  }

  context.save();
  context.beginPath();
  for (let x = 0; x <= sceneWidth + 8; x += 8) {
    const y = getWaveFrontY(x, progress, waveClock);
    if (x === 0) {
      context.moveTo(x, y);
    } else {
      context.lineTo(x, y);
    }
  }
  for (let x = sceneWidth; x >= 0; x -= 8) {
    context.lineTo(x, getWaveFrontY(x, progress, waveClock) + crestHeight);
  }
  context.closePath();
  context.fillStyle = "rgba(181, 234, 215, 0.14)";
  context.fill();

  context.beginPath();
  for (let x = 0; x <= sceneWidth + 8; x += 8) {
    const y = getWaveFrontY(x, progress, waveClock);
    if (x === 0) {
      context.moveTo(x, y);
    } else {
      context.lineTo(x, y);
    }
  }
  context.strokeStyle = "rgba(225, 249, 222, 0.82)";
  context.lineWidth = Math.max(1.8, sceneHeight * 0.003);
  context.stroke();

  context.beginPath();
  for (let x = 0; x <= sceneWidth + 8; x += 8) {
    const y = getWaveFrontY(x, progress, waveClock) + crestHeight * 1.55;
    if (x === 0) {
      context.moveTo(x, y);
    } else {
      context.lineTo(x, y);
    }
  }
  context.strokeStyle = "rgba(216, 245, 220, 0.3)";
  context.lineWidth = 1;
  context.stroke();

  context.fillStyle = "rgba(238, 250, 224, 0.72)";
  for (let x = 12; x < sceneWidth; x += 34) {
    const seed = Math.floor(x / 34) + Math.floor(waveClock * 1.6);
    if (seededValue(seed) < 0.4) {
      continue;
    }

    const y = getWaveFrontY(x, progress, waveClock) + Math.sin(seed * 1.7) * crestHeight * 0.35;
    context.beginPath();
    context.arc(x, y, 1 + seededValue(seed + 3) * 1.4, 0, Math.PI * 2);
    context.fill();
  }

  context.restore();
}

function drawPlayerBoat() {
  const size = Math.min(sceneWidth, sceneHeight) * 0.022;

  context.save();
  context.translate(sailingBoat.x * sceneWidth, sailingBoat.y * sceneHeight);
  context.rotate(sailingBoat.heading);
  context.scale(size, size);

  context.beginPath();
  context.ellipse(1.5, 1.8, 0.86, 1.28, 0, 0, Math.PI * 2);
  context.fillStyle = "rgba(5, 31, 41, 0.22)";
  context.fill();

  context.beginPath();
  context.moveTo(0, -1.35);
  context.quadraticCurveTo(0.72, -0.68, 0.63, 0.55);
  context.lineTo(0, 1.15);
  context.lineTo(-0.63, 0.55);
  context.quadraticCurveTo(-0.72, -0.68, 0, -1.35);
  context.fillStyle = "#774f36";
  context.fill();
  context.strokeStyle = "#f4dfb8";
  context.lineWidth = 0.08;
  context.stroke();

  context.beginPath();
  context.moveTo(-0.04, -0.92);
  context.lineTo(-0.04, 0.48);
  context.lineTo(-0.55, 0.42);
  context.closePath();
  context.fillStyle = "#fff1d2";
  context.fill();

  context.beginPath();
  context.moveTo(0.08, -0.78);
  context.lineTo(0.08, 0.36);
  context.lineTo(0.48, 0.34);
  context.closePath();
  context.fillStyle = "#e9aa74";
  context.fill();

  context.restore();
}

function getCoastalIslands() {
  const unit = Math.min(sceneWidth, sceneHeight);

  return [
    { x: sceneWidth * 0.76, y: sceneHeight * 0.3, radiusX: unit * 0.245, radiusY: unit * 0.12, seed: 11, mangroves: true },
    { x: sceneWidth * 0.18, y: sceneHeight * 0.5, radiusX: unit * 0.16, radiusY: unit * 0.09, seed: 27, mangroves: false },
    { x: sceneWidth * 0.49, y: sceneHeight * 0.2, radiusX: unit * 0.085, radiusY: unit * 0.043, seed: 43, mangroves: false },
    { x: sceneWidth * 0.91, y: sceneHeight * 0.7, radiusX: unit * 0.09, radiusY: unit * 0.052, seed: 59, mangroves: false },
  ];
}

function findShorelineIsland(point) {
  if (!point || point.x < 8 || point.x > sceneWidth - 8 || point.y < 8 || point.y > sceneHeight - 8) {
    return null;
  }

  return getCoastalIslands().find((island) => {
    const normalizedX = (point.x - island.x) / island.radiusX;
    const normalizedY = (point.y - island.y) / island.radiusY;
    const shorelineDistance = Math.hypot(normalizedX, normalizedY);
    return shorelineDistance >= 0.86 && shorelineDistance <= 0.97;
  }) || null;
}

function isPlantingPointValid(point) {
  if (!findShorelineIsland(point)) {
    return false;
  }

  const spacing = Math.min(sceneWidth, sceneHeight) * 0.04;
  return plantedMangroves.every((mangrove) => Math.hypot(point.x - mangrove.x, point.y - mangrove.y) >= spacing);
}

function getRootCoveragePercentage() {
  let shorelinePoints = 0;
  let coveredPoints = 0;
  const reach = Math.min(sceneWidth, sceneHeight) * ROOT_COVERAGE_RATIO;

  for (const island of getCoastalIslands()) {
    for (let point = 0; point < 64; point += 1) {
      const angle = (point / 64) * Math.PI * 2;
      const shoreX = island.x + Math.cos(angle) * island.radiusX * 0.91;
      const shoreY = island.y + Math.sin(angle) * island.radiusY * 0.91;
      if (shoreX < 0 || shoreX > sceneWidth || shoreY < 0 || shoreY > sceneHeight) {
        continue;
      }

      shorelinePoints += 1;
      if (plantedMangroves.some((mangrove) => Math.hypot(shoreX - mangrove.x, shoreY - mangrove.y) <= reach)) {
        coveredPoints += 1;
      }
    }
  }

  return shorelinePoints ? Math.round((coveredPoints / shorelinePoints) * 100) : 0;
}

function drawRootCoverage() {
  const reach = Math.min(sceneWidth, sceneHeight) * ROOT_COVERAGE_RATIO;

  for (const mangrove of plantedMangroves) {
    context.beginPath();
    context.arc(mangrove.x, mangrove.y, reach, 0, Math.PI * 2);
    context.fillStyle = "rgba(151, 207, 142, 0.11)";
    context.fill();
    context.strokeStyle = "rgba(197, 230, 169, 0.34)";
    context.lineWidth = 1.5;
    context.stroke();
    drawMangrove(mangrove.x, mangrove.y, Math.min(sceneWidth, sceneHeight) * 0.038, mangrove.seed);
  }
}

function drawPlantingPreview() {
  if (!plantingPreview || !mangroveInventory.selected || mangroveInventory.seedlings < 1) {
    return;
  }

  const reach = Math.min(sceneWidth, sceneHeight) * ROOT_COVERAGE_RATIO;
  const color = plantingPreviewIsValid ? "198, 232, 171" : "242, 165, 133";

  context.save();
  context.beginPath();
  context.arc(plantingPreview.x, plantingPreview.y, reach, 0, Math.PI * 2);
  context.fillStyle = plantingPreviewIsValid ? "rgba(151, 207, 142, 0.1)" : "rgba(242, 165, 133, 0.06)";
  context.fill();
  context.setLineDash([6, 5]);
  context.strokeStyle = `rgba(${color}, 0.75)`;
  context.lineWidth = 1.5;
  context.stroke();
  context.setLineDash([]);

  context.globalAlpha = plantingPreviewIsValid ? 0.72 : 0.3;
  drawMangrove(
    plantingPreview.x,
    plantingPreview.y,
    Math.min(sceneWidth, sceneHeight) * 0.038,
    83,
  );
  context.restore();
}

function drawCoastalScene(time) {
  const water = context.createLinearGradient(0, 0, sceneWidth, sceneHeight);
  water.addColorStop(0, "#287d88");
  water.addColorStop(0.47, "#1c7180");
  water.addColorStop(1, "#14566c");
  context.fillStyle = water;
  context.fillRect(0, 0, sceneWidth, sceneHeight);

  const glow = context.createRadialGradient(
    sceneWidth * 0.47,
    sceneHeight * 0.51,
    0,
    sceneWidth * 0.47,
    sceneHeight * 0.51,
    Math.min(sceneWidth, sceneHeight) * 0.76,
  );
  glow.addColorStop(0, "rgba(171, 224, 185, 0.14)");
  glow.addColorStop(1, "rgba(171, 224, 185, 0)");
  context.fillStyle = glow;
  context.fillRect(0, 0, sceneWidth, sceneHeight);

  drawWaterTexture(time);
  drawWaveFront(time);

  for (const island of getCoastalIslands()) {
    drawCoastalIsland(
      island.x,
      island.y,
      island.radiusX,
      island.radiusY,
      island.seed,
      island.mangroves,
    );
  }

  drawRootCoverage();
  drawPlantingPreview();
  drawPlayerBoat();
}

function moveSailingBoat(elapsed) {
  if (levelState.finished === "failed") {
    return;
  }

  const horizontal = Number(pressedKeys.has("arrowright") || pressedKeys.has("d"))
    - Number(pressedKeys.has("arrowleft") || pressedKeys.has("a"));
  const vertical = Number(pressedKeys.has("arrowdown") || pressedKeys.has("s"))
    - Number(pressedKeys.has("arrowup") || pressedKeys.has("w"));

  if (!horizontal && !vertical) {
    return;
  }

  const magnitude = Math.hypot(horizontal, vertical);
  const distance = Math.min(sceneWidth, sceneHeight) * 0.42 * elapsed;
  const deltaX = (horizontal / magnitude) * distance / sceneWidth;
  const deltaY = (vertical / magnitude) * distance / sceneHeight;
  const nextX = Math.max(0.04, Math.min(0.96, sailingBoat.x + deltaX));
  const nextY = Math.max(0.12, Math.min(0.88, sailingBoat.y + deltaY));
  sailingBoat.heading = Math.atan2(deltaY, deltaX) + Math.PI / 2;

  if (findBoatCollision(nextX * sceneWidth, nextY * sceneHeight)) {
    if (levelState.active && levelState.collisionCooldown <= 0) {
      applyHullDamage(10, nextX * sceneWidth, nextY * sceneHeight, "Shore collision");
      sailingBoat.x = Math.max(0.04, sailingBoat.x - deltaX * 0.35);
      sailingBoat.y = Math.max(0.12, sailingBoat.y - deltaY * 0.35);
    }
    return;
  }

  sailingBoat.x = nextX;
  sailingBoat.y = nextY;
}

function findBoatCollision(x, y) {
  return getCoastalIslands().find((island) => {
    const distance = Math.hypot((x - island.x) / island.radiusX, (y - island.y) / island.radiusY);
    return distance < 0.98;
  }) || null;
}

function getRootProtectionAt(x, y) {
  const reach = Math.min(sceneWidth, sceneHeight) * ROOT_COVERAGE_RATIO;
  const nearbyRoots = plantedMangroves.filter((mangrove) => Math.hypot(x - mangrove.x, y - mangrove.y) <= reach).length;
  return Math.min(0.75, nearbyRoots * 0.25);
}

function applyHullDamage(baseDamage, x, y, cause) {
  if (!levelState.active) {
    return;
  }

  const protection = getRootProtectionAt(x, y);
  const damage = Math.max(1, Math.round(baseDamage * (1 - protection)));
  levelState.hull = Math.max(0, levelState.hull - damage);
  if (cause === "Shore collision") {
    levelState.collisionCooldown = 1.15;
    levelState.score = Math.max(0, levelState.score - 25);
  }

  updateLevelHud();
  const scorePenalty = cause === "Shore collision" ? " Score -25." : "";
  updatePlantingPanel(
    `${cause}: hull -${damage}.${scorePenalty} Nearby roots absorbed ${Math.round(protection * 100)}% of the impact.`,
  );
  if (levelState.hull <= 0) {
    finishLevel("failed");
  }
}

function applyCoastalWave() {
  const rootCoverage = levelState.rootCoverage;
  const reduction = Math.min(0.75, rootCoverage / 100);
  const damage = Math.max(2, Math.round(12 * (1 - reduction)));
  const prevented = 12 - damage;

  levelState.shoreHealth = Math.max(0, levelState.shoreHealth - damage);
  levelState.score += 20 + prevented * 5;
  updateLevelHud();
  updatePlantingPanel(
    `Swell struck the cove. Roots reduced shore damage by ${Math.round(reduction * 100)}%.`,
  );
  if (levelState.shoreHealth <= 0) {
    finishLevel("failed");
  }
}

function updateLevel(delta) {
  if (!levelState.active || levelState.finished) {
    return;
  }

  levelState.elapsed += delta;
  levelState.collisionCooldown = Math.max(0, levelState.collisionCooldown - delta);

  const wave = Math.floor(levelState.elapsed / WAVE_DURATION);
  const wavePhase = (levelState.elapsed % WAVE_DURATION) / WAVE_DURATION;
  const boatX = sailingBoat.x * sceneWidth;
  const boatY = sailingBoat.y * sceneHeight;
  const waveY = getWaveFrontY(boatX, wavePhase, levelState.elapsed);

  if (
    wave > levelState.lastBoatWave
    && wavePhase > 0.04
    && Math.abs(boatY - waveY) < Math.max(14, Math.min(sceneWidth, sceneHeight) * 0.035)
  ) {
    levelState.lastBoatWave = wave;
    applyHullDamage(8, boatX, boatY, "Swell collision");
    if (!levelState.active) {
      return;
    }
  }

  if (wavePhase >= WAVE_IMPACT_PHASE && wave > levelState.lastShoreWave) {
    levelState.lastShoreWave = wave;
    applyCoastalWave();
    if (!levelState.active) {
      return;
    }
  }

  updateLevelHud();
}

function drawScene(time) {
  if (!sceneWidth || !sceneHeight) {
    return;
  }

  if (activeScene === "coast") {
    drawCoastalScene(time);
    return;
  }

  const horizon = sceneHeight * 0.51;
  const sunX = sceneWidth * 0.74;
  const sunY = sceneHeight * 0.3;

  const sky = context.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, "#102642");
  sky.addColorStop(0.52, "#425c77");
  sky.addColorStop(1, "#d28f78");
  context.fillStyle = sky;
  context.fillRect(0, 0, sceneWidth, horizon + 1);

  for (const star of stars) {
    const twinkle = reducedMotion.matches ? 0.72 : 0.52 + Math.sin(time * 1.4 + star.phase) * 0.2;
    context.beginPath();
    context.arc(star.x * sceneWidth, star.y * horizon * 2, star.radius, 0, Math.PI * 2);
    context.fillStyle = `rgba(255, 242, 211, ${twinkle})`;
    context.fill();
  }

  const sunRadius = Math.min(sceneWidth * 0.052, sceneHeight * 0.105, 58);
  const sunGlow = context.createRadialGradient(sunX, sunY, sunRadius * 0.35, sunX, sunY, sunRadius * 3);
  sunGlow.addColorStop(0, "rgba(255, 222, 174, 0.23)");
  sunGlow.addColorStop(1, "rgba(255, 222, 174, 0)");
  context.fillStyle = sunGlow;
  context.fillRect(sunX - sunRadius * 3, sunY - sunRadius * 3, sunRadius * 6, sunRadius * 6);

  context.beginPath();
  context.arc(sunX, sunY, sunRadius, 0, Math.PI * 2);
  context.fillStyle = "#f4d6a5";
  context.fill();

  const sea = context.createLinearGradient(0, horizon, 0, sceneHeight);
  sea.addColorStop(0, "#487588");
  sea.addColorStop(0.36, "#20516b");
  sea.addColorStop(1, "#09243b");
  context.fillStyle = sea;
  context.fillRect(0, horizon, sceneWidth, sceneHeight - horizon);

  drawIsland(sceneWidth * 0.91, horizon + 2, sceneWidth * 0.12, sceneHeight * 0.1, "#172f3c");
  drawIsland(sceneWidth * 0.07, horizon + 5, sceneWidth * 0.11, sceneHeight * 0.08, "#193541");

  drawWaveLayer(horizon + sceneHeight * 0.035, sceneHeight * 0.018, 0.005, 0.8, time * 0.36, "#32647a");
  drawWaveLayer(horizon + sceneHeight * 0.105, sceneHeight * 0.022, 0.006, 2.2, time * 0.48, "#1c4b65");
  drawWaveLayer(horizon + sceneHeight * 0.21, sceneHeight * 0.026, 0.0045, 1.2, time * 0.31, "#123a54");
  drawWaveLayer(horizon + sceneHeight * 0.34, sceneHeight * 0.03, 0.0035, 3.1, time * 0.25, "#0b2b44");
  drawReflection(sunX, horizon, time);
  drawWaterLines(horizon, time);
  drawBoat(sceneWidth * 0.92, horizon + sceneHeight * 0.31, Math.max(0.7, Math.min(sceneWidth / 1000, 1.1)));
}

function animate(timestamp) {
  const elapsed = previousFrame
    ? Math.min((timestamp - previousFrame) / 1000, 0.05)
    : 0;
  previousFrame = timestamp;
  updateLevel(elapsed);
  moveSailingBoat(elapsed);
  drawScene(reducedMotion.matches ? 0 : timestamp / 1000);
  if (!reducedMotion.matches || (activeScene === "coast" && levelState.active)) {
    animationFrame = window.requestAnimationFrame(animate);
  } else {
    animationFrame = 0;
  }
}

function updateMotionPreference() {
  window.cancelAnimationFrame(animationFrame);
  animationFrame = 0;
  previousFrame = 0;
  if (reducedMotion.matches && (activeScene !== "coast" || !levelState.active)) {
    drawScene(0);
  } else {
    animationFrame = window.requestAnimationFrame(animate);
  }
}

const menuDialog = document.querySelector("#menu-dialog");
const dialogTitle = document.querySelector("#dialog-title");
const dialogCopy = document.querySelector("#dialog-copy");
const menu = document.querySelector(".menu");
const worldScreen = document.querySelector("#world-screen");
const setSailButton = document.querySelector('[data-menu-action="play"]');
const mangroveSelectionButton = document.querySelector("#select-mangrove");
const seedlingCount = document.querySelector("#seedling-count");
const seedlingTotal = document.querySelector("#seedling-total");
const coverageValue = document.querySelector("#coverage-value");
const coverageMeter = document.querySelector("#coverage-meter");
const plantingButton = document.querySelector("#plant-mangrove");
const plantingStatus = document.querySelector("#planting-status");
const objectiveCount = document.querySelector("#objective-count");
const objectiveMeter = document.querySelector("#objective-meter");
const damageReductionValue = document.querySelector("#damage-reduction");
const scoreValue = document.querySelector("#score-value");
const hullValue = document.querySelector("#hull-value");
const hullMeter = document.querySelector("#hull-meter");
const shoreValue = document.querySelector("#shore-value");
const shoreMeter = document.querySelector("#shore-meter");
const waveCountdown = document.querySelector("#wave-countdown");
const levelDialog = document.querySelector("#level-dialog");
const levelDialogTitle = document.querySelector("#level-dialog-title");
const levelDialogCopy = document.querySelector("#level-dialog-copy");
const finalScore = document.querySelector("#final-score");
const movementKeys = new Set(["arrowup", "arrowdown", "arrowleft", "arrowright", "w", "a", "s", "d"]);
let lastPlantingStatus = "";

const menuMessages = {
  explore: ["A world of blue.", "Quiet coves, faraway islands, and little surprises are waiting beyond the horizon."],
  settings: ["A moment of calm.", "Ocean settings and sound controls will be available here soon."],
};

function updateText(element, value) {
  if (element.textContent !== value) {
    element.textContent = value;
  }
}

function updateProgress(element, value) {
  if (element.value !== value) {
    element.value = value;
  }
}

function updateLevelHud() {
  const planted = plantedMangroves.length;
  const coverage = levelState.rootCoverage;
  const reduction = Math.min(75, coverage);
  const currentCycleImpact = Math.floor(levelState.elapsed / WAVE_DURATION) * WAVE_DURATION
    + WAVE_IMPACT_PHASE * WAVE_DURATION;
  const nextImpact = currentCycleImpact > levelState.elapsed
    ? currentCycleImpact
    : currentCycleImpact + WAVE_DURATION;
  const secondsUntilWave = Math.max(0, Math.ceil(nextImpact - levelState.elapsed));
  const waveLabel = levelState.finished
    ? levelState.finished === "complete" ? "Cove restored" : "Level ended"
    : `${levelState.lastShoreWave < 0 ? "First" : "Next"} swell in ${secondsUntilWave}s`;

  updateText(scoreValue, String(levelState.score).padStart(4, "0"));
  updateText(hullValue, `${Math.ceil(levelState.hull)}%`);
  updateProgress(hullMeter, levelState.hull);
  updateText(shoreValue, `${Math.ceil(levelState.shoreHealth)}%`);
  updateProgress(shoreMeter, levelState.shoreHealth);
  updateText(objectiveCount, `${Math.min(planted, LEVEL_PLANTING_GOAL)} / ${LEVEL_PLANTING_GOAL}`);
  updateProgress(objectiveMeter, Math.min(planted, LEVEL_PLANTING_GOAL));
  updateText(damageReductionValue, `${reduction}%`);
  updateText(waveCountdown, waveLabel);
}

function getPlantingStatus() {
  if (levelState.finished === "complete") {
    return "Level 1 is complete. Replay it to plant again.";
  }
  if (levelState.finished === "failed") {
    return "The cove needs another try. Replay Level 1 to begin again.";
  }
  if (!levelState.active) {
    return "Set sail to begin planting.";
  }
  if (!mangroveInventory.selected) {
    return "Select the red mangrove seedling to start planting.";
  }
  if (mangroveInventory.seedlings < 1) {
    return "Your mangrove kit is empty.";
  }
  if (!plantingPreview) {
    return "Move the preview to a sandy shoreline.";
  }
  if (!findShorelineIsland(plantingPreview)) {
    return "Move the preview onto the sandy edge of an island.";
  }

  const spacing = Math.min(sceneWidth, sceneHeight) * 0.04;
  if (plantedMangroves.some((mangrove) => Math.hypot(plantingPreview.x - mangrove.x, plantingPreview.y - mangrove.y) < spacing)) {
    return "Give each young mangrove a little room to grow.";
  }

  return "Good spot. Plant on the sandy shoreline.";
}

function updatePlantingPanel(message, refreshCoverage) {
  if (refreshCoverage) {
    levelState.rootCoverage = getRootCoveragePercentage();
  }

  plantingPreviewIsValid = mangroveInventory.selected
    && mangroveInventory.seedlings > 0
    && levelState.active
    && !levelState.finished
    && isPlantingPointValid(plantingPreview);

  seedlingCount.textContent = String(mangroveInventory.seedlings);
  seedlingTotal.textContent = `${mangroveInventory.seedlings} ${mangroveInventory.seedlings === 1 ? "seedling" : "seedlings"}`;
  mangroveSelectionButton.setAttribute("aria-pressed", String(mangroveInventory.selected));
  mangroveSelectionButton.classList.toggle("is-selected", mangroveInventory.selected);

  const coverage = levelState.rootCoverage;
  coverageValue.textContent = `${coverage}%`;
  coverageMeter.value = coverage;
  plantingButton.disabled = !plantingPreviewIsValid;

  const nextStatus = message || getPlantingStatus();
  if (nextStatus !== lastPlantingStatus) {
    plantingStatus.textContent = nextStatus;
    lastPlantingStatus = nextStatus;
  }
  updateLevelHud();
}

function setPlantingPreview(point) {
  plantingPreview = {
    x: Math.max(0, Math.min(sceneWidth, point.x)),
    y: Math.max(0, Math.min(sceneHeight, point.y)),
  };
  updatePlantingPanel();
  if (reducedMotion.matches) {
    drawScene(0);
  }
}

function initializePlantingPreview() {
  plantingPreview = null;

  for (const island of getCoastalIslands()) {
    for (let point = 0; point < 32; point += 1) {
      const angle = (point / 32) * Math.PI * 2;
      const candidate = {
        x: island.x + Math.cos(angle) * island.radiusX * 0.91,
        y: island.y + Math.sin(angle) * island.radiusY * 0.91,
      };

      if (isPlantingPointValid(candidate)) {
        plantingPreview = candidate;
        return;
      }
    }
  }
}

function plantMangrove() {
  if (!plantingPreviewIsValid || !plantingPreview) {
    updatePlantingPanel();
    return;
  }

  const previousCoverage = levelState.rootCoverage;
  plantedMangroves.push({
    x: plantingPreview.x,
    y: plantingPreview.y,
    seed: plantedMangroves.length + 101,
  });
  mangroveInventory.seedlings -= 1;
  levelState.rootCoverage = getRootCoveragePercentage();
  const newCoverageMilestone = Math.floor(levelState.rootCoverage / 10);
  const bonus = Math.max(0, newCoverageMilestone - levelState.coverageMilestone) * 25;
  levelState.coverageMilestone = Math.max(levelState.coverageMilestone, newCoverageMilestone);
  levelState.score += 100 + bonus;

  updatePlantingPanel(
    `Mangrove planted (+${100 + bonus} points). Root coverage is ${levelState.rootCoverage}%.`,
  );
  updateLevelHud();
  if (reducedMotion.matches) {
    drawScene(0);
  }

  if (plantedMangroves.length >= LEVEL_PLANTING_GOAL) {
    finishLevel("complete");
  } else if (levelState.rootCoverage > previousCoverage) {
    levelState.score += levelState.rootCoverage - previousCoverage;
    updateLevelHud();
  }
}

function finishLevel(result) {
  if (levelState.finished) {
    return;
  }

  levelState.finished = result;
  levelState.active = false;
  if (result === "complete") {
    levelState.score += 500;
    levelDialogTitle.textContent = "The cove is thriving.";
    levelDialogCopy.textContent = `You planted ${LEVEL_PLANTING_GOAL} mangroves and protected Saltwind Cove.`;
  } else {
    levelDialogTitle.textContent = "The tide won this round.";
    levelDialogCopy.textContent = "The boat or shoreline ran out of strength. Replant and steer clear of the incoming swells.";
  }

  finalScore.textContent = String(levelState.score).padStart(4, "0");
  document.querySelector("#level-continue").hidden = result !== "complete";
  updateLevelHud();
  updatePlantingPanel(
    result === "complete"
      ? "Level 1 complete. The cove is protected."
      : "Level failed. Replay to restore the cove.",
  );
  levelDialog.showModal();
}

function resetLevel() {
  resetLevelState();
  if (levelDialog.open) {
    levelDialog.close();
  }
  updateLevelHud();
  updatePlantingPanel("Plant five mangroves to protect the cove.");
  updateMotionPreference();
  canvas.focus();
}

function resetLevelState() {
  plantedMangroves.length = 0;
  mangroveInventory.seedlings = 8;
  mangroveInventory.selected = true;
  Object.assign(levelState, {
    started: true,
    active: true,
    finished: null,
    elapsed: 0,
    score: 0,
    hull: 100,
    shoreHealth: 100,
    rootCoverage: 0,
    collisionCooldown: 0,
    lastBoatWave: -1,
    lastShoreWave: -1,
    coverageMilestone: 0,
  });
  sailingBoat.x = sceneHeight < 620 ? 0.52 : 0.5;
  sailingBoat.y = sceneHeight < 620 ? 0.82 : 0.42;
  sailingBoat.heading = 0;
  pressedKeys.clear();
  initializePlantingPreview();
  lastPlantingStatus = "";
}

function startVoyage() {
  if (!levelState.started || levelState.finished) {
    resetLevelState();
  } else {
    levelState.active = true;
  }

  activeScene = "coast";
  pressedKeys.clear();
  initializePlantingPreview();
  menu.hidden = true;
  worldScreen.hidden = false;
  canvas.removeAttribute("aria-hidden");
  canvas.tabIndex = 0;
  document.body.classList.add("is-voyaging");
  updateLevelHud();
  updatePlantingPanel();
  updateMotionPreference();
  canvas.focus();
}

function returnToMenu() {
  activeScene = "menu";
  levelState.active = false;
  pressedKeys.clear();
  worldScreen.hidden = true;
  menu.hidden = false;
  canvas.setAttribute("aria-hidden", "true");
  canvas.tabIndex = -1;
  document.body.classList.remove("is-voyaging");
  updateMotionPreference();
  setSailButton.focus();
}

document.querySelectorAll("[data-menu-action]").forEach((button) => {
  button.addEventListener("click", () => {
    const action = button.dataset.menuAction;
    if (action === "play") {
      startVoyage();
      return;
    }

    if (action === "home") {
      returnToMenu();
      return;
    }

    const message = menuMessages[action];
    if (!message) {
      return;
    }

    [dialogTitle.textContent, dialogCopy.textContent] = message;
    menuDialog.showModal();
  });
});

mangroveSelectionButton.addEventListener("click", () => {
  mangroveInventory.selected = !mangroveInventory.selected;
  updatePlantingPanel();
  if (reducedMotion.matches) {
    drawScene(0);
  }
});
plantingButton.addEventListener("click", plantMangrove);

canvas.addEventListener("pointermove", (event) => {
  if (activeScene !== "coast") {
    return;
  }

  const bounds = canvas.getBoundingClientRect();
  setPlantingPreview({
    x: ((event.clientX - bounds.left) / bounds.width) * sceneWidth,
    y: ((event.clientY - bounds.top) / bounds.height) * sceneHeight,
  });
});

canvas.addEventListener("pointerdown", (event) => {
  if (activeScene !== "coast" || (event.pointerType !== "touch" && event.button !== 0)) {
    return;
  }

  event.preventDefault();
  const bounds = canvas.getBoundingClientRect();
  setPlantingPreview({
    x: ((event.clientX - bounds.left) / bounds.width) * sceneWidth,
    y: ((event.clientY - bounds.top) / bounds.height) * sceneHeight,
  });
  plantMangrove();
});

window.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  if (activeScene !== "coast") {
    return;
  }

  if (document.activeElement === canvas && event.shiftKey && key.startsWith("arrow")) {
    event.preventDefault();
    const step = Math.min(sceneWidth, sceneHeight) * 0.012;
    const direction = {
      arrowup: { x: 0, y: -step },
      arrowdown: { x: 0, y: step },
      arrowleft: { x: -step, y: 0 },
      arrowright: { x: step, y: 0 },
    }[key];
    setPlantingPreview({
      x: (plantingPreview ? plantingPreview.x : sailingBoat.x * sceneWidth) + direction.x,
      y: (plantingPreview ? plantingPreview.y : sailingBoat.y * sceneHeight) + direction.y,
    });
    return;
  }

  if (document.activeElement === canvas && key === "enter") {
    event.preventDefault();
    plantMangrove();
    return;
  }

  if (!movementKeys.has(key)) {
    return;
  }

  event.preventDefault();
  pressedKeys.add(key);
  if (reducedMotion.matches) {
    moveSailingBoat(1 / 60);
    drawScene(0);
  }
});

window.addEventListener("keyup", (event) => {
  pressedKeys.delete(event.key.toLowerCase());
});
window.addEventListener("blur", () => pressedKeys.clear());

document.querySelector(".menu-dialog__close").addEventListener("click", () => menuDialog.close());
document.querySelector(".menu-dialog__action").addEventListener("click", () => menuDialog.close());
menuDialog.addEventListener("click", (event) => {
  if (event.target === menuDialog) {
    menuDialog.close();
  }
});
menuDialog.addEventListener("cancel", () => menuDialog.close());

document.querySelector("#level-dialog-close").addEventListener("click", () => {
  levelDialog.close();
  canvas.focus();
});
document.querySelector("#level-continue").addEventListener("click", () => {
  levelDialog.close();
  canvas.focus();
});
document.querySelector("#replay-level").addEventListener("click", resetLevel);
document.querySelector("#level-menu").addEventListener("click", () => {
  levelDialog.close();
  returnToMenu();
});

window.addEventListener("resize", resizeCanvas);
reducedMotion.addEventListener("change", updateMotionPreference);
resizeCanvas();
updateMotionPreference();
