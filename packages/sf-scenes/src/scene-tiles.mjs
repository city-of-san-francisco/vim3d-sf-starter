const marker = '\n# Begin generated live tile bindings\n';

export function withLiveTiles(text, commands) {
  return commands.length ? text + marker + commands.join('\n') + '\n' : text;
}

export function withoutLiveTiles(text) {
  return text.split(marker, 1)[0];
}
