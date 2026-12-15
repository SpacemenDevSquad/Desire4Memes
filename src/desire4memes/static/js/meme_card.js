import { z } from "zod";
import { StaticCanvas, FabricImage } from "fabric";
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
    liked: z.boolean().default(false)
});
export const MemeIndexSchema = z.object({
    timestamp: z.iso.datetime({ offset: true }),
    count: z.number().int().nonnegative(),
    data: z.array(MemeSchema)
});
const LikeResultSchema = z.object({ liked: z.boolean(), like_count: z.number().int() });
async function sendLike(url, liked) {
    try {
        const response = await fetch(url, { method: liked ? "PUT" : "DELETE" });
        if (!response.ok) {
            console.error(`HTTP ${response.status} ${response.statusText}`);
            return null;
        }
        const result = LikeResultSchema.safeParse(await response.json());
        if (!result.success) {
            console.error("Error: " + result.error);
            return null;
        }
        return result.data;
    }
    catch (error) {
        console.error("Error sending like:", error);
        return null;
    }
}
export function showLiked(button, liked, count, label) {
    button.setAttribute("aria-pressed", String(liked));
    button.setAttribute("aria-label", liked ? `Unlike ${label}` : `Like ${label}`);
    const countElement = button.querySelector("[data-like-count]");
    if (countElement) {
        countElement.dataset.likeCount = String(count);
        countElement.textContent = compactCount(count);
    }
}
export function setUpLikeToggle(button, url, label, loginURL) {
    button.addEventListener("click", async () => {
        if (loginURL) {
            window.location.href = loginURL;
            return;
        }
        if (button.disabled)
            return;
        const wasLiked = button.getAttribute("aria-pressed") === "true";
        const oldCount = Number(button.querySelector("[data-like-count]")?.dataset.likeCount ?? 0);
        button.disabled = true;
        showLiked(button, !wasLiked, oldCount + (wasLiked ? -1 : 1), label);
        const result = await sendLike(url, !wasLiked);
        if (result === null)
            showLiked(button, wasLiked, oldCount, label);
        else
            showLiked(button, result.liked, result.like_count, label);
        button.disabled = false;
    });
}
const FALLBACK_SIZE = { width: 800, height: 450 };
export function toFabricObject(fabric) {
    if (fabric === null)
        return null;
    if (typeof fabric !== "string")
        return useMemeFont(fabric);
    try {
        return useMemeFont(JSON.parse(fabric));
    }
    catch {
        return null;
    }
}
export const MEME_FONT_FAMILY = "Anton, Impact, Haettenschweiler, 'Arial Narrow Bold', sans-serif";
const MEME_FONT_WAIT_MS = 3000;
let memeFontLoad = null;
export function memeFontReady() {
    memeFontLoad ??= Promise.race([
        document.fonts.load("1em Anton").then(() => undefined, () => undefined),
        new Promise(resolve => setTimeout(resolve, MEME_FONT_WAIT_MS))
    ]);
    return memeFontLoad;
}
function useMemeFont(json) {
    const objects = json.objects;
    if (!Array.isArray(objects))
        return json;
    for (const object of objects) {
        if (typeof object !== "object" || object === null)
            continue;
        const item = object;
        if (typeof item.fontFamily === "string" && item.fontFamily.trim().startsWith("Impact")) {
            item.fontFamily = MEME_FONT_FAMILY;
        }
    }
    return json;
}
export function memeSize(json, canvas) {
    if (typeof json.width === "number" && typeof json.height === "number") {
        return { width: json.width, height: json.height };
    }
    const background = canvas.backgroundImage;
    if (background instanceof FabricImage) {
        return { width: background.getScaledWidth(), height: background.getScaledHeight() };
    }
    return FALLBACK_SIZE;
}
export async function renderMemeImage(meme) {
    const json = toFabricObject(meme.fabric);
    if (json === null)
        return null;
    await memeFontReady();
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
export async function renderAvatarImage(fabric, side = 512) {
    const json = toFabricObject(fabric);
    if (json === null)
        return null;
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
    }
    catch (error) {
        console.error("Error rendering profile picture:", error);
        return null;
    }
    finally {
        canvas.dispose();
    }
}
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
export function displayName(user_id) {
    return user_id.split("@")[0];
}
export function placeholderAvatar(user_id, sizeClass = "avatar-sm") {
    const avatar = el("div", ["avatar", sizeClass, "bg-gray", "text-ink", "d-flex", "align-items-center", "justify-content-center", "fw-bold", "small"], displayName(user_id).charAt(0).toUpperCase());
    avatar.setAttribute("aria-hidden", "true");
    avatar.dataset.avatarUser = user_id;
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
function likeButton(meme, loginURL) {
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
const COMPACT = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
export function compactCount(value) {
    return COMPACT.format(value).toLowerCase().replace("m", "M").replace("b", "B");
}
export function relativeTime(date, now = new Date()) {
    const seconds = Math.max(0, (now.getTime() - date.getTime()) / 1000);
    if (seconds < 60)
        return "now";
    const minutes = seconds / 60;
    if (minutes < 60)
        return `${Math.floor(minutes)}m`;
    const hours = minutes / 60;
    if (hours < 24)
        return `${Math.floor(hours)}h`;
    const days = hours / 24;
    if (days < 7)
        return `${Math.floor(days)}d`;
    if (days < 35)
        return `${Math.floor(days / 7)}w`;
    const sameYear = date.getFullYear() === now.getFullYear();
    return date.toLocaleDateString(undefined, sameYear ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
}
function postedTime(createdAt) {
    const posted = new Date(createdAt);
    const time = el("time", ["flex-shrink-0"], relativeTime(posted));
    time.dateTime = createdAt;
    time.title = posted.toLocaleString();
    return time;
}
export async function createMemeCard(meme, imageURL, loginURL) {
    const card = el("article", ["meme-card", "meme-frame"]);
    card.dataset.memeId = String(meme.id);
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
    const overlay = el("div", ["meme-card-overlay", "d-flex", "flex-column", "justify-content-between"]);
    const header = el("div", ["meme-card-header", "d-flex", "align-items-center", "gap-2", "px-2", "py-1"]);
    header.appendChild(placeholderAvatar(meme.user_id));
    header.appendChild(el("span", ["text-truncate", "flex-grow-1"], displayName(meme.user_id)));
    if (meme.created_at)
        header.appendChild(postedTime(meme.created_at));
    const footer = el("div", ["d-flex", "align-items-end", "gap-3", "px-2", "pb-2"]);
    footer.appendChild(el("p", ["meme-card-caption", "flex-grow-1", "mb-0"], meme.title));
    footer.appendChild(likeButton(meme, loginURL));
    footer.appendChild(stat("chat", compactCount(meme.comment_count), "comments"));
    overlay.appendChild(header);
    overlay.appendChild(footer);
    card.appendChild(overlay);
    const link = el("a", ["stretched-link"]);
    link.href = `/meme/${meme.id}`;
    link.setAttribute("aria-label", meme.title);
    card.appendChild(link);
    return card;
}
export class Masonry {
    columns;
    cards = [];
    visibleCount;
    constructor(root) {
        root.classList.add("align-items-start");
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
        let shortestHeight = Masonry.contentHeight(shortest);
        for (const column of visible.slice(1)) {
            const height = Masonry.contentHeight(column);
            if (height < shortestHeight) {
                shortest = column;
                shortestHeight = height;
            }
        }
        shortest.appendChild(card);
    }
    static contentHeight(column) {
        const last = column.lastElementChild;
        if (last === null)
            return 0;
        return last.getBoundingClientRect().bottom - column.getBoundingClientRect().top;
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
