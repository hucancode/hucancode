// What every figure promises, whatever its shape: the link table bolts only what
// the parts offer, mirrored limbs are the same hardware turned around, a rig stands
// where it says it stands, and the pieces that move a figure (placement, dance,
// layers) never invent channels or break each other's contract.
import test from "node:test";
import assert from "node:assert/strict";
import { ATLAS_KIT } from "./atlas/parts.js";
import {
  ATLAS_DEF,
  atlasPose,
  atlasModel,
  SIDES,
  SIDE_CHANNELS as ATLAS_SIDED,
} from "./atlas/rig.js";
import { PHOENIX_KIT } from "./phoenix/parts.js";
import {
  PHOENIX_DEF,
  phoenixPose,
  phoenixModel,
  phoenixIdle,
  phoenixDive,
  phoenixCenter,
  diveLine,
  DIVE_KNOBS,
  SIDE_CHANNELS as PHOENIX_SIDED,
} from "./phoenix/rig.js";
import { DRAGON_KIT } from "./dragon/parts.js";
import { DRAGON_DEF, dragonModel } from "./dragon/rig.js";
import { ATLAS } from "./atlas/figure.js";
import { JOINTS } from "./joints.js";
import { boundsY } from "./rig.js";
import { createPlacer, rideFromCurve } from "./place.js";
import { shapeOf, moveRows, turnRows } from "./kit.js";

const FIGURES = {
  atlas: { kit: ATLAS_KIT, links: ATLAS_DEF },
  phoenix: { kit: PHOENIX_KIT, links: PHOENIX_DEF },
  dragon: { kit: DRAGON_KIT, links: DRAGON_DEF },
};

const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;
const sameVec = (a, b) => a.every((v, i) => near(v, b[i]));
const slotsOf = (kit, link) => kit.partSlots(link.part, link.params);

for (const [name, { kit, links }] of Object.entries(FIGURES)) {
  test(`${name}: every link bolts a known part onto a slot its parent offers`, () => {
    const byName = new Map();
    for (const link of links) {
      assert.ok(
        kit.names.includes(link.part),
        `${link.name}: part ${link.part}`,
      );
      if (link.parent) {
        const parent = byName.get(link.parent);
        assert.ok(parent, `${link.name}: parent ${link.parent} comes first`);
        assert.ok(
          link.at in slotsOf(kit, parent),
          `${link.name}: slot ${link.at} on ${parent.part}`,
        );
      }
      byName.set(link.name, link);
    }
  });

  test(`${name}: every slot offers a joint the engine can build, and links bind no more channels than it has DOFs`, () => {
    for (const link of links) {
      if (!link.parent) continue;
      const parent = links.find((l) => l.name === link.parent);
      const joint = slotsOf(kit, parent)[link.at].joint;
      const kind = joint?.kind;
      if (kind) assert.ok(JOINTS[kind], `${link.name}: joint ${kind}`);
      if (link.angles && kind)
        assert.ok(
          link.angles.length <= JOINTS[kind].dof.length,
          `${link.name}: ${link.angles.length} angles on ${kind}`,
        );
    }
  });

  test(`${name}: a mirrored slot pair is the same hardware turned around, never reflected`, () => {
    for (const part of kit.names) {
      const slots = kit.partSlots(part);
      for (const key of Object.keys(slots).filter((k) => k.endsWith("L"))) {
        const L = slots[key],
          R = slots[key.slice(0, -1) + "R"];
        if (!R) continue;
        assert.ok(
          sameVec(R.pos, [-L.pos[0], L.pos[1], L.pos[2]]),
          `${part}.${key} pos`,
        );
        assert.ok(
          sameVec(R.n, [-L.n[0], L.n[1], L.n[2]]),
          `${part}.${key} normal`,
        );
        assert.ok(
          sameVec(
            R.f,
            L.f.map((v) => -v),
          ),
          `${part}.${key} pin reversed`,
        );
        assert.equal(R.joint, L.joint, `${part}.${key} same joint`);
      }
    }
  });
}

test("a sided channel exists on both flanks of every pose", () => {
  for (const [pose, sided] of [
    [atlasPose(), ATLAS_SIDED],
    [phoenixPose(), PHOENIX_SIDED],
  ])
    for (const key of sided)
      for (const S of SIDES) assert.ok(`${key}${S}` in pose, `${key}${S}`);
});

test("rest poses emit only finite, meshed items", () => {
  for (const m of [atlasModel(1), phoenixModel(1), dragonModel(1)])
    for (const it of m.items) {
      assert.ok(m.meshes[it.key], `mesh ${it.key}`);
      assert.ok([...it.m, ...it.t].every(Number.isFinite), it.key);
    }
});

test("a grounded rig stands its lowest vertex on the height it was asked for", () => {
  const atlas = atlasModel(1);
  const phoenix = phoenixModel(1);
  assert.ok(near(boundsY(atlas.items, atlas.meshes).minY, 0));
  assert.ok(near(boundsY(phoenix.items, phoenix.meshes).minY, 1.2));
});

