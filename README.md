# Invisible Internet: Wireless Communication Through Light

An offline-first, browser-based demonstration of visible light communication (VLC). Send a short text message as on/off pulses from a low-voltage LED and recover it from camera brightness samples. The built-in simulation exercises the same binary frame and checksum without physical hardware.

> **Safety:** The hardware example is a low-voltage LED circuit only. Never connect an ESP32, breadboard, or this project to mains voltage or a household bulb.

## What this project demonstrates

- Text is encoded as UTF-8 bytes, framed with a synchronization preamble and payload length, then protected with CRC-8.
- A sender represents each frame bit with on-off keying (OOK): LED on for `1`, off for `0`.
- A camera samples a user-selected region of interest. After ambient-light calibration, the receiver detects a rising edge, samples the bit stream, finds the preamble, checks the length and CRC, and decodes UTF-8.
- The simulation mode sends the exact same frame through the protocol decoder in the browser. No network, radio, cloud service, or external runtime dependency is used for message transfer.

The app is a learning prototype, **not a high-speed or secure communication system**. CRC-8 detects accidental corruption only.

## Project layout

```text
.
├── index.html                         Responsive application and project guide
├── styles.css                         Dark responsive UI and original light effects
├── src/
│   ├── app.js                          UI, simulation, camera and USB serial controls
│   ├── protocol.js                     UTF-8 framing, bit conversion, CRC-8
│   ├── receiver.js                     Camera ROI sampling and optical frame decoder
│   ├── simulation.js                   Timed end-to-end software transmission
│   └── protocol.test.js                Protocol and receiver tests
├── assets/                             Original SVG diagrams and favicon
├── firmware/esp32_vlc_sender/          Arduino-compatible ESP32 sender firmware
├── docs/hardware.md                    Wiring, calibration and troubleshooting
├── manifest.webmanifest                Installable web app metadata
└── service-worker.js                   Offline application shell cache
```

## Requirements

### Simulation

- A modern browser with JavaScript modules (current Firefox, Safari, or Chromium-based browser).
- Python 3 or another local static HTTP server. No package install or build step is required.

### Camera receiver

- A camera-enabled browser and permission to use the camera.
- HTTPS or `localhost` (browsers restrict camera access on insecure origins).
- Good line of sight from camera to a steady LED; camera access is not needed for simulation.

### ESP32 transmitter

- ESP32 development board, USB data cable, standard LED, 220–330 Ω resistor, breadboard and jumper wires.
- Chromium-based browser with Web Serial for browser-to-board USB control. Alternatively, send the same hex frame through a serial monitor at 115200 baud.
- Arduino IDE or another ESP32 Arduino-core toolchain to compile and flash the firmware.

## Install and run

```bash
git clone https://github.com/adnansunnykhan32-pixel/Invisible_Internet_Project.git
cd Invisible_Internet_Project
python3 -m http.server 8000
```

