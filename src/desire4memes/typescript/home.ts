import { ZodSafeParseResult } from "zod";
import { Meme, MemeIndex, MemeIndexSchema, Masonry, renderMemeImage, createMemeCard } from "./meme_card.js";

type FeedOrder = "trending" | "recent" | "popular";

// Endpoint for each tab. Trending and Popular have no backend yet.
// Recent asks for the page before the last meme shown; until /api/newest
// supports ?before=, it returns the same first page, nothing new comes
// back, and infinite scroll stops after one page.
const FEED_URL: Record<FeedOrder, ((before: number | null) => string) | null> = {
    trending: null,
    recent: (before) => before === null ? "/api/newest" : `/api/newest?before=${before}`,
    popular: null
};

let masonry: Masonry;
let order: FeedOrder = "recent";
let seenIds = new Set<number>();
let lastId: number | null = null;
let loading = false;
let exhausted = false;
let feedVersion = 0;   // bumps when the tab changes, so stale fetches are ignored

const elements = {
    feed: null as HTMLElement | null,
    empty: null as HTMLElement | null,
    unavailable: null as HTMLElement | null,
    spinner: null as HTMLElement | null,
    sentinel: null as HTMLElement | null
};

async function fetchMemes(url: string): Promise<MemeIndex | null> {
    const response: Response = await fetch(url);
    if (!response.ok) { console.error(`HTTP ${response.status} ${response.statusText}`); return null; }

    const json: unknown = await response.json();
    const result: ZodSafeParseResult<MemeIndex> = MemeIndexSchema.safeParse(json);
    if (!result.success) { console.error("Error: " + result.error); return null; }

    return result.data;
}

async function loadNextPage() {
    const urlFor = FEED_URL[order];
    if (loading || exhausted || urlFor === null) return;

    loading = true;
    const version = feedVersion;
    elements.spinner?.classList.remove("d-none");

    const index = await fetchMemes(urlFor(lastId));
    if (version !== feedVersion) return;

    const fresh: Meme[] = (index?.data ?? []).filter(meme => !seenIds.has(meme.id));
    if (fresh.length === 0) exhausted = true;

    // Render in parallel, then place in order so the feed keeps its sort.
    const images = await Promise.all(fresh.map(renderMemeImage));
    for (let i = 0; i < fresh.length; i++) {
        const card = await createMemeCard(fresh[i], images[i]);
        if (version !== feedVersion) return;
        seenIds.add(fresh[i].id);
        lastId = fresh[i].id;
        masonry.add(card);
    }

    elements.spinner?.classList.add("d-none");
    elements.empty?.classList.toggle("d-none", masonry.size > 0 || !exhausted);
    loading = false;

    // The observer only fires when the sentinel enters the viewport, so
    // keep loading while it is still on screen after this page.
    if (!exhausted && sentinelNearViewport()) loadNextPage();
}

function sentinelNearViewport(): boolean {
    if (!elements.sentinel) return false;
    return elements.sentinel.getBoundingClientRect().top < window.innerHeight + 400;
}

function switchOrder(next: FeedOrder) {
    order = next;
    feedVersion++;
    seenIds = new Set();
    lastId = null;
    loading = false;
    exhausted = false;

    masonry.clear();
    elements.empty?.classList.add("d-none");
    elements.spinner?.classList.add("d-none");

    const available = FEED_URL[order] !== null;
    elements.unavailable?.classList.toggle("d-none", available);
    if (elements.unavailable) {
        const label = elements.unavailable.querySelector("[data-order-label]");
        if (label) label.textContent = order.charAt(0).toUpperCase() + order.slice(1);
    }

    if (available) loadNextPage();
}

document.addEventListener("DOMContentLoaded", () => {
    elements.feed = document.getElementById("meme_feed");
    elements.empty = document.getElementById("feed_empty");
    elements.unavailable = document.getElementById("feed_unavailable");
    elements.spinner = document.getElementById("feed_spinner");
    elements.sentinel = document.getElementById("feed_sentinel");

    if (!(elements.feed instanceof HTMLElement)) { console.error("Error: Cannot find meme feed"); return; }
    masonry = new Masonry(elements.feed);

    // Feed tabs (Bootstrap radio button group)
    document.querySelectorAll<HTMLInputElement>("input[name='feed_order']").forEach(radio => {
        radio.addEventListener("change", () => { if (radio.checked) switchOrder(radio.value as FeedOrder); });
    });

    // Search: no backend yet
    const search = document.getElementById("feed_search");
    if (search instanceof HTMLFormElement) {
        search.addEventListener("submit", (event) => {
            event.preventDefault();
            // TODO: search endpoint
        });
    }

    // Infinite scroll: load more when the sentinel under the grid nears the viewport.
    if (elements.sentinel instanceof HTMLElement) {
        const observer = new IntersectionObserver((entries) => {
            if (entries.some(entry => entry.isIntersecting)) loadNextPage();
        }, { rootMargin: "400px 0px" });
        observer.observe(elements.sentinel);
    }

    switchOrder(order);
});