test("the idle layers only move channels the pose has", () => {
  const pose = phoenixPose();
  for (const key of Object.keys(phoenixIdle(0.3))) assert.ok(key in pose, key);
});

const MORPH_FROM = 0.1095;
const MORPH_TO = 0.4134;
const diveAt = (x) => phoenixDive(x * DIVE_KNOBS.period);
const neckOf = (pose) => [pose.travelZ, pose.hover * 0.6];
const travel = (x0, x1) => {
  const [a, b] = [x0, x1].map((x) => neckOf(diveAt(x)));
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
};

test("the neck stops dead where the feet reach the ground and the body swings on", () => {
  assert.ok(travel(0.5359, 0.5963) < 0.05 * travel(0.4559, 0.4651));
  const after = Array.from({ length: 16 }, (_, i) =>
    diveAt(0.4651 + i * 0.0065),
  );
  const swing = (key) =>
    Math.max(...after.map((p) => p[key])) -
    Math.min(...after.map((p) => p[key]));
  assert.ok(swing("bodyPitch") > 0.2);
  assert.ok(swing("tailPitch") > 0.3);
});

test("the landing holds the body in a bend, never curling it into a ball", () => {
  const bend = (p) => Math.abs(p.waistPitch) + Math.abs(p.tailPitch);
  const worst = Math.max(
    ...Array.from({ length: 80 }, (_, i) => bend(diveAt(0.4134 + i * 0.0052))),
  );
  assert.ok(worst < Math.PI / 2);
});

test("the neck eases into the top of the raise and is not stopped on the way", () => {
  const speed = (x) => travel(x, x + 0.0026) / 0.0026;
  assert.ok(speed(0.1095) < 0.5 * speed(0.0905));
  assert.ok(speed(0.0705) > 0.5 * speed(0.0657));
});

test("the neck rises to the configured height and plunges at the configured angle", () => {
  const at = (x, knobs) => {
    const p = phoenixDive(x * knobs.period, knobs);
    return [p.travelZ, p.hover * 0.6];
  };
  for (const deg of [45, 60, 80]) {
    const knobs = { ...DIVE_KNOBS, angle: (deg * Math.PI) / 180 };
    const [z0, y0] = at(0.4559, knobs);
    const [z1, y1] = at(0.4632, knobs);
    assert.ok(Math.abs(at(0.4134, knobs)[1] - diveLine(knobs).top[1]) < 0.5);
    assert.ok(
      Math.abs(Math.atan2(y0 - y1, z1 - z0) - knobs.angle) <
        (5 * Math.PI) / 180,
    );
  }
});

test("the neck draws back and up before it plunges", () => {
  const neck = (x) => neckOf(diveAt(x));
  const [z0, y0] = neck(0.4134);
  const [z1, y1] = neck(0.4559);
  assert.ok(z1 < z0 - 1 && y1 > y0 + 1);
});

test("the head looks down the plunge, and stays looking down once landed", () => {
  const gaze = (x) => {
    const p = diveAt(x);
    return p.bodyPitch + p.headPitch;
  };
  assert.ok(Math.abs(gaze(0.4134) + DIVE_KNOBS.angle) < 0.05);
  assert.ok(gaze(0.6) < -0.3);
});

test("it curls into almost a ball as it backs up", () => {
  const spread = (x) => {
    const { to, morph, anchor, ...live } = diveAt(x);
    const pts = phoenixModel(1, live).items.map((it) => it.t);
    const mean = [0, 1, 2].map(
      (k) => pts.reduce((s, p) => s + p[k], 0) / pts.length,
    );
    return Math.sqrt(
      pts.reduce(
        (s, p) => s + p.reduce((q, v, k) => q + (v - mean[k]) ** 2, 0),
        0,
      ) / pts.length,
    );
  };
  assert.ok(spread(MORPH_FROM) < 0.5 * spread(0));
});

test("the bird keeps beating as it breaks up, and the pieces that have left move on their own", () => {
  const items = (x) => phoenixModel(1, diveAt(x)).items;
  const whole = (x) => {
    const { to, morph, anchor, ...live } = diveAt(x);
    return phoenixModel(1, live).items;
  };
  const apart = (a, b) =>
    a.filter((it, i) => it.t.some((v, k) => !near(v, b[i].t[k], 0.02))).length;
  const n = whole(MORPH_FROM).length;
  assert.ok(apart(whole(0.12), whole(0.125)) > n / 4);
  const early = apart(items(0.2), whole(0.2));
  assert.ok(early > 0 && early < n);
  assert.ok(apart(items(0.3), whole(0.3)) > early);
  assert.equal(apart(items(MORPH_FROM + 1e-4), whole(MORPH_FROM + 1e-4)), 0);
});

