// Front page background: the most recent memes in three rows that scroll
// sideways in opposite directions (the CSS animation in components.css).

import { MemeIndexSchema, renderMemeImage } from "./meme_card.js";

const ROWS = 3;
const SPEED = 40;   // pixels per second

type Picture = { url: string, alt: string };

async function loadPictures(): Promise<Picture[]> {
    try {
        const response = await fetch("/api/newest");
        if (!response.ok) { console.error(`HTTP ${response.status} ${response.statusText}`); return []; }

        const result = MemeIndexSchema.safeParse(await response.json());
        if (!result.success) { console.error("Error: " + result.error); return []; }

        const memes = result.data.data;
        const urls = await Promise.all(memes.map(renderMemeImage));
        return memes
            .map((meme, i) => ({ url: urls[i], alt: meme.title }))
            .filter((picture): picture is Picture => picture.url !== null);
    } catch (error) {
        console.error("Error loading memes:", error);
        return [];
    }
}

function image(picture: Picture): HTMLImageElement {
    const img = document.createElement("img");
    img.src = picture.url;
    img.alt = "";            // decorative: the whole background is aria-hidden
    img.draggable = false;
    return img;
}

// Memes for one row: every third meme starting at the row's offset, so the rows differ.
// With fewer memes than rows, every row shows all of them, starting at a different one.
function picturesForRow(pictures: Picture[], row: number): Picture[] {
    if (pictures.length < ROWS) {
        return pictures.map((_, i) => pictures[(i + row) % pictures.length]);
    }
    return pictures.filter((_, i) => i % ROWS === row);
}

async function fillTrack(track: HTMLElement, pictures: Picture[]) {
    track.replaceChildren();
    if (pictures.length === 0) return;

    // One pass of the row's memes; repeat it until it is wider than the screen
    const addPass = () => pictures.forEach(picture => track.appendChild(image(picture)));
    addPass();
    await Promise.all(Array.from(track.querySelectorAll("img")).map(img => img.decode().catch(() => undefined)));

    const passWidth = track.scrollWidth;
    if (passWidth === 0) return;
    const passes = Math.max(1, Math.ceil(window.innerWidth / passWidth));
    for (let i = 1; i < passes; i++) addPass();

    // Then double it: the animation moves the track by half its width, which lands
    // exactly where it started, so the loop has no visible seam
    const half = track.scrollWidth;
    track.append(...Array.from(track.children).map(child => child.cloneNode(true)));
    track.style.setProperty("--front-duration", `${Math.round(half / SPEED)}s`);
}

async function build(stage: HTMLElement, pictures: Picture[]) {
    const tracks = Array.from(stage.querySelectorAll<HTMLElement>(".front-track"));
    await Promise.all(tracks.map((track, row) => fillTrack(track, picturesForRow(pictures, row))));
}

document.addEventListener("DOMContentLoaded", async () => {
    const stage = document.getElementById("front_stage");
    if (!(stage instanceof HTMLElement)) return;

    const pictures = await loadPictures();
    await build(stage, pictures);

    // Rows are sized to the screen: rebuild when the window changes size
    let resizeTimer: number | undefined;
    window.addEventListener("resize", () => {
        window.clearTimeout(resizeTimer);
        resizeTimer = window.setTimeout(() => build(stage, pictures), 250);
    });
});
