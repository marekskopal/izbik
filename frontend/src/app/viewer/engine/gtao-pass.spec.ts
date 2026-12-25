import {describe, expect, it} from 'vitest';

import {magicSquare, poissonDisk} from './gtao-pass';

describe('ambient occlusion noise', () => {
    it('spreads the numbers of a magic square: every row and column adds up the same', () => {
        const square = magicSquare(5);
        expect([...square].sort((a, b) => a - b)).toEqual(Array.from({length: 25}, (_, i) => i + 1));
        for (let i = 0; i < 5; i++) {
            expect([0, 1, 2, 3, 4].reduce((sum, j) => sum + square[i * 5 + j], 0)).toBe(65);
            expect([0, 1, 2, 3, 4].reduce((sum, j) => sum + square[j * 5 + i], 0)).toBe(65);
        }
    });

    it('writes the denoiser’s samples from the centre out to the full radius', () => {
        const points = poissonDisk(16, 2).match(/vec3\([^)]*\)/g) ?? [];
        expect(points).toHaveLength(16);
        expect(points[0]).toBe('vec3(1, 0, 0)');
        expect(points[15].endsWith(', 1)')).toBe(true);
    });
});
