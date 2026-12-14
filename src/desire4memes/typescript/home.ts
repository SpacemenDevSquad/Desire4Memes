import { ZodSafeParseResult } from "zod";
import { Meme, MemeIndex, MemeIndexSchema, Masonry, renderMemeImage, createMemeCard } from "./meme_card.js";

// Home feed: newest memes first. It starts with the 10 newest; when the user
// scrolls to the very bottom, a spinner shows and the next 10 load. If a page of
// memes doesn't fill the screen (nothing to scroll), the next 10 load straight away
// until it does. The search box narrows the feed to memes whose title, description
// or text on the meme contains every word typed (the server does the matching),
// and loads the same way.

const SEARCH_DELAY = 300;   // ms after the last keystroke before searching

let masonry: Masonry;
let query = "";
let seenIds = new Set<number>();
let lastId: number | null = null;
let loading = false;
let exhausted = false;
let feedVersion = 0;   // bumps when the search changes, so stale fetches are ignored

const elements = {
    feed: null as HTMLElement | null,
    spinner: null as HTMLElement | null,
    sentinel: null as HTMLElement | null,
    empty: null as HTMLElement | null,
    end: null as HTMLElement | null
};

function feedURL(before: number | null): string {
    const params = new URLSearchParams();
    if (before !== null) params.set("before", String(before));
    if (query !== "") params.set("q", query);
    const search = params.toString();
    return search === "" ? "/api/newest" : `/api/newest?${search}`;
}

async function fetchMemes(url: string): Promise<MemeIndex | null> {
    try {
        const response: Response = await fetch(url);
        if (!response.ok) { console.error(`HTTP ${response.status} ${response.statusText}`); return null; }

        const json: unknown = await response.json();
        const result: ZodSafeParseResult<MemeIndex> = MemeIndexSchema.safeParse(json);
        if (!result.success) { console.error("Error: " + result.error); return null; }

        return result.data;
    } catch (error) {
        console.error("Error loading memes:", error);
        return null;
    }
}

// Once nothing more can load: "No memes found" if the feed is empty,
// otherwise the end-of-feed message under the last meme
function showEmptyState() {
    elements.end?.classList.toggle("d-none", !(exhausted && masonry.size > 0));

    const empty = elements.empty;
    if (!empty) return;
    const isEmpty = exhausted && masonry.size === 0;
    empty.classList.toggle("d-none", !isEmpty);
    if (!isEmpty) return;

    const title = empty.querySelector("[data-empty-title]");
    const text = empty.querySelector("[data-empty-text]");
    if (title) title.textContent = query === "" ? "No memes yet" : "No memes found";
    if (text) text.textContent = query === ""
        ? "Be the first to post one!"
        : `Nothing matches “${query}”. Try different words.`;
}

async function loadNextPage() {
    if (loading || exhausted) return;

    loading = true;
    const version = feedVersion;
    elements.spinner?.classList.remove("d-none");

    const index = await fetchMemes(feedURL(lastId));
    if (version !== feedVersion) return;

    const fresh: Meme[] = (index?.data ?? []).filter(meme => !seenIds.has(meme.id));
    if (fresh.length === 0) exhausted = true;

    // Render in parallel, then place in order so the feed stays newest first.
    const images = await Promise.all(fresh.map(renderMemeImage));
    for (let i = 0; i < fresh.length; i++) {
        const card = await createMemeCard(fresh[i], images[i], elements.feed?.dataset.loginUrl);
        if (version !== feedVersion) return;
        seenIds.add(fresh[i].id);
        lastId = fresh[i].id;
        masonry.add(card);
    }

    elements.spinner?.classList.add("d-none");
    loading = false;
    showEmptyState();

    // The observer only fires when the sentinel comes into view. If it's still in view
    // after this page (the memes didn't fill the screen, so there's nothing to scroll),
    // load the next page now.
    if (!exhausted && sentinelInView()) loadNextPage();
}

// The sentinel sits under the grid, so it's in view at the very bottom of the page
function sentinelInView(): boolean {
    if (!elements.sentinel) return false;
    return elements.sentinel.getBoundingClientRect().top <= window.innerHeight;
}

// Start the feed over for a new search ("" = every meme)
function search(next: string) {
    next = next.trim();
    if (next === query) return;   // e.g. Enter after the delayed search already ran

    query = next;
    feedVersion++;
    seenIds = new Set();
    lastId = null;
    loading = false;
    exhausted = false;

    masonry.clear();
    elements.empty?.classList.add("d-none");
    elements.end?.classList.add("d-none");
    elements.spinner?.classList.add("d-none");

    // Keep the search in the address bar, so reloading or sharing the link keeps it
    const url = new URL(window.location.href);
    if (query === "") url.searchParams.delete("q");
    else url.searchParams.set("q", query);
    history.replaceState(null, "", url);

    loadNextPage();
}

document.addEventListener("DOMContentLoaded", () => {
    elements.feed = document.getElementById("meme_feed");
    elements.spinner = document.getElementById("feed_spinner");
    elements.sentinel = document.getElementById("feed_sentinel");
    elements.empty = document.getElementById("feed_empty");
    elements.end = document.getElementById("feed_end");

    if (!(elements.feed instanceof HTMLElement)) { console.error("Error: Cannot find meme feed"); return; }
    masonry = new Masonry(elements.feed);

    // Search: on Enter, and shortly after typing stops (clearing the box shows every meme again)
    const form = document.getElementById("feed_search");
    const input = document.getElementById("feed_search_input");
    if (form instanceof HTMLFormElement && input instanceof HTMLInputElement) {
        let timer: number | undefined;
        form.addEventListener("submit", (event) => {
            event.preventDefault();
            window.clearTimeout(timer);
            search(input.value);
        });
        input.addEventListener("input", () => {
            window.clearTimeout(timer);
            timer = window.setTimeout(() => search(input.value), SEARCH_DELAY);
        });
    }

    // Infinite scroll: load the next 10 when the user reaches the very bottom (the sentinel shows)
    if (elements.sentinel instanceof HTMLElement) {
        const observer = new IntersectionObserver((entries) => {
            if (entries.some(entry => entry.isIntersecting)) loadNextPage();
        });
        observer.observe(elements.sentinel);
    }

    // The page may open with ?q= (a shared or reloaded search); the template filled the box
    query = input instanceof HTMLInputElement ? input.value.trim() : "";
    loadNextPage();
});
