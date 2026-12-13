import { buildPointColumns } from './point-columns.mjs';

const pipelineColors = new Map([
  ['PL Filed', '#b977f4'],
  ['PL Approved', '#f56eab'],
  ['BP Filed', '#b977f4'],
  ['BP Approved', '#f56eab'],
  ['BP Issued', '#f2a333'],
  ['Construction', '#f2df45'],
]);

export function buildPipelineColumns(dataset, frame, buildings) {
  return buildPointColumns(dataset, frame, buildings, 'pipeline', ({ proposed_units, current_status }) => {
    const units = Number(proposed_units);
    if (!Number.isFinite(units) || units <= 0) return;
    return { radius: 10, sides: 6, height: 24 + 4 * Math.sqrt(units),
      color: pipelineColors.get(current_status) ?? '#e7e4f0', emission: 0.24 };
  });
}

export function build311Markers(dataset, frame, buildings) {
  return buildPointColumns(dataset, frame, buildings, '311', () => ({
    radius: 5, sides: 4, height: 20, color: '#20ddff', emission: 0.55,
  }));
}
