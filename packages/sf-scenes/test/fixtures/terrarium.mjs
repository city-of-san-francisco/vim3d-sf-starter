import { crc32, deflateSync } from 'node:zlib';

export function terrariumTile(sample) {
  function chunk(type, data) {
    const block = Buffer.alloc(12 + data.length);
    block.writeUInt32BE(data.length);
    block.write(type, 4);
    data.copy(block, 8);
    block.writeUInt32BE(crc32(block.subarray(4, -4)), block.length - 4);
    return block;
  }
  const header = Buffer.from([0, 0, 1, 0, 0, 0, 1, 0, 8, 2, 0, 0, 0]);
  const scanlines = Buffer.alloc(256 * 769);
  for (let row = 0; row < 256; row++) {
    for (let col = 0; col < 256; col++) {
      const encoded = (32768 + sample(col, row)) * 256;
      scanlines.writeUIntBE(encoded, row * 769 + 1 + col * 3, 3);
    }
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(scanlines)), chunk('IEND', Buffer.alloc(0))]);
}
