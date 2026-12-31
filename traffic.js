'use strict';

const byId = (id) => document.getElementById(id);
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const step = 1 / 60;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const loopLength = 600;
const carCount = 12;
const evenLoopSpacing = loopLength / carCount;
const speed = 44;
const reactionSteps = 40;
const carScale = 2.175;
const carHeightRatio = 0.56;
const roadColor = '#3d5045';
const roadMarkColor = '#a8bcac';
const diagramTextColor = '#213329';

function loadCarImage(filename) {
  const art = new Image();
  art.src = './assets/' + filename;
  return art;
}
const regularCarArt = {
  plain: loadCarImage('car.png'),
  braking: loadCarImage('car-brake.png'),
  signaling: loadCarImage('car-signal.png')
};
const blueCarArt = {
  plain: loadCarImage('blue-car.png'),
  braking: loadCarImage('blue-car-brake.png'),
  signaling: loadCarImage('blue-car-signal.png')
};

function loopTrack(canvas, carWidth, roadWidth) {
  const radius = canvas.height * 0.33;
  const straight = canvas.width * 0.47;
  const arc = Math.PI * radius;
  const pathLength = 2 * (straight + arc);
  const halfLength = carWidth * carScale / 2;
  const halfHeight = halfLength * carHeightRatio;
  const bendFootprint = 2 * radius * Math.atan2(halfLength, radius - halfHeight);
  const minimumSpacing = Math.ceil((Math.max(2 * halfLength, bendFootprint) + 5) * loopLength / pathLength);
  return {canvas: canvas, radius, straight, arc, pathLength, carWidth, roadWidth, minimumSpacing};
}

class Loop {
  constructor(track, unevenness) {
    if (unevenness === undefined) unevenness = 0;
    this.time = 0;
    this.brakeUntil = 0;
    this.slowed = new Set();
    this.minimumSpacing = track.minimumSpacing;
    this.freeSpacing = evenLoopSpacing - this.minimumSpacing;
    const variation = 0.9 * this.freeSpacing / (2 * Math.sin(Math.PI / carCount));
    this.cars = Array.from({length: carCount}, (_, index) => {
      const angle = index * 2 * Math.PI / carCount;
      const position = index * evenLoopSpacing + variation * unevenness * Math.sin(angle);
      return {position, speed, brakeLightsUntil: 0, gaps: []};
    });
  }

  brake() {
    this.brakeUntil = this.time + 1.35;
  }

  gap(index) {
    const car = this.cars[index];
    const leader = this.cars[(index + 1) % carCount];
    return (leader.position - car.position + loopLength) % loopLength - this.minimumSpacing;
  }

  tick() {
    this.time += step;
    const gaps = this.cars.map((_, index) => this.gap(index));
    const travel = this.cars.map((car, index) => {
      const gap = gaps[index];
      car.gaps.push(gap);
      const delayedGap = car.gaps.length > reactionSteps ? car.gaps.shift() : gap;
      let target = clamp(speed + (delayedGap - this.freeSpacing) * 2.2, 0, speed);
      const triggered = index === 0 && this.time < this.brakeUntil;
      if (triggered) target = 7;
      const acceleration = clamp((target - car.speed) * 2.3, -60, 23);
      const distance = Math.min(Math.max(0, car.speed + acceleration * step) * step, Math.max(0, gap));
      const nextSpeed = distance / step;
      if (triggered || nextSpeed <= 3 || nextSpeed < car.speed - 8 * step) {
        car.brakeLightsUntil = this.time + 0.65;
      }
      car.speed = nextSpeed;
      if (index !== 0 && car.speed < 28) this.slowed.add(index);
      return distance;
    });
    this.cars.forEach((car, index) => {
      car.position = (car.position + travel[index]) % loopLength;
    });
  }
}

const signalStop = 505;
const cycleLength = 16;
const arrivalInterval = 1.4;
const lineSpeed = 132;
const signalCarWidth = 32;
const signalQueueGap = signalCarWidth * carScale + 7;
const signalEntry = -24;

