"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

export function ComboImage({ imageUrl, automaticImageUrls, name, className = "combo-image" }: { imageUrl: string | null; automaticImageUrls: string[]; name: string; className?: string }) {
  const [failed, setFailed] = useState<Set<string>>(new Set());
  const automaticImagesKey = automaticImageUrls.join("|");
  useEffect(() => setFailed(new Set()), [imageUrl, automaticImagesKey]);
  const images = imageUrl && !failed.has(imageUrl) ? [imageUrl] : [...new Set(automaticImageUrls)].filter((url) => !failed.has(url)).slice(0, 4);
  return <span className={`${className} combo-image-grid count-${images.length}`} aria-label={images.length ? `Imágenes de ${name}` : `Sin imágenes para ${name}`}>
    {images.length ? images.map((url) => <span key={url}><Image src={url} alt="" fill sizes="160px" unoptimized onError={() => setFailed((current) => new Set(current).add(url))}/></span>) : <b aria-hidden="true">{name.slice(0, 1).toUpperCase()}</b>}
  </span>;
}
