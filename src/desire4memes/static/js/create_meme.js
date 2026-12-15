import { Canvas, FabricImage, PencilBrush, Textbox } from "fabric";
import { z } from "zod";
import { toFabricObject, memeSize, MEME_FONT_FAMILY, memeFontReady } from "./meme_card.js";
import { FILTER_PRESETS, presetOf } from "./meme_filters.js";
const MEME_WIDTH = 1200;
const DEFAULT_SIZE = { width: MEME_WIDTH, height: MEME_WIDTH };
const BRUSH = { color: "#EC0B0B", width: 6 };
const TEXT_STYLE = {
    fontFamily: MEME_FONT_FAMILY,
    fill: "#FFFFFF",
    stroke: "#000000",
    textAlign: "center",
    paintFirst: "stroke"
};
let canvas;
let tool = "select";
let size = { ...DEFAULT_SIZE };
let hasBackground = false;
let activeFilter = FILTER_PRESETS[0];
let hadActiveObject = false;
function fitToFrame() {
    const column = document.getElementById("canvas_column");
    if (!(column instanceof HTMLElement))
        return;
    const column_style = getComputedStyle(column);
    const content_width = column.clientWidth - parseFloat(column_style.paddingLeft) - parseFloat(column_style.paddingRight);
    const frame = column.querySelector(".meme-frame");
    const frame_style = frame instanceof HTMLElement ? getComputedStyle(frame) : null;
    const border = frame_style ? parseFloat(frame_style.borderLeftWidth) + parseFloat(frame_style.borderRightWidth) : 0;
    const available_width = content_width - border;
    const scale = available_width / size.width;
    const css_width = Math.floor(size.width * scale);
    const css_height = Math.floor(size.height * scale);
    canvas.setDimensions({ width: `${css_width}px`, height: `${css_height}px` }, { cssOnly: true });
    canvas.calcOffset();
    placeCropGuide(css_width, css_height);
}
function placeCropGuide(css_width, css_height) {
    const guide = document.getElementById("crop_guide");
    if (!(guide instanceof HTMLElement))
        return;
    const side = Math.min(css_width, css_height);
    guide.style.width = `${side}px`;
    guide.style.height = `${side}px`;
    guide.style.left = `${Math.floor((css_width - side) / 2)}px`;
    guide.classList.remove("d-none");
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
function readRemoteImage(url) {
    return new Promise((resolve, reject) => {
        const image = new Image();
        image.crossOrigin = "anonymous";
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error(`Could not load ${url}`));
        image.src = url;
    });
}
async function setBackground(file) {
    try {
        await setBackgroundImage(await readImage(file));
    }
    catch (error) {
        console.error("Error loading uploaded image:", error);
        showError("That image couldn't be loaded. Try a PNG, JPEG, GIF or WebP file.");
    }
}
async function setBackgroundImage(source) {
    const { url, width, height } = toDataURL(source);
    const background = await FabricImage.fromURL(url);
    background.set({ originX: "left", originY: "top", left: 0, top: 0, selectable: false, evented: false });
    setLogicalSize(width, height);
    canvas.backgroundImage = background;
    activeFilter = FILTER_PRESETS[0];
    canvas.requestRenderAll();
    hasBackground = true;
    document.getElementById("canvas_hint")?.classList.add("d-none");
    document.getElementById("create_error")?.classList.add("d-none");
    updatePostButton();
}
const TemplateSchema = z.object({
    id: z.string(),
    name: z.string(),
    url: z.string(),
    width: z.number(),
    height: z.number()
});
const TemplateListSchema = z.object({ data: z.array(TemplateSchema) });
const ErrorSchema = z.object({ error: z.string() });
function templateTile(template) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "template-tile";
    button.dataset.bsDismiss = "modal";
    const image = document.createElement("img");
    image.className = "template-tile-image";
    image.src = template.url;
    image.alt = "";
    image.loading = "lazy";
    image.width = template.width;
    image.height = template.height;
    const name = document.createElement("span");
    name.className = "template-tile-name";
    name.textContent = template.name;
    button.append(image, name);
    button.addEventListener("click", async () => {
        try {
            await setBackgroundImage(await readRemoteImage(template.url));
        }
        catch (error) {
            console.error("Error loading template:", error);
            showError(`The "${template.name}" template couldn't be loaded. Try another one.`);
        }
    });
    return button;
}
const MOSAIC_COLUMNS = [[992, 4], [576, 3], [0, 2]];
const NAME_ALLOWANCE = 0.2;
function mosaicColumnCount() {
    return MOSAIC_COLUMNS.find(([minWidth]) => window.innerWidth >= minWidth)?.[1] ?? 2;
}
function layOutMosaic(grid, tiles) {
    const count = mosaicColumnCount();
    const columns = Array.from({ length: count }, () => {
        const column = document.createElement("div");
        column.className = "template-mosaic-column";
        return column;
    });
    const heights = new Array(count).fill(0);
    for (const tile of tiles) {
        let shortest = 0;
        for (let i = 1; i < count; i++)
            if (heights[i] < heights[shortest])
                shortest = i;
        columns[shortest].appendChild(tile.element);
        heights[shortest] += tile.template.height / tile.template.width + NAME_ALLOWANCE;
    }
    grid.style.setProperty("--mosaic-columns", String(count));
    grid.replaceChildren(...columns);
}
function setUpTemplateDialog() {
    const dialog = document.getElementById("template_dialog");
    const grid = document.getElementById("template_grid");
    const status = dialog?.querySelector("[data-template-status]");
    const search = document.getElementById("template_search");
    if (!dialog || !grid || !status || !(search instanceof HTMLInputElement))
        return;
    let tiles = [];
    let shown = [];
    const showStatus = (message) => {
        status.classList.toggle("d-none", message === null);
        if (message !== null)
            status.textContent = message;
    };
    const update = () => {
        const query = search.value.trim().toLowerCase();
        shown = tiles.filter(tile => tile.template.name.toLowerCase().includes(query));
        layOutMosaic(grid, shown);
        if (tiles.length > 0)
            showStatus(shown.length === 0 ? "No templates match your search." : null);
    };
    let loaded = false;
    const load = async () => {
        if (loaded)
            return;
        loaded = true;
        try {
            const response = await fetch("/api/templates");
            const body = await response.json().catch(() => null);
            if (!response.ok) {
                const error = ErrorSchema.safeParse(body);
                throw new Error(error.success ? error.data.error : `HTTP ${response.status}`);
            }
            const result = TemplateListSchema.safeParse(body);
            if (!result.success)
                throw new Error("Unexpected template list: " + result.error);
            tiles = result.data.data
                .filter(template => template.width > 0 && template.height > 0)
                .map(template => ({ template, element: templateTile(template) }));
            if (tiles.length === 0) {
                showStatus("No templates are available right now.");
                return;
            }
            update();
        }
        catch (error) {
            console.error("Error loading templates:", error);
            loaded = false;
            showStatus(error instanceof Error && !error.message.startsWith("HTTP") && !error.message.startsWith("Unexpected")
                ? error.message : "Meme templates couldn't be loaded. Please try again later.");
        }
    };
    dialog.addEventListener("show.bs.modal", load);
    dialog.addEventListener("shown.bs.modal", () => search.focus());
    search.addEventListener("input", update);
    let columnCount = mosaicColumnCount();
    window.addEventListener("resize", () => {
        const count = mosaicColumnCount();
        if (count === columnCount)
            return;
        columnCount = count;
        if (shown.length > 0)
            layOutMosaic(grid, shown);
    });
}
async function loadSavedMeme() {
    const script = document.getElementById("edit_meme_data");
    if (!(script instanceof HTMLScriptElement))
        return;
    const hint = document.getElementById("canvas_hint");
    try {
        const saved = JSON.parse(script.textContent ?? "null");
        const json = toFabricObject(saved?.fabric ?? null);
        if (json === null)
            throw new Error("No saved canvas");
        await memeFontReady();
        await canvas.loadFromJSON(json);
        const { width, height } = memeSize(json, canvas);
        setLogicalSize(width, height);
        canvas.backgroundImage?.set({ selectable: false, evented: false });
        const background = canvas.backgroundImage;
        activeFilter = background instanceof FabricImage
            ? presetOf(background.filters, background.width)
            : FILTER_PRESETS[0];
        canvas.forEachObject(applyToolTo);
        canvas.requestRenderAll();
        hasBackground = true;
        hint?.classList.add("d-none");
        updatePostButton();
    }
    catch (error) {
        console.error("Error loading the meme to edit:", error);
        hint?.classList.add("d-none");
        const what = document.getElementById("save_picture") ? "Your picture" : "This meme";
        showError(`${what} couldn't be loaded into the editor. Upload an image to start over, or go back.`);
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
    for (const id of ["open_post_dialog", "save_picture"]) {
        const button = document.getElementById(id);
        if (button instanceof HTMLButtonElement)
            button.disabled = !hasBackground;
    }
    const filtersButton = document.getElementById("open_filters");
    if (filtersButton instanceof HTMLButtonElement) {
        const ready = canvas.backgroundImage instanceof FabricImage;
        filtersButton.disabled = !ready;
        if (ready)
            filtersButton.removeAttribute("title");
        else
            filtersButton.title = "Add an image first";
    }
}
const FILTER_PREVIEW_SIZE = 320;
function applyFilter(preset) {
    const background = canvas.backgroundImage;
    if (!(background instanceof FabricImage))
        return;
    background.filters = preset.make(background.width);
    background.applyFilters();
    activeFilter = preset;
    canvas.requestRenderAll();
}
async function loadPreviewSource(src) {
    const image = await readRemoteImage(src);
    const scratch = document.createElement("canvas");
    scratch.width = FILTER_PREVIEW_SIZE;
    scratch.height = Math.round(image.naturalHeight * (FILTER_PREVIEW_SIZE / image.naturalWidth));
    const context = scratch.getContext("2d");
    if (context === null)
        throw new Error("2D canvas unavailable");
    context.drawImage(image, 0, 0, scratch.width, scratch.height);
    return scratch;
}
function filterPreview(source, preset) {
    const image = new FabricImage(source);
    image.filters = preset.make(source.width);
    image.applyFilters();
    return image.toDataURL({ format: "jpeg", quality: 0.85 });
}
function filterTile(preset, preview) {
    const column = document.createElement("div");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "template-tile filter-tile";
    button.dataset.bsDismiss = "modal";
    button.dataset.filterId = preset.id;
    const image = document.createElement("img");
    image.className = "template-tile-image";
    image.src = preview;
    image.alt = "";
    const name = document.createElement("span");
    name.className = "template-tile-name";
    name.textContent = preset.name;
    button.append(image, name);
    button.addEventListener("click", () => applyFilter(preset));
    column.appendChild(button);
    return column;
}
function setUpFilterDialog() {
    const dialog = document.getElementById("filter_dialog");
    const grid = document.getElementById("filter_grid");
    const status = dialog?.querySelector("[data-filter-status]");
    if (!dialog || !grid || !status)
        return;
    const markActive = () => {
        grid.querySelectorAll("[data-filter-id]").forEach(button => {
            button.setAttribute("aria-pressed", String(button.dataset.filterId === activeFilter?.id));
        });
    };
    let built = false;
    const build = async () => {
        if (built) {
            markActive();
            return;
        }
        built = true;
        try {
            const source = await loadPreviewSource(dialog.dataset.previewSrc ?? "");
            grid.replaceChildren(...FILTER_PRESETS.map(preset => filterTile(preset, filterPreview(source, preset))));
            status.classList.add("d-none");
            markActive();
        }
        catch (error) {
            console.error("Error drawing filter previews:", error);
            built = false;
            status.textContent = "The filters couldn't be loaded. Please try again.";
        }
    };
    dialog.addEventListener("show.bs.modal", build);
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
    const title = String(data.get("title") ?? "").trim();
    const caption = String(data.get("caption") ?? "").trim();
    const feedback = form.querySelector("[data-post-error]");
    const memeID = form.dataset.memeId;
    if (memeID !== undefined) {
        try {
            const response = await fetch(`/api/meme/${memeID}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ title, caption, fabric: fabric_json })
            });
            if (response.ok) {
                window.location.href = `/meme/${memeID}`;
                return;
            }
            const body = await response.json().catch(() => null);
            const message = (body !== null && typeof body === "object" && "error" in body && typeof body.error === "string") ? body.error : null;
            if (feedback && message)
                feedback.textContent = message;
            throw new Error(`HTTP ${response.status} ${response.statusText}`);
        }
        catch (error) {
            console.error("Error saving meme:", error);
            feedback?.classList.remove("d-none");
            if (submit)
                submit.disabled = false;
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
        if (!response.redirected)
            throw new Error(`HTTP ${response.status} ${response.statusText}`);
        window.location.href = response.url;
    }
    catch (error) {
        console.error("Error posting meme:", error);
        feedback?.classList.remove("d-none");
        if (submit)
            submit.disabled = false;
    }
}
async function errorMessage(response) {
    const body = await response.json().catch(() => null);
    return (body !== null && typeof body === "object" && "error" in body && typeof body.error === "string") ? body.error : null;
}
function setUpPictureSaving(saveButton) {
    const profileURL = saveButton.dataset.profileUrl ?? "/home";
    const feedback = document.querySelector("[data-save-error]");
    const showFailure = (message) => {
        if (feedback) {
            feedback.textContent = message ?? "Something went wrong saving your picture. Try again.";
            feedback.classList.remove("d-none");
        }
    };
    saveButton.addEventListener("click", async () => {
        saveButton.disabled = true;
        feedback?.classList.add("d-none");
        canvas.discardActiveObject();
        const fabric_json = { ...canvas.toJSON(), width: size.width, height: size.height };
        try {
            const response = await fetch("/api/user/avatar", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ fabric: fabric_json })
            });
            if (response.ok) {
                window.location.href = profileURL;
                return;
            }
            showFailure(await errorMessage(response));
        }
        catch (error) {
            console.error("Error saving profile picture:", error);
            showFailure(null);
        }
        saveButton.disabled = false;
    });
    const removeButton = document.getElementById("remove_picture");
    if (removeButton instanceof HTMLButtonElement) {
        removeButton.addEventListener("click", async () => {
            if (!window.confirm("Remove your profile picture? Your initial will show instead."))
                return;
            removeButton.disabled = true;
            try {
                const response = await fetch("/api/user/avatar", { method: "DELETE" });
                if (response.ok) {
                    window.location.href = profileURL;
                    return;
                }
                showFailure(await errorMessage(response));
            }
            catch (error) {
                console.error("Error removing profile picture:", error);
                showFailure(null);
            }
            removeButton.disabled = false;
        });
    }
}
function setUpMemeDeleting() {
    const dialog = document.getElementById("delete_meme_dialog");
    const confirmButton = dialog?.querySelector("[data-delete-confirm]");
    const errorNote = dialog?.querySelector("[data-delete-error]");
    const memeID = confirmButton?.dataset.memeId;
    if (!dialog || !confirmButton || memeID === undefined)
        return;
    dialog.addEventListener("show.bs.modal", () => errorNote?.classList.add("d-none"));
    const showError = (message) => {
        if (!errorNote)
            return;
        errorNote.textContent = message;
        errorNote.classList.remove("d-none");
    };
    confirmButton.addEventListener("click", async () => {
        confirmButton.disabled = true;
        try {
            const response = await fetch(`/api/meme/${memeID}`, { method: "DELETE" });
            if (response.ok) {
                const body = await response.json().catch(() => null);
                const next = (body !== null && typeof body === "object" && "redirect" in body && typeof body.redirect === "string") ? body.redirect : "/home";
                window.location.href = next;
                return;
            }
            showError(await errorMessage(response) ?? "Your meme couldn't be deleted. Please try again.");
        }
        catch (error) {
            console.error("Error deleting meme:", error);
            showError("Your meme couldn't be deleted. Please try again.");
        }
        confirmButton.disabled = false;
    });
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
    void memeFontReady().then(() => {
        canvas.getObjects().forEach(object => { if (object instanceof Textbox)
            object.initDimensions(); });
        canvas.requestRenderAll();
    });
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
    setUpTemplateDialog();
    setUpFilterDialog();
    setUpMemeDeleting();
    const post_form = document.getElementById("post_form");
    const save_picture = document.getElementById("save_picture");
    if (post_form instanceof HTMLFormElement)
        post_form.addEventListener("submit", postMeme);
    else if (save_picture instanceof HTMLButtonElement)
        setUpPictureSaving(save_picture);
    else
        console.error("Error: Cannot find post form");
    const column = document.getElementById("canvas_column");
    if (column instanceof HTMLElement)
        new ResizeObserver(fitToFrame).observe(column);
    window.addEventListener("resize", fitToFrame);
    setLogicalSize(DEFAULT_SIZE.width, DEFAULT_SIZE.height);
    setTool("select");
    updatePostButton();
    loadSavedMeme();
});
