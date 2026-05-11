import * as THREE from "three";

const ARENA = { half: 19, wallH: 5, margin: 0.55 };
const PLAYER = {
  radius: 0.45,
  eyeY: 1.55,
  moveSpeed: 9,
  turnSpeed: 2.2,
  maxHealth: 100,
};
const ENEMY = {
  radius: 0.52,
  height: 1.75,
  moveSpeed: 4.2,
  maxHealth: 100,
  shootCooldown: 0.85,
  aimJitter: 0.06,
  /** World Y offset from ground for weapon / LOS origin */
  shootEyeY: 1.56,
};
const BULLET = {
  speed: 42,
  radius: 0.12,
  life: 2.2,
  damage: 18,
  playerCooldown: 0.22,
};

const canvas = document.getElementById("c");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlay-title");
const overlayMsg = document.getElementById("overlay-msg");
const restartBtn = document.getElementById("restart");
const elPlayerHealth = document.getElementById("player-health");
const elEnemyHealth = document.getElementById("enemy-health");

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0c0e18);
scene.fog = new THREE.Fog(0x0c0e18, 22, 48);

const camera = new THREE.PerspectiveCamera(
  72,
  window.innerWidth / window.innerHeight,
  0.08,
  120
);
camera.rotation.order = "YXZ";

const ambient = new THREE.AmbientLight(0x6a7090, 0.45);
scene.add(ambient);

const sun = new THREE.DirectionalLight(0xfff4e6, 1.05);
sun.position.set(12, 28, 10);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(2048);
sun.shadow.camera.near = 2;
sun.shadow.camera.far = 70;
sun.shadow.camera.left = -28;
sun.shadow.camera.right = 28;
sun.shadow.camera.top = 28;
sun.shadow.camera.bottom = -28;
scene.add(sun);

const fill = new THREE.DirectionalLight(0x8899ff, 0.25);
fill.position.set(-14, 12, -8);
scene.add(fill);

const wallMat = new THREE.MeshStandardMaterial({
  color: 0x2a3148,
  roughness: 0.72,
  metalness: 0.08,
});
const floorMat = new THREE.MeshStandardMaterial({
  color: 0x1e2436,
  roughness: 0.88,
  metalness: 0.05,
});
const trimMat = new THREE.MeshStandardMaterial({
  color: 0xff6b4a,
  emissive: 0x331008,
  roughness: 0.55,
  metalness: 0.2,
});

const colliders = [];

function addWall(w, h, d, x, y, z) {
  const g = new THREE.BoxGeometry(w, h, d);
  const m = new THREE.Mesh(g, wallMat);
  m.position.set(x, y, z);
  m.receiveShadow = true;
  m.castShadow = true;
  scene.add(m);
  colliders.push(new THREE.Box3().setFromObject(m));
  return m;
}

const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(ARENA.half * 2 + 2, ARENA.half * 2 + 2),
  floorMat
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

const h = ARENA.wallH;
const s = ARENA.half;
addWall(s * 2 + 1.2, h, 0.6, 0, h / 2, -s);
addWall(s * 2 + 1.2, h, 0.6, 0, h / 2, s);
addWall(0.6, h, s * 2 + 1.2, -s, h / 2, 0);
addWall(0.6, h, s * 2 + 1.2, s, h / 2, 0);

for (let i = -1; i <= 1; i++) {
  const strip = new THREE.Mesh(
    new THREE.BoxGeometry(s * 2 - 4, 0.08, 0.35),
    trimMat
  );
  strip.position.set(0, 0.04, i * (s * 0.55));
  strip.receiveShadow = true;
  scene.add(strip);
}

const pillarGeo = new THREE.CylinderGeometry(0.55, 0.65, 2.8, 10);
const pillarMat = new THREE.MeshStandardMaterial({
  color: 0x3d455c,
  roughness: 0.65,
  metalness: 0.12,
});
const pillarPositions = [
  [-7, 0, -6],
  [8, 0, 5],
  [-5, 0, 9],
  [6, 0, -10],
];
for (const [px, py, pz] of pillarPositions) {
  const p = new THREE.Mesh(pillarGeo, pillarMat);
  p.position.set(px, 1.4 + py, pz);
  p.castShadow = true;
  p.receiveShadow = true;
  scene.add(p);
  colliders.push(new THREE.Box3().setFromObject(p));
}

const enemyGroup = new THREE.Group();