class Signal {
  constructor() {
    this.time = 0;
    this.nextArrival = 1.1;
    this.waitingToEnter = 0;
    this.through = 0;
    this.cars = [270, 115, -35].map((position) => ({position, speed: lineSpeed}));
  }

  phase(greenTime) {
    const elapsed = this.time % cycleLength;
    const redTime = cycleLength - greenTime;
    return elapsed < redTime
      ? {green: false, remaining: redTime - elapsed}
      : {green: true, remaining: cycleLength - elapsed};
  }

  tick(greenTime) {
    this.time += step;
    if (this.time >= this.nextArrival) {
      this.waitingToEnter++;
      this.nextArrival += arrivalInterval;
    }
    const phaseState = this.phase(greenTime);
    const green = phaseState.green;
    for (let index = 0; index < this.cars.length; index++) {
      const car = this.cars[index];
      const leader = this.cars[index - 1];
      const headway = leader ? leader.position - car.position - signalQueueGap : Infinity;
      const stopGap = !green && car.position <= signalStop ? signalStop - car.position : Infinity;
      const gap = Math.max(0, Math.min(headway, stopGap));
      const target = Math.min(lineSpeed, gap * 1.45);
      const nextSpeed = car.speed + clamp(target - car.speed, -210 * step, 85 * step);
      const distance = Math.min(nextSpeed * step, gap);
      const previousPosition = car.position;
      car.position += distance;
      car.speed = distance / step;
      if (previousPosition <= signalStop && car.position > signalStop) this.through++;
    }
    this.cars = this.cars.filter((car) => car.position < 800);
    const last = this.cars[this.cars.length - 1];
    if (this.waitingToEnter && (!last || last.position >= signalEntry + signalQueueGap)) {
      this.cars.push({position: signalEntry, speed: last ? Math.min(last.speed, lineSpeed) : lineSpeed});
      this.waitingToEnter--;
    }
  }

  get waiting() {
    return this.waitingToEnter + this.cars.filter((car) => car.position <= signalStop && car.speed < 12).length;
  }
}

const waveView = byId('wave-view');
const evenView = byId('even-view');
const unevenView = byId('uneven-view');
const signalView = byId('signal-view');
const wavePause = byId('wave-pause');
const spacingStart = byId('compare');
const spacingStop = byId('spacing-stop');
const signalPause = byId('signal-pause');
const gapsInput = byId('gaps');
const greenInput = byId('green-time');
const brakeButton = byId('brake');

const waveTrack = loopTrack(waveView, 27, 45);
const evenTrack = loopTrack(evenView, 22, 37);
const unevenTrack = loopTrack(unevenView, 22, 37);
var wave = new Loop(waveTrack);
var even = new Loop(evenTrack);
var uneven = new Loop(unevenTrack, Number(gapsInput.value) / 100);
var signal = new Signal();
let wavePlaying = !reducedMotion;
let spacingPlaying = false;
let comparisonStarted = false;
let signalPlaying = !reducedMotion;
let waveCarPoint;

function drawCar(ctx, x, y, angle, baseWidth, opts) {
  if (opts === undefined) opts = {};
  const braking = opts.braking;
  const blue = opts.blue;
  const signaling = opts.signaling;
  const width = baseWidth * carScale;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const height = width * carHeightRatio;
  const states = blue ? blueCarArt : regularCarArt;
  const state = braking ? states.braking : signaling ? states.signaling : states.plain;
  const art = state.naturalWidth > 0 ? state : states.plain;
  if (art.naturalWidth > 0) {
    const scale = Math.min(width / art.naturalWidth, height / art.naturalHeight);
    const artWidth = art.naturalWidth * scale;
    const artHeight = art.naturalHeight * scale;
    ctx.drawImage(art, -artWidth / 2, -artHeight / 2, artWidth, artHeight);
  } else {
    ctx.fillStyle = blue ? '#79aaff' : braking ? '#ff8c83' : '#f4e9c9';
    ctx.beginPath();
    ctx.roundRect(-width / 2, -height / 2, width, height, 3);
    ctx.fill();
    ctx.fillStyle = diagramTextColor;
    ctx.fillRect(width * 0.05, -height * 0.33, width * 0.16, height * 0.66);
  }
  ctx.restore();
}

