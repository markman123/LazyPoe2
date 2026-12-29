<script setup lang="ts">
// A unique's price on poe.ninja and how well it rolled. No verdict: a price isn't a quality.
import { computed, nextTick, ref, watch } from "vue";
import { openUrl } from "@tauri-apps/plugin-opener";
import AppIcon from "./AppIcon.vue";
import { modData } from "../mod-data";
import { loadLeagues, resolveLeague } from "../prices";
import type { ParsedItem } from "../item/parser";
import { buildsUrl, FEW_LISTINGS, findUnique, rollGrade, uniqueCategory, uniqueOverview, uniquePrice, uniqueRolls, type UniqueLine } from "../unique-prices";
import { debugLog } from "../debug";
import { t } from "../i18n";

const props = defineProps<{ item: ParsedItem; league: string; units: string[] }>();
const emit = defineEmits<{ layout: [] }>();

const category = computed(() => uniqueCategory(props.item, modData));
const rolls = computed(() => uniqueRolls(props.item));
const state = ref<"loading" | "failed" | "done">("loading");
const found = ref<UniqueLine>();
const price = ref("");
const builds = ref("");

watch(
  [() => props.item, () => props.league, () => props.units.join()],
  async () => {
    const item = props.item;
    const league = props.league;
    state.value = "loading";
    found.value = undefined;
    price.value = builds.value = "";
    if (!category.value) return;
    // An answer for an item or league no longer shown is dropped.
    const stale = () => item !== props.item || league !== props.league;
    try {
      const name = await resolveLeague(league);
      const overview = await uniqueOverview(name, category.value);
      const url = (await loadLeagues().catch(() => [])).find((l) => l.name === name)?.url;
      if (stale()) return;
      found.value = findUnique(item, modData, overview);
      if (found.value) price.value = uniquePrice(found.value.primaryValue, overview, props.units);
      if (found.value && url) builds.value = buildsUrl(url, found.value.name);
      state.value = "done";
    } catch (e) {
      debugLog(`unique price: failed: ${e}`);
      if (!stale()) state.value = "failed";
    }
    await nextTick();
    emit("layout");
  },
  { immediate: true },
);

const listings = computed(() => found.value?.listingCount ?? 0);
const variants = computed(() => !!found.value?.explicitModifiers?.some((m) => m.optional));
</script>

<template>
  <div v-if="category" class="pane unique-card">
    <p v-if="state === 'loading'" class="muted">{{ t("Reading this unique's price…") }}</p>
    <p v-else-if="state === 'failed'" class="muted">{{ t("poe.ninja didn't give this unique's price.") }}</p>
    <p v-else-if="!found" class="muted">{{ t("No poe.ninja price for this item yet.") }}</p>
    <template v-else>
      <p class="price">
        <span class="label">{{ t("Price") }}</span> <b>~{{ price }}</b>
        <span class="muted">{{ t("{n} listed", { n: listings }) }}</span>
      </p>
      <p v-if="listings < FEW_LISTINGS" class="note-warn">{{ t("Very few listings: this price is unreliable.") }}</p>
      <p v-if="variants" class="note-warn">{{ t("This unique has variants that one price can't tell apart: check the trade site.") }}</p>
      <p v-if="item.corrupted" class="note-warn">{{ t("Corrupted: its own price can differ a lot from this one.") }}</p>
    </template>
    <template v-if="rolls.length">
      <p class="label">{{ t("Where it rolled in each range") }}</p>
      <ul>
        <li v-for="(r, i) in rolls" :key="i" :title="r.lowerMayBeBetter ? t('A lower number may be better here.') : ''">
          <b :class="rollGrade(r)">{{ r.percent }}%</b> <span>{{ r.text }}</span><span v-if="r.lowerMayBeBetter" class="muted"> ↓?</span>
        </li>
      </ul>
    </template>
    <p v-if="found" class="source">
      {{ t("A typical copy's price on poe.ninja: your rolls aren't counted in it.") }}
      <a v-if="builds" :href="builds" @click.prevent="openUrl(builds)">{{ t("See who wears it") }} <AppIcon name="external-link" /></a>
    </p>
  </div>
</template>

<style scoped>
p { margin: 0; }
ul { list-style: none; margin: 0; padding: 0; }
li b { display: inline-block; min-width: 3.5em; }
.good { color: var(--good); }
.warn { color: var(--warn); }
.bad { color: var(--bad); }
.price { display: flex; align-items: center; gap: 0.5em; }
.label { color: var(--text2); }
.price b { color: var(--accent); font-size: calc(var(--u) * 1.15); font-weight: 800; }
.muted, .source { color: var(--muted); }
.source { font-size: calc(var(--u) * 0.88); margin-top: 0.25em; }
.source a { color: var(--link); text-underline-offset: 2px; cursor: pointer; }
</style>
