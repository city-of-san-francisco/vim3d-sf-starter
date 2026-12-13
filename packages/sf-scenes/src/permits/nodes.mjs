import { buildPointColumns } from '../point-columns.mjs';

const permitColors = new Map([
  ['filed', '#f3bd43'],
  ['approved', '#f3bd43'],
  ['issued', '#fc812a'],
  ['complete', '#fc5149'],
]);

const housingColors = new Map([
  ['Pre-Construction', '#58caff'],
  ['Building Rehabilitation (Pre-Construction)', '#58caff'],
  ['Construction', '#12e6b5'],
  ['Building Rehabilitation (Construction)', '#12e6b5'],
]);

export function buildPermitColumns(dataset, frame, buildings) {
  const lots = new Set();
  return buildPointColumns(dataset, frame, buildings, 'permit', ({ block, lot, status, proposed_units, existing_units }) => {
    const units = Number(proposed_units) - Number(existing_units ?? 0);
    const color = permitColors.get(status);
    if (!color || !Number.isFinite(units) || units < 3) return;
    if (block && lot) {
      const key = `${block}/${lot}`;
      if (lots.has(key)) return;
      lots.add(key);
    }
    return { radius: 12 + 0.45 * Math.sqrt(units), sides: 4, height: 24 + 6 * Math.sqrt(units),
      color, emission: 0.62, pedestal: { width: 1.45, height: 2.5 } };
  });
}

export function buildAffordableColumns(dataset, frame, buildings) {
  return buildPointColumns(dataset, frame, buildings, 'housing', ({ mohcd_affordable_units, project_status }) => {
    const units = Number(mohcd_affordable_units);
    if (!Number.isFinite(units) || units <= 0) return;
    return { radius: 17 + 0.45 * Math.sqrt(units), sides: 6, height: 28 + 8 * Math.sqrt(units),
      color: housingColors.get(project_status) ?? '#acb9d3', emission: 0.74, pedestal: { width: 1.4, height: 3 } };
  });
}