function drawLoop(track, loop) {
  const canvas = track.canvas;
  const radius = track.radius;
  const straight = track.straight;
  const arc = track.arc;
  const pathLength = track.pathLength;
  const carWidth = track.carWidth;
  const roadWidth = track.roadWidth;
  const ctx = canvas.getContext('2d');
  const width = canvas.width;
  const height = canvas.height;
  const cx = width / 2;
  const cy = height / 2;

  ctx.clearRect(0, 0, width, height);
  ctx.beginPath();
  ctx.roundRect(cx - straight / 2 - radius, cy - radius, straight + radius * 2, radius * 2, radius);
  ctx.strokeStyle = roadColor;
  ctx.lineWidth = roadWidth;
  ctx.stroke();
  ctx.setLineDash([5, 11]);
  ctx.strokeStyle = roadMarkColor;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = diagramTextColor;
  ctx.textAlign = 'center';
  ctx.font = '600 20px Arial';
  ctx.fillText('Clockwise traffic', cx, cy + 7);

  loop.cars.forEach((car, index) => {
    const distance = car.position / loopLength * pathLength;
    let x, y, angle;
    if (distance < straight) {
      x = cx - straight / 2 + distance;
      y = cy - radius;
      angle = 0;
    } else if (distance < straight + arc) {
      const theta = (distance - straight) / radius - Math.PI / 2;
      x = cx + straight / 2 + Math.cos(theta) * radius;
      y = cy + Math.sin(theta) * radius;
      angle = theta + Math.PI / 2;
    } else if (distance < 2 * straight + arc) {
      x = cx + straight / 2 - (distance - straight - arc);
      y = cy + radius;
      angle = Math.PI;
    } else {
      const theta = (distance - 2 * straight - arc) / radius + Math.PI / 2;
      x = cx - straight / 2 + Math.cos(theta) * radius;
      y = cy + Math.sin(theta) * radius;
      angle = theta + Math.PI / 2;
    }
    const blue = index === 0;
    drawCar(ctx, x, y, angle, carWidth, {braking: loop.time < car.brakeLightsUntil, blue: blue});
    if (blue && canvas === waveView) waveCarPoint = {x, y};
  });
}

function drawSignal() {
  const ctx = signalView.getContext('2d');
  const width = signalView.width;
  const height = signalView.height;
  const center = 132;
  const stopLine = signalStop + signalCarWidth * carScale / 2 + 1;
  const green = signal.phase(Number(greenInput.value)).green;

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = roadColor;
  ctx.fillRect(0, center - 32, width, 64);
  ctx.fillStyle = roadMarkColor;
  ctx.fillRect(0, center - 26, width, 1);
  ctx.fillRect(0, center + 25, width, 1);
  ctx.fillStyle = '#fff';
  ctx.fillRect(stopLine, center - 25, 4, 50);
  ctx.fillStyle = diagramTextColor;
  ctx.fillRect(stopLine, 65, 4, 35);
  ctx.beginPath();
  ctx.roundRect(stopLine - 31, 31, 66, 36, 7);
  ctx.fill();
  const bulbs = [[-14, !green, '#ff716a'], [16, green, '#83e3a5']];
  for (const [offset, active, color] of bulbs) {
    ctx.fillStyle = active ? color : roadColor;
    ctx.beginPath();
    ctx.arc(stopLine + offset, 49, 10, 0, Math.PI * 2);
    ctx.fill();
  }
  signal.cars.forEach((car) => drawCar(ctx, car.position, center, 0, signalCarWidth, {braking: car.speed < 20}));
  ctx.font = '600 20px Arial';
  ctx.fillStyle = diagramTextColor;
  ctx.fillText('Cars enter', 23, 202);
  ctx.textAlign = 'right';
  ctx.fillText('Cars exit', width - 23, 202);
  ctx.textAlign = 'left';
}

