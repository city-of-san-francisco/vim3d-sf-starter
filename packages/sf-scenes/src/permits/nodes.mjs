import { buildPointColumns } from '../point-columns.mjs';

const permitColors = new Map([
  ['filed', '#f4cc79'],
  ['approved', '#f4cc79'],
  ['issued', '#ff983b'],
  ['complete', '#f46141'],
]);

const housingColors = new Map([
  ['Pre-Construction', '#9bedee'],
  ['Building Rehabilitation (Pre-Construction)', '#9bedee'],
  ['Construction', '#26d9c3'],
  ['Building Rehabilitation (Construction)', '#26d9c3'],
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
    return { radius: 9, sides: 4, height: 16 + 4 * Math.sqrt(units), color, emission: 0.32 };
  });
}

export function buildAffordableColumns(dataset, frame, buildings) {
  return buildPointColumns(dataset, frame, buildings, 'housing', ({ mohcd_affordable_units, project_status }) => {
    const units = Number(mohcd_affordable_units);
    if (!Number.isFinite(units) || units <= 0) return;
    return { radius: 15, sides: 6, height: 22 + 6 * Math.sqrt(units),
      color: housingColors.get(project_status) ?? '#acb9d3', emission: 0.48 };
  });
}
