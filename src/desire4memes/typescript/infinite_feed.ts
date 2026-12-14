import { ZodSafeParseResult } from "zod";
import { Meme, MemeIndex, MemeIndexSchema, Masonry, renderMemeImage, createMemeCard } from "./meme_card.js";

// ---------------------------------------------------------------
// End-of-feed messages
// One is picked at random each time a feed runs out of memes (Home, searches
// and profiles). Add your own phrases to the list.
// ---------------------------------------------------------------

export const END_OF_FEED_MESSAGES: readonly string[] = [
    "You've done enough scrolling. Go touch some grass.",
    "You have those HUMA assignments due, don't you?"
];

export function randomEndOfFeedMessage(): string {
    return END_OF_FEED_MESSAGES[Math.floor(Math.random() * END_OF_FEED_MESSAGES.length)] ?? "";
}


// ---------------------------------------------------------------
// Infinite scroll for a masonry grid of meme cards
// Starts with the newest 10. When the user reaches the very bottom (the sentinel
// under the grid comes into view), the spinner shows and the next 10 load. If a
// page doesn't fill the screen, so there's nothing to scroll, the next page loads
// straight away until it does. When no more memes come back, the end message shows
// (or onFinished reports an empty feed, for the page's own "nothing here" message).
// ---------------------------------------------------------------

export type InfiniteFeedOptions = {
    grid: HTMLElement,                          // the masonry row (with [data-masonry-column] children)
    spinner: HTMLElement | null,                // shown while a page loads
    sentinel: HTMLElement | null,               // under the grid; reaching it loads the next page
    end: HTMLElement | null,                    // the end-of-feed message, under the last meme
    urlFor: (before: number | null) => string,  // URL of the page after the meme with id `before` (null: first page)
    onFinished?: (memeCount: number) => void,   // called when the feed runs out
};

export class InfiniteFeed {
    private masonry: Masonry;
    private options: InfiniteFeedOptions;
    private seenIds = new Set<number>();
    private lastId: number | null = null;
    private loading = false;
    private exhausted = false;
    private version = 0;   // bumps on reset, so stale fetches are ignored

    constructor(options: InfiniteFeedOptions) {
        this.options = options;
        this.masonry = new Masonry(options.grid);

        if (options.sentinel) {
            const observer = new IntersectionObserver((entries) => {
                if (entries.some(entry => entry.isIntersecting)) this.loadNextPage();
            });
            observer.observe(options.sentinel);
        }
    }

    get size(): number {
        return this.masonry.size;
    }

    // Start over, optionally from a different URL (e.g. a new search), and load the first page
    reset(urlFor?: (before: number | null) => string) {
        if (urlFor) this.options.urlFor = urlFor;
        this.version++;
        this.seenIds = new Set();
        this.lastId = null;
        this.loading = false;
        this.exhausted = false;

        this.masonry.clear();
        this.options.spinner?.classList.add("d-none");
        this.options.end?.classList.add("d-none");

        this.loadNextPage();
    }

    async loadNextPage() {
        if (this.loading || this.exhausted) return;

        this.loading = true;
        const version = this.version;
        this.options.spinner?.classList.remove("d-none");

        const index = await fetchMemes(this.options.urlFor(this.lastId));
        if (version !== this.version) return;

        const fresh: Meme[] = (index?.data ?? []).filter(meme => !this.seenIds.has(meme.id));
        if (fresh.length === 0) this.exhausted = true;

        // Render in parallel, then place in order so the feed stays newest first.
        const loginURL = this.options.grid.dataset.loginUrl;
        const images = await Promise.all(fresh.map(renderMemeImage));
        for (let i = 0; i < fresh.length; i++) {
            const card = await createMemeCard(fresh[i], images[i], loginURL);
            if (version !== this.version) return;
            this.seenIds.add(fresh[i].id);
            this.lastId = fresh[i].id;
            this.masonry.add(card);
        }

        this.options.spinner?.classList.add("d-none");
        this.loading = false;

        if (this.exhausted) {
            this.showEnd();
            return;
        }

        // The observer only fires when the sentinel comes into view. If it's still in view
        // after this page (nothing to scroll yet), load the next page now.
        if (this.sentinelInView()) this.loadNextPage();
    }

    private showEnd() {
        const end = this.options.end;
        if (end && this.masonry.size > 0) {
            end.textContent = randomEndOfFeedMessage();
            end.classList.remove("d-none");
        }
        this.options.onFinished?.(this.masonry.size);
    }

    // The sentinel sits under the grid, so it's in view at the very bottom of the page
    private sentinelInView(): boolean {
        const sentinel = this.options.sentinel;
        if (!sentinel) return false;
        return sentinel.getBoundingClientRect().top <= window.innerHeight;
    }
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
