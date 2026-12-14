<script>
  import Scene from "#lib/components/playground-canvas.svelte";
  import ControlToggle from "#lib/components/controls-toggle.svelte";
  import * as mech from "#lib/playgrounds/mech";
  import * as rt from "#lib/playgrounds/raytrace";
  import { PHOENIX_KIT } from "#lib/mech/phoenix/parts.js";
  import {
    phoenixModel, phoenixPose, phoenixCenter, PHOENIX_PATTERNS, RATIO_CHANNELS, SIDES, SIDED, chan,
  } from "#lib/mech/phoenix/rig.js";
  import { rad, deg } from "#lib/math/scalar.js";
  import { assembleModel, BUILD_SECONDS } from "#lib/mech/build-anim.js";
  import Fire from "$icons/remix/fire.svg?raw";

  const DEG = Math.PI / 180;

  // one tab each; a row is [key, label, min, max, step] on a BARE channel
  const RIG_CTL = {
    body: [
      ["hover", "hover", -1, 1, 0.01],
      ["bodyPitch", "body pitch", -40 * DEG, 40 * DEG, DEG],
      ["waistPitch", "waist pitch", -30 * DEG, 30 * DEG, DEG],
      ["waistYaw", "waist yaw", -30 * DEG, 30 * DEG, DEG],
      ["headPitch", "head pitch", -45 * DEG, 45 * DEG, DEG],
      ["headYaw", "head yaw", -60 * DEG, 60 * DEG, DEG],
      ["thigh", "thigh swing", -60 * DEG, 120 * DEG, DEG],
      ["thighSplay", "thigh splay", -30 * DEG, 45 * DEG, DEG],
      ["knee", "knee fold", -20 * DEG, 150 * DEG, DEG],
      ["ankle", "ankle", -90 * DEG, 90 * DEG, DEG],
      ["toeCurl", "toe curl", 0, 1, 0.01],
    ],
    wing: [
      ["flap", "wing flap", -70 * DEG, 70 * DEG, DEG],
      ["sweep", "wing sweep", -45 * DEG, 45 * DEG, DEG],
      ["wingTwist", "wing twist", -40 * DEG, 40 * DEG, DEG],
      ["elbow", "elbow fold", -90 * DEG, 30 * DEG, DEG],
      ["elbowBend", "elbow bend", -30 * DEG, 30 * DEG, DEG],
      ["wrist", "wrist fold", -20 * DEG, 110 * DEG, DEG],
      ["wristBend", "wrist bend", -30 * DEG, 30 * DEG, DEG],
      ["terStart", "tertials start", -30 * DEG, 180 * DEG, DEG],
      ["terEnd", "tertials end", -30 * DEG, 180 * DEG, DEG],
      ["secStart", "secondaries start", -30 * DEG, 180 * DEG, DEG],
      ["secEnd", "secondaries end", -30 * DEG, 180 * DEG, DEG],
      ["priStart", "primaries start", -30 * DEG, 180 * DEG, DEG],
      ["priEnd", "primaries end", -30 * DEG, 180 * DEG, DEG],
      ["flex", "feather flex", -40 * DEG, 40 * DEG, DEG],
      ["vent", "feather vent", -60 * DEG, 60 * DEG, DEG],
    ],
    tail: [
      ["tailPitch", "tail pitch", -40 * DEG, 40 * DEG, DEG],
      ["tailYaw", "tail yaw", -40 * DEG, 40 * DEG, DEG],
      ["tailSpread", "tail spread", -1, 1, 0.01],
      ["ribbonSplit", "ribbon split", -20 * DEG, 45 * DEG, DEG],
      ["ribbonSwing0", "ribbon 1 swing", -45 * DEG, 45 * DEG, DEG],
      ["ribbonSwing1", "ribbon 2 swing", -45 * DEG, 45 * DEG, DEG],
    ],
  };
  // every pattern knob: [label, min, max, step] in slider units; angles show in degrees
  const KNOB_CTL = {
    rate: ["beats / s", 0.2, 2.5, 0.05],
    amp: ["stroke (°)", 0, 70, 1],
    bob: ["bob", 0, 1, 0.01],
    radius: ["radius", 3, 15, 0.1],
    lap: ["lap (s)", 3, 20, 0.5],
    bank: ["bank (°)", 0, 60, 1],
    period: ["period (s)", 3, 15, 0.5],
    depth: ["depth", 5, 15, 0.1],
    reach: ["reach", 0, 6, 0.1],
  };
  const KNOB_ANGLES = new Set(["amp", "bank"]);

  const PART_LABELS = { upperWing: "upper wing", foreWing: "fore wing", tailHub: "tail hub" };
  const PART_CTL = {
    chest: [["len", "length", 0.5, 1.4], ["w", "width", 0.4, 1.2], ["h", "height", 0.4, 1.2]],
    belly: [["len", "length", 0.4, 1.2], ["w", "width", 0.4, 1.0], ["h", "height", 0.3, 1.0]],
    head: [["headL", "skull length", 0.25, 0.8], ["headW", "skull width", 0.2, 0.6], ["beakL", "beak length", 0.2, 0.8], ["crestL", "crest length", 0.2, 1.2]],
    upperWing: [["len", "length", 0.4, 1.4], ["w", "width", 0.12, 0.4]],
    foreWing: [["len", "length", 0.4, 1.6], ["w", "width", 0.1, 0.35]],
    hand: [["len", "length", 0.3, 1.0], ["w", "width", 0.12, 0.45]],
    feather: [["len", "length", 0.4, 2.0], ["w", "width", 0.1, 0.45]],
    tailHub: [["w", "width", 0.2, 0.7], ["len", "length", 0.15, 0.6]],
    streamer: [["len", "length", 0.25, 1.0], ["w", "width", 0.08, 0.3]],
    ocellus: [["r", "radius", 0.1, 0.5]],
    thigh: [["len", "length", 0.15, 0.6], ["w", "width", 0.1, 0.3]],
    shin: [["len", "length", 0.15, 0.7], ["w", "width", 0.08, 0.25]],
    foot: [["w", "width", 0.1, 0.4], ["h", "height", 0.05, 0.25], ["d", "depth", 0.1, 0.4]],
    toe: [["len", "length", 0.06, 0.3], ["w", "width", 0.03, 0.12]],
    claw: [["len", "length", 0.08, 0.35], ["w", "width", 0.03, 0.12]],
    plume: [["len", "length", 1, 5], ["w", "width", 0.15, 0.5]],
    plumeLink: [["len", "length", 1, 5], ["w", "width", 0.15, 0.5]],
    covert: [["len", "length", 0.2, 1], ["w", "width", 0.1, 0.5]],
  };
  const PART_DIST = { feather: 3.5, covert: 2, streamer: 2.5, ocellus: 1.5, ribbonRoot: 1, foot: 1.2, toe: 1, claw: 1, thigh: 2, shin: 2, tailHub: 2.5, head: 3, hand: 3 };

  // ray tracer material slots: links fold onto a picker entry by name prefix
  const MATERIAL_TYPES = ["lambertian", "metal", "dielectric"];
  const RT_PARTS = [
    ["body", "body"], ["head", "head"], ["wing", "wing"], ["feather", "feather"],
    ["tail", "tail"], ["plume", "plume"], ["leg", "leg"],
  ];
  const LINK_PREFIX = [
    ["head", "head"], ["wing", "wing"], ["fore", "wing"], ["hand", "wing"],
    ["tail", "tail"], ["plume", "plume"], ["str", "plume"], ["rib", "tail"], ["eye", "plume"],
    ["thigh", "leg"], ["shin", "leg"], ["foot", "leg"], ["toe", "leg"], ["claw", "leg"],
    ["chest", "body"], ["belly", "body"],
  ];
  const PART_OF_GROUP = (group) => {
    const link = group ? group.slice(0, group.indexOf(":")) : "";
    const feather = /(ter|lcv|sec|gcv|pri|pcv)\d$/.test(link);
    return feather ? "feather" : LINK_PREFIX.find(([p]) => link.startsWith(p))?.[1] ?? "body";
  };
  const DEFAULT_MATERIALS = {
    body: { type: "metal", fuzz: 0.08 },
    head: { type: "metal", fuzz: 0.05 },
    wing: { type: "lambertian", roughness: 0.3 },
    feather: { type: "metal", fuzz: 0.15 },
    tail: { type: "lambertian", roughness: 0.3 },
    plume: { type: "dielectric", ior: 1.5 },
    leg: { type: "metal", fuzz: 0.1 },
  };
  let materials = $state(structuredClone(DEFAULT_MATERIALS));
  const MATERIAL_DEFAULT = {
    lambertian: { roughness: 0.3 }, metal: { fuzz: 0.1 }, dielectric: { ior: 1.5 },
  };
  const setMatType = (key, type) => (materials = { ...materials, [key]: { type, ...MATERIAL_DEFAULT[type] } });
  const setMatParam = (key, field, value) =>
    (materials = { ...materials, [key]: { ...materials[key], [field]: value } });
  let stats = $state({ instances: 0, nodes: 0, buildMs: 0, traceMs: 0, fps: 0, samples: 0 });

  let render = $state({
    spin: 0.3, light: 0.6, wire: 0,
    raytrace: false, exposure: 1.1, softness: 0.08, quality: 1.0, raycount: 1,
    timeOfDay: 12,
  });
  const RENDER_CTL = [
    ["spin", "spin", 0, 3, 0.1],
    ["light", "light angle", 0, 6.28, 0.05],
    ["wire", "wireframe", 0, 1],
  ];
  const RT_CTL = [
    ["spin", "spin", 0, 3, 0.1],
    ["timeOfDay", "time of day", 0, 24, 0.25],
    ["light", "light angle", 0, 6.28, 0.05],
    ["exposure", "exposure", 0.2, 3, 0.05],
    ["softness", "shadow softness", 0, 0.3, 0.005],
    ["quality", "resolution", 0.15, 1, 0.05],
    ["raycount", "ray count", 1, 16, 1],
  ];
  const renderCtl = $derived(render.raytrace ? RT_CTL : RENDER_CTL);
  const engine = $derived(render.raytrace ? rt : mech);
  const timeLabel = (h) => {
    const m = Math.round(h * 60) % (24 * 60);
    return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  };

  let scene = $state(null);
  let controlsOpen = $state(true);
  let partsOpen = $state(false);
  let tab = $state("scene");
  let psel = $state("rig");                // "rig" = the whole phoenix, else a part
  let pparams = $state(structuredClone(PHOENIX_KIT.params));
  let prig = $state(phoenixPose());        // the base pose the pattern layers over
  let idle = $state(true);
  let pattern = $state("idle");
  let knobs = $state({ ...PHOENIX_PATTERNS.idle.knobs });
  let clock = $state(0);
  let asm = $state(1);                     // build scrub: 1 = assembled
  let asmPlay = $state(false);
  let seed = $state(1);

  // channels are radians in the rig, degrees on the sliders; ratios pass through
  const isRatio = (key) => RATIO_CHANNELS.has(key);
  const uiCtl = (rows) => rows.map(([key, label, min, max, step]) =>
    isRatio(key) ? [key, label, min, max, step] : [key, label, deg(min), deg(max), deg(step)]);
  const uiVal = (key, v) => (isRatio(key) ? v : deg(v));
  const fromUi = (key, v) => (isRatio(key) ? +v : rad(+v));
  // mirrored, one row drives both flanks; split, each flank has its own row.
  // A row is [bare key, the channels it writes, label, min, max, step].
  let mirror = $state(true);
  const rigRows = (rows, mirror) =>
    uiCtl(rows).flatMap(([key, label, ...range]) =>
      !SIDED.has(key) ? [[key, [key], label, ...range]]
        : mirror ? [[key, SIDES.map((S) => chan(key, S)), label, ...range]]
          : SIDES.map((S) => [key, [chan(key, S)], `${label} ${S}`, ...range]));
  const setPose = (key, chans, v) => chans.forEach((c) => (prig[c] = fromUi(key, v)));
  // mirroring snaps the right flank onto the left
  function toggleMirror() {
    mirror = !mirror;
    if (mirror) SIDED.forEach((key) => (prig[chan(key, "R")] = prig[chan(key, "L")]));
  }
  const knobVal = (key) => (KNOB_ANGLES.has(key) ? deg(knobs[key]) : knobs[key]);
  const setKnob = (key, v) => (knobs[key] = KNOB_ANGLES.has(key) ? rad(+v) : +v);

  const rigShown = $derived(psel === "rig");
  const pose = $derived(idle ? PHOENIX_PATTERNS[pattern].run(clock, knobs, $state.snapshot(prig)) : $state.snapshot(prig));

  const model = $derived.by(() => {
    if (!rigShown) return PHOENIX_KIT.partModel(psel, seed, $state.snapshot(pparams)[psel]);
    const m = phoenixModel(seed, pose);
    return asm >= 1 ? m : { ...m, items: assembleModel(m.items, asm) };
  });
  $effect(() => {
    scene?.apply({
      spin: render.spin,
      lightAngle: render.light,
      wire: render.wire,
      model,
      ...(render.raytrace ? {
        light: render.light,
        timeOfDay: render.timeOfDay,
        exposure: render.exposure,
        softness: render.softness,
        quality: render.quality,
        raycount: render.raycount,
        materials,
        partKey: PART_OF_GROUP,
      } : {}),
    });
  });
  $effect(() => {
    engine;   // reframe the swapped-in renderer on the same view
    const dist = rigShown ? 15 : PART_DIST[psel] ?? 4;
    scene?.apply({ resetView: true, dist, lookY: rigShown ? phoenixCenter(seed) : 0 });
  });
  $effect(() => {
    if (!render.raytrace) return;
    const t = setInterval(() => {
      stats = rt.getStats();
      stats.instances = model.items.length;
    }, 400);
    return () => clearInterval(t);
  });

  function frame(dt) {
    if (!rigShown) return;
    if (idle) clock += dt;
    if (asmPlay) {
      asm = Math.min(1, asm + dt / BUILD_SECONDS);
      asmPlay = asm < 1;
    }
  }
  function playAssemble() { asm = 0; asmPlay = true; }
  function resetPart() { pparams[psel] = structuredClone(PHOENIX_KIT.params[psel]); }
  function resetGroup(rows) {
    const rest = phoenixPose();
    rows.forEach(([key]) => (SIDED.has(key) ? SIDES.map((S) => chan(key, S)) : [key])
      .forEach((c) => (prig[c] = rest[c])));
  }
  function resetKnobs() { knobs = { ...PHOENIX_PATTERNS[pattern].knobs }; }
  function pickPattern(name) { pattern = name; clock = 0; resetKnobs(); }
  function shuffle() { seed = (seed + 1) | 0; }