test("the pieces end up in the diving pose, keeping their size", () => {
  const last = phoenixModel(1, diveAt(MORPH_TO)).items;
  const volume = ({ m }) =>
    m[0] * (m[4] * m[8] - m[5] * m[7]) -
    m[1] * (m[3] * m[8] - m[5] * m[6]) +
    m[2] * (m[3] * m[7] - m[4] * m[6]);
  const near1 = phoenixModel(1, diveAt(MORPH_TO - 1e-4)).items;
  const moved = near1.filter((it, i) =>
    it.t.some((v, k) => !near(v, last[i].t[k], 1e-2)),
  ).length;
  assert.ok(moved < last.length / 20);
  phoenixModel(1, diveAt(0.35)).items.forEach((it, i) =>
    assert.ok(near(volume(it), volume(last[i]), 1e-6)),
  );
  assert.ok(near(diveAt(MORPH_TO).bodyPitch, -DIVE_KNOBS.angle, 0.1));
});

const lowestAt = (x, pattern) => {
  const m = phoenixModel(1, diveAt(x));
  return boundsY(
    m.items.filter((it) => pattern.test(it.group)),
    m.meshes,
  ).minY;
};

test("it lands in a hero pose: a foot and a knee down, wings dug deep, head down, ribbons dragging", () => {
  const low = (pattern) => lowestAt(0.6, pattern);
  assert.ok(near(low(/^(foot|toe|claw)R/), 0, 0.05));
  assert.ok(low(/^(foot|toe|claw|shin)L/) < 0.2);
  assert.ok(low(/^(wing|fore|hand)/) < -1);
  assert.ok(low(/^head/) > -0.05);
  assert.ok(low(/^tail:/) > 0.5);
  assert.ok(low(/^(str|eye)/) > -0.1);
  assert.ok(low(/^str\d9/) < 0.3);
  const { land } = diveLine(DIVE_KNOBS);
  assert.ok(near(diveAt(0.6).hover * 0.6, land[1], 0.05));
});

test("the landing pose is taken up within a second of the burst", () => {
  const settled = diveAt(0.6);
  const hit = diveAt(0.4651 + 0.055);
  assert.ok(near(hit.flapL, settled.flapL, 0.4));
  assert.ok(near(hit.thighL, settled.thighL, 0.5));
});

test("it pulls its wings out of the ground one by one, then flaps up to its hover", () => {
  const tip = (x, side) => lowestAt(x, new RegExp(`^hand${side}pri`));
  assert.ok(tip(0.7112, "R") > tip(0.7112, "L") + 0.5);
  assert.ok(tip(0.7599, "L") > tip(0.6, "L") + 0.5);
  assert.ok(lowestAt(0.8146, /^(wing|fore|hand)/) > 0);
  assert.ok(diveAt(0.8146).hover > diveAt(0.6).hover);
});

test("the dive loops back onto its first frame and drives only pose channels", () => {
  const pose = phoenixPose();
  const [first, last] = [0, 1].map(diveAt);
  for (const key of Object.keys(first)) {
    assert.ok(key in pose, key);
    assert.ok(near(first[key], last[key], 1e-6), key);
  }
});

test("a dance only drives channels the pose has, and parks the legs while mirrored", () => {
  const pose = atlasPose();
  for (const mirror of [true, false]) {
    const dance = ATLAS.dance.choreo(mirror);
    for (const { key } of dance.sliders) assert.ok(key in pose, key);
    for (const key of dance.parked)
      assert.ok(!dance.sliders.some((s) => s.key === key), `${key} is parked`);
  }
});

test("placing a figure and riding a curve are inverses", () => {
  const scale = 0.4;
  const host = (s) => ({ x: s, y: 2 * s, z: 3 });
  const ride = rideFromCurve(host, 10, { scale });
  const [x, y, z] = ride.posAt(4 / scale);
  const [item] = createPlacer({ scale })([
    {
      key: "k",
      m: [1, 0, 0, 0, 1, 0, 0, 0, 1],
      t: [x, y, z],
      color: [0, 0, 0],
    },
  ]);
  const p = host(4);
  assert.ok(
    [item.t[0] - p.x, item.t[1] - p.y, item.t[2] - p.z].every((d) =>
      near(d, 0),
    ),
  );
});

test("turning a group of rows turns the body they build", () => {
  const rows = [
    { prim: "box", args: [1, 2, 3], rot: [["x", 0.4]], at: [1, 2, 3] },
  ];
  const turned = shapeOf(turnRows(rows, "y", 0.9)[0]);
  const direct = shapeOf({
    ...rows[0],
    rot: [...rows[0].rot, ["y", 0.9]],
    at: [0, 0, 0],
  });
  const c = Math.cos(0.9),
    s = Math.sin(0.9);
  const [x, , z] = rows[0].at;
  assert.ok(
    near(turned.t[0], s * z + c * x) && near(turned.t[2], c * z - s * x),
  );
  assert.deepEqual(
    turned.m.map((v) => +v.toFixed(9)),
    direct.m.map((v) => +v.toFixed(9)),
  );
  const moved = shapeOf(moveRows(rows, [1, 1, 1])[0]);
  assert.deepEqual(moved.t, [2, 3, 4]);
});
