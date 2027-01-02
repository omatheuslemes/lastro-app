"use client";

import { Eye, EyeOff } from "lucide-react";

import { usePrivacy } from "@/components/providers/privacy-provider";
import { Button } from "@/components/ui/button";

export function HideValuesButton({
  variant = "default",
  scrolled = false,
}: {
  variant?: "default" | "liquid";
  scrolled?: boolean;
}) {
  const { hidden, toggle } = usePrivacy();
  const label = hidden ? "Exibir valores" : "Ocultar valores";

  if (variant === "liquid") {
    return (
      <button
        type="button"
        onClick={toggle}
        aria-label={label}
        aria-pressed={hidden}
        title={label}
        data-scrolled={scrolled ? "true" : "false"}
        className="liquid-glass-orb pointer-events-auto flex size-[42px] shrink-0 items-center justify-center rounded-full text-foreground/85 transition-[transform,background,box-shadow,border-color,color] duration-300 hover:text-foreground active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        {hidden ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
      </button>
    );
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={toggle}
      aria-label={label}
      aria-pressed={hidden}
      title={label}
      className="text-muted-foreground hover:text-foreground"
    >
      {hidden ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
    </Button>
  );
}
