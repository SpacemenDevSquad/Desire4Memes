// Shared meme feed pieces: the API schema, rendering a stored Fabric
// canvas to an image, the meme card with its hover overlay, and the
// masonry grid. Used by the home feed (and later the profile page).

import { z } from "zod";
import { StaticCanvas, FabricImage } from "fabric";

// ---------------------------------------------------------------
// API schema
// ---------------------------------------------------------------

// Older posts stored the canvas as a JSON string inside the JSON body,
// newer ones may store the object itself; accept both.
const FabricJSONSchema = z.union([z.string(), z.record(z.string(), z.unknown())]);

export const MemeSchema = z.object({
    id: z.number(),
    user_id: z.string(),
    title: z.string(),
    fabric: FabricJSONSchema.nullable(),
    caption: z.string().nullable(),
    created_at: z.iso.datetime({ offset: true }).optional(),
    like_count: z.number().int().nonnegative().default(0),
    comment_count: z.number().int().nonnegative().default(0),
    liked: z.boolean().default(false)   // by the current user; only the feed endpoints send it
});

export type Meme = z.infer<typeof MemeSchema>;

export const MemeIndexSchema = z.object({
    timestamp: z.iso.datetime({ offset: true }),
    count: z.number().int().nonnegative(),
    data: z.array(MemeSchema)
});

export type MemeIndex = z.infer<typeof MemeIndexSchema>;

// ---------------------------------------------------------------
// Like buttons: shared by the feed cards, the meme page and comments
// ---------------------------------------------------------------

const LikeResultSchema = z.object({ liked: z.boolean(), like_count: z.number().int() });

// PUT to like, DELETE to unlike. Returns the server's state, or null on failure.
async function sendLike(url: string, liked: boolean): Promise<z.infer<typeof LikeResultSchema> | null> {
    try {
        const response = await fetch(url, { method: liked ? "PUT" : "DELETE" });
        if (!response.ok) { console.error(`HTTP ${response.status} ${response.statusText}`); return null; }
        const result = LikeResultSchema.safeParse(await response.json());
        if (!result.success) { console.error("Error: " + result.error); return null; }
        return result.data;
    } catch (error) {
        console.error("Error sending like:", error);
        return null;
    }
}

export function showLiked(button: HTMLButtonElement, liked: boolean, count: number, label: string) {
    button.setAttribute("aria-pressed", String(liked));
    button.setAttribute("aria-label", liked ? `Unlike ${label}` : `Like ${label}`);
    const countElement = button.querySelector<HTMLElement>("[data-like-count]");
    if (countElement) {
        countElement.dataset.likeCount = String(count);
        countElement.textContent = compactCount(count);
    }
}

// Shows the change at once, then settles on what the server says (or undoes it on failure).
// Logged-out visitors are sent to the login page instead (loginURL).
export function setUpLikeToggle(button: HTMLButtonElement, url: string, label: string, loginURL: string | undefined) {
    button.addEventListener("click", async () => {
        if (loginURL) { window.location.href = loginURL; return; }
        if (button.disabled) return;

        const wasLiked = button.getAttribute("aria-pressed") === "true";
        const oldCount = Number(button.querySelector<HTMLElement>("[data-like-count]")?.dataset.likeCount ?? 0);

        button.disabled = true;
        showLiked(button, !wasLiked, oldCount + (wasLiked ? -1 : 1), label);

        const result = await sendLike(url, !wasLiked);
        if (result === null) showLiked(button, wasLiked, oldCount, label);
        else showLiked(button, result.liked, result.like_count, label);
        button.disabled = false;
    });
}


// ---------------------------------------------------------------
// Rendering a stored Fabric canvas to an image
// ---------------------------------------------------------------

const FALLBACK_SIZE = { width: 800, height: 450 };

export function toFabricObject(fabric: Meme["fabric"]): Record<string, unknown> | null {
    if (fabric === null) return null;
    if (typeof fabric !== "string") return useMemeFont(fabric);
    try { return useMemeFont(JSON.parse(fabric) as Record<string, unknown>); }
    catch { return null; }
}

