'use strict';

const junctionDemand = byId('junction-demand');
const junctionRun = byId('junction-run');
const cloverView = byId('clover-view');
const laneOffset = 13;
const roadHalfWidth = laneOffset * 2;
const horizontalEdge = cloverView.width / 2;
const verticalEdge = cloverView.height / 2;
const carWidth = 18;
const carHalfLength = carWidth * carScale / 2;
const junctionGate = -172;
const queueGap = carHalfLength * 2 + 3;
const approachSpeed = 80;
const roadColor = '#4b443e';
const turns = ['straight', 'left', 'straight', 'right', 'left', 'straight'];

function rotateJunctionPoint(x, y, approach) {
  return [[x, y], [-y, x], [-x, -y], [y, -x]][approach];
}

function lineSegment(x, y, endX, endY, segmentSpeed) {
  if (segmentSpeed === undefined) segmentSpeed = approachSpeed;
  return {
    length: Math.hypot(endX - x, endY - y),
    speed: segmentSpeed,
    angle: Math.atan2(endY - y, endX - x),
    point: (t) => [x + (endX - x) * t, y + (endY - y) * t]
  };
}

function arcSegment(x, y, radius, startAngle, sweep, segmentSpeed) {
  return {
    length: radius * Math.abs(sweep),
    speed: segmentSpeed,
    angle: (t) => startAngle + sweep * t + Math.sign(sweep) * Math.PI / 2,
    point: (t) => [x + radius * Math.cos(startAngle + sweep * t), y + radius * Math.sin(startAngle + sweep * t)],
  };
}

const loopRadius = 36;
const loopCenter = laneOffset + loopRadius;
const rampStart = 123;
const ramps = {
  left: arcSegment(loopCenter, loopCenter, loopRadius, -Math.PI / 2, Math.PI * 1.5, 58),
  right: arcSegment(-rampStart, rampStart, rampStart - laneOffset, -Math.PI / 2, Math.PI / 2, 67),
};
const edgesByApproach = [horizontalEdge, verticalEdge, horizontalEdge, verticalEdge];
const cloverRoutes = edgesByApproach.map((edge, approach) => {
  const straightExit = edge + carHalfLength;
  const turnedExit = edgesByApproach[(approach + 1) % 4] + carHalfLength;
  return {
    straight: [lineSegment(junctionGate, laneOffset, straightExit, laneOffset)],
    left: [
      lineSegment(junctionGate, laneOffset, loopCenter, laneOffset),
      ramps.left,
      lineSegment(laneOffset, loopCenter, laneOffset, -turnedExit),
    ],
    right: [
      lineSegment(junctionGate, laneOffset, -rampStart, laneOffset),
      ramps.right,
      lineSegment(-laneOffset, rampStart, -laneOffset, turnedExit),
    ]
  };
});

function pointAlongRoute(car, distance) {
  if (distance === undefined) distance = car.distance;
  for (let index = 0; index < car.route.length; index++) {
    const segment = car.route[index];
    if (distance <= segment.length || index === car.route.length - 1) {
      const fraction = clamp(distance / segment.length, 0, 1);
      const localAngle = typeof segment.angle === 'function' ? segment.angle(fraction) : segment.angle;
      const coords = segment.point(fraction);
      const [x, y] = rotateJunctionPoint(coords[0], coords[1], car.approach);
      return {x, y, angle: localAngle + car.approach * Math.PI / 2, speed: segment.speed, index};
    }
    distance -= segment.length;
  }
}

