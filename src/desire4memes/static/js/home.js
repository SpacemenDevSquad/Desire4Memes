import { MemeIndexSchema, Masonry, renderMemeImage, createMemeCard } from "./meme_card.js";
const SEARCH_DELAY = 300;
let masonry;
let query = "";
let seenIds = new Set();
let lastId = null;
let loading = false;
let exhausted = false;
let feedVersion = 0;
const elements = {
    feed: null,
    spinner: null,
    sentinel: null,
    empty: null,
    end: null
};
function feedURL(before) {
    const params = new URLSearchParams();
    if (before !== null)
        params.set("before", String(before));
    if (query !== "")
        params.set("q", query);
    const search = params.toString();
    return search === "" ? "/api/newest" : `/api/newest?${search}`;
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
function showEmptyState() {
    elements.end?.classList.toggle("d-none", !(exhausted && masonry.size > 0));
    const empty = elements.empty;
    if (!empty)
        return;
    const isEmpty = exhausted && masonry.size === 0;
    empty.classList.toggle("d-none", !isEmpty);
    if (!isEmpty)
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
async function loadNextPage() {
    if (loading || exhausted)
        return;
    loading = true;
    const version = feedVersion;
    elements.spinner?.classList.remove("d-none");
    const index = await fetchMemes(feedURL(lastId));
    if (version !== feedVersion)
        return;
    const fresh = (index?.data ?? []).filter(meme => !seenIds.has(meme.id));
    if (fresh.length === 0)
        exhausted = true;
    const images = await Promise.all(fresh.map(renderMemeImage));
    for (let i = 0; i < fresh.length; i++) {
        const card = await createMemeCard(fresh[i], images[i], elements.feed?.dataset.loginUrl);
        if (version !== feedVersion)
            return;
        seenIds.add(fresh[i].id);
        lastId = fresh[i].id;
        masonry.add(card);
    }
    elements.spinner?.classList.add("d-none");
    loading = false;
    showEmptyState();
    if (!exhausted && sentinelInView())
        loadNextPage();
}
function sentinelInView() {
    if (!elements.sentinel)
        return false;
    return elements.sentinel.getBoundingClientRect().top <= window.innerHeight;
}
function search(next) {
    next = next.trim();
    if (next === query)
        return;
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
    const url = new URL(window.location.href);
    if (query === "")
        url.searchParams.delete("q");
    else
        url.searchParams.set("q", query);
    history.replaceState(null, "", url);
    loadNextPage();
}
document.addEventListener("DOMContentLoaded", () => {
    elements.feed = document.getElementById("meme_feed");
    elements.spinner = document.getElementById("feed_spinner");
    elements.sentinel = document.getElementById("feed_sentinel");
    elements.empty = document.getElementById("feed_empty");
    elements.end = document.getElementById("feed_end");
    if (!(elements.feed instanceof HTMLElement)) {
        console.error("Error: Cannot find meme feed");
        return;
    }
    masonry = new Masonry(elements.feed);
    const form = document.getElementById("feed_search");
    const input = document.getElementById("feed_search_input");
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
    if (elements.sentinel instanceof HTMLElement) {
        const observer = new IntersectionObserver((entries) => {
            if (entries.some(entry => entry.isIntersecting))
                loadNextPage();
        });
        observer.observe(elements.sentinel);
    }
    query = input instanceof HTMLInputElement ? input.value.trim() : "";
    loadNextPage();
});
