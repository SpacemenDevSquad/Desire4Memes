import { InfiniteFeed } from "./infinite_feed.js";
const SEARCH_DELAY = 300;
let query = "";
function feedURL(before) {
    const params = new URLSearchParams();
    if (before !== null)
        params.set("before", String(before));
    if (query !== "")
        params.set("q", query);
    const search = params.toString();
    return search === "" ? "/api/newest" : `/api/newest?${search}`;
}
function showEmptyState(empty, memeCount) {
    if (!empty)
        return;
    empty.classList.toggle("d-none", memeCount > 0);
    if (memeCount > 0)
        return;
    const title = empty.querySelector("[data-empty-title]");
    const text = empty.querySelector("[data-empty-text]");
    if (title)
        title.textContent = query === "" ? "No memes yet" : "No memes found";
    if (text)
        text.textContent = query === ""
            ? "Be the first to post one!"
            : `Nothing matches “${query}”. Try different words.`;
}
document.addEventListener("DOMContentLoaded", () => {
    const grid = document.getElementById("meme_feed");
    if (!(grid instanceof HTMLElement)) {
        console.error("Error: Cannot find meme feed");
        return;
    }
    const empty = document.getElementById("feed_empty");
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
    const search = (next) => {
        next = next.trim();
        if (next === query)
            return;
        query = next;
        empty?.classList.add("d-none");
        const url = new URL(window.location.href);
        if (query === "")
            url.searchParams.delete("q");
        else
            url.searchParams.set("q", query);
        history.replaceState(null, "", url);
        feed.reset();
    };
    const form = document.getElementById("feed_search");
    if (form instanceof HTMLFormElement && input instanceof HTMLInputElement) {
        let timer;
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
