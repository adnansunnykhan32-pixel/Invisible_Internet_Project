/*
 * Invisible Internet — low-voltage VLC sender
 * Serial input: one line of hexadecimal frame bytes (no spaces), then newline.
 * The browser sends the D5 AA D5 preamble, length, UTF-8 payload and CRC-8.
 */

#include <Arduino.h>

namespace {
constexpr uint8_t LED_PIN = 18;
constexpr uint16_t BIT_DURATION_MS = 240;
constexpr size_t MAX_FRAME_BYTES = 69;  // 3 preamble + 1 length + 64 payload + 1 CRC
String serialLine;

int hexValue(char value) {
  if (value >= '0' && value <= '9') return value - '0';
  if (value >= 'a' && value <= 'f') return value - 'a' + 10;
  if (value >= 'A' && value <= 'F') return value - 'A' + 10;
  return -1;
}

bool parseFrame(const String &line, uint8_t *frame, size_t &frameLength) {
  if (line.length() < 2 || line.length() % 2 != 0 || line.length() / 2 > MAX_FRAME_BYTES) {
    return false;
  }
  frameLength = line.length() / 2;
  for (size_t i = 0; i < frameLength; ++i) {
    const int high = hexValue(line[i * 2]);
    const int low = hexValue(line[i * 2 + 1]);
    if (high < 0 || low < 0) return false;
    frame[i] = static_cast<uint8_t>((high << 4) | low);
  }
  if (frameLength < 6 || frame[0] != 0xD5 || frame[1] != 0xAA || frame[2] != 0xD5) {
    return false;
  }
  const size_t payloadLength = frame[3];
  if (payloadLength == 0 || payloadLength > 64 || frameLength != payloadLength + 5) {
    return false;
  }
  uint8_t crc = 0;
  for (size_t i = 0; i < frameLength - 1; ++i) {
    crc ^= frame[i];
    for (uint8_t bit = 0; bit < 8; ++bit) {
      crc = crc & 0x80 ? static_cast<uint8_t>((crc << 1) ^ 0x07) : static_cast<uint8_t>(crc << 1);
    }
  }
  return crc == frame[frameLength - 1];
}

void transmitFrame(const uint8_t *frame, size_t frameLength) {
  Serial.println("TX");
  for (size_t i = 0; i < frameLength; ++i) {
    for (int8_t bit = 7; bit >= 0; --bit) {
      digitalWrite(LED_PIN, (frame[i] >> bit) & 0x01 ? HIGH : LOW);
      delay(BIT_DURATION_MS);
    }
  }
  digitalWrite(LED_PIN, LOW);
  delay(BIT_DURATION_MS * 3);
  Serial.println("DONE");
}

void processLine(const String &line) {
  uint8_t frame[MAX_FRAME_BYTES];
  size_t frameLength = 0;
  if (!parseFrame(line, frame, frameLength)) {
    Serial.println("ERR invalid frame");
    return;
  }
  transmitFrame(frame, frameLength);
}
}  // namespace

void setup() {
  pinMode(LED_PIN, OUTPUT);
  digitalWrite(LED_PIN, LOW);
  Serial.begin(115200);
  serialLine.reserve(MAX_FRAME_BYTES * 2);
  Serial.println("VLC READY");
}

void loop() {
  while (Serial.available() > 0) {
    const char incoming = static_cast<char>(Serial.read());
    if (incoming == '\n' || incoming == '\r') {
      if (serialLine.length() > 0) {
        processLine(serialLine);
        serialLine = "";
      }
    } else if (serialLine.length() < MAX_FRAME_BYTES * 2) {
      serialLine += incoming;
    } else {
      serialLine = "";
      Serial.println("ERR frame too long");
    }
  }
}
