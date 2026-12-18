<script lang="ts">
  import Tableau from '#lib/components/dashboard/Tableau.svelte';
  import WallView from '#lib/components/dashboard/WallView.svelte';
  import { devicePrefs } from '#lib/stores/devicePrefs.svelte.js';

  let { children } = $props();
  // Maison's tableau, or « Écran maison » on a device where the owner turned it on (Réglages › Cet appareil; never
  // chosen from the viewport). A room opens as a sheet over either (or over any other page): the sheet lives in the
  // root layout, driven by `?sheet=<id>`, so the tableau never re-renders under it (Tableau §4 « Room sheet »).
</script>

{#if devicePrefs.wallMode}<WallView />{:else}<Tableau />{/if}
{@render children()}
