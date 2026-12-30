import { bytesToBits } from "./protocol.js";
import { OpticalDecoder } from "./receiver.js";

const delay = (duration) => new Promise((resolve) => globalThis.setTimeout(resolve, duration));

export async function transmitSimulation(frame, { onBit, signal } = {}) {
  const bits = bytesToBits(frame);
  let timestamp = 1000;
  let result;
  const receiver = new OpticalDecoder({
    onMessage: (decoded) => { result = decoded; },
  });
  receiver.calibrate(Array(20).fill(30));

  for (let index = 0; index < bits.length; index += 1) {
    if (signal?.aborted) throw new DOMException("Transmission stopped.", "AbortError");
    const bit = Number(bits[index]);
    onBit?.({ index, total: bits.length, bit });
    for (let sample = 0; sample < 6; sample += 1) {
      receiver.push(bit ? 130 : 30, timestamp);
      timestamp += 40;
      await delay(4);
    }
  }
  if (!result) throw new Error("The simulated receiver could not synchronize to the frame.");
  return result;
}
