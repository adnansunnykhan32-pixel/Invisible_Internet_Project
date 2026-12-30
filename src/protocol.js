export const BIT_DURATION_MS = 240;
export const MAX_PAYLOAD_BYTES = 64;
export const PREAMBLE = Object.freeze([0xd5, 0xaa, 0xd5]);

export function crc8(bytes) {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x80 ? ((crc << 1) ^ 0x07) & 0xff : (crc << 1) & 0xff;
    }
  }
  return crc;
}

export function encodeMessage(message) {
  const payload = new TextEncoder().encode(message);
  if (payload.length === 0) throw new RangeError("Enter a message before transmitting.");
  if (payload.length > MAX_PAYLOAD_BYTES) {
    throw new RangeError(`Messages are limited to ${MAX_PAYLOAD_BYTES} UTF-8 bytes.`);
  }
  const body = Uint8Array.from([...PREAMBLE, payload.length, ...payload]);
  return Uint8Array.from([...body, crc8(body)]);
}

export function bytesToBits(bytes) {
  return Array.from(bytes, (byte) => byte.toString(2).padStart(8, "0")).join("");
}

export function bitsToBytes(bits) {
  if (bits.length % 8 !== 0) throw new RangeError("Frame bits must be a whole number of bytes.");
  const bytes = new Uint8Array(bits.length / 8);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(bits.slice(i * 8, i * 8 + 8), 2);
  }
  return bytes;
}

export function decodeFrame(bytes) {
  if (bytes.length < PREAMBLE.length + 2) throw new Error("Frame is too short.");
  if (!PREAMBLE.every((byte, index) => bytes[index] === byte)) {
    throw new Error("Preamble not found.");
  }
  const length = bytes[PREAMBLE.length];
  if (length === 0 || length > MAX_PAYLOAD_BYTES) throw new Error("Invalid message length.");
  if (bytes.length !== PREAMBLE.length + 1 + length + 1) throw new Error("Frame length does not match.");
  const expected = crc8(bytes.slice(0, -1));
  if (bytes.at(-1) !== expected) throw new Error("Checksum mismatch — try again with a steadier signal.");
  const payload = bytes.slice(PREAMBLE.length + 1, -1);
  return { message: new TextDecoder("utf-8", { fatal: true }).decode(payload), checksum: expected };
}

export function formatFrame(bytes) {
  return Array.from(bytes, (byte) => byte.toString(2).padStart(8, "0")).join(" ");
}
