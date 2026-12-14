import { Canvas, FabricImage, FabricObject, PencilBrush, Textbox, TPointerEventInfo, TPointerEvent } from "fabric";
import { Meme, toFabricObject, memeSize } from "./meme_card.js";

// ---------------------------------------------------------------
// Canvas sizing
// Every meme has the same "logical" width (MEME_WIDTH); the uploaded
// image is resampled to it and the height follows its aspect ratio.
// On screen the canvas is scaled with CSS to fill its column's width,
// so every image fills the editor the same way regardless of its
// resolution. Fabric maps the pointer through that CSS scaling.
// ---------------------------------------------------------------

const MEME_WIDTH = 1200;                       // width of every saved meme, in px
const DEFAULT_SIZE = { width: MEME_WIDTH, height: MEME_WIDTH };

// Annotate brush and meme text styling
const BRUSH = { color: "#EC0B0B", width: 6 };
const TEXT_STYLE = {
    fontFamily: "Impact, Haettenschweiler, 'Arial Narrow Bold', sans-serif",
    fill: "#FFFFFF",
    stroke: "#000000",
    textAlign: "center",
    paintFirst: "stroke"
} as const;

type Tool = "select" | "text" | "annotate" | "erase";

let canvas: Canvas;
let tool: Tool = "select";
let size = { ...DEFAULT_SIZE };
let hasBackground = false;
let hadActiveObject = false;   // was something selected when this click started?

function fitToFrame() {
    const column = document.getElementById("canvas_column");
    if (!(column instanceof HTMLElement)) return;

    const border = 8;   // .meme-frame border, both sides
    const available_width = column.clientWidth - border;
    const scale = available_width / size.width;

    canvas.setDimensions(
        { width: `${Math.floor(size.width * scale)}px`, height: `${Math.floor(size.height * scale)}px` },
        { cssOnly: true }
    );
    canvas.calcOffset();
}

function setLogicalSize(width: number, height: number) {
    size = { width, height };
    canvas.setDimensions(size, { backstoreOnly: true });
    fitToFrame();
    canvas.requestRenderAll();
}

// ---------------------------------------------------------------
// Background image
// ---------------------------------------------------------------

function readImage(file: File): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const image = new Image();
        image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
        image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Could not read image")); };
        image.src = url;
    });
}

// Resamples to MEME_WIDTH and re-encodes as a data URL, so the saved
// Fabric JSON is self-contained and every meme has the same width.
function toDataURL(image: HTMLImageElement): { url: string, width: number, height: number } {
    const width = MEME_WIDTH;
    const height = Math.round(image.naturalHeight * (MEME_WIDTH / image.naturalWidth));

    const scratch = document.createElement("canvas");
    scratch.width = width;
    scratch.height = height;
    const context = scratch.getContext("2d");
    if (context === null) throw new Error("2D canvas unavailable");
    context.drawImage(image, 0, 0, width, height);

    return { url: scratch.toDataURL("image/jpeg", 0.9), width, height };
}

async function setBackground(file: File) {
    try {
        const { url, width, height } = toDataURL(await readImage(file));
        const background = await FabricImage.fromURL(url);
        background.set({ originX: "left", originY: "top", left: 0, top: 0, selectable: false, evented: false });

        setLogicalSize(width, height);
        canvas.backgroundImage = background;
        canvas.requestRenderAll();

        hasBackground = true;
        document.getElementById("canvas_hint")?.classList.add("d-none");
        updatePostButton();
    } catch (error) {
        console.error("Error loading uploaded image:", error);
        showError("That image couldn't be loaded. Try a PNG, JPEG, GIF or WebP file.");
    }
}

// ---------------------------------------------------------------
// Editing a posted meme (/edit/<id>): load it back onto the canvas
// ---------------------------------------------------------------

