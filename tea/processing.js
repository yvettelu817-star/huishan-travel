const clamp = (value, max = 1) => Math.max(0, Math.min(max, value))
const score = value => Math.round(clamp(value) * 100)
const lerp = (a, b, fraction) => a + (b - a) * fraction

export const fixationRange = Object.freeze({ min: 240, max: 280 })
const fixationSeconds = 22
const beatPeriod = 1200
const beatWindow = 285
export const roastingRange = Object.freeze({ min: 63, max: 98 })
const roastedSeconds = 42

function timeStep(from, to) {
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return 0
  return (to - from) / 1000
}

export function createFixation(now, { timing = false } = {}) {
  let time = now
  let temperature = timing ? 180 : 175
  let startedAt
  let entryQuality = 0
  let exposure = 0
  let evenHeat = 0
  let scorch = 0
  let mixedUntil = -Infinity
  let lastStir = -Infinity
  let lastBeat = 0

  function beatAt(t) {
    const elapsed = t - startedAt
    const index = Math.round(elapsed / beatPeriod)
    const offset = elapsed - index * beatPeriod
    return { index, offset, open: index > lastBeat && Math.abs(offset) <= beatWindow }
  }

  function read(t) {
    const age = startedAt === undefined ? 0 : timeStep(startedAt, t)
    const target = timing ? 260 : 260 + 26 * Math.sin(timeStep(now, t) / 2.35 - Math.PI / 2)
    const progress = clamp(exposure)
    return {
      temperature: Math.round(temperature),
      canLoad: temperature >= fixationRange.min && temperature <= fixationRange.max,
      progress,
      beatOpen: startedAt !== undefined && age < fixationSeconds * 2 && beatAt(t).open,
      phase: exposure < .84 ? 'under' : exposure > 1.14 || scorch > .19 ? 'over' : 'ready',
      quality: score(.24 * entryQuality + .50 * clamp(evenHeat / fixationSeconds)
        + .26 * clamp(1 - Math.abs(1 - exposure)) - .55 * scorch),
      done: age >= fixationSeconds * 2,
      target
    }
  }
  function advance(t) {
    if (!timeStep(time, t)) return read(time)
    const requestedEnd = startedAt === undefined ? t : Math.min(t, startedAt + fixationSeconds * 2000)
    if (startedAt === undefined) time = Math.max(time, requestedEnd - 30000)
    while (time < requestedEnd) {
      const next = Math.min(requestedEnd, time + 100)
      const dt = timeStep(time, next)
      const target = read(next).target
      if (timing && startedAt === undefined) temperature = Math.min(300, 180 + 9 * timeStep(now, next))
      else temperature = lerp(temperature, target, 1 - Math.exp(-dt / 2.55))
      if (startedAt !== undefined) {
        const mixed = next <= mixedUntil
        exposure += dt * clamp((temperature - 160) / 108, 1.45) / fixationSeconds
        if (mixed && temperature >= 222 && temperature <= 288) evenHeat += dt
        if (temperature > 278 && !mixed) scorch += dt * .038
      }
      time = next
    }
    return read(time)
  }
  return {
    advance,
    load(t) {
      const before = advance(t)
      if (startedAt !== undefined || (!timing && !before.canLoad)) return false
      startedAt = time
      const distance = Math.abs(260 - before.temperature)
      entryQuality = clamp(1 - distance / (before.canLoad ? 52 : 32))
      temperature -= 18
      return before.temperature
    },
    stir(t, strength = 1) {
      advance(t)
      if (startedAt === undefined || read(time).done || !Number.isFinite(strength) || strength <= 0) return false
      const interval = timeStep(lastStir, time)
      if (lastStir !== -Infinity && interval < .33) return false
      const beat = beatAt(time)
      lastStir = time
      if (!beat.open) return false
      lastBeat = beat.index
      const precision = 1 - Math.abs(beat.offset) / (beatWindow * 2)
      mixedUntil = time + 1500 * clamp(strength) * precision
      return true
    }
  }
}

