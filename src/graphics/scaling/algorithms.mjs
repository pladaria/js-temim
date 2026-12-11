import { scaleXBRZ4x } from '../../vendor/xbrz4x.mjs';

// Add an algorithm here to expose it in the menu and give it a separate cached variant.
// Scalers accept and return { width, height, rgba }; source pixels must remain unchanged.
export const SCALING_ALGORITHMS = Object.freeze([
    Object.freeze({ id: 'original', labelKey: 'upscalingOriginal', scale: (image) => image }),
    Object.freeze({ id: 'xbrz4x', labelKey: 'upscalingXBRZ4x', scale: scaleXBRZ4x }),
]);

export function scalingAlgorithm(id) {
    return SCALING_ALGORITHMS.find((algorithm) => algorithm.id === id) ?? null;
}

export function resolveScalingAlgorithm(value, fallback = 'xbrz4x') {
    return scalingAlgorithm(value)?.id ?? scalingAlgorithm(fallback)?.id ?? 'original';
}
