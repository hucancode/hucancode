<script>
  import Scene from "#lib/components/playground-canvas.svelte";
  import ControlToggle from "#lib/components/controls-toggle.svelte";
  import * as mech from "#lib/playgrounds/mech";
  import * as rt from "#lib/playgrounds/raytrace";
  import { rad, deg } from "#lib/math/scalar.js";
  import { assembleModel, refPoseCache, BUILD_SECONDS } from "#lib/mech/build-anim.js";
  import {
    kindsOf, startPlayback, enter, trigger, advance, poseAt,
  } from "#lib/mech/playback.js";

  let { figure, icon, tabs = [], panel, overlay, onframe } = $props();
  // the figure is fixed for the life of the viewer
  // svelte-ignore state_referenced_locally
  const { SIDES, SIDED, chan } = figure.sides;
  // svelte-ignore state_referenced_locally
  const P = figure.patterns;

  const MATERIAL_TYPES = ["lambertian", "metal", "dielectric"];
  // svelte-ignore state_referenced_locally
  let materials = $state(structuredClone(figure.materials.defaults));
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
  let psel = $state("rig");                // "rig" = the whole figure, else a part
  // svelte-ignore state_referenced_locally
  let pparams = $state(structuredClone(figure.kit.params));
  // svelte-ignore state_referenced_locally
  let prig = $state(figure.pose());        // the base pose the pattern layers over
  let idle = $state(!!P);
  const KINDS = P ? kindsOf(P.set) : { states: [], actions: [] };
  let play = $state.raw(P ? startPlayback(KINDS.states[0]) : null);
  let knobs = $state(P ? knobsOf(P.set) : {});
  let clock = $state(0);
  let asm = $state(1);                     // build scrub: 1 = assembled
  let asmPlay = $state(false);
  let seed = $state(1);

  // channels are radians in the rig, degrees on the sliders; ratios pass through
  const isRatio = (key) => figure.isRatio(key);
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
  export const toggleMirror = () => {
    mirror = !mirror;
    if (mirror) SIDED.forEach((key) => (prig[chan(key, "R")] = prig[chan(key, "L")]));
  };
  const knobVal = (name, key) => (P.angles.has(key) ? deg(knobs[name][key]) : knobs[name][key]);
  const setKnob = (name, key, v) => (knobs[name][key] = P.angles.has(key) ? rad(+v) : +v);

  const rigShown = $derived(psel === "rig");
  const pose = $derived(idle && P
    ? poseAt(play, clock, { set: P.set, knobs: $state.snapshot(knobs), base: $state.snapshot(prig), circular: P.circular })
    : $state.snapshot(prig));

  const model = $derived.by(() => {
    if (!rigShown) return figure.kit.partModel(psel, seed, $state.snapshot(pparams)[psel]);
    const m = figure.model(seed, pose);
    if (asm >= 1) return m;
    const buildStart = clock - asm * BUILD_SECONDS;
    const poseAtBuild = (u) => idle && P
      ? poseAt(play, buildStart + u * BUILD_SECONDS, { set: P.set, knobs: $state.snapshot(knobs), base: $state.snapshot(prig), circular: P.circular })
      : pose;
    const bodyAt = refPoseCache((u) => figure.model(seed, poseAtBuild(u)).items);
    return { ...m, items: assembleModel(m.items, asm, bodyAt) };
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
        partKey: figure.materials.of,
      } : {}),
    });
  });
  $effect(() => {
    engine;   // reframe the swapped-in renderer on the same view
    const dist = rigShown ? figure.viewDist : figure.parts.dist[psel] ?? 4;
    scene?.apply({ resetView: true, dist, lookY: rigShown ? figure.center(seed) : 0 });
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
    onframe?.(dt, { shown: rigShown, building: asmPlay });
    if (!rigShown) return;
    if (idle) {
      clock += dt;
      play = advance(play, clock, P.set, $state.snapshot(knobs));
    }
    if (asmPlay) {
      asm = Math.min(1, asm + dt / BUILD_SECONDS);
      asmPlay = asm < 1;
    }
  }
  function playAssemble() { asm = 0; asmPlay = true; }
  function resetPart() { pparams[psel] = structuredClone(figure.kit.params[psel]); }
  function resetGroup(rows) {
    const rest = figure.pose();
    rows.forEach(([key]) => (SIDED.has(key) ? SIDES.map((S) => chan(key, S)) : [key])
      .forEach((c) => (prig[c] = rest[c])));
  }
  function knobsOf(set) {
    return Object.fromEntries(Object.entries(set).map(([name, { knobs }]) => [name, { ...knobs }]));
  }
  function resetKnobs(name) { knobs[name] = { ...P.set[name].knobs }; }
  const state = $derived(play?.states.at(-1).name);
  // the host drives the pose and the mirror rule through these
  export const getPose = () => prig;
  export const getSeed = () => seed;
  export const isMirrored = () => mirror;
  function shuffle() { seed = (seed + 1) | 0; }
</script>

<section data-stage="square">
  <Scene bind:this={scene} scene={engine} id={figure.id} onFrame={frame}
    onError={() => (render.raytrace = false)} />
  <menu>
    <li>
      <button type="button" aria-pressed={partsOpen} title="parts" aria-label="parts"
        onclick={() => (partsOpen = !partsOpen)}>{@html icon}</button>
    </li>
    {#if partsOpen}
      <li><button type="button" aria-pressed={psel === "rig"}
        onclick={() => (psel = "rig")}>{figure.id}</button></li>
      {#each figure.kit.names as pn}
        <li><button type="button" aria-pressed={psel === pn}
          onclick={() => (psel = pn)}>{figure.parts.labels[pn] ?? pn}</button></li>
      {/each}
    {/if}
  </menu>
  {#if rigShown}
    <footer>
      <menu>
        <li><button type="button" onclick={playAssemble}>▶ Assemble</button></li>
      </menu>
    </footer>
  {/if}
  {@render overlay?.()}
  <ControlToggle bind:open={controlsOpen} />
</section>

<aside data-collapsed={!controlsOpen}>
  <fieldset>
    <legend>panel</legend>
    <menu role="group">
      <li><label><input type="radio" name="{figure.id}-tab" value="scene" bind:group={tab} />scene</label></li>
      {#each tabs as t (t.id)}
        <li><label><input type="radio" name="{figure.id}-tab" value={t.id} bind:group={tab} />{t.label}</label></li>
      {/each}
      {#each Object.keys(figure.channels) as group (group)}
        <li><label><input type="radio" name="{figure.id}-tab" value={group} bind:group={tab} />{group}</label></li>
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
    {#if P}
    <fieldset>
      <legend>state</legend>
      <div class="state-row">
      <menu role="group">
        {#each KINDS.states as name (name)}
          <li><label><input type="radio" name="{figure.id}-state" value={name} checked={state === name}
            onchange={() => (play = enter(play, name, clock))} />{name}</label></li>
        {/each}
      </menu>
      <menu>
        {#each KINDS.actions as name (name)}
          <li><button type="button" onclick={() => (play = trigger(play, name, clock))}>{name}</button></li>
        {/each}
      </menu>
      </div>
      <label><input type="checkbox" bind:checked={idle} /><span>autoplay</span></label>
    </fieldset>
    {#each [state, ...KINDS.actions] as name (name)}
      <fieldset>
        <legend>{name}<button type="button" onclick={() => resetKnobs(name)}>reset</button></legend>
        {#each Object.keys(P.set[name].knobs) as key (key)}
          {@const [label, min, max, step] = P.knobs[key]}
          <label><span>{label}</span>
            <input type="range" {min} {max} {step} value={knobVal(name, key)}
              oninput={(e) => setKnob(name, key, e.currentTarget.value)} />
            <output>{knobVal(name, key).toFixed(step >= 1 ? 0 : 2)}</output></label>
        {/each}
      </fieldset>
    {/each}
    {/if}
    {#if render.raytrace}
      {#if rigShown}
        <fieldset>
          <legend>materials</legend>
          <ul class="mats">
            {#each figure.materials.slots as [key, label]}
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
  {:else if tabs.some((t) => t.id === tab)}
    {@render panel(tab)}
  {:else if rigShown}
    <fieldset>
      <legend>{tab}<button type="button" onclick={() => resetGroup(figure.channels[tab])}>reset</button></legend>
      {#if figure.channels[tab].some(([key]) => SIDED.has(key))}
        <label><input type="checkbox" checked={mirror} onchange={toggleMirror} /><span>mirror</span></label>
      {/if}
      {#each rigRows(figure.channels[tab], mirror) as [key, chans, label, min, max, step] (chans[0])}
        <label><span>{label}</span>
          <input type="range" {min} {max} {step} value={uiVal(key, prig[chans[0]])}
            oninput={(e) => setPose(key, chans, e.currentTarget.value)} />
          <output>{uiVal(key, prig[chans[0]]).toFixed(step >= 1 ? 0 : 2)}</output></label>
      {/each}
    </fieldset>
  {:else}
    <fieldset>
      <legend>params<button type="button" onclick={resetPart}>reset</button></legend>
      {#each figure.parts.sliders[psel] as [key, label, min, max]}
        <label><span>{label}</span>
          <input type="range" {min} {max} step="0.01" value={pparams[psel][key]}
            oninput={(e) => (pparams[psel][key] = +e.currentTarget.value)} />
          <output>{pparams[psel][key].toFixed(2)}</output></label>
      {/each}
    </fieldset>
  {/if}
</aside>

<style>
  .state-row { display: flex; gap: 0.5rem; align-items: center; }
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
