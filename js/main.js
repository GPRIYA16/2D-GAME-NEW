const canvas = document.querySelector("#game-canvas");
const context = canvas.getContext("2d");

function resizeCanvas() {
  const bounds = canvas.getBoundingClientRect();
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

  canvas.width = Math.round(bounds.width * pixelRatio);
  canvas.height = Math.round(bounds.height * pixelRatio);
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  draw();
}

function draw() {
  const { width, height } = canvas.getBoundingClientRect();

  context.clearRect(0, 0, width, height);
  context.fillStyle = "#030712";
  context.fillRect(0, 0, width, height);
}

window.addEventListener("resize", resizeCanvas);
resizeCanvas();
