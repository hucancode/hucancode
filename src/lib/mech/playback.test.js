import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  BLEND,
  startPlayback,
  enter,
  trigger,
  advance,
  poseAt,
  kindsOf,
} from "./playback.js";

const set = {
  calm: { run: () => ({ x: 0, heading: 0 }), knobs: {} },
  busy: { run: (t) => ({ x: 10, heading: t }), knobs: {} },
  leap: {
    run: () => ({ x: 100, heading: 0 }),
    knobs: { len: 4 },
    duration: ({ len }) => len,
  },
};
const knobs = { calm: {}, busy: {}, leap: { len: 4 } };
const ctx = { set, knobs, base: {}, circular: new Set(["heading"]) };

describe("playback", () => {
  it("tells actions from states by their duration", () => {
    assert.deepEqual(kindsOf(set), {
      states: ["calm", "busy"],
      actions: ["leap"],
    });
  });

  it("eases into a newly entered state instead of jumping", () => {
    const pb = enter(startPlayback("calm"), "busy", 5);
    assert.equal(poseAt(pb, 5, ctx).x, 0);
    assert.ok(Math.abs(poseAt(pb, 5 + BLEND / 2, ctx).x - 5) < 1e-6);
    assert.equal(poseAt(pb, 5 + BLEND, ctx).x, 10);
  });

  it("drops the states a fully blended one covers", () => {
    const pb = enter(startPlayback("calm"), "busy", 5);
    assert.equal(advance(pb, 5.5, set, knobs), pb);
    assert.deepEqual(
      advance(pb, 7, set, knobs).states.map((s) => s.name),
      ["busy"],
    );
  });

  it("turns a circular channel the short way round", () => {
    const pb = enter(startPlayback("calm"), "busy", 0);
    const turned = poseAt(pb, 0.5, {
      ...ctx,
      set: { ...set, busy: { run: () => ({ x: 0, heading: 6 }) } },
    });
    assert.ok(Math.abs(turned.heading) < 0.2);
  });

  it("plays an action over any state, then hands back to it", () => {
    const pb = trigger(startPlayback("calm"), "leap", 10);
    assert.equal(poseAt(pb, 12, ctx).x, 100);
    assert.equal(poseAt(pb, 14, ctx).x, 0);
    assert.deepEqual(advance(pb, 14, set, knobs).actions, []);
  });

  it("restarts an action triggered while it plays", () => {
    const pb = trigger(trigger(startPlayback("calm"), "leap", 10), "leap", 11);
    assert.equal(poseAt(pb, 11, ctx).x, 100);
    assert.equal(poseAt(pb, 12.5, ctx).x, 100);
    const covered = advance(pb, 12.5, set, knobs);
    assert.deepEqual(covered.actions, [{ name: "leap", start: 11 }]);
  });

  it("lets a state change while an action plays", () => {
    const pb = enter(trigger(startPlayback("calm"), "leap", 0), "busy", 1);
    assert.equal(poseAt(pb, 3, ctx).x, 100);
    assert.equal(poseAt(pb, 4, ctx).x, 10);
  });
});
