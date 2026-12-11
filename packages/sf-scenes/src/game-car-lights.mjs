import { CAR_LIGHT_MODES, carLightLevels } from './vehicles/car-lights.mjs';

const KINDS = [
  { id: 'headlights', label: 'Headlights', key: 'KeyL', hint: 'L' },
  { id: 'interior', label: 'Interior', key: 'KeyI', hint: 'I' },
];

export function attachCarLights(container, car, { onChange, signal } = {}) {
  const modes = { headlights: 'auto', interior: 'auto' };
  const selects = new Map(), states = new Map();
  let daylight = 1;
  container.replaceChildren();
  for (const { id, label, hint } of KINDS) {
    const caption = Object.assign(document.createElement('label'), { htmlFor: `car-${id}`, textContent: label });
    const select = Object.assign(document.createElement('select'), { id: `car-${id}`, title: `${label} (${hint} toggles)` });
    for (const mode of CAR_LIGHT_MODES) select.add(new Option(mode[0].toUpperCase() + mode.slice(1), mode));
    const state = Object.assign(document.createElement('span'), { className: 'car-light-state' });
    select.addEventListener('change', () => {
      setMode(id, select.value);
      select.blur();
    }, { signal });
    selects.set(id, select);
    states.set(id, state);
    container.append(caption, select, state, ' ');
  }

  const levels = () => carLightLevels(modes, daylight);
  function apply() {
    const current = levels();
    car.setLights(current);
    for (const { id } of KINDS) {
      selects.get(id).value = modes[id];
      states.get(id).textContent = current[id] ? 'on' : 'off';
      states.get(id).dataset.on = String(current[id]);
    }
    return current;
  }
  function setMode(id, mode) {
    if (!(id in modes)) throw new Error(`Unknown car light: ${id}`);
    modes[id] = mode;
    apply();
    onChange?.();
  }
  function toggle(id) {
    setMode(id, levels()[id] ? 'off' : 'on');
  }

  addEventListener('keydown', event => {
    if (container.hidden || event.repeat || event.metaKey || event.ctrlKey || event.altKey
      || event.target.closest?.('select, button, input, textarea')) return;
    const kind = KINDS.find(({ key }) => key === event.code);
    if (!kind) return;
    event.preventDefault();
    toggle(kind.id);
  }, { signal });
  apply();

  return {
    get modes() { return { ...modes }; },
    get levels() { return levels(); },
    setDaylight(value) {
      daylight = value;
      apply();
    },
    setMode,
    toggle,
  };
}
