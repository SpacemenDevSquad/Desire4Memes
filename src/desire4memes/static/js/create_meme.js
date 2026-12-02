import { Canvas, FabricImage, Rect, Ellipse, Textbox } from "fabric";
let canvas;
function resizeCanvas(canvas) {
    const width = window.innerWidth / 1.5;
    const height = (9 * width) / 16;
    canvas.setDimensions({ width: width, height: height });
    canvas.renderAll();
}
function addMemeBackground(e) {
    if (!(e.target instanceof HTMLInputElement)) {
        console.error("Error: Input not targetted");
        return;
    }
    if (e.target.files === null) {
        console.error("Error: No file provided");
        return;
    }
    const memeBackground = e.target.files[0];
    if (!memeBackground)
        return;
    const fileURL = URL.createObjectURL(memeBackground);
    FabricImage.fromURL(fileURL).then(function (img) {
        img.set({
            scaleX: canvas.width / img.width,
            scaleY: canvas.height / img.height,
            left: canvas.width / 2,
            top: canvas.height / 2,
            selectable: false
        });
        canvas.backgroundImage = img;
        canvas.renderAll();
        URL.revokeObjectURL(fileURL);
    }).catch(function (err) {
        console.error("Error loading uploaded image:", err);
        URL.revokeObjectURL(fileURL);
    });
}
function addRect() {
    const rect = new Rect({
        left: 100,
        top: 100,
        fill: "red",
        width: 60,
        height: 60
    });
    canvas.add(rect);
}
function addEllipse() {
    const ellipse = new Ellipse({
        rx: 80,
        ry: 40,
        left: 100,
        top: 100,
        fill: "blue"
    });
    canvas.add(ellipse);
}
function addTextbox() {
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
function deleteActiveElement() {
    const activeObject = canvas.getActiveObject();
    if (activeObject) {
        canvas.remove(activeObject);
    }
}
document.addEventListener("DOMContentLoaded", () => {
    canvas = new Canvas("meme");
    if (!(canvas instanceof Canvas)) {
        console.error("Error: Cannot find canvas element");
        return;
    }
    document.getElementsByClassName("canvas-container")[0].classList.add("mx-auto");
    const addMemeBackgroundInput = document.getElementById("add_meme_background");
    if (!(addMemeBackgroundInput instanceof HTMLInputElement)) {
        console.error("Error: Cannot find addMemeBackground input element");
        return;
    }
    addMemeBackgroundInput.addEventListener("change", addMemeBackground);
    const addRectButton = document.getElementById("add_rect");
    if (!(addRectButton instanceof HTMLButtonElement)) {
        console.error("Error: Cannot find addRect button element");
        return;
    }
    addRectButton.addEventListener("click", addRect);
    const addEllipseButton = document.getElementById("add_ellipse");
    if (!(addEllipseButton instanceof HTMLButtonElement)) {
        console.error("Error: Cannot find addEllipse button element");
        return;
    }
    addEllipseButton.addEventListener("click", addEllipse);
    const addTextboxButton = document.getElementById("add_textbox");
    if (!(addTextboxButton instanceof HTMLButtonElement)) {
        console.error("Error: Cannot find addTextbox button element");
        return;
    }
    addTextboxButton.addEventListener("click", addTextbox);
    const deleteButton = document.getElementById("delete");
    if (!(deleteButton instanceof HTMLButtonElement)) {
        console.error("Error: Cannot find delete button element");
        return;
    }
    deleteButton.addEventListener("click", deleteActiveElement);
    resizeCanvas(canvas);
    window.addEventListener("resize", () => { resizeCanvas(canvas); });
});
//# sourceMappingURL=create_meme.js.map