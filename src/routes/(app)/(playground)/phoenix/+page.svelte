<script>
  import MechViewer from "#lib/components/mech-viewer.svelte";
  import { PHOENIX } from "#lib/mech/phoenix/figure.js";
  import Fire from "$icons/remix/fire.svg?raw";
</script>

<svelte:head><title>Phoenix</title></svelte:head>

<MechViewer figure={PHOENIX} icon={Fire} />