const matArmor = new THREE.MeshStandardMaterial({
  color: 0x1a1216,
  roughness: 0.52,
  metalness: 0.42,
});
const matArmorPlate = new THREE.MeshStandardMaterial({
  color: 0x2c1820,
  roughness: 0.45,
  metalness: 0.48,
});
const matCrimson = new THREE.MeshStandardMaterial({
  color: 0x5c1018,
  roughness: 0.42,
  metalness: 0.38,
});
const matDarkMetal = new THREE.MeshStandardMaterial({
  color: 0x14141c,
  roughness: 0.38,
  metalness: 0.78,
});
const matGlowRed = new THREE.MeshStandardMaterial({
  color: 0xff1a0a,
  emissive: 0xff2200,
  emissiveIntensity: 1.35,
  roughness: 0.32,
  metalness: 0.25,
});
const matGlowCore = new THREE.MeshStandardMaterial({
  color: 0x330500,
  emissive: 0x881100,
  emissiveIntensity: 0.55,
  roughness: 0.48,
  metalness: 0.35,
});

function addEnemyPart(geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  enemyGroup.add(mesh);
  return mesh;
}

const legGeo = new THREE.CylinderGeometry(0.15, 0.11, 0.74, 8);
addEnemyPart(legGeo, matArmor, -0.2, 0.37, 0.04, 0.14, 0, -0.07);
addEnemyPart(legGeo, matArmor, 0.2, 0.37, 0.04, 0.14, 0, 0.07);

addEnemyPart(new THREE.BoxGeometry(0.54, 0.24, 0.38), matArmorPlate, 0, 0.84, 0);

addEnemyPart(new THREE.BoxGeometry(0.9, 0.6, 0.52), matArmorPlate, 0, 1.2, -0.02);

addEnemyPart(new THREE.SphereGeometry(0.1, 10, 8), matGlowCore, 0, 1.22, 0.29);

addEnemyPart(new THREE.BoxGeometry(0.3, 0.22, 0.36), matCrimson, -0.54, 1.36, -0.04, 0, 0, 0.1);
addEnemyPart(new THREE.BoxGeometry(0.3, 0.22, 0.36), matCrimson, 0.54, 1.36, -0.04, 0, 0, -0.1);

const spikeGeo = new THREE.ConeGeometry(0.1, 0.4, 5);
addEnemyPart(spikeGeo, matDarkMetal, -0.56, 1.54, -0.02, 0, 0, -0.35);
addEnemyPart(spikeGeo, matDarkMetal, 0.56, 1.54, -0.02, 0, 0, 0.35);

addEnemyPart(new THREE.BoxGeometry(0.44, 0.4, 0.46), matArmor, 0, 1.54, 0.04);

addEnemyPart(new THREE.BoxGeometry(0.13, 0.05, 0.05), matGlowRed, -0.12, 1.56, 0.25);
addEnemyPart(new THREE.BoxGeometry(0.13, 0.05, 0.05), matGlowRed, 0.12, 1.56, 0.25);

addEnemyPart(new THREE.BoxGeometry(0.46, 0.1, 0.22), matDarkMetal, 0, 1.64, 0.1, 0.22, 0, 0);

addEnemyPart(new THREE.ConeGeometry(0.065, 0.24, 5), matCrimson, -0.17, 1.82, 0.02, 0.42, 0, 0.28);
addEnemyPart(new THREE.ConeGeometry(0.065, 0.24, 5), matCrimson, 0.17, 1.82, 0.02, 0.42, 0, -0.28);

addEnemyPart(new THREE.BoxGeometry(0.34, 0.1, 0.24), matDarkMetal, 0, 1.4, 0.2);

addEnemyPart(new THREE.BoxGeometry(0.24, 0.3, 0.28), matArmorPlate, 0.6, 1.12, 0.08);
addEnemyPart(
  new THREE.CylinderGeometry(0.08, 0.06, 0.48, 8),
  matDarkMetal,
  0.6,
  1.06,
  0.34,
  Math.PI / 2,
  0,
  0
);

addEnemyPart(new THREE.BoxGeometry(0.38, 0.55, 0.22), matCrimson, 0, 1.22, -0.34);
addEnemyPart(new THREE.CylinderGeometry(0.055, 0.055, 0.07, 8), matGlowCore, -0.1, 1.38, -0.45);
addEnemyPart(new THREE.CylinderGeometry(0.055, 0.055, 0.07, 8), matGlowCore, 0.1, 1.14, -0.45);

addEnemyPart(new THREE.CylinderGeometry(0.022, 0.022, 0.38, 6), matDarkMetal, -0.3, 1.9, -0.14);
addEnemyPart(new THREE.SphereGeometry(0.048, 8, 6), matGlowRed, -0.3, 2.1, -0.14);

scene.add(enemyGroup);

const raycaster = new THREE.Raycaster();
const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();

