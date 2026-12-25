import React, { useState, useEffect, useRef } from "react";
import { Calculator, Check, X, Delete, Sparkles, Clock, ArrowRight, CornerDownLeft } from "lucide-react";
import { Button } from "./ui";
import { terbilang } from "@/lib/terbilang";

interface CalculatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApply: (amount: number) => void;
  initialValue?: number;
  title?: string;
  subtitle?: string;
  travelDuration?: number; // duration in days from Surat Tugas
}

export function evaluateMathExpression(rawExpr: string): { result: number | null; error: string | null } {
  if (!rawExpr || !rawExpr.trim()) {
    return { result: 0, error: null };
  }

  let expr = rawExpr.trim();

  // Normalize symbols
  expr = expr
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/−/g, "-")
    .replace(/\s+/g, "");

  // Handle Indonesian thousand separator dots like 150.000 or 1.500.000
  expr = expr.replace(/(\d+)\.(\d{3})(?!\d)/g, "$1$2");
  expr = expr.replace(/(\d+)\.(\d{3})(?!\d)/g, "$1$2");

  // Replace decimal commas with dot
  expr = expr.replace(/,/g, ".");

  // Handle percentage patterns
  // E.g. A + B% => A + (A * B / 100)
  expr = expr.replace(/(\d+(?:\.\d+)?)\s*([+\-])\s*(\d+(?:\.\d+)?)%/g, "($1 $2 ($1 * $3 / 100))");
  // E.g. A * B% => A * (B / 100)
  expr = expr.replace(/(\d+(?:\.\d+)?)%/g, "($1/100)");

  // Remove trailing operators for live typing preview
  let sanitized = expr.replace(/[+\-*/.]+$/, "");
  if (!sanitized) return { result: 0, error: null };

  // Balance parentheses for evaluation
  const openCount = (sanitized.match(/\(/g) || []).length;
  const closeCount = (sanitized.match(/\)/g) || []).length;
  if (openCount > closeCount) {
    sanitized += ")".repeat(openCount - closeCount);
  }

  // Validate characters
  if (!/^[0-9+\-*/().]+$/.test(sanitized)) {
    return { result: null, error: "Karakter tidak valid" };
  }

  try {
    const val = new Function(`"use strict"; return (${sanitized})`)();
    if (typeof val === "number" && !isNaN(val) && isFinite(val)) {
      return { result: Math.round(val), error: null };
    }
    return { result: null, error: "Hasil tidak valid" };
  } catch (err) {
    return { result: null, error: "Rumus belum selesai" };
  }
}

