/** Paquete de referencias distintas o varias unidades de una misma referencia. */
export function hasPackageContents(items: ReadonlyArray<{ quantity: number }>) {
  return items.length >= 2 || (items.length === 1 && items[0].quantity >= 2);
}
