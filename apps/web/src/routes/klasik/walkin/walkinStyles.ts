import { cn } from "@/lib/utils";
import { controlClass, focusClass } from "../verification/idebkuStyles";

export const walkinBlueButtonClass = cn(
  "inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-[3px] bg-(--idebku-process) px-5 text-caption font-medium text-white hover:brightness-90 disabled:cursor-not-allowed disabled:opacity-50 lg:min-h-[36px]",
  focusClass,
);

export const walkinControlClass = cn(
  controlClass,
  "min-h-[44px] lg:min-h-[38px]",
);
