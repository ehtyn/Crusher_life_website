"use client";
import { useActionState, useEffect, useState } from "react";
import { addToCart } from "@/lib/storefront/cart-actions";
import { ADD_TO_CART_INITIAL } from "@/lib/storefront/cart-state";

export function AddToCart({ sku, disabled, max, compact = false }: { sku: string; disabled: boolean; max?: number; compact?: boolean }) {
  const [state, action, pending] = useActionState(addToCart, ADD_TO_CART_INITIAL);
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    if (state.seq === 0) return;
    setFlash(true);
    const t = setTimeout(() => setFlash(false), 1600);
    return () => clearTimeout(t);
  }, [state.seq]);

  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="sku" value={sku} />
      <div className="flex items-stretch gap-2">
        <label className="sr-only" htmlFor={`qty-${sku}`}>
          Quantity
        </label>
        <input
          id={`qty-${sku}`}
          name="quantity"
          type="number"
          inputMode="numeric"
          min={1}
          max={Math.min(9999, Math.max(1, max ?? 9999))}
          defaultValue={1}
          disabled={disabled}
          className={`input mono w-20 shrink-0 text-center tabular-nums ${compact ? "min-h-10" : ""}`}
        />
        <button
          type="submit"
          data-testid="add-to-cart"
          disabled={disabled || pending}
          className={`btn btn-primary flex-1 ${compact ? "min-h-10" : ""}`}
        >
          {disabled ? "Out of stock" : pending ? "Adding" : flash ? "Added" : "Add to cart"}
        </button>
      </div>
      {state.error && (
        <p role="alert" className="text-xs text-danger">
          {state.error}
        </p>
      )}
    </form>
  );
}
