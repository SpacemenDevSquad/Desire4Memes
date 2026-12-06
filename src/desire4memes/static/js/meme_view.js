// Meme detail page: draws the meme, and handles the like button and the
// comment box (both front-end only until the backend supports them).
import { MemeSchema, renderMemeImage } from "./meme_card.js";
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
// TODO: likes endpoint. Toggles locally and resets on reload.
function setUpLikeButton() {
    const button = document.getElementById("like_button");
    if (!(button instanceof HTMLButtonElement))
        return;
    const count = button.querySelector("[data-like-count]");
    const base = Number(count?.textContent ?? 0);
    button.addEventListener("click", () => {
        const liked = button.getAttribute("aria-pressed") !== "true";
        button.setAttribute("aria-pressed", String(liked));
        button.setAttribute("aria-label", liked ? "Unlike" : "Like");
        if (count)
            count.textContent = String(base + (liked ? 1 : 0));
    });
}
// TODO: comments endpoint. For now the form explains that comments aren't saved.
function setUpCommentForm() {
    const form = document.getElementById("comment_form");
    if (!(form instanceof HTMLFormElement))
        return;
    form.addEventListener("submit", (event) => {
        event.preventDefault();
        form.querySelector("[data-comment-note]")?.classList.remove("d-none");
    });
}
document.addEventListener("DOMContentLoaded", () => {
    setUpLikeButton();
    setUpCommentForm();
    const meme = readMeme();
    if (meme !== null)
        drawMeme(meme);
});
//# sourceMappingURL=meme_view.js.map