function setText(id, content) {
  const element = byId(id);
  if (element.textContent !== content) element.textContent = content;
}

function updateReadouts() {
  const active = wave.time < wave.brakeUntil;
  brakeButton.disabled = active;
  setText('wave-readout', active ? 'The blue car is slowing.' :
    wave.brakeUntil ? '' : 'Driving normally');
  const targets = [['even-readout', even], ['uneven-readout', uneven]];
  for (const [id, loop] of targets) {
    setText(id, comparisonStarted ? loop.slowed.size + ' of 11 following cars slowed sharply.' : 'No cars have slowed yet.');
  }
  const phaseInfo = signal.phase(Number(greenInput.value));
  setText('signal-readout', (phaseInfo.green ? 'Green' : 'Red') + ' for ' + Math.ceil(phaseInfo.remaining) + 's · ' + signal.waiting + ' waiting · ' + signal.through + ' through');
  setText('wave-pause', wavePlaying ? 'Pause' : 'Resume');
  setText('signal-pause', signalPlaying ? 'Pause' : 'Resume');
  spacingStart.disabled = spacingPlaying;
  spacingStop.disabled = !spacingPlaying;
}

function resetComparison() {
  even = new Loop(evenTrack);
  uneven = new Loop(unevenTrack, Number(gapsInput.value) / 100);
  comparisonStarted = false;
  spacingPlaying = false;
  setText('gaps-value', gapsInput.value + '%');
}

function startComparison() {
  resetComparison();
  even.brake();
  uneven.brake();
  comparisonStarted = true;
  spacingPlaying = true;
}

function brakeWave() {
  if (wave.time < wave.brakeUntil) return;
  wavePlaying = true;
  wave.brake();
}

brakeButton.addEventListener('click', brakeWave);
waveView.addEventListener('click', (event) => {
  const box = waveView.getBoundingClientRect();
  const x = (event.clientX - box.left) * waveView.width / box.width;
  const y = (event.clientY - box.top) * waveView.height / box.height;
  const radius = Math.max(waveTrack.carWidth * carScale / 2, 20 * waveView.width / box.width);
  if (waveCarPoint && Math.hypot(x - waveCarPoint.x, y - waveCarPoint.y) < radius) brakeWave();
});
wavePause.addEventListener('click', () => { wavePlaying = !wavePlaying; });
byId('wave-reset').addEventListener('click', () => { wave = new Loop(waveTrack); });
gapsInput.addEventListener('input', () => {
  if (spacingPlaying) startComparison();
  else resetComparison();
});
byId('spacing-reset').addEventListener('click', () => {
  gapsInput.value = gapsInput.defaultValue;
  resetComparison();
});
spacingStart.addEventListener('click', startComparison);
spacingStop.addEventListener('click', () => { spacingPlaying = false; });

greenInput.addEventListener('input', () => {
  setText('green-value', greenInput.value + ' seconds');
});
signalPause.addEventListener('click', () => { signalPlaying = !signalPlaying; });
byId('signal-reset').addEventListener('click', () => {
  signal = new Signal();
  greenInput.value = greenInput.defaultValue;
  setText('green-value', greenInput.value + ' seconds');
});

var previousTime;
let unprocessed = 0;
function frame(now) {
  const last = previousTime === undefined ? now : previousTime;
  unprocessed += Math.min(0.1, (now - last) / 1000);
  previousTime = now;
  while (unprocessed >= step) {
    if (wavePlaying) wave.tick();
    if (spacingPlaying) {
      even.tick();
      uneven.tick();
    }
    if (signalPlaying) signal.tick(Number(greenInput.value));
    unprocessed -= step;
  }
  drawLoop(waveTrack, wave);
  drawLoop(evenTrack, even);
  drawLoop(unevenTrack, uneven);
  drawSignal();
  updateReadouts();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
