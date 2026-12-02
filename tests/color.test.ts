import { describe, expect, it } from 'vitest';
import { hexToRgb, hslToHex, isHexColor, multiply, normalizeHex, rgbToHex } from '../src/core';

describe('color', () => {
  it('normalizes hex', () => {
    expect(normalizeHex('#ABC')).toBe('#aabbcc');
    expect(normalizeHex(' #A0b1C2 ')).toBe('#a0b1c2');
    expect(normalizeHex('red')).toBeNull();
    expect(normalizeHex('#12345')).toBeNull();
    expect(isHexColor('#fff')).toBe(true);
    expect(isHexColor(42)).toBe(false);
  });

  it('round-trips rgb', () => {
    expect(hexToRgb('#ff8000')).toEqual({ r: 255, g: 128, b: 0 });
    expect(rgbToHex({ r: 300, g: -5, b: 127.6 })).toBe('#ff0080');
  });

  it('converts hsl', () => {
    expect(hslToHex(0, 1, 0.5)).toBe('#ff0000');
    expect(hslToHex(120, 1, 0.5)).toBe('#00ff00');
    expect(hslToHex(240, 1, 0.5)).toBe('#0000ff');
    expect(hslToHex(0, 0, 1)).toBe('#ffffff');
  });

  it('multiplies like the 2D tint pass', () => {
    expect(multiply('#ffffff', '#c0392b')).toBe('#c0392b');
    expect(multiply('#000000', '#c0392b')).toBe('#000000');
    expect(multiply('#808080', '#ff0000')).toBe('#800000');
  });
});
