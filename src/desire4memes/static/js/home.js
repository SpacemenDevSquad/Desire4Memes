import { z } from "zod";
import { Canvas } from "fabric";
const MemeSchema = z.object({
    id: z.number(),
    user_id: z.string(),
    title: z.string(),
    fabric: z.string(),
    caption: z.string()
});
const MemeIndexSchema = z.object({
    timestamp: z.iso.datetime({ offset: true }),
    count: z.number().int().nonnegative(),
    data: z.array(MemeSchema)
});
async function populateMeme(meme, wrapperElement) {
    wrapperElement.classList.add("col");
    const card = document.createElement("article");
    card.classList.add("card", "h-100", "bg-ink", "text-cream", "border-0", "rounded-0", "shadow-dark-red");
    const canvas_element = document.createElement("canvas");
    const canvas = new Canvas(canvas_element);
    console.log(meme.fabric);
    await canvas.loadFromJSON(meme.fabric);
    const width = window.innerWidth / 1.5;
    const height = (9 * width) / 16;
    canvas.setDimensions({ width: width, height: height });
    canvas.renderAll();
    const body = document.createElement("div");
    body.classList.add("card-body");
    const title = document.createElement("h2");
    title.classList.add("h5", "card-title", "fw-bold", "text-cream", "mb-1");
    title.textContent = meme.title;
    const caption = document.createElement("p");
    caption.classList.add("card-text", "text-gray", "mb-0");
    caption.textContent = meme.caption;
    body.appendChild(title);
    body.appendChild(caption);
    card.appendChild(canvas_element);
    card.appendChild(body);
    wrapperElement.appendChild(card);
}
async function initializeWithoutMemes(meme_container) {
    const wrapper_div = document.createElement("div");
    wrapper_div.classList.add("bg-red", "text-cream", "rounded-5", "text-center", "p-5", "shadow-dark-red");
    const icon = document.createElement("i");
    icon.classList.add("bi", "bi-emoji-dizzy", "display-4", "text-yellow", "d-block", "mb-3");
    const info = document.createElement("h2");
    info.classList.add("h4", "fw-bold");
    info.textContent = "No memes yet";
    const flavour = document.createElement("p");
    flavour.classList.add("text-cream", "mb-4");
    flavour.textContent = "It's quiet in here. Too quiet.";
    const empty_link = document.getElementById("empty_link");
    if (!(empty_link instanceof HTMLAnchorElement)) {
        console.error("Error: Cannot find empty link");
        return;
    }
    wrapper_div.appendChild(icon);
    wrapper_div.appendChild(info);
    wrapper_div.appendChild(flavour);
    wrapper_div.appendChild(empty_link);
    meme_container.appendChild(wrapper_div);
}
async function initializeWithMemes(meme_container, meme_index) {
    const empty_link = document.getElementById("empty_link");
    if (empty_link instanceof HTMLAnchorElement) {
        empty_link.remove();
    }
    const meme_list = document.createElement("div");
    meme_list.classList.add("row", "row-cols-1", "row-cols-sm-2", "row-cols-lg-3", "g-5");
    for (const meme of meme_index.data) {
        const meme_div = document.createElement("div");
        meme_list.appendChild(meme_div);
        populateMeme(meme, meme_div);
    }
    meme_container.appendChild(meme_list);
}
document.addEventListener("DOMContentLoaded", async () => {
    const response = await fetch("/api/newest");
    if (!response.ok) {
        console.error(`HTTP ${response.status} ${response.statusText}`);
        return;
    }
    const JSON_content = await response.json();
    const result = MemeIndexSchema.safeParse(JSON_content);
    if (!result.success) {
        console.error("Error: " + result.error);
        return;
    }
    const meme_index = result.data;
    const meme_container = document.getElementById("meme_container");
    if (!(meme_container instanceof HTMLDivElement)) {
        console.error("Error: Cannot find meme container");
        return;
    }
    meme_container.replaceChildren();
    if (meme_index.count === 0) {
        initializeWithoutMemes(meme_container);
    }
    else {
        initializeWithMemes(meme_container, meme_index);
    }
});
//# sourceMappingURL=home.js.map