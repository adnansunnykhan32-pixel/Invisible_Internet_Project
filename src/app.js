import { bytesToBits, encodeMessage, formatFrame, MAX_PAYLOAD_BYTES } from "./protocol.js";
import { transmitSimulation } from "./simulation.js";
import { OpticalDecoder, startCamera } from "./receiver.js";

const $ = (selector) => document.querySelector(selector);
const elements = {
  input: $("#message-input"),
  byteCount: $("#char-count"),
  binary: $("#binary-output"),
  error: $("#message-error"),
  senderStatus: $("#sender-status"),
  receiverStatus: $("#receiver-status"),
  transmit: $("#transmit-button"),
  progress: $("#transmit-progress"),
  progressBar: $("#transmit-bar"),
  progressPercent: $("#transmit-percent"),
  progressLabel: $("#transmit-label"),
  placeholder: $("#receive-placeholder"),
  received: $("#received-message"),
  receivedText: $("#received-text"),
  receiverCrc: $("#receiver-crc"),
  receiverLink: $("#receiver-link"),
  signalQuality: $("#signal-quality"),
  simWave: $("#sim-wave"),
  serial: $("#serial-button"),
  simulationReceiver: $("#simulation-receiver"),
  cameraReceiver: $("#camera-receiver"),
  modeDescription: $("#mode-description"),
  cameraButton: $("#camera-button"),
  calibrate: $("#calibrate-button"),
  cameraVideo: $("#camera-video"),
  cameraOverlay: $("#camera-overlay"),
  cameraPlaceholder: $("#camera-placeholder"),
  cameraState: $("#camera-state"),
  cameraSignal: $("#camera-signal"),
  cameraResult: $("#camera-result"),
  cameraResultText: $("#camera-result-text"),
  toast: $("#toast"),
};

let activeMode = "simulation";
let camera = null;
let serialPort = null;
let transmitting = false;
let toastTimer;
let decoder;

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => elements.toast.classList.remove("is-visible"), 3200);
}

function buildFrame() {
  const message = elements.input.value;
  try {
    const frame = encodeMessage(message);
    elements.error.textContent = "";
    elements.input.removeAttribute("aria-invalid");
    elements.binary.textContent = formatFrame(frame);
    const size = new TextEncoder().encode(message).length;
    elements.byteCount.textContent = `${size} / ${MAX_PAYLOAD_BYTES} bytes`;
    return frame;
  } catch (error) {
    elements.binary.textContent = "Enter a message to preview the encoded frame.";
    elements.error.textContent = error.message;
    elements.input.setAttribute("aria-invalid", "true");
    elements.byteCount.textContent = `${new TextEncoder().encode(message).length} / ${MAX_PAYLOAD_BYTES} bytes`;
    return null;
  }
}

function setStatus(element, label, state = "") {
  element.classList.toggle("status-active", state === "active");
  element.classList.toggle("status-error", state === "error");
  element.querySelector("i").textContent = "";
  element.lastChild.textContent = ` ${label}`;
}

function setReceivedMessage(message, checksum, target = "simulation") {
  if (target === "simulation") {
    elements.placeholder.hidden = true;
    elements.received.hidden = false;
    elements.receivedText.textContent = message;
    elements.receiverCrc.textContent = `CRC-8 · 0x${checksum.toString(16).padStart(2, "0").toUpperCase()} ✓`;
    elements.receiverLink.textContent = "Message verified";
    elements.receiverLink.classList.add("good-readout");
    elements.signalQuality.textContent = "SIGNAL STRONG";
  } else {
    elements.cameraResult.hidden = false;
    elements.cameraResultText.textContent = message;
    elements.receiverCrc.textContent = `CRC-8 · 0x${checksum.toString(16).padStart(2, "0").toUpperCase()} ✓`;
    elements.receiverLink.textContent = "Message verified";
    elements.receiverLink.classList.add("good-readout");
    $("#camera-signal").textContent = "SIGNAL STRONG";
  }
  setStatus(elements.receiverStatus, "RECEIVED", "active");
}

function resetSimulationResult() {
  elements.placeholder.hidden = false;
  elements.received.hidden = true;
  elements.receiverCrc.textContent = "CRC-8 · waiting";
  elements.receiverLink.textContent = "No signal yet";
  elements.receiverLink.classList.remove("good-readout");
  elements.signalQuality.textContent = "SIGNAL —";
}

function setLabBusy(busy) {
  elements.transmit.disabled = busy;
  document.querySelectorAll(".lab-tab").forEach((tab) => { tab.disabled = busy; });
}

