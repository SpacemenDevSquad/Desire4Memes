const AVATAR_SIDE = 512;
const pictures = new Map();
let renderer = null;
async function loadPicture(username) {
    try {
        const response = await fetch(`/api/user/${encodeURIComponent(username)}/avatar`);
        if (!response.ok)
            return null;
        const body = await response.json();
        if (body === null || typeof body !== "object" || !("fabric" in body))
            return null;
        const fabric = body.fabric;
        if (typeof fabric !== "string" && (typeof fabric !== "object" || fabric === null))
            return null;
        renderer ??= import("./meme_card.js");
        const { renderAvatarImage } = await renderer;
        return await renderAvatarImage(fabric, AVATAR_SIDE);
    }
    catch (error) {
        console.error(`Error loading the profile picture of ${username}:`, error);
        return null;
    }
}
function pictureOf(username) {
    let picture = pictures.get(username);
    if (picture === undefined) {
        picture = loadPicture(username);
        pictures.set(username, picture);
    }
    return picture;
}
async function fillAvatar(avatar) {
    const username = avatar.dataset.avatarUser;
    if (!username || avatar.dataset.avatarFilled !== undefined)
        return;
    avatar.dataset.avatarFilled = "";
    const url = await pictureOf(username);
    if (url === null)
        return;
    const image = document.createElement("img");
    image.src = url;
    image.alt = "";
    image.className = "d-block w-100 h-100";
    avatar.replaceChildren(image);
    avatar.classList.add("overflow-hidden");
    avatar.classList.remove("bg-gray");
}
function fillAvatarsIn(root) {
    if (root instanceof HTMLElement && root.dataset.avatarUser !== undefined)
        void fillAvatar(root);
    root.querySelectorAll("[data-avatar-user]").forEach(avatar => void fillAvatar(avatar));
}
fillAvatarsIn(document);
new MutationObserver(records => {
    for (const record of records) {
        record.addedNodes.forEach(node => { if (node instanceof Element)
            fillAvatarsIn(node); });
    }
}).observe(document.body, { childList: true, subtree: true });
export {};
