const canvas = document.querySelector("#ocean");
const context = canvas.getContext("2d");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

let animationFrame = 0;
let sceneWidth = 0;
let sceneHeight = 0;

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

  sceneWidth = window.innerWidth;
  sceneHeight = window.innerHeight;
  canvas.width = Math.round(sceneWidth * pixelRatio);
  canvas.height = Math.round(sceneHeight * pixelRatio);
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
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

function drawScene(time) {
  if (!sceneWidth || !sceneHeight) {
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
  drawScene(timestamp / 1000);
  animationFrame = window.requestAnimationFrame(animate);
}

function updateMotionPreference() {
  window.cancelAnimationFrame(animationFrame);
  if (reducedMotion.matches) {
    drawScene(0);
  } else {
    animationFrame = window.requestAnimationFrame(animate);
  }
}

const menuDialog = document.querySelector("#menu-dialog");
const dialogTitle = document.querySelector("#dialog-title");
const dialogCopy = document.querySelector("#dialog-copy");

const menuMessages = {
  play: ["The tide is turning.", "Your voyage is on the horizon. Check back soon to set sail."],
  explore: ["A world of blue.", "Quiet coves, faraway islands, and little surprises are waiting beyond the horizon."],
  settings: ["A moment of calm.", "Ocean settings and sound controls will be available here soon."],
};

document.querySelectorAll("[data-menu-action]").forEach((button) => {
  button.addEventListener("click", () => {
    const message = menuMessages[button.dataset.menuAction];
    if (!message) {
      return;
    }

    [dialogTitle.textContent, dialogCopy.textContent] = message;
    menuDialog.showModal();
  });
});

document.querySelector(".menu-dialog__close").addEventListener("click", () => menuDialog.close());
document.querySelector(".menu-dialog__action").addEventListener("click", () => menuDialog.close());
menuDialog.addEventListener("click", (event) => {
  if (event.target === menuDialog) {
    menuDialog.close();
  }
});
menuDialog.addEventListener("cancel", () => menuDialog.close());

window.addEventListener("resize", resizeCanvas);
reducedMotion.addEventListener("change", updateMotionPreference);
resizeCanvas();
updateMotionPreference();
