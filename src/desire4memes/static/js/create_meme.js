import { Canvas, FabricImage, Rect, Ellipse, Textbox } from "fabric";
let canvas;
function resize_canvas(canvas) {
    const width = window.innerWidth / 1.5;
    const height = (9 * width) / 16;
    canvas.setDimensions({ width: width, height: height });
    canvas.renderAll();
}
async function add_meme_background(e) {
    if (!(e.target instanceof HTMLInputElement)) {
        console.error("Error: Input not targetted");
        return;
    }
    if (e.target.files === null) {
        console.error("Error: No file provided");
        return;
    }
    const meme_background = e.target.files[0];
    if (!meme_background)
        return;
    const file_URL = URL.createObjectURL(meme_background);
    const image = await FabricImage.fromURL(file_URL);
    const data_URL = image.toDataURL({ format: 'png' });
    FabricImage.fromURL(data_URL).then(function (img) {
        img.set({
            scaleX: canvas.width / img.width,
            scaleY: canvas.height / img.height,
            left: canvas.width / 2,
            top: canvas.height / 2,
            selectable: false
        });
        canvas.backgroundImage = img;
        canvas.renderAll();
        URL.revokeObjectURL(file_URL);
        URL.revokeObjectURL(data_URL);
    }).catch(function (err) {
        console.error("Error loading uploaded image: ", err);
        URL.revokeObjectURL(file_URL);
        URL.revokeObjectURL(data_URL);
    });
}
function add_rect() {
    const rect = new Rect({
        left: 100,
        top: 100,
        fill: "red",
        width: 60,
        height: 60
    });
    canvas.add(rect);
}
function add_ellipse() {
    const ellipse = new Ellipse({
        rx: 80,
        ry: 40,
        left: 100,
        top: 100,
        fill: "blue"
    });
    canvas.add(ellipse);
}
function add_textbox() {
    const textbox = new Textbox("Edit Me", {
        width: 400,
        fontSize: 24,
        left: 300,
        top: 300,
        fontFamily: "Impact",
        fill: "#333333",
        textAlign: 'left'
    });
    canvas.add(textbox);
}
function delete_active_element() {
    const active_object = canvas.getActiveObject();
    if (active_object) {
        canvas.remove(active_object);
    }
}
async function post_meme() {
    const url = "/api/create";
    const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            title: "Test",
            fabric: JSON.stringify(canvas.toJSON()),
            caption: "Not Yet Implemented"
        })
    });
    if (!response.redirected) {
        console.log("Invalid Post");
        return;
    }
    window.location.href = response.url;
}
document.addEventListener("DOMContentLoaded", () => {
    canvas = new Canvas("meme");
    if (!(canvas instanceof Canvas)) {
        console.error("Error: Cannot find canvas element");
        return;
    }
    document.getElementsByClassName("canvas-container")[0].classList.add("mx-auto");
    const add_meme_background_input = document.getElementById("add_meme_background");
    if (!(add_meme_background_input instanceof HTMLInputElement)) {
        console.error("Error: Cannot find addMemeBackground input element");
        return;
    }
    add_meme_background_input.addEventListener("change", add_meme_background);
    const add_rect_button = document.getElementById("add_rect");
    if (!(add_rect_button instanceof HTMLButtonElement)) {
        console.error("Error: Cannot find addRect button element");
        return;
    }
    add_rect_button.addEventListener("click", add_rect);
    const add_ellipse_button = document.getElementById("add_ellipse");
    if (!(add_ellipse_button instanceof HTMLButtonElement)) {
        console.error("Error: Cannot find addEllipse button element");
        return;
    }
    add_ellipse_button.addEventListener("click", add_ellipse);
    const add_textbox_button = document.getElementById("add_textbox");
    if (!(add_textbox_button instanceof HTMLButtonElement)) {
        console.error("Error: Cannot find addTextbox button element");
        return;
    }
    add_textbox_button.addEventListener("click", add_textbox);
    const delete_button = document.getElementById("delete");
    if (!(delete_button instanceof HTMLButtonElement)) {
        console.error("Error: Cannot find delete button element");
        return;
    }
    delete_button.addEventListener("click", delete_active_element);
    const post_button = document.getElementById("post");
    if (!(post_button instanceof HTMLButtonElement)) {
        console.error("Error: Cannot find post button element");
        return;
    }
    post_button.addEventListener("click", post_meme);
    resize_canvas(canvas);
    window.addEventListener("resize", () => { resize_canvas(canvas); });
});
//# sourceMappingURL=create_meme.js.map