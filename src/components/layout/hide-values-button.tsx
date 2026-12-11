"use client";

import { Eye, EyeOff } from "lucide-react";

import { Button } from "@/components/ui/button";
import { usePrivacy } from "@/components/providers/privacy-provider";

export function HideValuesButton() {
  const { hidden, toggle } = usePrivacy();
  const label = hidden ? "Exibir valores" : "Ocultar valores";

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