async function runSimulation() {
  const frame = buildFrame();
  if (!frame) {
    elements.input.focus();
    return;
  }
  transmitting = true;
  setLabBusy(true);
  elements.progress.hidden = false;
  elements.progressBar.style.width = "0%";
  elements.progressPercent.textContent = "0%";
  elements.progressLabel.textContent = "Sending light pulses…";
  resetSimulationResult();
  setStatus(elements.senderStatus, "TRANSMITTING", "active");
  setStatus(elements.receiverStatus, "LISTENING");
  $("#sim-wave").classList.add("is-listening");
  $("#sim-wave").innerHTML = "";

  try {
    const result = await transmitSimulation(frame, {
      onBit: ({ index, total, bit }) => {
        const progress = Math.round(((index + 1) / total) * 100);
        elements.progressBar.style.width = `${progress}%`;
        elements.progressPercent.textContent = `${progress}%`;
        const pulse = document.createElement("i");
        pulse.className = bit ? "wave-on" : "wave-off";
        $("#sim-wave").append(pulse);
        if ($("#sim-wave").children.length > 48) $("#sim-wave").firstElementChild.remove();
        elements.signalQuality.textContent = bit ? "SIGNAL STRONG" : "SIGNAL QUIET";
      },
    });
    elements.progressLabel.textContent = "Frame verified ✓";
    setReceivedMessage(result.message, result.checksum);
    setStatus(elements.senderStatus, "SENT", "active");
  } catch (error) {
    elements.progressLabel.textContent = error.message;
    setStatus(elements.senderStatus, "ERROR", "error");
  } finally {
    transmitting = false;
    setLabBusy(false);
    $("#sim-wave").classList.remove("is-listening");
  }
}

async function connectSerial() {
  if (!("serial" in navigator)) {
    showToast("Web Serial is available in supported Chromium browsers over HTTPS or localhost.");
    return;
  }
  try {
    serialPort = await navigator.serial.requestPort();
    await serialPort.open({ baudRate: 115200 });
    elements.serial.textContent = "ESP32 connected";
    elements.serial.classList.add("is-connected");
    showToast("ESP32 connected. Enter a message, then send it to the LED.");
  } catch (error) {
    if (error.name !== "NotFoundError") showToast(`Could not connect to ESP32: ${error.message}`);
  }
}

async function transmitToEsp32() {
  const frame = buildFrame();
  if (!frame) {
    elements.input.focus();
    return;
  }
  if (!serialPort?.writable) {
    showToast("Connect the ESP32 over USB first.");
    return;
  }
  transmitting = true;
  setLabBusy(true);
  let writer;
  try {
    writer = serialPort.writable.getWriter();
    const hex = `${Array.from(frame, (byte) => byte.toString(16).padStart(2, "0")).join("")}\n`;
    await writer.write(new TextEncoder().encode(hex));
    setStatus(elements.senderStatus, "FRAME SENT", "active");
    showToast("Frame sent to the ESP32. The LED is transmitting now.");
  } catch (error) {
    setStatus(elements.senderStatus, "ERROR", "error");
    showToast(`ESP32 transmission failed: ${error.message}`);
  } finally {
    writer?.releaseLock();
    transmitting = false;
    setLabBusy(false);
  }
}

function cameraStatus({ state, message }) {
  const labels = {
    calibrated: "CALIBRATED",
    receiving: "RECEIVING",
    received: "RECEIVED",
    error: "SIGNAL ERROR",
  };
  elements.cameraState.textContent = labels[state] ?? state.toUpperCase();
  elements.receiverLink.textContent = message;
  elements.receiverLink.classList.toggle("good-readout", state === "received");
  if (state === "error") {
    elements.receiverCrc.textContent = message.includes("Checksum mismatch") ? "CRC-8 · mismatch" : "CRC-8 · waiting";
  }
  if (state === "calibrated" || state === "error") elements.calibrate.disabled = !camera;
  if (state === "receiving") setStatus(elements.receiverStatus, "RECEIVING", "active");
  else if (state === "received") setStatus(elements.receiverStatus, "RECEIVED", "active");
  else if (state === "error") setStatus(elements.receiverStatus, "RETRY", "error");
  else if (state === "calibrated") setStatus(elements.receiverStatus, "ARMED");
}

function createCameraDecoder() {
  decoder = new OpticalDecoder({
    onStatus: cameraStatus,
    onMessage: ({ message, checksum }) => setReceivedMessage(message, checksum, "camera"),
    onSignal: ({ level, baseline, receiving }) => {
      if (baseline === null) return;
      const contrast = Math.max(0, level - baseline);
      const strength = contrast > 55 ? "STRONG" : contrast > 28 ? "GOOD" : contrast > 12 ? "WEAK" : "—";
      elements.cameraSignal.textContent = `SIGNAL ${strength}${receiving ? " · RECEIVING" : ""}`;
    },
  });
}