// ---------------------------------------------------------------
// Meme text font
// Anton (Google Fonts, linked in base.html) is an Impact-style face that
// every browser can load; Impact itself is a Windows/macOS font that
// Linux and Android don't have. Impact stays as the fallback for when
// Google Fonts is blocked.
// ---------------------------------------------------------------

export const MEME_FONT_FAMILY = "Anton, Impact, Haettenschweiler, 'Arial Narrow Bold', sans-serif";
const MEME_FONT_WAIT_MS = 3000;   // don't hold rendering forever on a slow or blocked font

let memeFontLoad: Promise<void> | null = null;

// A canvas doesn't redraw when a web font arrives, so wait for Anton
// before drawing text. Resolves (never rejects) once it has loaded,
// failed, or MEME_FONT_WAIT_MS has passed.
export function memeFontReady(): Promise<void> {
    memeFontLoad ??= Promise.race([
        document.fonts.load("1em Anton").then(() => undefined, () => undefined),
        new Promise<void>(resolve => setTimeout(resolve, MEME_FONT_WAIT_MS))
    ]);
    return memeFontLoad;
}

// Memes saved before Anton name only Impact; give their text the same font stack.
function useMemeFont(json: Record<string, unknown>): Record<string, unknown> {
    const objects = json.objects;
    if (!Array.isArray(objects)) return json;
    for (const object of objects) {
        if (typeof object !== "object" || object === null) continue;
        const item = object as Record<string, unknown>;
        if (typeof item.fontFamily === "string" && item.fontFamily.trim().startsWith("Impact")) {
            item.fontFamily = MEME_FONT_FAMILY;
        }
    }
    return json;
}

// Canvas size is not part of Fabric's toJSON(). Prefer an explicit
// width/height if the editor saved one, otherwise use the background
// image's on-canvas size (the editor scales it to fill the canvas).
export function memeSize(json: Record<string, unknown>, canvas: StaticCanvas): { width: number, height: number } {
    if (typeof json.width === "number" && typeof json.height === "number") {
        return { width: json.width, height: json.height };
    }

    const background = canvas.backgroundImage;
    if (background instanceof FabricImage) {
        return { width: background.getScaledWidth(), height: background.getScaledHeight() };
    }

    return FALLBACK_SIZE;
}

// Renders once off-screen and returns a PNG data URL, so the feed
// holds plain <img> elements instead of one live canvas per meme.
export async function renderMemeImage(meme: Meme): Promise<string | null> {
    const json = toFabricObject(meme.fabric);
    if (json === null) return null;

    await memeFontReady();
    const canvas = new StaticCanvas(document.createElement("canvas"), { renderOnAddRemove: false });

    try {
        await canvas.loadFromJSON(json);
        canvas.setDimensions(memeSize(json, canvas));
        canvas.renderAll();
        return canvas.toDataURL({ format: "png", multiplier: 1 });
    } catch (error) {
        console.error(`Error rendering meme ${meme.id}:`, error);
        return null;
    } finally {
        canvas.dispose();
    }
}

// A profile picture (a Fabric canvas, like a meme) as a square PNG data URL,
// side x side px: the largest square from the top of the canvas, centred
// across when the canvas is wider than tall. The bottom is cut off.
export async function renderAvatarImage(fabric: Meme["fabric"], side: number = 512): Promise<string | null> {
    const json = toFabricObject(fabric);
    if (json === null) return null;

    await memeFontReady();
    const canvas = new StaticCanvas(document.createElement("canvas"), { renderOnAddRemove: false });

    try {
        await canvas.loadFromJSON(json);
        const { width, height } = memeSize(json, canvas);
        canvas.setDimensions({ width, height });
        canvas.renderAll();

        const crop = Math.min(width, height);
        return canvas.toDataURL({
            format: "png",
            left: (width - crop) / 2,
            top: 0,
            width: crop,
            height: crop,
            multiplier: side / crop
        });
    } catch (error) {
        console.error("Error rendering profile picture:", error);
        return null;
    } finally {
        canvas.dispose();
    }
}

// ---------------------------------------------------------------
// Meme card
// ---------------------------------------------------------------

