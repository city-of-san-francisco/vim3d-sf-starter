import React, { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Command } from 'cmdk';
import {
  createCommandRegistry,
  formatKeyBinding,
  kbd,
  matchKeyBinding,
  useCommandExecution,
  useCommandRegistry,
} from '@constructive-io/command-palette';
import { DRIVE_CAMERAS } from './game-camera.mjs';
import {
  createDataSfAddressProvider,
  looksLikeAddressQuery,
  searchTeleportProviders,
  SF_NEIGHBORHOODS,
} from './teleport.mjs';

const PALETTE_SHORTCUT = kbd('k', 'mod');

const TIME_PRESET_COMMANDS = [
  { id: 'sunrise', label: 'Sunrise', description: 'Jump to local sunrise', keywords: ['dawn', 'morning'] },
  { id: 'noon', label: 'Noon', description: 'Jump to solar noon', keywords: ['day', 'midday'] },
  { id: 'sunset', label: 'Sunset', description: 'Jump to local sunset', keywords: ['dusk', 'evening', 'golden hour'] },
  { id: 'night', label: 'Night', description: 'Jump to solar midnight under the stars', keywords: ['midnight', 'stars', 'dark'] },
];

export function paletteShortcutLabel() {
  return formatKeyBinding(PALETTE_SHORTCUT).join(formatKeyBinding(PALETTE_SHORTCUT)[0] === '⌘' ? '' : '+');
}

function ShortcutBadges({ binding }) {
  const parts = formatKeyBinding(binding);
  return (
    <span className="cp-shortcut" aria-hidden="true">
      {parts.map((part, index) => (
        <kbd key={`${part}-${index}`}>{part}</kbd>
      ))}
    </span>
  );
}

export function buildGameCommandRegistry({ city, timeOfDay = false, onTeleport, onAction }) {
  const groups = [
    ...(city
      ? [
          { id: 'addresses', label: 'San Francisco Addresses', priority: 1 },
          { id: 'neighborhoods', label: 'SF Neighborhoods', priority: 2 },
        ]
      : []),
    { id: 'actions', label: 'Drive & Camera', priority: 3 },
    ...(timeOfDay ? [{ id: 'time', label: 'Time of Day', priority: 4 }] : []),
  ];

  const neighborhoodCommands = city
    ? SF_NEIGHBORHOODS.map((destination, index) => ({
        id: `teleport:${destination.id}`,
        label: destination.label,
        description: destination.description,
        type: 'action',
        group: 'neighborhoods',
        keywords: [destination.label, destination.description, ...(destination.keywords ?? [])],
        priority: index,
        onSelect: () => onTeleport?.(destination),
      }))
    : [];

  const actionCommands = [
    {
      id: 'action:reset-car',
      label: 'Reset car to spawn',
      description: 'Return to the starting point and clear trail',
      type: 'action',
      group: 'actions',
      keywords: ['spawn', 'start', 'restart'],
      shortcut: kbd('r'),
      priority: 1,
      onSelect: () => onAction?.('reset-car'),
    },
    {
      id: 'action:toggle-mode',
      label: 'Switch Driving / Free Fly',
      description: 'Toggle between the Coastal Convertible and Free Fly camera',
      type: 'action',
      group: 'actions',
      keywords: ['fly', 'drive', 'mode', 'convertible'],
      priority: 2,
      onSelect: () => onAction?.('toggle-mode'),
    },
    {
      id: 'action:reset-tuning',
      label: 'Reset steering & HUD defaults',
      description: 'Restore default low-pass steering filter and speed tuning',
      type: 'action',
      group: 'actions',
      keywords: ['steering', 'filter', 'defaults', 'hud', 'tuning'],
      priority: 3,
      onSelect: () => onAction?.('reset-tuning'),
    },
    {
      id: 'action:toggle-headlights',
      label: 'Toggle headlights',
      description: 'Switch the headlights and tail lights on or off',
      type: 'action',
      group: 'actions',
      keywords: ['lights', 'headlights', 'beam', 'night'],
      shortcut: kbd('l'),
      priority: 4,
      onSelect: () => onAction?.('toggle-car-light', 'headlights'),
    },
    {
      id: 'action:toggle-interior-light',
      label: 'Toggle interior light',
      description: 'Switch the cabin light on or off',
      type: 'action',
      group: 'actions',
      keywords: ['lights', 'interior', 'cabin', 'dome'],
      shortcut: kbd('i'),
      priority: 5,
      onSelect: () => onAction?.('toggle-car-light', 'interior'),
    },
    {
      id: 'action:toggle-lasers',
      label: 'Toggle Illuminate lasers',
      description: 'Fire the 7×2 Wave Grid laser rack on the Illuminate Sprinter',
      type: 'action',
      group: 'actions',
      keywords: ['lasers', 'illuminate', 'wavegrid', 'sprinter', 'van', 'rack'],
      shortcut: kbd('x'),
      priority: 6,
      onSelect: () => onAction?.('toggle-lasers'),
    },
    ...DRIVE_CAMERAS.map((cam, index) => ({
      id: `camera:${cam.id}`,
      label: `Camera: ${cam.label}`,
      description: cam.description ?? 'Switch vehicle camera',
      type: 'action',
      group: 'actions',
      keywords: ['camera', 'view', cam.label.toLowerCase(), cam.id],
      shortcut: kbd(String(index + 1)),
      priority: 10 + index,
      onSelect: () => onAction?.('select-camera', cam.id),
    })),
  ];

  const timeCommands = timeOfDay
    ? [
        ...TIME_PRESET_COMMANDS.map(({ id, label, description, keywords }, index) => ({
          id: `time:${id}`,
          label: `Time: ${label}`,
          description,
          type: 'action',
          group: 'time',
          keywords: ['time', 'sky', 'sun', ...keywords],
          priority: index,
          onSelect: () => onAction?.('time-preset', id),
        })),
        {
          id: 'time:toggle-cycle',
          label: 'Play / pause day-night cycle',
          description: 'Run the sun through sunrise, sunset and starry night',
          type: 'action',
          group: 'time',
          keywords: ['time', 'cycle', 'timelapse', 'day', 'night'],
          priority: TIME_PRESET_COMMANDS.length,
          onSelect: () => onAction?.('toggle-time-cycle'),
        },
      ]
    : [];

  return createCommandRegistry({
    groups,
    commands: [...neighborhoodCommands, ...actionCommands, ...timeCommands],
  });
}

