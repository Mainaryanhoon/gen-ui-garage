"use client";

import { useEffect, useState } from "react";
import type { Catalogue } from "@/lib/schemas/garage";

const SLIDE_MS = 4500;

interface Props {
  catalogue: Catalogue;
  className?: string;
  onSlideChange?: (index: number) => void;
  /** Allow dot navigation (foreground); backdrop stays pointer-events-none on images */
  interactiveDots?: boolean;
  hideFooter?: boolean;
}

export function ArrivalBikeCarousel({
  catalogue,
  className = "",
  onSlideChange,
  interactiveDots = false,
  hideFooter = false,
}: Props) {
  const bikes = catalogue.bikes;
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (bikes.length <= 1) return;
    const id = window.setInterval(() => {
      setIndex((i) => {
        const next = (i + 1) % bikes.length;
        onSlideChange?.(next);
        return next;
      });
    }, SLIDE_MS);
    return () => window.clearInterval(id);
  }, [bikes.length, onSlideChange]);

  const setSlide = (i: number) => {
    setIndex(i);
    onSlideChange?.(i);
  };

  const active = bikes[index] ?? bikes[0];
  const backdropImg =
    active?.variants[0]?.image_url || active?.hero_image_url || "";

  return (
    <div className={`absolute inset-0 overflow-hidden ${className}`} aria-hidden={!interactiveDots}>
      <div className="pointer-events-none absolute inset-0">
        {bikes.map((bike, i) => {
          const src = bike.variants[0]?.image_url || bike.hero_image_url;
          return (
            <img
              key={bike.id}
              src={src}
              alt=""
              data-testid={i === index ? "arrival-carousel-img" : undefined}
              className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-700 ease-in-out ${
                i === index ? "opacity-[0.42]" : "opacity-0"
              }`}
            />
          );
        })}
        {!bikes.length && backdropImg ? (
          <img
            src={backdropImg}
            alt=""
            data-testid="arrival-carousel-img"
            className="absolute inset-0 h-full w-full object-cover object-center opacity-[0.42]"
          />
        ) : null}
        <div className="absolute inset-0 bg-gradient-to-r from-[#0b0b0c]/95 via-[#0b0b0c]/55 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0b0b0c] via-transparent to-[#0b0b0c]/70" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_70%_80%,rgba(194,170,103,0.14)_0%,transparent_50%)]" />
      </div>

      {!hideFooter && (
        <div
          className={`absolute inset-x-0 bottom-0 z-[2] flex items-center justify-between border-t border-[#353535]/50 px-1 pt-3 ${
            interactiveDots ? "pointer-events-auto" : "pointer-events-none"
          }`}
        >
        <span className="text-xs text-[#a8a8a8]">
          Showroom Spotlight:{" "}
          <strong className="font-medium text-[#f3f3f0]">{active?.name}</strong>
        </span>
        <div className="flex items-center gap-1.5">
          {bikes.map((b, idx) => (
            <button
              key={b.id}
              type="button"
              aria-label={`Show ${b.name}`}
              disabled={!interactiveDots}
              onClick={() => interactiveDots && setSlide(idx)}
              className={`h-1.5 rounded-full transition-all ${
                idx === index ? "w-5 bg-[#c2aa67]" : "w-1.5 bg-[#4a4a4a]"
              } ${interactiveDots ? "cursor-pointer" : ""}`}
            />
          ))}
        </div>
      </div>
      )}
    </div>
  );
}