let gameOver = false;
let playerHealth = PLAYER.maxHealth;
let enemyHealth = ENEMY.maxHealth;
let playerPos = new THREE.Vector3(0, 0, s - 3);
let playerYaw = Math.PI;
let enemyPos = new THREE.Vector3(0, 0, -s + 3);
let enemyCooldown = 0;
let playerShootCooldown = 0;
const bullets = [];
const keys = new Set();

const bulletGeo = new THREE.SphereGeometry(BULLET.radius, 8, 8);
const bulletMatPlayer = new THREE.MeshStandardMaterial({
  color: 0x6ecfff,
  emissive: 0x2266aa,
  emissiveIntensity: 0.8,
});
const bulletMatEnemy = new THREE.MeshStandardMaterial({
  color: 0xff8060,
  emissive: 0xaa4020,
  emissiveIntensity: 0.75,
});

function clampToArena(pos, radius) {
  const m = ARENA.margin + radius;
  pos.x = THREE.MathUtils.clamp(pos.x, -ARENA.half + m, ARENA.half - m);
  pos.z = THREE.MathUtils.clamp(pos.z, -ARENA.half + m, ARENA.half - m);
}

function lineHitsCollider(origin, dir, maxDist) {
  tmpV.copy(dir).normalize();
  raycaster.set(origin, tmpV);
  let closest = maxDist;
  for (const box of colliders) {
    const hit = raycaster.ray.intersectBox(box, tmpV2);
    if (hit !== null) {
      const d = origin.distanceTo(tmpV2);
      if (d > 0.02 && d < closest) closest = d;
    }
  }
  return closest < maxDist - 0.02;
}

function clearBullets() {
  for (const b of bullets) scene.remove(b.mesh);
  bullets.length = 0;
}

function resetGame() {
  gameOver = false;
  playerHealth = PLAYER.maxHealth;
  enemyHealth = ENEMY.maxHealth;
  playerPos.set(0, 0, s - 3);
  playerYaw = Math.PI;
  enemyPos.set(0, 0, -s + 3);
  enemyCooldown = 0.4;
  playerShootCooldown = 0;
  clearBullets();
  overlay.classList.add("hidden");
  updateHealthBars();
}

function updateHealthBars() {
  elPlayerHealth.style.width = `${(playerHealth / PLAYER.maxHealth) * 100}%`;
  elEnemyHealth.style.width = `${(enemyHealth / ENEMY.maxHealth) * 100}%`;
}

function endGame(won) {
  if (gameOver) return;
  gameOver = true;
  overlay.classList.remove("hidden");
  if (won) {
    overlayTitle.textContent = "You win";
    overlayMsg.textContent = "The arena bot is down. Ready for another round?";
  } else {
    overlayTitle.textContent = "You were eliminated";
    overlayMsg.textContent = "The bot got you. Adjust your movement and try again.";
  }
}

function spawnBullet(origin, direction, owner) {
  const mesh = new THREE.Mesh(
    bulletGeo,
    owner === "player" ? bulletMatPlayer : bulletMatEnemy
  );
  mesh.position.copy(origin);
  mesh.castShadow = true;
  scene.add(mesh);
  const vel = direction.clone().normalize().multiplyScalar(BULLET.speed);
  bullets.push({
    mesh,
    vel,
    owner,
    t: 0,
  });
}

function tryEnemyShoot() {
  if (enemyCooldown > 0 || gameOver) return;
  tmpV.copy(playerPos);
  tmpV.y = PLAYER.eyeY * 0.5;
  tmpV.sub(enemyPos);
  const dist = tmpV.length();
  if (dist < 2.2 || dist > 38) return;
  tmpV.normalize();
  tmpV.x += (Math.random() - 0.5) * ENEMY.aimJitter;
  tmpV.z += (Math.random() - 0.5) * ENEMY.aimJitter;
  tmpV.y = 0;
  tmpV.normalize();

  const eye = enemyPos.clone().add(new THREE.Vector3(0, ENEMY.shootEyeY, 0));
  const aim = tmpV.clone();
  if (lineHitsCollider(eye, aim, dist)) return;

  spawnBullet(eye, aim, "enemy");
  enemyCooldown = ENEMY.shootCooldown;
}

function tryPlayerShoot() {
  if (playerShootCooldown > 0 || gameOver) return;
  camera.getWorldDirection(tmpV);
  tmpV.y = 0;
  tmpV.normalize();
  const origin = playerPos.clone().add(new THREE.Vector3(0, PLAYER.eyeY, 0));
  origin.addScaledVector(tmpV, 0.55);
  spawnBullet(origin, tmpV, "player");
  playerShootCooldown = BULLET.playerCooldown;
}