function GameCommandPalette({ registry, city, addressProviders, onTeleport, onOpenChange, controllerRef }) {
  const [open, setOpenState] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedValue, setSelectedValue] = useState('');
  const [searchingAddresses, setSearchingAddresses] = useState(false);
  const openRef = useRef(open);
  openRef.current = open;
  const dynamicIdsRef = useRef([]);

  const setOpen = useCallback(
    next => {
      setOpenState(next);
      onOpenChange?.(next);
      if (!next) {
        setSearch('');
        setSelectedValue('');
      }
    },
    [onOpenChange],
  );

  useEffect(() => {
    controllerRef.current = {
      open: () => setOpen(true),
      close: () => setOpen(false),
      toggle: () => setOpen(!openRef.current),
      isOpen: () => openRef.current,
    };
  }, [controllerRef, setOpen]);

  useEffect(() => {
    function handleKeyDown(event) {
      if (matchKeyBinding(event, PALETTE_SHORTCUT)) {
        event.preventDefault();
        event.stopPropagation();
        setOpen(!openRef.current);
      } else if (openRef.current && event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [setOpen]);

  useEffect(() => {
    const clearDynamic = () => {
      for (const id of dynamicIdsRef.current) registry.unregisterCommand(id);
      dynamicIdsRef.current = [];
    };

    if (!open || !city || !addressProviders.length || !looksLikeAddressQuery(search)) {
      clearDynamic();
      setSearchingAddresses(false);
      return;
    }

    const controller = new AbortController();
    setSearchingAddresses(true);
    const timer = setTimeout(async () => {
      try {
        const results = await searchTeleportProviders(addressProviders, search, controller.signal);
        if (controller.signal.aborted) return;
        clearDynamic();
        const ids = [];
        for (const [index, destination] of results.entries()) {
          const cmd = {
            id: destination.id,
            label: destination.label,
            description: destination.description,
            type: 'action',
            group: 'addresses',
            keywords: [destination.label, search.trim(), ...(destination.keywords ?? [])],
            priority: index,
            onSelect: () => onTeleport?.(destination),
          };
          registry.registerCommand(cmd);
          ids.push(cmd.id);
        }
        dynamicIdsRef.current = ids;
        if (ids.length > 0) setSelectedValue(ids[0]);
      } finally {
        if (!controller.signal.aborted) setSearchingAddresses(false);
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, city, addressProviders, search, registry, onTeleport]);

  const { commands, groups } = useCommandRegistry(registry);
  const { execute } = useCommandExecution();

  const groupedItems = useMemo(() => {
    return [...groups]
      .sort((a, b) => a.priority - b.priority)
      .map(group => ({
        id: group.id,
        label: group.label,
        commands: commands
          .filter(cmd => cmd.group === group.id && !cmd.hidden)
          .sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99)),
      }))
      .filter(group => group.commands.length > 0);
  }, [commands, groups]);

  const handleSelect = useCallback(
    async cmd => {
      if (cmd.disabled) return;
      setOpen(false);
      await execute(cmd);
    },
    [execute, setOpen],
  );

  if (!open) return null;

  return (
    <div
      className="cp-backdrop"
      role="presentation"
      onMouseDown={event => {
        if (event.target === event.currentTarget) setOpen(false);
      }}
    >
      <div className="cp-dialog" role="dialog" aria-modal="true" aria-label="Teleport and commands">
        <Command label="Teleport and commands" loop value={selectedValue} onValueChange={setSelectedValue}>
          <div className="cp-input-row">
            <span className="cp-search-glyph" aria-hidden="true">⌘</span>
            <Command.Input
              autoFocus
              className="cp-input"
              value={search}
              onValueChange={setSearch}
              placeholder={
                city
                  ? 'Teleport to SF neighborhood or address (e.g. Mission, 555 California)…'
                  : 'Type a command…'
              }
            />
            {searchingAddresses && <span className="cp-status">Searching…</span>}
          </div>
          <Command.List className="cp-list">
            <Command.Empty className="cp-empty">
              {searchingAddresses
                ? 'Searching San Francisco addresses…'
                : city
                  ? 'No matching neighborhoods or addresses'
                  : 'No matching commands'}
            </Command.Empty>
            {groupedItems.map((group, index) => (
              <Fragment key={group.id}>
                <Command.Group heading={group.label} className="cp-group">
                  {group.commands.map(cmd => (
                    <Command.Item
                      key={cmd.id}
                      value={cmd.id}
                      keywords={[cmd.label, cmd.description ?? '', ...(cmd.keywords ?? [])]}
                      disabled={cmd.disabled}
                      className="cp-item"
                      onSelect={() => handleSelect(cmd)}
                    >
                      <div className="cp-item-text">
                        <span className="cp-item-label">{cmd.label}</span>
                        {cmd.description && <span className="cp-item-desc">{cmd.description}</span>}
                      </div>
                      {cmd.shortcut && <ShortcutBadges binding={cmd.shortcut} />}
                    </Command.Item>
                  ))}
                </Command.Group>
                {index < groupedItems.length - 1 && <Command.Separator className="cp-sep" />}
              </Fragment>
            ))}
          </Command.List>
          <div className="cp-footer">
            <span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span>
            <span><kbd>↵</kbd> Teleport / Run</span>
            <span><kbd>Esc</kbd> Close</span>
            {city && <span className="cp-footer-tip">SF addresses via DataSF EAS</span>}
          </div>
        </Command>
      </div>
    </div>
  );
}

export function mountGamePalette(container, {
  city = false,
  timeOfDay = false,
  onTeleport,
  onAction,
  onOpenChange,
  addressProviders = city ? [createDataSfAddressProvider()] : [],
}) {
  const registry = buildGameCommandRegistry({ city, timeOfDay, onTeleport, onAction });
  const controllerRef = {
    current: { open: () => {}, close: () => {}, toggle: () => {}, isOpen: () => false },
  };
  const root = createRoot(container);
  root.render(
    <GameCommandPalette
      registry={registry}
      city={city}
      addressProviders={addressProviders}
      onTeleport={onTeleport}
      onAction={onAction}
      onOpenChange={onOpenChange}
      controllerRef={controllerRef}
    />,
  );
  return {
    registry,
    open: () => controllerRef.current.open(),
    close: () => controllerRef.current.close(),
    toggle: () => controllerRef.current.toggle(),
    isOpen: () => controllerRef.current.isOpen(),
    dispose: () => root.unmount(),
  };
}
