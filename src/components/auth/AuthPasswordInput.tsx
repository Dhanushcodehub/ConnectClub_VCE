"use client";

import { useState, forwardRef, InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";

export interface AuthPasswordInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  /** Optional container class name */
  containerClassName?: string;
}

export const AuthPasswordInput = forwardRef<HTMLInputElement, AuthPasswordInputProps>(
  ({ className, containerClassName, disabled, id, required = true, ...props }, ref) => {
    const [showPassword, setShowPassword] = useState(false);

    return (
      <div className={cn("relative w-full group/input", containerClassName)}>
        <input
          ref={ref}
          type={showPassword ? "text" : "password"}
          required={required}
          disabled={disabled}
          id={id}
          className={cn(
            "w-full bg-black/50 border border-white/10 rounded-xl sm:rounded-2xl px-4 sm:px-5 py-3 sm:py-3.5 pr-12 text-white placeholder-white/20",
            "text-sm font-medium transition-all duration-200",
            "focus:outline-none focus:border-primary focus:bg-white/[0.04] focus:ring-2 focus:ring-primary/40",
            "disabled:opacity-50 disabled:cursor-not-allowed",
            className
          )}
          {...props}
        />
        <button
          type="button"
          onClick={() => setShowPassword((prev) => !prev)}
          disabled={disabled}
          tabIndex={0}
          aria-label={showPassword ? "Hide password" : "Show password"}
          title={showPassword ? "Hide password" : "Show password"}
          className={cn(
            "absolute right-1 top-1/2 -translate-y-1/2",
            "w-10 h-10 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg sm:rounded-xl",
            "text-white/40 hover:text-white transition-colors duration-150",
            "focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:text-white",
            "disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          )}
        >
          {showPassword ? (
            <EyeOff className="w-4 h-4 sm:w-4.5 sm:h-4.5 shrink-0" aria-hidden="true" />
          ) : (
            <Eye className="w-4 h-4 sm:w-4.5 sm:h-4.5 shrink-0" aria-hidden="true" />
          )}
        </button>
      </div>
    );
  }
);

AuthPasswordInput.displayName = "AuthPasswordInput";
export default AuthPasswordInput;
