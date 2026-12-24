import React from "react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface SettingsFieldProps {
  label: string;
  id?: string;
  helperText?: string;
  required?: boolean;
  optional?: boolean;
  error?: string;
  className?: string;
  children: React.ReactNode;
}

export function SettingsField({
  label,
  id,
  helperText,
  required,
  optional: _optional,
  error,
  className = "",
  children,
}: SettingsFieldProps) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={id} className="text-caption font-medium text-muted-foreground">
        {label}{" "}
        {required ? (
          <span aria-hidden="true" className="font-normal text-foreground/70">
            Wajib
          </span>
        ) : (
          <span
            aria-hidden="true"
            className="font-normal text-muted-foreground/70"
          >
            Opsional
          </span>
        )}
      </Label>
      {children}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-caption text-destructive-text">
          {error}
        </p>
      )}
      {helperText && (
        <p className="text-caption leading-relaxed text-muted-foreground">
          {helperText}
        </p>
      )}
    </div>
  );
}

interface SettingsInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  className?: string;
}

export function SettingsInput({
  className = "",
  ...props
}: SettingsInputProps) {
  return (
    <Input
      className={cn(
        "min-h-[44px] w-full rounded-lg bg-background text-label any-pointer-coarse:text-[16px]",
        className,
      )}
      {...props}
    />
  );
}

interface SettingsTextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  className?: string;
}

export function SettingsTextarea({
  className = "",
  ...props
}: SettingsTextareaProps) {
  return (
    <Textarea
      className={cn(
        "min-h-24 resize-y rounded-lg bg-background text-label any-pointer-coarse:text-[16px]",
        className,
      )}
      {...props}
    />
  );
}