export function createRolling(radius) {
  if (!Number.isFinite(radius) || radius <= 0) throw new RangeError('Rolling radius must be positive')
  let previous
  let previousDirection = 0
  let travelled = 0
  let useful = 0
  let sweepPoint
  let sweepDirection = 0
  let sweepDistance = 0

  function read() {
    const progress = clamp(useful / (Math.PI * 7))
    return {
      progress, useful,
      phase: progress < .32 ? 'loose' : progress < .78 ? 'curled' : 'formed',
      quality: score(.75 * progress + .25 * (travelled ? clamp(useful / travelled) : 0) * progress)
    }
  }
  return {
    read,
    release() {
      previous = sweepPoint = undefined
      previousDirection = sweepDirection = sweepDistance = 0
    },
    sweep(x, y, t) {
      if (![x, y, t].every(Number.isFinite)) return read()
      const next = { x: x / radius, y: y / radius, t }
      if (sweepPoint) {
        const dt = timeStep(sweepPoint.t, t)
        const dx = next.x - sweepPoint.x
        const distance = Math.abs(dx)
        const direction = Math.sign(dx)
        const speed = dt ? distance / dt : 0
        if (dt <= 0 || dt >= .45 || Math.abs(next.y) > .70 || Math.abs(sweepPoint.y) > .70
          || Math.abs(next.x) > 1.48 || Math.abs(sweepPoint.x) > 1.48) {
          sweepDirection = sweepDistance = 0
        } else if (distance > .012 && distance <= 1.25) {
          travelled += distance * 1.5
          if (sweepDirection && direction !== sweepDirection) sweepDistance = 0
          sweepDirection = direction
          if (speed >= .28 && speed <= 13 && Math.abs(next.y - sweepPoint.y) <= distance * 1.25) {
            sweepDistance += distance
            if (sweepDistance >= .32) {
              useful += sweepDistance * 1.5 * Math.max(.44, 1 - Math.abs(2.8 - speed) / 12)
              sweepDistance = 0
            }
          }
        }
      }
      sweepPoint = next
      return read()
    },
    move(x, y, t) {
      if (![x, y, t].every(Number.isFinite)) return read()
      const current = { radius: Math.hypot(x, y) / radius, angle: Math.atan2(y, x), t }
      if (previous) {
        const dt = timeStep(previous.t, t)
        const angle = Math.atan2(Math.sin(current.angle - previous.angle), Math.cos(current.angle - previous.angle))
        const angularDistance = Math.abs(angle)
        const direction = Math.sign(angle)
        const speed = dt ? angularDistance / dt : 0
        if (dt > 0 && dt < .32 && angularDistance < Math.PI / 2) {
          travelled += angularDistance
          if (current.radius >= .72 && current.radius <= 1.28 && previous.radius >= .72 && previous.radius <= 1.28
            && speed >= .9 && speed <= 8.5 && (!previousDirection || direction === previousDirection)) {
            useful += angularDistance * clamp(1 - Math.abs(3.3 - speed) / 9)
          }
          if (angularDistance > .012) previousDirection = direction
        } else previousDirection = 0
      }
      previous = current
      return read()
    }
  }
}

export function createFreeRolling(distanceTarget) {
  if (!Number.isFinite(distanceTarget) || distanceTarget <= 0) throw new RangeError('Positive rolling distance required')
  let previous
  let distance = 0
  let controlled = 0
  function read() {
    const progress = clamp(distance / distanceTarget)
    return {
      progress,
      phase: progress < .33 ? 'loose' : progress < .8 ? 'curled' : 'formed',
      quality: score(progress * (.72 + .28 * (distance ? controlled / distance : 0)))
    }
  }
  return {
    read,
    release() { previous = undefined },
    move(x,y,t) {
      if (![x,y,t].every(Number.isFinite)) return read()
      if (previous && distance < distanceTarget) {
        const elapsed = timeStep(previous.t,t)
        const delta = Math.hypot(x - previous.x, y - previous.y)
        if (elapsed > 0 && elapsed < .5 && delta > 0) {
          const speed = delta / elapsed
          const travelled = Math.min(delta, distanceTarget - distance)
          distance += travelled
          controlled += travelled * clamp(1 - Math.abs(180 - speed) / 700)
        }
      }
      previous = {x,y,t}
      return read()
    }
  }
}