</script>

<svelte:head><title>Phoenix</title></svelte:head>

<section data-stage="square">
  <Scene bind:this={scene} scene={engine} id="phoenix" onFrame={frame}
    onError={() => (render.raytrace = false)} />
  <menu>
    <li>
      <button type="button" aria-pressed={partsOpen} title="parts" aria-label="parts"
        onclick={() => (partsOpen = !partsOpen)}>{@html Fire}</button>
    </li>
    {#if partsOpen}
      <li><button type="button" aria-pressed={psel === "rig"}
        onclick={() => (psel = "rig")}>phoenix</button></li>
      {#each PHOENIX_KIT.names as pn}
        <li><button type="button" aria-pressed={psel === pn}
          onclick={() => (psel = pn)}>{PART_LABELS[pn] ?? pn}</button></li>
      {/each}
    {/if}
  </menu>
  {#if rigShown}
    <footer>
      <menu>
        <li><button type="button" onclick={playAssemble}>▶ Assemble</button></li>
        <li><input type="range" min="0" max="1" step="0.001" bind:value={asm} onpointerdown={() => (asmPlay = false)} /></li>
        <li><output>{asm.toFixed(2)}</output></li>
      </menu>
    </footer>
  {/if}
  <ControlToggle bind:open={controlsOpen} />
</section>

<aside data-collapsed={!controlsOpen}>
  <fieldset>
    <legend>panel</legend>
    <menu role="group">
      <li><label><input type="radio" name="phoenix-tab" value="scene" bind:group={tab} />scene</label></li>
      {#each Object.keys(RIG_CTL) as group (group)}
        <li><label><input type="radio" name="phoenix-tab" value={group} bind:group={tab} />{group}</label></li>
      {/each}
    </menu>
  </fieldset>

  {#if tab === "scene"}
    <fieldset>
      <legend>render</legend>
      <label><input type="checkbox" bind:checked={render.raytrace} /><span>ray tracing</span></label>
      {#each renderCtl as [key, label, min, max, step]}
        {#if min === 0 && max === 1 && step === undefined}
          <label><input type="checkbox" checked={!!render[key]}
            onchange={(e) => (render[key] = e.currentTarget.checked ? 1 : 0)} /><span>{label}</span></label>
        {:else}
          <label><span>{label}</span>
            <input type="range" {min} {max} {step} value={render[key]}
              oninput={(e) => (render[key] = +e.currentTarget.value)} />
            <output>{key === "timeOfDay" ? timeLabel(render[key]) : render[key].toFixed(step >= 1 ? 0 : 2)}</output></label>
        {/if}
      {/each}
      <menu><li><button type="button" onclick={shuffle}>new color</button></li></menu>
    </fieldset>
    <fieldset>
      <legend>{pattern}<button type="button" onclick={resetKnobs}>reset</button></legend>
      <menu role="group">
        {#each Object.keys(PHOENIX_PATTERNS) as name (name)}
          <li><label><input type="radio" name="phoenix-pattern" value={name} checked={pattern === name}
            onchange={() => pickPattern(name)} />{name}</label></li>
        {/each}
      </menu>
      <label><input type="checkbox" bind:checked={idle} /><span>autoplay</span></label>
      {#each Object.keys(PHOENIX_PATTERNS[pattern].knobs) as key (key)}
        {@const [label, min, max, step] = KNOB_CTL[key]}
        <label><span>{label}</span>
          <input type="range" {min} {max} {step} value={knobVal(key)}
            oninput={(e) => setKnob(key, e.currentTarget.value)} />
          <output>{knobVal(key).toFixed(step >= 1 ? 0 : 2)}</output></label>
      {/each}
    </fieldset>
    {#if render.raytrace}
      {#if rigShown}
        <fieldset>
          <legend>materials</legend>
          <ul class="mats">
            {#each RT_PARTS as [key, label]}
              <li class="mat-row">
                <span class="mat-name">{label}</span>
                <select value={materials[key].type} onchange={(e) => setMatType(key, e.currentTarget.value)}>
                  {#each MATERIAL_TYPES as mt}<option value={mt}>{mt}</option>{/each}
                </select>
                {#if materials[key].type === "metal"}
                  <input type="range" min="0" max="0.5" step="0.01" value={materials[key].fuzz}
                    oninput={(e) => setMatParam(key, "fuzz", +e.currentTarget.value)} title="fuzz" />
                {:else if materials[key].type === "dielectric"}
                  <input type="range" min="1" max="2.5" step="0.01" value={materials[key].ior}
                    oninput={(e) => setMatParam(key, "ior", +e.currentTarget.value)} title="ior" />
                {:else}
                  <input type="range" min="0" max="1" step="0.01" value={materials[key].roughness}
                    oninput={(e) => setMatParam(key, "roughness", +e.currentTarget.value)} title="roughness" />
                {/if}
              </li>
            {/each}
          </ul>
        </fieldset>
      {/if}
      <fieldset>
        <legend>stats</legend>
        <dl>
          <dt>primitives</dt><dd>{stats.instances}</dd>
          <dt>bvh nodes</dt><dd>{stats.nodes}</dd>
          <dt>bvh build</dt><dd>{stats.buildMs.toFixed(2)} ms</dd>
          <dt>trace</dt><dd>{stats.traceMs.toFixed(1)} ms</dd>
          <dt>samples</dt><dd>{stats.samples}</dd>
          <dt>fps</dt><dd>{stats.fps || 0}</dd>
        </dl>
      </fieldset>
    {/if}
  {:else if rigShown}
    <fieldset>
      <legend>{tab}<button type="button" onclick={() => resetGroup(RIG_CTL[tab])}>reset</button></legend>
      {#if RIG_CTL[tab].some(([key]) => SIDED.has(key))}
        <label><input type="checkbox" checked={mirror} onchange={toggleMirror} /><span>mirror</span></label>
      {/if}
      {#each rigRows(RIG_CTL[tab], mirror) as [key, chans, label, min, max, step] (chans[0])}
        <label><span>{label}</span>
          <input type="range" {min} {max} {step} value={uiVal(key, prig[chans[0]])}
            oninput={(e) => setPose(key, chans, e.currentTarget.value)} />
          <output>{uiVal(key, prig[chans[0]]).toFixed(step >= 1 ? 0 : 2)}</output></label>
      {/each}
    </fieldset>
  {:else}
    <fieldset>
      <legend>params<button type="button" onclick={resetPart}>reset</button></legend>
      {#each PART_CTL[psel] as [key, label, min, max]}
        <label><span>{label}</span>
          <input type="range" {min} {max} step="0.01" value={pparams[psel][key]}
            oninput={(e) => (pparams[psel][key] = +e.currentTarget.value)} />
          <output>{pparams[psel][key].toFixed(2)}</output></label>
      {/each}
    </fieldset>
  {/if}
</aside>

<style>
  section > menu { top: 0.5rem; left: 0.5rem; }
  section > menu button { width: auto; padding: 0 0.5rem; }
  section > menu button :global(svg) { width: 20px; height: 20px; display: block; }

  dl { display: grid; grid-template-columns: auto 1fr; gap: 0.15rem 0.75rem; margin: 0; font-size: 0.85rem; }
  dt { opacity: 0.6; }
  dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; }
  ul.mats { display: grid; gap: 0.4rem; }
  li.mat-row { display: flex; align-items: center; gap: 0.4rem; }
  .mat-name { flex: 1; font-size: 0.8rem; opacity: 0.85; }
  li.mat-row select { flex: none; max-width: 6.5rem; font-size: 0.8rem; }
  li.mat-row input[type="range"] { flex: 1; max-width: 5.5rem; }
</style>