export function CalculatorModal({
  isOpen,
  onClose,
  onApply,
  initialValue = 0,
  title = "Kalkulator Biaya Perjalanan",
  subtitle,
  travelDuration = 0,
}: CalculatorModalProps) {
  const [expression, setExpression] = useState<string>("");
  const inputRef = useRef<HTMLInputElement>(null);

  // Initialize value on open
  useEffect(() => {
    if (isOpen) {
      setExpression(initialValue && initialValue > 0 ? initialValue.toString() : "");
      setTimeout(() => {
        if (inputRef.current) {
          inputRef.current.focus();
          inputRef.current.select();
        }
      }, 50);
    }
  }, [isOpen, initialValue]);

  // Compute live result
  const { result: liveResult, error: parseError } = evaluateMathExpression(expression);
  const finalValue = liveResult !== null ? Math.max(0, liveResult) : (initialValue || 0);

  // Keyboard navigation
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // If user is focused on the input, let standard typing happen, but intercept Enter/Escape
      if (e.key === "Enter") {
        e.preventDefault();
        if (liveResult !== null) {
          onApply(Math.max(0, liveResult));
          onClose();
        }
      } else if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, liveResult, onApply, onClose]);

  if (!isOpen) return null;

  const handleAppend = (char: string) => {
    setExpression((prev) => {
      // If previously empty and operator pressed, start with 0
      if (!prev && ["+", "-", "*", "/", "×", "÷", "%"].includes(char)) {
        return "0" + char;
      }
      return prev + char;
    });
  };

  const handleBackspace = () => {
    setExpression((prev) => prev.slice(0, -1));
  };

  const handleClear = () => {
    setExpression("");
  };

  const handleApply = () => {
    if (liveResult !== null) {
      onApply(Math.max(0, liveResult));
      onClose();
    }
  };

  const formattedDisplay = expression
    .replace(/\*/g, " × ")
    .replace(/\//g, " ÷ ")
    .replace(/\+/g, " + ")
    .replace(/-/g, " − ")
    .replace(/\s+/g, " ");

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200/90 dark:border-slate-800 w-full max-w-md overflow-hidden flex flex-col animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-md shadow-blue-500/20">
              <Calculator className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 dark:text-slate-100 text-base leading-snug">{title}</h3>
              {subtitle && (
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium truncate max-w-[260px]">
                  {subtitle}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            aria-label="Tutup kalkulator"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700/50 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Display Screen */}
        <div className="p-5 bg-gradient-to-b from-slate-900 to-slate-950 text-white">
          {/* Formula Line */}
          <div className="flex items-center justify-between text-xs text-slate-400 font-mono mb-1 min-h-[20px] overflow-x-auto whitespace-nowrap hide-scrollbar">
            <span>{formattedDisplay || "0"}</span>
            {parseError && <span className="text-amber-400 text-[11px] ml-2 shrink-0">{parseError}</span>}
          </div>

          {/* Main Input / Expression */}
          <div className="relative flex items-center">
            <input
              ref={inputRef}
              type="text"
              className="w-full bg-transparent text-right font-mono font-bold text-3xl sm:text-4xl text-white outline-none tracking-tight placeholder:text-slate-600"
              placeholder="0"
              value={expression.replace(/\*/g, "×").replace(/\//g, "÷").replace(/-/g, "−")}
              onChange={(e) => {
                let val = e.target.value.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-");
                val = val.replace(/[^0-9+\-*/.,()%]/g, "");
                setExpression(val);
              }}
            />
          </div>

          {/* Live Calculated Result & Terbilang */}
          <div className="mt-3 pt-3 border-t border-slate-800/80 flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold tracking-wider uppercase text-blue-400 flex items-center gap-1">
                <Sparkles className="w-3 h-3" /> Hasil Hitungan:
              </span>
              <span className="text-xl font-bold font-mono text-emerald-400">
                Rp {finalValue.toLocaleString("id-ID")}
              </span>
            </div>

            {finalValue > 0 && (
              <div className="text-[11px] text-slate-400 italic line-clamp-1">
                "{terbilang(finalValue)} Rupiah"
              </div>
            )}
          </div>
        </div>

        {/* Quick Travel / SPPD Shortcuts */}
        <div className="px-4 py-2.5 bg-slate-100 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mr-1">Cepat:</span>
          {travelDuration > 0 && (
            <button
              onClick={() => {
                if (!expression) {
                  setExpression(travelDuration.toString());
                } else {
                  setExpression((prev) => `${prev}*${travelDuration}`);
                }
              }}
              className="px-2 py-1 rounded bg-blue-600/10 text-blue-700 dark:text-blue-300 font-semibold hover:bg-blue-600/20 transition-colors border border-blue-200 dark:border-blue-800/50 flex items-center gap-1"
            >
              <Clock className="w-3 h-3" /> × {travelDuration} Hari (Dinas)
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (travelDuration > 0) {
                setExpression(`160000*${travelDuration}`);
              } else {
                setExpression("160000");
              }
            }}
            className="px-2 py-1 rounded bg-amber-600/10 text-amber-700 dark:text-amber-300 font-semibold hover:bg-amber-600/20 transition-colors border border-amber-200 dark:border-amber-800/50 flex items-center gap-1"
            title="Tarif Uang Harian Dalam Daerah Jember: Rp 160.000/hari"
          >
            <Sparkles className="w-3 h-3 text-amber-600 dark:text-amber-400" />
            Jember 160rb{travelDuration > 0 ? ` × ${travelDuration}h` : "/hari"}
          </button>
          <button
            type="button"
            onClick={() => {
              if (travelDuration > 0) {
                setExpression(`410000*${travelDuration}`);
              } else {
                setExpression("410000");
              }
            }}
            className="px-2 py-1 rounded bg-emerald-600/10 text-emerald-700 dark:text-emerald-300 font-semibold hover:bg-emerald-600/20 transition-colors border border-emerald-200 dark:border-emerald-800/50 flex items-center gap-1"
            title="Tarif Uang Harian Standar Jawa Timur / Surabaya: Rp 410.000/hari"
          >
            <Sparkles className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
            Jatim 410rb{travelDuration > 0 ? ` × ${travelDuration}h` : "/hari"}
          </button>
          {[
            { label: "+10rb", val: "+10000" },
            { label: "+50rb", val: "+50000" },
            { label: "+100rb", val: "+100000" },
            { label: "+500rb", val: "+500000" },
            { label: "000", val: "000" },
          ].map((item, idx) => (
            <button
              key={idx}
              onClick={() => handleAppend(item.val)}
              className="px-2 py-1 rounded bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-medium hover:bg-slate-200 dark:hover:bg-slate-600 transition-colors border border-slate-200 dark:border-slate-600 shadow-2xs"
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Keypad Grid */}
        <div className="p-4 grid grid-cols-4 gap-2 bg-slate-50/50 dark:bg-slate-900">
          {/* Row 1 */}
          <button
            onClick={handleClear}
            className="h-12 rounded-xl bg-red-100 dark:bg-red-950/40 text-red-700 dark:text-red-300 font-bold text-sm hover:bg-red-200 dark:hover:bg-red-900/60 transition-colors border border-red-200 dark:border-red-800/40"
          >
            C
          </button>
          <button
            onClick={() => handleAppend("(")}
            className="h-12 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold text-base hover:bg-slate-300 dark:hover:bg-slate-700 transition-colors"
          >
            (
          </button>
          <button
            onClick={() => handleAppend(")")}
            className="h-12 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold text-base hover:bg-slate-300 dark:hover:bg-slate-700 transition-colors"
          >
            )
          </button>
          <button
            onClick={() => handleAppend("/")}
            className="h-12 rounded-xl bg-blue-100 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-bold text-lg hover:bg-blue-200 dark:hover:bg-blue-900/60 transition-colors border border-blue-200 dark:border-blue-800/40"
          >
            ÷
          </button>

          {/* Row 2 */}
          <button
            onClick={() => handleAppend("7")}
            className="h-12 rounded-xl bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold text-lg hover:bg-slate-100 dark:hover:bg-slate-700 shadow-2xs border border-slate-200 dark:border-slate-700 transition-colors"
          >
            7
          </button>
          <button
            onClick={() => handleAppend("8")}
            className="h-12 rounded-xl bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold text-lg hover:bg-slate-100 dark:hover:bg-slate-700 shadow-2xs border border-slate-200 dark:border-slate-700 transition-colors"
          >
            8
          </button>
          <button
            onClick={() => handleAppend("9")}
            className="h-12 rounded-xl bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold text-lg hover:bg-slate-100 dark:hover:bg-slate-700 shadow-2xs border border-slate-200 dark:border-slate-700 transition-colors"
          >
            9
          </button>
          <button
            onClick={() => handleAppend("*")}
            className="h-12 rounded-xl bg-blue-100 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-bold text-lg hover:bg-blue-200 dark:hover:bg-blue-900/60 transition-colors border border-blue-200 dark:border-blue-800/40"
          >
            ×
          </button>

          {/* Row 3 */}
          <button
            onClick={() => handleAppend("4")}
            className="h-12 rounded-xl bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold text-lg hover:bg-slate-100 dark:hover:bg-slate-700 shadow-2xs border border-slate-200 dark:border-slate-700 transition-colors"
          >
            4
          </button>
          <button
            onClick={() => handleAppend("5")}
            className="h-12 rounded-xl bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold text-lg hover:bg-slate-100 dark:hover:bg-slate-700 shadow-2xs border border-slate-200 dark:border-slate-700 transition-colors"
          >
            5
          </button>
          <button
            onClick={() => handleAppend("6")}
            className="h-12 rounded-xl bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold text-lg hover:bg-slate-100 dark:hover:bg-slate-700 shadow-2xs border border-slate-200 dark:border-slate-700 transition-colors"
          >
            6
          </button>
          <button
            onClick={() => handleAppend("-")}
            className="h-12 rounded-xl bg-blue-100 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-bold text-lg hover:bg-blue-200 dark:hover:bg-blue-900/60 transition-colors border border-blue-200 dark:border-blue-800/40"
          >
            −
          </button>

          {/* Row 4 */}
          <button
            onClick={() => handleAppend("1")}
            className="h-12 rounded-xl bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold text-lg hover:bg-slate-100 dark:hover:bg-slate-700 shadow-2xs border border-slate-200 dark:border-slate-700 transition-colors"
          >
            1
          </button>
          <button
            onClick={() => handleAppend("2")}
            className="h-12 rounded-xl bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold text-lg hover:bg-slate-100 dark:hover:bg-slate-700 shadow-2xs border border-slate-200 dark:border-slate-700 transition-colors"
          >
            2
          </button>
          <button
            onClick={() => handleAppend("3")}
            className="h-12 rounded-xl bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold text-lg hover:bg-slate-100 dark:hover:bg-slate-700 shadow-2xs border border-slate-200 dark:border-slate-700 transition-colors"
          >
            3
          </button>
          <button
            onClick={() => handleAppend("+")}
            className="h-12 rounded-xl bg-blue-100 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-bold text-lg hover:bg-blue-200 dark:hover:bg-blue-900/60 transition-colors border border-blue-200 dark:border-blue-800/40"
          >
            +
          </button>

          {/* Row 5 */}
          <button
            onClick={() => handleAppend("0")}
            className="h-12 rounded-xl bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold text-lg hover:bg-slate-100 dark:hover:bg-slate-700 shadow-2xs border border-slate-200 dark:border-slate-700 transition-colors"
          >
            0
          </button>
          <button
            onClick={() => handleAppend("00")}
            className="h-12 rounded-xl bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold text-sm hover:bg-slate-100 dark:hover:bg-slate-700 shadow-2xs border border-slate-200 dark:border-slate-700 transition-colors"
          >
            00
          </button>
          <button
            onClick={() => handleAppend(".")}
            className="h-12 rounded-xl bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold text-lg hover:bg-slate-100 dark:hover:bg-slate-700 shadow-2xs border border-slate-200 dark:border-slate-700 transition-colors"
          >
            ,
          </button>
          <button
            onClick={handleBackspace}
            className="h-12 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold flex items-center justify-center hover:bg-slate-300 dark:hover:bg-slate-700 transition-colors"
          >
            <Delete className="w-5 h-5" />
          </button>
        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-3">
          <Button
            variant="outline"
            onClick={onClose}
            className="flex-1 h-11 text-xs border-slate-300 dark:border-slate-700"
          >
            Batal (Esc)
          </Button>

          <Button
            onClick={handleApply}
            className="flex-2 h-11 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-md shadow-emerald-600/20 flex items-center justify-center gap-2"
          >
            <Check className="w-4 h-4" />
            <span>Terapkan: Rp {finalValue.toLocaleString("id-ID")}</span>
            <CornerDownLeft className="w-3.5 h-3.5 opacity-60 ml-1" />
          </Button>
        </div>
      </div>
    </div>
  );
}
