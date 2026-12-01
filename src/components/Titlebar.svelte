<script lang="ts">
  import { onMount } from "svelte";

  import { DAY_MS } from "../lib/format.js";
  import { getPlatform, invoke, on, send } from "../lib/ipc.js";
  import { accessDeniedKeys } from "../lib/accessDenied.js";
  import { locale, tr, type MessageKey } from "../lib/i18n.js";
  import { useInterval } from "../lib/timers.js";
  import { APP_LOGO_URL } from "../lib/assetUrls.js";
  import WfmStatusPill from "./market/WfmStatusPill.svelte";
  import {
    applyOverlaySettingsResponse,
    ensureOverlaySettingsLoaded,
    overlaySettings,
  } from "../stores/overlaySettings.js";
  import { themeSettings } from "../stores/theme.js";
  import { DEFAULT_APP_NAME } from "../config/themeDefaults.js";
  import type { HelperStatus } from "../types/ipc.js";

  const HELPER_STATUS_POLL_MS = 5_000;
  const INVENTORY_OLD_MS = 60 * 60 * 1000;
  const deniedKeys = accessDeniedKeys(getPlatform());

  $: logoUrl = $themeSettings.branding.logoDataUrl;
  $: appName = $themeSettings.branding.appName || DEFAULT_APP_NAME;

  let helperStatus: HelperStatus | null = null;
  let inventorySource: string | null = null;
  let runningHelper = false;
  $: withoutInventory = inventorySource === "none";
  $: isHelperSource = inventorySource === "helper";

  // Show just the clock time, plus the date once the data is over a day old.
  function formatHelperTime(ms: number | null, localeCode: string): string {
    if (!ms) return "";
    const d = new Date(ms);
    const time = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    if (Date.now() - ms > DAY_MS) {
      return `${d.toLocaleDateString(localeCode, { month: "short", day: "numeric" })}, ${time}`;
    }
    return time;
  }

  $: helperInventoryIsOld =
    Boolean(helperStatus?.inventoryLastModified) &&
    Date.now() - Number(helperStatus?.inventoryLastModified) > INVENTORY_OLD_MS;

  function helperStatusMessage(
    status: HelperStatus | null,
    isOld: boolean,
    localeCode: string,
  ): { key: MessageKey; params?: Record<string, string | number> } {
    if (!status) return { key: "titlebar.status.unknown" };
    if (status.running) return { key: "titlebar.status.refreshing" };
    if (status.inventoryLastModified) {
      const time = formatHelperTime(status.inventoryLastModified, localeCode);
      return { key: isOld ? "titlebar.status.old" : "titlebar.status.ok", params: { time } };
    }
    if (!status.exeFound) return { key: "titlebar.status.helperNotFound" };
    if (status.lastRunReason === "access-denied") return { key: deniedKeys.status };
    if (status.lastRunReason === "not-logged-in") return { key: "titlebar.status.waitingLogin" };
    if (status.lastRunReason === "token-not-found") return { key: "titlebar.status.tokenNotFound" };
    if (status.lastRunReason === "game-not-running") {
      return { key: "titlebar.status.gameNotRunning" };
    }
    return { key: "titlebar.status.dataMissing" };
  }

  function helperTooltipKey(status: HelperStatus | null): MessageKey {
    if (!status?.exeFound) return "titlebar.tooltip.helperNotFound";
    if (status.lastRunReason === "access-denied") return deniedKeys.detail;
    if (status.lastRunReason === "not-logged-in") return "titlebar.tooltip.notLoggedIn";
    if (status.lastRunReason === "token-not-found") return "titlebar.tooltip.tokenNotFound";
    if (status.lastRunReason === "game-not-running") return "titlebar.tooltip.gameNotRunning";
    return "titlebar.tooltip.active";
  }

  function computeHelperDotClass(status: HelperStatus | null, isOld: boolean): string {
    if (!status) return "bg-text-muted";
    if (status.running) return "bg-warning";
    if (status.inventoryLastModified) return isOld ? "bg-warning-dim" : "bg-success";
    return "bg-danger";
  }

  $: helperRefreshing = runningHelper || (!withoutInventory && (helperStatus?.running ?? false));
  $: statusMessage = withoutInventory
    ? { key: "settings.inventorySourceNone" as const }
    : helperRefreshing
      ? { key: "titlebar.status.refreshing" as const }
      : helperStatusMessage(helperStatus, helperInventoryIsOld, $locale);
  $: helperStatusText = $tr(statusMessage.key, statusMessage.params);
  $: helperBaseTooltip = $tr(
    withoutInventory ? "setup.source.none.desc" : helperTooltipKey(helperStatus),
  );
  $: helperTooltipText = isHelperSource
    ? helperRefreshing
      ? $tr("titlebar.status.refreshing")
      : `${helperBaseTooltip} - ${$tr("titlebar.tooltip.clickToRefresh")}`
    : helperBaseTooltip;
  $: helperDotClass = withoutInventory
    ? "bg-text-muted"
    : helperRefreshing
      ? "bg-warning"
      : computeHelperDotClass(helperStatus, helperInventoryIsOld);
  $: helperDotPulse = helperRefreshing;

  async function triggerHelperRefresh(): Promise<void> {
    if (!isHelperSource || helperRefreshing) return;
    runningHelper = true;
    try {
      await invoke("runHelperNow");
      helperStatus = await invoke("getHelperStatus");
    } catch {
      // Refresh status will settle on the next poll if IPC fails.
    } finally {
      runningHelper = false;
    }
  }

  let togglingOverlays = false;
  $: overlaysEnabled = $overlaySettings.overlaysEnabled !== false;
  $: overlaysHotkey =
    $overlaySettings.overlaysToggleHotkeyEnabled && $overlaySettings.overlaysToggleHotkey
      ? $overlaySettings.overlaysToggleHotkey
      : "";
  $: overlayToggleTooltip = overlaysHotkey
    ? $tr(overlaysEnabled ? "titlebar.tooltip.overlayOn" : "titlebar.tooltip.overlayOff", {
        hotkey: overlaysHotkey,
      })
    : $tr(
        overlaysEnabled
          ? "titlebar.tooltip.overlayOnNoHotkey"
          : "titlebar.tooltip.overlayOffNoHotkey",
      );

  async function toggleOverlaysEnabled(): Promise<void> {
    if (togglingOverlays) return;
    togglingOverlays = true;
    const next = !overlaysEnabled;
    try {
      const saved = await invoke("setOverlaySettings", { overlaysEnabled: next });
      if (saved) applyOverlaySettingsResponse(saved);
    } catch {
      // Keep the last confirmed state on save failure.
    } finally {
      togglingOverlays = false;
    }
  }

  function isEditableEventTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    if (target.isContentEditable) return true;
    const tag = target.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
  }

  function matchesAcceleratorKey(accelerator: string, event: KeyboardEvent): boolean {
    const parts = accelerator
      .split("+")
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length === 0) return false;
    let ctrl = false;
    let alt = false;
    let shift = false;
    let meta = false;
    let main: string | null = null;
    for (const part of parts) {
      switch (part.toLowerCase()) {
        case "control":
        case "ctrl":
        case "commandorcontrol":
        case "command":
        case "cmd":
          ctrl = true;
          break;
        case "alt":
        case "option":
          alt = true;
          break;
        case "shift":
          shift = true;
          break;
        case "super":
        case "meta":
          meta = true;
          break;
        default:
          if (main !== null) return false;
          main = part.toLowerCase();
      }
    }
    if (!main) return false;
    if (
      event.ctrlKey !== ctrl ||
      event.altKey !== alt ||
      event.shiftKey !== shift ||
      event.metaKey !== meta
    ) {
      return false;
    }
    let key = event.key;
    if (key === " ") key = "space";
    else if (key.startsWith("Arrow")) key = key.slice(5);
    return key.toLowerCase() === main;
  }

  function onWindowKeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.repeat || !overlaysHotkey) return;
    if (isEditableEventTarget(event.target)) return;
    if (!matchesAcceleratorKey(overlaysHotkey, event)) return;
    event.preventDefault();
    void toggleOverlaysEnabled();
  }

  onMount(() => {
    void ensureOverlaySettingsLoaded();
    let sourceUpdated = false;
    const unsubscribe = on("inventory-status-updated", (status) => {
      sourceUpdated = true;
      inventorySource = status.source;
    });
    void invoke("getInventoryStatus")
      .then((status) => {
        if (!sourceUpdated) inventorySource = status.source;
      })
      .catch(() => {});
    const refreshHelperStatus = (): void => {
      invoke("getHelperStatus")
        .then((status) => {
          helperStatus = status;
        })
        .catch(() => {});
    };

    const stop = useInterval(refreshHelperStatus, HELPER_STATUS_POLL_MS, { immediate: true });
    return () => {
      unsubscribe();
      stop();
    };
  });
