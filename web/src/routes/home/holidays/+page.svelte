<!-- Réglages › Vacances scolaires: the header with the zone and the holiday running or coming (or « Désactivées »),
     then HolidaysPanel (the zone choice, the académies of each zone, the upcoming holidays, the calendar's source,
     the way to Programme). -->
<script lang="ts">
  import HolidaysPanel from '#lib/components/settings/HolidaysPanel.svelte';
  import SettingsHeader from '#lib/components/settings/SettingsHeader.svelte';
  import { m } from '#lib/i18n/index.js';

  let stateLine = $state<string | null>(null);
</script>

<svelte:head><title>{m.page.title(m.holidays.title)}</title></svelte:head>

<div class="page">
  <SettingsHeader title={m.holidays.title} back state={stateLine} vt="home-holidays" />
  <HolidaysPanel onstate={(s) => (stateLine = s)} />
</div>

<style>
  .page {
    display: grid;
    gap: 12px;
    max-width: 720px;
    min-width: 0;
  }
  .page > :global(.sh) {
    margin-bottom: 8px;
  }
</style>
