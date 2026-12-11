import {
  MINUTES_PER_DAY, TIME_CYCLE_SPEEDS, formatClock, parseClock, sunEvents, timeOfDayWorld, timePresets, zonedEpoch,
  zonedParts,
} from './time-of-day.mjs';

const STEP_MINUTES = 15;

function element(tag, props = {}, children = []) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function initialEpoch(world, time, timeZone) {
  const epoch = world.datetime ? Date.parse(world.datetime) : Date.now();
  const minutes = time === undefined ? undefined : parseClock(time);
  return minutes === undefined ? epoch : zonedEpoch(zonedParts(epoch, timeZone).date, minutes, timeZone);
}

export function attachTimeOfDay(container, player, scene, { time, onDaylight, signal } = {}) {
  const settings = scene.world;
  if (!settings?.origin) {
    container.hidden = true;
    return undefined;
  }
  const timeZone = settings.timezone ?? 'America/Los_Angeles';
  const { world: sky, scene: three } = player.adapter;
  let epoch = initialEpoch(settings, time, timeZone);
  let speed = TIME_CYCLE_SPEEDS[0];
  let resumeSpeed = TIME_CYCLE_SPEEDS.find(({ id }) => id === 'fast');
  let lastDaylight, dirty = true, redraw, cycle, lastTick, events, eventsDate;

  const clock = element('output', { id: 'time-clock', htmlFor: 'time-slider' });
  const date = element('input', { id: 'time-date', type: 'date', title: 'Date' });
  const slider = element('input', {
    id: 'time-slider', type: 'range', min: '0', max: String(MINUTES_PER_DAY - 1), step: '1',
    title: `Time of day (${'['} / ${']'} steps ${STEP_MINUTES} min)`,
  });
  const presetButtons = element('div', { className: 'time-presets' });
  const speedSelect = element('select', { id: 'time-speed', title: 'Day/night cycle speed' },
    TIME_CYCLE_SPEEDS.map(({ id, label }) => element('option', { value: id, textContent: label })));
  const sunTimes = element('p', { className: 'time-sun' });
  container.replaceChildren(
    element('div', { className: 'time-header' }, [element('label', { htmlFor: 'time-slider', textContent: 'Time' }), clock, date]),
    slider,
    element('div', { className: 'time-actions' }, [presetButtons, speedSelect]),
    sunTimes,
  );
  container.hidden = false;

  const local = () => zonedParts(epoch, timeZone);
  function dayEvents(day) {
    if (eventsDate !== day) {
      events = sunEvents(day, settings.origin, timeZone);
      eventsDate = day;
      presetButtons.replaceChildren(...timePresets(events).map(({ id, label, minutes }) => element('button', {
        type: 'button', textContent: label, title: `${label} · ${formatClock(minutes)}`,
        onclick: event => {
          setPreset(id);
          event.currentTarget.blur();
        },
      })));
      const sunrise = events.sunrise === undefined ? '—' : formatClock(events.sunrise);
      const sunset = events.sunset === undefined ? '—' : formatClock(events.sunset);
      sunTimes.textContent = `Sunrise ${sunrise} · Sunset ${sunset}`;
    }
    return events;
  }
  function sync() {
    const { date: day, minutes } = local();
    dayEvents(day);
    clock.value = formatClock(minutes);
    if (document.activeElement !== slider) slider.value = String(Math.floor(minutes));
    if (document.activeElement !== date) date.value = day;
  }
  function apply() {
    const snapshot = timeOfDayWorld(settings, epoch);
    if (!sky.group.parent) three.add(sky.group);
    sky.apply(snapshot);
    sky.applyEnvironment(three, snapshot);
    if (snapshot.daylight !== lastDaylight) {
      lastDaylight = snapshot.daylight;
      onDaylight?.(snapshot.daylight);
    }
  }
  function changed() {
    dirty = true;
    sync();
    redraw ??= requestAnimationFrame(() => {
      redraw = undefined;
      if (dirty) player.redraw();
    });
  }
  function setLocal(day, minutes) {
    epoch = zonedEpoch(day, Math.min(Math.max(minutes, 0), MINUTES_PER_DAY - 1e-3), timeZone);
    changed();
  }
  function setPreset(id) {
    const { date: day } = local();
    const preset = timePresets(dayEvents(day)).find(entry => entry.id === id);
    if (preset) setLocal(day, preset.minutes);
  }
  function step(minutes) {
    epoch += minutes * 60_000;
    changed();
  }
  function tick(now) {
    if (lastTick !== undefined && !document.hidden) epoch += Math.min(now - lastTick, 1000) * speed.minutesPerSecond * 60;
    lastTick = now;
    changed();
    cycle = requestAnimationFrame(tick);
  }
  function setSpeed(id) {
    speed = TIME_CYCLE_SPEEDS.find(entry => entry.id === id) ?? TIME_CYCLE_SPEEDS[0];
    speedSelect.value = speed.id;
    if (speed.minutesPerSecond) resumeSpeed = speed;
    if (cycle !== undefined) cancelAnimationFrame(cycle);
    cycle = lastTick = undefined;
    if (speed.minutesPerSecond) cycle = requestAnimationFrame(tick);
  }

  slider.addEventListener('input', () => setLocal(local().date, Number(slider.value)), { signal });
  slider.addEventListener('change', () => slider.blur(), { signal });
  date.addEventListener('change', () => {
    if (date.value) setLocal(date.value, local().minutes);
    date.blur();
  }, { signal });
  speedSelect.addEventListener('change', () => {
    setSpeed(speedSelect.value);
    speedSelect.blur();
  }, { signal });
  addEventListener('keydown', event => {
    if (event.repeat && event.code !== 'BracketLeft' && event.code !== 'BracketRight') return;
    if (event.metaKey || event.ctrlKey || event.altKey || event.target instanceof HTMLInputElement
      || event.target instanceof HTMLSelectElement || event.target instanceof HTMLTextAreaElement) return;
    if (event.code === 'BracketLeft') step(-STEP_MINUTES);
    else if (event.code === 'BracketRight') step(STEP_MINUTES);
    else return;
    event.preventDefault();
  }, { signal });
  const detachHook = player.addRenderHook({ beforeRender() {
    dirty = false;
    apply();
  } });
  signal?.addEventListener('abort', () => {
    if (cycle !== undefined) cancelAnimationFrame(cycle);
    if (redraw !== undefined) cancelAnimationFrame(redraw);
    detachHook?.();
  }, { once: true });
  sync();
  apply();

  return {
    get epochMs() { return epoch; },
    get daylight() { return lastDaylight; },
    setPreset,
    setSpeed,
    step,
    toggleCycle() { setSpeed(speed.minutesPerSecond ? 'paused' : resumeSpeed.id); },
  };
}