export function createRoasting(now, { automatic = false } = {}) {
  let time = now
  let temperature = 42
  let fire = .4
  let lastTurned = automatic ? undefined : now
  let idleHeat = 0
  let dryness = 0
  let aroma = 0
  let damage = 0

  function canBuildAroma(turnover) {
    return temperature >= roastingRange.min && temperature <= roastingRange.max
      && dryness >= .18 && dryness <= 1.03 && turnover > 0
  }

  function advance(t) {
    const end = automatic ? t : Math.min(t, now + roastedSeconds * 1000)
    if (automatic && Number.isFinite(end)) time = Math.max(time,end - 30000)
    while (timeStep(time, end) && (!automatic || dryness < 1)) {
      const next = Math.min(end, time + 100)
      const dt = timeStep(time, next)
      const idle = timeStep(lastTurned ?? now,next)
      const missedTurn = automatic && idle >= 6
      idleHeat = automatic ? clamp((idle - 5) / 4) : 0
      const target = automatic ? 80 + 6 * Math.sin(timeStep(now, next) / 9) + 28 * idleHeat : 39 + fire * 94
      temperature = lerp(temperature, target, 1 - Math.exp(-dt / 4))
      const turnover = clamp(1 - Math.max(0, timeStep(lastTurned, next) - 4) / 11)
      if (!automatic || (lastTurned !== undefined && !missedTurn && dryness < 1)) dryness += dt * clamp((temperature - 43) / 43, 1.65) * (.55 + .45 * turnover) / 24
      if ((!automatic || (lastTurned !== undefined && !missedTurn && dryness < 1)) && canBuildAroma(turnover)) aroma += dt * turnover / 17
      if (automatic && dryness < 1 && missedTurn) damage = Math.min(.45,damage + dt * idleHeat * .017)
      if (!automatic && (temperature > 103 || dryness > 1.12)) damage += dt * (.018 + .03 * (1 - turnover))
      time = next
    }
    if (automatic) dryness=clamp(dryness)
    return {
      temperature: Math.round(temperature),
      heat: (!automatic && fire > (roastingRange.max - 39) / 94) || temperature > roastingRange.max ? 'high'
        : !automatic && fire < (roastingRange.min - 39) / 94 ? 'low' : temperature < roastingRange.min ? 'warming' : 'ideal',
      needsTurn: lastTurned === undefined || timeStep(lastTurned, time) >= 5,
      overheated: automatic && idleHeat >= .3 && dryness < 1,
      heatGlow: dryness < 1 ? idleHeat : 0,
      aromaRising: time < now + roastedSeconds * 1000 && aroma < 1
        && canBuildAroma(clamp(1 - Math.max(0, timeStep(lastTurned, time) - 4) / 11)),
      dryness: clamp(dryness), aroma: clamp(aroma), progress: automatic ? clamp(dryness) : clamp(timeStep(now, time) / roastedSeconds),
      phase: dryness < .84 ? 'under' : dryness > 1.12 || damage > .13 ? 'over' : 'ready',
      quality: score(.57 * clamp(1 - Math.abs(1 - dryness)) + .43 * clamp(aroma) - .65 * damage)
    }
  }
  return {
    advance,
    setFire(level, t) {
      const state = advance(t)
      if (!automatic && state.progress < 1 && Number.isFinite(level)) fire = clamp(level)
      return state
    },
    turn(t) {
      const state = advance(t)
      if (state.progress < 1 && (lastTurned === undefined || timeStep(lastTurned,time) >= 2.5)) {
        lastTurned=time
        if (automatic) { idleHeat=0; return true }
      }
      if (automatic) return false
      return state
    }
  }
}

export function gradeBatch({ picking, fixation, rolling, roasting }) {
  const metrics = [picking, fixation, rolling, roasting]
  if (!metrics.every(value => Number.isFinite(value) && value >= 0 && value <= 100)) {
    throw new RangeError('Four stage scores from 0 to 100 are required')
  }
  const total = Math.round(picking * .22 + fixation * .28 + rolling * .23 + roasting * .27)
  const weakest = Math.min(...metrics)
  const grade = total >= 88 && weakest >= 75 ? '特级'
    : total >= 76 && weakest >= 60 ? '一级'
      : total >= 62 && weakest >= 45 ? '二级' : null
  return { total, grade, metrics: { picking, fixation, rolling, roasting } }
}