async function loadSavedMeme() {
    const script = document.getElementById("edit_meme_data");
    if (!(script instanceof HTMLScriptElement)) return;   // /create: nothing to load

    const hint = document.getElementById("canvas_hint");
    try {
        const saved = JSON.parse(script.textContent ?? "null") as { fabric?: Meme["fabric"] } | null;
        const json = toFabricObject(saved?.fabric ?? null);
        if (json === null) throw new Error("No saved canvas");

        await canvas.loadFromJSON(json);
        const { width, height } = memeSize(json, canvas);
        setLogicalSize(width, height);

        // Same rules as a freshly built meme: the background can't be picked up,
        // and text / drawings follow the current tool.
        canvas.backgroundImage?.set({ selectable: false, evented: false });
        canvas.forEachObject(applyToolTo);
        canvas.requestRenderAll();

        hasBackground = true;
        hint?.classList.add("d-none");
        updatePostButton();
    } catch (error) {
        console.error("Error loading the meme to edit:", error);
        hint?.classList.add("d-none");
        showError("This meme couldn't be loaded into the editor. Upload an image to start over, or go back.");
    }
}

// ---------------------------------------------------------------
// Tools
// ---------------------------------------------------------------

// Applies the current tool's rules to one object: anything can be picked
// up in Select and Text mode, but text is only editable in Text mode.
function applyToolTo(object: FabricObject) {
    object.selectable = tool === "select" || tool === "text";
    if (object instanceof Textbox) object.editable = tool === "text";
}

function setTool(next: Tool) {
    tool = next;

    const active = canvas.getActiveObject();
    if (active instanceof Textbox && active.isEditing && tool !== "text") active.exitEditing();

    canvas.isDrawingMode = tool === "annotate";
    canvas.selection = tool === "select";
    canvas.defaultCursor = tool === "text" ? "text" : "default";
    canvas.hoverCursor = tool === "erase" ? "not-allowed" : "move";
    canvas.forEachObject(applyToolTo);
    if (tool !== "select" && tool !== "text") canvas.discardActiveObject();
    canvas.requestRenderAll();

    document.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach(button => {
        const active = button.dataset.tool === tool;
        button.classList.toggle("active", active);
        button.setAttribute("aria-pressed", String(active));
    });

    // The customization card appears only for a tool that has options (Annotate)
    document.querySelectorAll<HTMLElement>("[data-tool-options]").forEach(panel => {
        panel.classList.toggle("d-none", panel.dataset.toolOptions !== tool);
    });
}

function addText(left: number, top: number) {
    const font_size = Math.round(size.width / 12);
    const textbox = new Textbox("YOUR TEXT", {
        ...TEXT_STYLE,
        left,
        top,
        width: size.width * 0.6,
        fontSize: font_size,
        strokeWidth: Math.max(1, font_size / 16)
    });

    applyToolTo(textbox);
    canvas.add(textbox);
    canvas.setActiveObject(textbox);
    textbox.enterEditing();
    textbox.selectAll();
    canvas.requestRenderAll();
}

function onCanvasMouseDown(event: TPointerEventInfo<TPointerEvent>) {
    const target: FabricObject | undefined = event.target;

    // In Text mode, clicking empty space adds a textbox, unless the click
    // is just leaving a textbox that was being edited.
    if (tool === "text" && target === undefined && !hadActiveObject) {
        addText(event.scenePoint.x, event.scenePoint.y);
    }
    else if (tool === "erase" && target !== undefined) {
        canvas.remove(target);
        canvas.requestRenderAll();
    }
}

function deleteActiveObjects() {
    const active = canvas.getActiveObject();
    if (active instanceof Textbox && active.isEditing) return;

    for (const object of canvas.getActiveObjects()) canvas.remove(object);
    canvas.discardActiveObject();
    canvas.requestRenderAll();
}

// ---------------------------------------------------------------
// Posting
// ---------------------------------------------------------------

function updatePostButton() {
    const button = document.getElementById("open_post_dialog");
    if (button instanceof HTMLButtonElement) button.disabled = !hasBackground;
}

function showError(message: string) {
    const alert = document.getElementById("create_error");
    if (!(alert instanceof HTMLElement)) return;
    const text = alert.querySelector("[data-message]");
    if (text) text.textContent = message;
    alert.classList.remove("d-none");
}

