import React, { useState, useEffect } from "react";
import { cn } from "@/lib/utils";
import { AlertCircle } from "lucide-react";

export const Card = ({ className, children }: { className?: string, children: React.ReactNode }) => (
  <div className={cn("rounded-2xl border border-slate-200/60 dark:border-slate-800/60 bg-white/50 dark:bg-slate-900/50 backdrop-blur-sm text-slate-950 dark:text-slate-50 shadow-sm", className)}>
    {children}
  </div>
);

export const CardHeader = ({ className, children }: { className?: string, children: React.ReactNode }) => (
  <div className={cn("flex flex-col space-y-1.5 p-6", className)}>{children}</div>
);

export const CardTitle = ({ className, children }: { className?: string, children: React.ReactNode }) => (
  <h3 className={cn("font-bold leading-none tracking-tight text-slate-800 dark:text-slate-100", className)}>{children}</h3>
);

export const CardContent = ({ className, children }: { className?: string, children: React.ReactNode }) => (
  <div className={cn("p-6 pt-0", className)}>{children}</div>
);

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "flex h-9 w-full rounded-lg border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-900 px-3 py-1 text-sm shadow-[0_1px_2px_rgba(0,0,0,0.02)] transition-all file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-slate-400 dark:placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30 focus-visible:border-blue-500 dark:focus-visible:ring-blue-400/30 dark:focus-visible:border-blue-400 disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";

import * as TooltipPrimitive from "@radix-ui/react-tooltip";

export const TooltipProvider = TooltipPrimitive.Provider;

export const Tooltip = ({ content, children, className }: { content: React.ReactNode, children: React.ReactNode, className?: string }) => {
  return (
    <TooltipPrimitive.Provider>
      <TooltipPrimitive.Root delayDuration={200}>
        <TooltipPrimitive.Trigger asChild>
          <div className={cn("inline-flex items-center", className)}>
            {children}
          </div>
        </TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            sideOffset={4}
            className="z-50 overflow-hidden rounded-md bg-slate-900 px-3 py-1.5 text-xs text-slate-50 animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 max-w-[280px] break-words text-center shadow-md select-none"
          >
            {content}
            <TooltipPrimitive.Arrow className="fill-slate-900" />
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  );
};

export const Label = React.forwardRef<HTMLLabelElement, React.LabelHTMLAttributes<HTMLLabelElement> & { requiredIndicator?: boolean }>(
  ({ className, requiredIndicator, children, ...props }, ref) => (
    <label
      ref={ref}
      className={cn("text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70", className)}
      {...props}
    >
      {children}
      {requiredIndicator && <span className="text-red-500 ml-1" title="Wajib diisi">*</span>}
    </label>
  )
);
Label.displayName = "Label";

export const Button = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: "default" | "outline" | "destructive" | "ghost";
    size?: "default" | "sm" | "lg" | "icon";
  }
>(({ className, variant = "default", size = "default", ...props }, ref) => {
  return (
    <button
      ref={ref}
      className={cn(
        "inline-flex items-center justify-center rounded-lg text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30 dark:focus-visible:ring-blue-400/30 disabled:pointer-events-none disabled:opacity-50",
        size === "default" && "h-9 px-4 py-2",
        size === "sm" && "h-8 px-3 text-xs",
        size === "lg" && "h-10 px-6 text-sm",
        size === "icon" && "h-9 w-9 p-0",
        variant === "default" && "bg-slate-900 dark:bg-white text-slate-50 dark:text-slate-900 shadow-sm hover:bg-slate-800 dark:hover:bg-slate-100",
        variant === "outline" && "border border-slate-200/80 dark:border-slate-800/80 bg-white/50 dark:bg-slate-900/50 backdrop-blur-sm shadow-[0_1px_2px_rgba(0,0,0,0.02)] hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 text-slate-700 dark:text-slate-300",
        variant === "ghost" && "hover:bg-slate-100/80 dark:hover:bg-slate-800/80 text-slate-700 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100",
        variant === "destructive" && "bg-red-500 text-slate-50 shadow-sm hover:bg-red-600 dark:hover:bg-red-600",
        className
      )}
      {...props}
    />
  );
});
Button.displayName = "Button";

export interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  onCancel?: () => void;
  title: string;
  description: string;
  confirmText?: string;
  cancelText?: string;
  icon?: React.ReactNode;
  confirmButtonClass?: string;
}

export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  onCancel,
  title,
  description,
  confirmText = "Hapus",
  cancelText = "Batal",
  confirmButtonClass = "bg-red-600 hover:bg-red-700 text-white",
  icon = <AlertCircle className="w-10 h-10 text-red-500 mb-4 mx-auto" />
}: ConfirmDialogProps) {
  // Prevent body scrolling when open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "auto";
    }
    return () => {
      document.body.style.overflow = "auto";
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" style={{ margin: 0 }}>
      <div 
        className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl max-w-sm w-full p-6 text-center animate-in zoom-in-95 duration-200 border border-slate-100 dark:border-slate-800 relative"
        onClick={(e) => e.stopPropagation()}
      >
        {icon}
        <h2 className="text-xl font-bold text-slate-800 dark:text-slate-200 mb-2">{title}</h2>
        <p className="text-slate-500 dark:text-slate-400 text-sm mb-6 leading-relaxed">
          {description}
        </p>
        <div className="flex gap-3 justify-center">
          <Button variant="outline" onClick={onCancel ? () => { onCancel(); onClose(); } : onClose} className="flex-1 border-slate-300 dark:border-slate-700">
            {cancelText}
          </Button>
          <Button 
            className={cn("flex-1", confirmButtonClass)} 
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmText}
          </Button>
        </div>
      </div>
    </div>
  );
}

export const Dialog = ({
  open,
  onOpenChange,
  children
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
}) => {
  useEffect(() => {
    if (open) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "auto";
    }
    return () => {
      document.body.style.overflow = "auto";
    };
  }, [open]);

  if (!open) return null;

  return (
    <div 
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto"
      onClick={() => onOpenChange(false)}
    >
      <div 
        className="relative w-full my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
};

export const DialogContent = ({
  className,
  children
}: {
  className?: string;
  children: React.ReactNode;
}) => (
  <div 
    className={cn(
      "bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden mx-auto max-h-[92vh] flex flex-col animate-in zoom-in-95 duration-200",
      className
    )}
  >
    {children}
  </div>
);

export const DialogHeader = ({
  className,
  children
}: {
  className?: string;
  children: React.ReactNode;
}) => (
  <div className={cn("px-6 py-5 border-b border-slate-100 dark:border-slate-800 shrink-0", className)}>
    {children}
  </div>
);

export const DialogTitle = ({
  className,
  children
}: {
  className?: string;
  children: React.ReactNode;
}) => (
  <h2 className={cn("text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-tight", className)}>
    {children}
  </h2>
);

export const DialogDescription = ({
  className,
  children
}: {
  className?: string;
  children: React.ReactNode;
}) => (
  <p className={cn("text-xs text-slate-500 dark:text-slate-400 mt-1", className)}>
    {children}
  </p>
);

export const DialogFooter = ({
  className,
  children
}: {
  className?: string;
  children: React.ReactNode;
}) => (
  <div className={cn("px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 shrink-0 flex items-center justify-end gap-2.5", className)}>
    {children}
  </div>
);
