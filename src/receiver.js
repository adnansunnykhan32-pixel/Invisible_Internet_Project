import { BIT_DURATION_MS, MAX_PAYLOAD_BYTES, PREAMBLE, crc8 } from "./protocol.js";

const FRAME_HEADER_BYTES = PREAMBLE.length + 1;
const MAX_FRAME_BITS = (FRAME_HEADER_BYTES + MAX_PAYLOAD_BYTES + 1) * 8;

export class OpticalDecoder {
  constructor({ onStatus = () => {}, onMessage = () => {}, onSignal = () => {} } = {}) {
    this.onStatus = onStatus;
    this.onMessage = onMessage;
    this.onSignal = onSignal;
    this.baseline = null;
    this.noise = 0;
    this.lastLevel = null;
    this.lastSampleAt = 0;
    this.nextBitAt = 0;
    this.lastDecodedBit = 0;
    this.receiving = false;
    this.bits = "";
    this.bytes = [];
  }

  calibrate(samples) {
    if (samples.length < 10) throw new Error("Keep the camera steady and wait for a moment before calibrating.");
    const sorted = [...samples].sort((a, b) => a - b);
    this.baseline = sorted[Math.floor(sorted.length / 2)];
    this.noise = sorted[Math.floor(sorted.length * 0.85)] - sorted[Math.floor(sorted.length * 0.15)];
    this.lastLevel = this.baseline;
    this.onStatus({ state: "calibrated", message: "Calibrated — turn on the transmitter." });
    return this.baseline;
  }

  push(level, timestamp = performance.now()) {
    this.lastSampleAt = timestamp;
    this.onSignal({ level, baseline: this.baseline, receiving: this.receiving });
    if (this.baseline === null) {
      this.baseline = level;
      this.lastLevel = level;
      return;
    }

    if (!this.receiving) {
      const idleThreshold = this.baseline + Math.max(19, this.noise * 2.8);
      if (level >= idleThreshold && (this.lastLevel ?? level) < idleThreshold) {
        this.receiving = true;
        this.bits = "1";
        this.lastDecodedBit = 1;
        this.nextBitAt = timestamp + BIT_DURATION_MS;
        this.onStatus({ state: "receiving", message: "Preamble detected — receiving bits." });
      } else {
        this.baseline += (level - this.baseline) * 0.018;
      }
    } else {
      if (timestamp >= this.nextBitAt) {
        const onThreshold = this.baseline + Math.max(19, this.noise * 2.8);
        const offThreshold = this.baseline + Math.max(12, this.noise * 1.5);
        const bit = level >= (this.lastDecodedBit ? offThreshold : onThreshold) ? 1 : 0;
        this.bits += bit;
        this.lastDecodedBit = bit;
        this.nextBitAt += BIT_DURATION_MS;
        this.consumeBits();
      }
      if (this.bits.length > MAX_FRAME_BITS) this.reset("Frame exceeded the maximum length.");
    }
    this.lastLevel = level;
  }

  consumeBits() {
    while (this.bits.length >= 8) {
      const byte = Number.parseInt(this.bits.slice(0, 8), 2);
      this.bits = this.bits.slice(8);
      this.bytes.push(byte);
      if (this.bytes.length <= PREAMBLE.length) {
        if (byte !== PREAMBLE[this.bytes.length - 1]) {
          this.reset("Preamble not found — keep the LED in the selected region.");
          return;
        }
      } else if (this.bytes.length === FRAME_HEADER_BYTES) {
        const length = this.bytes.at(-1);
        if (length < 1 || length > MAX_PAYLOAD_BYTES) {
          this.reset("Received an invalid frame length.");
          return;
        }
        this.expectedBytes = FRAME_HEADER_BYTES + length + 1;
      }
      if (this.expectedBytes && this.bytes.length === this.expectedBytes) {
        const frame = Uint8Array.from(this.bytes);
        const expectedCrc = crc8(frame.slice(0, -1));
        if (frame.at(-1) !== expectedCrc) {
          this.reset("Checksum mismatch — try again with a steadier signal.");
          return;
        }
        try {
          const message = new TextDecoder("utf-8", { fatal: true }).decode(frame.slice(FRAME_HEADER_BYTES, -1));
          this.onMessage({ message, checksum: expectedCrc });
          this.onStatus({ state: "received", message: "Message received and verified." });
          this.resetFrame();
        } catch {
          this.reset("Message was not valid UTF-8.");
        }
        return;
      }
    }
  }

