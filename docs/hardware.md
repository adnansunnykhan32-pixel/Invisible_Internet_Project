# ESP32 LED transmitter: wiring and calibration

This guide covers the optional physical transmitter. The browser simulation is fully usable without any of this hardware.

## Parts

- ESP32 development board and USB **data** cable
- Standard low-current LED (not a mains lamp)
- 220–330 Ω resistor
- Breadboard and jumper wires
- Camera-enabled phone or laptop for the receiver

## Safe wiring

Power the ESP32 from its normal USB supply. Connect:

```text
ESP32 GPIO 18 ── 220–330 Ω resistor ── LED anode (+, long leg)
ESP32 GND     ──────────────────────── LED cathode (−, short leg / flat side)
```

The resistor and LED are in series. GPIO 18 drives the LED at 3.3 V; the example current stays low for a typical indicator LED. Use a high-efficiency visible LED and keep it pointed at the camera. This circuit is not a lighting circuit.

> **Mains warning:** Never connect a microcontroller, breadboard, or this circuit to an AC mains bulb, wall wiring, or mains supply. Do not omit the series resistor or connect the LED to an ESP32 pin without current limiting.

![ESP32 GPIO 18 through a 220–330 ohm resistor to an LED and common ground](../assets/wiring.svg)

## Flash the firmware

1. Install the ESP32 Arduino board support package in the Arduino IDE.
2. Open `firmware/esp32_vlc_sender/esp32_vlc_sender.ino`.
3. Select the correct ESP32 board and USB serial port. Compile and upload.
4. Open the serial monitor at **115200 baud**; on boot it prints `VLC READY`.

The web app uses Web Serial in supported Chromium browsers over localhost/HTTPS. Connect the ESP32 using **Connect ESP32**. Web Serial access requires an explicit user gesture and port selection. The browser writes the same hex-encoded frame produced by the protocol module, followed by a newline. Firmware replies `TX`, then `DONE` after sending, or `ERR` if the frame is malformed.

If using a serial monitor instead, send lowercase or uppercase hex with no spaces, followed by a newline. A valid frame is:

```text
D5 AA D5 <length byte> <UTF-8 payload bytes> <CRC-8 byte>
```

Spaces above are explanatory and must be omitted in the serial input. The maximum payload is 64 bytes.

## Prepare the camera receiver

1. Serve the app on HTTPS or `localhost`, open **Hardware lab**, and select **Start camera**.
2. Grant camera permission. Use a camera with a stable preview and point it toward the LED.
3. Tap or click directly on the LED image in the preview. The green square marks the sampled region.
4. Turn the transmitter LED **off**. Keep the camera and scene still; choose **Calibrate with LED off** and wait for the ambient-light sample to finish.
5. Turn on the transmitter by sending a short message. Keep the LED clearly visible and inside the marked region until the frame completes.

The receiver uses the off-state ambient reading as a baseline, detects a bright transition, then samples the signal on a 240 ms bit schedule. At this deliberately low bit rate, the LED visibly blinks; the regular camera samples those on/off changes.

## Troubleshooting

- **Camera unavailable:** Use HTTPS or localhost, grant permission, close other camera apps, and check browser support for `getUserMedia`.
- **No preamble:** Reposition the region square over the LED, move closer, increase LED-to-background contrast, and recalibrate with the transmitter off.
- **Checksum mismatch:** Keep camera and LED still; avoid reflections, direct sunlight, flickering lights, or automatic exposure shifts. Try another camera or improve contrast.
- **No USB serial option:** Web Serial is not supported in every browser. Use a current Chromium browser in a secure context and a data-capable USB cable.
- **Serial frame rejected:** Use an even number of hex characters, no separators, the D5 AA D5 preamble, a payload length of 1–64 bytes, and the matching CRC-8.

This basic camera receiver is experimental. Camera frame cadence, rolling shutter, exposure control and LED brightness vary. Hardware performance is not guaranteed, and the included hardware has not been physically tested as part of this project.
