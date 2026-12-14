<script>
  import { untrack } from "svelte";
  import MechViewer from "#lib/components/mech-viewer.svelte";
  import { ATLAS } from "#lib/mech/atlas/figure.js";
  import { createChoreographer, beatClock, CHOREO_TIMING, CHOREO_STYLES } from "#lib/mech/choreo.js";
  import {
    createMusic, MUSIC_DEFAULTS, MUSIC_STYLE_NAMES, MUSIC_ROOT_NAMES, MUSIC_SCALE_NAMES, styleOf,
  } from "#lib/audio/music.js";
  import VolumeUp from "$icons/google-material/volume-up.svg?raw";
  import VolumeOff from "$icons/google-material/volume-off.svg?raw";
  import Bot from "$icons/carbon/bot.svg?raw";

  const { choreo: choreoOf, montageLabel } = ATLAS.dance;
  const TABS = [{ id: "choreo", label: "choreo" }];

  let viewer = $state(null);
  const mirror = () => viewer?.isMirrored() ?? true;
  const arig = () => viewer.getPose();

  let choreo = $state(true);                         // procedural beats
  let ctiming = $state(structuredClone(CHOREO_TIMING));   // beat timing
  const RANDOM = "random";
  let cstyle = $state(RANDOM);
  let music = null;
  let musicOn = $state(false);
  let mus = $state({ bpm: MUSIC_DEFAULTS.bpm, gain: MUSIC_DEFAULTS.gain, energy: MUSIC_DEFAULTS.energy, swing: MUSIC_DEFAULTS.swing });
  let mstyle = $state(MUSIC_DEFAULTS.style);         // the genre the generator draws in
  let layers = $state({ ...MUSIC_DEFAULTS.layers });
  let mroot = $state(MUSIC_DEFAULTS.root);
  let mscale = $state(MUSIC_DEFAULTS.scale);
  const mkey = $derived(`${mroot} ${mscale}`);
  let move = $state({ beats: 2 });
  const clock = $derived(beatClock(mus.bpm, move.beats));
  // the dance's own seed, drawn fresh per visit: sharing the color seed's constant 1 made
  // every load dance the same routine
  const danceSeed = (Math.random() * 2 ** 31) | 0;

  const MUSIC_CTL = [
    ["bpm", "tempo", 60, 200, 1],
    ["gain", "volume", 0, 1, 0.05],
    ["energy", "energy", 0, 1, 0.05],
    ["swing", "swing", 0, 0.6, 0.01],
  ];
  const MOVE_CTL = [["beats", "move every (beats)", 1, 4, 1]];
  // the slider surface over CHOREO_TIMING (seconds / ratios, no unit conversion)
  const CHOREO_CTL = [
    ["anticRatio", "anticipation", 0, 0.4, 0.01],
    ["restRatio", "rest", 0, 0.4, 0.01],
    ["bounceTime", "bounce time", 0.05, 0.6, 0.01],
    ["bouncePower", "bounce power", 0, 1, 0.01],
    ["maxSpeed", "max joint speed", 0.1, 3, 0.05],
    ["styleBeats", "style hold", 1, 30, 1],
    ["pulseChance", "hip pulse", 0, 1, 0.05],
  ];
  const LAYERS = [
    ["kick", "kick"], ["snare", "snare"], ["hats", "hats"],
    ["bass", "bass"], ["lead", "lead"], ["chord", "chord"],
  ];

  const rig = $derived(choreoOf(mirror()));

  // a fresh choreographer starts its count over whenever the mirror rule flips
  let rewires = $state(0);
  let wasMirrored;
  $effect(() => {
    const m = mirror();
    untrack(() => {
      if (wasMirrored !== undefined && m !== wasMirrored) rewires = (rewires + 1) | 0;
      wasMirrored = m;
    });
  });

  function resetChoreo() { ctiming = structuredClone(CHOREO_TIMING); }
  function toggleMusic() {
    musicOn = !musicOn;
    if (!musicOn) return music?.stop();
    music ??= createMusic({
      seed: viewer.getSeed(),
      style: mstyle,
      root: mroot,
      scale: mscale,
      ...$state.snapshot(mus),
      layers: $state.snapshot(layers),
    });
    music.start();
  }
  function pickStyle(name) {
    mstyle = name;
    const st = styleOf(name);
    mus.bpm = st.bpm;
    mus.swing = st.swing;
    mscale = st.scale;
  }
  $effect(() => {
    const knobs = {
      style: mstyle, root: mroot, scale: mscale,
      ...$state.snapshot(mus), layers: $state.snapshot(layers),
    };
    music?.set(knobs);
  });
  $effect(() => () => music?.stop());   // leave the page, stop the noise

  // the beat, and the quarter note it last synced to — a fresh choreographer starts
  // its count over
  const beat = $derived({ cho: createChoreographer(rig.sliders, {
    ...rig,
    seed: (danceSeed + rewires) | 0,
    style: cstyle === RANDOM ? null : cstyle,
    onSwitch: () => viewer.toggleMirror(),
    ...$state.snapshot(ctiming),
    ...clock,
  }), last: null });
  let solo = null;   // a hand-fired beat/montage, running while autoplay is off

  // every page clock runs off the canvas's frame, so they pause with it
  // the viewer's canvas frame drives every clock here, so they pause with it
  function frame(dt, { shown, building }) {
    if (shown && building) {
      beat.last = null;
    } else if (shown && choreo) {
      const q = musicOn ? music?.quarter() : null;
      if (q != null) {
        const at = Math.floor(q / move.beats);
        if (beat.last != null && at !== beat.last && beat.cho.span <= clock.period * 1.01) beat.cho.cue();
        beat.last = at;
      }
      beat.cho.step(dt, arig());
    } else {
      beat.last = null;
    }
    if (solo) {
      solo.cho.step(dt, solo.pose);
      solo.t += dt;
      if (solo.t >= solo.cho.span) solo = null;
    }
  }
  const danceOnce = () => {
    if (choreo) return;                     // the beat is already running
    solo = { cho: beat.cho, pose: arig(), t: 0 };
  };
  function beatOnce() {
    beat.cho.cue();                         // whatever was playing ends here
    danceOnce();
  }
  function playMontage(name) {
    beat.cho.play(name);
    danceOnce();                            // a montage owns the clock for its whole run
  }