  checkTimeout(timestamp = performance.now()) {
    if (this.receiving && timestamp - this.lastSampleAt > 1800) this.reset("Signal timed out — check the LED position and try again.");
  }

  reset(reason) {
    this.resetFrame();
    this.onStatus({ state: "error", message: reason });
  }

  resetFrame() {
    this.receiving = false;
    this.bits = "";
    this.bytes = [];
    this.expectedBytes = null;
    this.nextBitAt = 0;
    this.lastDecodedBit = 0;
    this.lastLevel = null;
  }
}

export async function startCamera({ video, overlay, decoder, onCameraState = () => {}, onError = () => {} }) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Camera access requires a supported browser and a secure context (HTTPS or localhost).");
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
  });
  video.srcObject = stream;
  try {
    await video.play();
  } catch (error) {
    stream.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
    throw new Error(`Could not start the camera preview: ${error.message}`);
  }
  onCameraState("live");
  const context = overlay.getContext("2d", { willReadFrequently: true });
  const roi = { x: 0.5, y: 0.5 };
  let running = true;
  const calibrationSamples = [];
  let isCalibrating = false;
  let rafId;
  let calibrationTimer = null;

  function draw() {
    if (!running) return;
    const width = video.videoWidth;
    const height = video.videoHeight;
    if (width && height) {
      overlay.width = width;
      overlay.height = height;
      context.drawImage(video, 0, 0, width, height);
      const size = Math.max(14, Math.min(width, height) * 0.045);
      const x = Math.min(width - size, Math.max(0, roi.x * width - size / 2));
      const y = Math.min(height - size, Math.max(0, roi.y * height - size / 2));
      const pixels = context.getImageData(Math.round(x), Math.round(y), Math.round(size), Math.round(size));
      let total = 0;
      for (let i = 0; i < pixels.data.length; i += 4) {
        total += 0.2126 * pixels.data[i] + 0.7152 * pixels.data[i + 1] + 0.0722 * pixels.data[i + 2];
      }
      const average = total / (pixels.data.length / 4);
      context.strokeStyle = "#a3f77b";
      context.lineWidth = Math.max(2, width / 500);
      context.strokeRect(x, y, size, size);
      if (isCalibrating) calibrationSamples.push(average);
      else decoder.push(average);
      decoder.checkTimeout();
    }
    rafId = requestAnimationFrame(draw);
  }

  function selectRegion(event) {
    const bounds = overlay.getBoundingClientRect();
    roi.x = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width));
    roi.y = Math.min(1, Math.max(0, (event.clientY - bounds.top) / bounds.height));
  }
  overlay.addEventListener("pointerdown", selectRegion);
  rafId = requestAnimationFrame(draw);
  function calibrate() {
    if (!running || isCalibrating) return;
    calibrationSamples.length = 0;
    isCalibrating = true;
    calibrationTimer = window.setTimeout(() => {
      isCalibrating = false;
      try {
        decoder.calibrate(calibrationSamples);
        calibrationSamples.length = 0;
      } catch (error) {
        decoder.onStatus({ state: "error", message: error.message });
        onError(error);
      }
    }, 2200);
  }
  return {
    calibrate,
    stop() {
      running = false;
      cancelAnimationFrame(rafId);
      if (calibrationTimer !== null) window.clearTimeout(calibrationTimer);
      overlay.removeEventListener("pointerdown", selectRegion);
      stream.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
      onCameraState("off");
    },
    get stream() { return stream; },
  };
}