// Small DOM helper: element with classes and optional text.
function el<K extends keyof HTMLElementTagNameMap>(tag: K, classes: string[] = [], text?: string): HTMLElementTagNameMap[K] {
    const element = document.createElement(tag);
    element.classList.add(...classes);
    if (text !== undefined) element.textContent = text;
    return element;
}

function icon(name: string, classes: string[] = []): HTMLSpanElement {
    const span = el("span", ["material-symbols-outlined", ...classes], name);
    span.setAttribute("aria-hidden", "true");
    return span;
}

// Email is used as the username; show the part before the "@".
export function displayName(user_id: string): string {
    return user_id.split("@")[0];
}

// Avatar: the user's first letter, replaced by their profile picture (avatars.ts) if they have one.
export function placeholderAvatar(user_id: string, sizeClass: string = "avatar-sm"): HTMLDivElement {
    const avatar = el("div", ["avatar", sizeClass, "bg-gray", "text-ink", "d-flex", "align-items-center", "justify-content-center", "fw-bold", "small"], displayName(user_id).charAt(0).toUpperCase());
    avatar.setAttribute("aria-hidden", "true");
    avatar.dataset.avatarUser = user_id;   // avatars.ts swaps in their profile picture
    return avatar;
}

function stat(iconName: string, value: string, label: string): HTMLDivElement {
    const wrapper = el("div", ["d-flex", "flex-column", "align-items-center", "lh-1"]);
    wrapper.appendChild(icon(iconName));
    const count = el("span", ["meme-card-count", "mt-1"], value);
    count.setAttribute("aria-label", `${value} ${label}`);
    wrapper.appendChild(count);
    return wrapper;
}

// Async so the image is decoded (and has a height) before the masonry
// grid measures columns to place it.
// The heart on a card: likes/unlikes in place without opening the meme.
// Sits above the card's stretched link (.meme-card-like) so the click reaches it.
function likeButton(meme: Meme, loginURL: string | undefined): HTMLButtonElement {
    const button = el("button", ["btn", "btn-like", "meme-card-like", "d-flex", "flex-column", "align-items-center", "lh-1", "p-0"]);
    button.type = "button";
    button.appendChild(icon("favorite"));
    const count = el("span", ["meme-card-count", "mt-1"]);
    count.dataset.likeCount = "";
    button.appendChild(count);

    const label = `meme "${meme.title}"`;
    showLiked(button, meme.liked, meme.like_count, label);
    setUpLikeToggle(button, `/api/meme/${meme.id}/like`, label, loginURL);
    return button;
}

// "1.4k", "12k", "3.2M": counts as the design shows them
const COMPACT = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
export function compactCount(value: number): string {
    return COMPACT.format(value).toLowerCase().replace("m", "M").replace("b", "B");
}