async function toggleCamera() {
  if (camera) {
    camera.stop();
    camera = null;
    elements.cameraButton.textContent = "Start camera";
    elements.cameraPlaceholder.hidden = false;
    elements.calibrate.disabled = true;
    elements.cameraState.textContent = "CAMERA OFF";
    setStatus(elements.receiverStatus, "STANDBY");
    return;
  }
  try {
    createCameraDecoder();
    camera = await startCamera({
      video: elements.cameraVideo,
      overlay: elements.cameraOverlay,
      decoder,
      onCameraState: (state) => {
        elements.cameraPlaceholder.hidden = state === "live";
        elements.cameraButton.textContent = state === "live" ? "Stop camera" : "Start camera";
        elements.calibrate.disabled = state !== "live";
        elements.cameraState.textContent = state === "live" ? "CAMERA LIVE · TAP LED TO SELECT" : "CAMERA OFF";
      },
      onError: (error) => showToast(error.message),
    });
  } catch (error) {
    showToast(error.message);
    elements.cameraState.textContent = "CAMERA UNAVAILABLE";
  }
}

function setMode(mode) {
  if (transmitting || mode === activeMode) return;
  activeMode = mode;
  $("#lab-panel").setAttribute("aria-labelledby", `${mode}-tab`);
  document.querySelectorAll(".lab-tab").forEach((tab) => {
    const selected = tab.dataset.mode === mode;
    tab.classList.toggle("is-active", selected);
    tab.setAttribute("aria-selected", String(selected));
  });
  const hardware = mode === "hardware";
  elements.simulationReceiver.hidden = hardware;
  elements.cameraReceiver.hidden = !hardware;
  elements.serial.hidden = !hardware;
  elements.transmit.textContent = hardware ? "Send to ESP32" : "Transmit message";
  elements.transmit.insertAdjacentHTML("beforeend", ' <span aria-hidden="true">↗</span>');
  elements.modeDescription.textContent = hardware
    ? "Hardware mode uses USB serial to drive an ESP32 and a camera to detect the LED. The message travels through visible light — USB is only the sender control link."
    : "Simulation proves the entire encoding and decoding path without hardware. For real optical reception, use Hardware lab mode on a camera-enabled browser over HTTPS or localhost.";
  if (!hardware && camera) {
    camera.stop();
    camera = null;
    elements.cameraButton.textContent = "Start camera";
    elements.cameraPlaceholder.hidden = false;
    elements.calibrate.disabled = true;
    elements.cameraState.textContent = "CAMERA OFF";
  }
  setStatus(elements.receiverStatus, hardware ? "CAMERA OFF" : "STANDBY");
  if (hardware) {
    elements.cameraResult.hidden = true;
    elements.cameraState.textContent = "CAMERA OFF";
    elements.cameraSignal.textContent = "SIGNAL —";
    elements.receiverLink.textContent = "Start camera to listen";
    elements.receiverLink.classList.remove("good-readout");
    elements.receiverCrc.textContent = "CRC-8 · waiting";
  } else {
    resetSimulationResult();
  }
}

elements.input.addEventListener("input", buildFrame);
elements.transmit.addEventListener("click", () => {
  if (transmitting) return;
  if (activeMode === "hardware") void transmitToEsp32();
  else void runSimulation();
});
$("#copy-binary").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(elements.binary.textContent);
    showToast("Encoded frame copied.");
  } catch {
    showToast("Clipboard access is unavailable in this browser.");
  }
});
elements.serial.addEventListener("click", () => void connectSerial());
elements.cameraButton.addEventListener("click", () => void toggleCamera());
elements.calibrate.addEventListener("click", () => {
  if (!camera || !decoder) return;
  elements.cameraState.textContent = "CALIBRATING · KEEP LED OFF";
  elements.cameraSignal.textContent = "SIGNAL —";
  camera.calibrate();
});
document.querySelectorAll(".lab-tab").forEach((tab) => tab.addEventListener("click", () => setMode(tab.dataset.mode)));
$(".menu-toggle").addEventListener("click", (event) => {
  const button = event.currentTarget;
  const open = button.getAttribute("aria-expanded") !== "true";
  button.setAttribute("aria-expanded", String(open));
  $(".main-nav").classList.toggle("nav-open", open);
});
document.querySelectorAll(".main-nav a").forEach((link) => link.addEventListener("click", () => {
  $(".main-nav").classList.remove("nav-open");
  $(".menu-toggle").setAttribute("aria-expanded", "false");
}));

buildFrame();
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  window.addEventListener("load", () => navigator.serviceWorker.register("./service-worker.js?v=5").catch((error) => console.error("Offline cache setup failed:", error)));
}
