// Radiance RGBE (.hdr) pictures, the format `world environment hdr` reads in Three.js and Blender.

function rgbe(r, g, b, out, o) {
  const m = Math.max(r, g, b);
  if (!(m > 1e-32)) {
    out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 0;
    return;
  }
  const e = Math.floor(Math.log2(m)) + 1, scale = 256 / 2 ** e;
  out[o] = Math.min(255, Math.floor(r * scale));
  out[o + 1] = Math.min(255, Math.floor(g * scale));
  out[o + 2] = Math.min(255, Math.floor(b * scale));
  out[o + 3] = e + 128;
}

/** One channel of a scanline, run-length encoded: runs of four or more equal bytes, literal stretches between. */
function encodeChannel(bytes, out) {
  let i = 0;
  while (i < bytes.length) {
    let run = 1;
    while (i + run < bytes.length && run < 127 && bytes[i + run] === bytes[i]) run++;
    if (run >= 4) {
      out.push(128 + run, bytes[i]);
      i += run;
      continue;
    }
    let start = i, count = 0;
    while (i < bytes.length && count < 128) {
      let ahead = 1;
      while (i + ahead < bytes.length && ahead < 4 && bytes[i + ahead] === bytes[i]) ahead++;
      if (ahead >= 4) break;
      i++;
      count++;
    }
    out.push(count, ...bytes.subarray(start, start + count));
  }
}

/** Encodes linear RGB (`width * height * 3` floats, top row first) as a run-length encoded Radiance picture. */
export function encodeHdr(width, height, rgb) {
  if (width < 8 || width > 0x7fff) throw new Error('A run-length encoded .hdr picture is 8 to 32767 pixels wide');
  const header = Buffer.from(`#?RADIANCE\n# Written by the golden-hour sky\nFORMAT=32-bit_rle_rgbe\n\n-Y ${height} +X ${width}\n`, 'ascii');
  const parts = [header], pixel = new Uint8Array(width * 4), channel = new Uint8Array(width);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 3;
      rgbe(rgb[i], rgb[i + 1], rgb[i + 2], pixel, x * 4);
    }
    const line = [2, 2, width >> 8, width & 255];
    for (let c = 0; c < 4; c++) {
      for (let x = 0; x < width; x++) channel[x] = pixel[x * 4 + c];
      encodeChannel(channel, line);
    }
    parts.push(Buffer.from(line));
  }
  return Buffer.concat(parts);
}
