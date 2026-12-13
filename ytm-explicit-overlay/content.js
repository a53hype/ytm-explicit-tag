(() => {
  // Change to " [E]" if you prefer plain ASCII brackets over the Unicode badge
  const EXPLICIT_TAG = " 🅴";

  const NativeMediaMetadata = window.MediaMetadata;
  const descriptor =
    window.MediaSession &&
    Object.getOwnPropertyDescriptor(MediaSession.prototype, "metadata");

  if (!NativeMediaMetadata || !descriptor || !descriptor.set) return;

  const originalGet = descriptor.get;
  const originalSet = descriptor.set;
  let lastRaw = null;

  function isCurrentTrackExplicit() {
    const playerBar = document.querySelector("ytmusic-player-bar");
    if (!playerBar) return false;

    // 1. Check Polymer badge data directly on the player bar
    const badges = playerBar.badges || playerBar.__data?.badges;
    if (Array.isArray(badges)) {
      const hasBadgeData = badges.some(
        (b) =>
          b?.musicInlineBadgeRenderer?.icon?.iconType ===
          "MUSIC_EXPLICIT_BADGE"
      );
      if (hasBadgeData) return true;
    }

    // 2. Fallback: check visible Explicit badge elements in the player bar DOM
    const candidates = playerBar.querySelectorAll(
      '[aria-label="Explicit" i], [title="Explicit" i], yt-icon[icon*="explicit" i], yt-icon.explicit-badge'
    );

    for (const el of candidates) {
      if (el.hasAttribute("hidden") || el.closest("[hidden]")) continue;
      const style = window.getComputedStyle(el);
      if (style.display !== "none" && style.visibility !== "hidden") {
        return true;
      }
    }

    return false;
  }

  function buildMetadata(raw) {
    const baseTitle = (raw.title || "").replace(/(?:\s*🅴)+$/u, "");
    const explicit = isCurrentTrackExplicit();
    const finalTitle =
      explicit && baseTitle ? `${baseTitle}${EXPLICIT_TAG}` : baseTitle;

    return new NativeMediaMetadata({
      title: finalTitle,
      artist: raw.artist || "",
      album: raw.album || "",
      artwork: raw.artwork ? raw.artwork.map((item) => ({ ...item })) : [],
    });
  }

  function syncMetadata() {
    if (!lastRaw || !navigator.mediaSession) return;
    const updated = buildMetadata(lastRaw);
    if (navigator.mediaSession.metadata?.title !== updated.title) {
      originalSet.call(navigator.mediaSession, updated);
    }
  }

  // Intercept YouTube Music's updates to navigator.mediaSession.metadata
  Object.defineProperty(MediaSession.prototype, "metadata", {
    configurable: true,
    enumerable: true,
    get() {
      return originalGet.call(this);
    },
    set(value) {
      if (!value) {
        lastRaw = null;
        return originalSet.call(this, value);
      }

      lastRaw = {
        title: value.title || "",
        artist: value.artist || "",
        album: value.album || "",
        artwork: value.artwork ? value.artwork.map((item) => ({ ...item })) : [],
      };

      const result = originalSet.call(this, buildMetadata(lastRaw));

      // Re-check shortly after in case the player bar badge renders after metadata is set
      setTimeout(syncMetadata, 250);
      setTimeout(syncMetadata, 800);
      return result;
    },
  });

  // Watch ytmusic-player-bar so badge visibility changes immediately update the overlay
  function attachPlayerBarObserver(playerBar) {
    const barObserver = new MutationObserver(() => syncMetadata());
    barObserver.observe(playerBar, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["hidden", "title", "aria-label", "icon", "style", "class"],
    });
    syncMetadata();
  }

  const bootObserver = new MutationObserver(() => {
    const playerBar = document.querySelector("ytmusic-player-bar");
    if (playerBar) {
      bootObserver.disconnect();
      attachPlayerBarObserver(playerBar);
    }
  });

  bootObserver.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
})();