Open [http://localhost:8000](http://localhost:8000). The site does not require a build step or npm dependencies. On first load, its service worker caches the app shell; after that, the static app can open offline from the same origin. Allow the service worker a moment to install before going offline.

Run the focused protocol/decoder tests with:

```bash
node --test
```

Camera permissions need a secure context; `localhost` qualifies. For a phone accessing the development server from another device, use an HTTPS development host (not a plain LAN HTTP address).

## Use the sender and simulation

1. Open **Live lab → Simulation**.
2. Enter a message. The live preview shows the entire frame as binary bytes. Messages must contain 1–64 UTF-8 bytes.
3. Select **Transmit message**. The browser sends the framed bits through the simulation and the receiver displays the decoded message and verified CRC.
4. **Copy** copies the encoded frame in binary.

Simulation is accelerated relative to physical LED timing but follows the same frame encoder, byte format, and decoder validation. It does not need a camera, LED, internet access, or hardware.

## Use the camera receiver and ESP32

1. Wire, flash, and power the ESP32 as described in [`docs/hardware.md`](docs/hardware.md). Keep the LED pointed toward the receiver.
2. Serve the app over `localhost`/HTTPS in a Web Serial-capable browser. Choose **Hardware lab**.
3. Select **Connect ESP32** and choose the board's USB serial port. USB is only the sender-control connection; the receiving device does not connect to it.
4. On the receiver device, open the same local app, select **Hardware lab**, press **Start camera**, and grant camera permission.
5. Tap/click the LED position in the preview to select its region of interest. Keep the receiver steady.
6. With the transmitter LED **off**, press **Calibrate with LED off** and keep the preview steady until calibration finishes.
7. Type a short message on the sender and select **Send to ESP32**. The ESP32 emits the frame through the LED; the camera receiver reports preamble, reception, and CRC status.

The sender may be on one computer and the camera receiver on a second device. The application does not send message content over Wi-Fi, Bluetooth, mobile data, or a server. Load/install the app on both devices before disconnecting them from a network. The ESP32-to-sender USB control connection is not the optical data link.

## Protocol and architecture

Frame bytes:

```text
D5 AA D5 | payload length (1 byte) | UTF-8 payload (1–64 bytes) | CRC-8 (1 byte)
```

CRC-8 uses polynomial `0x07`, initial value `0x00`, no reflection, and no final XOR. Bytes are sent most-significant bit first. A bit slot lasts 240 ms (about 4.17 bit/s); the output LED is driven high for `1`, low for `0`, and held low between frames. The LED visibly blinks at this demo rate. The preamble starts with a rising edge. Camera acquisition, ambient light, rolling shutter, frame rate, LED brightness and exposure can cause bit errors; the CRC reports a damaged frame rather than displaying it as verified.

The ESP32 listens at 115200 baud for one newline-terminated hexadecimal frame. It verifies preamble, size, and CRC before transmitting. The browser and firmware share the exact same frame format and bit period.

## Hardware wiring and calibration

See [`docs/hardware.md`](docs/hardware.md) and the original [`assets/wiring.svg`](assets/wiring.svg) wiring diagram. GPIO 18 drives a resistor in series with the LED; the LED cathode returns to board ground. Do not remove the resistor, exceed the ESP32 GPIO current limits, or wire anything to mains.

For camera calibration, aim the camera at the target, select a small bright LED region, and record a steady ambient baseline while the transmitter LED is off. Avoid sunlight changes, auto-exposure shifts, reflections, movement, and mains-powered lights that flicker. Recalibrate if the camera or room lighting changes.

## Limitations

- This proof of concept is intentionally slow and has no forward error correction, retransmission, encryption, or authentication.
- A camera samples at discrete intervals and may not resolve all transitions. Four bits per second is still camera/lighting dependent; lower rates or a camera with manual exposure may work better.
- The simple baseline and hysteresis threshold reduce sensitivity to ambient changes but cannot eliminate auto-exposure, motion, reflections, shadows, or flicker.
- The frame decoder assumes the start edge and bit timing are observable; some camera/LED combinations will miss preambles or produce a CRC error.
- Web Serial is currently limited to supported Chromium browsers and secure contexts. Camera and USB permissions are separate.
- The ESP32 and LED are supported via the included firmware and USB serial control. **Physical hardware was not tested as part of this software project.**
- A nearby camera may observe the optical pulses. Do not treat visible light or CRC as privacy/security.

## Advantages and possible applications

VLC carries data over an optical path rather than using Wi-Fi or Bluetooth for the message, can reuse existing LED lighting and camera hardware for simple experiments, and focused light may support spatial reuse in environments where radio spectrum is constrained. These are technology-level possibilities, not performance claims for this low-rate camera demo.

Potential areas to explore include indoor positioning, local device pairing, education and demonstrations, and communication experiments in RF-sensitive spaces. Real deployments need purpose-built optics, robust synchronization, and security beyond this project's CRC.

## Possible future improvements

- Clock recovery, oversampling and adaptive thresholds; test across phone-camera sensors and ambient lighting.
- Forward error correction, retransmission, stronger frame checks, and optional application-layer encryption.
- Adjustable bit timing and support for an ESP32 receiver or photodiode front end.
- Manual camera exposure/region controls where browser APIs permit, and richer diagnostic recordings.
- Hardware-in-the-loop tests across LED drivers and camera models.

## License

No license has been assigned yet. Add a license before redistributing this project under explicit reuse terms.
