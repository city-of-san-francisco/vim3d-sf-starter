import { CAR_TYPES, PLAYER_CAR, carLabel } from './vehicles/car-asset.mjs';
import { LIVERY_STYLES, LIVERY_VARIANTS } from './vehicles/catalog.mjs';

export function attachCarCustomizer(anchor, asset, onChange, signal, { occupants } = {}) {
  const controls = document.createElement('p');
  function field(caption, id, tag) {
    const label = document.createElement('label');
    label.htmlFor = id;
    label.textContent = caption;
    const input = document.createElement(tag);
    input.id = id;
    controls.append(label, input, ' ');
    return input;
  }
  const type = field('Car', 'car-style', 'select');
  for (const id of CAR_TYPES) type.add(new Option(carLabel(id), id));
  const color = field('Paint', 'car-paint', 'input');
  color.type = 'color';
  color.addEventListener('keydown', event => {
    if (event.key === 'Escape') color.blur();
  }, { signal });
  const livery = field('Livery', 'car-livery', 'select');
  anchor.after(controls);

  let liveryType;
  function refresh() {
    const { archetype, palette, livery: currentLivery } = asset.model.spec;
    type.value = archetype;
    color.value = palette.paint;
    if (liveryType !== archetype) {
      livery.length = 0;
      for (const id of [...LIVERY_STYLES, ...Object.keys(LIVERY_VARIANTS[archetype] ?? {})]) {
        livery.add(new Option(id.replace('waymo', 'Waymo').replaceAll('-', ' '), id));
      }
      liveryType = archetype;
    }
    livery.value = currentLivery;
  }
  function bind(input, read) {
    input.addEventListener('change', () => {
      const model = asset.configure(read());
      refresh();
      onChange(model);
      input.blur();
    }, { signal });
  }
  bind(type, () => ({ ...(type.value === PLAYER_CAR.type ? PLAYER_CAR : { type: type.value }),
    ...(occupants !== undefined && { occupants }) }));
  bind(color, () => ({ color: color.value }));
  bind(livery, () => ({ livery: livery.value }));
  refresh();
  return { controls, refresh };
}
