import Image from "next/image";

export type BrandLogoVariant = "wordmark" | "stacked" | "capsule";
export type BrandLogoPlacement = "navbar" | "footer" | "hero" | "custom";

export interface BrandLogoProps {
  variant?: BrandLogoVariant;
  placement?: BrandLogoPlacement;
  inverse?: boolean;
  className?: string;
}

function resolveAsset(variant: BrandLogoVariant, inverse: boolean) {
  if (variant === "wordmark") {
    return {
      src: inverse
        ? "/images/logo-pumve-wordmark-light.png"
        : "/images/logo-pumve-wordmark-dark.png",
      alt: "PUMVE",
      w: 1828,
      h: 247,
    };
  }
  if (variant === "stacked") {
    return {
      src: inverse
        ? "/images/logo-pumve-stacked-light.png"
        : "/images/logo-pumve-stacked-dark.png",
      alt: "PUMVE",
      w: 1804,
      h: 694,
    };
  }
  return {
    src: "/images/logo-pumve-capsule.png",
    alt: "PUMVE Drop Emblem",
    w: 2436,
    h: 781,
  };
}

export function BrandLogo({
  variant = "wordmark",
  placement = "navbar",
  inverse = false,
  className = "",
}: BrandLogoProps) {
  const asset = resolveAsset(variant, inverse);

  let sizeClass = "h-[17px] w-auto";
  if (variant === "wordmark") {
    if (placement === "navbar") {
      sizeClass = "h-[15px] md:h-[17px] w-auto";
    } else if (placement === "footer") {
      sizeClass = "h-[14px] md:h-[16px] w-auto";
    } else if (placement === "hero") {
      sizeClass = "h-6 md:h-7 w-auto";
    }
  } else if (variant === "stacked") {
    sizeClass = placement === "hero" ? "h-12 md:h-14 w-auto" : "h-10 w-auto";
  } else if (variant === "capsule") {
    sizeClass = "h-7 md:h-8 w-auto";
  }

  return (
    <Image
      src={asset.src}
      alt={asset.alt}
      width={asset.w}
      height={asset.h}
      priority={placement === "navbar"}
      className={`${sizeClass} shrink-0 object-contain select-none ${className}`.trim()}
    />
  );
}
