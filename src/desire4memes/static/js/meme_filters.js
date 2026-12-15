import { filters } from "fabric";
const scaled = (pixels, imageWidth) => Math.max(2, Math.round(pixels * imageWidth / 1200));
export const FILTER_PRESETS = [
    { id: "none", name: "None", make: () => [] },
    { id: "grayscale", name: "Grayscale", make: () => [new filters.Grayscale()] },
    { id: "blackwhite", name: "Black & White", make: () => [new filters.BlackWhite()] },
    { id: "sepia", name: "Sepia", make: () => [new filters.Sepia()] },
    { id: "vintage", name: "Vintage", make: () => [new filters.Vintage()] },
    { id: "polaroid", name: "Polaroid", make: () => [new filters.Polaroid()] },
    { id: "kodachrome", name: "Kodachrome", make: () => [new filters.Kodachrome()] },
    { id: "technicolor", name: "Technicolor", make: () => [new filters.Technicolor()] },
    { id: "brownie", name: "Brownie", make: () => [new filters.Brownie()] },
    { id: "vivid", name: "Vivid", make: () => [new filters.Saturation({ saturation: 0.6 }), new filters.Contrast({ contrast: 0.1 })] },
    { id: "faded", name: "Faded", make: () => [new filters.Saturation({ saturation: -0.5 }), new filters.Brightness({ brightness: 0.1 })] },
    { id: "deepfried", name: "Deep Fried", make: () => [
            new filters.Saturation({ saturation: 1 }),
            new filters.Contrast({ contrast: 0.5 }),
            new filters.Noise({ noise: 120 }),
        ] },
    { id: "invert", name: "Invert", make: () => [new filters.Invert()] },
    { id: "huerotate", name: "Hue Shift", make: () => [new filters.HueRotation({ rotation: 0.5 })] },
    { id: "pixelate", name: "Pixelate", make: (width) => [new filters.Pixelate({ blocksize: scaled(16, width) })] },
    { id: "blur", name: "Blur", make: () => [new filters.Blur({ blur: 0.25 })] },
    { id: "noise", name: "Grainy", make: () => [new filters.Noise({ noise: 80 })] },
    { id: "sharpen", name: "Sharpen", make: () => [new filters.Convolute({ matrix: [0, -1, 0, -1, 5, -1, 0, -1, 0] })] },
    { id: "emboss", name: "Emboss", make: () => [new filters.Convolute({ matrix: [1, 1, 1, 1, 0.7, -1, -1, -1, -1] })] },
];
export function presetOf(imageFilters, imageWidth) {
    const saved = JSON.stringify(imageFilters.map(filter => filter.toObject()));
    return FILTER_PRESETS.find(preset => JSON.stringify(preset.make(imageWidth).map(filter => filter.toObject())) === saved) ?? null;
}
