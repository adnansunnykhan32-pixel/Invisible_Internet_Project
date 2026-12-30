import test from "node:test";
import assert from "node:assert/strict";
import { bytesToBits, crc8, decodeFrame, encodeMessage, formatFrame } from "./protocol.js";
import { OpticalDecoder } from "./receiver.js";
import { transmitSimulation } from "./simulation.js";

test("encodes and decodes UTF-8 text with a checked preamble and payload length", () => {
  assert.equal(crc8(new TextEncoder().encode("123456789")), 0xf4);
  const frame = encodeMessage("Hi 🌱");
  assert.equal(frame[0], 0xd5);
  assert.equal(frame[1], 0xaa);
  assert.equal(frame[2], 0xd5);
  assert.equal(frame[3], 7);
  assert.deepEqual(decodeFrame(frame), { message: "Hi 🌱", checksum: crc8(frame.slice(0, -1)) });
  assert.equal(formatFrame(frame).split(" ").length, frame.length);
});

test("rejects empty, overlong, and checksum-damaged messages", () => {
  assert.throws(() => encodeMessage(""), /Enter a message/);
  assert.throws(() => encodeMessage("x".repeat(65)), /64 UTF-8 bytes/);
  assert.equal(encodeMessage("🌱".repeat(16))[3], 64);
  assert.throws(() => encodeMessage("🌱".repeat(17)), /64 UTF-8 bytes/);
  const damaged = encodeMessage("CRC");
  damaged[4] ^= 0x01;
  assert.throws(() => decodeFrame(damaged), /Checksum mismatch/);
});

test("camera decoder finds the preamble and reconstructs a timed optical frame", () => {
  const frame = encodeMessage("Light!");
  const decoded = [];
  const statuses = [];
  const receiver = new OpticalDecoder({
    onMessage: (message) => decoded.push(message),
    onStatus: ({ state }) => statuses.push(state),
  });
  receiver.calibrate(Array(20).fill(30));
  const bits = bytesToBits(frame);
  let time = 1000;
  for (const bit of bits) {
    const level = bit === "1" ? 130 : 30;
    for (let sample = 0; sample < 12; sample += 1) {
      receiver.push(level, time);
      time += 20;
    }
  }
  assert.deepEqual(decoded.map(({ message }) => message), ["Light!"]);
  assert.ok(statuses.includes("receiving"));
  assert.ok(statuses.includes("received"));
});

test("camera decoder reports a bad optical checksum instead of accepting the text", () => {
  const frame = encodeMessage("Nope");
  frame[5] ^= 0x40;
  frame[frame.length - 1] = crc8(frame.slice(0, -1));
  frame[frame.length - 1] ^= 0x01;
  const errors = [];
  const receiver = new OpticalDecoder({ onStatus: ({ state, message }) => {
    if (state === "error") errors.push(message);
  } });
  receiver.calibrate(Array(20).fill(30));
  let time = 1000;
  for (const bit of bytesToBits(frame)) {
    const level = bit === "1" ? 130 : 30;
    for (let sample = 0; sample < 12; sample += 1) {
      receiver.push(level, time);
      time += 20;
    }
  }
  assert.ok(errors.some((message) => message.includes("Checksum mismatch")));
});

test("accelerated simulation transmits light samples through the optical decoder", async () => {
  const frame = encodeMessage("Test");
  let lastProgress;
  const result = await transmitSimulation(frame, {
    onBit: (progress) => { lastProgress = progress; },
  });
  assert.equal(result.message, "Test");
  assert.equal(lastProgress.total, bytesToBits(frame).length);
});
