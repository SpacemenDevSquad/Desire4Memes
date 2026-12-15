import { z } from "zod";
import { InfiniteFeed } from "./infinite_feed.js";
function userMemesURL(username, before) {
    const url = `/api/user/${encodeURIComponent(username)}/memes`;
    return before === null ? url : `${url}?before=${before}`;
}
const FollowResultSchema = z.object({ following: z.boolean(), follower_count: z.number().int() });
function showFollowing(button, following, followerCount) {
    button.setAttribute("aria-pressed", String(following));
    button.textContent = following ? "Following" : "Follow +";
    if (followerCount === null)
        return;
    const count = document.querySelector("[data-follower-count]");
    const label = document.querySelector("[data-follower-label]");
    if (count)
        count.textContent = String(followerCount);
    if (label)
        label.textContent = followerCount === 1 ? "Follower" : "Followers";
}
function setUpFollowButton() {
    const button = document.getElementById("follow_button");
    if (!(button instanceof HTMLButtonElement))
        return;
    button.addEventListener("click", async () => {
        const wasFollowing = button.getAttribute("aria-pressed") === "true";
        button.disabled = true;
        try {
            const response = await fetch(`/api/user/${encodeURIComponent(button.dataset.username ?? "")}/follow`, {
                method: wasFollowing ? "DELETE" : "PUT"
            });
            if (!response.ok) {
                console.error(`HTTP ${response.status} ${response.statusText}`);
                return;
            }
            const result = FollowResultSchema.safeParse(await response.json());
            if (!result.success) {
                console.error("Error: " + result.error);
                return;
            }
            showFollowing(button, result.data.following, result.data.follower_count);
        }
        catch (error) {
            console.error("Error updating follow:", error);
        }
        finally {
            button.disabled = false;
        }
    });
}
const BioResultSchema = z.object({ bio: z.string().nullable() });
const ErrorSchema = z.object({ error: z.string() });
function setUpBioEditing() {
    const card = document.getElementById("profile_bio");
    const form = card?.querySelector("[data-bio-form]");
    const text = card?.querySelector("[data-bio-text]");
    const editButton = card?.querySelector("[data-bio-edit]");
    const textarea = form?.querySelector("textarea");
    if (!card || !form || !text || !editButton || !textarea)
        return;
    const errorNote = form.querySelector("[data-bio-error]");
    const cancel = form.querySelector("[data-bio-cancel]");
    const save = form.querySelector("button[type='submit']");
    let saved = textarea.value;
    const showError = (message) => {
        if (!errorNote)
            return;
        errorNote.textContent = message ?? "";
        errorNote.classList.toggle("d-none", message === null);
    };
    const setEditing = (editing) => {
        text.parentElement?.classList.toggle("d-none", editing);
        form.classList.toggle("d-none", !editing);
        showError(null);
        if (editing) {
            textarea.value = saved;
            textarea.focus();
        }
    };
    const showBio = (bio) => {
        saved = bio ?? "";
        text.textContent = bio ?? text.dataset.emptyText ?? "";
        text.classList.toggle("text-dark-gray", bio === null);
    };
    editButton.addEventListener("click", () => setEditing(true));
    cancel?.addEventListener("click", () => setEditing(false));
    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (save)
            save.disabled = true;
        try {
            const response = await fetch("/api/user/bio", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ bio: textarea.value })
            });
            const body = await response.json().catch(() => null);
            const result = BioResultSchema.safeParse(body);
            if (response.ok && result.success) {
                showBio(result.data.bio);
                setEditing(false);
            }
            else {
                const error = ErrorSchema.safeParse(body);
                showError(error.success ? error.data.error : "Your bio couldn't be saved. Try again.");
            }
        }
        catch (error) {
            console.error("Error saving bio:", error);
            showError("Your bio couldn't be saved. Try again.");
        }
        finally {
            if (save)
                save.disabled = false;
        }
    });
}
const NAME_MIN_FONT_PX = 10;
function fitProfileName() {
    const heading = document.getElementById("profile_name");
    if (!(heading instanceof HTMLElement))
        return;
    const fit = () => {
        heading.style.fontSize = "";
        let size = parseFloat(getComputedStyle(heading).fontSize);
        while (heading.scrollWidth > heading.clientWidth && size > NAME_MIN_FONT_PX) {
            size = Math.max(NAME_MIN_FONT_PX, size - 1);
            heading.style.fontSize = `${size}px`;
        }
    };
    fit();
    let lastWidth = heading.clientWidth;
    new ResizeObserver(() => {
        if (heading.clientWidth === lastWidth)
            return;
        lastWidth = heading.clientWidth;
        fit();
    }).observe(heading);
    void document.fonts.ready.then(fit);
}
document.addEventListener("DOMContentLoaded", () => {
    fitProfileName();
    setUpFollowButton();
    setUpBioEditing();
    const grid = document.getElementById("profile_feed");
    if (!(grid instanceof HTMLElement)) {
        console.error("Error: Cannot find profile feed");
        return;
    }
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
