import { MemeIndexSchema, Masonry, renderMemeImage, createMemeCard } from "./meme_card.js";
export const END_OF_FEED_MESSAGES = [
    "You've done enough scrolling. Go touch some grass.",
    "You have those HUMA assignments due, don't you?"
];
export function randomEndOfFeedMessage() {
    return END_OF_FEED_MESSAGES[Math.floor(Math.random() * END_OF_FEED_MESSAGES.length)] ?? "";
}
export class InfiniteFeed {
    masonry;
    options;
    seenIds = new Set();
    lastId = null;
    loading = false;
    exhausted = false;
    version = 0;
    constructor(options) {
        this.options = options;
        this.masonry = new Masonry(options.grid);
        if (options.sentinel) {
            const observer = new IntersectionObserver((entries) => {
                if (entries.some(entry => entry.isIntersecting))
                    this.loadNextPage();
            });
            observer.observe(options.sentinel);
        }
    }
    get size() {
        return this.masonry.size;
    }
    reset(urlFor) {
        if (urlFor)
            this.options.urlFor = urlFor;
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
        if (this.loading || this.exhausted)
            return;
        this.loading = true;
        const version = this.version;
        this.options.spinner?.classList.remove("d-none");
        const index = await fetchMemes(this.options.urlFor(this.lastId));
        if (version !== this.version)
            return;
        const fresh = (index?.data ?? []).filter(meme => !this.seenIds.has(meme.id));
        if (fresh.length === 0)
            this.exhausted = true;
        const loginURL = this.options.grid.dataset.loginUrl;
        const images = await Promise.all(fresh.map(renderMemeImage));
        for (let i = 0; i < fresh.length; i++) {
            const card = await createMemeCard(fresh[i], images[i], loginURL);
            if (version !== this.version)
                return;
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
        if (this.sentinelInView())
            this.loadNextPage();
    }
    showEnd() {
        const end = this.options.end;
        if (end && this.masonry.size > 0) {
            end.textContent = randomEndOfFeedMessage();
            end.classList.remove("d-none");
        }
        this.options.onFinished?.(this.masonry.size);
    }
    sentinelInView() {
        const sentinel = this.options.sentinel;
        if (!sentinel)
            return false;
        return sentinel.getBoundingClientRect().top <= window.innerHeight;
    }
}
async function fetchMemes(url) {
    try {
        const response = await fetch(url);
        if (!response.ok) {
            console.error(`HTTP ${response.status} ${response.statusText}`);
            return null;
        }
        const json = await response.json();
        const result = MemeIndexSchema.safeParse(json);
        if (!result.success) {
            console.error("Error: " + result.error);
            return null;
        }
        return result.data;
    }
    catch (error) {
        console.error("Error loading memes:", error);
        return null;
    }
}
