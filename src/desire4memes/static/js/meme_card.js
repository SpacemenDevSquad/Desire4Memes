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
    caption: z.string().nullable()
});
export const MemeIndexSchema = z.object({
    timestamp: z.iso.datetime({ offset: true }),
    count: z.number().int().nonnegative(),
    data: z.array(MemeSchema)
});
// TODO: replace once the backend provides likes, comments and post times.
const PLACEHOLDER = {
    likes: "0",
    comments: "0",
    posted: ""
};
// ---------------------------------------------------------------
// Rendering a stored Fabric canvas to an image
// ---------------------------------------------------------------
const FALLBACK_SIZE = { width: 800, height: 450 };
function toFabricObject(fabric) {
    if (fabric === null)
        return null;
    if (typeof fabric !== "string")
        return fabric;
    try {
        return JSON.parse(fabric);
    }
    catch {
        return null;
    }
}
// Canvas size is not part of Fabric's toJSON(). Prefer an explicit
// width/height if the editor saved one, otherwise use the background
// image's on-canvas size (the editor scales it to fill the canvas).
function memeSize(json, canvas) {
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
export async function renderMemeImage(meme) {
    const json = toFabricObject(meme.fabric);
    if (json === null)
        return null;
    const canvas = new StaticCanvas(document.createElement("canvas"), { renderOnAddRemove: false });
    try {
        await canvas.loadFromJSON(json);
        canvas.setDimensions(memeSize(json, canvas));
        canvas.renderAll();
        return canvas.toDataURL({ format: "png", multiplier: 1 });
    }
    catch (error) {
        console.error(`Error rendering meme ${meme.id}:`, error);
        return null;
    }
    finally {
        canvas.dispose();
    }
}
// ---------------------------------------------------------------
// Meme card
// ---------------------------------------------------------------
// Small DOM helper: element with classes and optional text.
function el(tag, classes = [], text) {
    const element = document.createElement(tag);
    element.classList.add(...classes);
    if (text !== undefined)
        element.textContent = text;
    return element;
}
function icon(name, classes = []) {
    const span = el("span", ["material-symbols-outlined", ...classes], name);
    span.setAttribute("aria-hidden", "true");
    return span;
}
// Email is used as the username; show the part before the "@".
export function displayName(user_id) {
    return user_id.split("@")[0];
}
// Placeholder avatar (no profile pictures yet): the user's first letter.
export function placeholderAvatar(user_id, sizeClass = "avatar-sm") {
    const avatar = el("div", ["avatar", sizeClass, "bg-gray", "text-ink", "d-flex", "align-items-center", "justify-content-center", "fw-bold", "small"], displayName(user_id).charAt(0).toUpperCase());
    avatar.setAttribute("aria-hidden", "true");
    return avatar;
}
function stat(iconName, value, label) {
    const wrapper = el("div", ["d-flex", "flex-column", "align-items-center", "lh-1"]);
    wrapper.appendChild(icon(iconName));
    const count = el("span", ["meme-card-count", "mt-1"], value);
    count.setAttribute("aria-label", `${value} ${label}`);
    wrapper.appendChild(count);
    return wrapper;
}
// Async so the image is decoded (and has a height) before the masonry
// grid measures columns to place it.
export async function createMemeCard(meme, imageURL) {
    const card = el("article", ["meme-card", "meme-frame"]);
    card.dataset.memeId = String(meme.id);
    // The meme itself
    if (imageURL !== null) {
        const image = el("img", ["d-block", "w-100"]);
        image.src = imageURL;
        image.alt = meme.title;
        card.appendChild(image);
        try {
            await image.decode();
        }
        catch {
            console.error(`Error decoding meme ${meme.id}`);
        }
    }
    else {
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
    if (PLACEHOLDER.posted)
        header.appendChild(el("span", ["flex-shrink-0"], PLACEHOLDER.posted));
    const footer = el("div", ["d-flex", "align-items-end", "gap-3", "px-2", "pb-2"]);
    footer.appendChild(el("p", ["meme-card-caption", "flex-grow-1", "mb-0"], meme.caption ?? ""));
    footer.appendChild(stat("favorite", PLACEHOLDER.likes, "likes"));
    footer.appendChild(stat("chat", PLACEHOLDER.comments, "comments"));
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
// scroll) never moves the ones already placed.
// Column visibility is driven by Bootstrap classes in the template:
//   col 1: always   col 2: d-none d-sm-flex   cols 3-4: d-none d-lg-flex
// ---------------------------------------------------------------
export class Masonry {
    columns;
    cards = [];
    visibleCount;
    constructor(root) {
        this.columns = Array.from(root.querySelectorAll("[data-masonry-column]"));
        this.visibleCount = this.countVisible();
        window.addEventListener("resize", () => {
            const count = this.countVisible();
            if (count !== this.visibleCount) {
                this.visibleCount = count;
                this.relayout();
            }
        });
    }
    visibleColumns() {
        return this.columns.filter(column => column.offsetParent !== null);
    }
    countVisible() {
        return this.visibleColumns().length;
    }
    place(card) {
        const visible = this.visibleColumns();
        if (visible.length === 0)
            return;
        let shortest = visible[0];
        for (const column of visible) {
            if (column.offsetHeight < shortest.offsetHeight)
                shortest = column;
        }
        shortest.appendChild(card);
    }
    add(card) {
        this.cards.push(card);
        this.place(card);
    }
    clear() {
        this.cards = [];
        for (const column of this.columns)
            column.replaceChildren();
    }
    relayout() {
        for (const column of this.columns)
            column.replaceChildren();
        for (const card of this.cards)
            this.place(card);
    }
    get size() {
        return this.cards.length;
    }
}
//# sourceMappingURL=meme_card.js.map