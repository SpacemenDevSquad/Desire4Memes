// Meme detail page: draws the meme, the like button, and the comments
// (list, posting, and liking each one).

import { z } from "zod";
import { Meme, MemeSchema, renderMemeImage, displayName } from "./meme_card.js";

function readMeme(): Meme | null {
    const script = document.getElementById("meme_data");
    if (!(script instanceof HTMLScriptElement)) { console.error("Error: Cannot find meme data"); return null; }

    const result = MemeSchema.safeParse(JSON.parse(script.textContent ?? "null"));
    if (!result.success) { console.error("Error: " + result.error); return null; }
    return result.data;
}

async function drawMeme(meme: Meme) {
    const frame = document.getElementById("meme_image");
    if (!(frame instanceof HTMLElement)) { console.error("Error: Cannot find meme frame"); return; }

    const url = await renderMemeImage(meme);
    if (url === null) {
        frame.replaceChildren(Object.assign(document.createElement("div"), {
            className: "p-5 text-center text-dark-gray",
            textContent: "This meme couldn't be displayed."
        }));
        return;
    }

    const image = document.createElement("img");
    image.className = "d-block w-100";
    image.src = url;
    image.alt = meme.title;
    frame.replaceChildren(image);
}

// ---------------------------------------------------------------
// API
// ---------------------------------------------------------------

const LikeResultSchema = z.object({ liked: z.boolean(), like_count: z.number().int() });

const CommentSchema = z.object({
    id: z.number(),
    user_id: z.string(),
    text: z.string(),
    created_at: z.iso.datetime({ offset: true }),
    like_count: z.number().int(),
    liked: z.boolean()
});
type Comment = z.infer<typeof CommentSchema>;

const CommentIndexSchema = z.object({
    timestamp: z.iso.datetime({ offset: true }),
    count: z.number().int().nonnegative(),
    data: z.array(CommentSchema)
});

const ErrorSchema = z.object({ error: z.string() });

// PUT to like, DELETE to unlike. Returns the server's state, or null on failure.
async function sendLike(url: string, liked: boolean): Promise<z.infer<typeof LikeResultSchema> | null> {
    try {
        const response = await fetch(url, { method: liked ? "PUT" : "DELETE" });
        if (!response.ok) { console.error(`HTTP ${response.status} ${response.statusText}`); return null; }
        const result = LikeResultSchema.safeParse(await response.json());
        if (!result.success) { console.error("Error: " + result.error); return null; }
        return result.data;
    } catch (error) {
        console.error("Error sending like:", error);
        return null;
    }
}

// ---------------------------------------------------------------
// Like buttons (meme and comments)
// ---------------------------------------------------------------

function showLiked(button: HTMLButtonElement, liked: boolean, count: number, label: string) {
    button.setAttribute("aria-pressed", String(liked));
    button.setAttribute("aria-label", liked ? `Unlike ${label}` : `Like ${label}`);
    const countElement = button.querySelector("[data-like-count]");
    if (countElement) countElement.textContent = String(count);
}

// Shows the change at once, then settles on what the server says (or undoes it on failure).
// Logged-out visitors are sent to the login page instead (loginURL).
function setUpLikeToggle(button: HTMLButtonElement, url: string, label: string, loginURL: string | undefined) {
    button.addEventListener("click", async () => {
        if (loginURL) { window.location.href = loginURL; return; }
        if (button.disabled) return;

        const wasLiked = button.getAttribute("aria-pressed") === "true";
        const oldCount = Number(button.querySelector("[data-like-count]")?.textContent ?? 0);

        button.disabled = true;
        showLiked(button, !wasLiked, oldCount + (wasLiked ? -1 : 1), label);

        const result = await sendLike(url, !wasLiked);
        if (result === null) showLiked(button, wasLiked, oldCount, label);
        else showLiked(button, result.liked, result.like_count, label);
        button.disabled = false;
    });
}

function setUpLikeButton() {
    const button = document.getElementById("like_button");
    if (!(button instanceof HTMLButtonElement)) return;
    setUpLikeToggle(button, `/api/meme/${button.dataset.memeId}/like`, "meme", button.dataset.loginUrl);
}

// ---------------------------------------------------------------
// Comments
// ---------------------------------------------------------------

