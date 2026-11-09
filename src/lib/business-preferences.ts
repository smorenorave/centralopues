export type BusinessMode = "PRODUCTS" | "SERVICES" | "BOTH";
export const defaultAppearance = { primary: "#126b5a", secondary: "#dd694e", background: "#f3f5f2", buttons: "#126b5a", menu: "#0d322b", headings: "#17231f", highlights: "#d9a72e" };
export type Appearance = typeof defaultAppearance;
export function readAppearance(json: string | null): Appearance {
  try { return { ...defaultAppearance, ...JSON.parse(json ?? "{}") }; } catch { return { ...defaultAppearance }; }
}
export function contrastText(hex: string) {
  const rgb = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255).map((v) => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2] > .179 ? "#17231f" : "#ffffff";
}
export function readableColor(color: string, background: string) {
  const luminance = (hex: string) => { const c = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255).map((v) => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
  const a = luminance(color), b = luminance(background);
  return (Math.max(a, b) + .05) / (Math.min(a, b) + .05) >= 4.5 ? color : contrastText(background);
}
export function allowedSaleTypes(mode: string) { return mode === "PRODUCTS" ? ["PRODUCT"] : mode === "SERVICES" ? ["SERVICE"] : ["PRODUCT", "SERVICE"]; }