function damagePlayer(amount) {
  if (gameOver) return;
  playerHealth = Math.max(0, playerHealth - amount);
  updateHealthBars();
  if (playerHealth <= 0) endGame(false);
}

function damageEnemy(amount) {
  if (gameOver) return;
  enemyHealth = Math.max(0, enemyHealth - amount);
  updateHealthBars();
  if (enemyHealth <= 0) endGame(true);
}

function updateBullets(dt) {
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    b.t += dt;
    if (b.t > BULLET.life) {
      scene.remove(b.mesh);
      bullets.splice(i, 1);
      continue;
    }
    const prev = b.mesh.position.clone();
    b.mesh.position.addScaledVector(b.vel, dt);

    const p = b.mesh.position;
    if (
      Math.abs(p.x) > ARENA.half - 0.2 ||
      Math.abs(p.z) > ARENA.half - 0.2 ||
      p.y < -0.2 ||
      p.y > ARENA.wallH + 1
    ) {
      scene.remove(b.mesh);
      bullets.splice(i, 1);
      continue;
    }

    const step = prev.distanceTo(p);
    if (step > 0.001) {
      tmpV.subVectors(p, prev).normalize();
      if (lineHitsCollider(prev, tmpV, step + 0.05)) {
        scene.remove(b.mesh);
        bullets.splice(i, 1);
        continue;
      }
    }

    if (b.owner === "player") {
      tmpV.subVectors(p, enemyPos);
      tmpV.y = p.y - ENEMY.height * 0.5;
      if (tmpV.length() < ENEMY.radius + BULLET.radius) {
        damageEnemy(BULLET.damage);
        scene.remove(b.mesh);
        bullets.splice(i, 1);
      }
    } else {
      tmpV.subVectors(p, playerPos);
      tmpV.y = p.y - PLAYER.eyeY;
      if (tmpV.length() < PLAYER.radius + BULLET.radius) {
        damagePlayer(BULLET.damage);
        scene.remove(b.mesh);
        bullets.splice(i, 1);
      }
    }
  }
}

function updateEnemy(dt) {
  if (gameOver) return;
  enemyCooldown = Math.max(0, enemyCooldown - dt);
  tmpV.subVectors(playerPos, enemyPos);
  tmpV.y = 0;
  const dist = tmpV.length();
  if (dist > 0.15) {
    tmpV.normalize();
    tmpV.multiplyScalar(ENEMY.moveSpeed * dt);
    enemyPos.add(tmpV);
  }
  clampToArena(enemyPos, ENEMY.radius);
  enemyGroup.position.copy(enemyPos);
  enemyGroup.rotation.y = Math.atan2(
    playerPos.x - enemyPos.x,
    playerPos.z - enemyPos.z
  );
  tryEnemyShoot();
}

function updatePlayer(dt) {
  if (gameOver) return;
  if (keys.has("ArrowLeft")) playerYaw += PLAYER.turnSpeed * dt;
  if (keys.has("ArrowRight")) playerYaw -= PLAYER.turnSpeed * dt;
  const forward = Math.sin(playerYaw);
  const right = Math.cos(playerYaw);
  let mx = 0;
  let mz = 0;
  if (keys.has("ArrowUp")) {
    mx -= forward;
    mz -= right;
  }
  if (keys.has("ArrowDown")) {
    mx += forward;
    mz += right;
  }
  const len = Math.hypot(mx, mz);
  if (len > 0) {
    mx = (mx / len) * PLAYER.moveSpeed * dt;
    mz = (mz / len) * PLAYER.moveSpeed * dt;
    playerPos.x += mx;
    playerPos.z += mz;
  }
  clampToArena(playerPos, PLAYER.radius);
  camera.position.set(playerPos.x, PLAYER.eyeY, playerPos.z);
  camera.rotation.y = playerYaw;
  if (keys.has("Space")) tryPlayerShoot();
}

window.addEventListener("keydown", (e) => {
  if (e.code === "Space") e.preventDefault();
  keys.add(e.code);
});

window.addEventListener("keyup", (e) => {
  keys.delete(e.code);
});

canvas.addEventListener("click", () => canvas.focus());
canvas.setAttribute("tabindex", "0");

restartBtn.addEventListener("click", resetGame);

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  playerShootCooldown = Math.max(0, playerShootCooldown - dt);
  updatePlayer(dt);
  updateEnemy(dt);
  updateBullets(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

resetGame();
updateHealthBars();
requestAnimationFrame(frame);
window.addEventListener("load", () => {
  setTimeout(() => canvas.focus(), 50);
});