function createCommentCard(comment: Comment, loginURL: string | undefined): HTMLElement | null {
    const template = document.getElementById("comment_template");
    if (!(template instanceof HTMLTemplateElement)) { console.error("Error: Cannot find comment template"); return null; }

    const fragment = template.content.cloneNode(true) as DocumentFragment;
    const card = fragment.firstElementChild as HTMLElement;
    const name = displayName(comment.user_id);

    card.querySelector("[data-comment-avatar]")!.textContent = name.charAt(0).toUpperCase();

    const author = card.querySelector<HTMLAnchorElement>("[data-comment-author]")!;
    author.textContent = name;
    author.href = `/user/${encodeURIComponent(comment.user_id)}`;

    const time = card.querySelector<HTMLTimeElement>("[data-comment-time]")!;
    const posted = new Date(comment.created_at);
    time.dateTime = comment.created_at;
    time.textContent = posted.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
    time.title = posted.toLocaleString();

    card.querySelector("[data-comment-text]")!.textContent = comment.text;

    const like = card.querySelector<HTMLButtonElement>("[data-comment-like]")!;
    showLiked(like, comment.liked, comment.like_count, `comment by ${name}`);
    setUpLikeToggle(like, `/api/comment/${comment.id}/like`, `comment by ${name}`, loginURL);

    return card;
}

function showComments(list: HTMLElement, comments: Comment[], position: "append" | "prepend") {
    const loginURL = list.dataset.loginUrl;
    const cards = comments.map(c => createCommentCard(c, loginURL)).filter((c): c is HTMLElement => c !== null);
    if (cards.length === 0) return;

    list.querySelector("[data-comment-empty]")?.classList.add("d-none");
    if (position === "append") list.append(...cards);
    else list.prepend(...cards);
}

async function loadComments(list: HTMLElement, memeID: string) {
    try {
        const response = await fetch(`/api/meme/${memeID}/comments`);
        if (!response.ok) { console.error(`HTTP ${response.status} ${response.statusText}`); return; }
        const result = CommentIndexSchema.safeParse(await response.json());
        if (!result.success) { console.error("Error: " + result.error); return; }
        showComments(list, result.data.data, "append");
    } catch (error) {
        console.error("Error loading comments:", error);
    }
}

function setUpCommentForm(list: HTMLElement) {
    const form = document.getElementById("comment_form");
    if (!(form instanceof HTMLFormElement)) return;
    const textarea = form.querySelector("textarea");
    const submit = form.querySelector<HTMLButtonElement>("button[type=submit]");
    const errorNote = form.querySelector<HTMLElement>("[data-comment-error]");
    if (!textarea || !submit) return;   // logged out: no submit button

    const showError = (message: string | null) => {
        if (!errorNote) return;
        errorNote.textContent = message ?? "";
        errorNote.classList.toggle("d-none", message === null);
    };

    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const text = textarea.value.trim();
        if (text === "") { showError("Comment can't be empty."); return; }

        submit.disabled = true;
        showError(null);
        try {
            const response = await fetch(`/api/meme/${form.dataset.memeId}/comments`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ text })
            });
            const body = await response.json().catch(() => null);

            if (!response.ok) {
                const error = ErrorSchema.safeParse(body);
                showError(error.success ? error.data.error : "Your comment couldn't be posted. Please try again.");
                return;
            }

            const result = CommentSchema.safeParse(body);
            if (!result.success) { console.error("Error: " + result.error); showError("Your comment couldn't be shown. Please reload the page."); return; }

            textarea.value = "";
            showComments(list, [result.data], "prepend");
        } catch (error) {
            console.error("Error posting comment:", error);
            showError("Your comment couldn't be posted. Please try again.");
        } finally {
            submit.disabled = false;
        }
    });
}

document.addEventListener("DOMContentLoaded", () => {
    setUpLikeButton();

    const list = document.getElementById("comment_list");
    const form = document.getElementById("comment_form");
    if (list instanceof HTMLElement) {
        setUpCommentForm(list);
        if (form instanceof HTMLFormElement) loadComments(list, form.dataset.memeId ?? "");
    }

    const meme = readMeme();
    if (meme !== null) drawMeme(meme);
});
