// Profile page: the user's memes in a masonry grid, and the Follow button.

import { z } from "zod";
import { MemeIndexSchema, Masonry, renderMemeImage, createMemeCard } from "./meme_card.js";

// TODO: no endpoint returns one user's memes yet, so the grid stays empty.
// Set this once one exists, e.g. (username) => `/api/user/${encodeURIComponent(username)}`.
const USER_MEMES_URL: ((username: string) => string) | null = null;

async function loadMemes(masonry: Masonry, username: string, loginURL: string | undefined) {
    if (USER_MEMES_URL === null) return;

    const response = await fetch(USER_MEMES_URL(username));
    if (!response.ok) { console.error(`HTTP ${response.status} ${response.statusText}`); return; }

    const result = MemeIndexSchema.safeParse(await response.json());
    if (!result.success) { console.error("Error: " + result.error); return; }

    const memes = result.data.data;
    const images = await Promise.all(memes.map(renderMemeImage));
    for (let i = 0; i < memes.length; i++) {
        masonry.add(await createMemeCard(memes[i], images[i], loginURL));
    }
}

const FollowResultSchema = z.object({ following: z.boolean(), follower_count: z.number().int() });

function showFollowing(button: HTMLButtonElement, following: boolean, followerCount: number | null) {
    button.setAttribute("aria-pressed", String(following));
    button.textContent = following ? "Following" : "Follow +";

    if (followerCount === null) return;
    const count = document.querySelector("[data-follower-count]");
    const label = document.querySelector("[data-follower-label]");
    if (count) count.textContent = String(followerCount);
    if (label) label.textContent = followerCount === 1 ? "Follower" : "Followers";
}

// PUT follows, DELETE unfollows; the page then shows the server's state and count.
function setUpFollowButton() {
    const button = document.getElementById("follow_button");
    if (!(button instanceof HTMLButtonElement)) return;   // logged out, or own profile

    button.addEventListener("click", async () => {
        const wasFollowing = button.getAttribute("aria-pressed") === "true";
        button.disabled = true;

        try {
            const response = await fetch(`/api/user/${encodeURIComponent(button.dataset.username ?? "")}/follow`, {
                method: wasFollowing ? "DELETE" : "PUT"
            });
            if (!response.ok) { console.error(`HTTP ${response.status} ${response.statusText}`); return; }

            const result = FollowResultSchema.safeParse(await response.json());
            if (!result.success) { console.error("Error: " + result.error); return; }
            showFollowing(button, result.data.following, result.data.follower_count);
        } catch (error) {
            console.error("Error updating follow:", error);
        } finally {
            button.disabled = false;
        }
    });
}

document.addEventListener("DOMContentLoaded", () => {
    setUpFollowButton();

    const feed = document.getElementById("profile_feed");
    if (!(feed instanceof HTMLElement)) { console.error("Error: Cannot find profile feed"); return; }

    loadMemes(new Masonry(feed), feed.dataset.username ?? "", feed.dataset.loginUrl);
});