</script>

<svelte:window on:keydown={onWindowKeydown} />

<header
  class="z-50 flex h-[var(--titlebar-height)] select-none items-center justify-between border-b border-border bg-bg-deep app-region-drag"
>
  <div class="flex min-w-0 items-center gap-2 pl-3.5">
    <img
      src={logoUrl || APP_LOGO_URL}
      alt={$tr("titlebar.logoAlt")}
      class="h-4 w-4 object-contain"
    />
    <span class="shrink-0 font-display text-xs font-semibold tracking-wide text-text-secondary">
      {appName}
    </span>
    {#if isHelperSource}
      <button
        type="button"
        class="app-region-no-drag inline-flex min-w-0 cursor-pointer items-center gap-1 rounded border border-border-subtle bg-surface-hover px-2 py-0.5 text-[10px] text-text-muted transition-colors duration-150 hover:border-border hover:text-text-secondary disabled:cursor-wait disabled:opacity-80"
        title={helperTooltipText}
        aria-label={helperTooltipText}
        disabled={helperRefreshing}
        data-titlebar-helper-refresh
        on:click={() => void triggerHelperRefresh()}
      >
        <span
          class="inline-block h-1.5 w-1.5 shrink-0 rounded-full {helperDotClass} {helperDotPulse
            ? 'animate-pulse'
            : ''}"
        ></span>
        <span class="overflow-hidden text-ellipsis whitespace-nowrap max-w-48"
          >{helperStatusText}</span
        >
        <svg
          class="h-2.5 w-2.5 shrink-0 opacity-75 {helperRefreshing ? 'animate-spin' : ''}"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M13.5 8a5.5 5.5 0 1 1-1.4-3.7" />
          <path d="M13.5 2.5v3h-3" />
        </svg>
      </button>
    {:else}
      <span
        class="inline-flex min-w-0 items-center gap-1 rounded border border-border-subtle bg-surface-hover px-2 py-0.5 text-[10px] text-text-muted"
        title={helperTooltipText}
      >
        <span
          class="inline-block h-1.5 w-1.5 rounded-full {helperDotClass} {helperDotPulse
            ? 'animate-pulse'
            : ''}"
        ></span>
        <span class="overflow-hidden text-ellipsis whitespace-nowrap max-w-48"
          >{helperStatusText}</span
        >
      </span>
    {/if}
  </div>
  <!-- ml-auto, because justify-between centres a third child. -->
  <div class="app-region-no-drag ml-auto flex items-center gap-1.5 pr-2">
    <button
      type="button"
      class="inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded border px-2 py-0.5 text-[10px] font-semibold transition-colors duration-150 {overlaysEnabled
        ? 'border-success-dim bg-success-bg text-success hover:border-success'
        : 'border-danger-dim bg-danger-bg text-danger hover:border-danger'}"
      title={overlayToggleTooltip}
      aria-label={overlayToggleTooltip}
      aria-pressed={overlaysEnabled}
      data-titlebar-overlays-toggle
      data-overlays-enabled={overlaysEnabled ? "true" : "false"}
      on:click={() => void toggleOverlaysEnabled()}
    >
      <svg
        class="h-3 w-3 shrink-0"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        aria-hidden="true"
      >
        <path d="M8 2.2v5.2" />
        <path d="M4.6 4.4a5.4 5.4 0 1 0 6.8 0" />
      </svg>
      <span class="whitespace-nowrap">
        {overlaysEnabled ? $tr("titlebar.overlayOn") : $tr("titlebar.overlayOff")}
      </span>
    </button>
    <WfmStatusPill />
  </div>
  <div class="app-region-no-drag flex">
    <button
      class="flex h-[var(--titlebar-height)] w-[var(--size-titlebar-control)] cursor-pointer items-center justify-center border-0 bg-transparent text-text-secondary transition-[color,background-color] duration-150 hover:bg-bg-hover hover:text-text-primary"
      title={$tr("titlebar.minimize")}
      on:click={() => send("window-minimize")}
    >
      <svg class="h-3 w-3" viewBox="0 0 12 12"
        ><line x1="2" y1="6" x2="10" y2="6" stroke="currentColor" stroke-width="1.2" /></svg
      >
    </button>
    <button
      class="flex h-[var(--titlebar-height)] w-[var(--size-titlebar-control)] cursor-pointer items-center justify-center border-0 bg-transparent text-text-secondary transition-[color,background-color] duration-150 hover:bg-bg-hover hover:text-text-primary"
      title={$tr("titlebar.maximize")}
      on:click={() => send("window-maximize")}
    >
      <svg class="h-3 w-3" viewBox="0 0 12 12"
        ><rect
          x="2"
          y="2"
          width="8"
          height="8"
          fill="none"
          stroke="currentColor"
          stroke-width="1.2"
        /></svg
      >
    </button>
    <button
      class="flex h-[var(--titlebar-height)] w-[var(--size-titlebar-control)] cursor-pointer items-center justify-center border-0 bg-transparent text-text-secondary transition-[color,background-color] duration-150 hover:bg-danger hover:text-text-primary"
      title={$tr("common.close")}
      on:click={() => send("window-close")}
    >
      <svg class="h-3 w-3" viewBox="0 0 12 12">
        <line x1="2" y1="2" x2="10" y2="10" stroke="currentColor" stroke-width="1.2" />
        <line x1="10" y1="2" x2="2" y2="10" stroke="currentColor" stroke-width="1.2" />
      </svg>
    </button>
  </div>
</header>