async function postMeme(event: SubmitEvent) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!(form instanceof HTMLFormElement)) return;
    if (!form.checkValidity()) { form.classList.add("was-validated"); return; }

    const data = new FormData(form);
    const submit = form.querySelector<HTMLButtonElement>("button[type='submit']");
    if (submit) submit.disabled = true;

    canvas.discardActiveObject();

    // Send the Fabric object itself (not a JSON string), plus the canvas
    // size, which Fabric's toJSON() leaves out. The feed reads both.
    const fabric_json = { ...canvas.toJSON(), width: size.width, height: size.height };

    const title = String(data.get("title") ?? "").trim();
    const caption = String(data.get("caption") ?? "").trim();
    const feedback = form.querySelector("[data-post-error]");

    // Editing: save over the existing meme, then go back to it
    const memeID = form.dataset.memeId;
    if (memeID !== undefined) {
        try {
            const response = await fetch(`/api/meme/${memeID}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ title, caption, fabric: fabric_json })
            });
            if (response.ok) { window.location.href = `/meme/${memeID}`; return; }

            const body: unknown = await response.json().catch(() => null);
            const message = (body !== null && typeof body === "object" && "error" in body && typeof body.error === "string") ? body.error : null;
            if (feedback && message) feedback.textContent = message;
            throw new Error(`HTTP ${response.status} ${response.statusText}`);
        } catch (error) {
            console.error("Error saving meme:", error);
            feedback?.classList.remove("d-none");
            if (submit) submit.disabled = false;
        }
        return;
    }

    try {
        const response = await fetch("/api/create", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                title,
                caption,
                fabric: fabric_json
            })
        });

        if (!response.redirected) throw new Error(`HTTP ${response.status} ${response.statusText}`);
        window.location.href = response.url;
    } catch (error) {
        console.error("Error posting meme:", error);
        feedback?.classList.remove("d-none");
        if (submit) submit.disabled = false;
    }
}

// ---------------------------------------------------------------
// Setup
// ---------------------------------------------------------------

document.addEventListener("DOMContentLoaded", () => {
    canvas = new Canvas("meme", {
        width: DEFAULT_SIZE.width,
        height: DEFAULT_SIZE.height,
        backgroundColor: "#FFFFFF",
        preserveObjectStacking: true
    });

    const brush = new PencilBrush(canvas);
    brush.color = BRUSH.color;
    brush.width = BRUSH.width;
    canvas.freeDrawingBrush = brush;

    canvas.on("mouse:down:before", () => { hadActiveObject = canvas.getActiveObject() !== undefined; });
    canvas.on("mouse:down", onCanvasMouseDown);
    // Fabric adds drawn paths after the drawing ends; keep them unselectable while annotating.
    canvas.on("path:created", ({ path }) => applyToolTo(path));

    // Upload Image
    const upload_input = document.getElementById("upload_image");
    if (!(upload_input instanceof HTMLInputElement)) { console.error("Error: Cannot find upload input"); return; }
    upload_input.addEventListener("change", () => {
        const file = upload_input.files?.[0];
        if (file) setBackground(file);
        upload_input.value = "";
    });

    // Annotate colour: changes the brush for the next stroke
    const color_input = document.getElementById("brush_color");
    const color_value = document.querySelector<HTMLElement>("[data-color-value]");
    if (color_input instanceof HTMLInputElement) {
        color_input.value = BRUSH.color;
        color_input.addEventListener("input", () => {
            brush.color = color_input.value;
            if (color_value) color_value.textContent = color_input.value.toUpperCase();
        });
    }

    // Tool buttons
    document.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach(button => {
        button.addEventListener("click", () => setTool(button.dataset.tool as Tool));
    });

    // Delete / Backspace removes the selection (but not while typing)
    document.addEventListener("keydown", (event) => {
        if (event.key !== "Delete" && event.key !== "Backspace") return;
        const focused = document.activeElement;
        if (focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement) {
            // Fabric's hidden textarea is used while editing a textbox
            if (!focused.hasAttribute("data-fabric")) return;
        }
        deleteActiveObjects();
    });

    // Post dialog
    const post_form = document.getElementById("post_form");
    if (!(post_form instanceof HTMLFormElement)) { console.error("Error: Cannot find post form"); return; }
    post_form.addEventListener("submit", postMeme);

    // Keep the canvas fitted to its column
    const column = document.getElementById("canvas_column");
    if (column instanceof HTMLElement) new ResizeObserver(fitToFrame).observe(column);
    window.addEventListener("resize", fitToFrame);

    setLogicalSize(DEFAULT_SIZE.width, DEFAULT_SIZE.height);
    setTool("select");
    updatePostButton();

    loadSavedMeme();
});
