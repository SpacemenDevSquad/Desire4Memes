import { Canvas, FabricImage, PencilBrush, Textbox } from "fabric";
const MEME_WIDTH = 1200;
const DEFAULT_SIZE = { width: MEME_WIDTH, height: MEME_WIDTH };
const BRUSH = { color: "#EC0B0B", width: 6 };
const TEXT_STYLE = {
    fontFamily: "Impact, Haettenschweiler, 'Arial Narrow Bold', sans-serif",
    fill: "#FFFFFF",
    stroke: "#000000",
    textAlign: "center",
    paintFirst: "stroke"
};
let canvas;
let tool = "select";
let size = { ...DEFAULT_SIZE };
let hasBackground = false;
let hadActiveObject = false;
function fitToFrame() {
    const column = document.getElementById("canvas_column");
    if (!(column instanceof HTMLElement))
        return;
    const border = 8;
    const available_width = column.clientWidth - border;
    const scale = available_width / size.width;
    canvas.setDimensions({ width: `${Math.floor(size.width * scale)}px`, height: `${Math.floor(size.height * scale)}px` }, { cssOnly: true });
    canvas.calcOffset();
}
function setLogicalSize(width, height) {
    size = { width, height };
    canvas.setDimensions(size, { backstoreOnly: true });
    fitToFrame();
    canvas.requestRenderAll();
}
function readImage(file) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const image = new Image();
        image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
        image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Could not read image")); };
        image.src = url;
    });
}
function toDataURL(image) {
    const width = MEME_WIDTH;
    const height = Math.round(image.naturalHeight * (MEME_WIDTH / image.naturalWidth));
    const scratch = document.createElement("canvas");
    scratch.width = width;
    scratch.height = height;
    const context = scratch.getContext("2d");
    if (context === null)
        throw new Error("2D canvas unavailable");
    context.drawImage(image, 0, 0, width, height);
    return { url: scratch.toDataURL("image/jpeg", 0.9), width, height };
}
async function setBackground(file) {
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
    }
    catch (error) {
        console.error("Error loading uploaded image:", error);
        showError("That image couldn't be loaded. Try a PNG, JPEG, GIF or WebP file.");
    }
}
function applyToolTo(object) {
    object.selectable = tool === "select" || tool === "text";
    if (object instanceof Textbox)
        object.editable = tool === "text";
}
function setTool(next) {
    tool = next;
    const active = canvas.getActiveObject();
    if (active instanceof Textbox && active.isEditing && tool !== "text")
        active.exitEditing();
    canvas.isDrawingMode = tool === "annotate";
    canvas.selection = tool === "select";
    canvas.defaultCursor = tool === "text" ? "text" : "default";
    canvas.hoverCursor = tool === "erase" ? "not-allowed" : "move";
    canvas.forEachObject(applyToolTo);
    if (tool !== "select" && tool !== "text")
        canvas.discardActiveObject();
    canvas.requestRenderAll();
    document.querySelectorAll("[data-tool]").forEach(button => {
        const active = button.dataset.tool === tool;
        button.classList.toggle("active", active);
        button.setAttribute("aria-pressed", String(active));
    });
    document.querySelectorAll("[data-tool-options]").forEach(panel => {
        panel.classList.toggle("d-none", panel.dataset.toolOptions !== tool);
    });
}
function addText(left, top) {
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
function onCanvasMouseDown(event) {
    const target = event.target;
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
    if (active instanceof Textbox && active.isEditing)
        return;
    for (const object of canvas.getActiveObjects())
        canvas.remove(object);
    canvas.discardActiveObject();
    canvas.requestRenderAll();
}
function updatePostButton() {
    const button = document.getElementById("open_post_dialog");
    if (button instanceof HTMLButtonElement)
        button.disabled = !hasBackground;
}
function showError(message) {
    const alert = document.getElementById("create_error");
    if (!(alert instanceof HTMLElement))
        return;
    const text = alert.querySelector("[data-message]");
    if (text)
        text.textContent = message;
    alert.classList.remove("d-none");
}
async function postMeme(event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!(form instanceof HTMLFormElement))
        return;
    if (!form.checkValidity()) {
        form.classList.add("was-validated");
        return;
    }
    const data = new FormData(form);
    const submit = form.querySelector("button[type='submit']");
    if (submit)
        submit.disabled = true;
    canvas.discardActiveObject();
    const fabric_json = { ...canvas.toJSON(), width: size.width, height: size.height };
    try {
        const response = await fetch("/api/create", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                title: String(data.get("title") ?? "").trim(),
                caption: String(data.get("caption") ?? "").trim(),
                fabric: fabric_json
            })
        });
        if (!response.redirected)
            throw new Error(`HTTP ${response.status} ${response.statusText}`);
        window.location.href = response.url;
    }
    catch (error) {
        console.error("Error posting meme:", error);
        const feedback = form.querySelector("[data-post-error]");
        feedback?.classList.remove("d-none");
        if (submit)
            submit.disabled = false;
    }
}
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
    canvas.on("path:created", ({ path }) => applyToolTo(path));
    const upload_input = document.getElementById("upload_image");
    if (!(upload_input instanceof HTMLInputElement)) {
        console.error("Error: Cannot find upload input");
        return;
    }
    upload_input.addEventListener("change", () => {
        const file = upload_input.files?.[0];
        if (file)
            setBackground(file);
        upload_input.value = "";
    });
    const color_input = document.getElementById("brush_color");
    const color_value = document.querySelector("[data-color-value]");
    if (color_input instanceof HTMLInputElement) {
        color_input.value = BRUSH.color;
        color_input.addEventListener("input", () => {
            brush.color = color_input.value;
            if (color_value)
                color_value.textContent = color_input.value.toUpperCase();
        });
    }
    document.querySelectorAll("[data-tool]").forEach(button => {
        button.addEventListener("click", () => setTool(button.dataset.tool));
    });
    document.addEventListener("keydown", (event) => {
        if (event.key !== "Delete" && event.key !== "Backspace")
            return;
        const focused = document.activeElement;
        if (focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement) {
            if (!focused.hasAttribute("data-fabric"))
                return;
        }
        deleteActiveObjects();
    });
    const post_form = document.getElementById("post_form");
    if (!(post_form instanceof HTMLFormElement)) {
        console.error("Error: Cannot find post form");
        return;
    }
    post_form.addEventListener("submit", postMeme);
    const column = document.getElementById("canvas_column");
    if (column instanceof HTMLElement)
        new ResizeObserver(fitToFrame).observe(column);
    window.addEventListener("resize", fitToFrame);
    setLogicalSize(DEFAULT_SIZE.width, DEFAULT_SIZE.height);
    setTool("select");
    updatePostButton();
});
