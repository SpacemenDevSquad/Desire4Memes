import { MemeIndexSchema, Masonry, renderMemeImage, createMemeCard } from "./meme_card.js";
const USER_MEMES_URL = null;
async function loadMemes(masonry, username) {
    if (USER_MEMES_URL === null)
        return;
    const response = await fetch(USER_MEMES_URL(username));
    if (!response.ok) {
        console.error(`HTTP ${response.status} ${response.statusText}`);
        return;
    }
    const result = MemeIndexSchema.safeParse(await response.json());
    if (!result.success) {
        console.error("Error: " + result.error);
        return;
    }
    const memes = result.data.data;
    const images = await Promise.all(memes.map(renderMemeImage));
    for (let i = 0; i < memes.length; i++) {
        masonry.add(await createMemeCard(memes[i], images[i]));
    }
}
function setUpFollowButton() {
    const button = document.getElementById("follow_button");
    if (!(button instanceof HTMLButtonElement))
        return;
    button.addEventListener("click", () => {
        const following = button.getAttribute("aria-pressed") !== "true";
        button.setAttribute("aria-pressed", String(following));
        button.textContent = following ? "Following" : "Follow +";
    });
}
document.addEventListener("DOMContentLoaded", () => {
    setUpFollowButton();
    const feed = document.getElementById("profile_feed");
    if (!(feed instanceof HTMLElement)) {
        console.error("Error: Cannot find profile feed");
        return;
    }
    loadMemes(new Masonry(feed), feed.dataset.username ?? "");
});