// "now", "5m", "3h", "2d", "4w"; then the date ("Mar 4")
export function relativeTime(date: Date, now: Date = new Date()): string {
    const seconds = Math.max(0, (now.getTime() - date.getTime()) / 1000);
    if (seconds < 60) return "now";
    const minutes = seconds / 60;
    if (minutes < 60) return `${Math.floor(minutes)}m`;
    const hours = minutes / 60;
    if (hours < 24) return `${Math.floor(hours)}h`;
    const days = hours / 24;
    if (days < 7) return `${Math.floor(days)}d`;
    if (days < 35) return `${Math.floor(days / 7)}w`;
    const sameYear = date.getFullYear() === now.getFullYear();
    return date.toLocaleDateString(undefined, sameYear ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
}

function postedTime(createdAt: string): HTMLTimeElement {
    const posted = new Date(createdAt);
    const time = el("time", ["flex-shrink-0"], relativeTime(posted));
    time.dateTime = createdAt;
    time.title = posted.toLocaleString();
    return time;
}

// loginURL: set for logged-out visitors; clicking the heart goes there instead of liking.
export async function createMemeCard(meme: Meme, imageURL: string | null, loginURL?: string): Promise<HTMLElement> {
    const card = el("article", ["meme-card", "meme-frame"]);
    card.dataset.memeId = String(meme.id);

    // The meme itself
    if (imageURL !== null) {
        const image = el("img", ["d-block", "w-100"]);
        image.src = imageURL;
        image.alt = meme.title;
        card.appendChild(image);
        try { await image.decode(); }
        catch { console.error(`Error decoding meme ${meme.id}`); }
    } else {
        const missing = el("div", ["ratio", "ratio-4x3", "bg-gray"]);
        const inner = el("div", ["d-flex", "align-items-center", "justify-content-center", "text-dark-gray"]);
        inner.appendChild(icon("broken_image", ["icon-xl"]));
        missing.appendChild(inner);
        card.appendChild(missing);
    }

    // Hover overlay
    const overlay = el("div", ["meme-card-overlay", "d-flex", "flex-column", "justify-content-between"]);

    const header = el("div", ["meme-card-header", "d-flex", "align-items-center", "gap-2", "px-2", "py-1"]);
    header.appendChild(placeholderAvatar(meme.user_id));
    header.appendChild(el("span", ["text-truncate", "flex-grow-1"], displayName(meme.user_id)));
    if (meme.created_at) header.appendChild(postedTime(meme.created_at));

    const footer = el("div", ["d-flex", "align-items-end", "gap-3", "px-2", "pb-2"]);
    // The title shows on hover (the description is on the meme's own page)
    footer.appendChild(el("p", ["meme-card-caption", "flex-grow-1", "mb-0"], meme.title));
    footer.appendChild(likeButton(meme, loginURL));
    footer.appendChild(stat("chat", compactCount(meme.comment_count), "comments"));

    overlay.appendChild(header);
    overlay.appendChild(footer);
    card.appendChild(overlay);

    // Bootstrap .stretched-link makes the whole card open the meme page
    const link = el("a", ["stretched-link"]);
    link.href = `/meme/${meme.id}`;
    link.setAttribute("aria-label", meme.title);
    card.appendChild(link);

    return card;
}

// ---------------------------------------------------------------
// Masonry grid
// Bootstrap row with one flex column per visible column; each card goes
// into the currently shortest column, so appending more cards (infinite
// scroll) never moves the ones already placed. Empty columns tie at 0 and
// the leftmost wins, so the first cards fill the top row left to right.
// The row needs .align-items-start: a plain .row stretches every column to
// the tallest one. Heights are measured from the cards, not the column box.
// Column visibility is driven by Bootstrap classes in the template:
//   col 1: always   col 2: d-none d-sm-flex   cols 3-4: d-none d-lg-flex
// ---------------------------------------------------------------

export class Masonry {
    private columns: HTMLElement[];
    private cards: HTMLElement[] = [];
    private visibleCount: number;

    constructor(root: HTMLElement) {
        root.classList.add("align-items-start");
        this.columns = Array.from(root.querySelectorAll<HTMLElement>("[data-masonry-column]"));
        this.visibleCount = this.countVisible();

        window.addEventListener("resize", () => {
            const count = this.countVisible();
            if (count !== this.visibleCount) {
                this.visibleCount = count;
                this.relayout();
            }
        });
    }

    private visibleColumns(): HTMLElement[] {
        return this.columns.filter(column => column.offsetParent !== null);
    }

    private countVisible(): number {
        return this.visibleColumns().length;
    }

    private place(card: HTMLElement) {
        const visible = this.visibleColumns();
        if (visible.length === 0) return;

        let shortest = visible[0];
        let shortestHeight = Masonry.contentHeight(shortest);
        for (const column of visible.slice(1)) {
            const height = Masonry.contentHeight(column);
            if (height < shortestHeight) { shortest = column; shortestHeight = height; }
        }
        shortest.appendChild(card);
    }

    // How far the column's cards reach below its top (0 when empty)
    private static contentHeight(column: HTMLElement): number {
        const last = column.lastElementChild;
        if (last === null) return 0;
        return last.getBoundingClientRect().bottom - column.getBoundingClientRect().top;
    }

    add(card: HTMLElement) {
        this.cards.push(card);
        this.place(card);
    }

    clear() {
        this.cards = [];
        for (const column of this.columns) column.replaceChildren();
    }

    relayout() {
        for (const column of this.columns) column.replaceChildren();
        for (const card of this.cards) this.place(card);
    }

    get size(): number {
        return this.cards.length;
    }
}
