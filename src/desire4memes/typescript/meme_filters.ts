import { filters } from "fabric";

// ---------------------------------------------------------------
// Filter presets for "Apply Filters" on the editor
// Each preset is a fixed look made of Fabric image filters. It's applied to the
// meme's background image only (text and drawings keep their colours), one preset
// at a time. Fabric saves an image's filters in the canvas JSON, so a posted meme
// keeps its filter, and /edit/<id> can switch or remove it (the original image is kept).
//
// To add a preset: add an entry with a unique id. make() gets the image's width in
// pixels, for filters whose effect is measured in pixels (e.g. Pixelate's block size).
// ---------------------------------------------------------------

export type FilterPreset = {
    id: string,
    name: string,
    make: (imageWidth: number) => filters.BaseFilter<string>[]
};

// Pixel-based effects are tuned for a 1200px-wide meme (MEME_WIDTH) and scaled to other widths,
// so the small previews in the dialog look like the result on the meme.
const scaled = (pixels: number, imageWidth: number) => Math.max(2, Math.round(pixels * imageWidth / 1200));

export const FILTER_PRESETS: readonly FilterPreset[] = [
    { id: "none",        name: "None",          make: () => [] },
    { id: "grayscale",   name: "Grayscale",     make: () => [new filters.Grayscale()] },
    { id: "blackwhite",  name: "Black & White", make: () => [new filters.BlackWhite()] },
    { id: "sepia",       name: "Sepia",         make: () => [new filters.Sepia()] },
    { id: "vintage",     name: "Vintage",       make: () => [new filters.Vintage()] },
    { id: "polaroid",    name: "Polaroid",      make: () => [new filters.Polaroid()] },
    { id: "kodachrome",  name: "Kodachrome",    make: () => [new filters.Kodachrome()] },
    { id: "technicolor", name: "Technicolor",   make: () => [new filters.Technicolor()] },
    { id: "brownie",     name: "Brownie",       make: () => [new filters.Brownie()] },
    { id: "vivid",       name: "Vivid",         make: () => [new filters.Saturation({ saturation: 0.6 }), new filters.Contrast({ contrast: 0.1 })] },
    { id: "faded",       name: "Faded",         make: () => [new filters.Saturation({ saturation: -0.5 }), new filters.Brightness({ brightness: 0.1 })] },
    { id: "deepfried",   name: "Deep Fried",    make: () => [
        new filters.Saturation({ saturation: 1 }),
        new filters.Contrast({ contrast: 0.5 }),
        new filters.Noise({ noise: 120 }),
    ] },
    { id: "invert",      name: "Invert",        make: () => [new filters.Invert()] },
    { id: "huerotate",   name: "Hue Shift",     make: () => [new filters.HueRotation({ rotation: 0.5 })] },
    { id: "pixelate",    name: "Pixelate",      make: (width) => [new filters.Pixelate({ blocksize: scaled(16, width) })] },
    { id: "blur",        name: "Blur",          make: () => [new filters.Blur({ blur: 0.25 })] },
    { id: "noise",       name: "Grainy",        make: () => [new filters.Noise({ noise: 80 })] },
    { id: "sharpen",     name: "Sharpen",       make: () => [new filters.Convolute({ matrix: [0, -1, 0, -1, 5, -1, 0, -1, 0] })] },
    { id: "emboss",      name: "Emboss",        make: () => [new filters.Convolute({ matrix: [1, 1, 1, 1, 0.7, -1, -1, -1, -1] })] },
];

// Which preset a saved image's filters came from ("none" if it has none, null if they match no preset)
export function presetOf(imageFilters: filters.BaseFilter<string>[], imageWidth: number): FilterPreset | null {
    const saved = JSON.stringify(imageFilters.map(filter => filter.toObject()));
    return FILTER_PRESETS.find(preset =>
        JSON.stringify(preset.make(imageWidth).map(filter => filter.toObject())) === saved) ?? null;
}
