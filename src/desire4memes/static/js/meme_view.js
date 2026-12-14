import { z } from "zod";
import { MemeSchema, renderMemeImage, displayName, showLiked, setUpLikeToggle, relativeTime } from "./meme_card.js";
function readMeme() {
    const script = document.getElementById("meme_data");
    if (!(script instanceof HTMLScriptElement)) {
        console.error("Error: Cannot find meme data");
        return null;
    }
    const result = MemeSchema.safeParse(JSON.parse(script.textContent ?? "null"));
    if (!result.success) {
        console.error("Error: " + result.error);
        return null;
    }
    return result.data;
}
async function drawMeme(meme) {
    const frame = document.getElementById("meme_image");
    if (!(frame instanceof HTMLElement)) {
        console.error("Error: Cannot find meme frame");
        return;
    }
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
const CommentSchema = z.object({
    id: z.number(),
    user_id: z.string(),
    text: z.string(),
    created_at: z.iso.datetime({ offset: true }),
    like_count: z.number().int(),
    liked: z.boolean()
});
const CommentIndexSchema = z.object({
    timestamp: z.iso.datetime({ offset: true }),
    count: z.number().int().nonnegative(),
    data: z.array(CommentSchema)
});
const ErrorSchema = z.object({ error: z.string() });
const MemeEditSchema = z.object({
    id: z.number(),
    title: z.string(),
    caption: z.string().nullable()
});
async function sendPatch(url, body, fallbackError) {
    try {
        const response = await fetch(url, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body)
        });
        const json = await response.json().catch(() => null);
        if (response.ok)
            return { ok: true, body: json };
        const error = ErrorSchema.safeParse(json);
        return { ok: false, error: error.success ? error.data.error : fallbackError };
    }
    catch (error) {
        console.error("Error saving edit:", error);
        return { ok: false, error: fallbackError };
    }
}
function errorDisplay(form) {
    const note = form.querySelector("[data-edit-error]");
    return (message) => {
        if (!note)
            return;
        note.textContent = message ?? "";
        note.classList.toggle("d-none", message === null);
    };
}
function setUpMemeEditing() {
    const button = document.getElementById("edit_meme_button");
    const form = document.getElementById("meme_edit_form");
    if (!(button instanceof HTMLButtonElement) || !(form instanceof HTMLFormElement))
        return;
    const display = document.querySelector("[data-meme-display]");
    const titleText = document.querySelector("[data-meme-title-text]");
    const captionText = document.querySelector("[data-meme-caption-text]");
    const titleInput = form.querySelector("#edit_meme_title");
    const captionInput = form.querySelector("#edit_meme_caption");
    const submit = form.querySelector("button[type=submit]");
    if (!display || !titleText || !captionText || !titleInput || !captionInput || !submit) {
        console.error("Error: Cannot find the meme edit form's parts");
        return;
    }
    const showError = errorDisplay(form);
    const setEditing = (editing) => {
        display.classList.toggle("d-none", editing);
        form.classList.toggle("d-none", !editing);
        button.classList.toggle("d-none", editing);
        showError(null);
        if (editing) {
            titleInput.value = titleText.textContent ?? "";
            captionInput.value = captionText.textContent ?? "";
            titleInput.focus();
        }
        else {
            button.focus();
        }
    };
    button.addEventListener("click", () => setEditing(true));
    form.querySelector("[data-edit-cancel]")?.addEventListener("click", () => setEditing(false));
    form.addEventListener("keydown", (event) => { if (event.key === "Escape")
        setEditing(false); });
    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const title = titleInput.value.trim();
        if (title === "") {
            showError("Give your meme a title.");
            titleInput.focus();
            return;
        }
        submit.disabled = true;
        const result = await sendPatch(`/api/meme/${form.dataset.memeId}`, { title, caption: captionInput.value.trim() }, "Your changes couldn't be saved. Please try again.");
        submit.disabled = false;
        if (!result.ok) {
            showError(result.error);
            return;
        }
        const saved = MemeEditSchema.safeParse(result.body);
        if (!saved.success) {
            console.error("Error: " + saved.error);
            showError("Saved, but couldn't be shown. Please reload the page.");
            return;
        }
        titleText.textContent = saved.data.title;
        captionText.textContent = saved.data.caption ?? "";
        captionText.classList.toggle("d-none", !saved.data.caption);
        document.title = `${saved.data.title} | Desire4Memes`;
        const image = document.querySelector("#meme_image img");
        if (image)
            image.alt = saved.data.title;
        setEditing(false);
    });
}
function setUpLikeButton() {
    const button = document.getElementById("like_button");
    if (!(button instanceof HTMLButtonElement))
        return;
    const count = Number(button.querySelector("[data-like-count]")?.dataset.likeCount ?? 0);
    showLiked(button, button.getAttribute("aria-pressed") === "true", count, "meme");
    setUpLikeToggle(button, `/api/meme/${button.dataset.memeId}/like`, "meme", button.dataset.loginUrl);
}
function setUpCommentEditing(card, comment) {
    const button = card.querySelector("[data-comment-edit]");
    const form = card.querySelector("[data-comment-edit-form]");
    const text = card.querySelector("[data-comment-text]");
    const textarea = form?.querySelector("textarea");
    const submit = form?.querySelector("button[type=submit]");
    if (!button || !form || !text || !textarea || !submit)
        return;
    const showError = errorDisplay(form);
    const textareaID = `edit_comment_${comment.id}`;
    textarea.id = textareaID;
    form.querySelector("label")?.setAttribute("for", textareaID);
    button.classList.remove("d-none");
    const setEditing = (editing) => {
        text.classList.toggle("d-none", editing);
        form.classList.toggle("d-none", !editing);
        button.classList.toggle("d-none", editing);
        showError(null);
        if (editing) {
            textarea.value = text.textContent ?? "";
            textarea.focus();
        }
        else
            button.focus();
    };
    button.addEventListener("click", () => setEditing(true));
    form.querySelector("[data-edit-cancel]")?.addEventListener("click", () => setEditing(false));
    form.addEventListener("keydown", (event) => { if (event.key === "Escape")
        setEditing(false); });
    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const value = textarea.value.trim();
        if (value === "") {
            showError("Comment can't be empty.");
            return;
        }
        submit.disabled = true;
        const result = await sendPatch(`/api/comment/${comment.id}`, { text: value }, "Your comment couldn't be saved. Please try again.");
        submit.disabled = false;
        if (!result.ok) {
            showError(result.error);
            return;
        }
        const saved = CommentSchema.safeParse(result.body);
        if (!saved.success) {
            console.error("Error: " + saved.error);
            showError("Saved, but couldn't be shown. Please reload the page.");
            return;
        }
        text.textContent = saved.data.text;
        setEditing(false);
    });
}
function createCommentCard(comment, loginURL, currentUser) {
    const template = document.getElementById("comment_template");
    if (!(template instanceof HTMLTemplateElement)) {
        console.error("Error: Cannot find comment template");
        return null;
    }
    const fragment = template.content.cloneNode(true);
    const card = fragment.firstElementChild;
    const name = displayName(comment.user_id);
    card.querySelector("[data-comment-avatar]").textContent = name.charAt(0).toUpperCase();
    const author = card.querySelector("[data-comment-author]");
    author.textContent = name;
    author.href = `/user/${encodeURIComponent(comment.user_id)}`;
    const time = card.querySelector("[data-comment-time]");
    const posted = new Date(comment.created_at);
    time.dateTime = comment.created_at;
    time.textContent = relativeTime(posted);
    time.title = posted.toLocaleString();
    card.querySelector("[data-comment-text]").textContent = comment.text;
    const like = card.querySelector("[data-comment-like]");
    showLiked(like, comment.liked, comment.like_count, `comment by ${name}`);
    setUpLikeToggle(like, `/api/comment/${comment.id}/like`, `comment by ${name}`, loginURL);
    if (currentUser !== undefined && comment.user_id === currentUser)
        setUpCommentEditing(card, comment);
    return card;
}
function showComments(list, comments, position) {
    const loginURL = list.dataset.loginUrl;
    const currentUser = list.dataset.currentUser;
    const cards = comments.map(c => createCommentCard(c, loginURL, currentUser)).filter((c) => c !== null);
    if (cards.length === 0)
        return;
    list.querySelector("[data-comment-empty]")?.classList.add("d-none");
    if (position === "append")
        list.append(...cards);
    else
        list.prepend(...cards);
}
async function loadComments(list, memeID) {
    try {
        const response = await fetch(`/api/meme/${memeID}/comments`);
        if (!response.ok) {
            console.error(`HTTP ${response.status} ${response.statusText}`);
            return;
        }
        const result = CommentIndexSchema.safeParse(await response.json());
        if (!result.success) {
            console.error("Error: " + result.error);
            return;
        }
        showComments(list, result.data.data, "append");
    }
    catch (error) {
        console.error("Error loading comments:", error);
    }
}
function setUpCommentForm(list) {
    const form = document.getElementById("comment_form");
    if (!(form instanceof HTMLFormElement))
        return;
    const textarea = form.querySelector("textarea");
    const submit = form.querySelector("button[type=submit]");
    const errorNote = form.querySelector("[data-comment-error]");
    if (!textarea || !submit)
        return;
    const showError = (message) => {
        if (!errorNote)
            return;
        errorNote.textContent = message ?? "";
        errorNote.classList.toggle("d-none", message === null);
    };
    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const text = textarea.value.trim();
        if (text === "") {
            showError("Comment can't be empty.");
            return;
        }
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
            if (!result.success) {
                console.error("Error: " + result.error);
                showError("Your comment couldn't be shown. Please reload the page.");
                return;
            }
            textarea.value = "";
            showComments(list, [result.data], "prepend");
        }
        catch (error) {
            console.error("Error posting comment:", error);
            showError("Your comment couldn't be posted. Please try again.");
        }
        finally {
            submit.disabled = false;
        }
    });
}
document.addEventListener("DOMContentLoaded", () => {
    setUpLikeButton();
    setUpMemeEditing();
    const list = document.getElementById("comment_list");
    const form = document.getElementById("comment_form");
    if (list instanceof HTMLElement) {
        setUpCommentForm(list);
        if (form instanceof HTMLFormElement)
            loadComments(list, form.dataset.memeId ?? "");
    }
    const meme = readMeme();
    if (meme !== null)
        drawMeme(meme);
});