function planJourney(route, approach) {
  const frames = [];
  const length = route.reduce((total, segment) => total + segment.length, 0);
  const halfLength = carHalfLength + 1;
  const halfHeight = (halfLength - 1) * carHeightRatio + 1;
  for (let distance = 0; distance < length;) {
    const point = pointAlongRoute({route, approach}, distance);
    const horizontal = Math.abs(Math.cos(point.angle));
    const vertical = Math.abs(Math.sin(point.angle));
    const isAtBridge = point.index !== 1 && Math.abs(point.x) < roadHalfWidth + halfLength &&
      Math.abs(point.y) < roadHalfWidth + halfLength;
    frames.push({
      x: point.x,
      y: point.y,
      angle: point.angle,
      speed: point.speed,
      index: point.index,
      toRamp: route[0].length - distance,
      extentX: horizontal * halfLength + vertical * halfHeight,
      extentY: vertical * halfLength + horizontal * halfHeight,
      bridgeAxis: isAtBridge ? (horizontal > vertical ? 'horizontal' : 'vertical') : null,
    });
    distance += point.speed * step;
  }
  return frames;
}

const cloverJourneys = cloverRoutes.map((routes, approach) => ({
  straight: planJourney(routes.straight, approach),
  left: planJourney(routes.left, approach),
  right: planJourney(routes.right, approach),
}));

function journeysConflict(frames, other) {
  const sharedSteps = Math.min(frames.length, other.frames.length - other.frame);
  for (let index = 0; index < sharedSteps; index++) {
    const a = frames[index];
    const b = other.frames[other.frame + index];
    if (a.bridgeAxis && b.bridgeAxis && a.bridgeAxis !== b.bridgeAxis) continue;
    if (Math.abs(a.x - b.x) < a.extentX + b.extentX && Math.abs(a.y - b.y) < a.extentY + b.extentY) return true;
  }
  return false;
}

class Junction {
  constructor() {
    this.time = 0;
    this.through = 0;
    this.incoming = Array.from({length: 4}, () => []);
    this.releaseTime = [0, 0, 0, 0];
    this.moving = [];
  }

  arrive(approach, turn) {
    const line = this.incoming[approach];
    const entry = -edgesByApproach[approach] - carHalfLength;
    const lastCar = line[line.length - 1];
    const start = Math.min(entry, (lastCar ? lastCar.position : 0) - queueGap);
    line.push({position: start, turn: turn, stopped: false});
  }

  tick() {
    this.time += step;
    for (const car of this.moving) {
      car.frame++;
      if (car.frame >= car.frames.length) this.through++;
    }
    this.moving = this.moving.filter((car) => car.frame < car.frames.length);

    for (let approach = 0; approach < 4; approach++) {
      const line = this.incoming[approach];
      let limit = junctionGate;
      for (const car of line) {
        const distance = Math.min(approachSpeed * step, Math.max(0, limit - car.position));
        car.position += distance;
        car.stopped = distance < step;
        limit = car.position - queueGap;
      }

      const first = line[0];
      if (first && first.position >= junctionGate && this.time >= this.releaseTime[approach]) {
        const turn = first.turn;
        const frames = cloverJourneys[approach][turn];
        if (this.moving.some((other) => journeysConflict(frames, other))) {
          this.releaseTime[approach] = this.time + 0.08;
          continue;
        }
        line.shift();
        this.moving.push({turn: turn, frames: frames, frame: 0});
        this.releaseTime[approach] = this.time + queueGap / approachSpeed;
      }
    }
  }

  get waiting() {
    return this.incoming.flat().filter((car) => car.stopped).length;
  }
}

