import { InfiniteFeed } from "./infinite_feed.js";

// Home feed: newest memes first, loading 10 more each time the user reaches the
// bottom (see infinite_feed.ts). The search box narrows it to memes whose title,
// description or text on the meme contains every word typed (the server does the
// matching); results load the same way.

const SEARCH_DELAY = 300;   // ms after the last keystroke before searching

let query = "";

function feedURL(before: number | null): string {
    const params = new URLSearchParams();
    if (before !== null) params.set("before", String(before));
    if (query !== "") params.set("q", query);
    const search = params.toString();
    return search === "" ? "/api/newest" : `/api/newest?${search}`;
}

// "No memes found" / "No memes yet" when the feed comes back empty
function showEmptyState(empty: HTMLElement | null, memeCount: number) {
    if (!empty) return;
    empty.classList.toggle("d-none", memeCount > 0);
    if (memeCount > 0) return;

    const title = empty.querySelector("[data-empty-title]");
    const text = empty.querySelector("[data-empty-text]");
    if (title) title.textContent = query === "" ? "No memes yet" : "No memes found";
    if (text) text.textContent = query === ""
        ? "Be the first to post one!"
        : `Nothing matches “${query}”. Try different words.`;
}

document.addEventListener("DOMContentLoaded", () => {
    const grid = document.getElementById("meme_feed");
    if (!(grid instanceof HTMLElement)) { console.error("Error: Cannot find meme feed"); return; }
    const empty = document.getElementById("feed_empty");

    // The page may open with ?q= (a shared or reloaded search); the template filled the box
    const input = document.getElementById("feed_search_input");
    query = input instanceof HTMLInputElement ? input.value.trim() : "";

    const feed = new InfiniteFeed({
        grid,
        spinner: document.getElementById("feed_spinner"),
        sentinel: document.getElementById("feed_sentinel"),
        end: document.getElementById("feed_end"),
        urlFor: feedURL,
        onFinished: (memeCount) => showEmptyState(empty, memeCount),
    });

    // Start the feed over for a new search ("" = every meme)
    const search = (next: string) => {
        next = next.trim();
        if (next === query) return;   // e.g. Enter after the delayed search already ran
        query = next;
        empty?.classList.add("d-none");

        // Keep the search in the address bar, so reloading or sharing the link keeps it
        const url = new URL(window.location.href);
        if (query === "") url.searchParams.delete("q");
        else url.searchParams.set("q", query);
        history.replaceState(null, "", url);

        feed.reset();
    };

    // Search: on Enter, and shortly after typing stops (clearing the box shows every meme again)
    const form = document.getElementById("feed_search");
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

    feed.loadNextPage();
});
