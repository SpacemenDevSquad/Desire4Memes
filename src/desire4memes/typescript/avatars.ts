// Profile pictures, on every page (base.html loads this).
// Every placeholder avatar (the user's initial) carries data-avatar-user="<username>".
// For each user on the page, this fetches their picture (/api/user/<name>/avatar,
// a Fabric.js canvas) once, draws it cropped to a square from the top, and puts
// it in place of the initial. Users without a picture keep their initial.
// Fabric.js (through meme_card.js) is only downloaded when someone on the page
// has a picture. Avatars added later (comments, feed cards) are picked up too.

type MemeCardModule = typeof import("./meme_card.js");

const AVATAR_SIDE = 512;   // px; sharp at the profile page's 260px on 2x screens

const pictures = new Map<string, Promise<string | null>>();   // username -> PNG data URL (null: no picture)
let renderer: Promise<MemeCardModule> | null = null;

async function loadPicture(username: string): Promise<string | null> {
    try {
        const response = await fetch(`/api/user/${encodeURIComponent(username)}/avatar`);
        if (!response.ok) return null;

        const body: unknown = await response.json();
        if (body === null || typeof body !== "object" || !("fabric" in body)) return null;
        const fabric = body.fabric;
        if (typeof fabric !== "string" && (typeof fabric !== "object" || fabric === null)) return null;

        renderer ??= import("./meme_card.js");
        const { renderAvatarImage } = await renderer;
        return await renderAvatarImage(fabric as Record<string, unknown> | string, AVATAR_SIDE);
    } catch (error) {
        console.error(`Error loading the profile picture of ${username}:`, error);
        return null;
    }
}

function pictureOf(username: string): Promise<string | null> {
    let picture = pictures.get(username);
    if (picture === undefined) {
        picture = loadPicture(username);
        pictures.set(username, picture);
    }
    return picture;
}

async function fillAvatar(avatar: HTMLElement) {
    const username = avatar.dataset.avatarUser;
    if (!username || avatar.dataset.avatarFilled !== undefined) return;
    avatar.dataset.avatarFilled = "";

    const url = await pictureOf(username);
    if (url === null) return;

    const image = document.createElement("img");
    image.src = url;
    image.alt = "";
    image.className = "d-block w-100 h-100";
    avatar.replaceChildren(image);
    avatar.classList.add("overflow-hidden");
    avatar.classList.remove("bg-gray");
}

function fillAvatarsIn(root: Element | Document) {
    if (root instanceof HTMLElement && root.dataset.avatarUser !== undefined) void fillAvatar(root);
    root.querySelectorAll<HTMLElement>("[data-avatar-user]").forEach(avatar => void fillAvatar(avatar));
}

fillAvatarsIn(document);

new MutationObserver(records => {
    for (const record of records) {
        record.addedNodes.forEach(node => { if (node instanceof Element) fillAvatarsIn(node); });
    }
}).observe(document.body, { childList: true, subtree: true });