function drawJunction(canvas, junction) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.strokeStyle = roadColor;
  ctx.lineWidth = 26;
  for (let approach = 0; approach < 4; approach++) {
    ctx.save();
    ctx.rotate(approach * Math.PI / 2);
    const curves = Object.values(ramps);
    for (let i = 0; i < curves.length; i++) {
      const curve = curves[i];
      ctx.beginPath();
      for (let index = 0; index <= 48; index++) {
        const pt = curve.point(index / 48);
        if (index === 0) ctx.moveTo(pt[0], pt[1]);
        else ctx.lineTo(pt[0], pt[1]);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.fillStyle = roadColor;
  ctx.fillRect(-roadHalfWidth, -verticalEdge, 2 * roadHalfWidth, canvas.height);
  ctx.fillRect(-horizontalEdge, -roadHalfWidth, canvas.width, 2 * roadHalfWidth);
  ctx.strokeStyle = '#a3988c';
  ctx.lineWidth = 1;
  ctx.setLineDash([5, 7]);
  ctx.beginPath();
  ctx.moveTo(-horizontalEdge, 0);
  ctx.lineTo(horizontalEdge, 0);
  ctx.moveTo(0, -verticalEdge);
  ctx.lineTo(0, verticalEdge);
  ctx.stroke();
  ctx.setLineDash([]);

  const blinkOn = Math.floor(junction.time * 4) % 2 === 0;
  const cars = junction.moving.map((car) => Object.assign({}, car.frames[car.frame], {turn: car.turn}));
  junction.incoming.forEach((line, approach) => {
    for (const car of line) {
      if (car.position < -edgesByApproach[approach] - carHalfLength) continue;
      const coords = rotateJunctionPoint(car.position, laneOffset, approach);
      const toRamp = junctionGate + cloverRoutes[approach][car.turn][0].length - car.position;
      cars.push({x: coords[0], y: coords[1], angle: approach * Math.PI / 2, turn: car.turn, stopped: car.stopped, toRamp: toRamp});
    }
  });
  const paintCar = (car) => drawCar(ctx, car.x, car.y, car.angle, carWidth, {
    braking: car.stopped,
    blue: car.turn === 'left',
    signaling: blinkOn && car.turn !== 'straight' && car.toRamp >= 0 && car.toRamp < 80,
  });
  const belowBridge = (car) => car.bridgeAxis === 'vertical';
  cars.filter(belowBridge).forEach(paintCar);
  ctx.fillStyle = '#b8aa9b';
  ctx.fillRect(-roadHalfWidth - 3, -roadHalfWidth, 2 * roadHalfWidth + 6, 2 * roadHalfWidth);
  ctx.fillStyle = '#665c53';
  ctx.fillRect(-roadHalfWidth - 3, -roadHalfWidth + 4, 2 * roadHalfWidth + 6, 2 * roadHalfWidth - 8);
  cars.filter((car) => !belowBridge(car)).forEach(paintCar);
  ctx.restore();
}

var clover;
var junctionPlaying;
var junctionStarted;
var nextJunctionArrival;
var arrivalNumber;

function resetJunction() {
  clover = new Junction();
  junctionPlaying = false;
  junctionStarted = false;
  nextJunctionArrival = 0.15;
  arrivalNumber = 0;
}

junctionDemand.addEventListener('input', () => {
  setText('junction-demand-value', junctionDemand.value);
});
byId('junction-reset').addEventListener('click', resetJunction);
junctionRun.addEventListener('click', () => {
  junctionPlaying = !junctionPlaying;
  junctionStarted = true;
});
resetJunction();

var junctionPreviousTime;
let junctionUnprocessed = 0;
function junctionFrame(now) {
  const prev = junctionPreviousTime === undefined ? now : junctionPreviousTime;
  junctionUnprocessed += Math.min(0.1, (now - prev) / 1000);
  junctionPreviousTime = now;
  while (junctionUnprocessed >= step) {
    if (junctionPlaying) {
      if (clover.time >= nextJunctionArrival) {
        const approach = arrivalNumber % 4;
        const turn = turns[(Math.floor(arrivalNumber / 4) + approach) % turns.length];
        clover.arrive(approach, turn);
        arrivalNumber++;
        nextJunctionArrival += 15 / Number(junctionDemand.value);
      }
      clover.tick();
    }
    junctionUnprocessed -= step;
  }
  drawJunction(cloverView, clover);
  setText('junction-run', junctionPlaying ? 'Pause traffic' : junctionStarted ? 'Resume traffic' : 'Start traffic');
  setText('junction-time', 'Time ' + Math.floor(clover.time) + 's');
  setText('clover-readout', clover.waiting + ' waiting · ' + clover.through + ' through');
  requestAnimationFrame(junctionFrame);
}
requestAnimationFrame(junctionFrame);