</script>

<svelte:head><title>Atlas</title></svelte:head>

{#snippet overlay()}
  <menu class="sound">
    <li>
      <button type="button" aria-pressed={musicOn} onclick={toggleMusic}
        title={musicOn ? `music on${mkey ? ` — ${mkey}` : ""}` : "music off"}
        aria-label={musicOn ? "stop music" : "play music"}>{@html musicOn ? VolumeUp : VolumeOff}</button>
    </li>
  </menu>
{/snippet}

{#snippet panel(tab)}
      <fieldset>
        <legend>choreo<button type="button" onclick={resetChoreo}>reset</button></legend>
        <label><input type="checkbox" bind:checked={choreo} /><span>autoplay</span></label>
        <label>
          <span>style</span>
          <select bind:value={cstyle}>
            <option value={RANDOM}>random</option>
            {#each CHOREO_STYLES as s}<option value={s}>{s}</option>{/each}
          </select>
        </label>
        {#each CHOREO_CTL as [key, label, min, max, step]}
          {#if min === 0 && max === 1 && step === 1}
            <label><input type="checkbox" checked={!!ctiming[key]}
              onchange={(e) => (ctiming[key] = e.currentTarget.checked ? 1 : 0)} /><span>{label}</span></label>
          {:else}
            <label><span>{label}</span>
              <input type="range" {min} {max} step={step ?? 0.01} value={ctiming[key]}
                oninput={(e) => (ctiming[key] = +e.currentTarget.value)} />
              <output>{ctiming[key].toFixed(step && step >= 1 ? 0 : 2)}</output></label>
          {/if}
        {/each}
        <menu>
          <li><button type="button" disabled={choreo} onclick={beatOnce}
            title="run a single beat" aria-label="run a single beat">▶ beat</button></li>
          {#each Object.keys(rig.montages) as name, i}
            <li><button type="button" onclick={() => playMontage(name)}
              title={montageLabel(name)} aria-label={montageLabel(name)}>
              {`🌊${i+1}`}</button></li>
          {/each}
        </menu>
      </fieldset>

      <fieldset>
        <legend>music — {mkey}</legend>
        <label>
          <span>style</span>
          <select value={mstyle} onchange={(e) => pickStyle(e.currentTarget.value)}>
            {#each MUSIC_STYLE_NAMES as s}<option value={s}>{s}</option>{/each}
          </select>
        </label>
        <label>
          <span>root</span>
          <select bind:value={mroot}>
            {#each MUSIC_ROOT_NAMES as r}<option value={r}>{r}</option>{/each}
          </select>
        </label>
        <label>
          <span>scale</span>
          <select bind:value={mscale}>
            {#each MUSIC_SCALE_NAMES as s}<option value={s}>{s}</option>{/each}
          </select>
        </label>
        {#each MUSIC_CTL as [key, label, min, max, step]}
          {#if min === 0 && max === 1 && step === 1}
            <label><input type="checkbox" checked={!!mus[key]}
              onchange={(e) => (mus[key] = e.currentTarget.checked ? 1 : 0)} /><span>{label}</span></label>
          {:else}
            <label><span>{label}</span>
              <input type="range" {min} {max} step={step ?? 0.01} value={mus[key]}
                oninput={(e) => (mus[key] = +e.currentTarget.value)} />
              <output>{mus[key].toFixed(step && step >= 1 ? 0 : 2)}</output></label>
          {/if}
        {/each}
        {#each MOVE_CTL as [key, label, min, max, step]}
          {#if min === 0 && max === 1 && step === 1}
            <label><input type="checkbox" checked={!!move[key]}
              onchange={(e) => (move[key] = e.currentTarget.checked ? 1 : 0)} /><span>{label}</span></label>
          {:else}
            <label><span>{label}</span>
              <input type="range" {min} {max} step={step ?? 0.01} value={move[key]}
                oninput={(e) => (move[key] = +e.currentTarget.value)} />
              <output>{move[key].toFixed(step && step >= 1 ? 0 : 2)}</output></label>
          {/if}
        {/each}
        {#each LAYERS as [key, label]}
          <label><input type="checkbox" bind:checked={layers[key]} /><span>{label}</span></label>
        {/each}
      </fieldset>
{/snippet}

<MechViewer bind:this={viewer} figure={ATLAS} icon={Bot} tabs={TABS} {panel} {overlay} onframe={frame} />

<style>
  :global(section > menu.sound) { top: 3rem; }
  :global(section > menu.sound button svg) { width: 20px; height: 20px; display: block; }
</style>
