import { MemeIndexSchema, renderMemeImage } from "./meme_card.js";
const ROWS = 3;
const SPEED = 40;
async function loadPictures() {
    try {
        const response = await fetch("/api/newest");
        if (!response.ok) {
            console.error(`HTTP ${response.status} ${response.statusText}`);
            return [];
        }
        const result = MemeIndexSchema.safeParse(await response.json());
        if (!result.success) {
            console.error("Error: " + result.error);
            return [];
        }
        const memes = result.data.data;
        const urls = await Promise.all(memes.map(renderMemeImage));
        return memes
            .map((meme, i) => ({ url: urls[i], alt: meme.title }))
            .filter((picture) => picture.url !== null);
    }
    catch (error) {
        console.error("Error loading memes:", error);
        return [];
    }
}
function image(picture) {
    const img = document.createElement("img");
    img.src = picture.url;
    img.alt = "";
    img.draggable = false;
    return img;
}
function picturesForRow(pictures, row) {
    if (pictures.length < ROWS) {
        return pictures.map((_, i) => pictures[(i + row) % pictures.length]);
    }
    return pictures.filter((_, i) => i % ROWS === row);
}
async function fillTrack(track, pictures) {
    track.replaceChildren();
    if (pictures.length === 0)
        return;
    const addPass = () => pictures.forEach(picture => track.appendChild(image(picture)));
    addPass();
    await Promise.all(Array.from(track.querySelectorAll("img")).map(img => img.decode().catch(() => undefined)));
    const passWidth = track.scrollWidth;
    if (passWidth === 0)
        return;
    const passes = Math.max(1, Math.ceil(window.innerWidth / passWidth));
    for (let i = 1; i < passes; i++)
        addPass();
    const half = track.scrollWidth;
    track.append(...Array.from(track.children).map(child => child.cloneNode(true)));
    track.style.setProperty("--front-duration", `${Math.round(half / SPEED)}s`);
}
async function build(stage, pictures) {
    const tracks = Array.from(stage.querySelectorAll(".front-track"));
    await Promise.all(tracks.map((track, row) => fillTrack(track, picturesForRow(pictures, row))));
}
document.addEventListener("DOMContentLoaded", async () => {
    const stage = document.getElementById("front_stage");
    if (!(stage instanceof HTMLElement))
        return;
    const pictures = await loadPictures();
    await build(stage, pictures);
    let resizeTimer;
    window.addEventListener("resize", () => {
        window.clearTimeout(resizeTimer);
        resizeTimer = window.setTimeout(() => build(stage, pictures), 250);
    });
});
