export const fps = 30;
export const frameCount = 120;
export const echoFrames = { near: 6, far: 12 };

const beat = 0.5;
const duration = frameCount / fps;
const wrap = (time, period) => ((time % period) + period) % period;
const pulse = (phase, attack, decay) => Math.min(phase / attack, 1) * Math.exp(-Math.max(0, phase - attack) / decay);

function voices(time) {
  return {
    bass: pulse(wrap(time + 0.013, beat), 0.013, 0.098),
    mid: pulse(wrap(time + 0.012 - beat / 2, beat), 0.012, 0.078),
    high: 0.65 * pulse(wrap(time + 0.008 - beat / 4, beat / 2), 0.008, 0.039),
  };
}

export function audioAtFrame(frame) {
  const time = frame / fps;
  const spectrum = voices(time);
  const level = Math.min(1, 0.72 * spectrum.bass + 0.61 * spectrum.mid + 0.35 * spectrum.high);
  return {
    '/audio/spectrum': spectrum,
    '/audio/level': { rms: level },
    '/audio/echo-near': { bass: voices((frame - echoFrames.near) / fps).bass },
    '/audio/echo-far': { bass: voices((frame - echoFrames.far) / fps).bass },
  };
}

export function audibleScoreTime({ currentTime, outputLatency, baseLatency }, startedAt, offset) {
  const latency = Math.max(0, (outputLatency ?? 0) + (baseLatency ?? 0));
  return offset + Math.max(0, currentTime - startedAt - latency);
}

export function createBackingLoop(context) {
  const buffer = context.createBuffer(1, context.sampleRate * duration, context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    const time = i / context.sampleRate;
    const { bass, mid, high } = voices(time);
    const note = [110, 130.75, 98, 146.75][Math.floor(time) % 4];
    const sine = frequency => Math.sin(2 * Math.PI * time * frequency);
    samples[i] = 0.30 * bass * sine(56) + 0.14 * mid * (sine(note) + 0.35 * sine(note * 3))
      + 0.06 * high * (sine(2337) + sine(3178) + sine(4933));
  }
  return buffer;
}
