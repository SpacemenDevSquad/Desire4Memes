// Profile page: the user's memes in a masonry grid (loading 10 more each time the
// user reaches the bottom, like Home), and the Follow button.

import { z } from "zod";
import { InfiniteFeed } from "./infinite_feed.js";

// The user's memes, newest first, 10 at a time (before = the last id already shown)
function userMemesURL(username: string, before: number | null): string {
    const url = `/api/user/${encodeURIComponent(username)}/memes`;
    return before === null ? url : `${url}?before=${before}`;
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

    const grid = document.getElementById("profile_feed");
    if (!(grid instanceof HTMLElement)) { console.error("Error: Cannot find profile feed"); return; }
    const username = grid.dataset.username ?? "";

    new InfiniteFeed({
        grid,
        spinner: document.getElementById("profile_spinner"),
        sentinel: document.getElementById("profile_sentinel"),
        end: document.getElementById("profile_end"),
        urlFor: (before) => userMemesURL(username, before),
        onFinished: (memeCount) => document.getElementById("profile_empty")?.classList.toggle("d-none", memeCount > 0),
    }).loadNextPage();
});
